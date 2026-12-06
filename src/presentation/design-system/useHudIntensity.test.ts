import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HUD_EFFECTS_BY_LEVEL,
  resolveHudIntensity,
} from './useHudIntensity';

test('minimal safety signals cap every requested intensity in precedence order', () => {
  const cases = [
    [{ reducedMotion: true, reducedTransparency: true }, 'reduced motion is on'],
    [{ reducedTransparency: true, saveData: true }, 'reduced transparency is on'],
    [{ saveData: true, lowBattery: true }, 'data saver is on'],
    [{ lowBattery: true }, 'low battery'],
  ] as const;

  for (const [signals, reason] of cases) {
    const result = resolveHudIntensity('max', signals);
    assert.equal(result.level, 'minimal');
    assert.equal(result.cappedReason, reason);
    assert.equal(result.effects, HUD_EFFECTS_BY_LEVEL.minimal);
  }
});

test('low-end hardware and low frame rate cap Max to Standard', () => {
  for (const signals of [
    { hardwareConcurrency: 4 },
    { deviceMemory: 4 },
    { lowFrameRate: true },
  ]) {
    const result = resolveHudIntensity('max', signals);
    assert.equal(result.level, 'standard');
    assert.ok(result.cappedReason);
    assert.equal(result.effects, HUD_EFFECTS_BY_LEVEL.standard);
  }

  assert.equal(resolveHudIntensity('standard', { lowFrameRate: true }).cappedReason, null);
});

test('effect matrix matches Minimal, Standard and Max behavior', () => {
  assert.deepEqual(HUD_EFFECTS_BY_LEVEL.minimal, {
    scanSweep: false,
    dataTicks: false,
    parallax: false,
    glitchRoute: false,
    particles: false,
    ambientMotion: false,
    panelBoot: false,
    glowPulse: false,
  });
  assert.deepEqual(HUD_EFFECTS_BY_LEVEL.standard, {
    scanSweep: true,
    dataTicks: true,
    parallax: false,
    glitchRoute: false,
    particles: true,
    ambientMotion: false,
    panelBoot: true,
    glowPulse: false,
  });
  assert.ok(Object.values(HUD_EFFECTS_BY_LEVEL.max).every(Boolean));
});
