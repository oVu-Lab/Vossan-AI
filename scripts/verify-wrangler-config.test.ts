import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { stripJsoncComments, validateWranglerConfig } from './verify-wrangler-config';

function loadRepoWrangler(): Record<string, any> {
  const raw = fs.readFileSync(path.join(process.cwd(), 'wrangler.jsonc'), 'utf8');
  return JSON.parse(stripJsoncComments(raw)) as Record<string, any>;
}

describe('Cloudflare Wrangler Preview Configuration Validator', () => {
  it('1. Passes repository template in template mode while reporting remaining placeholders', () => {
    const cfg = loadRepoWrangler();
    const res = validateWranglerConfig(cfg, { mode: 'template' });
    assert.equal(res.ok, true);
    assert.equal(res.deployReady, false);
    assert.ok(res.placeholders.length >= 2);
  });

  it('2. Blocks repository template in strict-deploy mode when placeholders remain', () => {
    const cfg = loadRepoWrangler();
    const res = validateWranglerConfig(cfg, { mode: 'strict-deploy' });
    assert.equal(res.ok, false);
    assert.equal(res.deployReady, false);
    assert.ok(res.errors.some((e) => e.includes('database_id')));
    assert.ok(res.errors.some((e) => e.includes('ALLOWED_ORIGINS')));
  });

  it('3. Passes strict-deploy mode when Preview D1 UUID and Preview hostname are filled in', () => {
    const cfg = loadRepoWrangler();
    cfg.env.preview.d1_databases[0].database_id = crypto.randomUUID();
    cfg.env.preview.vars.ALLOWED_ORIGINS = 'https://preview.meridian-app.test';
    cfg.env.preview.vars.TURNSTILE_EXPECTED_HOSTNAME = 'preview.meridian-app.test';
    const res = validateWranglerConfig(cfg, { mode: 'strict-deploy' });
    assert.equal(res.ok, true, `Expected pass, got errors: ${res.errors.join('; ')}`);
    assert.equal(res.deployReady, true);
    assert.equal(res.placeholders.length, 0);
  });

  it('4. Detects missing Preview bindings, missing DO migrations, and invalid assets config', () => {
    const cfg = loadRepoWrangler();
    cfg.env.preview.d1_databases = [];
    cfg.env.preview.durable_objects.bindings = [];
    cfg.migrations = [{ tag: 'v1', new_sqlite_classes: ['SessionCoordinatorDO'] }];
    cfg.assets.run_worker_first = [];
    const res = validateWranglerConfig(cfg, { mode: 'template' });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('MERIDIAN_DB')));
    assert.ok(res.errors.some((e) => e.includes('SESSION_COORDINATOR')));
    assert.ok(res.errors.some((e) => e.includes('UserSyncCoordinatorDO')));
    assert.ok(res.errors.some((e) => e.includes('run_worker_first')));
  });

  it('5. Detects Preview/Production configuration overlap', () => {
    const cfg = loadRepoWrangler();
    cfg.env.preview.vars.ALLOWED_ORIGINS = cfg.env.production.vars.ALLOWED_ORIGINS;
    cfg.env.preview.ratelimits[0].namespace_id = cfg.ratelimits[0].namespace_id;
    cfg.env.preview.name = cfg.env.production.name;
    const res = validateWranglerConfig(cfg, { mode: 'template' });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('overlaps env.production ALLOWED_ORIGINS')));
    assert.ok(res.errors.some((e) => e.includes('overlaps root configuration')));
    assert.ok(res.errors.some((e) => e.includes('env.preview.name must be distinct')));
  });
});
