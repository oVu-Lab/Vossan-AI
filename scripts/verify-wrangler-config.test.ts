import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { stripJsoncComments, validateWranglerConfig } from './verify-wrangler-config';

function loadRepoWrangler(): Record<string, any> {
  const raw = fs.readFileSync(path.join(process.cwd(), 'wrangler.worker.jsonc'), 'utf8');
  return JSON.parse(stripJsoncComments(raw)) as Record<string, any>;
}

function loadRepoPagesWrangler(): Record<string, any> {
  const raw = fs.readFileSync(path.join(process.cwd(), 'wrangler.jsonc'), 'utf8');
  return JSON.parse(stripJsoncComments(raw)) as Record<string, any>;
}

describe('Cloudflare Worker + Pages Preview Configuration Validator', () => {
  it('1. Passes repository Production-first config with zero remaining Production placeholders', () => {
    const cfg = loadRepoWrangler();
    const res = validateWranglerConfig(cfg, { mode: 'strict-deploy' });
    assert.equal(res.ok, true, `Unexpected errors: ${res.errors.join('; ')}`);
    assert.equal(res.deployReady, true);
    assert.equal(res.placeholders.length, 0);
  });

  it('2. Blocks strict-deploy mode when Production D1 UUID placeholder remains', () => {
    const cfg = loadRepoWrangler();
    cfg.env.production.d1_databases[0].database_id = 'REPLACE_WITH_PRODUCTION_D1_DATABASE_ID';
    const res = validateWranglerConfig(cfg, { mode: 'strict-deploy' });
    assert.equal(res.ok, false);
    assert.equal(res.deployReady, false);
    assert.ok(res.errors.some((e) => e.includes('database_id')));
  });

  it('3. Passes strict-deploy mode when Production D1 UUID and Pages Production origin are filled in', () => {
    const cfg = loadRepoWrangler();
    const prodPagesHost = ['vossan-ai', 'pages', 'dev'].join('.');
    cfg.env.production.d1_databases[0].database_id = crypto.randomUUID();
    cfg.env.production.vars.ALLOWED_ORIGINS = `https://${prodPagesHost}`;
    cfg.env.production.vars.TURNSTILE_EXPECTED_HOSTNAME = prodPagesHost;
    const res = validateWranglerConfig(cfg, { mode: 'strict-deploy' });
    assert.equal(res.ok, true, `Expected pass, got errors: ${res.errors.join('; ')}`);
    assert.equal(res.deployReady, true);
    assert.equal(res.placeholders.length, 0);
  });

  it('4. Detects missing Preview bindings, missing DO migrations, and misconfigured Pages Service Binding', () => {
    const cfg = loadRepoWrangler();
    const pagesCfg = loadRepoPagesWrangler();
    cfg.env.preview.d1_databases = [];
    cfg.env.preview.durable_objects.bindings = [];
    cfg.migrations = [{ tag: 'v1', new_sqlite_classes: ['SessionCoordinatorDO'] }];
    pagesCfg.env.preview.services = [{ binding: 'MERIDIAN_API', service: 'vossan-ai-production' }];
    pagesCfg.account_id = '0173b700012a7e135f199abc24629722';
    const res = validateWranglerConfig(cfg, { mode: 'template', pagesConfig: pagesCfg });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('MERIDIAN_DB')));
    assert.ok(res.errors.some((e) => e.includes('SESSION_COORDINATOR')));
    assert.ok(res.errors.some((e) => e.includes('UserSyncCoordinatorDO')));
    assert.ok(res.errors.some((e) => e.includes('MERIDIAN_API')));
    assert.ok(res.errors.some((e) => e.includes('account_id')));
  });

  it('5. Detects Preview/Production configuration overlap and workers.dev frontend exposure', () => {
    const cfg = loadRepoWrangler();
    cfg.env.preview.workers_dev = true;
    cfg.env.preview.vars.ALLOWED_ORIGINS = cfg.env.production.vars.ALLOWED_ORIGINS;
    cfg.env.preview.ratelimits[0].namespace_id = cfg.ratelimits[0].namespace_id;
    cfg.env.preview.name = cfg.env.production.name;
    const res = validateWranglerConfig(cfg, { mode: 'template' });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('workers_dev must be false')));
    assert.ok(res.errors.some((e) => e.includes('overlaps env.production ALLOWED_ORIGINS')));
    assert.ok(res.errors.some((e) => e.includes('overlaps root configuration')));
    assert.ok(res.errors.some((e) => e.includes('env.preview.name must be distinct')));
  });

  it('6. Requires Workers AI binding "AI" across root, preview, and production', () => {
    const cfg = loadRepoWrangler();
    delete cfg.ai;
    delete cfg.env.preview.ai;
    delete cfg.env.production.ai;
    const res = validateWranglerConfig(cfg, { mode: 'template' });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('root ai.binding "AI"')));
    assert.ok(res.errors.some((e) => e.includes('env.preview must declare ai.binding "AI"')));
    assert.ok(res.errors.some((e) => e.includes('env.production must declare ai.binding "AI"')));
  });

  it('7. Accepts single-label preview wildcard ALLOWED_ORIGINS and rejects placeholders, http://, bare *, and invalid wildcards', () => {
    const validCfg = loadRepoWrangler();
    validCfg.env.preview.vars.ALLOWED_ORIGINS = 'https://*.vossan-ai.pages.dev';
    const okRes = validateWranglerConfig(validCfg, { mode: 'template' });
    assert.equal(okRes.ok, true, `Expected valid preview wildcard to pass, got: ${okRes.errors.join('; ')}`);

    for (const badPreviewOrigin of [
      'https://REPLACE_WITH_PREVIEW_BRANCH.vossan-ai.pages.dev',
      'http://d9751b77.vossan-ai.pages.dev',
      '*',
      'https://*',
      'https://*.*.vossan-ai.pages.dev',
    ]) {
      const badCfg = loadRepoWrangler();
      badCfg.env.preview.vars.ALLOWED_ORIGINS = badPreviewOrigin;
      const res = validateWranglerConfig(badCfg, { mode: 'template' });
      assert.equal(res.ok, false, `Expected preview ALLOWED_ORIGINS="${badPreviewOrigin}" to fail`);
    }
  });

  it('8. Strictly rejects wildcard patterns in env.production ALLOWED_ORIGINS', () => {
    for (const badProdOrigin of ['https://*.vossan-ai.pages.dev', '*']) {
      const cfg = loadRepoWrangler();
      cfg.env.production.vars.ALLOWED_ORIGINS = badProdOrigin;
      const res = validateWranglerConfig(cfg, { mode: 'template' });
      assert.equal(res.ok, false, `Expected production ALLOWED_ORIGINS="${badProdOrigin}" to fail`);
      assert.ok(
        res.errors.some((e) => e.includes('env.production.vars.ALLOWED_ORIGINS must NOT contain wildcard')),
        `Expected wildcard error, got: ${res.errors.join('; ')}`,
      );
    }
  });

  it('9. Rejects d1_databases and durable_objects duplicated in Pages config', () => {
    const cfg = loadRepoWrangler();
    const pagesCfg = loadRepoPagesWrangler();
    pagesCfg.d1_databases = [{ binding: 'meridian_premium_db_preview', database_name: 'meridian-premium-db-preview' }];
    pagesCfg.durable_objects = { bindings: [{ name: 'SESSION_COORDINATOR', class_name: 'SessionCoordinatorDO' }] };
    const res = validateWranglerConfig(cfg, { mode: 'template', pagesConfig: pagesCfg });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('Pages config must not duplicate D1 bindings')));
    assert.ok(res.errors.some((e) => e.includes('Pages config must not duplicate Durable Object bindings')));
  });
});
