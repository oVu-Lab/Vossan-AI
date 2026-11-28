import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDateKeyInTimezone,
  getMsUntilNextLocalMidnight,
  isValidTimezone,
  resolveTimezone,
} from './dates';
import { calculateLevelInfo, STREAK_MILESTONES, xpThresholdForLevel } from './gamification';
import type {
  BreathingSession,
  Challenge,
  FocusSession,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  MealEntry,
  Reflection,
  SocialSession,
  Task,
  WorkoutSession,
  XPRewardRecord,
} from './types';
import {
  applyPendingActivation,
  applyPendingReversal,
  buildHabitRewardEntityKey,
  buildLegacyMigrationRecords,
  buildRewardId,
  buildRewardIdempotencyKey,
  buildStreakMilestoneEntityKey,
  computeCommittedXp,
  computePendingXp,
  computeXPProgressionSummary,
  evaluateCommittedAchievements,
  evaluateCommittedStreakMilestones,
  isRewardStillValid,
  XP_SOURCE_CATALOG,
  type LiveEntitiesForValidation,
} from './xpLedger';

function emptyEntities(overrides: Partial<LiveEntitiesForValidation> = {}): LiveEntitiesForValidation {
  return {
    habits: [],
    habitLogs: [],
    tasks: [],
    goals: [],
    milestones: [],
    challenges: [],
    focusSessions: [],
    workoutSessions: [],
    reflections: [],
    socialSessions: [],
    breathingSessions: [],
    meals: [],
    ...overrides,
  };
}

function makeTestTask(id: string, title: string, date: string, completed: boolean): Task {
  return {
    id,
    title,
    notes: '',
    date,
    block: 'morning',
    priority: 'high',
    category: 'focus',
    estimatedMinutes: 30,
    recurrence: 'none',
    completed,
    order: 0,
    createdAt: '',
    updatedAt: '',
  };
}

function makeTestHabit(id: string, name: string): Habit {
  return {
    id,
    name,
    description: '',
    category: 'health',
    icon: 'droplet',
    color: '#00f',
    frequencyType: 'daily',
    selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
    weeklyTarget: 7,
    targetValue: 1,
    unit: 'check-in',
    startDate: '2026-05-01',
    notes: '',
    archived: false,
    paused: false,
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  };
}

test('XP_SOURCE_CATALOG defines metadata for every source type and deterministic keys are stable', () => {
  assert.equal(Object.keys(XP_SOURCE_CATALOG).length, 15);
  const key = buildRewardIdempotencyKey('planner_task', 'task-42');
  assert.equal(key, 'planner_task:task-42');
  assert.equal(buildRewardId(key), 'rew:planner_task:task-42');
  assert.equal(buildHabitRewardEntityKey('hab-1', '2026-05-01'), 'hab-1:2026-05-01');
  assert.equal(buildStreakMilestoneEntityKey('hab-1', 7), 'hab-1:7');
});

