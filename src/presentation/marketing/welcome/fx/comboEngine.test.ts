import assert from 'node:assert/strict';
import test from 'node:test';
import { createPulseGate } from './comboEngine';

test('a strong event may follow selection immediately, never bypassing the strong-event cooldown', () => {
  const admit = createPulseGate();
  assert.ok(admit(1, 0));
  assert.equal(admit(2, 79), false);
  assert.ok(admit(2, 80));
  assert.ok(admit(3, 90));
  assert.equal(admit(1, 300), false);
  assert.equal(admit(4, 1889), false);
  assert.ok(admit(4, 1890));
  assert.equal(admit(1, 1200), false);
  assert.equal(admit(3, NaN), false);
});
