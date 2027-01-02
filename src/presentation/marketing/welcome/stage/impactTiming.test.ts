import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  IMPACT_COOLDOWN_MS,
  IMPACT_DURATION_MS,
  IMPACT_MAX_DELTA_Y,
  IMPACT_MAX_UV_RADIUS,
  ImpactTimingGate,
  WAVE_MIN_INTERVAL_MS,
  computeImpactUvDistance,
  limitImpactLuminanceDelta,
} from './impactTiming';

describe('ImpactTimingGate (§2.4 / §5.4)', () => {
  it('enforces 16ms impact window, 1800ms cooldown, and rejects rewind without reset()', () => {
    const gate = new ImpactTimingGate();
    const base = { isT3: true, reducedMotion: false, highContrast: false, frameStable: true };

    assert.equal(gate.triggerImpact({ ...base, nowMs: 1000 }), true);
    assert.equal(gate.getImpactAgeSec(1008), 0.008);
    assert.equal(gate.getImpactAgeSec(1000 + IMPACT_DURATION_MS), -1);

    // Cooldown rejects inside 1800ms
    assert.equal(gate.triggerImpact({ ...base, nowMs: 1000 + IMPACT_COOLDOWN_MS - 1 }), false);
    // Rewind bypass strictly rejected
    assert.equal(gate.triggerImpact({ ...base, nowMs: 500 }), false);
    // Allowed after cooldown
    assert.equal(gate.triggerImpact({ ...base, nowMs: 1000 + IMPACT_COOLDOWN_MS }), true);

    // Explicit reset clears cooldown
    gate.reset();
    assert.equal(gate.triggerImpact({ ...base, nowMs: 0 }), true);
  });

  it('rejects impacts for non-T3, reducedMotion, highContrast, or unstable frames', () => {
    const gate = new ImpactTimingGate();
    assert.equal(gate.triggerImpact({ nowMs: 2000, isT3: false, reducedMotion: false, highContrast: false, frameStable: true }), false);
    assert.equal(gate.triggerImpact({ nowMs: 2000, isT3: true, reducedMotion: true, highContrast: false, frameStable: true }), false);
    assert.equal(gate.triggerImpact({ nowMs: 2000, isT3: true, reducedMotion: false, highContrast: true, frameStable: true }), false);
    assert.equal(gate.triggerImpact({ nowMs: 2000, isT3: true, reducedMotion: false, highContrast: false, frameStable: false }), false);
  });

  it('enforces 358ms minimum wave interval', () => {
    const gate = new ImpactTimingGate();
    assert.equal(gate.triggerWave(1000, false), true);
    assert.equal(gate.triggerWave(1000 + WAVE_MIN_INTERVAL_MS - 1, false), false);
    assert.equal(gate.triggerWave(1000 + WAVE_MIN_INTERVAL_MS, false), true);
    assert.equal(gate.triggerWave(2000, true), false);
  });

  it('limits UV radius to <= 0.211 and luminance delta to <= 0.08', () => {
    const d = computeImpactUvDistance([0.7, 0.5], [0.5, 0.5], 1440, 900);
    assert.ok(d > IMPACT_MAX_UV_RADIUS);
    const capped = limitImpactLuminanceDelta([0.1, 0.1, 0.1], [0.9, 0.9, 0.9]);
    const dy = 0.2126 * capped[0] + 0.7152 * capped[1] + 0.0722 * capped[2];
    assert.ok(dy <= IMPACT_MAX_DELTA_Y + 1e-6);
  });
});
