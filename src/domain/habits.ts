import type { Habit, HabitLog } from './types';
import { addDays, diffDays, getLastNDays, getStartOfWeek, getWeekday, toDateKey } from './dates';

/**
 * Date-aware habit scheduling & streak calculation rules:
 * 1. Rest days (unscheduled weekdays or off-interval days) do NOT break streaks.
 * 2. Paused habits preserve their streak up to the pause state without penalizing missed days.
 * 3. Streak shields (`shieldUsed: true` on a HabitLog) bridge a single missed scheduled day.
 * 4. Weekly-target habits evaluate streak in consecutive calendar weeks meeting `weeklyTarget`
 *    (or consecutive active weeks including an in-progress current week).
 * 5. Historical logs are never silently mutated during streak evaluation.
 */

export function isHabitScheduledOnDate(habit: Habit, dateKey: string): boolean {
  if (dateKey < habit.startDate) return false;
  if (habit.endDate && dateKey > habit.endDate) return false;

  switch (habit.frequencyType) {
    case 'daily':
      return true;
    case 'weekdays': {
      const wd = getWeekday(dateKey);
      return habit.selectedWeekdays.includes(wd);
    }
    case 'custom': {
      const interval = Math.max(1, habit.customIntervalDays ?? 2);
      const daysSinceStart = diffDays(habit.startDate, dateKey);
      return daysSinceStart >= 0 && daysSinceStart % interval === 0;
    }
    case 'weekly_target':
      // Weekly target habits can be logged any day of the week
      return true;
    default:
      return true;
  }
}

export interface HabitStats {
  currentStreak: number;
  bestStreak: number;
  streakUnit: 'days' | 'weeks';
  completionRate30d: number; // 0-100
  completedLast7d: number;
  scheduledLast7d: number;
  completedLast30d: number;
  scheduledLast30d: number;
  totalCompletions: number;
  todayCompleted: boolean;
  todayValue: number;
}

