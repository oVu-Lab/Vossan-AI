import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHabitHeatmap, calculateHabitStats, isHabitScheduledOnDate } from './habits';
import {
  classifyHabitTrackingType,
  computeHabitProgressUpdate,
  formatHabitProgressLabel,
  getHabitQuickIncrements,
  supportsDecimalProgress,
  validateAndParseHabitInput,
} from './habitProgress';
import type { Habit, HabitLog } from './types';

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h-1',
    name: 'Read',
    description: '',
    category: 'Learning',
    icon: 'book',
    color: '#0F766E',
    frequencyType: 'daily',
    selectedWeekdays: [1, 2, 3, 4, 5],
    weeklyTarget: 4,
    targetValue: 1,
    unit: 'session',
    startDate: '2026-11-01',
    notes: '',
    archived: false,
    paused: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function makeLog(date: string, completed = true, shieldUsed = false): HabitLog {
  return {
    id: `log-${date}`,
    habitId: 'h-1',
    date,
    value: completed ? 1 : 0,
    completed,
    shieldUsed,
    updatedAt: `${date}T12:00:00Z`,
  };
}

test('daily habit calculates consecutive streak and preserves streak when today is still pending', () => {
  const habit = makeHabit({ startDate: '2026-11-20' });
  const logs = [makeLog('2026-11-24'), makeLog('2026-11-25'), makeLog('2026-11-26')];
  const stats = calculateHabitStats(habit, logs, '2026-11-27');
  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.bestStreak, 3);
  assert.equal(stats.todayCompleted, false);
});

test('weekday-only habit does not break streak over unscheduled weekend rest days', () => {
  // 2026-11-20 is Friday, 21 Sat, 22 Sun, 23 Mon, 24 Tue
  const habit = makeHabit({
    frequencyType: 'weekdays',
    selectedWeekdays: [1, 2, 3, 4, 5],
    startDate: '2026-11-16',
  });
  assert.equal(isHabitScheduledOnDate(habit, '2026-11-21'), false); // Saturday
  assert.equal(isHabitScheduledOnDate(habit, '2026-11-22'), false); // Sunday
  assert.equal(isHabitScheduledOnDate(habit, '2026-11-23'), true);  // Monday

  const logs = [makeLog('2026-11-20'), makeLog('2026-11-23'), makeLog('2026-11-24')];
  const stats = calculateHabitStats(habit, logs, '2026-11-24');
  assert.equal(stats.currentStreak, 3);
});

test('streak shield bridges a missed day without resetting streak', () => {
  const habit = makeHabit({ startDate: '2026-11-20' });
  const logs = [
    makeLog('2026-11-24', true),
    makeLog('2026-11-25', false, true), // shield used
    makeLog('2026-11-26', true),
  ];
  const stats = calculateHabitStats(habit, logs, '2026-11-26');
  assert.equal(stats.currentStreak, 3);
});

test('paused habit freezes streak instead of zeroing it', () => {
  const habit = makeHabit({ startDate: '2026-11-20', paused: true });
  const logs = [makeLog('2026-11-21'), makeLog('2026-11-22')];
  const stats = calculateHabitStats(habit, logs, '2026-11-27');
  assert.equal(stats.currentStreak, 2);
});

test('weekly_target habit counts consecutive qualifying weeks', () => {
  const habit = makeHabit({
    frequencyType: 'weekly_target',
    weeklyTarget: 2,
    startDate: '2026-11-09',
  });
  // Week of Nov 9 (Mon): 2 logs; Week of Nov 16: 2 logs; Week of Nov 23 (current): 1 log so far
  const logs = [
    makeLog('2026-11-10'),
    makeLog('2026-11-12'),
    makeLog('2026-11-17'),
    makeLog('2026-11-19'),
    makeLog('2026-11-24'),
  ];
  const stats = calculateHabitStats(habit, logs, '2026-11-27');
  assert.equal(stats.streakUnit, 'weeks');
  assert.equal(stats.currentStreak, 2);
});

test('heatmap builds exact requested day count with intensity levels including fractional targets', () => {
  const habit = makeHabit({ targetValue: 10, startDate: '2026-11-01' });
  const logs: HabitLog[] = [
    { id: 'l1', habitId: 'h-1', date: '2026-11-27', value: 10, completed: true, updatedAt: '' },
    { id: 'l2', habitId: 'h-1', date: '2026-11-26', value: 5, completed: false, updatedAt: '' },
  ];
  const cells = buildHabitHeatmap(habit, logs, 14, '2026-11-27');
  assert.equal(cells.length, 14);
  assert.equal(cells[cells.length - 1].intensity, 4);
  assert.equal(cells[cells.length - 2].intensity, 2);

  // Fractional target < 1 (e.g., 0.5 hours) computes accurate intensity without dividing by 1
  const fractionalHabit = makeHabit({ targetValue: 0.5, unit: 'hours', startDate: '2026-11-01' });
  const fractionalLogs: HabitLog[] = [
    { id: 'f1', habitId: 'h-1', date: '2026-11-27', value: 0.25, completed: false, updatedAt: '' },
  ];
  const fracCells = buildHabitHeatmap(fractionalHabit, fractionalLogs, 7, '2026-11-27');
  assert.equal(fracCells[fracCells.length - 1].intensity, 2);
});