test('applyPendingActivation and applyPendingReversal enforce idempotency and single-record reactivation', () => {
  const key = buildRewardIdempotencyKey('planner_task', 'plan-a');
  const params = {
    sourceType: 'planner_task' as const,
    sourceEntityId: 'plan-a',
    idempotencyKey: key,
    sessionDayId: '2026-05-10',
    xpAmount: 20,
    label: 'Plan A',
    nowIso: '2026-05-10T10:00:00.000Z',
  };

  // 1. Create pending
  const created = applyPendingActivation(undefined, params);
  assert.equal(created.reason, 'created');
  assert.equal(created.changed, true);
  assert.equal(created.xpDelta, 20);
  assert.ok(created.record);
  assert.equal(created.record.status, 'pending');

  // 2. Duplicate activation while pending is a 0-delta no-op
  const dupActivate = applyPendingActivation(created.record, {
    ...params,
    nowIso: '2026-05-10T10:01:00.000Z',
  });
  assert.equal(dupActivate.reason, 'already_pending');
  assert.equal(dupActivate.changed, false);
  assert.equal(dupActivate.xpDelta, 0);

  // 3. Reversal subtracts exactly once
  const reversed = applyPendingReversal(created.record, '2026-05-10T10:02:00.000Z');
  assert.equal(reversed.reason, 'reversed');
  assert.equal(reversed.changed, true);
  assert.equal(reversed.xpDelta, -20);
  assert.equal(reversed.record?.status, 'reversed');
  assert.equal(reversed.record?.reversedAt, '2026-05-10T10:02:00.000Z');

  // 4. Duplicate reversal never double-subtracts
  const dupReverse = applyPendingReversal(reversed.record ?? undefined, '2026-05-10T10:03:00.000Z');
  assert.equal(dupReverse.reason, 'already_reversed');
  assert.equal(dupReverse.changed, false);
  assert.equal(dupReverse.xpDelta, 0);

  // 5. Reactivation restores the exact same record & original XP (ignores inflated xpAmount)
  const reactivated = applyPendingActivation(reversed.record ?? undefined, {
    ...params,
    xpAmount: 999,
    nowIso: '2026-05-10T10:04:00.000Z',
  });
  assert.equal(reactivated.reason, 'reactivated');
  assert.equal(reactivated.changed, true);
  assert.equal(reactivated.xpDelta, 20);
  assert.equal(reactivated.record?.id, created.record.id);
  assert.equal(reactivated.record?.xpAmount, 20);
  assert.equal(reactivated.record?.status, 'pending');
  assert.equal(reactivated.record?.reversedAt, undefined);

  // 6. Committed rewards are permanently immutable to both activation and reversal
  const committed: XPRewardRecord = {
    ...reactivated.record!,
    status: 'committed',
    committedAt: '2026-05-11T00:00:00.000Z',
  };
  const actAfterCommit = applyPendingActivation(committed, params);
  assert.equal(actAfterCommit.reason, 'already_committed');
  assert.equal(actAfterCommit.changed, false);
  assert.equal(actAfterCommit.xpDelta, 0);

  const revAfterCommit = applyPendingReversal(committed, '2026-05-11T01:00:00.000Z');
  assert.equal(revAfterCommit.reason, 'already_committed');
  assert.equal(revAfterCommit.changed, false);
  assert.equal(revAfterCommit.xpDelta, 0);

  // 7. Zero / invalid XP amounts do not create garbage ledger records
  const zeroRes = applyPendingActivation(undefined, { ...params, xpAmount: 0 });
  assert.equal(zeroRes.reason, 'zero_amount');
  assert.equal(zeroRes.record, null);
  const nanRes = applyPendingActivation(undefined, { ...params, xpAmount: Number.NaN });
  assert.equal(nanRes.reason, 'zero_amount');
  assert.equal(nanRes.record, null);
});

