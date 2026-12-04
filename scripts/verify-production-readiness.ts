import fs from 'node:fs';
import path from 'node:path';
import { stripJsoncComments, validateWranglerConfig } from './verify-wrangler-config';

export interface ReadinessCheck {
  readonly id: string;
  readonly status: 'PASS' | 'BLOCKED';
  readonly evidence: string;
}

export interface ReadinessReport {
  readonly localConfiguration: 'PASS' | 'FAIL';
  readonly checks: readonly ReadinessCheck[];
  readonly remainsExternal: readonly string[];
}

function readJsonc(filePath: string): Record<string, any> {
  return JSON.parse(stripJsoncComments(fs.readFileSync(filePath, 'utf8')));
}

export function verifyProductionReadiness(rootDir: string = process.cwd()): ReadinessReport {
  const workerConfig = readJsonc(path.join(rootDir, 'wrangler.worker.jsonc'));
  const pagesConfig = readJsonc(path.join(rootDir, 'wrangler.jsonc'));
  const localConfig = validateWranglerConfig(workerConfig, { mode: 'template', rootDir, pagesConfig });
  const workerSource = fs.readFileSync(path.join(rootDir, 'src/server/cloudflare/worker.ts'), 'utf8');
  const migrationFiles = fs
    .readdirSync(path.join(rootDir, 'migrations'))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const production = workerConfig.env?.production ?? {};
  const requiredVars = {
    REQUIRE_STRICT_CSRF_TOKEN: 'true',
    TURNSTILE_ENABLED: 'true',
    TURNSTILE_FAIL_MODE: 'closed',
    VERIFY_CUSTOM_DNS_VIA_DOH: 'true',
  };
  const varChecks = Object.entries(requiredVars).map(([key, expected]) => ({
    id: `var.${key}`,
    status: String(production.vars?.[key]) === expected ? ('PASS' as const) : ('BLOCKED' as const),
    evidence: `wrangler.worker.jsonc env.production.vars.${key} must be ${expected}`,
  }));

  const checks: ReadinessCheck[] = [
    {
      id: 'config.local-validator',
      status: localConfig.ok ? 'PASS' : 'BLOCKED',
      evidence: localConfig.ok ? 'validateWranglerConfig completed without errors' : localConfig.errors.join('; '),
    },
    {
      id: 'bindings.d1',
      status: production.d1_databases?.some((binding: any) => binding.binding === 'MERIDIAN_DB') ? 'PASS' : 'BLOCKED',
      evidence: 'env.production declares MERIDIAN_DB',
    },
    {
      id: 'bindings.durable-objects',
      status: ['SESSION_COORDINATOR', 'GLOBAL_QUOTA_COORDINATOR', 'USER_SYNC_COORDINATOR'].every((name) =>
        (production.durable_objects?.bindings ?? []).some((binding: any) => binding.name === name),
      )
        ? 'PASS'
        : 'BLOCKED',
      evidence: 'env.production declares all three Durable Object bindings',
    },
    {
      id: 'bindings.rate-limits',
      status: ['EDGE_API_RATE_LIMITER', 'EDGE_AI_RATE_LIMITER', 'EDGE_AUTH_TEST_RATE_LIMITER'].every((name) =>
        (production.ratelimits ?? []).some((binding: any) => binding.name === name),
      )
        ? 'PASS'
        : 'BLOCKED',
      evidence: 'env.production declares all rate-limit bindings',
    },
    {
      id: 'bindings.pages-service',
      status:
        pagesConfig.env?.production?.services?.some(
          (service: any) => service.binding === 'MERIDIAN_API' && service.service === production.name,
        )
          ? 'PASS'
          : 'BLOCKED',
      evidence: 'Pages production service binding targets the production Worker',
    },
    {
      id: 'migrations.ordered',
      status:
        migrationFiles.length === 8 &&
        migrationFiles.every((file, index) => file.startsWith(`000${index + 1}_`) || file.startsWith(`000${index + 1}`))
          ? 'PASS'
          : 'BLOCKED',
      evidence: migrationFiles.join(', '),
    },
    {
      id: 'worker.durable-object-exports',
      status: ['SessionCoordinatorDO', 'GlobalQuotaCoordinatorDO', 'UserSyncCoordinatorDO'].every((name) =>
        workerSource.includes(name),
      )
        ? 'PASS'
        : 'BLOCKED',
      evidence: 'Worker exports the declared Durable Object classes',
    },
    ...varChecks,
  ];

  return {
    localConfiguration: checks.every((check) => check.status === 'PASS') ? 'PASS' : 'FAIL',
    checks,
    remainsExternal: [
      'Deployed environment variables and secret presence (do not expose values)',
      'Applied D1 migration state and schema compatibility',
      'Live CORS, CSRF, Turnstile, health, and error-redaction behavior',
      'Live Stripe checkout/webhook behavior',
      'Live AI provider compatibility',
      'Rollback execution and recovery evidence',
    ],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const report = verifyProductionReadiness();
  console.log(JSON.stringify(report, null, 2));
  if (report.localConfiguration !== 'PASS') process.exitCode = 1;
}
