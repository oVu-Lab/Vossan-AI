import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../domain/dates';
import { XP_RULES, xpThresholdForLevel } from '../domain/gamification';
import type {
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
  SocialSession,
  Task,
  UserAchievement,
  UserPreferences,
  UserProfile,
  WorkoutSession,
  XPRewardRecord,
  XPSystemMeta,
} from '../domain/types';
import { buildRewardId, buildRewardIdempotencyKey } from '../domain/xpLedger';
import type { AppDataSnapshot, AtomicXpTx, XPLedgerRepositoryPort } from './ports';
import { XPService } from './xpService';

/* -------------------------------------------------------------------------- */
/* Transactional In-Memory Repository (Simulates IndexedDB Atomic 'rw' Tx)    */
/* -------------------------------------------------------------------------- */

interface StoreState {
  profile: UserProfile;
  preferences: UserPreferences;
  xpLedger: Map<string, XPRewardRecord>;
  daySessions: Map<string, DaySessionRecord>;
  xpMeta: XPSystemMeta | undefined;
  userAchievements: Map<string, UserAchievement>;
  tasks: Map<string, Task>;
  habits: Map<string, Habit>;
  habitLogs: Map<string, HabitLog>;
  goals: Map<string, Goal>;
  milestones: Map<string, GoalMilestone>;
  challenges: Map<string, Challenge>;
  focusSessions: Map<string, FocusSession>;
  workoutSessions: Map<string, WorkoutSession>;
  meals: Map<string, MealEntry>;
  reflections: Map<string, Reflection>;
  socialSessions: Map<string, SocialSession>;
  breathingSessions: Map<string, BreathingSession>;
}

function cloneState(s: StoreState): StoreState {
  return {
    profile: structuredClone(s.profile),
    preferences: structuredClone(s.preferences),
    xpLedger: new Map(Array.from(s.xpLedger.entries()).map(([k, v]) => [k, structuredClone(v)])),
    daySessions: new Map(Array.from(s.daySessions.entries()).map(([k, v]) => [k, structuredClone(v)])),
    xpMeta: s.xpMeta ? structuredClone(s.xpMeta) : undefined,
    userAchievements: new Map(Array.from(s.userAchievements.entries()).map(([k, v]) => [k, structuredClone(v)])),
    tasks: new Map(Array.from(s.tasks.entries()).map(([k, v]) => [k, structuredClone(v)])),
    habits: new Map(Array.from(s.habits.entries()).map(([k, v]) => [k, structuredClone(v)])),
    habitLogs: new Map(Array.from(s.habitLogs.entries()).map(([k, v]) => [k, structuredClone(v)])),
    goals: new Map(Array.from(s.goals.entries()).map(([k, v]) => [k, structuredClone(v)])),
    milestones: new Map(Array.from(s.milestones.entries()).map(([k, v]) => [k, structuredClone(v)])),
    challenges: new Map(Array.from(s.challenges.entries()).map(([k, v]) => [k, structuredClone(v)])),
    focusSessions: new Map(Array.from(s.focusSessions.entries()).map(([k, v]) => [k, structuredClone(v)])),
    workoutSessions: new Map(Array.from(s.workoutSessions.entries()).map(([k, v]) => [k, structuredClone(v)])),
    meals: new Map(Array.from(s.meals.entries()).map(([k, v]) => [k, structuredClone(v)])),
    reflections: new Map(Array.from(s.reflections.entries()).map(([k, v]) => [k, structuredClone(v)])),
    socialSessions: new Map(Array.from(s.socialSessions.entries()).map(([k, v]) => [k, structuredClone(v)])),
    breathingSessions: new Map(Array.from(s.breathingSessions.entries()).map(([k, v]) => [k, structuredClone(v)])),
  };
}

class InMemoryTransactionalXpRepo implements XPLedgerRepositoryPort {
  public state: StoreState;

