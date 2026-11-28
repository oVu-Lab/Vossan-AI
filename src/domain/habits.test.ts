import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHabitHeatmap, calculateHabitStats, isHabitScheduledOnDate } from './habits';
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

test('heatmap builds exact requested day count with intensity levels', () => {
  const habit = makeHabit({ targetValue: 10, startDate: '2026-11-01' });
  const logs: HabitLog[] = [
    { id: 'l1', habitId: 'h-1', date: '2026-11-27', value: 10, completed: true, updatedAt: '' },
    { id: 'l2', habitId: 'h-1', date: '2026-11-26', value: 5, completed: false, updatedAt: '' },
  ];
  const cells = buildHabitHeatmap(habit, logs, 14, '2026-11-27');
  assert.equal(cells.length, 14);
  assert.equal(cells[cells.length - 1].intensity, 4);
  assert.equal(cells[cells.length - 2].intensity, 2);
});
