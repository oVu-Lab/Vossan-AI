import assert from 'node:assert/strict';
import test from 'node:test';
import type { Policy } from '../juiceTypes';
import {
  EDIT_PRESS_EASE,
  EDIT_SETTLE_EASE,
  canTriggerDetentHaptic,
  computeEditFeedback,
  dampedShakeOffset,
  pathProgress,
  pickHighestEdge,
  sampleSpringKeyframes,
  tailSpringProgress,
} from './microChoreography';

const policy = (patch: Partial<Policy> = {}): Policy => ({
  ctx: 'showcase', phase: 'idle', requested: 'standard', effective: 'standard',
  paused: false, reduced: false, sound: false, alive: true,
  allowCompletionSound: false, allowHaptic: true, ...patch,
});

test('computeEditFeedback picks highest added edge and applies muted/minimal/reduced rules', () => {
  assert.equal(EDIT_PRESS_EASE, 'cubic-bezier(.2,0,.15,1)');
  assert.equal(EDIT_SETTLE_EASE, 'cubic-bezier(.16,1,.30,1)');
  assert.equal(pickHighestEdge(0), null);
  assert.equal(pickHighestEdge(1), 'prime');
  assert.equal(pickHighestEdge(3), 'retrieve');
  assert.equal(pickHighestEdge(7 as 6), 'pace');

  const base = { muted: false, level: 'standard' as const, reduced: false, nowMs: 1000, lastM2Ms: 0, recentPulseMs: [] };
  const m1 = computeEditFeedback(0, 0, base);
  assert.equal(m1.kind, 'm1');
  assert.equal(m1.pressScale, 0.968);
  assert.equal(m1.reboundScale, 1.012);
  assert.equal(m1.extraBrightness, false);

  const m2Muted = computeEditFeedback(1, 5, { ...base, muted: true });
  assert.equal(m2Muted.kind, 'm2');
  assert.equal(m2Muted.edge, 'pace');
  assert.equal(m2Muted.pressScale, 0.96);
  assert.equal(m2Muted.reboundScale, 1.02);
  assert.equal(m2Muted.tailLagMs, 24);
  assert.equal(m2Muted.haptic, true);

  const btnMuted = computeEditFeedback(0, 0, { ...base, muted: true, isChip: false });
  assert.equal(btnMuted.pressScale, 0.963);
  assert.equal(btnMuted.tailHoldMs, 28);

  const blockedGap = computeEditFeedback(0, 2, { ...base, nowMs: 500, lastM2Ms: 300 });
  assert.equal(blockedGap.staticOnly, true);
  assert.equal(blockedGap.durationMs, 0);

  const blockedRate = computeEditFeedback(0, 2, { ...base, nowMs: 1000, lastM2Ms: 100, recentPulseMs: [200, 600] });
  assert.equal(blockedRate.staticOnly, true);

  const minimal = computeEditFeedback(0, 1, { ...base, level: 'minimal' });
  assert.equal(minimal.durationMs, 80);
  assert.equal(minimal.staticOnly, true);

  const reduced = computeEditFeedback(0, 1, { ...base, reduced: true });
  assert.equal(reduced.durationMs, 0);
  assert.equal(reduced.haptic, false);
});

test('pathProgress, tailSpringProgress (260ms snap + 28ms muted hold), shake decay, and haptic gate', () => {
  assert.equal(pathProgress(-1), 0);
  assert.equal(pathProgress(1), 1);
  assert.ok(pathProgress(0.5) > 0.5);

  assert.equal(tailSpringProgress(0, 100), 0);
  assert.equal(tailSpringProgress(120, 100, 28), 0);
  assert.ok(tailSpringProgress(220, 100, 28) > 0.5);
  assert.equal(tailSpringProgress(360, 100, 28), 1);

  const kf = sampleSpringKeyframes(16);
  assert.equal(kf.length, 16);
  assert.equal(kf[0], 0);
  assert.equal(kf[15], 1);

  assert.equal(dampedShakeOffset(-1, 3), 0);
  assert.equal(dampedShakeOffset(128, 3), 0);
  assert.equal(dampedShakeOffset(20, 3, { reduced: true }), 0);
  assert.equal(dampedShakeOffset(20, 3, { level: 'minimal' }), 0);
  const dsk = dampedShakeOffset(18, 3);
  const mob = dampedShakeOffset(18, 3, { mobile: true });
  assert.ok(Math.abs(dsk) > 0);
  assert.ok(Math.abs(mob - dsk * 0.5) < 1e-9);

  assert.equal(canTriggerDetentHaptic(policy(), 500, 100), true);
  assert.equal(canTriggerDetentHaptic(policy(), 200, 100), false);
  assert.equal(canTriggerDetentHaptic(policy({ sound: true }), 500, 0), false);
  assert.equal(canTriggerDetentHaptic(policy({ reduced: true }), 500, 0), false);
  assert.equal(canTriggerDetentHaptic(policy({ effective: 'minimal' }), 500, 0), false);
});
