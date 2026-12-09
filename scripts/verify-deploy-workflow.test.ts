import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = process.cwd();

function stripJsonComments(input: string): string {
  return input
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

describe('Automated Worker deployment workflow & config alignment', () => {
  const workflowPath = path.join(REPO_ROOT, '.github/workflows/deploy-worker.yml');
  const ciWorkflowPath = path.join(REPO_ROOT, '.github/workflows/ci.yml');
  const workerConfigPath = path.join(REPO_ROOT, 'wrangler.worker.jsonc');
  const pagesConfigPath = path.join(REPO_ROOT, 'wrangler.pages.jsonc');
  const pkgPath = path.join(REPO_ROOT, 'package.json');

  it('deploy-worker.yml exists, only deploys from main after CI succeeds, and uses production environment + concurrency lock', () => {
    const yaml = fs.readFileSync(workflowPath, 'utf-8');
    const ciYaml = fs.readFileSync(ciWorkflowPath, 'utf-8');

    // CI workflow name matches workflow_run trigger
    assert.match(ciYaml, /^name:\s*CI\s*$/m);
    assert.match(yaml, /workflow_run:/);
    assert.match(yaml, /-\s*CI\b/);
    assert.match(yaml, /branches:\s*\n\s*-\s*main/);
    assert.match(yaml, /workflow_dispatch:/);

    // Must never deploy from PRs, forks, or non-main branches
    assert.doesNotMatch(yaml, /pull_request:/);
    assert.match(yaml, /github\.event\.workflow_run\.conclusion == 'success'/);
    assert.match(yaml, /github\.event\.workflow_run\.head_branch == 'main'/);
    assert.match(yaml, /github\.ref == 'refs\/heads\/main'/);
    assert.match(yaml, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);

    // Environment, permissions, concurrency
    assert.match(yaml, /environment:\s*production/);
    assert.match(yaml, /contents:\s*read/);
    assert.match(yaml, /cancel-in-progress:\s*false/);
  });

  it('runs verification gates, applies D1 migrations BEFORE deploying Worker, and smoke tests production endpoints', () => {
    const yaml = fs.readFileSync(workflowPath, 'utf-8');
    const migrateIdx = yaml.indexOf(
      'npx wrangler d1 migrations apply meridian-premium-db --remote --config wrangler.worker.jsonc --env production',
    );
    const deployIdx = yaml.indexOf(
      'npx wrangler deploy --config wrangler.worker.jsonc --env production',
    );
    const smokeRegionIdx = yaml.indexOf('https://vossan-ai.pages.dev/api/region-status');
    const smokeHealthIdx = yaml.indexOf('https://vossan-ai.pages.dev/api/ai/health');

    assert.ok(migrateIdx > 0, 'Expected D1 migration command in deploy-worker.yml');
    assert.ok(deployIdx > migrateIdx, 'D1 migrations MUST run before wrangler deploy');
    assert.ok(smokeRegionIdx > deployIdx, 'Region-status smoke test MUST run after deploy');
    assert.ok(smokeHealthIdx > deployIdx, 'AI health smoke test MUST run after deploy');

    assert.match(yaml, /npm run typecheck/);
    assert.match(yaml, /npm run test:worker/);
    assert.match(yaml, /npm run worker:bundle:check/);
    assert.match(yaml, /npm run worker:config:check:deploy/);
  });

  it('Worker name and production environment match Pages MERIDIAN_API service binding and wrangler is pinned exact', () => {
    const workerCfg = JSON.parse(stripJsonComments(fs.readFileSync(workerConfigPath, 'utf-8'))) as {
      env: { production: { name: string; d1_databases: Array<{ database_name: string }> } };
    };
    const pagesCfg = JSON.parse(stripJsonComments(fs.readFileSync(pagesConfigPath, 'utf-8'))) as {
      services: Array<{ binding: string; service: string }>;
      env: { production: { services: Array<{ binding: string; service: string }> } };
    };
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      devDependencies: Record<string, string>;
    };

    const prodWorkerName = workerCfg.env.production.name;
    const pagesProdService = pagesCfg.env.production.services.find((s) => s.binding === 'MERIDIAN_API')?.service;
    assert.equal(prodWorkerName, 'vossan-ai-production');
    assert.equal(pagesProdService, prodWorkerName);
    assert.equal(workerCfg.env.production.d1_databases[0]?.database_name, 'meridian-premium-db');

    // wrangler must be an exact pinned devDependency (no ^ or ~)
    const wranglerVer = pkg.devDependencies.wrangler;
    assert.ok(wranglerVer, 'wrangler must be in devDependencies');
    assert.match(wranglerVer, /^\d+\.\d+\.\d+$/, `wrangler version must be exact pinned, got ${wranglerVer}`);
  });

  it('contains zero hardcoded secret values in workflow or deployment docs', () => {
    const filesToCheck = [
      workflowPath,
      ciWorkflowPath,
      path.join(REPO_ROOT, 'docs/DEPLOYMENT.md'),
    ];
    const secretPatterns = [
      /sk_live_[A-Za-z0-9]{16,}/,
      /whsec_[A-Za-z0-9]{16,}/,
      /AIza[0-9A-Za-z_-]{35}/,
      /cfat_[A-Za-z0-9_-]{20,}/,
    ];
    for (const file of filesToCheck) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const pattern of secretPatterns) {
        assert.doesNotMatch(content, pattern, `Potential secret leaked in ${file}`);
      }
    }
  });
});
