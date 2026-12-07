import assert from 'node:assert/strict';
import test from 'node:test';
import { getDataTicksSubscriberCount, formatDataTicks, subscribeDataTicks } from './DataTicks';
import { particleCapForIntensity } from './ParticleBurst';
import { shouldTriggerHaptic } from './haptics';
import { SOUND_CUE_LIMITS, SOUND_CUES } from '../design-system/sound';

test('DataTicks formats a compact deterministic telemetry readout', () => {
  assert.match(formatDataTicks(new Date('2026-12-03T12:00:00.000Z'), 12), /^SYS 0x[0-9A-F]{2} · 12ms$/);
});

test('DataTicks starts and removes subscribers without leaving stale listeners', () => {
  const before = getDataTicksSubscriberCount();
  const unsubscribe = subscribeDataTicks(() => undefined);
  assert.equal(getDataTicksSubscriberCount(), before + 1);
  unsubscribe();
  assert.equal(getDataTicksSubscriberCount(), before);
});

test('haptics require enabled touch hardware and the vibration API', () => {
  assert.equal(shouldTriggerHaptic({ enabled: true, touchDevice: true, vibrateSupported: true }), true);
  assert.equal(shouldTriggerHaptic({ enabled: false, touchDevice: true, vibrateSupported: true }), false);
  assert.equal(shouldTriggerHaptic({ enabled: true, touchDevice: false, vibrateSupported: true }), false);
  assert.equal(shouldTriggerHaptic({ enabled: true, touchDevice: true, vibrateSupported: false }), false);
});

test('HUD sound cues and new-cue limits are defined', () => {
  assert.deepEqual(SOUND_CUES.slice(-4), ['panelBoot', 'navigate', 'alert', 'burst']);
  assert.ok(SOUND_CUE_LIMITS.maxDurationMs <= 120);
  assert.ok(SOUND_CUE_LIMITS.maxGain <= 0.08);
});

test('particle caps follow the selected HUD intensity', () => {
  assert.equal(particleCapForIntensity('minimal'), 0);
  assert.equal(particleCapForIntensity('standard'), 80);
  assert.equal(particleCapForIntensity('max'), 160);
});