test('classifies binary, duration, and quantitative habits and derives sensible quick increments', () => {
  assert.equal(classifyHabitTrackingType({ targetValue: 1, unit: 'session' }), 'binary');
  assert.equal(classifyHabitTrackingType({ targetValue: 180, unit: 'minutes' }), 'duration');
  assert.equal(classifyHabitTrackingType({ targetValue: 1.5, unit: 'hours' }), 'duration');
  assert.equal(classifyHabitTrackingType({ targetValue: 2, unit: 'liters' }), 'quantity');
  assert.equal(classifyHabitTrackingType({ targetValue: 30, unit: 'pages' }), 'quantity');
  assert.equal(classifyHabitTrackingType({ targetValue: 10, unit: 'exercises' }), 'quantity');

  assert.deepEqual(getHabitQuickIncrements({ targetValue: 1, unit: 'session' }), []);
  assert.deepEqual(getHabitQuickIncrements({ targetValue: 180, unit: 'minutes' }), [15, 30, 60]);
  assert.deepEqual(getHabitQuickIncrements({ targetValue: 2, unit: 'liters' }), [0.25, 0.5, 1]);
  assert.deepEqual(getHabitQuickIncrements({ targetValue: 30, unit: 'pages' }), [5, 10, 15]);
  assert.deepEqual(getHabitQuickIncrements({ targetValue: 10, unit: 'exercises' }), [1, 2, 5]);

  assert.equal(supportsDecimalProgress({ targetValue: 2, unit: 'liters' }), true);
  assert.equal(supportsDecimalProgress({ targetValue: 1.5, unit: 'miles' }), true);
  assert.equal(supportsDecimalProgress({ targetValue: 30, unit: 'pages' }), false);
});

test('validates direct numeric and decimal input and rejects malformed, empty, negative, or extreme values', () => {
  const studyHabit = { targetValue: 180, unit: 'minutes' };
  const waterHabit = { targetValue: 2, unit: 'liters' };

  assert.deepEqual(validateAndParseHabitInput('180', studyHabit), { ok: true, value: 180 });
  assert.deepEqual(validateAndParseHabitInput('1.75', waterHabit), { ok: true, value: 1.75 });
  assert.deepEqual(validateAndParseHabitInput('0', studyHabit), { ok: true, value: 0 });

  assert.equal(validateAndParseHabitInput('', studyHabit).ok, false);
  assert.equal(validateAndParseHabitInput('-10', studyHabit).ok, false);
  assert.equal(validateAndParseHabitInput('12abc', studyHabit).ok, false);
  assert.equal(validateAndParseHabitInput('99999999', studyHabit).ok, false);
});

test('computes set, add, idempotent target completion, partial correction, and reset accurately', () => {
  // 180-minute study habit: direct set 180 completes immediately
  const direct = computeHabitProgressUpdate(0, 180, { mode: 'set', amount: 180 });
  assert.equal(direct.nextValue, 180);
  assert.equal(direct.completed, true);
  assert.equal(direct.remaining, 0);
  assert.equal(direct.percent, 100);

  // Partial correction from 180 down to 120 updates cleanly without resetting history
  const corrected = computeHabitProgressUpdate(180, 180, { mode: 'set', amount: 120 });
  assert.equal(corrected.nextValue, 120);
  assert.equal(corrected.completed, false);
  assert.equal(corrected.remaining, 60);
  assert.equal(corrected.percent, 67);

  // Quick increment +30 then +30 reaches 180
  const added = computeHabitProgressUpdate(120, 180, { mode: 'add', amount: 30 });
  assert.equal(added.nextValue, 150);
  assert.equal(added.completed, false);

  // One-action complete jumps to target and is idempotent if already exceeded (200 stays 200)
  const completed = computeHabitProgressUpdate(150, 180, { mode: 'complete' });
  assert.equal(completed.nextValue, 180);
  assert.equal(completed.completed, true);
  const alreadyOver = computeHabitProgressUpdate(200, 180, { mode: 'complete' });
  assert.equal(alreadyOver.nextValue, 200);
  assert.equal(alreadyOver.completed, true);

  // Decimal water habit: 0.25 + 0.5 + 1.25 = 2 liters without floating point drift
  const w1 = computeHabitProgressUpdate(0, 2, { mode: 'add', amount: 0.25 });
  const w2 = computeHabitProgressUpdate(w1.nextValue, 2, { mode: 'add', amount: 0.5 });
  const w3 = computeHabitProgressUpdate(w2.nextValue, 2, { mode: 'add', amount: 1.25 });
  assert.equal(w3.nextValue, 2);
  assert.equal(w3.completed, true);
  assert.equal(formatHabitProgressLabel(1.5, 2, 'liters'), '1.5 / 2 liters');

  // Reset clears back to 0
  const reset = computeHabitProgressUpdate(180, 180, { mode: 'reset' });
  assert.equal(reset.nextValue, 0);
  assert.equal(reset.completed, false);
  assert.equal(reset.percent, 0);
});
