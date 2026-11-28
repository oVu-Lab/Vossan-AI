import type {
  Challenge,
  FocusSession,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  Reflection,
  Task,
  WorkoutSession,
} from './types';
import { formatShortDate, getDateRangeKeys, getLastNDays, toDateKey } from './dates';
import { isHabitScheduledOnDate } from './habits';
import { calculateGoalProgress } from './goals';

export interface DailyAnalyticsPoint {
  date: string;
  label: string;
  habitRate: number;
  habitsCompleted: number;
  habitsScheduled: number;
  tasksCompleted: number;
  focusMinutes: number;
  workoutMinutes: number;
  reflections: number;
}

export interface AnalyticsOverview {
  startDate: string;
  endDate: string;
  daysCount: number;
  avgHabitConsistency: number;
  totalHabitsCompleted: number;
  tasksCompleted: number;
  tasksTotal: number;
  taskCompletionRate: number;
  totalFocusMinutes: number;
  focusSessionsCompleted: number;
  workoutsCount: number;
  workoutTotalMinutes: number;
  reflectionsCount: number;
  challengesCompleted: number;
  activeGoalsCount: number;
  avgGoalProgress: number;
  dailySeries: DailyAnalyticsPoint[];
  categoryBreakdown: Array<{ category: string; completed: number }>;
}

export interface AnalyticsInput {
  habits: Habit[];
  habitLogs: HabitLog[];
  tasks: Task[];
  goals: Goal[];
  milestones: GoalMilestone[];
  focusSessions: FocusSession[];
  workoutSessions: WorkoutSession[];
  reflections: Reflection[];
  challenges: Challenge[];
}

export function computeAnalyticsRange(
  input: AnalyticsInput,
  startDate: string,
  endDate: string,
): AnalyticsOverview {
  const keys = getDateRangeKeys(startDate, endDate);
  const activeHabits = input.habits.filter((h) => !h.archived);

  const logsByDate = new Map<string, HabitLog[]>();
  for (const log of input.habitLogs) {
    if (log.date >= startDate && log.date <= endDate) {
      const arr = logsByDate.get(log.date) ?? [];
      arr.push(log);
      logsByDate.set(log.date, arr);
    }
  }

  let totalScheduled = 0;
  let totalCompletedHabits = 0;

  const dailySeries: DailyAnalyticsPoint[] = keys.map((date) => {
    const scheduledHabits = activeHabits.filter((h) => isHabitScheduledOnDate(h, date));
    const dayLogs = logsByDate.get(date) ?? [];
    const completedSet = new Set(dayLogs.filter((l) => l.completed).map((l) => l.habitId));
    const habitsCompleted = scheduledHabits.filter((h) => completedSet.has(h.id)).length;
    const habitsScheduled = scheduledHabits.length;

    totalScheduled += habitsScheduled;
    totalCompletedHabits += habitsCompleted;

    const tasksCompleted = input.tasks.filter((t) => t.date === date && t.completed).length;
    const focusMinutes = input.focusSessions
      .filter((f) => f.date === date && f.completed && f.mode !== 'break')
      .reduce((sum, f) => sum + f.durationMinutes, 0);
    const workoutMinutes = input.workoutSessions
      .filter((w) => w.date === date)
      .reduce((sum, w) => sum + w.durationMinutes, 0);
    const reflections = input.reflections.filter((r) => r.date === date).length;

    return {
      date,
      label: formatShortDate(date),
      habitRate: habitsScheduled === 0 ? 0 : Math.round((habitsCompleted / habitsScheduled) * 100),
      habitsCompleted,
      habitsScheduled,
      tasksCompleted,
      focusMinutes,
      workoutMinutes,
      reflections,
    };
  });

  const rangeTasks = input.tasks.filter((t) => t.date >= startDate && t.date <= endDate);
  const tasksCompleted = rangeTasks.filter((t) => t.completed).length;
  const tasksTotal = rangeTasks.length;

  const rangeFocus = input.focusSessions.filter(
    (f) => f.date >= startDate && f.date <= endDate && f.completed && f.mode !== 'break',
  );
  const totalFocusMinutes = rangeFocus.reduce((s, f) => s + f.durationMinutes, 0);

  const rangeWorkouts = input.workoutSessions.filter((w) => w.date >= startDate && w.date <= endDate);
  const workoutTotalMinutes = rangeWorkouts.reduce((s, w) => s + w.durationMinutes, 0);

  const rangeReflections = input.reflections.filter((r) => r.date >= startDate && r.date <= endDate);
  const challengesCompleted = input.challenges.filter((c) => c.completed).length;

  const activeGoals = input.goals.filter((g) => g.status === 'active');
  const avgGoalProgress =
    activeGoals.length === 0
      ? 0
      : Math.round(
          activeGoals
            .map((g) => calculateGoalProgress(g, input.milestones, input.tasks, endDate).percentComplete)
            .reduce((a, b) => a + b, 0) / activeGoals.length,
        );

  const catMap = new Map<string, number>();
  for (const log of input.habitLogs) {
    if (log.completed && log.date >= startDate && log.date <= endDate) {
      const h = input.habits.find((item) => item.id === log.habitId);
      if (h) {
        catMap.set(h.category, (catMap.get(h.category) ?? 0) + 1);
      }
    }
  }
  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, completed]) => ({ category, completed }))
    .sort((a, b) => b.completed - a.completed);

  return {
    startDate,
    endDate,
    daysCount: keys.length,
    avgHabitConsistency: totalScheduled === 0 ? 0 : Math.round((totalCompletedHabits / totalScheduled) * 100),
    totalHabitsCompleted: totalCompletedHabits,
    tasksCompleted,
    tasksTotal,
    taskCompletionRate: tasksTotal === 0 ? 0 : Math.round((tasksCompleted / tasksTotal) * 100),
    totalFocusMinutes,
    focusSessionsCompleted: rangeFocus.length,
    workoutsCount: rangeWorkouts.length,
    workoutTotalMinutes,
    reflectionsCount: rangeReflections.length,
    challengesCompleted,
    activeGoalsCount: activeGoals.length,
    avgGoalProgress,
    dailySeries,
    categoryBreakdown,
  };
}

export function getPresetRange(preset: '7d' | '30d' | '90d', todayKey: string = toDateKey()): { start: string; end: string } {
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const list = getLastNDays(days, todayKey);
  return { start: list[0], end: list[list.length - 1] };
}
