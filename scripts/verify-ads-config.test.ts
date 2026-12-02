import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { ADS_ENV_KEYS, loadAdsEnv, readWranglerPagesAdsVars, validateAdsConfig } from './verify-ads-config.ts';

function makeEnv(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    [ADS_ENV_KEYS.publisherId]: undefined,
    [ADS_ENV_KEYS.slots.dashboard_footer]: undefined,
    [ADS_ENV_KEYS.slots.analytics_sidebar]: undefined,
    [ADS_ENV_KEYS.slots.challenges_banner]: undefined,
    [ADS_ENV_KEYS.slots.leaderboard_banner]: undefined,
    [ADS_ENV_KEYS.slots.community_feed_banner]: undefined,
    [ADS_ENV_KEYS.testMode]: undefined,
    ...overrides,
  };
}

test('verify-ads-config: blank config is valid and disabled (fail closed)', () => {
  const result = validateAdsConfig(makeEnv(), { mode: 'template' });
  assert.equal(result.ok, true);
  assert.equal(result.enabled, false);
  assert.deepEqual(result.errors, []);
});

test('verify-ads-config: fully valid config passes', () => {
  const result = validateAdsConfig(
    makeEnv({
      [ADS_ENV_KEYS.publisherId]: 'ca-pub-1234567890123456',
      [ADS_ENV_KEYS.slots.dashboard_footer]: '1234567890',
      [ADS_ENV_KEYS.slots.analytics_sidebar]: '2345678901',
      [ADS_ENV_KEYS.slots.challenges_banner]: '3456789012',
      [ADS_ENV_KEYS.slots.leaderboard_banner]: '4567890123',
      [ADS_ENV_KEYS.slots.community_feed_banner]: '5678901234',
      [ADS_ENV_KEYS.testMode]: 'false',
    }),
    { mode: 'strict-deploy' },
  );
  assert.equal(result.ok, true);
  assert.equal(result.enabled, true);
  assert.deepEqual(result.errors, []);
});

test('verify-ads-config: publisher-only config passes with warning for site verification', () => {
  const result = validateAdsConfig(
    makeEnv({
      [ADS_ENV_KEYS.publisherId]: 'ca-pub-7845634971708717',
    }),
    { mode: 'template' },
  );
  assert.equal(result.ok, true);
  assert.equal(result.enabled, true);
  assert.equal(result.summary.publisherConfigured, true);
  assert.deepEqual(result.summary.configuredSlots, []);
  assert.deepEqual(result.errors, []);
  assert.ok(result.warnings.some((w) => w.includes('site verification')));
});

test('verify-ads-config: invalid publisher is rejected', () => {
  const result = validateAdsConfig(
    makeEnv({
      [ADS_ENV_KEYS.publisherId]: 'pub-bad',
    }),
    { mode: 'template' },
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('VITE_ADSENSE_PUBLISHER_ID')));
});

test('verify-ads-config: invalid slot is rejected', () => {
  const result = validateAdsConfig(
    makeEnv({
      [ADS_ENV_KEYS.publisherId]: 'ca-pub-1234567890123456',
      [ADS_ENV_KEYS.slots.dashboard_footer]: 'abc',
    }),
    { mode: 'template' },
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('VITE_ADSENSE_SLOT_DASHBOARD_FOOTER')));
});

test('verify-ads-config: invalid test mode is rejected', () => {
  const result = validateAdsConfig(
    makeEnv({
      [ADS_ENV_KEYS.publisherId]: 'ca-pub-1234567890123456',
      [ADS_ENV_KEYS.slots.dashboard_footer]: '1234567890',
      [ADS_ENV_KEYS.testMode]: 'yes',
    }),
    { mode: 'template' },
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('VITE_ADSENSE_TEST_MODE')));
});

test('verify-ads-config: test mode true is rejected in strict-deploy', () => {
  const result = validateAdsConfig(
    makeEnv({
      [ADS_ENV_KEYS.publisherId]: 'ca-pub-1234567890123456',
      [ADS_ENV_KEYS.slots.dashboard_footer]: '1234567890',
      [ADS_ENV_KEYS.testMode]: 'true',
    }),
    { mode: 'strict-deploy' },
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('strict-deploy')));
});

test('verify-ads-config: warns on unknown VITE_ADSENSE_* key', () => {
  const result = validateAdsConfig(
    makeEnv({
      VITE_ADSENSE_ENABLED: 'true',
    }) as Record<string, string | undefined>,
    { mode: 'template' },
  );
  assert.ok(result.warnings.some((e) => e.includes('VITE_ADSENSE_ENABLED')));
});

test('verify-ads-config: warns when consumed key is missing from .env.example', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ads-config-'));
  fs.writeFileSync(path.join(tmp, '.env.example'), 'VITE_ADSENSE_PUBLISHER_ID=\n', 'utf8');
  const result = validateAdsConfig(makeEnv(), { mode: 'template', rootDir: tmp });
  assert.ok(result.warnings.some((e) => e.includes('VITE_ADSENSE_SLOT_DASHBOARD_FOOTER')));
});

test('verify-ads-config: reads public VITE_ADSENSE_* vars from wrangler.jsonc for production and isolates preview', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ads-wrangler-'));
  fs.writeFileSync(
    path.join(tmp, 'wrangler.jsonc'),
    JSON.stringify({
      name: 'vossan-ai',
      pages_build_output_dir: './dist',
      env: {
        preview: { services: [{ binding: 'MERIDIAN_API', service: 'vossan-ai-preview' }] },
        production: {
          vars: { VITE_ADSENSE_PUBLISHER_ID: 'ca-pub-7845634971708717' },
          services: [{ binding: 'MERIDIAN_API', service: 'vossan-ai-production' }],
        },
      },
    }),
    'utf8',
  );

  const prodVars = readWranglerPagesAdsVars(tmp, 'production', {});
  assert.equal(prodVars.VITE_ADSENSE_PUBLISHER_ID, 'ca-pub-7845634971708717');

  const previewVars = readWranglerPagesAdsVars(tmp, 'production', {
    CF_PAGES: '1',
    CF_PAGES_BRANCH: 'feature/test',
  });
  assert.equal(previewVars.VITE_ADSENSE_PUBLISHER_ID, undefined);

  const loadedProd = loadAdsEnv(tmp, 'production', {});
  assert.equal(loadedProd.VITE_ADSENSE_PUBLISHER_ID, 'ca-pub-7845634971708717');

  const overridden = loadAdsEnv(tmp, 'production', {
    VITE_ADSENSE_PUBLISHER_ID: 'ca-pub-9999999999999999',
  });
  assert.equal(overridden.VITE_ADSENSE_PUBLISHER_ID, 'ca-pub-9999999999999999');
});
