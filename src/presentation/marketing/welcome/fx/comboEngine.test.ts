import assert from 'node:assert/strict';
import test from 'node:test';
import { createPulseGate, samplePulse, SIGNALS } from './comboEngine';

test('selection and valid continuation warm the blades but cannot trigger a win', () => {
  for (const tier of [1, 2] as const) {
    assert.ok(samplePulse(tier, 20).heat > 0);
    assert.equal(samplePulse(tier, 80).winEnvelope, 0);
  }
  assert.ok(samplePulse(2, 30).heat > samplePulse(1, 30).heat);
});

test('first match and level hold briefly, then release and settle without residue', () => {
  for (const tier of [3, 4] as const) {
    const { hold, duration } = SIGNALS[tier];
    assert.equal(samplePulse(tier, hold).winEnvelope, 0);
    assert.equal(samplePulse(tier, hold + 90).winEnvelope, 1);
    assert.equal(samplePulse(tier, hold + 350).winEnvelope, 1);
    assert.ok(samplePulse(tier, hold + 450).winEnvelope < 1);
    assert.deepEqual(samplePulse(tier, duration), { heat: 0, charge: 0, winEnvelope: 0 });
  }
  assert.ok(samplePulse(4, 690).winEnvelope > samplePulse(3, 690).winEnvelope);
});

test('a strong event may follow selection immediately, never bypassing the strong-event cooldown', () => {
  const admit = createPulseGate();
  assert.ok(admit(1, 0));
  assert.equal(admit(2, 79), false);
  assert.ok(admit(2, 80));
  assert.ok(admit(3, 90));
  assert.equal(admit(1, 300), false);
  assert.ok(admit(2, 300, 'demo'));
  assert.equal(admit(1, 379, 'demo'), false);
  assert.ok(admit(4, 380, 'demo'));
  assert.equal(admit(2, 700, 'demo'), false);
  assert.equal(admit(4, 1889), false);
  assert.ok(admit(4, 1890));
  assert.equal(admit(1, 1200), false);
  assert.equal(admit(3, NaN), false);
});

test('first discoveries on other routes stay eligible inside the prior route cooldown', () => {
  const admit = createPulseGate();
  assert.ok(admit(3, 0, 'hero', 1));
  assert.ok(admit(3, 620, 'hero', 2));
  assert.ok(admit(3, 1200, 'hero', 0));
  assert.equal(admit(3, 1280, 'hero', 1), false);
});