  constructor(opts: { initialCommittedXp?: number; timeZone?: string; skipMeta?: boolean } = {}) {
    const nowIso = '2026-05-10T08:00:00.000Z';
    const initialXp = opts.initialCommittedXp ?? 0;
    const ledger = new Map<string, XPRewardRecord>();
    if (initialXp > 0 && !opts.skipMeta) {
      const key = buildRewardIdempotencyKey('legacy_migration', 'seed_test');
      ledger.set(buildRewardId(key), {
        id: buildRewardId(key),
        idempotencyKey: key,
        sourceType: 'legacy_migration',
        sourceEntityId: 'seed_test',
        sessionDayId: '2026-05-09',
        xpAmount: initialXp,
        status: 'committed',
        label: 'Initial Committed Balance',
        reversible: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        committedAt: nowIso,
      });
    }

    this.state = {
      profile: {
        id: 'primary',
        displayName: 'Test Pilot',
        bio: '',
        focusAreas: ['habits', 'focus'],
        onboardingCompleted: true,
        xp: initialXp,
        streakShields: 2,
        equippedBadgeId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      preferences: {
        id: 'primary',
        theme: 'dark',
        accent: 'pine',
        selectedModel: 'gemini-3.6-flash',
        coachingTone: 'direct',
        aiPrivacy: {
          includeGoals: true,
          includeHabits: true,
          includeTasks: true,
          includeReflections: true,
          includeWorkouts: true,
          includeNutrition: true,
        },
        timeZone: opts.timeZone ?? 'UTC',
        dashboardOrder: ['priorities', 'habits', 'goals', 'focus', 'coach', 'achievements', 'weekly'],
        hiddenWidgets: [],
        notifications: {
          enabled: false,
          habits: false,
          tasks: false,
          focus: false,
          reflections: false,
          weeklyReviews: false,
          challenges: false,
          quietHoursStart: '22:00',
          quietHoursEnd: '07:00',
        },
        developerAdPreview: false,
        usingSampleData: false,
        updatedAt: nowIso,
      },
      xpLedger: ledger,
      daySessions: new Map(),
      xpMeta: opts.skipMeta
        ? undefined
        : {
            id: 'primary',
            schemaVersion: 5,
            migratedLegacyXp: initialXp,
            migratedAt: nowIso,
            lastActiveDayId: '2026-05-10',
            lastTimeZone: opts.timeZone ?? 'UTC',
            lastCelebratedLevel: 1,
            updatedAt: nowIso,
          },
      userAchievements: new Map(),
      tasks: new Map(),
      habits: new Map(),
      habitLogs: new Map(),
      goals: new Map(),
      milestones: new Map(),
      challenges: new Map(),
      focusSessions: new Map(),
      workoutSessions: new Map(),
      meals: new Map(),
      reflections: new Map(),
      socialSessions: new Map(),
      breathingSessions: new Map(),
    };
  }

  async runAtomicXpMutation<T>(fn: (tx: AtomicXpTx) => Promise<T>): Promise<T> {
    const draft = cloneState(this.state);
    const tx: AtomicXpTx = {
      getProfile: async () => structuredClone(draft.profile),
      putProfile: async (p) => { draft.profile = structuredClone(p); },
      getPreferences: async () => structuredClone(draft.preferences),
      putPreferences: async (p) => { draft.preferences = structuredClone(p); },

      getRewardByKey: async (key) => {
        for (const r of draft.xpLedger.values()) {
          if (r.idempotencyKey === key) return structuredClone(r);
        }
        return undefined;
      },
      getAllRewards: async () => Array.from(draft.xpLedger.values()).map((r) => structuredClone(r)),
      putReward: async (r) => { draft.xpLedger.set(r.id, structuredClone(r)); },
      bulkPutRewards: async (records) => {
        for (const r of records) draft.xpLedger.set(r.id, structuredClone(r));
      },

      getDaySession: async (dayId) => {
        const s = draft.daySessions.get(dayId);
        return s ? structuredClone(s) : undefined;
      },
      getAllDaySessions: async () => Array.from(draft.daySessions.values()).map((s) => structuredClone(s)),
      putDaySession: async (s) => { draft.daySessions.set(s.dayId, structuredClone(s)); },

      getXpMeta: async () => (draft.xpMeta ? structuredClone(draft.xpMeta) : undefined),
      putXpMeta: async (m) => { draft.xpMeta = structuredClone(m); },

      getUserAchievements: async () => Array.from(draft.userAchievements.values()).map((a) => structuredClone(a)),
      unlockAchievements: async (items) => {
        for (const a of items) draft.userAchievements.set(a.id, structuredClone(a));
      },

      getTask: async (id) => (draft.tasks.has(id) ? structuredClone(draft.tasks.get(id)!) : undefined),
      getAllTasks: async () => Array.from(draft.tasks.values()).map((t) => structuredClone(t)),
      putTask: async (t) => { draft.tasks.set(t.id, structuredClone(t)); },
      deleteTask: async (id) => { draft.tasks.delete(id); },

      getHabit: async (id) => (draft.habits.has(id) ? structuredClone(draft.habits.get(id)!) : undefined),
      getAllHabits: async () => Array.from(draft.habits.values()).map((h) => structuredClone(h)),
      deleteHabit: async (id) => { draft.habits.delete(id); },
      getAllHabitLogs: async () => Array.from(draft.habitLogs.values()).map((l) => structuredClone(l)),
      putHabitLog: async (l) => { draft.habitLogs.set(l.id, structuredClone(l)); },
      deleteHabitLog: async (id) => { draft.habitLogs.delete(id); },
      deleteHabitLogsByHabit: async (habitId) => {
        for (const [id, l] of draft.habitLogs.entries()) {
          if (l.habitId === habitId) draft.habitLogs.delete(id);
        }
      },

      getGoal: async (id) => (draft.goals.has(id) ? structuredClone(draft.goals.get(id)!) : undefined),
      getAllGoals: async () => Array.from(draft.goals.values()).map((g) => structuredClone(g)),
      putGoal: async (g) => { draft.goals.set(g.id, structuredClone(g)); },
      deleteGoal: async (id) => { draft.goals.delete(id); },

      getMilestone: async (id) => (draft.milestones.has(id) ? structuredClone(draft.milestones.get(id)!) : undefined),
      getAllMilestones: async () => Array.from(draft.milestones.values()).map((m) => structuredClone(m)),
      putMilestone: async (m) => { draft.milestones.set(m.id, structuredClone(m)); },
      deleteMilestone: async (id) => { draft.milestones.delete(id); },
      deleteMilestonesByGoal: async (goalId) => {
        for (const [id, m] of draft.milestones.entries()) {
          if (m.goalId === goalId) draft.milestones.delete(id);
        }
      },

      getChallenge: async (id) => (draft.challenges.has(id) ? structuredClone(draft.challenges.get(id)!) : undefined),
      getAllChallenges: async () => Array.from(draft.challenges.values()).map((c) => structuredClone(c)),
      putChallenge: async (c) => { draft.challenges.set(c.id, structuredClone(c)); },
      deleteChallenge: async (id) => { draft.challenges.delete(id); },

      getFocusSession: async (id) => (draft.focusSessions.has(id) ? structuredClone(draft.focusSessions.get(id)!) : undefined),
      getAllFocusSessions: async () => Array.from(draft.focusSessions.values()).map((f) => structuredClone(f)),
      putFocusSession: async (f) => { draft.focusSessions.set(f.id, structuredClone(f)); },

      getWorkoutSession: async (id) => (draft.workoutSessions.has(id) ? structuredClone(draft.workoutSessions.get(id)!) : undefined),
      getAllWorkoutSessions: async () => Array.from(draft.workoutSessions.values()).map((w) => structuredClone(w)),
      putWorkoutSession: async (w) => { draft.workoutSessions.set(w.id, structuredClone(w)); },
      deleteWorkoutSession: async (id) => { draft.workoutSessions.delete(id); },

      getMeal: async (id) => (draft.meals.has(id) ? structuredClone(draft.meals.get(id)!) : undefined),
      getAllMeals: async () => Array.from(draft.meals.values()).map((m) => structuredClone(m)),
      putMeal: async (m) => { draft.meals.set(m.id, structuredClone(m)); },
      deleteMeal: async (id) => { draft.meals.delete(id); },

      getReflection: async (id) => (draft.reflections.has(id) ? structuredClone(draft.reflections.get(id)!) : undefined),
      getAllReflections: async () => Array.from(draft.reflections.values()).map((r) => structuredClone(r)),
      putReflection: async (r) => { draft.reflections.set(r.id, structuredClone(r)); },
      deleteReflection: async (id) => { draft.reflections.delete(id); },

      getSocialSession: async (id) => (draft.socialSessions.has(id) ? structuredClone(draft.socialSessions.get(id)!) : undefined),
      getAllSocialSessions: async () => Array.from(draft.socialSessions.values()).map((s) => structuredClone(s)),
      putSocialSession: async (s) => { draft.socialSessions.set(s.id, structuredClone(s)); },
      deleteSocialSession: async (id) => { draft.socialSessions.delete(id); },

      getBreathingSession: async (id) => (draft.breathingSessions.has(id) ? structuredClone(draft.breathingSessions.get(id)!) : undefined),
      getAllBreathingSessions: async () => Array.from(draft.breathingSessions.values()).map((b) => structuredClone(b)),
      putBreathingSession: async (b) => { draft.breathingSessions.set(b.id, structuredClone(b)); },
    };

    const result = await fn(tx);
    // Commit draft atomically only when fn resolves without throwing
    this.state = draft;
    return result;
  }

  async loadAll(): Promise<AppDataSnapshot> {
    const s = cloneState(this.state);
    return {
      profile: s.profile,
      preferences: s.preferences,
      habits: Array.from(s.habits.values()),
      habitLogs: Array.from(s.habitLogs.values()),
      tasks: Array.from(s.tasks.values()),
      goals: Array.from(s.goals.values()),
      milestones: Array.from(s.milestones.values()),
      workoutSessions: Array.from(s.workoutSessions.values()),
      workoutTemplates: [],
      calendarEvents: [],
      exercises: [],
      meals: Array.from(s.meals.values()),
      focusSessions: Array.from(s.focusSessions.values()),
      distractions: [],
      focusSettings: {
        id: 'primary',
        distractingSites: [],
        dailyGoalMinutes: 60,
        preferredSessionMinutes: 25,
        breakMinutes: 5,
        focusRoutineSteps: [],
        usageBoundaryNote: '',
      },
      reflections: Array.from(s.reflections.values()),
      conversations: [],
      messages: [],
      socialSessions: Array.from(s.socialSessions.values()),
      wellnessEntries: [],
      outfitEntries: [],
      breathingSessions: Array.from(s.breathingSessions.values()),
      challenges: Array.from(s.challenges.values()),
      userAchievements: Array.from(s.userAchievements.values()),
      progressSnapshots: [],
      xpLedger: Array.from(s.xpLedger.values()),
      daySessions: Array.from(s.daySessions.values()),
      xpMeta: s.xpMeta ?? null,
    };
  }
}

function makeTask(id: string, date = '2026-05-10', completed = false): Task {
  return {
    id,
    title: `Plan ${id}`,
    notes: '',
    date,
    block: 'morning',
    priority: 'high',
    category: 'focus',
    estimatedMinutes: 30,
    recurrence: 'none',
    completed,
    order: 0,
    createdAt: `${date}T08:00:00.000Z`,
    updatedAt: `${date}T08:00:00.000Z`,
  };
}

function makeHabit(id: string, targetValue = 1): Habit {
  return {
    id,
    name: `Habit ${id}`,
    description: '',
    category: 'health',
    icon: 'flame',
    color: '#22c55e',
    frequencyType: 'daily',
    selectedWeekdays: [0, 1, 2, 3, 4, 5, 6],
    weeklyTarget: 7,
    targetValue,
    unit: targetValue > 1 ? 'glasses' : 'check-in',
    startDate: '2026-05-01',
    notes: '',
    archived: false,
    paused: false,
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  };
}

function makeGoal(id: string, status: Goal['status'] = 'active'): Goal {
  return {
    id,
    title: `Goal ${id}`,
    description: '',
    category: 'learning',
    horizon: 'short',
    targetDate: '2026-06-30',
    status,
    priority: 'high',
    linkedHabitIds: [],
    notes: '',
    reflections: [],
    createdAt: '',
    updatedAt: '',
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Daily Planner Core Lifecycle & Anti-Farming                             */
/* -------------------------------------------------------------------------- */

test('Daily Planner toggle/untoggle/re-toggle/commit lifecycle prevents XP farming completely', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 100 });
  const now = new Date('2026-05-10T12:00:00.000Z');
  const service = new XPService(repo, { nowProvider: () => now });
  const taskXp = XP_RULES.taskComplete; // 15

  await service.saveTask(makeTask('plan-a', '2026-05-10', false));

  // Complete Plan A -> real-time committed XP
  const s1 = await service.toggleTask('plan-a');
  assert.equal(s1.outcome, 'committed_created');
  assert.equal(s1.summary.pendingXp, 0);
  assert.equal(s1.summary.committedXp, 100 + taskXp);
  assert.equal(s1.summary.displayedXp, 100 + taskXp);
  assert.equal(s1.snapshot.profile.xp, 100 + taskXp);

  // Uncomplete Plan A -> immediate reversal
  const s2 = await service.toggleTask('plan-a');
  assert.equal(s2.outcome, 'committed_reversed');
  assert.equal(s2.summary.pendingXp, 0);
  assert.equal(s2.summary.committedXp, 100);
  assert.equal(s2.summary.displayedXp, 100);
  assert.equal(s2.snapshot.profile.xp, 100);

  // Rapidly repeat Complete -> Uncomplete 10 times (zero XP inflation)
  for (let i = 0; i < 10; i += 1) {
    const on = await service.toggleTask('plan-a');
    assert.equal(on.outcome, 'committed_reactivated');
    assert.equal(on.summary.pendingXp, 0);
    assert.equal(on.summary.committedXp, 100 + taskXp);

    const off = await service.toggleTask('plan-a');
    assert.equal(off.outcome, 'committed_reversed');
    assert.equal(off.summary.pendingXp, 0);
    assert.equal(off.summary.committedXp, 100);
  }

  // Final Complete Plan A -> Daily Debrief (+20 XP once/day bonus)
  const finalOn = await service.toggleTask('plan-a');
  assert.equal(finalOn.summary.committedXp, 100 + taskXp);
  assert.equal(finalOn.snapshot.xpLedger?.filter((r) => r.sourceEntityId === 'plan-a').length, 1);

  const closed = await service.closeDaySession('2026-05-10');
  assert.equal(closed.alreadyClosed, false);
  assert.equal(closed.summary.pendingXp, 0);
  assert.equal(closed.summary.committedXp, 100 + taskXp + XP_RULES.dailyDebriefComplete);
  assert.equal(closed.summary.displayedXp, 100 + taskXp + XP_RULES.dailyDebriefComplete);
  assert.equal(closed.snapshot.profile.xp, 100 + taskXp + XP_RULES.dailyDebriefComplete);

  // Repeated day-close call is idempotent
  const closedAgain = await service.closeDaySession('2026-05-10');
  assert.equal(closedAgain.alreadyClosed, true);
  assert.equal(closedAgain.committedXp, 0);
  assert.equal(closedAgain.summary.committedXp, closed.summary.committedXp);
});

