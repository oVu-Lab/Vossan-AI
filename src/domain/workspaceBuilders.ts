import { addDays } from './dates';
import type {
  DayBlock,
  FocusSettings,
  Goal,
  GoalHorizon,
  GoalMilestone,
  Habit,
  HabitFrequencyType,
  PriorityLevel,
  RecurrenceRule,
  Task,
} from './types';

/**
 * Shared L0 Workspace Record Builders & Schedule Normalizers.
 *
 * Reused by BOTH `CalibrationService` and `CoachActionService` so Meridian maintains
 * a single source of truth for goal defaults, habit frequency normalization, plan/task
 * construction, and focus settings merging without duplicate business logic.
 */

export const WORKSPACE_HABIT_COLORS = ['#0F766E', '#0284C7', '#B45309', '#059669', '#4F46E5'] as const;
export const WORKSPACE_HABIT_ICONS = ['sparkles', 'book-open', 'footprints', 'sunset', 'target'] as const;

export function normalizeComparableTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function resolveGoalTargetDate(
  requestedDate: string | null | undefined,
  horizon: GoalHorizon,
  todayKey: string,
): string {
  const defaultOffset = horizon === 'short' ? 21 : horizon === 'medium' ? 60 : 120;
  return requestedDate && requestedDate >= todayKey ? requestedDate : addDays(todayKey, defaultOffset);
}

export function normalizeHabitSchedule(params: {
  frequencyType: HabitFrequencyType;
  selectedWeekdays?: readonly number[];
  weeklyTarget?: number;
}): {
  frequencyType: HabitFrequencyType;
  selectedWeekdays: number[];
  weeklyTarget: number;
} {
  if (params.frequencyType === 'daily') {
    return {
      frequencyType: 'daily',
      selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
      weeklyTarget: 7,
    };
  }
  if (params.frequencyType === 'weekdays') {
    return {
      frequencyType: 'weekdays',
      selectedWeekdays: [1, 2, 3, 4, 5],
      weeklyTarget: 5,
    };
  }
  const uniqueDays =
    params.selectedWeekdays && params.selectedWeekdays.length > 0
      ? Array.from(new Set(params.selectedWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort(
          (a, b) => a - b,
        )
      : [1, 2, 3, 4, 5];
  const weeklyTarget = Math.min(7, Math.max(1, params.weeklyTarget ?? uniqueDays.length ?? 4));
  return {
    frequencyType: params.frequencyType,
    selectedWeekdays: uniqueDays,
    weeklyTarget,
  };
}

export function buildGoalRecord(params: {
  id: string;
  title: string;
  description?: string;
  category: string;
  horizon: GoalHorizon;
  priority: PriorityLevel;
  targetDate?: string | null;
  notes?: string;
  todayKey: string;
  nowIso: string;
}): Goal {
  return {
    id: params.id,
    title: params.title.trim(),
    description: (params.description ?? '').trim(),
    category: params.category.trim(),
    horizon: params.horizon,
    targetDate: resolveGoalTargetDate(params.targetDate, params.horizon, params.todayKey),
    status: 'active',
    priority: params.priority,
    linkedHabitIds: [],
    notes: (params.notes ?? '').trim(),
    reflections: [],
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
}

export function buildMilestoneRecord(params: {
  id: string;
  goalId: string;
  title: string;
  dueDate?: string | null;
  order: number;
  completed?: boolean;
}): GoalMilestone {
  return {
    id: params.id,
    goalId: params.goalId,
    title: params.title.trim(),
    completed: Boolean(params.completed),
    dueDate: params.dueDate ?? undefined,
    order: params.order,
  };
}

export function buildHabitRecord(params: {
  id: string;
  title: string;
  description?: string;
  category: string;
  frequencyType: HabitFrequencyType;
  selectedWeekdays?: readonly number[];
  weeklyTarget?: number;
  targetValue?: number;
  unit?: string;
  preferredTime?: string | null;
  notes?: string;
  styleIndex?: number;
  todayKey: string;
  nowIso: string;
}): Habit {
  const schedule = normalizeHabitSchedule({
    frequencyType: params.frequencyType,
    selectedWeekdays: params.selectedWeekdays,
    weeklyTarget: params.weeklyTarget,
  });
  const idx = params.styleIndex ?? 0;
  return {
    id: params.id,
    name: params.title.trim(),
    description: (params.description ?? '').trim(),
    category: params.category.trim(),
    icon: WORKSPACE_HABIT_ICONS[idx % WORKSPACE_HABIT_ICONS.length],
    color: WORKSPACE_HABIT_COLORS[idx % WORKSPACE_HABIT_COLORS.length],
    frequencyType: schedule.frequencyType,
    selectedWeekdays: schedule.selectedWeekdays,
    weeklyTarget: schedule.weeklyTarget,
    targetValue: params.targetValue ?? 1,
    unit: (params.unit ?? 'session').trim(),
    startDate: params.todayKey,
    reminderTime: params.preferredTime ?? undefined,
    notes: (params.notes ?? '').trim(),
    archived: false,
    paused: false,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
}

export function buildTaskRecord(params: {
  id: string;
  title: string;
  notes?: string;
  date: string;
  block: DayBlock;
  priority: PriorityLevel;
  category?: string;
  estimatedMinutes?: number;
  recurrence?: RecurrenceRule;
  goalId?: string;
  order: number;
  nowIso: string;
}): Task {
  return {
    id: params.id,
    title: params.title.trim(),
    notes: (params.notes ?? '').trim(),
    date: params.date,
    block: params.block,
    priority: params.priority,
    category: (params.category ?? 'Personal').trim(),
    estimatedMinutes: params.estimatedMinutes ?? 25,
    recurrence: params.recurrence ?? 'none',
    completed: false,
    goalId: params.goalId,
    order: params.order,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
}

export function mergeFocusSettings(
  current: FocusSettings,
  patch: Partial<Omit<FocusSettings, 'id'>>,
): FocusSettings {
  return {
    ...current,
    ...(patch.preferredSessionMinutes !== undefined
      ? { preferredSessionMinutes: patch.preferredSessionMinutes }
      : {}),
    ...(patch.breakMinutes !== undefined ? { breakMinutes: patch.breakMinutes } : {}),
    ...(patch.dailyGoalMinutes !== undefined ? { dailyGoalMinutes: patch.dailyGoalMinutes } : {}),
    ...(patch.distractingSites !== undefined ? { distractingSites: [...patch.distractingSites] } : {}),
    ...(patch.focusRoutineSteps !== undefined ? { focusRoutineSteps: [...patch.focusRoutineSteps] } : {}),
    ...(patch.usageBoundaryNote !== undefined ? { usageBoundaryNote: patch.usageBoundaryNote } : {}),
    id: 'primary',
  };
}
