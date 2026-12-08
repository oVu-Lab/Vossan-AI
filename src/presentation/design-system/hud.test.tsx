import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChamferPanel, getStreakEnergyTier, isStreakAtRisk, LiveOperatingEq, resolveTelemetrySegments, StreakEnergyMeter, TelemetryMetric, TelemetryRibbon } from './hud';
import { MechaArmorClamps } from './MechaArmorClamps';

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

test('TelemetryMetric fraction parsing keeps 0/N unlit and scales positive fractions accurately', () => {
  assert.deepEqual(resolveTelemetrySegments('0/1'), { hasActiveSignal: false, filledSegments: 0 });
  assert.deepEqual(resolveTelemetrySegments('0/5'), { hasActiveSignal: false, filledSegments: 0 });
  assert.deepEqual(resolveTelemetrySegments('0/0'), { hasActiveSignal: false, filledSegments: 0 });
  assert.deepEqual(resolveTelemetrySegments('1/2'), { hasActiveSignal: true, filledSegments: 4 });
  assert.deepEqual(resolveTelemetrySegments('3/4'), { hasActiveSignal: true, filledSegments: 6 });
  assert.deepEqual(resolveTelemetrySegments('5/5'), { hasActiveSignal: true, filledSegments: 8 });

  const zeroHtml = renderToStaticMarkup(
    React.createElement(TelemetryMetric, {
      label: 'Milestones',
      value: '0/1',
      accentColor: 'var(--highlight-primary)',
    }),
  );
  assert.match(zeroHtml, />0\/1</);
  assert.doesNotMatch(zeroHtml, /box-shadow:0 0 6px var\(--highlight-primary\)/);
});

test('TelemetryRibbon renders compact items with vertical hairline dividers and SYS.OP heartbeat', () => {
  const html = renderToStaticMarkup(
    React.createElement(TelemetryRibbon, {
      testId: 'sample-ribbon',
      items: [
        { label: 'This Week', value: '3/4', note: '75%', accentColor: 'var(--accent-primary)', active: true },
        { label: 'Avg Session', value: '25m', accentColor: 'var(--signal-teal)', active: true },
      ],
    }),
  );
  assert.match(html, /data-testid="sample-ribbon"/);
  assert.match(html, />This Week</);
  assert.match(html, />3\/4</);
  assert.match(html, /h-3\.5 w-\[1px\]/);
  assert.match(html, />SYS\.OP</);
});

test('LiveOperatingEq renders 4 equalizer bars and OP // LIVE indicator', () => {
  const html = renderToStaticMarkup(React.createElement(LiveOperatingEq));
  assert.match(html, /mecha-live-eq/);
  assert.equal((html.match(/mecha-live-eq-bar/g) ?? []).length, 4);
  assert.match(html, /OP \/\/ LIVE/);
});

test('MechaArmorClamps omits center notches and standard-card cyan slits, and ChamferPanel never stacks CornerBrackets over clamps', () => {
  const standardClampsHtml = renderToStaticMarkup(
    React.createElement(MechaArmorClamps, { chamfer: 'md', hero: false }),
  );
  assert.doesNotMatch(standardClampsHtml, /viewBox="0 0 68 7"/);
  assert.doesNotMatch(standardClampsHtml, /#2CE8FF/);

  const clampedPanelHtml = renderToStaticMarkup(
    React.createElement(ChamferPanel, { chamfer: 'lg', variant: 'hero', brackets: true }, 'Body'),
  );
  assert.doesNotMatch(clampedPanelHtml, /mecha-lock-brackets/);
});