test('concurrent parallel toggleTask and closeDaySession calls are safely serialized and idempotent', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 50 });
  const now = new Date('2026-05-10T15:00:00.000Z');
  const service = new XPService(repo, { nowProvider: () => now });
  await service.saveTask(makeTask('race-task', '2026-05-10', false));

  // Fire 8 concurrent explicit-complete requests
  const results = await Promise.all(
    Array.from({ length: 8 }, () => service.toggleTask('race-task', true)),
  );
  const createdCount = results.filter((r) => r.outcome === 'committed_created').length;
  assert.equal(createdCount, 1);
  const last = results[results.length - 1];
  assert.equal(last.summary.committedXp, 50 + XP_RULES.taskComplete);

  // Fire 5 concurrent closeDaySession calls (Daily Debrief +20 XP once)
  const closeResults = await Promise.all(
    Array.from({ length: 5 }, () => service.closeDaySession('2026-05-10')),
  );
  const nonAlreadyClosed = closeResults.filter((c) => !c.alreadyClosed);
  assert.equal(nonAlreadyClosed.length, 1);
  const finalSnap = await repo.loadAll();
  assert.equal(finalSnap.profile.xp, 50 + XP_RULES.taskComplete + XP_RULES.dailyDebriefComplete);
});

/* -------------------------------------------------------------------------- */
/* 2. All Non-Planner XP Sources Unified Through Central Ledger               */
/* -------------------------------------------------------------------------- */

