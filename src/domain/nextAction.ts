import { diffDays, getStartOfWeek, toDateKey } from './dates';
import { calculateGoalProgress } from './goals';
import {
  classifyHabitTrackingType,
  formatHabitProgressLabel,
  formatHabitTargetShort,
  type HabitTrackingKind,
} from './habitProgress';
import { calculateHabitStats, isHabitScheduledOnDate, type HabitStats } from './habits';
import type {
  CalendarEvent,
  DayBlock,
  FocusSession,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  PriorityLevel,
  Task,
  UserProfile,
} from './types';

/**
 * Pure L0 Dashboard Next-Action Prioritization Engine.
 *
 * Deterministically answers four core questions for the user:
 * 1. What matters most today?
 * 2. What should I do next?
 * 3. Why does it matter right now?
 * 4. How much progress have I made today?
 */

export interface DashboardGuidanceInput {
  profile: UserProfile;
  habits: Habit[];
  habitLogs: HabitLog[];
  goals: Goal[];
  milestones: GoalMilestone[];
  tasks: Task[];
  calendarEvents: CalendarEvent[];
  focusSessions: FocusSession[];
  focusSettings: FocusSettings;
  todayKey?: string;
  currentHour?: number;
  currentMinute?: number;
}

export type RecommendedActionKind =
  | 'overdue_task'
  | 'upcoming_event'
  | 'today_task'
  | 'habit_in_progress'
  | 'habit_scheduled'
  | 'goal_milestone'
  | 'focus_block'
  | 'all_clear'
  | 'start_setup';

export interface RecommendedNextAction {
  kind: RecommendedActionKind;
  title: string;
  whyItMatters: string;
  contextTag: string;
  progressLabel?: string;
  estimatedLabel?: string;
  ctaLabel: string;
  route: string;
  taskId?: string;
  habitId?: string;
  goalId?: string;
  milestoneId?: string;
  eventId?: string;
  urgency: 'high' | 'medium' | 'calm';
}

export interface TodayHabitItem {
  habit: Habit;
  stats: HabitStats;
  trackingKind: HabitTrackingKind;
  percent: number;
  remaining: number;
  inProgress: boolean;
}

export interface PriorityActionItem {
  id: string;
  kind: 'overdue_task' | 'today_task' | 'habit' | 'event';
  title: string;
  subtitle: string;
  completed: boolean;
  priority: PriorityLevel;
  task?: Task;
  habitItem?: TodayHabitItem;
  event?: CalendarEvent;
}

export interface DashboardDailySummary {
  habitsCompleted: number;
  habitsScheduled: number;
  tasksCompleted: number;
  tasksTotalToday: number;
  overdueTasksCount: number;
  focusMinutesToday: number;
  focusGoalMinutes: number;
  activeGoalsCount: number;
  averageGoalProgress: number;
  todayEventsCount: number;
  overallProgressPercent: number;
}

export interface DashboardGuidanceResult {
  todayKey: string;
  currentBlock: DayBlock;
  isNewUser: boolean;
  primaryAction: RecommendedNextAction;
  topTodayItems: PriorityActionItem[];
  overdueTasks: Task[];
  todayTasks: Task[];
  scheduledHabits: TodayHabitItem[];
  todayEvents: CalendarEvent[];
  activeGoals: Array<{ goal: Goal; progressPercent: number; nextMilestone?: GoalMilestone }>;
  dailySummary: DashboardDailySummary;
}

