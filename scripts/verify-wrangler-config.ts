import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Local Cloudflare Wrangler Configuration Validator.
 *
 * Modes:
 * - `template` (default, `npm run worker:config:check`): validates structure, bindings,
 *   DO exports/migrations, asset config, secret hygiene, and Preview/Production isolation,
 *   while clearly reporting intentional placeholders that still must be filled before deploy.
 * - `strict-deploy` (`npm run worker:config:check:deploy` or `--strict-deploy`): fails with
 *   non-zero exit code if ANY placeholder remains (`REPLACE_WITH_*`, `.example`, invalid UUID)
 *   or if required `dist/` build artifacts (`index.html`, `sw.js`, `_headers`) are missing.
 */

export type ValidatorMode = 'template' | 'strict-deploy';

export interface WranglerValidationResult {
  ok: boolean;
  deployReady: boolean;
  mode: ValidatorMode;
  errors: string[];
  placeholders: string[];
  summary: {
    previewName?: string;
    previewD1Name?: string;
    doCount: number;
    rateLimitCount: number;
    sqlMigrations: string[];
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function stripJsoncComments(input: string): string {
  return input
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function isPlaceholderValue(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed.includes('REPLACE_WITH_') ||
    /\.example(\b|\/|$)/i.test(trimmed)
  );
}

export function validateWranglerConfig(
  config: Record<string, any>,
  options: { mode?: ValidatorMode; rootDir?: string } = {},
): WranglerValidationResult {
  const mode: ValidatorMode = options.mode ?? 'template';
  const rootDir = options.rootDir ?? process.cwd();
  const workerEntry = path.join(rootDir, 'src/server/cloudflare/worker.ts');
  const migrationsDir = path.join(rootDir, 'migrations');
  const publicHeadersPath = path.join(rootDir, 'public/_headers');
  const distDir = path.join(rootDir, 'dist');

  const errors: string[] = [];
  const placeholders: string[] = [];
  const check = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg);
  };

  // 1. Entry point & static assets
  check(
    config.main === 'src/server/cloudflare/worker.ts',
    'wrangler.jsonc main must point to src/server/cloudflare/worker.ts',
  );
  check(fs.existsSync(workerEntry), 'Worker entry point src/server/cloudflare/worker.ts must exist');
  check(config.assets?.directory === './dist', 'assets.directory must be "./dist"');
  check(config.assets?.binding === 'ASSETS', 'assets.binding must be "ASSETS"');
  check(
    config.assets?.not_found_handling === 'single-page-application',
    'assets.not_found_handling must be "single-page-application"',
  );
  check(
    Array.isArray(config.assets?.run_worker_first) && config.assets.run_worker_first.includes('/api/*'),
    'assets.run_worker_first must include "/api/*"',
  );
  check(
    fs.existsSync(publicHeadersPath),
    'public/_headers must exist so Cloudflare Static Assets serves CSP & PWA headers with 0 Worker invocations',
  );

  // 2. Durable Object exports & migrations
  const workerSrc = fs.existsSync(workerEntry) ? fs.readFileSync(workerEntry, 'utf8') : '';
  const requiredDoClasses = ['SessionCoordinatorDO', 'GlobalQuotaCoordinatorDO', 'UserSyncCoordinatorDO'];
  for (const cls of requiredDoClasses) {
    check(
      new RegExp(`export\\s*\\{[^}]*\\b${cls}\\b`).test(workerSrc),
      `Worker entry must export Durable Object class ${cls}`,
    );
  }
  const declaredMigrations: string[] = (config.migrations ?? []).flatMap(
    (m: { new_sqlite_classes?: string[] }) => m.new_sqlite_classes ?? [],
  );
  for (const cls of requiredDoClasses) {
    check(declaredMigrations.includes(cls), `wrangler.jsonc migrations must declare new_sqlite_classes for ${cls}`);
  }

