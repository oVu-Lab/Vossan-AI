import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const SCRIPT_PATH = path.join(process.cwd(), 'scripts/deploy-production.sh');

describe('Production Deployment Script (scripts/deploy-production.sh)', () => {
  it('1. Passes bash syntax validation (bash -n)', () => {
    execFileSync('bash', ['-n', SCRIPT_PATH], { stdio: 'pipe' });
  });

  it('2. Targets wrangler.worker.jsonc --env production for all Worker Wrangler commands (including secret list)', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');

    assert.ok(
      src.includes('npx wrangler secret list -c "$WORKER_CONFIG" --env production --format json'),
      'Stage 4 must pass -c "$WORKER_CONFIG" --env production so Wrangler does not reject it as a Pages project',
    );
    assert.ok(
      !src.includes('wrangler secret list --name='),
      'Must not call wrangler secret list --name= without -c wrangler.worker.jsonc',
    );
    assert.ok(
      src.includes('npx wrangler deployments list -c "$WORKER_CONFIG" --env production'),
      'Worker deployment checks must pass -c "$WORKER_CONFIG" --env production',
    );
    assert.ok(
      src.includes('npx wrangler versions list -c "$WORKER_CONFIG" --env production'),
      'Worker version checks must pass -c "$WORKER_CONFIG" --env production',
    );
  });

  it('3. Distinguishes Wrangler auth/API failures from missing secrets and provides exact secret put commands', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');
    assert.ok(src.includes('SECRET_LIST_EXIT != 0'));
    assert.ok(src.includes('Wrangler authentication/API error while listing secrets'));
    assert.ok(src.includes('npx wrangler secret put %s -c %s --env production'));
  });

  it('4. Stage 11 handles Wrangler relative timestamp statuses alongside Success/Active and checks failures first', () => {
    const src = fs.readFileSync(SCRIPT_PATH, 'utf8');
    assert.ok(src.includes('Failure|Failed|Error|Canceled'));
    assert.ok(src.includes('Building|Initializing|Cloning|Deploying|Queued'));
    assert.ok(src.includes('Success|Active|just now|'));
  });
});
