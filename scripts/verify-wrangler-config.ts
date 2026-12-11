import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Local Cloudflare Worker + Pages Configuration Validator (Production-First).
 *
 * Validates:
 * - Backend Worker config (`wrangler.worker.jsonc`): self-contained `env.production` (and `env.preview`)
 *   account_id, D1, Durable Objects + migrations, rate limits, `workers_dev: false`, environment isolation, secret hygiene.
 * - Cloudflare Pages config (`wrangler.jsonc` & `wrangler.pages.jsonc`): `vossan-ai` project name, `dist/` output,
 *   `MERIDIAN_API` Service Binding targeting `vossan-ai-production` (top-level & Production) and
 *   `vossan-ai-preview` (Preview), `public/_routes.json` (`include: ["/api/*"]`), `public/_headers`,
 *   and `functions/api/[[path]].ts`.
 */

export type ValidatorMode = 'template' | 'strict-deploy';

export interface WranglerValidationResult {
  ok: boolean;
  deployReady: boolean;
  mode: ValidatorMode;
  errors: string[];
  placeholders: string[];
  summary: {
    productionName?: string;
    productionD1Name?: string;
    previewName?: string;
    previewD1Name?: string;
    pagesProjectName?: string;
    pagesProductionService?: string;
    pagesPreviewService?: string;
    doCount: number;
    rateLimitCount: number;
    sqlMigrations: string[];
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SINGLE_DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MULTI_LABEL_DOMAIN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function isValidPreviewWildcardOrigin(entry: string): boolean {
  const normalized = entry.trim().replace(/\/+$/, '').toLowerCase();
  if (!normalized.startsWith('https://*.')) return false;
  const baseHost = normalized.slice('https://*.'.length);
  if (!baseHost || baseHost.includes('*') || baseHost.includes('/') || baseHost.includes(':')) {
    return false;
  }
  return MULTI_LABEL_DOMAIN_REGEX.test(baseHost);
}

function matchesPreviewWildcard(origin: string, pattern: string): boolean {
  if (!isValidPreviewWildcardOrigin(pattern)) return false;
  const normalized = origin.trim().replace(/\/+$/, '').toLowerCase();
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '' || parsed.origin.toLowerCase() !== normalized) {
    return false;
  }
  const baseHost = pattern.trim().replace(/\/+$/, '').toLowerCase().slice('https://*.'.length);
  const suffix = `.${baseHost}`;
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith(suffix)) return false;
  return SINGLE_DNS_LABEL_REGEX.test(host.slice(0, -suffix.length));
}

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
    /replace_with_/i.test(trimmed) ||
    /\.example(\b|\/|$)/i.test(trimmed)
  );
}