  // 3. Preview environment completeness & isolation from Production
  const preview = config.env?.preview;
  const production = config.env?.production;
  check(Boolean(preview), 'wrangler.jsonc must define env.preview');
  check(Boolean(production), 'wrangler.jsonc must define env.production');
  check(
    Boolean(preview?.name) && preview?.name !== production?.name && preview?.name !== config.name,
    'env.preview.name must be distinct from root and env.production.name',
  );
  check(preview?.vars?.ENVIRONMENT === 'preview', 'env.preview.vars.ENVIRONMENT must be "preview"');
  check(
    preview?.vars?.PREVIEW_PREMIUM_FREE_FOR_ALL === 'true',
    'env.preview.vars.PREVIEW_PREMIUM_FREE_FOR_ALL must be "true"',
  );

  // Non-inherited bindings MUST be explicitly declared in env.preview
  const previewD1 = preview?.d1_databases?.find((d: any) => d.binding === 'MERIDIAN_DB');
  const rootD1 = config.d1_databases?.find((d: any) => d.binding === 'MERIDIAN_DB');
  const prodD1 = production?.d1_databases?.find((d: any) => d.binding === 'MERIDIAN_DB');
  check(Boolean(previewD1), 'env.preview.d1_databases must declare MERIDIAN_DB binding');
  check(
    previewD1?.database_name === 'meridian-premium-db-preview',
    'env.preview MERIDIAN_DB must use dedicated database_name "meridian-premium-db-preview"',
  );
  check(previewD1?.migrations_dir === 'migrations', 'env.preview MERIDIAN_DB must set migrations_dir: "migrations"');

  // Overlap checks between Preview and Production/Root
  if (previewD1?.database_name && prodD1?.database_name) {
    check(
      previewD1.database_name !== prodD1.database_name,
      'Preview and Production D1 database_name must not overlap',
    );
  }
  if (previewD1?.database_id && prodD1?.database_id && !isPlaceholderValue(previewD1.database_id)) {
    check(
      previewD1.database_id !== prodD1.database_id,
      'Preview and Production D1 database_id must not overlap',
    );
  }
  if (previewD1?.database_id && rootD1?.database_id && !isPlaceholderValue(previewD1.database_id)) {
    check(
      previewD1.database_id !== rootD1.database_id,
      'Preview and default/dev D1 database_id must not overlap',
    );
  }

  const previewDoBindings: string[] = (preview?.durable_objects?.bindings ?? []).map((b: any) => b.name);
  for (const name of ['SESSION_COORDINATOR', 'GLOBAL_QUOTA_COORDINATOR', 'USER_SYNC_COORDINATOR']) {
    check(previewDoBindings.includes(name), `env.preview.durable_objects.bindings must include ${name}`);
  }

  const previewRateLimits: Array<{ name: string; namespace_id?: string }> = preview?.ratelimits ?? [];
  const previewRateLimitNames = previewRateLimits.map((r) => r.name);
  for (const name of ['EDGE_API_RATE_LIMITER', 'EDGE_AI_RATE_LIMITER', 'EDGE_AUTH_TEST_RATE_LIMITER']) {
    check(previewRateLimitNames.includes(name), `env.preview.ratelimits must include ${name}`);
  }

  const rootRateLimitIds = new Set((config.ratelimits ?? []).map((r: any) => String(r.namespace_id ?? '')));
  for (const rl of previewRateLimits) {
    if (rl.namespace_id && rootRateLimitIds.has(String(rl.namespace_id))) {
      errors.push(`env.preview ratelimit ${rl.name} namespace_id (${rl.namespace_id}) overlaps root configuration`);
    }
  }