test('computeXPProgressionSummary computes Committed, Pending, Displayed, Earned Today, and Provisional Level accurately', () => {
  const lvl2 = xpThresholdForLevel(2); // 120
  const ledger: XPRewardRecord[] = [
    {
      id: 'rew:legacy_migration:v5_initial',
      idempotencyKey: 'legacy_migration:v5_initial',
      sourceType: 'legacy_migration',
      sourceEntityId: 'v5_initial',
      sessionDayId: '2026-05-10',
      xpAmount: lvl2 - 10, // 110
      status: 'committed',
      label: 'Migrated Permanent XP',
      reversible: false,
      createdAt: '2026-05-10T08:00:00.000Z',
      updatedAt: '2026-05-10T08:00:00.000Z',
      committedAt: '2026-05-10T08:00:00.000Z',
    },
    {
      id: 'rew:planner_task:t-today',
      idempotencyKey: 'planner_task:t-today',
      sourceType: 'planner_task',
      sourceEntityId: 't-today',
      sessionDayId: '2026-05-10',
      xpAmount: 15,
      status: 'pending',
      label: 'Today Task',
      reversible: true,
      createdAt: '2026-05-10T09:00:00.000Z',
      updatedAt: '2026-05-10T09:00:00.000Z',
    },
    {
      id: 'rew:planner_task:t-past',
      idempotencyKey: 'planner_task:t-past',
      sourceType: 'planner_task',
      sourceEntityId: 't-past',
      sessionDayId: '2026-05-08',
      xpAmount: 15,
      status: 'pending',
      label: 'Missed Past Task',
      reversible: true,
      createdAt: '2026-05-08T18:00:00.000Z',
      updatedAt: '2026-05-08T18:00:00.000Z',
    },
    {
      id: 'rew:planner_task:t-rev',
      idempotencyKey: 'planner_task:t-rev',
      sourceType: 'planner_task',
      sourceEntityId: 't-rev',
      sessionDayId: '2026-05-10',
      xpAmount: 15,
      status: 'reversed',
      label: 'Reversed Task',
      reversible: true,
      createdAt: '2026-05-10T08:30:00.000Z',
      updatedAt: '2026-05-10T08:35:00.000Z',
      reversedAt: '2026-05-10T08:35:00.000Z',
    },
  ];

  assert.equal(computeCommittedXp(ledger), lvl2 - 10);
  assert.equal(computePendingXp(ledger), 30);

  const summary = computeXPProgressionSummary({
    ledger,
    daySessions: [],
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });

  assert.equal(summary.committedXp, lvl2 - 10);
  assert.equal(summary.pendingXp, 30);
  assert.equal(summary.displayedXp, lvl2 + 20);
  // legacy_migration is excluded from earnedTodayCommittedXp
  assert.equal(summary.earnedTodayCommittedXp, 0);
  assert.equal(summary.earnedTodayPendingXp, 15);
  assert.equal(summary.earnedTodayTotalXp, 15);
  assert.equal(summary.permanentLevel.level, 1);
  assert.equal(summary.provisionalLevel.level, 2);
  assert.equal(summary.hasProvisionalLevelPreview, true);
  assert.equal(summary.pendingOverflowsCurrentLevel, true);
  assert.deepEqual(summary.unclosedPastDayIds, ['2026-05-08']);

  // Reversing pending rewards cleanly drops provisional level preview back to permanent level
  const afterReverse = computeXPProgressionSummary({
    ledger: ledger.map((r) => (r.status === 'pending' ? { ...r, status: 'reversed' as const } : r)),
    daySessions: [],
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });
  assert.equal(afterReverse.pendingXp, 0);
  assert.equal(afterReverse.displayedXp, afterReverse.committedXp);
  assert.equal(afterReverse.provisionalLevel.level, 1);
  assert.equal(afterReverse.hasProvisionalLevelPreview, false);
});