export function validateWranglerConfig(
  config: Record<string, any>,
  options: { mode?: ValidatorMode; rootDir?: string; pagesConfig?: Record<string, any> } = {},
): WranglerValidationResult {
  const mode: ValidatorMode = options.mode ?? 'template';
  const rootDir = options.rootDir ?? process.cwd();
  const workerEntry = path.join(rootDir, 'src/server/cloudflare/worker.ts');
  const migrationsDir = path.join(rootDir, 'migrations');
  const publicHeadersPath = path.join(rootDir, 'public/_headers');
  const publicRoutesPath = path.join(rootDir, 'public/_routes.json');
  const pagesFunctionPath = path.join(rootDir, 'functions/api/[[path]].ts');
  const rootPagesConfigPath = path.join(rootDir, 'wrangler.jsonc');
  const pagesConfigPath = path.join(rootDir, 'wrangler.pages.jsonc');
  const distDir = path.join(rootDir, 'dist');
  const EXPECTED_ACCOUNT_ID = '0173b700012a7e135f199abc24629722';

  const errors: string[] = [];
  const placeholders: string[] = [];
  const check = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg);
  };

  // 1. Backend Worker entry point, account_id & no duplicate frontend hosting on Worker
  check(
    config.account_id === EXPECTED_ACCOUNT_ID,
    `wrangler.worker.jsonc account_id must be ${EXPECTED_ACCOUNT_ID}`,
  );
  check(
    config.main === 'src/server/cloudflare/worker.ts',
    'wrangler.worker.jsonc main must point to src/server/cloudflare/worker.ts',
  );
  check(fs.existsSync(workerEntry), 'Worker entry point src/server/cloudflare/worker.ts must exist');
  check(!config.assets, 'wrangler.worker.jsonc (backend API Worker) must not host frontend assets; Cloudflare Pages hosts dist/');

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

  // 3. Backend Worker Production & Preview environment completeness & isolation
  const preview = config.env?.preview;
  const production = config.env?.production;
  check(Boolean(preview), 'wrangler.jsonc must define env.preview');
  check(Boolean(production), 'wrangler.jsonc must define env.production');
  check(
    Boolean(production?.name) && production?.name !== preview?.name && production?.name !== config.name,
    'env.production.name must be distinct from root and env.preview.name',
  );
  check(
    Boolean(preview?.name) && preview?.name !== production?.name && preview?.name !== config.name,
    'env.preview.name must be distinct from root and env.production.name',
  );
  check(
    production?.workers_dev === false,
    'env.production.workers_dev must be false (frontend is hosted on Cloudflare Pages and calls Worker via Service Binding)',
  );
  check(
    preview?.workers_dev === false,
    'env.preview.workers_dev must be false (frontend is hosted on *.pages.dev and calls Worker via Service Binding)',
  );
  check(production?.vars?.ENVIRONMENT === 'production', 'env.production.vars.ENVIRONMENT must be "production"');
  check(preview?.vars?.ENVIRONMENT === 'preview', 'env.preview.vars.ENVIRONMENT must be "preview"');
  check(
    preview?.vars?.PREVIEW_PREMIUM_FREE_FOR_ALL === 'true',
    'env.preview.vars.PREVIEW_PREMIUM_FREE_FOR_ALL must be "true"',
  );

  const previewD1 = preview?.d1_databases?.find((d: any) => d.binding === 'MERIDIAN_DB');
  const rootD1 = config.d1_databases?.find((d: any) => d.binding === 'MERIDIAN_DB');
  const prodD1 = production?.d1_databases?.find((d: any) => d.binding === 'MERIDIAN_DB');
  check(Boolean(prodD1), 'env.production.d1_databases must declare MERIDIAN_DB binding');
  check(
    prodD1?.database_name === 'meridian-premium-db',
    'env.production MERIDIAN_DB must use database_name "meridian-premium-db"',
  );
  check(prodD1?.migrations_dir === 'migrations', 'env.production MERIDIAN_DB must set migrations_dir: "migrations"');
  check(Boolean(previewD1), 'env.preview.d1_databases must declare MERIDIAN_DB binding');
  check(
    previewD1?.database_name === 'meridian-premium-db-preview',
    'env.preview MERIDIAN_DB must use dedicated database_name "meridian-premium-db-preview"',
  );
  check(previewD1?.migrations_dir === 'migrations', 'env.preview MERIDIAN_DB must set migrations_dir: "migrations"');

  if (previewD1?.database_name && prodD1?.database_name) {
    check(previewD1.database_name !== prodD1.database_name, 'Preview and Production D1 database_name must not overlap');
  }
  if (previewD1?.database_id && prodD1?.database_id && !isPlaceholderValue(previewD1.database_id) && !isPlaceholderValue(prodD1.database_id)) {
    check(previewD1.database_id !== prodD1.database_id, 'Preview and Production D1 database_id must not overlap');
  }
  if (previewD1?.database_id && rootD1?.database_id && !isPlaceholderValue(previewD1.database_id) && !isPlaceholderValue(rootD1.database_id)) {
    check(previewD1.database_id !== rootD1.database_id, 'Preview and default/dev D1 database_id must not overlap');
  }

  check(config.ai?.binding === 'AI', 'wrangler.worker.jsonc must declare root ai.binding "AI" for required Community screening');
  check(preview?.ai?.binding === 'AI', 'env.preview must declare ai.binding "AI" for required Community screening');
  check(production?.ai?.binding === 'AI', 'env.production must declare ai.binding "AI" for required Community screening');

  const requiredDoBindings = ['SESSION_COORDINATOR', 'GLOBAL_QUOTA_COORDINATOR', 'USER_SYNC_COORDINATOR'];
  const prodDoBindings: string[] = (production?.durable_objects?.bindings ?? []).map((b: any) => b.name);
  for (const name of requiredDoBindings) {
    check(prodDoBindings.includes(name), `env.production.durable_objects.bindings must include ${name}`);
  }
  const previewDoBindings: string[] = (preview?.durable_objects?.bindings ?? []).map((b: any) => b.name);
  for (const name of requiredDoBindings) {
    check(previewDoBindings.includes(name), `env.preview.durable_objects.bindings must include ${name}`);
  }

  const requiredRateLimits = ['EDGE_API_RATE_LIMITER', 'EDGE_AI_RATE_LIMITER', 'EDGE_AUTH_TEST_RATE_LIMITER'];
  const prodRateLimits: Array<{ name: string; namespace_id?: string }> = production?.ratelimits ?? [];
  const prodRateLimitNames = prodRateLimits.map((r) => r.name);
  for (const name of requiredRateLimits) {
    check(prodRateLimitNames.includes(name), `env.production.ratelimits must include ${name}`);
  }
  const previewRateLimits: Array<{ name: string; namespace_id?: string }> = preview?.ratelimits ?? [];
  const previewRateLimitNames = previewRateLimits.map((r) => r.name);
  for (const name of requiredRateLimits) {
    check(previewRateLimitNames.includes(name), `env.preview.ratelimits must include ${name}`);
  }

  const rootRateLimitIds = new Set((config.ratelimits ?? []).map((r: any) => String(r.namespace_id ?? '')));
  const previewRateLimitIds = new Set(previewRateLimits.map((r) => String(r.namespace_id ?? '')));
  for (const rl of previewRateLimits) {
    if (rl.namespace_id && rootRateLimitIds.has(String(rl.namespace_id))) {
      errors.push(`env.preview ratelimit ${rl.name} namespace_id (${rl.namespace_id}) overlaps root configuration`);
    }
  }
  for (const rl of prodRateLimits) {
    if (rl.namespace_id && rootRateLimitIds.has(String(rl.namespace_id))) {
      errors.push(`env.production ratelimit ${rl.name} namespace_id (${rl.namespace_id}) overlaps root configuration`);
    }
    if (rl.namespace_id && previewRateLimitIds.has(String(rl.namespace_id))) {
      errors.push(`env.production ratelimit ${rl.name} namespace_id (${rl.namespace_id}) overlaps env.preview configuration`);
    }
  }

  const previewOrigins = String(preview?.vars?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  const prodOrigins = String(production?.vars?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);

  check(previewOrigins.length > 0, 'env.preview.vars.ALLOWED_ORIGINS must not be empty');
  for (const origin of previewOrigins) {
    if (isPlaceholderValue(origin)) {
      errors.push(`env.preview.vars.ALLOWED_ORIGINS contains a placeholder (${origin})`);
      continue;
    }
    if (origin.includes('*')) {
      if (!isValidPreviewWildcardOrigin(origin)) {
        errors.push(
          `env.preview.vars.ALLOWED_ORIGINS contains an invalid wildcard pattern (${origin}); only single-label https://*.<domain> patterns are permitted`,
        );
      } else {
        for (const prodOrigin of prodOrigins) {
          if (matchesPreviewWildcard(prodOrigin, origin)) {
            errors.push(
              `env.preview ALLOWED_ORIGINS (${origin}) overlaps env.production ALLOWED_ORIGINS (${prodOrigin})`,
            );
          }
        }
      }
      continue;
    }
    let parsedPreview: URL | null = null;
    try {
      parsedPreview = new URL(origin);
    } catch {
      parsedPreview = null;
    }
    if (!parsedPreview || parsedPreview.protocol !== 'https:' || parsedPreview.origin.toLowerCase() !== origin) {
      errors.push(`env.preview.vars.ALLOWED_ORIGINS must use strict https:// origins (got: ${origin})`);
    }
    if (prodOrigins.includes(origin)) {
      errors.push(`env.preview ALLOWED_ORIGINS (${origin}) overlaps env.production ALLOWED_ORIGINS`);
    }
  }

  for (const origin of prodOrigins) {
    if (origin.includes('*')) {
      errors.push(`env.production.vars.ALLOWED_ORIGINS must NOT contain wildcard patterns (${origin})`);
    }
  }

  // 4. Cloudflare Pages configuration, _routes.json, _headers, and Service Binding proxy
  check(fs.existsSync(publicHeadersPath), 'public/_headers must exist for Cloudflare Pages CSP & PWA headers');
  check(fs.existsSync(publicRoutesPath), 'public/_routes.json must exist to restrict Pages Functions to /api/*');
  check(fs.existsSync(pagesFunctionPath), 'functions/api/[[path]].ts Pages Function proxy must exist');

  if (fs.existsSync(publicRoutesPath)) {
    try {
      const routesJson = JSON.parse(fs.readFileSync(publicRoutesPath, 'utf8')) as {
        version?: number;
        include?: string[];
        exclude?: string[];
      };
      check(routesJson.version === 1, 'public/_routes.json version must be 1');
      check(
        Array.isArray(routesJson.include) &&
          routesJson.include.length === 1 &&
          routesJson.include[0] === '/api/*',
        'public/_routes.json include must be strictly ["/api/*"] so static assets never invoke Functions',
      );
    } catch {
      errors.push('public/_routes.json is not valid JSON');
    }
  }

  let pagesConfig: Record<string, any> | undefined = options.pagesConfig;
  if (!pagesConfig) {
    const activePagesPath = fs.existsSync(rootPagesConfigPath) ? rootPagesConfigPath : pagesConfigPath;
    check(fs.existsSync(activePagesPath), 'wrangler.jsonc (Pages config) must exist for Cloudflare Pages frontend hosting');
    if (fs.existsSync(activePagesPath)) {
      pagesConfig = JSON.parse(stripJsoncComments(fs.readFileSync(activePagesPath, 'utf8'))) as Record<string, any>;
    }
  }

  let pagesProductionService: string | undefined;
  let pagesPreviewService: string | undefined;
  if (pagesConfig) {
    check(!('account_id' in pagesConfig), 'Pages config must not set account_id (unsupported by Cloudflare Pages Wrangler validation)');
    check(pagesConfig.name === 'vossan-ai', 'Pages config name must be "vossan-ai"');
    check(pagesConfig.pages_build_output_dir === './dist', 'Pages config pages_build_output_dir must be "./dist"');
    check(!pagesConfig.d1_databases, 'Pages config must not duplicate D1 bindings (owned by backend Worker)');
    check(!pagesConfig.durable_objects, 'Pages config must not duplicate Durable Object bindings (owned by backend Worker)');

    const pTopSvc = pagesConfig.services?.find((s: any) => s.binding === 'MERIDIAN_API');
    const pPrevSvc = pagesConfig.env?.preview?.services?.find((s: any) => s.binding === 'MERIDIAN_API');
    const pProdSvc = pagesConfig.env?.production?.services?.find((s: any) => s.binding === 'MERIDIAN_API');
    pagesProductionService = pProdSvc?.service;
    pagesPreviewService = pPrevSvc?.service;
    check(
      pTopSvc?.service === production?.name,
      `Pages config top-level MERIDIAN_API service must target Production Worker ("${production?.name}")`,
    );
    check(
      pPrevSvc?.service === preview?.name,
      `Pages config env.preview MERIDIAN_API service must target Preview Worker ("${preview?.name}")`,
    );
    check(
      pProdSvc?.service === production?.name,
      `Pages config env.production MERIDIAN_API service must target Production Worker ("${production?.name}")`,
    );
    check(
      Boolean(pPrevSvc?.service) && pPrevSvc?.service !== pProdSvc?.service,
      'Pages Preview and Production MERIDIAN_API Service Bindings must not point to the same Worker',
    );
  }

  // 5. Production-first placeholder & deploy-readiness checks
  if (!prodD1 || isPlaceholderValue(prodD1.database_id) || !UUID_REGEX.test(String(prodD1.database_id))) {
    placeholders.push(
      `env.production.d1_databases[0].database_id is not a real Cloudflare D1 UUID (current: "${prodD1?.database_id ?? ''}")`,
    );
  }
  if (isPlaceholderValue(production?.vars?.ALLOWED_ORIGINS)) {
    placeholders.push(
      `env.production.vars.ALLOWED_ORIGINS still contains a placeholder (current: "${production?.vars?.ALLOWED_ORIGINS ?? ''}")`,
    );
  }
  if (isPlaceholderValue(production?.vars?.TURNSTILE_EXPECTED_HOSTNAME)) {
    placeholders.push(
      `env.production.vars.TURNSTILE_EXPECTED_HOSTNAME still contains a placeholder (current: "${production?.vars?.TURNSTILE_EXPECTED_HOSTNAME ?? ''}")`,
    );
  }

  // 6. Secret hygiene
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

  // 7. SQL migrations directory check (ordered)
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

  // 8. Strict deploy mode requires built dist/ Pages artifacts and zero remaining Production placeholders
  if (mode === 'strict-deploy') {
    for (const p of placeholders) {
      errors.push(`DEPLOY BLOCKER: ${p}`);
    }
    for (const rel of ['index.html', 'sw.js', 'manifest.webmanifest', '_headers', '_routes.json']) {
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
      productionName: production?.name,
      productionD1Name: prodD1?.database_name,
      previewName: preview?.name,
      previewD1Name: previewD1?.database_name,
      pagesProjectName: pagesConfig?.name,
      pagesProductionService,
      pagesPreviewService,
      doCount: prodDoBindings.length,
      rateLimitCount: prodRateLimits.length,
      sqlMigrations: migrationFiles,
    },
  };
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const strict = process.argv.includes('--strict-deploy');
  const mode: ValidatorMode = strict ? 'strict-deploy' : 'template';
  const workerPath = path.join(process.cwd(), 'wrangler.worker.jsonc');
  const wranglerPath = fs.existsSync(workerPath) ? workerPath : path.join(process.cwd(), 'wrangler.jsonc');
  const raw = fs.readFileSync(wranglerPath, 'utf8');
  const parsed = JSON.parse(stripJsoncComments(raw)) as Record<string, any>;
  const result = validateWranglerConfig(parsed, { mode, rootDir: process.cwd() });

  if (!result.ok) {
    console.error(`Wrangler/Pages Config Validation FAILED (mode=${mode}):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  if (result.placeholders.length > 0) {
    console.log(
      `PASS (TEMPLATE MODE — not yet deploy-ready): Worker + Pages config valid (pages=${result.summary.pagesProjectName}->${result.summary.pagesProductionService}, d1=${result.summary.productionD1Name}, DOs=${result.summary.doCount}, rateLimits=${result.summary.rateLimitCount}, sqlMigrations=${result.summary.sqlMigrations.join(', ')}).`,
    );
    console.log(`Remaining Production placeholders (${result.placeholders.length}) — run "npm run worker:config:check:deploy" after filling:`);
    for (const p of result.placeholders) console.log(`  - ${p}`);
  } else {
    console.log(
      `PASS (DEPLOY-READY): Worker + Pages config validated (pages=${result.summary.pagesProjectName}->${result.summary.pagesProductionService}, d1=${result.summary.productionD1Name}, DOs=${result.summary.doCount}, rateLimits=${result.summary.rateLimitCount}, sqlMigrations=${result.summary.sqlMigrations.join(', ')}).`,
    );
  }
}