  // Origins overlap check
  const previewOrigins = String(preview?.vars?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const prodOrigins = String(production?.vars?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const origin of previewOrigins) {
    if (prodOrigins.includes(origin)) {
      errors.push(`env.preview ALLOWED_ORIGINS (${origin}) overlaps env.production ALLOWED_ORIGINS`);
    }
  }

  // 4. Placeholder & deploy-readiness checks
  if (!previewD1 || isPlaceholderValue(previewD1.database_id) || !UUID_REGEX.test(String(previewD1.database_id))) {
    placeholders.push(
      `env.preview.d1_databases[0].database_id is not a real Cloudflare D1 UUID (current: "${previewD1?.database_id ?? ''}")`,
    );
  }
  if (isPlaceholderValue(preview?.vars?.ALLOWED_ORIGINS)) {
    placeholders.push(
      `env.preview.vars.ALLOWED_ORIGINS still contains a placeholder (current: "${preview?.vars?.ALLOWED_ORIGINS ?? ''}")`,
    );
  }
  if (isPlaceholderValue(preview?.vars?.TURNSTILE_EXPECTED_HOSTNAME)) {
    placeholders.push(
      `env.preview.vars.TURNSTILE_EXPECTED_HOSTNAME still contains a placeholder (current: "${preview?.vars?.TURNSTILE_EXPECTED_HOSTNAME ?? ''}")`,
    );
  }

  // 5. Secret hygiene: never commit secret values into wrangler.jsonc vars
  const forbiddenVarKeys = [
    'GEMINI_API_KEY',
    'SESSION_ENCRYPTION_KEY',
    'CSRF_SIGNING_SECRET',
    'TURNSTILE_SECRET_KEY',
    'PAYMENT_WEBHOOK_SECRET',
  ];
  for (const [scopeName, varsObj] of [
    ['root', config.vars ?? {}],
    ['preview', preview?.vars ?? {}],
    ['production', production?.vars ?? {}],
  ] as const) {
    for (const key of forbiddenVarKeys) {
      check(!(key in varsObj), `Secret ${key} must NEVER be committed in wrangler.jsonc (${scopeName} vars)`);
    }
  }

  // 6. SQL migrations directory check (ordered)
  const migrationFiles = fs.existsSync(migrationsDir)
    ? fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()
    : [];
  const idx0001 = migrationFiles.indexOf('0001_premium_initial_schema.sql');
  const idx0002 = migrationFiles.indexOf('0002_auth_recovery_and_verification.sql');
  check(
    idx0001 !== -1 && idx0002 !== -1 && idx0001 < idx0002,
    'migrations/ must contain 0001_premium_initial_schema.sql followed by 0002_auth_recovery_and_verification.sql',
  );

  // 7. Strict deploy mode requires built dist/ assets and zero remaining placeholders
  if (mode === 'strict-deploy') {
    for (const p of placeholders) {
      errors.push(`DEPLOY BLOCKER: ${p}`);
    }
    for (const rel of ['index.html', 'sw.js', 'manifest.webmanifest', '_headers']) {
      check(
        fs.existsSync(path.join(distDir, rel)),
        `DEPLOY BLOCKER: dist/${rel} is missing (run "npm run build" before deploying)`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    deployReady: errors.length === 0 && placeholders.length === 0,
    mode,
    errors,
    placeholders,
    summary: {
      previewName: preview?.name,
      previewD1Name: previewD1?.database_name,
      doCount: previewDoBindings.length,
      rateLimitCount: previewRateLimits.length,
      sqlMigrations: migrationFiles,
    },
  };
}

// CLI execution
const isDirectRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const strict = process.argv.includes('--strict-deploy');
  const mode: ValidatorMode = strict ? 'strict-deploy' : 'template';
  const wranglerPath = path.join(process.cwd(), 'wrangler.jsonc');
  const raw = fs.readFileSync(wranglerPath, 'utf8');
  const parsed = JSON.parse(stripJsoncComments(raw)) as Record<string, any>;
  const result = validateWranglerConfig(parsed, { mode, rootDir: process.cwd() });

  if (!result.ok) {
    console.error(`Wrangler Config Validation FAILED (mode=${mode}):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  if (result.placeholders.length > 0) {
    console.log(
      `PASS (TEMPLATE MODE — not yet deploy-ready): wrangler.jsonc structure valid (preview=${result.summary.previewName}, d1=${result.summary.previewD1Name}, DOs=${result.summary.doCount}, rateLimits=${result.summary.rateLimitCount}, sqlMigrations=${result.summary.sqlMigrations.join(', ')}).`,
    );
    console.log(`Remaining manual placeholders (${result.placeholders.length}) — run "npm run worker:config:check:deploy" after filling:`);
    for (const p of result.placeholders) console.log(`  - ${p}`);
  } else {
    console.log(
      `PASS (DEPLOY-READY): wrangler.jsonc validated (preview=${result.summary.previewName}, d1=${result.summary.previewD1Name}, DOs=${result.summary.doCount}, rateLimits=${result.summary.rateLimitCount}, sqlMigrations=${result.summary.sqlMigrations.join(', ')}).`,
    );
  }
}