test('isRewardStillValid validates live entities across all reward source types', () => {
  const task = makeTestTask('t1', 'Plan A', '2026-05-10', true);
  const habit = makeTestHabit('h1', 'Hydrate');
  const habitLog: HabitLog = {
    id: 'hl1',
    habitId: 'h1',
    date: '2026-05-10',
    value: 1,
    completed: true,
    updatedAt: '',
  };
  const goal: Goal = {
    id: 'g1',
    title: 'Ship Meridian',
    description: '',
    category: 'career',
    horizon: 'short',
    targetDate: '2026-06-01',
    status: 'completed',
    priority: 'high',
    linkedHabitIds: [],
    notes: '',
    reflections: [],
    createdAt: '',
    updatedAt: '',
  };
  const milestone: GoalMilestone = {
    id: 'm1',
    goalId: 'g1',
    title: 'Audit XP',
    completed: true,
    order: 0,
  };
  const challenge: Challenge = {
    id: 'c1',
    title: 'Walk',
    description: '',
    scope: 'weekly',
    category: 'health',
    targetCount: 7,
    currentCount: 7,
    xpReward: 120,
    startDate: '2026-05-01',
    completed: true,
  };
  const focus: FocusSession = {
    id: 'f1',
    date: '2026-05-10',
    startedAt: '',
    durationMinutes: 25,
    mode: 'deep',
    intention: 'Code',
    completed: true,
    distractionsCount: 0,
  };
  const workout: WorkoutSession = {
    id: 'w1',
    date: '2026-05-10',
    title: 'Run',
    activityType: 'running',
    durationMinutes: 30,
    perceivedEffort: 'moderate',
    notes: '',
    exercises: [],
    createdAt: '',
  };
  const reflection: Reflection = {
    id: 'r1',
    date: '2026-05-10',
    prompt: 'Win?',
    content: 'Solid day',
    energyLevel: 4,
    gratitudeOrWin: 'Finished',
    createdAt: '',
  };
  const social: SocialSession = {
    id: 's1',
    scenarioId: 'sc1',
    scenarioTitle: 'Feedback',
    messages: [],
    userReflection: 'Felt calm',
    feedback: {
      clarity: 'Clear',
      relevance: 'On point',
      listening: 'Active',
      structure: 'Organized',
      confidenceInLanguage: 'Steady',
      improvements: [],
      suggestedPractice: 'Keep concise',
    },
    createdAt: '',
    updatedAt: '',
  };
  const breathing: BreathingSession = {
    id: 'b1',
    date: '2026-05-10',
    pattern: 'box',
    durationSeconds: 64,
    reflection: '',
    createdAt: '',
  };
  const meal: MealEntry = {
    id: 'me1',
    date: '2026-05-10',
    time: '12:30',
    category: 'lunch',
    name: 'Bowl',
    description: 'Grain bowl',
    ingredients: ['quinoa'],
    nutritionSummary: 'Balanced',
    notes: '',
    createdAt: '',
  };

  const full = emptyEntities({
    tasks: [task],
    habits: [habit],
    habitLogs: [habitLog],
    goals: [goal],
    milestones: [milestone],
    challenges: [challenge],
    focusSessions: [focus],
    workoutSessions: [workout],
    reflections: [reflection],
    socialSessions: [social],
    breathingSessions: [breathing],
    meals: [meal],
  });

  const makeRec = (sourceType: XPRewardRecord['sourceType'], sourceEntityId: string): XPRewardRecord => ({
    id: `rew:${sourceType}:${sourceEntityId}`,
    idempotencyKey: `${sourceType}:${sourceEntityId}`,
    sourceType,
    sourceEntityId,
    sessionDayId: '2026-05-10',
    xpAmount: 15,
    status: 'pending',
    label: 'Test',
    reversible: true,
    createdAt: '',
    updatedAt: '',
  });

  assert.equal(isRewardStillValid(makeRec('planner_task', 't1'), full), true);
  assert.equal(isRewardStillValid(makeRec('planner_task', 't1'), emptyEntities({ tasks: [{ ...task, completed: false }] })), false);
  assert.equal(isRewardStillValid(makeRec('habit_completion', 'h1:2026-05-10'), full), true);
  assert.equal(isRewardStillValid(makeRec('habit_completion', 'h1:2026-05-10'), emptyEntities({ habits: [habit] })), false);
  assert.equal(isRewardStillValid(makeRec('goal_milestone', 'm1'), full), true);
  assert.equal(isRewardStillValid(makeRec('goal_milestone', 'm1'), emptyEntities({ milestones: [milestone] })), false);
  assert.equal(isRewardStillValid(makeRec('goal_completion', 'g1'), full), true);
  assert.equal(isRewardStillValid(makeRec('goal_completion', 'g1'), emptyEntities({ goals: [{ ...goal, status: 'active' }] })), false);
  assert.equal(isRewardStillValid(makeRec('challenge_completion', 'c1'), full), true);
  assert.equal(isRewardStillValid(makeRec('focus_session', 'f1'), full), true);
  assert.equal(isRewardStillValid(makeRec('focus_session', 'f1'), emptyEntities({ focusSessions: [{ ...focus, mode: 'break' }] })), false);
  assert.equal(isRewardStillValid(makeRec('workout_session', 'w1'), full), true);
  assert.equal(isRewardStillValid(makeRec('workout_session', 'w1'), emptyEntities()), false);
  assert.equal(isRewardStillValid(makeRec('daily_reflection', '2026-05-10'), full), true);
  assert.equal(isRewardStillValid(makeRec('daily_reflection', '2026-05-10'), emptyEntities({ reflections: [{ ...reflection, content: '   ' }] })), false);
  assert.equal(isRewardStillValid(makeRec('social_practice', 's1'), full), true);
  assert.equal(isRewardStillValid(makeRec('social_practice', 's1'), emptyEntities({ socialSessions: [{ ...social, feedback: undefined }] })), false);
  assert.equal(isRewardStillValid(makeRec('breathing_session', 'b1'), full), true);
  assert.equal(isRewardStillValid(makeRec('meal_logged', 'me1'), full), true);
  assert.equal(isRewardStillValid(makeRec('meal_logged', 'me1'), emptyEntities()), false);
});

