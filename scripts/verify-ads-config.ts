import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';

export type AdsConfigMode = 'template' | 'strict-deploy';

export interface AdsConfigValidationResult {
  ok: boolean;
  mode: AdsConfigMode;
  enabled: boolean;
  errors: string[];
  warnings: string[];
  summary: {
    publisherConfigured: boolean;
    configuredSlots: string[];
    missingSlotIds: string[];
    testMode: boolean;
  };
}

export const ADS_ENV_KEYS = {
  publisherId: 'VITE_ADSENSE_PUBLISHER_ID',
  slots: {
    dashboard_footer: 'VITE_ADSENSE_SLOT_DASHBOARD_FOOTER',
    analytics_sidebar: 'VITE_ADSENSE_SLOT_ANALYTICS_SIDEBAR',
    challenges_banner: 'VITE_ADSENSE_SLOT_CHALLENGES_BANNER',
    leaderboard_banner: 'VITE_ADSENSE_SLOT_LEADERBOARD_BANNER',
    community_feed_banner: 'VITE_ADSENSE_SLOT_COMMUNITY_FEED_BANNER',
  },
  testMode: 'VITE_ADSENSE_TEST_MODE',
} as const;

const VALID_PUBLISHER_REGEX = /^ca-pub-\d{10,20}$/;
const VALID_SLOT_REGEX = /^\d{6,16}$/;

/**
 * Google's fixed AdSense publisher app-id for ads.txt records.
 * https://support.google.com/admanager/answer/6384725
 */
export const GOOGLE_ADSENSE_ADS_TXT_APP_ID = 'f08c47fec0942fa0';

/** The <meta name> Google reads to confirm AdSense site ownership. */
export const ADSENSE_VERIFICATION_META_NAME = 'google-adsense-account';

/**
 * Single source of truth for the ads.txt body emitted into the production build.
 * ads.txt declares the account id without the `ca-` prefix used by the JS client id,
 * so `ca-pub-123` must be written as `pub-123`.
 * Returns null when the publisher id is absent or malformed so callers emit no file
 * rather than an invalid one.
 */
export function buildAdsTxtContents(publisherId: string | null | undefined): string | null {
  const trimmed = publisherId?.trim();
  if (!trimmed || !VALID_PUBLISHER_REGEX.test(trimmed)) return null;
  const accountId = trimmed.replace(/^ca-/, '');
  return `google.com, ${accountId}, DIRECT, ${GOOGLE_ADSENSE_ADS_TXT_APP_ID}\n`;
}

const CONSUMED_VITE_ADSENSE_KEYS = new Set<string>([
  ADS_ENV_KEYS.publisherId,
  ...Object.values(ADS_ENV_KEYS.slots),
  ADS_ENV_KEYS.testMode,
]);