export function calculateHabitStats(
  habit: Habit,
  allLogs: HabitLog[],
  todayKey: string = toDateKey(),
): HabitStats {
  const logs = allLogs.filter((l) => l.habitId === habit.id);
  const logByDate = new Map<string, HabitLog>();
  for (const log of logs) {
    logByDate.set(log.date, log);
  }

  const todayLog = logByDate.get(todayKey);
  const todayCompleted = Boolean(todayLog?.completed);
  const todayValue = todayLog?.value ?? 0;
  const totalCompletions = logs.filter((l) => l.completed).length;

  // Weekly-target habits track streak by consecutive qualifying weeks
  if (habit.frequencyType === 'weekly_target') {
    const target = Math.max(1, Math.min(7, habit.weeklyTarget));
    const currentWeekStart = getStartOfWeek(todayKey, true);
    const startWeek = getStartOfWeek(habit.startDate, true);

    const weekCounts = new Map<string, number>();
    for (const log of logs) {
      if (log.completed || log.shieldUsed) {
        const wk = getStartOfWeek(log.date, true);
        weekCounts.set(wk, (weekCounts.get(wk) ?? 0) + 1);
      }
    }

    // Build list of weeks from startWeek to currentWeekStart
    const weeks: string[] = [];
    let cursor = startWeek;
    let safety = 0;
    while (cursor <= currentWeekStart && safety < 260) {
      weeks.push(cursor);
      cursor = addDays(cursor, 7);
      safety += 1;
    }

    let bestStreak = 0;
    let running = 0;
    for (let i = 0; i < weeks.length; i += 1) {
      const wk = weeks[i];
      const count = weekCounts.get(wk) ?? 0;
      const isCurrentWeek = wk === currentWeekStart;
      if (count >= target) {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else if (!isCurrentWeek) {
        running = 0;
      }
    }

    // Current streak counts backward from currentWeekStart
    let currentStreak = 0;
    for (let i = weeks.length - 1; i >= 0; i -= 1) {
      const wk = weeks[i];
      const count = weekCounts.get(wk) ?? 0;
      const isCurrentWeek = wk === currentWeekStart;
      if (count >= target) {
        currentStreak += 1;
      } else if (isCurrentWeek && count < target) {
        // Week still in progress — do not break prior streak yet
        continue;
      } else {
        break;
      }
    }

    const last7 = getLastNDays(7, todayKey);
    const last30 = getLastNDays(30, todayKey);
    const completedLast7d = last7.filter((d) => logByDate.get(d)?.completed).length;
    const completedLast30d = last30.filter((d) => logByDate.get(d)?.completed).length;
    const expected30 = Math.max(1, Math.round((30 / 7) * target));

    return {
      currentStreak,
      bestStreak: Math.max(bestStreak, currentStreak),
      streakUnit: 'weeks',
      completionRate30d: Math.min(100, Math.round((completedLast30d / expected30) * 100)),
      completedLast7d,
      scheduledLast7d: target,
      completedLast30d,
      scheduledLast30d: expected30,
      totalCompletions,
      todayCompleted,
      todayValue,
    };
  }

  // Daily / Selected Weekdays / Custom Interval habits
  const effectiveEnd = habit.endDate && habit.endDate < todayKey ? habit.endDate : todayKey;
  const totalSpan = Math.max(0, Math.min(365, diffDays(habit.startDate, effectiveEnd)));

  let bestStreak = 0;
  let running = 0;
  for (let i = 0; i <= totalSpan; i += 1) {
    const day = addDays(habit.startDate, i);
    if (!isHabitScheduledOnDate(habit, day)) {
      continue; // Rest day does not break streak
    }
    const log = logByDate.get(day);
    if (log?.completed || log?.shieldUsed) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else if (day === todayKey) {
      // Today not yet completed doesn't zero out running streak until end of day
      continue;
    } else if (!habit.paused) {
      running = 0;
    }
  }

  // Walk backward from effectiveEnd for currentStreak
  let currentStreak = 0;
  for (let i = totalSpan; i >= 0; i -= 1) {
    const day = addDays(habit.startDate, i);
    if (!isHabitScheduledOnDate(habit, day)) {
      continue;
    }
    const log = logByDate.get(day);
    if (log?.completed || log?.shieldUsed) {
      currentStreak += 1;
    } else if (day === todayKey) {
      // Allow today to still be pending without wiping yesterday's streak
      continue;
    } else if (habit.paused) {
      // Paused habit freezes streak without breaking
      continue;
    } else {
      break;
    }
  }

  const last7 = getLastNDays(7, todayKey);
  const last30 = getLastNDays(30, todayKey);

  const scheduledLast7d = last7.filter((d) => isHabitScheduledOnDate(habit, d)).length;
  const completedLast7d = last7.filter((d) => isHabitScheduledOnDate(habit, d) && logByDate.get(d)?.completed).length;

  const scheduledLast30d = last30.filter((d) => isHabitScheduledOnDate(habit, d)).length;
  const completedLast30d = last30.filter((d) => isHabitScheduledOnDate(habit, d) && logByDate.get(d)?.completed).length;

  const completionRate30d =
    scheduledLast30d === 0 ? 0 : Math.min(100, Math.round((completedLast30d / scheduledLast30d) * 100));

  return {
    currentStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    streakUnit: 'days',
    completionRate30d,
    completedLast7d,
    scheduledLast7d,
    completedLast30d,
    scheduledLast30d,
    totalCompletions,
    todayCompleted,
    todayValue,
  };
}

export interface HeatmapCell {
  date: string;
  intensity: 0 | 1 | 2 | 3 | 4;
  completed: boolean;
  value: number;
  shieldUsed: boolean;
  scheduled: boolean;
}

export function buildHabitHeatmap(
  habit: Habit,
  allLogs: HabitLog[],
  days = 91,
  todayKey: string = toDateKey(),
): HeatmapCell[] {
  const logMap = new Map<string, HabitLog>();
  for (const log of allLogs) {
    if (log.habitId === habit.id) logMap.set(log.date, log);
  }
  return getLastNDays(days, todayKey).map((date) => {
    const log = logMap.get(date);
    const scheduled = isHabitScheduledOnDate(habit, date);
    const ratio = log ? Math.min(1, log.value / Math.max(0.01, habit.targetValue)) : 0;
    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (log?.completed) intensity = 4;
    else if (log?.shieldUsed) intensity = 2;
    else if (ratio >= 0.75) intensity = 3;
    else if (ratio >= 0.4) intensity = 2;
    else if (ratio > 0) intensity = 1;

    return {
      date,
      intensity,
      completed: Boolean(log?.completed),
      value: log?.value ?? 0,
      shieldUsed: Boolean(log?.shieldUsed),
      scheduled,
    };
  });
}