test('achievements and streak milestones evaluate strictly on committed evidence and never duplicate', () => {
  const habit = makeTestHabit('h-streak', 'Morning Run');

  const days = ['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06', '2026-05-07'];
  const habitLogs: HabitLog[] = days.map((d, idx) => ({
    id: `hl-${idx}`,
    habitId: habit.id,
    date: d,
    value: 1,
    completed: true,
    updatedAt: `${d}T09:00:00.000Z`,
  }));

  // While Day 7 is still pending, only 6 committed days exist -> NO 7-day streak milestone yet!
  const pendingLedger: XPRewardRecord[] = days.map((d, idx) => {
    const key = buildRewardIdempotencyKey('habit_completion', buildHabitRewardEntityKey(habit.id, d));
    return {
      id: buildRewardId(key),
      idempotencyKey: key,
      sourceType: 'habit_completion',
      sourceEntityId: buildHabitRewardEntityKey(habit.id, d),
      sessionDayId: d,
      xpAmount: 20,
      status: idx === 6 ? 'pending' : 'committed',
      label: habit.name,
      reversible: true,
      createdAt: '',
      updatedAt: '',
    };
  });

  const beforeCloseStreaks = evaluateCommittedStreakMilestones([habit], habitLogs, pendingLedger, '2026-05-07');
  assert.equal(beforeCloseStreaks.length, 0);

  // If ALL logs are pending, even first-habit achievement must NOT unlock
  const allPending = pendingLedger.map((r) => ({ ...r, status: 'pending' as const }));
  const pendingAch = evaluateCommittedAchievements(emptyEntities({ habits: [habit], habitLogs }), allPending, []);
  assert.equal(pendingAch.length, 0);

  // Once Day 7 is committed, 7-day streak milestone & first-habit achievement unlock cleanly
  const committedLedger = pendingLedger.map((r) => ({ ...r, status: 'committed' as const }));
  const afterCloseStreaks = evaluateCommittedStreakMilestones([habit], habitLogs, committedLedger, '2026-05-07');
  assert.equal(afterCloseStreaks.length, 1);
  assert.equal(afterCloseStreaks[0].days, STREAK_MILESTONES[0].days);
  assert.equal(afterCloseStreaks[0].xpReward, STREAK_MILESTONES[0].xpReward);

  // Recording the streak milestone in the ledger prevents duplicate awarding on future days
  const withStreakCommitted: XPRewardRecord[] = [
    ...committedLedger,
    {
      id: buildRewardId(afterCloseStreaks[0].idempotencyKey),
      idempotencyKey: afterCloseStreaks[0].idempotencyKey,
      sourceType: 'streak_milestone',
      sourceEntityId: afterCloseStreaks[0].sourceEntityId,
      sessionDayId: '2026-05-07',
      xpAmount: afterCloseStreaks[0].xpReward,
      status: 'committed',
      label: afterCloseStreaks[0].label,
      reversible: false,
      createdAt: '',
      updatedAt: '',
      committedAt: '',
    },
  ];
  const recheckStreaks = evaluateCommittedStreakMilestones([habit], habitLogs, withStreakCommitted, '2026-05-08');
  assert.equal(recheckStreaks.length, 0);
});

