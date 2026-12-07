import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getStreakEnergyTier, isStreakAtRisk, StreakEnergyMeter } from './hud';

test('streak energy tiers match the defined streak ranges', () => {
  assert.equal(getStreakEnergyTier(1), 'cyan');
  assert.equal(getStreakEnergyTier(3), 'cyan');
  assert.equal(getStreakEnergyTier(4), 'amber');
  assert.equal(getStreakEnergyTier(13), 'amber');
  assert.equal(getStreakEnergyTier(14), 'magenta');
});

test('streak is at risk only after 18:00 when today is not met', () => {
  assert.equal(isStreakAtRisk(false, 17), false);
  assert.equal(isStreakAtRisk(false, 18), true);
  assert.equal(isStreakAtRisk(true, 23), false);
});

test('streak meter includes a visible at-risk label', () => {
  const html = renderToStaticMarkup(
    React.createElement(StreakEnergyMeter, {
      streakLength: 4,
      last7Days: [true, false, true, true, false, true, false],
      todayMet: false,
      now: new Date(2026, 11, 6, 18, 30),
    }),
  );
  assert.match(html, />At risk</);
  assert.match(html, /Current streak 4 days, at risk/);
});
