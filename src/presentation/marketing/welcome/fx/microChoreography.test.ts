import assert from 'node:assert/strict';
import test from 'node:test';
import { dampedShakeOffset } from './microChoreography';

test('shake is limited to the impact and attenuated on mobile and lite', () => {
  assert.equal(dampedShakeOffset(-1, 3), 0);
  assert.equal(dampedShakeOffset(128, 3), 0);
  assert.equal(dampedShakeOffset(20, 3, { reduced: true }), 0);
  assert.equal(dampedShakeOffset(20, 3, { lite: true }), 0);
  const dsk = dampedShakeOffset(18, 3);
  const mob = dampedShakeOffset(18, 3, { mobile: true });
  assert.ok(Math.abs(dsk) > 0);
  assert.ok(Math.abs(mob - dsk * 0.5) < 1e-9);
});