test('all XP sources (habits, goals, milestones, challenges, focus, workouts, reflections, social, breathing, meals) enforce ledger integrity', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 0 });
  const now = new Date('2026-05-10T14:00:00.000Z');
  const service = new XPService(repo, { nowProvider: () => now });

  // Habits: quantitative partial (0 XP) -> full (+20 committed) -> decrement (reverses) -> re-complete (+20) -> delete reverses
  repo.state.habits.set('h-water', makeHabit('h-water', 4));
  const hPartial = await service.logHabitProgress('h-water', '2026-05-10', 2);
  assert.equal(hPartial.summary.committedXp, 0);
  const hFull = await service.logHabitProgress('h-water', '2026-05-10', 4);
  assert.equal(hFull.summary.committedXp, XP_RULES.habitComplete);
  const hOver = await service.logHabitProgress('h-water', '2026-05-10', 6);
  assert.equal(hOver.outcome, 'already_committed');
  assert.equal(hOver.summary.committedXp, XP_RULES.habitComplete);
  const hDown = await service.logHabitProgress('h-water', '2026-05-10', 1);
  assert.equal(hDown.outcome, 'committed_reversed');
  assert.equal(hDown.summary.committedXp, 0);
  await service.logHabitProgress('h-water', '2026-05-10', 4);
  const hDel = await service.deleteHabit('h-water');
  assert.equal(hDel.summary.committedXp, 0);

  // Goals & Milestones: milestone complete -> goal complete -> deleteGoal cascades reversal to both
  const goal = makeGoal('g1', 'active');
  await service.saveGoal(goal);
  repo.state.milestones.set('m1', { id: 'm1', goalId: 'g1', title: 'Step 1', completed: false, order: 0 });
  const mOn = await service.toggleMilestone('m1', true);
  assert.equal(mOn.summary.committedXp, XP_RULES.goalMilestoneComplete);
  const gDone = await service.saveGoal({ ...goal, status: 'completed' });
  assert.equal(gDone.summary.committedXp, XP_RULES.goalMilestoneComplete + XP_RULES.goalComplete);
  const gDel = await service.deleteGoal('g1');
  assert.equal(gDel.summary.committedXp, 0);

  // Challenges: concurrent increments at completion boundary award strictly once
  repo.state.challenges.set('ch1', {
    id: 'ch1',
    title: '7-Day Stretch',
    description: '',
    scope: 'weekly',
    category: 'health',
    targetCount: 2,
    currentCount: 0,
    xpReward: 120,
    startDate: '2026-05-10',
    completed: false,
  });
  await service.incrementChallenge('ch1');
  await Promise.all([
    service.incrementChallenge('ch1'),
    service.incrementChallenge('ch1'),
    service.incrementChallenge('ch1'),
  ]);
  const afterCh = await service.deleteChallenge('ch1');
  assert.equal(afterCh.xpDelta, -120);
  assert.equal(afterCh.summary.pendingXp, 0);

  // Focus sessions: break gives 0, deep gives 25 once per ID
  const breakRes = await service.logFocusSession({
    id: 'f-break',
    date: '2026-05-10',
    startedAt: '',
    durationMinutes: 5,
    mode: 'break',
    intention: 'Rest',
    completed: true,
    distractionsCount: 0,
  });
  assert.equal(breakRes.summary.pendingXp, 0);

  const deepSession: FocusSession = {
    id: 'f-deep',
    date: '2026-05-10',
    startedAt: '',
    durationMinutes: 25,
    mode: 'deep',
    intention: 'Ship',
    completed: true,
    distractionsCount: 0,
  };
  const f1 = await service.logFocusSession(deepSession);
  const f2 = await service.logFocusSession(deepSession);
  assert.equal(f1.outcome, 'committed_created');
  assert.equal(f2.outcome, 'already_committed');
  assert.equal(f2.summary.committedXp, XP_RULES.focusSessionComplete);

  // Workouts: idempotent & reversible on delete
  const workout: WorkoutSession = {
    id: 'w1',
    date: '2026-05-10',
    title: 'Strength',
    activityType: 'workout',
    durationMinutes: 40,
    perceivedEffort: 'challenging',
    notes: '',
    exercises: [],
    createdAt: '',
  };
  await service.logWorkoutSession(workout);
  const wDup = await service.logWorkoutSession(workout);
  assert.equal(wDup.outcome, 'already_committed');
  const wDel = await service.deleteWorkoutSession('w1');
  assert.equal(wDel.xpDelta, -XP_RULES.workoutComplete);

  // Daily Reflections: multiple entries same day = 1 reward; deleting 1 keeps it; deleting last reverses it
  await service.saveReflection({
    id: 'ref1',
    date: '2026-05-10',
    prompt: 'P1',
    content: 'Entry 1',
    energyLevel: 4,
    gratitudeOrWin: 'Good',
    createdAt: '',
  });
  const ref2 = await service.saveReflection({
    id: 'ref2',
    date: '2026-05-10',
    prompt: 'P2',
    content: 'Entry 2',
    energyLevel: 5,
    gratitudeOrWin: 'Great',
    createdAt: '',
  });
  assert.equal(ref2.outcome, 'already_committed');
  const delRef1 = await service.deleteReflection('ref1');
  assert.equal(delRef1.outcome, 'no_xp_change');
  const delRef2 = await service.deleteReflection('ref2');
  assert.equal(delRef2.outcome, 'committed_reversed');

  // Social Practice: draft without feedback = 0, with feedback = once, refresh = 0 extra, delete reverses
  const social: SocialSession = {
    id: 'soc1',
    scenarioId: 'sc',
    scenarioTitle: 'Boundary',
    messages: [],
    userReflection: 'Hi',
    createdAt: '',
    updatedAt: '',
  };
  const sDraft = await service.saveSocialSession(social, false);
  assert.equal(sDraft.outcome, 'no_xp_change');
  const withFb: SocialSession = {
    ...social,
    feedback: {
      clarity: 'Clear',
      relevance: 'Direct',
      listening: 'Solid',
      structure: 'Balanced',
      confidenceInLanguage: 'Calm',
      improvements: [],
      suggestedPractice: 'Keep going',
    },
  };
  const sFb1 = await service.saveSocialSession(withFb, true);
  const sFb2 = await service.saveSocialSession(withFb, true);
  assert.equal(sFb1.outcome, 'committed_created');
  assert.equal(sFb2.outcome, 'already_committed');
  const sDel = await service.deleteSocialSession('soc1');
  assert.equal(sDel.outcome, 'committed_reversed');

  // Breathing session: idempotent per ID
  const br: BreathingSession = {
    id: 'br1',
    date: '2026-05-10',
    pattern: 'box',
    durationSeconds: 64,
    reflection: '',
    createdAt: '',
  };
  const b1 = await service.logBreathingSession(br);
  const b2 = await service.logBreathingSession(br);
  assert.equal(b1.outcome, 'committed_created');
  assert.equal(b2.outcome, 'already_committed');

  // Meals: idempotent on edit, reverses on delete
  const meal: MealEntry = {
    id: 'meal1',
    date: '2026-05-10',
    time: '19:00',
    category: 'dinner',
    name: 'Salmon',
    description: 'Roasted salmon',
    ingredients: ['salmon'],
    nutritionSummary: 'High protein',
    notes: '',
    createdAt: '',
  };
  const me1 = await service.saveMeal(meal);
  const me2 = await service.saveMeal({ ...meal, name: 'Grilled Salmon' });
  assert.equal(me1.outcome, 'committed_created');
  assert.equal(me2.outcome, 'already_committed');
  const meDel = await service.deleteMeal('meal1');
  assert.equal(meDel.outcome, 'committed_reversed');

  // Remaining committed should be strictly f-deep (25) + br1 (10) = 35; pending 0; achievements 0
  assert.equal(meDel.summary.pendingXp, 0);
  assert.equal(meDel.summary.committedXp, XP_RULES.focusSessionComplete + XP_RULES.breathingSessionComplete);
  assert.equal(meDel.snapshot.profile.xp, XP_RULES.focusSessionComplete + XP_RULES.breathingSessionComplete);
  assert.equal(meDel.snapshot.userAchievements.length, 0);
});

