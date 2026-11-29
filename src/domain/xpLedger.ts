import { getDefaultTimezone, getDateKeyInTimezone, resolveTimezone } from './dates';
import {
  ACHIEVEMENT_CATALOG,
  calculateLevelInfo,
  evaluateNewAchievements,
  STREAK_MILESTONES,
  XP_RULES,
  type LevelInfo,
} from './gamification';
import { calculateHabitStats } from './habits';
import type {
  AchievementDefinition,
  BreathingSession,
  Challenge,
  DaySessionRecord,
  FocusSession,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  MealEntry,
  Reflection,
  RewardSourceType,
  SocialSession,
  Task,
  UserAchievement,
  WorkoutSession,
  XPRewardRecord,
  XPSystemMeta,
} from './types';

/* -------------------------------------------------------------------------- */
/* Source Catalog & Deterministic Identity                                    */
/* -------------------------------------------------------------------------- */

export interface RewardSourceMetadata {
  sourceType: RewardSourceType;
  displayName: string;
  defaultXp: number;
  reversible: boolean;
  commitmentBoundary: 'day_close' | 'immediate_system';
}

export const XP_SOURCE_CATALOG: Record<RewardSourceType, RewardSourceMetadata> = {
  planner_task: {
    sourceType: 'planner_task',
    displayName: 'Daily Planner Task',
    defaultXp: XP_RULES.taskComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  habit_completion: {
    sourceType: 'habit_completion',
    displayName: 'Habit Completion',
    defaultXp: XP_RULES.habitComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  goal_milestone: {
    sourceType: 'goal_milestone',
    displayName: 'Goal Milestone',
    defaultXp: XP_RULES.goalMilestoneComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  goal_completion: {
    sourceType: 'goal_completion',
    displayName: 'Goal Completion',
    defaultXp: XP_RULES.goalComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  challenge_completion: {
    sourceType: 'challenge_completion',
    displayName: 'Challenge Completion',
    defaultXp: XP_RULES.challengeCompleteDefault,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  focus_session: {
    sourceType: 'focus_session',
    displayName: 'Focus Session',
    defaultXp: XP_RULES.focusSessionComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  workout_session: {
    sourceType: 'workout_session',
    displayName: 'Workout & Activity',
    defaultXp: XP_RULES.workoutComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  daily_reflection: {
    sourceType: 'daily_reflection',
    displayName: 'Daily Reflection',
    defaultXp: XP_RULES.reflectionWritten,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  social_practice: {
    sourceType: 'social_practice',
    displayName: 'Social Practice',
    defaultXp: XP_RULES.socialPracticeComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  breathing_session: {
    sourceType: 'breathing_session',
    displayName: 'Breathing Session',
    defaultXp: XP_RULES.breathingSessionComplete,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  meal_logged: {
    sourceType: 'meal_logged',
    displayName: 'Meal Logged',
    defaultXp: XP_RULES.mealLogged,
    reversible: true,
    commitmentBoundary: 'day_close',
  },
  streak_milestone: {
    sourceType: 'streak_milestone',
    displayName: 'Streak Milestone',
    defaultXp: 30,
    reversible: false,
    commitmentBoundary: 'day_close',
  },
  achievement_unlock: {
    sourceType: 'achievement_unlock',
    displayName: 'Achievement Unlock',
    defaultXp: 40,
    reversible: false,
    commitmentBoundary: 'day_close',
  },
  legacy_migration: {
    sourceType: 'legacy_migration',
    displayName: 'Migrated Permanent XP',
    defaultXp: 0,
    reversible: false,
    commitmentBoundary: 'immediate_system',
  },
  sample_seed: {
    sourceType: 'sample_seed',
    displayName: 'Sample Starter Workspace',
    defaultXp: 240,
    reversible: false,
    commitmentBoundary: 'immediate_system',
  },
};

export function buildRewardIdempotencyKey(sourceType: RewardSourceType, entityKey: string): string {
  return `${sourceType}:${entityKey}`;
}

export function buildRewardId(idempotencyKey: string): string {
  return `rew:${idempotencyKey}`;
}

export function buildHabitRewardEntityKey(habitId: string, dateKey: string): string {
  return `${habitId}:${dateKey}`;
}

export function buildStreakMilestoneEntityKey(habitId: string, streakDays: number): string {
  return `${habitId}:${streakDays}`;
}

/* -------------------------------------------------------------------------- */
/* State Machine Transitions (Idempotent & Reversible Before Commitment)      */
/* -------------------------------------------------------------------------- */

export interface PendingActivationParams {
  sourceType: RewardSourceType;
  sourceEntityId: string;
  idempotencyKey: string;
  sessionDayId: string;
  xpAmount: number;
  label: string;
  nowIso: string;
}

export type ActivationOutcomeReason =
  | 'created'
  | 'reactivated'
  | 'already_pending'
  | 'already_committed'
  | 'zero_amount';

export interface PendingActivationOutcome {
  record: XPRewardRecord | null;
  changed: boolean;
  xpDelta: number;
  reason: ActivationOutcomeReason;
}

/**
 * Activates or creates a single pending reward for an entity.
 * - Committed rewards are immutable and NEVER duplicated or re-awarded.
 * - Already pending rewards are idempotent no-ops (0 delta).
 * - Previously reversed rewards reactivate the SAME record with its original deterministic XP.
 */
export function applyPendingActivation(
  existing: XPRewardRecord | undefined,
  params: PendingActivationParams,
): PendingActivationOutcome {
  const safeXp = Number.isFinite(params.xpAmount) ? Math.max(0, Math.round(params.xpAmount)) : 0;

  if (existing) {
    if (existing.status === 'committed') {
      return { record: existing, changed: false, xpDelta: 0, reason: 'already_committed' };
    }
    if (existing.status === 'pending') {
      return { record: existing, changed: false, xpDelta: 0, reason: 'already_pending' };
    }
    // Status is 'reversed': reactivate the exact same ledger entry, keeping original deterministic XP
    const reactivatedAmount = existing.xpAmount > 0 ? existing.xpAmount : safeXp;
    const reactivated: XPRewardRecord = {
      ...existing,
      status: 'pending',
      xpAmount: reactivatedAmount,
      sessionDayId: params.sessionDayId,
      label: params.label || existing.label,
      updatedAt: params.nowIso,
      reversedAt: undefined,
    };
    return {
      record: reactivated,
      changed: true,
      xpDelta: reactivated.xpAmount,
      reason: 'reactivated',
    };
  }

  if (safeXp <= 0) {
    return { record: null, changed: false, xpDelta: 0, reason: 'zero_amount' };
  }

  const created: XPRewardRecord = {
    id: buildRewardId(params.idempotencyKey),
    idempotencyKey: params.idempotencyKey,
    sourceType: params.sourceType,
    sourceEntityId: params.sourceEntityId,
    sessionDayId: params.sessionDayId,
    xpAmount: safeXp,
    status: 'pending',
    label: params.label,
    reversible: XP_SOURCE_CATALOG[params.sourceType].reversible,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };

  return {
    record: created,
    changed: true,
    xpDelta: created.xpAmount,
    reason: 'created',
  };
}

export type ReversalOutcomeReason =
  | 'reversed'
  | 'already_reversed'
  | 'already_committed'
  | 'not_found';

export interface PendingReversalOutcome {
  record: XPRewardRecord | null;
  changed: boolean;
  xpDelta: number;
  reason: ReversalOutcomeReason;
}

/**
 * Reverses a pending reward before commitment.
 * - Committed rewards are permanent and CANNOT be reversed.
 * - Already reversed rewards are idempotent no-ops (never double-subtract).
 */
export function applyPendingReversal(
  existing: XPRewardRecord | undefined,
  nowIso: string,
): PendingReversalOutcome {
  if (!existing) {
    return { record: null, changed: false, xpDelta: 0, reason: 'not_found' };
  }
  if (existing.status === 'committed') {
    return { record: existing, changed: false, xpDelta: 0, reason: 'already_committed' };
  }
  if (existing.status === 'reversed') {
    return { record: existing, changed: false, xpDelta: 0, reason: 'already_reversed' };
  }

  const reversed: XPRewardRecord = {
    ...existing,
    status: 'reversed',
    reversedAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    record: reversed,
    changed: true,
    xpDelta: -existing.xpAmount,
    reason: 'reversed',
  };
}

/* -------------------------------------------------------------------------- */
/* Live Entity Validation Before Day-Close Commitment                         */
/* -------------------------------------------------------------------------- */

export interface LiveEntitiesForValidation {
  habits: Habit[];
  habitLogs: HabitLog[];
  tasks: Task[];
  goals: Goal[];
  milestones: GoalMilestone[];
  challenges: Challenge[];
  focusSessions: FocusSession[];
  workoutSessions: WorkoutSession[];
  reflections: Reflection[];
  socialSessions: SocialSession[];
  breathingSessions: BreathingSession[];
  meals: MealEntry[];
}

export function isRewardStillValid(
  record: XPRewardRecord,
  entities: LiveEntitiesForValidation,
): boolean {
  if (record.xpAmount <= 0) return false;

  switch (record.sourceType) {
    case 'planner_task': {
      const task = entities.tasks.find((t) => t.id === record.sourceEntityId);
      return Boolean(task && task.completed);
    }
    case 'habit_completion': {
      const sepIndex = record.sourceEntityId.lastIndexOf(':');
      if (sepIndex <= 0) return false;
      const habitId = record.sourceEntityId.slice(0, sepIndex);
      const dateKey = record.sourceEntityId.slice(sepIndex + 1);
      const habit = entities.habits.find((h) => h.id === habitId);
      if (!habit) return false;
      const log = entities.habitLogs.find((l) => l.habitId === habitId && l.date === dateKey);
      return Boolean(log && log.completed);
    }
    case 'goal_milestone': {
      const ms = entities.milestones.find((m) => m.id === record.sourceEntityId);
      if (!ms || !ms.completed) return false;
      return entities.goals.some((g) => g.id === ms.goalId);
    }
    case 'goal_completion': {
      const goal = entities.goals.find((g) => g.id === record.sourceEntityId);
      return Boolean(goal && goal.status === 'completed');
    }
    case 'challenge_completion': {
      const ch = entities.challenges.find((c) => c.id === record.sourceEntityId);
      return Boolean(ch && ch.completed);
    }
    case 'focus_session': {
      const fs = entities.focusSessions.find((f) => f.id === record.sourceEntityId);
      return Boolean(fs && fs.completed && fs.mode !== 'break');
    }
    case 'workout_session': {
      return entities.workoutSessions.some((w) => w.id === record.sourceEntityId);
    }
    case 'daily_reflection': {
      return entities.reflections.some(
        (r) => r.date === record.sourceEntityId && r.content.trim().length > 0,
      );
    }
    case 'social_practice': {
      const ss = entities.socialSessions.find((s) => s.id === record.sourceEntityId);
      return Boolean(ss && ss.feedback);
    }
    case 'breathing_session': {
      const bs = entities.breathingSessions.find((b) => b.id === record.sourceEntityId);
      return Boolean(bs && bs.durationSeconds > 0);
    }
    case 'meal_logged': {
      return entities.meals.some((m) => m.id === record.sourceEntityId);
    }
    case 'streak_milestone':
    case 'achievement_unlock':
    case 'legacy_migration':
    case 'sample_seed':
      return true;
    default:
      return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Committed-Only Achievements & Streak Milestones (Evaluated at Day Close)   */
/* -------------------------------------------------------------------------- */

function getUncommittedKeys(ledger: XPRewardRecord[]): Set<string> {
  const keys = new Set<string>();
  for (const r of ledger) {
    if (r.status === 'pending' || r.status === 'reversed') {
      keys.add(r.idempotencyKey);
    }
  }
  return keys;
}

/**
 * Evaluates achievements strictly against committed evidence.
 * Any entity whose reward is currently pending or reversed is excluded so
 * uncommitted completions can NEVER permanently unlock an achievement.
 */
export function evaluateCommittedAchievements(
  entities: LiveEntitiesForValidation,
  ledger: XPRewardRecord[],
  existingAchievements: UserAchievement[],
): AchievementDefinition[] {
  const uncommittedKeys = getUncommittedKeys(ledger);
  const committedAchievementKeys = new Set(
    ledger
      .filter((r) => r.sourceType === 'achievement_unlock' && r.status === 'committed')
      .map((r) => r.sourceEntityId),
  );

  const alreadyUnlocked: UserAchievement[] = [
    ...existingAchievements,
    ...Array.from(committedAchievementKeys)
      .filter((id) => !existingAchievements.some((u) => u.id === id))
      .map((id) => ({ id, unlockedAt: '' })),
  ];

  const committedHabitLogs = entities.habitLogs.filter(
    (l) =>
      l.completed &&
      !uncommittedKeys.has(
        buildRewardIdempotencyKey('habit_completion', buildHabitRewardEntityKey(l.habitId, l.date)),
      ),
  );
  const committedTasks = entities.tasks.filter(
    (t) =>
      t.completed &&
      !uncommittedKeys.has(buildRewardIdempotencyKey('planner_task', t.id)),
  );
  const committedFocus = entities.focusSessions.filter(
    (f) =>
      f.completed &&
      f.mode !== 'break' &&
      !uncommittedKeys.has(buildRewardIdempotencyKey('focus_session', f.id)),
  );
  const committedReflections = entities.reflections.filter(
    (r) => !uncommittedKeys.has(buildRewardIdempotencyKey('daily_reflection', r.date)),
  );
  const committedGoals = entities.goals.filter(
    (g) =>
      g.status === 'completed' &&
      !uncommittedKeys.has(buildRewardIdempotencyKey('goal_completion', g.id)),
  );
  const committedWorkouts = entities.workoutSessions.filter(
    (w) => !uncommittedKeys.has(buildRewardIdempotencyKey('workout_session', w.id)),
  );
  const committedSocial = entities.socialSessions.filter(
    (s) =>
      Boolean(s.feedback) &&
      !uncommittedKeys.has(buildRewardIdempotencyKey('social_practice', s.id)),
  );
  const committedBreathing = entities.breathingSessions.filter(
    (b) => !uncommittedKeys.has(buildRewardIdempotencyKey('breathing_session', b.id)),
  );
  const committedChallenges = entities.challenges.filter(
    (c) =>
      c.completed &&
      !uncommittedKeys.has(buildRewardIdempotencyKey('challenge_completion', c.id)),
  );

  return evaluateNewAchievements({
    habitLogs: committedHabitLogs,
    tasks: committedTasks,
    focusSessions: committedFocus,
    reflections: committedReflections,
    goals: committedGoals,
    workouts: committedWorkouts,
    socialSessions: committedSocial,
    breathingSessions: committedBreathing,
    challenges: committedChallenges,
    existing: alreadyUnlocked,
  });
}

export interface StreakMilestoneAward {
  habitId: string;
  habitName: string;
  days: number;
  xpReward: number;
  idempotencyKey: string;
  sourceEntityId: string;
  label: string;
}

/**
 * Evaluates deterministic streak milestones strictly from committed habit logs up to `closedDayId`.
 * Each `(habitId, milestoneDays)` pair can only ever be awarded once permanently.
 */
export function evaluateCommittedStreakMilestones(
  habits: Habit[],
  habitLogs: HabitLog[],
  ledger: XPRewardRecord[],
  closedDayId: string,
): StreakMilestoneAward[] {
  const uncommittedKeys = getUncommittedKeys(ledger);
  const committedStreakKeys = new Set(
    ledger
      .filter((r) => r.sourceType === 'streak_milestone' && r.status === 'committed')
      .map((r) => r.idempotencyKey),
  );

  const awards: StreakMilestoneAward[] = [];

  for (const habit of habits) {
    if (habit.archived) continue;
    const eligibleLogs = habitLogs.filter(
      (l) =>
        l.habitId === habit.id &&
        l.completed &&
        l.date <= closedDayId &&
        !uncommittedKeys.has(
          buildRewardIdempotencyKey('habit_completion', buildHabitRewardEntityKey(l.habitId, l.date)),
        ),
    );
    if (eligibleLogs.length === 0) continue;

    const stats = calculateHabitStats(habit, eligibleLogs, closedDayId);
    const maxStreak = Math.max(stats.currentStreak, stats.bestStreak);

    for (const ms of STREAK_MILESTONES) {
      if (maxStreak >= ms.days) {
        const entityKey = buildStreakMilestoneEntityKey(habit.id, ms.days);
        const idempotencyKey = buildRewardIdempotencyKey('streak_milestone', entityKey);
        if (!committedStreakKeys.has(idempotencyKey)) {
          committedStreakKeys.add(idempotencyKey);
          awards.push({
            habitId: habit.id,
            habitName: habit.name,
            days: ms.days,
            xpReward: ms.xpReward,
            idempotencyKey,
            sourceEntityId: entityKey,
            label: `${habit.name} · ${ms.label}`,
          });
        }
      }
    }
  }

  return awards;
}

/* -------------------------------------------------------------------------- */
/* Authoritative Balance & Progression Computation                            */
/* -------------------------------------------------------------------------- */

export function computeCommittedXp(ledger: XPRewardRecord[]): number {
  let total = 0;
  for (const r of ledger) {
    if (r.status === 'committed' && Number.isFinite(r.xpAmount) && r.xpAmount > 0) {
      total += Math.round(r.xpAmount);
    }
  }
  return total;
}

export function computePendingXp(ledger: XPRewardRecord[]): number {
  let total = 0;
  for (const r of ledger) {
    if (r.status === 'pending' && Number.isFinite(r.xpAmount) && r.xpAmount > 0) {
      total += Math.round(r.xpAmount);
    }
  }
  return total;
}

export type ActiveDayDisplayStatus = 'ACTIVE' | 'SETTLING' | 'SETTLED';

export interface UpcomingStreakMilestone {
  habitId: string;
  habitName: string;
  currentCommittedStreak: number;
  nextTargetDays: number;
  daysRemaining: number;
  xpReward: number;
  label: string;
}

export interface XPProgressionSummary {
  committedXp: number;
  pendingXp: number;
  displayedXp: number;
  earnedTodayCommittedXp: number;
  earnedTodayPendingXp: number;
  earnedTodayReversedXp: number;
  earnedTodayTotalXp: number;
  reversedCountToday: number;
  committedCountToday: number;
  awaitingCommitmentCount: number;
  pendingRewards: XPRewardRecord[];
  recentCommittedRewards: XPRewardRecord[];
  permanentLevel: LevelInfo;
  provisionalLevel: LevelInfo;
  hasProvisionalLevelPreview: boolean;
  /** Percentage of the current permanent level span filled by pending XP (clamped to remaining bar). */
  pendingBarPercent: number;
  /** True when pending XP pushes displayed XP past the next level threshold. */
  pendingOverflowsCurrentLevel: boolean;
  activeDayId: string;
  timeZone: string;
  activeDaySession: DaySessionRecord | null;
  activeDayUiStatus: ActiveDayDisplayStatus;
  activeDayClosed: boolean;
  unclosedPastDayIds: string[];
}

export function computeXPProgressionSummary(params: {
  ledger?: XPRewardRecord[];
  daySessions?: DaySessionRecord[];
  activeDayId?: string;
  timeZone?: string;
  fallbackProfileXp?: number;
}): XPProgressionSummary {
  const tz = resolveTimezone(params.timeZone ?? getDefaultTimezone());
  const activeDayId = params.activeDayId ?? getDateKeyInTimezone(new Date(), tz);
  const ledger = params.ledger ?? [];
  const daySessions = params.daySessions ?? [];

  const hasLedgerRecords = ledger.length > 0;
  const committedXp = hasLedgerRecords
    ? computeCommittedXp(ledger)
    : Math.max(0, Math.floor(params.fallbackProfileXp ?? 0));
  const pendingXp = computePendingXp(ledger);
  const displayedXp = committedXp + pendingXp;

  let earnedTodayCommittedXp = 0;
  let earnedTodayPendingXp = 0;
  let earnedTodayReversedXp = 0;
  let reversedCountToday = 0;
  let committedCountToday = 0;
  const pendingRewards: XPRewardRecord[] = [];
  const committedRewards: XPRewardRecord[] = [];
  const pastPendingDays = new Set<string>();

  for (const r of ledger) {
    if (r.status === 'pending' && r.xpAmount > 0) {
      pendingRewards.push(r);
      if (r.sessionDayId === activeDayId) {
        earnedTodayPendingXp += r.xpAmount;
      } else if (r.sessionDayId < activeDayId) {
        pastPendingDays.add(r.sessionDayId);
      }
    } else if (r.status === 'committed' && r.xpAmount > 0) {
      committedRewards.push(r);
      if (
        r.sessionDayId === activeDayId &&
        r.sourceType !== 'legacy_migration' &&
        r.sourceType !== 'sample_seed'
      ) {
        earnedTodayCommittedXp += r.xpAmount;
        committedCountToday += 1;
      }
    } else if (r.status === 'reversed' && r.xpAmount > 0) {
      if (r.sessionDayId === activeDayId) {
        earnedTodayReversedXp += r.xpAmount;
        reversedCountToday += 1;
      }
    }
  }

  pendingRewards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  committedRewards.sort((a, b) =>
    (b.committedAt ?? b.updatedAt).localeCompare(a.committedAt ?? a.updatedAt),
  );

  const permanentLevel = calculateLevelInfo(committedXp);
  const provisionalLevel = calculateLevelInfo(displayedXp);
  const hasProvisionalLevelPreview = provisionalLevel.level > permanentLevel.level;

  const remainingToNextLevel = Math.max(0, permanentLevel.xpForNextLevel - committedXp);
  const pendingOverflowsCurrentLevel = pendingXp > 0 && pendingXp >= remainingToNextLevel;
  const rawPendingBarPercent =
    pendingXp > 0
      ? Math.round((Math.min(pendingXp, remainingToNextLevel) / permanentLevel.xpNeededInLevel) * 100)
      : 0;
  const pendingBarPercent = Math.min(100 - permanentLevel.progressPercent, rawPendingBarPercent);

  const activeDaySession = daySessions.find((s) => s.dayId === activeDayId) ?? null;
  const activeDayUiStatus: ActiveDayDisplayStatus =
    activeDaySession?.status === 'closed'
      ? 'SETTLED'
      : activeDaySession?.status === 'closing'
        ? 'SETTLING'
        : 'ACTIVE';

  return {
    committedXp,
    pendingXp,
    displayedXp,
    earnedTodayCommittedXp,
    earnedTodayPendingXp,
    earnedTodayReversedXp,
    earnedTodayTotalXp: earnedTodayCommittedXp + earnedTodayPendingXp,
    reversedCountToday,
    committedCountToday,
    awaitingCommitmentCount: pendingRewards.length,
    pendingRewards,
    recentCommittedRewards: committedRewards.slice(0, 30),
    permanentLevel,
    provisionalLevel,
    hasProvisionalLevelPreview,
    pendingBarPercent,
    pendingOverflowsCurrentLevel,
    activeDayId,
    timeZone: tz,
    activeDaySession,
    activeDayUiStatus,
    activeDayClosed: activeDaySession?.status === 'closed',
    unclosedPastDayIds: Array.from(pastPendingDays).sort(),
  };
}

/**
 * Computes upcoming streak milestones strictly from committed habit completions
 * so pending completions are never counted as permanent streak progress.
 */
export function computeUpcomingStreakMilestones(params: {
  habits: Habit[];
  habitLogs: HabitLog[];
  ledger: XPRewardRecord[];
  referenceDayId: string;
}): UpcomingStreakMilestone[] {
  const uncommittedKeys = getUncommittedKeys(params.ledger);
  const committedStreakKeys = new Set(
    params.ledger
      .filter((r) => r.sourceType === 'streak_milestone' && r.status === 'committed')
      .map((r) => r.idempotencyKey),
  );

  const upcoming: UpcomingStreakMilestone[] = [];

  for (const habit of params.habits) {
    if (habit.archived || habit.paused) continue;
    const committedLogs = params.habitLogs.filter(
      (l) =>
        l.habitId === habit.id &&
        l.completed &&
        !uncommittedKeys.has(
          buildRewardIdempotencyKey('habit_completion', buildHabitRewardEntityKey(l.habitId, l.date)),
        ),
    );
    const stats = calculateHabitStats(habit, committedLogs, params.referenceDayId);
    const currentCommittedStreak = stats.currentStreak;

    const nextMilestone = STREAK_MILESTONES.find((ms) => {
      const key = buildRewardIdempotencyKey(
        'streak_milestone',
        buildStreakMilestoneEntityKey(habit.id, ms.days),
      );
      return !committedStreakKeys.has(key) && ms.days > currentCommittedStreak;
    });

    if (nextMilestone) {
      upcoming.push({
        habitId: habit.id,
        habitName: habit.name,
        currentCommittedStreak,
        nextTargetDays: nextMilestone.days,
        daysRemaining: Math.max(1, nextMilestone.days - currentCommittedStreak),
        xpReward: nextMilestone.xpReward,
        label: nextMilestone.label,
      });
    }
  }

  return upcoming.sort((a, b) => a.daysRemaining - b.daysRemaining || b.currentCommittedStreak - a.currentCommittedStreak);
}

/* -------------------------------------------------------------------------- */
/* Non-Destructive Legacy Migration (v4 -> v5 & Pre-v5 Backup Imports)        */
/* -------------------------------------------------------------------------- */

export interface LegacyMigrationInput {
  profileXp: number;
  entities: LiveEntitiesForValidation;
  userAchievements: UserAchievement[];
  existingLedger?: XPRewardRecord[];
  existingMeta?: XPSystemMeta | null;
  timeZone?: string;
  nowIso?: string;
}

export interface LegacyMigrationResult {
  newRecords: XPRewardRecord[];
  meta: XPSystemMeta;
  authoritativeCommittedXp: number;
}

/**
 * Idempotently migrates pre-ledger Meridian workspaces to the v5 XP ledger:
 * 1. Preserves existing `profile.xp` as one committed `legacy_migration:v5_initial` record.
 * 2. Writes 0-XP committed reconciliation markers for pre-existing completed entities & unlocked
 *    achievements so toggling historical items cannot double-award XP later.
 * 3. Initializes `XPSystemMeta` with `lastCelebratedLevel` matching the user's current permanent level.
 */
export function buildLegacyMigrationRecords(input: LegacyMigrationInput): LegacyMigrationResult {
  const tz = resolveTimezone(input.timeZone ?? getDefaultTimezone());
  const nowIso = input.nowIso ?? new Date().toISOString();
  const todayKey = getDateKeyInTimezone(new Date(nowIso), tz);
  const existingLedger = input.existingLedger ?? [];
  const existingKeys = new Set(existingLedger.map((r) => r.idempotencyKey));
  const newRecords: XPRewardRecord[] = [];

  const addCommittedRecord = (
    sourceType: RewardSourceType,
    sourceEntityId: string,
    sessionDayId: string,
    xpAmount: number,
    label: string,
  ) => {
    const idempotencyKey = buildRewardIdempotencyKey(sourceType, sourceEntityId);
    if (existingKeys.has(idempotencyKey)) return;
    existingKeys.add(idempotencyKey);
    newRecords.push({
      id: buildRewardId(idempotencyKey),
      idempotencyKey,
      sourceType,
      sourceEntityId,
      sessionDayId,
      xpAmount,
      status: 'committed',
      label,
      reversible: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      committedAt: nowIso,
    });
  };

  const safeLegacyXp = Math.max(0, Math.floor(input.profileXp || 0));
  if (safeLegacyXp > 0 && existingLedger.length === 0) {
    addCommittedRecord(
      'legacy_migration',
      'v5_initial',
      todayKey,
      safeLegacyXp,
      'Migrated Permanent XP Balance',
    );
  }

  // Record 0-XP committed markers for already-completed historical entities so toggling them
  // off and back on after upgrade cannot mint duplicate XP.
  for (const task of input.entities.tasks) {
    if (task.completed) {
      addCommittedRecord('planner_task', task.id, task.date || todayKey, 0, task.title);
    }
  }
  for (const log of input.entities.habitLogs) {
    if (log.completed) {
      addCommittedRecord(
        'habit_completion',
        buildHabitRewardEntityKey(log.habitId, log.date),
        log.date || todayKey,
        0,
        'Migrated habit completion',
      );
    }
  }
  for (const ms of input.entities.milestones) {
    if (ms.completed) {
      addCommittedRecord('goal_milestone', ms.id, todayKey, 0, ms.title);
    }
  }
  for (const goal of input.entities.goals) {
    if (goal.status === 'completed') {
      addCommittedRecord('goal_completion', goal.id, todayKey, 0, goal.title);
    }
  }
  for (const ch of input.entities.challenges) {
    if (ch.completed) {
      addCommittedRecord('challenge_completion', ch.id, ch.startDate || todayKey, 0, ch.title);
    }
  }
  for (const fs of input.entities.focusSessions) {
    if (fs.completed && fs.mode !== 'break') {
      addCommittedRecord('focus_session', fs.id, fs.date || todayKey, 0, fs.intention || 'Focus session');
    }
  }
  for (const ws of input.entities.workoutSessions) {
    addCommittedRecord('workout_session', ws.id, ws.date || todayKey, 0, ws.title);
  }
  for (const ref of input.entities.reflections) {
    if (ref.content.trim().length > 0) {
      addCommittedRecord('daily_reflection', ref.date || todayKey, ref.date || todayKey, 0, 'Daily reflection');
    }
  }
  for (const ss of input.entities.socialSessions) {
    if (ss.feedback) {
      addCommittedRecord('social_practice', ss.id, todayKey, 0, ss.scenarioTitle);
    }
  }
  for (const bs of input.entities.breathingSessions) {
    addCommittedRecord('breathing_session', bs.id, bs.date || todayKey, 0, `${bs.pattern} breathing`);
  }
  for (const meal of input.entities.meals) {
    addCommittedRecord('meal_logged', meal.id, meal.date || todayKey, 0, meal.name);
  }
  for (const ach of input.userAchievements) {
    const def = ACHIEVEMENT_CATALOG.find((a) => a.id === ach.id);
    addCommittedRecord('achievement_unlock', ach.id, todayKey, 0, def?.title ?? ach.id);
  }

  const combinedLedger = [...existingLedger, ...newRecords];
  const authoritativeCommittedXp = computeCommittedXp(combinedLedger);
  const currentLevel = calculateLevelInfo(authoritativeCommittedXp).level;

  const meta: XPSystemMeta = {
    id: 'primary',
    schemaVersion: 5,
    migratedLegacyXp: input.existingMeta?.migratedLegacyXp ?? safeLegacyXp,
    migratedAt: input.existingMeta?.migratedAt ?? nowIso,
    lastActiveDayId: input.existingMeta?.lastActiveDayId ?? todayKey,
    lastTimeZone: input.existingMeta?.lastTimeZone ?? tz,
    lastCelebratedLevel: Math.max(input.existingMeta?.lastCelebratedLevel ?? currentLevel, currentLevel),
    updatedAt: nowIso,
  };

  return {
    newRecords,
    meta,
    authoritativeCommittedXp,
  };
}
