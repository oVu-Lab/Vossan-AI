import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getChartAnimationProps, HudChartFrame, HudChartTable, summarizeHudChart } from './hudCharts';

test('HUD chart summary reports rounded average and the best day', () => {
  assert.equal(
    summarizeHudChart([{ label: 'Dec 1', habitRate: 62 }, { label: 'Dec 2', habitRate: 66 }], '30-day'),
    '30-day habit consistency averaged 64%, best day Dec 2.',
  );
  assert.match(summarizeHudChart([], '7-day'), /no recorded data/);
});

test('chart animation is disabled only at Minimal intensity', () => {
  assert.deepEqual(getChartAnimationProps({ level: 'minimal' }), {
    isAnimationActive: false,
    animationDuration: 900,
  });
  assert.equal(getChartAnimationProps({ level: 'standard' }).isAnimationActive, true);
});

test('chart frame exposes an accessible table toggle and semantic table data', () => {
  const html = renderToStaticMarkup(
    React.createElement(HudChartFrame, {
      title: 'Habit consistency',
      summary: 'Seven-day average was 64%.',
      columns: [{ key: 'day', label: 'Day' }, { key: 'rate', label: 'Rate' }],
      rows: [{ day: 'Dec 2', rate: '64%' }],
      children: React.createElement('svg', { 'aria-label': 'Chart' }),
    }),
  );
  assert.match(html, /View as table/);
  assert.match(html, /Seven-day average was 64%/);
  assert.match(html, /View as table/);
});

test('HUD chart table renders semantic column headers and rows', () => {
  const html = renderToStaticMarkup(
    React.createElement(HudChartTable, {
      title: 'Habit consistency',
      columns: [{ key: 'day', label: 'Day' }, { key: 'rate', label: 'Rate' }],
      rows: [{ day: 'Dec 2', rate: '64%' }],
    }),
  );
  assert.match(html, /<table/);
  assert.match(html, /<th scope="col"[^>]*>Day<\/th>/);
  assert.match(html, /Dec 2/);
});