export function getDayBlockForHour(hour: number): DayBlock {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function priorityRank(priority: PriorityLevel): number {
  if (priority === 'high') return 3;
  if (priority === 'medium') return 2;
  return 1;
}

function blockOrder(block: DayBlock): number {
  if (block === 'morning') return 0;
  if (block === 'afternoon') return 1;
  return 2;
}

export function computeDashboardGuidance(input: DashboardGuidanceInput): DashboardGuidanceResult {
  const todayKey = input.todayKey ?? toDateKey();
  const now = new Date();
  const currentHour = input.currentHour ?? now.getHours();
  const currentMinute = input.currentMinute ?? now.getMinutes();
  const nowTotalMinutes = currentHour * 60 + currentMinute;
  const currentBlock = getDayBlockForHour(currentHour);

  const activeHabits = input.habits.filter((h) => !h.archived && !h.paused);
  const activeGoalsRaw = input.goals.filter((g) => g.status === 'active');

  const isNewUser =
    activeHabits.length === 0 &&
    activeGoalsRaw.length === 0 &&
    input.tasks.length === 0 &&
    input.calendarEvents.length === 0;

  // 1. Overdue tasks (date < today, incomplete)
  const overdueTasks = input.tasks
    .filter((t) => !t.completed && t.date < todayKey)
    .sort((a, b) => {
      const pDiff = priorityRank(b.priority) - priorityRank(a.priority);
      if (pDiff !== 0) return pDiff;
      return a.date.localeCompare(b.date);
    });

  // 2. Today's tasks sorted by completion, current-block alignment, priority, order
  const todayTasks = input.tasks
    .filter((t) => t.date === todayKey)
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const pDiff = priorityRank(b.priority) - priorityRank(a.priority);
      if (pDiff !== 0) return pDiff;
      const aMatch = a.block === currentBlock ? 0 : 1;
      const bMatch = b.block === currentBlock ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return blockOrder(a.block) - blockOrder(b.block) || a.order - b.order;
    });

  // 3. Today's calendar events
  const todayEvents = input.calendarEvents
    .filter((e) => e.date === todayKey)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const upcomingEvents = todayEvents.filter((e) => {
    const endMins = parseTimeToMinutes(e.endTime);
    const startMins = parseTimeToMinutes(e.startTime);
    if (endMins !== null) return endMins >= nowTotalMinutes;
    if (startMins !== null) return startMins + 30 >= nowTotalMinutes;
    return true;
  });

  // 4. Today's scheduled habits (plus weekly_target habits still needing days this week)
  const currentWeekStart = getStartOfWeek(todayKey, true);
  const scheduledHabits: TodayHabitItem[] = activeHabits
    .filter((habit) => {
      if (habit.frequencyType === 'weekly_target') {
        const doneThisWeek = input.habitLogs.filter(
          (l) => l.habitId === habit.id && l.completed && l.date >= currentWeekStart && l.date <= todayKey,
        ).length;
        const doneToday = input.habitLogs.some(
          (l) => l.habitId === habit.id && l.date === todayKey && l.completed,
        );
        return doneToday || doneThisWeek < habit.weeklyTarget;
      }
      return isHabitScheduledOnDate(habit, todayKey);
    })
    .map((habit) => {
      const stats = calculateHabitStats(habit, input.habitLogs, todayKey);
      const trackingKind = classifyHabitTrackingType(habit);
      const safeTarget = Math.max(0.01, habit.targetValue);
      const percent = Math.min(100, Math.round((stats.todayValue / safeTarget) * 100));
      const remaining = Math.max(0, Math.round((safeTarget - stats.todayValue) * 100) / 100);
      const inProgress = stats.todayValue > 0 && !stats.todayCompleted;
      return {
        habit,
        stats,
        trackingKind,
        percent,
        remaining,
        inProgress,
      };
    })
    .sort((a, b) => {
      if (a.stats.todayCompleted !== b.stats.todayCompleted) {
        return a.stats.todayCompleted ? 1 : -1;
      }
      if (a.inProgress !== b.inProgress) return a.inProgress ? -1 : 1;
      return b.stats.currentStreak - a.stats.currentStreak;
    });

  // 5. Active goals & next milestones
  const activeGoals = activeGoalsRaw
    .map((goal) => {
      const prog = calculateGoalProgress(goal, input.milestones, input.tasks, todayKey);
      const nextMilestone = input.milestones
        .filter((m) => m.goalId === goal.id && !m.completed)
        .sort((a, b) => {
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return a.order - b.order;
        })[0];
      return {
        goal,
        progressPercent: prog.percentComplete,
        nextMilestone,
      };
    })
    .sort((a, b) => {
      const pDiff = priorityRank(b.goal.priority) - priorityRank(a.goal.priority);
      if (pDiff !== 0) return pDiff;
      return a.goal.targetDate.localeCompare(b.goal.targetDate);
    });

  // 6. Focus minutes today
  const focusMinutesToday = input.focusSessions
    .filter((s) => s.date === todayKey && s.mode !== 'break')
    .reduce((sum, s) => sum + s.durationMinutes, 0);
  const focusGoalMinutes = Math.max(15, input.focusSettings.dailyGoalMinutes || 60);

  // 7. Determine single clearest Primary Recommended Next Action
  const goalTitleById = new Map(input.goals.map((g) => [g.id, g.title]));
  const primaryAction = selectPrimaryAction({
    isNewUser,
    todayKey,
    currentBlock,
    nowTotalMinutes,
    overdueTasks,
    todayTasks,
    upcomingEvents,
    scheduledHabits,
    activeGoals,
    goalTitleById,
    focusMinutesToday,
    focusGoalMinutes,
  });

  // 8. Build concise Top Today Priorities (max 4 high-signal items, no clutter)
  const topTodayItems: PriorityActionItem[] = [];

  for (const task of overdueTasks.slice(0, 2)) {
    const daysLate = Math.max(1, diffDays(task.date, todayKey));
    topTodayItems.push({
      id: `overdue-${task.id}`,
      kind: 'overdue_task',
      title: task.title,
      subtitle: `Overdue by ${daysLate} ${daysLate === 1 ? 'day' : 'days'} · ${task.estimatedMinutes} min`,
      completed: false,
      priority: task.priority,
      task,
    });
  }

  const pendingTodayTasks = todayTasks.filter((t) => !t.completed);
  for (const task of pendingTodayTasks) {
    if (topTodayItems.length >= 3) break;
    const linkedGoal = task.goalId ? goalTitleById.get(task.goalId) : undefined;
    topTodayItems.push({
      id: `task-${task.id}`,
      kind: 'today_task',
      title: task.title,
      subtitle: `${task.block} · ${task.estimatedMinutes} min${linkedGoal ? ` · ${linkedGoal}` : ''}`,
      completed: false,
      priority: task.priority,
      task,
    });
  }

  const pendingHabits = scheduledHabits.filter((h) => !h.stats.todayCompleted);
  for (const item of pendingHabits) {
    if (topTodayItems.length >= 4) break;
    const progressText =
      item.trackingKind === 'binary'
        ? item.stats.currentStreak > 0
          ? `${item.stats.currentStreak}-${item.stats.streakUnit === 'weeks' ? 'wk' : 'day'} streak`
          : 'Daily check-in'
        : formatHabitProgressLabel(item.stats.todayValue, item.habit.targetValue, item.habit.unit);
    topTodayItems.push({
      id: `habit-${item.habit.id}`,
      kind: 'habit',
      title: item.habit.name,
      subtitle: item.inProgress ? `In progress · ${progressText}` : progressText,
      completed: false,
      priority: item.inProgress || item.stats.currentStreak >= 3 ? 'high' : 'medium',
      habitItem: item,
    });
  }

  // If everything pending is done, include completed items so user sees their wins today
  if (topTodayItems.length === 0) {
    for (const task of todayTasks.slice(0, 2)) {
      topTodayItems.push({
        id: `task-done-${task.id}`,
        kind: 'today_task',
        title: task.title,
        subtitle: `Completed · ${task.estimatedMinutes} min`,
        completed: true,
        priority: task.priority,
        task,
      });
    }
    for (const item of scheduledHabits.slice(0, 2)) {
      topTodayItems.push({
        id: `habit-done-${item.habit.id}`,
        kind: 'habit',
        title: item.habit.name,
        subtitle: `Completed · ${formatHabitTargetShort(item.habit.targetValue, item.habit.unit)}`,
        completed: true,
        priority: 'medium',
        habitItem: item,
      });
    }
  }

  // 9. Daily progress summary (non-redundant single source of truth)
  const habitsCompleted = scheduledHabits.filter((h) => h.stats.todayCompleted).length;
  const habitsScheduled = scheduledHabits.length;
  const tasksCompleted = todayTasks.filter((t) => t.completed).length;
  const tasksTotalToday = todayTasks.length;

  const habitRatio = habitsScheduled > 0 ? habitsCompleted / habitsScheduled : null;
  const taskRatio = tasksTotalToday > 0 ? tasksCompleted / tasksTotalToday : null;
  const focusRatio = focusGoalMinutes > 0 ? Math.min(1, focusMinutesToday / focusGoalMinutes) : null;

  const components: number[] = [];
  if (habitRatio !== null) components.push(habitRatio);
  if (taskRatio !== null) components.push(taskRatio);
  if (focusRatio !== null && (focusMinutesToday > 0 || (habitRatio === null && taskRatio === null))) {
    components.push(focusRatio);
  }
  const overallProgressPercent =
    components.length > 0
      ? Math.round((components.reduce((a, b) => a + b, 0) / components.length) * 100)
      : 0;

  const averageGoalProgress =
    activeGoals.length > 0
      ? Math.round(activeGoals.reduce((sum, g) => sum + g.progressPercent, 0) / activeGoals.length)
      : 0;

  return {
    todayKey,
    currentBlock,
    isNewUser,
    primaryAction,
    topTodayItems,
    overdueTasks,
    todayTasks,
    scheduledHabits,
    todayEvents,
    activeGoals,
    dailySummary: {
      habitsCompleted,
      habitsScheduled,
      tasksCompleted,
      tasksTotalToday,
      overdueTasksCount: overdueTasks.length,
      focusMinutesToday,
      focusGoalMinutes,
      activeGoalsCount: activeGoals.length,
      averageGoalProgress,
      todayEventsCount: todayEvents.length,
      overallProgressPercent,
    },
  };
}