/* -------------------------------------------------------------------------- */
/* 3. Two-Phase Crash Recovery & Missed Past-Day Closure                      */
/* -------------------------------------------------------------------------- */

test('interrupted day-close recovers cleanly on restart without duplicate XP', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 100 });
  const day1Now = new Date('2026-05-10T23:55:00.000Z');

  // Service instance #1 crashes right between Phase 1 ('closing') and Phase 2 ('closed')
  const crashingService = new XPService(repo, {
    nowProvider: () => day1Now,
    onBeforePhase2Commit: () => {
      throw new Error('SIMULATED_TAB_CRASH');
    },
  });

  await crashingService.saveTask(makeTask('crash-task', '2026-05-10', true));
  await assert.rejects(() => crashingService.closeDaySession('2026-05-10'), /SIMULATED_TAB_CRASH/);

  // Verify persisted state: session is stuck in 'closing', task reward is already committed in real time
  const midSnap = await repo.loadAll();
  assert.equal(midSnap.daySessions?.find((s) => s.dayId === '2026-05-10')?.status, 'closing');
  assert.equal(midSnap.profile.xp, 100 + XP_RULES.taskComplete);
  assert.equal(midSnap.xpLedger?.find((r) => r.sourceEntityId === 'crash-task')?.status, 'committed');

  // App restarts with a fresh XPService instance
  const recoveredService = new XPService(repo, { nowProvider: () => day1Now });
  const rec = await recoveredService.reconcileSessions();
  assert.deepEqual(rec.recoveredInterruptedDays, ['2026-05-10']);
  assert.equal(rec.closedDays.length, 1);
  assert.equal(rec.closedDays[0].recoveredFromCrash, true);
  assert.equal(rec.summary.pendingXp, 0);
  assert.equal(rec.summary.committedXp, 100 + XP_RULES.taskComplete);
  assert.equal(rec.snapshot.daySessions?.find((s) => s.dayId === '2026-05-10')?.status, 'closed');

  // Reconciling again is a complete no-op
  const rec2 = await recoveredService.reconcileSessions();
  assert.equal(rec2.closedDays.length, 0);
  assert.equal(rec2.summary.committedXp, rec.summary.committedXp);
});

