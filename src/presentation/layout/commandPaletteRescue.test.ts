import assert from 'node:assert/strict';
import test from 'node:test';
import { getZeroResultsRescue, type PaletteNavigationItem } from './commandPaletteModel';

const SAMPLE_NAV: PaletteNavigationItem[] = [
  { to: '/', label: 'Dashboard', description: 'Daily command overview', groupLabel: 'Core' },
  { to: '/planner', label: 'Daily Planner', description: 'Schedule tasks and time blocks', groupLabel: 'Core' },
  { to: '/habits', label: 'Habits', description: 'Track daily routines', groupLabel: 'Core' },
  { to: '/focus', label: 'Focus Timer', description: 'Deep work sessions', groupLabel: 'Core' },
  { to: '/social', label: 'Social Practice', description: 'Roleplay conversations', groupLabel: 'Growth' },
];

test('getZeroResultsRescue returns typo-tolerant fuzzy matches for misspelled route queries', () => {
  const plannerRescue = getZeroResultsRescue(SAMPLE_NAV, 'planr');
  assert.equal(
    plannerRescue.fuzzyMatches.some((item) => item.route === '/planner'),
    true,
  );

  const habitsRescue = getZeroResultsRescue(SAMPLE_NAV, 'habts');
  assert.equal(
    habitsRescue.fuzzyMatches.some((item) => item.route === '/habits'),
    true,
  );
});

test('getZeroResultsRescue returns top suggested fallback actions when query matches nothing', () => {
  const rescue = getZeroResultsRescue(SAMPLE_NAV, 'zzzzzz-unknown');
  assert.equal(rescue.fuzzyMatches.length, 0);
  assert.ok(rescue.suggestedActions.length >= 3);
  assert.ok(rescue.suggestedActions.some((a) => a.actionId === 'new-task'));
});
