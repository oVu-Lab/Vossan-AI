import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveEnvVisualResponse,
  resolveEnvZoneFromRoute,
  shouldPauseEnvironmentAnimations,
} from './sciFiEnvModel';

test('resolveEnvZoneFromRoute maps all existing section groups cleanly', () => {
  assert.equal(resolveEnvZoneFromRoute('/'), 'core');
  assert.equal(resolveEnvZoneFromRoute('/coach'), 'core');
  assert.equal(resolveEnvZoneFromRoute('/habits/detail-1'), 'core');
  assert.equal(resolveEnvZoneFromRoute('/focus'), 'practice');
  assert.equal(resolveEnvZoneFromRoute('/nutrition'), 'practice');
  assert.equal(resolveEnvZoneFromRoute('/analytics'), 'growth');
  assert.equal(resolveEnvZoneFromRoute('/reports/weekly'), 'growth');
  assert.equal(resolveEnvZoneFromRoute('/settings'), 'workspace');
  assert.equal(resolveEnvZoneFromRoute('/data'), 'workspace');
  assert.equal(resolveEnvZoneFromRoute('/leaderboard'), 'premium');
  assert.equal(resolveEnvZoneFromRoute('/unknown'), 'core');
});

test('resolveEnvVisualResponse returns distinct subtle focal elevations per zone', () => {
  const core = resolveEnvVisualResponse('/');
  const practice = resolveEnvVisualResponse('/focus');
  const growth = resolveEnvVisualResponse('/analytics');
  const workspace = resolveEnvVisualResponse('/settings');

  assert.equal(core.activeConduitIndex, 0);
  assert.equal(practice.activeConduitIndex, 1);
  assert.equal(growth.activeConduitIndex, 2);
  assert.equal(workspace.activeConduitIndex, 3);
  assert.ok(core.focusYPercent < practice.focusYPercent);
  assert.ok(practice.focusYPercent < growth.focusYPercent);
  assert.ok(growth.focusYPercent < workspace.focusYPercent);
  assert.notEqual(core.schematicOffsetDeg, practice.schematicOffsetDeg);
});

test('shouldPauseEnvironmentAnimations pauses when reduced motion or hidden tab is active', () => {
  assert.equal(shouldPauseEnvironmentAnimations({ reducedMotion: false, documentHidden: false }), false);
  assert.equal(shouldPauseEnvironmentAnimations({ reducedMotion: true, documentHidden: false }), true);
  assert.equal(shouldPauseEnvironmentAnimations({ reducedMotion: false, documentHidden: true }), true);
  assert.equal(shouldPauseEnvironmentAnimations({ reducedMotion: true, documentHidden: true }), true);
});