test('missed past days close chronologically on startup and invalidated rewards reverse instead of committing', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 0 });
  let clock = new Date('2026-05-10T10:00:00.000Z');
  const service = new XPService(repo, { nowProvider: () => clock });

  // Seed legacy pending rewards from Day 1 and Day 2 (e.g. pre-Option B upgrade)
  const seedLegacyPending = (id: string, day: string, completed: boolean) => {
    repo.state.tasks.set(id, makeTask(id, day, completed));
    const key = buildRewardIdempotencyKey('planner_task', id);
    repo.state.xpLedger.set(buildRewardId(key), {
      id: buildRewardId(key),
      idempotencyKey: key,
      sourceType: 'planner_task',
      sourceEntityId: id,
      sessionDayId: day,
      xpAmount: XP_RULES.taskComplete,
      status: 'pending',
      label: `Task ${id}`,
      reversible: true,
      createdAt: `${day}T10:00:00.000Z`,
      updatedAt: `${day}T10:00:00.000Z`,
    });
  };
  seedLegacyPending('d1-valid', '2026-05-10', true);
  seedLegacyPending('d1-invalid', '2026-05-10', false);
  seedLegacyPending('d2-valid', '2026-05-11', true);

  // User returns on Day 4 -> reconcileSessions closes Day 1 then Day 2
  clock = new Date('2026-05-13T09:00:00.000Z');
  const rec = await service.reconcileSessions();
  assert.deepEqual(rec.closedDays.map((d) => d.dayId), ['2026-05-10', '2026-05-11']);
  assert.equal(rec.closedDays[0].invalidatedCount, 1);
  assert.equal(rec.closedDays[1].invalidatedCount, 0);

  // Only d1-valid (15) + d2-valid (15) = 30 committed (d1-invalid reversed!)
  assert.equal(rec.summary.pendingXp, 0);
  assert.equal(rec.summary.committedXp, 30);
  const invRec = rec.snapshot.xpLedger?.find((r) => r.sourceEntityId === 'd1-invalid');
  assert.equal(invRec?.status, 'reversed');
});

