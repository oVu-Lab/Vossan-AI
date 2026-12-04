import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyProductionReadiness } from './verify-production-readiness';

test('local production-readiness validator checks declared configuration without external access', () => {
  const report = verifyProductionReadiness();
  assert.equal(report.localConfiguration, 'PASS');
  assert.ok(report.checks.some((check) => check.id === 'bindings.d1' && check.status === 'PASS'));
  assert.ok(report.checks.some((check) => check.id === 'var.REQUIRE_STRICT_CSRF_TOKEN' && check.status === 'PASS'));
  assert.ok(report.remainsExternal.some((item) => item.includes('Applied D1 migration')));
});