function readEnvString(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function readAdsConfigFromEnv(
  env: Record<string, string | undefined>,
): {
  publisherId: string | null;
  slots: Record<string, string | null>;
  testModeRaw: string | null;
  testMode: boolean;
} {
  const slots = Object.fromEntries(
    Object.entries(ADS_ENV_KEYS.slots).map(([placementId, envKey]) => [placementId, readEnvString(env[envKey])]),
  );
  const testModeRaw = readEnvString(env[ADS_ENV_KEYS.testMode]);
  return {
    publisherId: readEnvString(env[ADS_ENV_KEYS.publisherId]),
    slots,
    testModeRaw,
    testMode: testModeRaw === 'true',
  };
}

function stripJsoncComments(input: string): string {
  return input
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Reads public VITE_ADSENSE_* build-time variables from wrangler.jsonc (or wrangler.pages.jsonc).
 * Cloudflare Pages locks plain-text Dashboard env vars when wrangler.jsonc is present, and
 * Wrangler `vars` are not reliably exported to the Vite build shell. Bridging them here makes
 * version-controlled public Pages config deterministic in both Cloudflare Pages and local builds.
 */
export function readWranglerPagesAdsVars(
  rootDir = process.cwd(),
  mode = process.env.NODE_ENV ?? 'production',
  processEnv: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const candidates = [path.join(rootDir, 'wrangler.jsonc'), path.join(rootDir, 'wrangler.pages.jsonc')];
  const configPath = candidates.find((p) => fs.existsSync(p));
  if (!configPath) return {};

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(stripJsoncComments(fs.readFileSync(configPath, 'utf8'))) as Record<string, any>;
  } catch {
    return {};
  }

  const isPagesPreview =
    processEnv.CF_PAGES === '1' &&
    typeof processEnv.CF_PAGES_BRANCH === 'string' &&
    processEnv.CF_PAGES_BRANCH.length > 0 &&
    processEnv.CF_PAGES_BRANCH !== 'main';
  const targetEnvName = isPagesPreview ? 'preview' : mode === 'production' ? 'production' : null;
  const scopedVars = targetEnvName ? parsed.env?.[targetEnvName]?.vars : undefined;
  const rawVars = {
    ...(parsed.vars && typeof parsed.vars === 'object' ? parsed.vars : {}),
    ...(scopedVars && typeof scopedVars === 'object' ? scopedVars : {}),
  };

  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawVars)) {
    if (key.startsWith('VITE_ADSENSE_') && typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

export function loadAdsEnv(
  rootDir = process.cwd(),
  mode = process.env.NODE_ENV ?? 'production',
  processEnv: Record<string, string | undefined> = process.env,
): Record<string, string> {
  // Precedence (lowest to highest):
  // 1. wrangler.jsonc Pages env.<mode>.vars (version-controlled public VITE_ADSENSE_* values)
  // 2. .env / .env.[mode] / .env.local files via Vite loadEnv
  // 3. process.env (explicit CI or build-system overrides)
  const wranglerVars = readWranglerPagesAdsVars(rootDir, mode, processEnv);
  const fileEnv = loadEnv(mode, rootDir, 'VITE_');
  const merged: Record<string, string> = { ...wranglerVars, ...fileEnv };
  for (const [key, value] of Object.entries(processEnv)) {
    if (key.startsWith('VITE_') && typeof value === 'string') {
      merged[key] = value;
    }
  }
  return merged;
}

export function validateAdsConfig(
  env: Record<string, string | undefined>,
  options: { mode?: AdsConfigMode; rootDir?: string } = {},
): AdsConfigValidationResult {
  const mode = options.mode ?? 'template';
  const rootDir = options.rootDir ?? process.cwd();
  const errors: string[] = [];
  const warnings: string[] = [];
  const config = readAdsConfigFromEnv(env);

  const configuredSlots = Object.entries(config.slots)
    .filter(([, value]) => value !== null)
    .map(([placementId]) => placementId);
  const missingSlotIds = Object.entries(config.slots)
    .filter(([, value]) => value === null)
    .map(([placementId]) => placementId);

  const anyValueConfigured =
    config.publisherId !== null || configuredSlots.length > 0 || config.testModeRaw !== null;
  const enabled = anyValueConfigured;

  if (config.publisherId !== null && !VALID_PUBLISHER_REGEX.test(config.publisherId)) {
    errors.push(
      `${ADS_ENV_KEYS.publisherId} is invalid (${JSON.stringify(config.publisherId)}). Expected format: ca-pub-<10-20 digits>.`,
    );
  }

  for (const [placementId, envKey] of Object.entries(ADS_ENV_KEYS.slots)) {
    const value = config.slots[placementId];
    if (value !== null && !VALID_SLOT_REGEX.test(value)) {
      errors.push(`${envKey} is invalid (${JSON.stringify(value)}). Expected 6-16 digits.`);
    }
  }

  if (config.testModeRaw !== null && config.testModeRaw !== 'true' && config.testModeRaw !== 'false') {
    errors.push(
      `${ADS_ENV_KEYS.testMode} must be exactly "true" or "false" when set; received ${JSON.stringify(config.testModeRaw)}.`,
    );
  }

  if (config.testMode && mode === 'strict-deploy') {
    errors.push(`${ADS_ENV_KEYS.testMode}=true is not allowed in strict-deploy mode.`);
  }

  if (anyValueConfigured && config.publisherId === null) {
    errors.push(
      `${ADS_ENV_KEYS.publisherId} is required when any VITE_ADSENSE_* value is configured. Clear all ad vars to keep ads disabled.`,
    );
  }

  if (config.publisherId !== null && configuredSlots.length === 0) {
    warnings.push(
      'VITE_ADSENSE_PUBLISHER_ID is set without any VITE_ADSENSE_SLOT_* IDs; site verification metadata will be emitted while manual ad placements remain disabled (fail closed).',
    );
  }

  const extraAdKeys = Object.keys(env)
    .filter((key) => key.startsWith('VITE_ADSENSE_'))
    .filter((key) => !CONSUMED_VITE_ADSENSE_KEYS.has(key))
    .sort();
  for (const key of extraAdKeys) {
    warnings.push(`${key} is set but not consumed by source; remove it to avoid configuration drift.`);
  }

  const envExamplePath = path.join(rootDir, '.env.example');
  if (fs.existsSync(envExamplePath)) {
    const example = fs.readFileSync(envExamplePath, 'utf8');
    for (const key of CONSUMED_VITE_ADSENSE_KEYS) {
      if (!new RegExp(`^${key}=`, 'm').test(example)) {
        warnings.push(`${key} is consumed by source but missing from .env.example.`);
      }
    }
    const exampleAdKeys = example
      .split(/\r?\n/)
      .map((line) => line.match(/^(VITE_ADSENSE_[A-Z0-9_]+)=/)?.[1])
      .filter((key): key is string => Boolean(key));
    for (const key of exampleAdKeys) {
      if (!CONSUMED_VITE_ADSENSE_KEYS.has(key)) {
        warnings.push(`${key} appears in .env.example but is not consumed by source.`);
      }
    }
  }

  if (!anyValueConfigured) {
    warnings.push('AdSense build-time config is blank; ad runtime will fail closed (no ads).');
  }

  return {
    ok: errors.length === 0,
    mode,
    enabled,
    errors,
    warnings,
    summary: {
      publisherConfigured: config.publisherId !== null && VALID_PUBLISHER_REGEX.test(config.publisherId),
      configuredSlots,
      missingSlotIds,
      testMode: config.testMode,
    },
  };
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const strict = process.argv.includes('--strict-deploy');
  const mode: AdsConfigMode = strict ? 'strict-deploy' : 'template';
  const env = loadAdsEnv(process.cwd(), process.env.NODE_ENV ?? 'production');
  const result = validateAdsConfig(env, { mode, rootDir: process.cwd() });

  for (const warning of result.warnings) {
    console.warn(`[ads-config] WARN: ${warning}`);
  }
  if (!result.ok) {
    console.error(`AdSense Config Validation FAILED (mode=${mode}):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  if (!result.enabled) {
    console.log(`PASS (ads disabled): no VITE_ADSENSE_* values configured; runtime will fail closed.`);
  } else {
    console.log(
      `PASS: AdSense config valid (mode=${mode}, publisher=${result.summary.publisherConfigured ? 'set' : 'missing'}, slots=${result.summary.configuredSlots.length}, testMode=${result.summary.testMode}).`,
    );
  }
}