function selectPrimaryAction(params: {
  isNewUser: boolean;
  todayKey: string;
  currentBlock: DayBlock;
  nowTotalMinutes: number;
  overdueTasks: Task[];
  todayTasks: Task[];
  upcomingEvents: CalendarEvent[];
  scheduledHabits: TodayHabitItem[];
  activeGoals: Array<{ goal: Goal; progressPercent: number; nextMilestone?: GoalMilestone }>;
  goalTitleById: Map<string, string>;
  focusMinutesToday: number;
  focusGoalMinutes: number;
}): RecommendedNextAction {
  const {
    isNewUser,
    todayKey,
    currentBlock,
    nowTotalMinutes,
    overdueTasks,
    todayTasks,
    upcomingEvents,
    scheduledHabits,
    activeGoals,
    goalTitleById,
    focusMinutesToday,
    focusGoalMinutes,
  } = params;

  if (isNewUser) {
    return {
      kind: 'start_setup',
      title: 'Set up your starting workspace',
      whyItMatters:
        'Run AI Personal Calibration to build goals and habits matched to your real schedule, or add your first habit manually.',
      contextTag: 'Getting Started',
      ctaLabel: 'Start Calibration',
      route: '/onboarding',
      urgency: 'medium',
    };
  }

  // 1. Imminent calendar event (starting within 60 minutes or currently happening)
  const imminentEvent = upcomingEvents.find((e) => {
    const startMins = parseTimeToMinutes(e.startTime);
    const endMins = parseTimeToMinutes(e.endTime);
    if (startMins === null) return false;
    const startsSoon = startMins >= nowTotalMinutes && startMins - nowTotalMinutes <= 60;
    const inProgressNow = startMins <= nowTotalMinutes && (endMins === null || endMins > nowTotalMinutes);
    return startsSoon || inProgressNow;
  });
  if (imminentEvent) {
    const startMins = parseTimeToMinutes(imminentEvent.startTime) ?? nowTotalMinutes;
    const minsUntil = startMins - nowTotalMinutes;
    return {
      kind: 'upcoming_event',
      title: imminentEvent.title,
      whyItMatters:
        minsUntil <= 0
          ? `Currently scheduled (${imminentEvent.startTime}–${imminentEvent.endTime}).`
          : `Starts in ${minsUntil} min (${imminentEvent.startTime}–${imminentEvent.endTime}).`,
      contextTag: 'On Your Schedule',
      estimatedLabel: `${imminentEvent.startTime}–${imminentEvent.endTime}`,
      ctaLabel: 'Open Calendar',
      route: '/calendar',
      eventId: imminentEvent.id,
      urgency: 'high',
    };
  }

  // 2. High-priority overdue task
  const highOverdue = overdueTasks.find((t) => t.priority === 'high');
  if (highOverdue) {
    const daysLate = Math.max(1, diffDays(highOverdue.date, todayKey));
    const goalName = highOverdue.goalId ? goalTitleById.get(highOverdue.goalId) : undefined;
    return {
      kind: 'overdue_task',
      title: highOverdue.title,
      whyItMatters: `High-priority task overdue by ${daysLate} ${daysLate === 1 ? 'day' : 'days'}${
        goalName ? ` · linked to "${goalName}"` : ''
      }. Clearing it removes backlog friction.`,
      contextTag: 'Overdue Priority',
      estimatedLabel: `${highOverdue.estimatedMinutes} min`,
      ctaLabel: 'Mark Complete',
      route: '/planner',
      taskId: highOverdue.id,
      urgency: 'high',
    };
  }

  // 3. High-priority task in current time block
  const pendingTodayTasks = todayTasks.filter((t) => !t.completed);
  const currentBlockHighTask = pendingTodayTasks.find(
    (t) => t.priority === 'high' && t.block === currentBlock,
  );
  if (currentBlockHighTask) {
    const goalName = currentBlockHighTask.goalId ? goalTitleById.get(currentBlockHighTask.goalId) : undefined;
    return {
      kind: 'today_task',
      title: currentBlockHighTask.title,
      whyItMatters: `Your top priority planned for this ${currentBlock}${
        goalName ? ` — directly advances "${goalName}"` : ''
      }.`,
      contextTag: `${currentBlock[0].toUpperCase()}${currentBlock.slice(1)} Priority`,
      estimatedLabel: `${currentBlockHighTask.estimatedMinutes} min`,
      ctaLabel: 'Complete Task',
      route: '/planner',
      taskId: currentBlockHighTask.id,
      urgency: 'high',
    };
  }

  // 4. Quantitative habit already in progress today (build on momentum)
  const inProgressHabit = scheduledHabits.find((h) => h.inProgress);
  if (inProgressHabit) {
    return {
      kind: 'habit_in_progress',
      title: inProgressHabit.habit.name,
      whyItMatters: `You've already logged ${formatHabitProgressLabel(
        inProgressHabit.stats.todayValue,
        inProgressHabit.habit.targetValue,
        inProgressHabit.habit.unit,
      )} today (${inProgressHabit.percent}%). Finish the remaining ${formatHabitTargetShort(
        inProgressHabit.remaining,
        inProgressHabit.habit.unit,
      )} while momentum is high.`,
      contextTag: 'In Progress Today',
      progressLabel: formatHabitProgressLabel(
        inProgressHabit.stats.todayValue,
        inProgressHabit.habit.targetValue,
        inProgressHabit.habit.unit,
      ),
      ctaLabel: 'Log Progress',
      route: `/habits/${inProgressHabit.habit.id}`,
      habitId: inProgressHabit.habit.id,
      urgency: 'medium',
    };
  }

  // 5. Any remaining high-priority task today or overdue medium task
  const anyHighTask = pendingTodayTasks.find((t) => t.priority === 'high');
  if (anyHighTask) {
    const goalName = anyHighTask.goalId ? goalTitleById.get(anyHighTask.goalId) : undefined;
    return {
      kind: 'today_task',
      title: anyHighTask.title,
      whyItMatters: `High-priority task on today's plan (${anyHighTask.block} block)${
        goalName ? ` for "${goalName}"` : ''
      }.`,
      contextTag: "Today's Top Priority",
      estimatedLabel: `${anyHighTask.estimatedMinutes} min`,
      ctaLabel: 'Complete Task',
      route: '/planner',
      taskId: anyHighTask.id,
      urgency: 'high',
    };
  }

  const anyOverdue = overdueTasks[0];
  if (anyOverdue) {
    const daysLate = Math.max(1, diffDays(anyOverdue.date, todayKey));
    return {
      kind: 'overdue_task',
      title: anyOverdue.title,
      whyItMatters: `Carried over from ${daysLate} ${daysLate === 1 ? 'day' : 'days'} ago. Knock it out or reschedule in Planner.`,
      contextTag: 'Overdue Task',
      estimatedLabel: `${anyOverdue.estimatedMinutes} min`,
      ctaLabel: 'Mark Complete',
      route: '/planner',
      taskId: anyOverdue.id,
      urgency: 'medium',
    };
  }

  // 6. Scheduled habit with streak protection or matching reminder window
  const pendingHabits = scheduledHabits.filter((h) => !h.stats.todayCompleted);
  const streakHabit = pendingHabits.find((h) => h.stats.currentStreak >= 2);
  if (streakHabit) {
    return {
      kind: 'habit_scheduled',
      title: streakHabit.habit.name,
      whyItMatters: `Complete ${formatHabitTargetShort(
        streakHabit.habit.targetValue,
        streakHabit.habit.unit,
      )} today to extend your ${streakHabit.stats.currentStreak}-${
        streakHabit.stats.streakUnit === 'weeks' ? 'week' : 'day'
      } streak.`,
      contextTag: 'Protect Streak',
      progressLabel: formatHabitProgressLabel(
        streakHabit.stats.todayValue,
        streakHabit.habit.targetValue,
        streakHabit.habit.unit,
      ),
      ctaLabel: streakHabit.trackingKind === 'binary' ? 'Complete Habit' : 'Log Progress',
      route: `/habits/${streakHabit.habit.id}`,
      habitId: streakHabit.habit.id,
      urgency: 'medium',
    };
  }

  // 7. Remaining today task
  const nextTask = pendingTodayTasks[0];
  if (nextTask) {
    return {
      kind: 'today_task',
      title: nextTask.title,
      whyItMatters: `Planned for your ${nextTask.block} block (${nextTask.priority} priority).`,
      contextTag: 'Next Planned Task',
      estimatedLabel: `${nextTask.estimatedMinutes} min`,
      ctaLabel: 'Complete Task',
      route: '/planner',
      taskId: nextTask.id,
      urgency: 'medium',
    };
  }

  // 8. Remaining scheduled habit
  const nextHabit = pendingHabits[0];
  if (nextHabit) {
    return {
      kind: 'habit_scheduled',
      title: nextHabit.habit.name,
      whyItMatters: `Scheduled for today — target is ${formatHabitTargetShort(
        nextHabit.habit.targetValue,
        nextHabit.habit.unit,
      )}.`,
      contextTag: "Today's Habit",
      progressLabel: formatHabitProgressLabel(
        nextHabit.stats.todayValue,
        nextHabit.habit.targetValue,
        nextHabit.habit.unit,
      ),
      ctaLabel: nextHabit.trackingKind === 'binary' ? 'Complete Habit' : 'Log Progress',
      route: `/habits/${nextHabit.habit.id}`,
      habitId: nextHabit.habit.id,
      urgency: 'calm',
    };
  }

  // 9. Urgent / next active goal milestone
  const goalWithMilestone = activeGoals.find((g) => g.nextMilestone);
  if (goalWithMilestone?.nextMilestone) {
    const ms = goalWithMilestone.nextMilestone;
    const dueInfo = ms.dueDate ? ` (due ${ms.dueDate})` : '';
    return {
      kind: 'goal_milestone',
      title: ms.title,
      whyItMatters: `Next milestone for "${goalWithMilestone.goal.title}"${dueInfo} — currently at ${goalWithMilestone.progressPercent}%.`,
      contextTag: 'Goal Milestone',
      progressLabel: `${goalWithMilestone.progressPercent}% goal progress`,
      ctaLabel: 'Open Goal',
      route: `/goals/${goalWithMilestone.goal.id}`,
      goalId: goalWithMilestone.goal.id,
      milestoneId: ms.id,
      urgency: 'calm',
    };
  }

  // 10. Focus session if focus target remaining and user has done zero focus
  if (focusMinutesToday < focusGoalMinutes && (todayTasks.length > 0 || scheduledHabits.length > 0)) {
    const remainingFocus = focusGoalMinutes - focusMinutesToday;
    return {
      kind: 'focus_block',
      title: `Run a ${Math.min(25, remainingFocus)}-minute Focus session`,
      whyItMatters: `All scheduled tasks and habits are complete. You have ${remainingFocus} min left toward your daily focus target.`,
      contextTag: 'Deep Focus',
      progressLabel: `${focusMinutesToday} / ${focusGoalMinutes} min`,
      ctaLabel: 'Open Focus Timer',
      route: '/focus',
      urgency: 'calm',
    };
  }

  // 11. All clear!
  return {
    kind: 'all_clear',
    title: "You're caught up for today",
    whyItMatters:
      'Every scheduled habit and priority task for today is complete. Capture a quick reflection or plan tomorrow calmly.',
    contextTag: 'Day Complete',
    ctaLabel: 'Write Reflection',
    route: '/reflections',
    urgency: 'calm',
  };
}
