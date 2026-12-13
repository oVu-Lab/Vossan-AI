import test from 'node:test';
import assert from 'node:assert/strict';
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
import {
  buildRewardId,
  buildRewardIdempotencyKey,
  computeXPProgressionSummary,
} from '../domain/xpLedger';
import {
  isValidXPSyncMessage,
  XP_SYNC_CHANNEL_NAME,
  type XPSyncEventMessage,
} from '../domain/xpSyncContracts';
import {
  BroadcastChannelXPSyncService,
  type BroadcastChannelLike,
} from '../infrastructure/sync/xpSyncService';
import type { AppDataSnapshot, AtomicXpTx, XPLedgerRepositoryPort } from './ports';
import { XPService } from './xpService';

/* -------------------------------------------------------------------------- */
/* Shared Transactional Store (Simulates Two Tabs Sharing One IndexedDB)      */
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

/**
 * Serializes atomic 'rw' transactions just like browser IndexedDB does across
 * multiple open tabs sharing the same origin database.
 */
class SharedIndexedDBSimRepo implements XPLedgerRepositoryPort {
  public state: StoreState;
  private txTail: Promise<unknown> = Promise.resolve();

  constructor(opts: { initialCommittedXp?: number; timeZone?: string } = {}) {
    const nowIso = '2026-05-10T08:00:00.000Z';
    const initialXp = opts.initialCommittedXp ?? 0;
    const ledger = new Map<string, XPRewardRecord>();
    if (initialXp > 0) {
      const key = buildRewardIdempotencyKey('legacy_migration', 'seed_shared');
      ledger.set(buildRewardId(key), {
        id: buildRewardId(key),
        idempotencyKey: key,
        sourceType: 'legacy_migration',
        sourceEntityId: 'seed_shared',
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
        displayName: 'Multi-Tab Pilot',
        bio: '',
        focusAreas: ['focus'],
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
      xpMeta: {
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

  runAtomicXpMutation<T>(fn: (tx: AtomicXpTx) => Promise<T>): Promise<T> {
    const run = async () => {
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

      const res = await fn(tx);
      this.state = draft;
      return res;
    };

    const next = this.txTail.then(run, run);
    this.txTail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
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

/* -------------------------------------------------------------------------- */
/* In-Memory BroadcastChannel Hub (Simulates Real Browser Cross-Tab Delivery) */
/* -------------------------------------------------------------------------- */

class FakeBroadcastHub {
  private channels = new Map<string, Set<FakeBroadcastChannel>>();

  createFactory() {
    return (channelName: string): BroadcastChannelLike => {
      const ch = new FakeBroadcastChannel(channelName, this);
      if (!this.channels.has(channelName)) {
        this.channels.set(channelName, new Set());
      }
      this.channels.get(channelName)!.add(ch);
      return ch;
    };
  }

  broadcast(channelName: string, sender: FakeBroadcastChannel, message: unknown) {
    const peers = this.channels.get(channelName);
    if (!peers) return;
    for (const peer of Array.from(peers)) {
      if (peer === sender || peer.closed) continue;
      peer.deliver(structuredClone(message));
    }
  }

  remove(channelName: string, ch: FakeBroadcastChannel) {
    this.channels.get(channelName)?.delete(ch);
  }

  activeCount(channelName: string): number {
    return this.channels.get(channelName)?.size ?? 0;
  }
}

class FakeBroadcastChannel implements BroadcastChannelLike {
  public closed = false;
  private listeners = new Set<(event: { data: unknown }) => void>();

  constructor(
    private readonly channelName: string,
    private readonly hub: FakeBroadcastHub,
  ) {}

  postMessage(message: unknown): void {
    if (this.closed) throw new Error('Channel is closed');
    this.hub.broadcast(this.channelName, this, message);
  }

  close(): void {
    this.closed = true;
    this.listeners.clear();
    this.hub.remove(this.channelName, this);
  }

  addEventListener(_type: 'message', listener: (event: { data: unknown }) => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'message', listener: (event: { data: unknown }) => void): void {
    this.listeners.delete(listener);
  }

  deliver(data: unknown): void {
    if (this.closed) return;
    for (const l of Array.from(this.listeners)) {
      l({ data });
    }
  }
}

function makeTask(id: string, date = '2026-05-10', completed = false): Task {
  return {
    id,
    title: `Task ${id}`,
    notes: '',
    date,
    block: 'morning',
    priority: 'high',
    category: 'focus',
    estimatedMinutes: 25,
    recurrence: 'none',
    completed,
    order: 0,
    createdAt: `${date}T08:00:00.000Z`,
    updatedAt: `${date}T08:00:00.000Z`,
  };
}

/* -------------------------------------------------------------------------- */
/* Tests: BroadcastChannel Sync Service Lifecycle, Privacy & Deduplication    */
/* -------------------------------------------------------------------------- */

test('BroadcastChannelXPSyncService delivers minimal metadata, prevents self-echo, deduplicates eventIds, and cleans up on dispose', () => {
  const hub = new FakeBroadcastHub();
  const tabA = new BroadcastChannelXPSyncService({
    tabId: 'tab-A',
    channelFactory: hub.createFactory(),
  });
  const tabB = new BroadcastChannelXPSyncService({
    tabId: 'tab-B',
    channelFactory: hub.createFactory(),
  });

  assert.equal(hub.activeCount(XP_SYNC_CHANNEL_NAME), 2);

  const receivedA: XPSyncEventMessage[] = [];
  const receivedB: XPSyncEventMessage[] = [];
  const unsubA = tabA.subscribe((e) => receivedA.push(e));
  const unsubB = tabB.subscribe((e) => receivedB.push(e));

  const published = tabA.publish({
    eventType: 'XP_REWARD_ACTIVATED',
    affectedDayId: '2026-05-10',
    entityId: 'task-1',
    rewardId: 'rew:planner_task:task-1',
    ledgerRevision: '2026-05-10T12:00:00.000Z',
  });

  assert.ok(published);
  assert.equal(isValidXPSyncMessage(published), true);
  // No sensitive or authoritative balance fields in payload
  assert.equal('committedXp' in published, false);
  assert.equal('pendingXp' in published, false);
  assert.equal('apiKey' in published, false);

  assert.equal(receivedA.length, 0, 'Sender tab must never receive its own message');
  assert.equal(receivedB.length, 1, 'Peer tab must receive valid invalidation notification');
  assert.equal(receivedB[0].eventType, 'XP_REWARD_ACTIVATED');

  // Replaying exact same eventId must be deduplicated
  const chB = Array.from((hub as unknown as { channels: Map<string, Set<FakeBroadcastChannel>> }).channels.get(XP_SYNC_CHANNEL_NAME)!).find(
    (c) => !c.closed,
  );
  // Deliver duplicate directly to all peers
  hub.broadcast(XP_SYNC_CHANNEL_NAME, chB!, published);
  assert.equal(receivedB.length, 1, 'Duplicate eventId must be ignored');

  // StrictMode unsubscribe/resubscribe does not leak channels
  unsubB();
  assert.equal(hub.activeCount(XP_SYNC_CHANNEL_NAME), 2);
  unsubA();

  // Dispose closes channel cleanly
  tabA.dispose();
  assert.equal(hub.activeCount(XP_SYNC_CHANNEL_NAME), 1);
  tabB.dispose();
  assert.equal(hub.activeCount(XP_SYNC_CHANNEL_NAME), 0);
});

/* -------------------------------------------------------------------------- */
/* Tests: Cross-Tab Mutation Safety & Concurrent Settlement Guarantees        */
/* -------------------------------------------------------------------------- */

test('Cross-tab Plan completion & reversal syncs Tab B from authoritative storage', async () => {
  const repo = new SharedIndexedDBSimRepo({ initialCommittedXp: 100 });
  const hub = new FakeBroadcastHub();
  const now = new Date('2026-05-10T12:00:00.000Z');

  const syncA = new BroadcastChannelXPSyncService({ tabId: 'tab-A', channelFactory: hub.createFactory() });
  const syncB = new BroadcastChannelXPSyncService({ tabId: 'tab-B', channelFactory: hub.createFactory() });
  const xpA = new XPService(repo, { nowProvider: () => now, syncService: syncA });
  const xpB = new XPService(repo, { nowProvider: () => now, syncService: syncB });

  const tabBEvents: XPSyncEventMessage[] = [];
  syncB.subscribe((evt) => tabBEvents.push(evt));

  await xpA.saveTask(makeTask('plan-sync', '2026-05-10', false));
  await xpA.toggleTask('plan-sync', true);

  assert.equal(tabBEvents.some((e) => e.eventType === 'XP_REWARD_ACTIVATED'), true);
  // Tab B reloads strictly from authoritative storage
  const snapB1 = await repo.loadAll();
  const sumB1 = computeXPProgressionSummary({
    ledger: snapB1.xpLedger,
    daySessions: snapB1.daySessions,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });
  assert.equal(sumB1.pendingXp, 0);
  assert.equal(sumB1.committedXp, 100 + XP_RULES.taskComplete);

  // Tab A uncompletes the Plan -> Tab B receives reversal & returns to 100 committed
  await xpA.toggleTask('plan-sync', false);
  assert.equal(tabBEvents.some((e) => e.eventType === 'XP_REWARD_REVERSED'), true);
  const snapB2 = await repo.loadAll();
  const sumB2 = computeXPProgressionSummary({
    ledger: snapB2.xpLedger,
    daySessions: snapB2.daySessions,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });
  assert.equal(sumB2.pendingXp, 0);
  assert.equal(sumB2.committedXp, 100);

  // Use xpB to ensure no unused-var issues and verify Tab B can mutate after Tab A closes
  syncA.dispose();
  const resB = await xpB.toggleTask('plan-sync', true);
  assert.equal(resB.summary.committedXp, 100 + XP_RULES.taskComplete);
  syncB.dispose();
});

test('Concurrent cross-tab completion, reversal, and day closure preserve all XP invariants', async () => {
  const lvl2 = xpThresholdForLevel(2);
  const repo = new SharedIndexedDBSimRepo({ initialCommittedXp: lvl2 - 10 });
  const hub = new FakeBroadcastHub();
  const now = new Date('2026-05-10T18:00:00.000Z');

  const syncA = new BroadcastChannelXPSyncService({ tabId: 'tab-A', channelFactory: hub.createFactory() });
  const syncB = new BroadcastChannelXPSyncService({ tabId: 'tab-B', channelFactory: hub.createFactory() });
  const xpA = new XPService(repo, { nowProvider: () => now, syncService: syncA });
  const xpB = new XPService(repo, { nowProvider: () => now, syncService: syncB });

  await xpA.saveTask(makeTask('shared-1', '2026-05-10', false));
  await xpA.saveTask(makeTask('shared-2', '2026-05-10', false));

  // 1. Both tabs concurrently complete the same entity
  const [cA, cB] = await Promise.all([
    xpA.toggleTask('shared-1', true),
    xpB.toggleTask('shared-1', true),
  ]);
  const createdOutcomes = [cA.outcome, cB.outcome].filter((o) => o === 'committed_created');
  assert.equal(createdOutcomes.length, 1);
  assert.equal((await repo.loadAll()).xpLedger?.filter((r) => r.sourceEntityId === 'shared-1').length, 1);

  // 2. Both tabs concurrently reverse the same reward
  const [rA, rB] = await Promise.all([
    xpA.toggleTask('shared-1', false),
    xpB.toggleTask('shared-1', false),
  ]);
  const reversedOutcomes = [rA.outcome, rB.outcome].filter((o) => o === 'committed_reversed');
  assert.equal(reversedOutcomes.length, 1);

  // Re-activate shared-1 so day closure has a valid pending reward
  await xpA.toggleTask('shared-1', true);

  // 3. One tab closes the day while another tab completes shared-2 concurrently
  const [closeA, closeB, lateCompleteB] = await Promise.all([
    xpA.closeDaySession('2026-05-10'),
    xpB.closeDaySession('2026-05-10'),
    xpB.toggleTask('shared-2', true),
  ]);

  const actualCloses = [closeA, closeB].filter((c) => !c.alreadyClosed);
  assert.equal(actualCloses.length, 1, 'Day must be committed strictly once across tabs');

  // Verify final invariants: displayed == committed + pending, profile.xp == committed, no duplicate keys
  const finalSnap = await repo.loadAll();
  const finalSummary = computeXPProgressionSummary({
    ledger: finalSnap.xpLedger,
    daySessions: finalSnap.daySessions,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });
  assert.equal(finalSnap.profile.xp, finalSummary.committedXp);
  assert.equal(finalSummary.displayedXp, finalSummary.committedXp + finalSummary.pendingXp);
  assert.equal(finalSummary.activeDayClosed, true);
  assert.ok(
    lateCompleteB.outcome === 'closed_day_no_xp' ||
      lateCompleteB.outcome === 'committed_created',
  );

  syncA.dispose();
  syncB.dispose();
});

test('Multiple tabs recovering after an interrupted settlement commit exactly once', async () => {
  const repo = new SharedIndexedDBSimRepo({ initialCommittedXp: 50 });
  const now = new Date('2026-05-10T23:55:00.000Z');

  // Tab A crashes mid-settlement between Phase 1 ('closing') and Phase 2 ('closed')
  const crashingTabA = new XPService(repo, {
    nowProvider: () => now,
    onBeforePhase2Commit: () => {
      throw new Error('TAB_CLOSED_MID_SETTLEMENT');
    },
  });
  await crashingTabA.saveTask(makeTask('recover-1', '2026-05-10', true));
  await assert.rejects(() => crashingTabA.closeDaySession('2026-05-10'), /TAB_CLOSED_MID_SETTLEMENT/);

  // Two fresh tabs (Tab B and Tab C) start up and reconcile simultaneously
  const tabB = new XPService(repo, { nowProvider: () => now });
  const tabC = new XPService(repo, { nowProvider: () => now });

  const [recB, recC] = await Promise.all([tabB.reconcileSessions(), tabC.reconcileSessions()]);
  const committedTotal =
    recB.closedDays.reduce((s, d) => s + d.committedXp, 0) +
    recC.closedDays.reduce((s, d) => s + d.committedXp, 0);

  // Reward (15) + first-task achievement (30) committed strictly once across both recovering tabs
  const finalSnap = await repo.loadAll();
  const finalSummary = computeXPProgressionSummary({
    ledger: finalSnap.xpLedger,
    daySessions: finalSnap.daySessions,
    activeDayId: '2026-05-10',
    timeZone: 'UTC',
  });
  assert.equal(finalSummary.pendingXp, 0);
  assert.equal(finalSummary.committedXp, 50 + XP_RULES.taskComplete + committedTotal);
  assert.equal(finalSnap.profile.xp, finalSummary.committedXp);
});