test('timezone and DST midnight boundaries calculate exact local calendar rollover', () => {
  assert.equal(isValidTimezone('America/New_York'), true);
  assert.equal(isValidTimezone('Invalid/Not_A_Zone'), false);
  assert.equal(resolveTimezone('Asia/Tokyo'), 'Asia/Tokyo');
  assert.ok(isValidTimezone(resolveTimezone('Invalid/Zone')));

  // Same UTC instant maps to different calendar days across timezones
  const instant = new Date('2026-05-10T02:30:00.000Z');
  assert.equal(getDateKeyInTimezone(instant, 'UTC'), '2026-05-10');
  assert.equal(getDateKeyInTimezone(instant, 'America/New_York'), '2026-05-09');
  assert.equal(getDateKeyInTimezone(instant, 'Asia/Tokyo'), '2026-05-10');
  assert.equal(getDateKeyInTimezone(instant, 'Pacific/Honolulu'), '2026-05-09');

  // US Spring Forward day: 2026-03-08 in America/New_York has 23 hours
  const springStart = new Date('2026-03-08T05:30:00.000Z'); // 00:30 EST
  const msSpring = getMsUntilNextLocalMidnight(springStart, 'America/New_York');
  const springMidnightTarget = new Date(springStart.getTime() + msSpring);
  assert.equal(getDateKeyInTimezone(springMidnightTarget, 'America/New_York'), '2026-03-09');
  assert.equal(getDateKeyInTimezone(new Date(springMidnightTarget.getTime() - 2000), 'America/New_York'), '2026-03-08');
  assert.ok(msSpring > 22.4 * 3600 * 1000 && msSpring < 22.6 * 3600 * 1000);

  // US Fall Back day: 2026-11-01 in America/New_York has 25 hours
  const fallStart = new Date('2026-11-01T04:30:00.000Z'); // 00:30 EDT
  const msFall = getMsUntilNextLocalMidnight(fallStart, 'America/New_York');
  const fallMidnightTarget = new Date(fallStart.getTime() + msFall);
  assert.equal(getDateKeyInTimezone(fallMidnightTarget, 'America/New_York'), '2026-11-02');
  assert.equal(getDateKeyInTimezone(new Date(fallMidnightTarget.getTime() - 2000), 'America/New_York'), '2026-11-01');
  assert.ok(msFall > 24.4 * 3600 * 1000 && msFall < 24.6 * 3600 * 1000);
});

test('buildLegacyMigrationRecords preserves legacy XP, creates 0-XP reconciliation markers, and is idempotent', () => {
  const entities = emptyEntities({
    tasks: [
      makeTestTask('t-old-done', 'Old Done Task', '2026-04-01', true),
      makeTestTask('t-old-open', 'Old Open Task', '2026-04-01', false),
    ],
  });

  const first = buildLegacyMigrationRecords({
    profileXp: 350,
    entities,
    userAchievements: [{ id: 'first-task', unlockedAt: '2026-04-01T10:00:00.000Z' }],
    timeZone: 'UTC',
    nowIso: '2026-05-10T12:00:00.000Z',
  });

  assert.equal(first.authoritativeCommittedXp, 350);
  assert.equal(first.meta.lastCelebratedLevel, calculateLevelInfo(350).level);
  assert.equal(first.newRecords.some((r) => r.idempotencyKey === 'legacy_migration:v5_initial' && r.xpAmount === 350), true);
  assert.equal(first.newRecords.some((r) => r.idempotencyKey === 'planner_task:t-old-done' && r.xpAmount === 0 && r.status === 'committed'), true);
  assert.equal(first.newRecords.some((r) => r.idempotencyKey === 'planner_task:t-old-open'), false);
  assert.equal(first.newRecords.some((r) => r.idempotencyKey === 'achievement_unlock:first-task' && r.xpAmount === 0), true);

  // Re-running migration produces zero duplicate records and preserves balance
  const second = buildLegacyMigrationRecords({
    profileXp: 350,
    entities,
    userAchievements: [{ id: 'first-task', unlockedAt: '2026-04-01T10:00:00.000Z' }],
    existingLedger: first.newRecords,
    existingMeta: first.meta,
    timeZone: 'UTC',
    nowIso: '2026-05-10T12:05:00.000Z',
  });
  assert.equal(second.newRecords.length, 0);
  assert.equal(second.authoritativeCommittedXp, 350);
});