/* -------------------------------------------------------------------------- */
/* 4. Late-Edit Policy, Level-Up Celebration Once, Streaks & Legacy Migration */
/* -------------------------------------------------------------------------- */

test('Option B policy: Daily Debrief never locks same-day XP while historical backfill stays 0 XP', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 100 });
  const now = new Date('2026-05-10T18:00:00.000Z');
  const service = new XPService(repo, { nowProvider: () => now });
  repo.state.habits.set('h1', makeHabit('h1', 1));

  // Backfilling yesterday saves the log cleanly with 0 XP minted
  const backfill = await service.logHabitProgress('h1', '2026-05-09', 1);
  assert.equal(backfill.outcome, 'closed_day_no_xp');
  assert.equal(backfill.xpDelta, 0);
  assert.equal(backfill.snapshot.habitLogs.some((l) => l.date === '2026-05-09' && l.completed), true);

  // Complete a task and log Daily Debrief (+20 XP once/day)
  await service.saveTask(makeTask('t-before-close', '2026-05-10', true));
  const closed = await service.closeDaySession('2026-05-10');
  const achXp = closed.achievementsUnlocked.reduce((s, a) => s + a.xpReward, 0);
  const committedAfterClose = closed.summary.committedXp;
  assert.equal(committedAfterClose, 100 + XP_RULES.taskComplete + XP_RULES.dailyDebriefComplete + achXp);

  // Completing a new task AFTER Daily Debrief on the same day STILL grants real-time committed XP
  const lateTask = await service.saveTask(makeTask('t-after-close', '2026-05-10', true));
  assert.equal(lateTask.outcome, 'committed_created');
  assert.equal(lateTask.summary.pendingXp, 0);
  assert.equal(lateTask.summary.committedXp, committedAfterClose + XP_RULES.taskComplete);
  assert.equal(lateTask.snapshot.profile.xp, committedAfterClose + XP_RULES.taskComplete);
  assert.equal(lateTask.snapshot.tasks.some((t) => t.id === 't-after-close' && t.completed), true);

  // Unchecking reversible task deducts XP and re-checking reactivates same idempotencyKey without inflation
  const untoggle = await service.toggleTask('t-before-close', false);
  assert.equal(untoggle.outcome, 'committed_reversed');
  assert.equal(untoggle.summary.committedXp, committedAfterClose);
  const retoggle = await service.toggleTask('t-before-close', true);
  assert.equal(retoggle.outcome, 'committed_reactivated');
  assert.equal(retoggle.summary.committedXp, committedAfterClose + XP_RULES.taskComplete);
});

test('permanent level-up triggers strictly once per level and 7-day committed habit streak awards milestone once', async () => {
  const lvl2 = xpThresholdForLevel(2); // 120
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: lvl2 - 10 }); // 110
  let clock = new Date('2026-05-01T10:00:00.000Z');
  const service = new XPService(repo, { nowProvider: () => clock });
  repo.state.habits.set('h-daily', makeHabit('h-daily', 1));

  // Day 1: real-time committed +20 pushes permanent level immediately to 2
  const d1 = await service.logHabitProgress('h-daily', '2026-05-01', 1);
  assert.equal(d1.summary.permanentLevel.level, 2);
  assert.equal(d1.summary.pendingXp, 0);
  assert.equal(d1.snapshot.userAchievements.length, 0);

  // Daily Debrief Day 1 -> level-up celebration fires ONCE and 'first-habit' achievement unlocks
  const c1 = await service.closeDaySession('2026-05-01');
  assert.equal(c1.leveledUp, true);
  assert.equal(c1.levelAfter, 2);
  assert.equal(c1.achievementsUnlocked.some((a) => a.id === 'first-habit'), true);

  // Days 2..7: build 7-day committed streak; level-up does NOT re-fire for Level 2
  let sawStreakMilestone = false;
  for (let offset = 1; offset < 7; offset += 1) {
    const dayKey = addDays('2026-05-01', offset);
    clock = new Date(`${dayKey}T10:00:00.000Z`);
    await service.logHabitProgress('h-daily', dayKey, 1);
    const closed = await service.closeDaySession(dayKey);
    if (offset === 1) {
      assert.equal(closed.leveledUp, false);
    }
    if (closed.streakMilestonesUnlocked.length > 0) {
      assert.equal(offset, 6); // strictly on Day 7
      assert.equal(closed.streakMilestonesUnlocked[0].days, 7);
      sawStreakMilestone = true;
    }
  }
  assert.equal(sawStreakMilestone, true);

  // Day 8: 7-day streak milestone must NOT award a second time
  clock = new Date('2026-05-08T10:00:00.000Z');
  await service.logHabitProgress('h-daily', '2026-05-08', 1);
  const c8 = await service.closeDaySession('2026-05-08');
  assert.equal(c8.streakMilestonesUnlocked.length, 0);
});

test('legacy v4 -> v5 migration on startup preserves profile.xp and prevents double-awarding historical items', async () => {
  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 240, skipMeta: true });
  repo.state.tasks.set('legacy-done', makeTask('legacy-done', '2026-04-20', true));
  const service = new XPService(repo, { nowProvider: () => new Date('2026-05-10T10:00:00.000Z') });

  const rec = await service.reconcileSessions();
  assert.equal(rec.migratedLegacy, true);
  assert.equal(rec.summary.committedXp, 240);
  assert.equal(rec.snapshot.profile.xp, 240);

  // Toggling migrated completed task off and back on must NEVER mint extra XP
  const off = await service.toggleTask('legacy-done', false);
  assert.equal(off.outcome, 'already_committed');
  const on = await service.toggleTask('legacy-done', true);
  assert.equal(on.outcome, 'already_committed');
  assert.equal(on.summary.committedXp, 240);
  assert.equal(on.summary.pendingXp, 0);
});

/* -------------------------------------------------------------------------- */
/* 5. Property-Based Randomized State-Transition Invariant Test               */
/* -------------------------------------------------------------------------- */

test('property-based fuzz test: 250 randomized operations maintain all XP ledger invariants', async () => {
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

  const repo = new InMemoryTransactionalXpRepo({ initialCommittedXp: 75 });
  let currentDay = '2026-05-10';
  const service = new XPService(repo, {
    nowProvider: () => new Date(`${currentDay}T12:00:00.000Z`),
  });

  const taskIds = ['t1', 't2', 't3', 't4', 't5'];
  const habitIds = ['h1', 'h2'];
  const milestoneIds = ['m1', 'm2'];

  for (const tid of taskIds) repo.state.tasks.set(tid, makeTask(tid, currentDay, false));
  for (const hid of habitIds) repo.state.habits.set(hid, makeHabit(hid, 1));
  repo.state.goals.set('g1', makeGoal('g1', 'active'));
  for (const mid of milestoneIds) {
    repo.state.milestones.set(mid, { id: mid, goalId: 'g1', title: `M ${mid}`, completed: false, order: 0 });
  }

  const immutableSnapshot = new Map<string, number>();
  const seenAmounts = new Map<string, number>();

  for (let step = 0; step < 250; step += 1) {
    const roll = rand();
    let snapshot: AppDataSnapshot;
    let summaryCommitted: number;
    let summaryPending: number;
    let summaryDisplayed: number;

    if (roll < 0.35) {
      const res = await service.toggleTask(pick(taskIds));
      snapshot = res.snapshot;
      summaryCommitted = res.summary.committedXp;
      summaryPending = res.summary.pendingXp;
      summaryDisplayed = res.summary.displayedXp;
    } else if (roll < 0.60) {
      const hid = pick(habitIds);
      const val = rand() < 0.5 ? 1 : 0;
      const res = await service.logHabitProgress(hid, currentDay, val);
      snapshot = res.snapshot;
      summaryCommitted = res.summary.committedXp;
      summaryPending = res.summary.pendingXp;
      summaryDisplayed = res.summary.displayedXp;
    } else if (roll < 0.78) {
      const res = await service.toggleMilestone(pick(milestoneIds));
      snapshot = res.snapshot;
      summaryCommitted = res.summary.committedXp;
      summaryPending = res.summary.pendingXp;
      summaryDisplayed = res.summary.displayedXp;
    } else if (roll < 0.88) {
      const res = await service.closeDaySession(currentDay);
      snapshot = res.snapshot;
      summaryCommitted = res.summary.committedXp;
      summaryPending = res.summary.pendingXp;
      summaryDisplayed = res.summary.displayedXp;
    } else {
      currentDay = addDays(currentDay, 1);
      const res = await service.reconcileSessions();
      snapshot = res.snapshot;
      summaryCommitted = res.summary.committedXp;
      summaryPending = res.summary.pendingXp;
      summaryDisplayed = res.summary.displayedXp;
    }

    const ledger = snapshot.xpLedger ?? [];

    // Invariant 1: profile.xp ALWAYS equals authoritative committed XP
    assert.equal(snapshot.profile.xp, summaryCommitted, `step ${step}: profile.xp drift`);
    // Invariant 2: Displayed XP ALWAYS equals Committed + Pending
    assert.equal(summaryDisplayed, summaryCommitted + summaryPending, `step ${step}: display sum drift`);
    // Invariant 3: Committed XP is never negative and never drops below immutable baseline
    assert.ok(summaryCommitted >= 75, `step ${step}: committed XP dropped below immutable baseline`);

    // Invariant 4: Unique idempotency keys (no duplicates ever) & deterministic xpAmount
    const keys = new Set<string>();
    for (const r of ledger) {
      assert.equal(keys.has(r.idempotencyKey), false, `step ${step}: duplicate key ${r.idempotencyKey}`);
      keys.add(r.idempotencyKey);

      if (seenAmounts.has(r.idempotencyKey)) {
        assert.equal(r.xpAmount, seenAmounts.get(r.idempotencyKey), `step ${step}: xpAmount mutated for ${r.idempotencyKey}`);
      } else {
        seenAmounts.set(r.idempotencyKey, r.xpAmount);
      }

      // Invariant 5: Non-reversible committed rewards stay committed forever
      if (immutableSnapshot.has(r.idempotencyKey)) {
        assert.equal(r.status, 'committed', `step ${step}: immutable reward ${r.idempotencyKey} mutated status`);
        assert.equal(r.xpAmount, immutableSnapshot.get(r.idempotencyKey), `step ${step}: immutable xpAmount changed`);
      } else if (r.status === 'committed' && !r.reversible) {
        immutableSnapshot.set(r.idempotencyKey, r.xpAmount);
      }
    }
  }
});
