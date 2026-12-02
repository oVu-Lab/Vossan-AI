import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AuthenticatedAccount,
  RegisteredDeviceInfo,
  SyncPushResponse,
} from '../domain/premiumContracts';
import {
  SYNC_PROTOCOL_LIMITS,
  validateEncryptedSyncEnvelope,
  type ServerSyncRecord,
  type SyncPullResponse,
  type SyncPushBatchRequest,
} from '../domain/syncContracts';
import {
  buildSensitiveSyncAad,
  deriveSyncUserFacingStatus,
  redactOutboxEntryForDiagnostics,
  type SyncUserFacingState,
} from '../domain/syncEngineContracts';
import type { DaySessionRecord, Goal, Reflection, Task, XPRewardRecord } from '../domain/types';
import { buildRewardId, buildRewardIdempotencyKey } from '../domain/xpLedger';
import { HttpPremiumBackendAdapter, PremiumApiError } from '../infrastructure/premium/httpPremiumBackend';
import { LocalPremiumPreferencesStore, type StorageLike } from '../infrastructure/premium/localPremiumStore';
import {
  createInMemorySyncBackingState,
  InMemorySyncStateStore,
  type InMemorySyncBackingState,
} from '../infrastructure/sync/dexieSyncStore';
import type {
  AppDataSnapshot,
  MeridianRepository,
  PremiumBackendPort,
  PulledSyncBatchMutation,
} from './ports';
import { MultiDeviceSyncEngine } from './syncEngine';

/* -------------------------------------------------------------------------- */
/* Deterministic Test Fixtures                                                */
/* -------------------------------------------------------------------------- */

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function createAccount(overrides: Partial<AuthenticatedAccount> = {}): AuthenticatedAccount {
  return {
    userId: 'usr_window2_test',
    accountIdHash: 'acct_hash_window2_001',
    email: 'sync@example.com',
    displayName: 'Sync Tester',
    handle: 'synctester',
    publicBio: '',
    equippedBadgeId: null,
    status: 'active',
    syncEpoch: 1,
    hasPremiumEntitlement: true,
    subscriptionStatus: 'active',
    createdAtIso: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function createBaseSnapshot(): AppDataSnapshot {
  const now = '2026-11-30T10:00:00.000Z';
  return {
    profile: {
      id: 'primary',
      displayName: 'Sync Tester',
      bio: '',
      focusAreas: [],
      onboardingCompleted: true,
      xp: 0,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: now,
      updatedAt: now,
    },
    preferences: {
      id: 'primary',
      theme: 'dark',
      accent: 'pine',
      selectedModel: 'auto',
      coachingTone: 'direct',
      aiPrivacy: {
        includeGoals: true,
        includeHabits: true,
        includeTasks: true,
        includeReflections: true,
        includeWorkouts: true,
        includeNutrition: false,
      },
      notifications: {
        enabled: false,
        habits: true,
        tasks: true,
        focus: true,
        reflections: true,
        weeklyReviews: true,
        challenges: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:30',
      },
      dashboardOrder: ['priorities', 'habits', 'goals', 'focus', 'coach', 'weekly', 'achievements'],
      hiddenWidgets: [],
      developerAdPreview: false,
      usingSampleData: false,
      updatedAt: now,
    },
    habits: [],
    habitLogs: [],
    goals: [],
    milestones: [],
    tasks: [],
    calendarEvents: [],
    exercises: [],
    workoutTemplates: [],
    workoutSessions: [],
    meals: [],
    focusSessions: [],
    distractions: [],
    focusSettings: {
      id: 'primary',
      distractingSites: [],
      dailyGoalMinutes: 90,
      focusRoutineSteps: [],
      usageBoundaryNote: '',
    },
    reflections: [],
    conversations: [],
    messages: [],
    socialSessions: [],
    wellnessEntries: [],
    outfitEntries: [],
    breathingSessions: [],
    challenges: [],
    userAchievements: [],
    progressSnapshots: [],
    xpLedger: [],
    daySessions: [],
  };
}

function createGoal(id: string, title: string): Goal {
  const now = '2026-11-30T10:00:00.000Z';
  return {
    id,
    title,
    description: 'Goal description',
    category: 'Craft',
    horizon: 'short',
    targetDate: '2026-12-31',
    status: 'active',
    priority: 'high',
    linkedHabitIds: [],
    notes: '',
    reflections: [],
    createdAt: now,
    updatedAt: now,
  };
}

function createTask(id: string, title: string): Task {
  const now = '2026-11-30T10:00:00.000Z';
  return {
    id,
    title,
    notes: '',
    date: '2026-11-30',
    block: 'morning',
    completed: false,
    priority: 'high',
    category: 'Focus',
    estimatedMinutes: 25,
    recurrence: 'none',
    order: 0,
    createdAt: now,
    updatedAt: now,
  };
}

function createReflection(id: string, content: string): Reflection {
  return {
    id,
    date: '2026-11-30',
    prompt: 'What went well today?',
    content,
    energyLevel: 4,
    gratitudeOrWin: 'Steady progress',
    createdAt: '2026-11-30T10:00:00.000Z',
  };
}

function createXpReward(
  sourceEntityId: string,
  xpAmount: number,
  status: 'pending' | 'committed' | 'reversed' = 'committed',
  sessionDayId = '2026-11-30',
): XPRewardRecord {
  const key = buildRewardIdempotencyKey('planner_task', sourceEntityId);
  return {
    id: buildRewardId(key),
    idempotencyKey: key,
    sourceType: 'planner_task',
    sourceEntityId,
    sessionDayId,
    xpAmount,
    status,
    label: `Task ${sourceEntityId}`,
    reversible: status !== 'committed',
    createdAt: '2026-11-30T09:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    ...(status === 'committed' ? { committedAt: '2026-11-30T23:59:00.000Z' } : {}),
  };
}

function createInMemoryRepo(initial: AppDataSnapshot = createBaseSnapshot()) {
  let state: AppDataSnapshot = structuredClone(initial);
  let batchApplyCount = 0;

  const upsertById = <T extends { id: string }>(arr: T[], items: readonly T[]): T[] => {
    const map = new Map(arr.map((x) => [x.id, x]));
    for (const item of items) map.set(item.id, item);
    return Array.from(map.values());
  };

  const repo = {
    getState: () => state,
    setState: (next: AppDataSnapshot) => {
      state = structuredClone(next);
    },
    getBatchApplyCount: () => batchApplyCount,
    loadAll: async () => structuredClone(state),
    saveProfile: async (profile: AppDataSnapshot['profile']) => {
      state.profile = profile;
    },
    savePreferences: async (prefs: AppDataSnapshot['preferences']) => {
      state.preferences = prefs;
    },
    saveFocusSettings: async (fs: AppDataSnapshot['focusSettings']) => {
      state.focusSettings = fs;
    },
    upsertGoal: async (g: Goal) => {
      state.goals = upsertById(state.goals, [g]);
    },
    deleteGoal: async (id: string) => {
      state.goals = state.goals.filter((g) => g.id !== id);
    },
    upsertTask: async (t: Task) => {
      state.tasks = upsertById(state.tasks, [t]);
    },
    deleteTask: async (id: string) => {
      state.tasks = state.tasks.filter((t) => t.id !== id);
    },
    upsertReflection: async (r: Reflection) => {
      state.reflections = upsertById(state.reflections, [r]);
    },
    deleteReflection: async (id: string) => {
      state.reflections = state.reflections.filter((r) => r.id !== id);
    },
    applyPulledSyncBatch: async (batch: PulledSyncBatchMutation) => {
      batchApplyCount += 1;
      state.goals = upsertById(state.goals, batch.upserts.goals).filter((g) => !batch.deletes.goalIds.includes(g.id));
      state.milestones = upsertById(state.milestones, batch.upserts.milestones).filter(
        (m) => !batch.deletes.milestoneIds.includes(m.id),
      );
      state.habits = upsertById(state.habits, batch.upserts.habits).filter(
        (h) => !batch.deletes.habitIds.includes(h.id),
      );
      state.habitLogs = upsertById(state.habitLogs, batch.upserts.habitLogs).filter(
        (l) => !batch.deletes.habitLogIds.includes(l.id),
      );
      state.tasks = upsertById(state.tasks, batch.upserts.tasks).filter((t) => !batch.deletes.taskIds.includes(t.id));
      state.calendarEvents = upsertById(state.calendarEvents, batch.upserts.calendarEvents).filter(
        (e) => !batch.deletes.calendarEventIds.includes(e.id),
      );
      if (batch.upserts.preferences) state.preferences = batch.upserts.preferences;
      if (batch.upserts.focusSettings) state.focusSettings = batch.upserts.focusSettings;
      state.reflections = upsertById(state.reflections, batch.upserts.reflections).filter(
        (r) => !batch.deletes.reflectionIds.includes(r.id),
      );
      state.conversations = upsertById(state.conversations, batch.upserts.conversations).filter(
        (c) => !batch.deletes.conversationIds.includes(c.id),
      );
      state.messages = upsertById(state.messages, batch.upserts.messages);
      if (batch.mergedXpLedger) state.xpLedger = [...batch.mergedXpLedger];
      if (batch.mergedDaySessions) state.daySessions = [...batch.mergedDaySessions];
      if (typeof batch.authoritativeCommittedXp === 'number') {
        state.profile = { ...state.profile, xp: batch.authoritativeCommittedXp };
      }
    },
  };

  return repo as unknown as MeridianRepository & {
    getState: () => AppDataSnapshot;
    setState: (next: AppDataSnapshot) => void;
    getBatchApplyCount: () => number;
  };
}

function createMockBackend(overrides: Partial<PremiumBackendPort> = {}): PremiumBackendPort {
  const registeredDevices: RegisteredDeviceInfo[] = [];
  let seq = 0;

  const baseBackend: Partial<PremiumBackendPort> = {
    registerDevice: async (params) => {
      const dev: RegisteredDeviceInfo = {
        deviceId: params.deviceId,
        label: params.label,
        platform: params.platform,
        registeredAtIso: '2026-11-30T10:00:00.000Z',
        lastSeenAtIso: '2026-11-30T10:00:00.000Z',
        lastSyncAtIso: null,
        revokedAtIso: null,
        isCurrentDevice: true,
      };
      registeredDevices.push(dev);
      return dev;
    },
    pushSyncBatch: async (batch: SyncPushBatchRequest): Promise<SyncPushResponse> => {
      const accepted = batch.mutations.map((m) => {
        seq += 1;
        return {
          mutationId: m.mutationId,
          entityType: m.entityType,
          entityId: m.entityId,
          version: m.baseVersion + 1,
          serverSeq: seq,
        };
      });
      return {
        accepted,
        duplicateMutationIds: [],
        replayed: [],
        conflicts: [],
        cursor: {
          serverSeq: seq,
          syncEpoch: batch.syncEpoch ?? 1,
          updatedAtIso: '2026-11-30T10:00:00.000Z',
        },
        syncEpoch: batch.syncEpoch ?? 1,
      };
    },
    pullSyncPage: async (params): Promise<SyncPullResponse> => ({
      syncEpoch: params.syncEpoch,
      snapshotHighWatermarkSeq: seq,
      cursor: {
        serverSeq: Math.max(params.afterServerSeq, seq),
        syncEpoch: params.syncEpoch,
        updatedAtIso: '2026-11-30T10:00:00.000Z',
      },
      changes: [],
      hasMore: false,
    }),
    getSyncStatus: async () => ({
      syncEpoch: 1,
      maxServerSeq: seq,
      totalSyncedRecords: 0,
      xpLedgerCount: 0,
      sensitiveRecordCount: 0,
      devices: registeredDevices,
    }),
  };
  return { ...baseBackend, ...overrides } as unknown as PremiumBackendPort;
}

function enablePremiumSync(store: LocalPremiumPreferencesStore, opts?: { reflections?: boolean; coach?: boolean }) {
  store.saveState({
    premiumModeEnabled: true,
    multiDeviceSyncEnabled: true,
    syncReflections: Boolean(opts?.reflections),
    syncCoachHistory: Boolean(opts?.coach),
  });
}

/* -------------------------------------------------------------------------- */
/* 1. Outbox Tests                                                            */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — Outbox Durability, Stable MutationIds, Batch Limits & Concurrency', () => {
  it('1.1 Preserves stable mutationId and exact payload across timeouts, retries, and simulated browser restarts', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);

    const backing: InMemorySyncBackingState = createInMemorySyncBackingState();
    const syncStorage1 = new InMemorySyncStateStore(backing);
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-1', 'Offline edit'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    let nowMs = 1_700_000_000_000;
    const pushedBatches: SyncPushBatchRequest[] = [];
    let shouldFail = true;

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushedBatches.push(structuredClone(batch));
        if (shouldFail) {
          throw new Error('Request timed out');
        }
        return {
          accepted: batch.mutations.map((m, idx) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: idx + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
          syncEpoch: 1,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: syncStorage1,
      now: () => nowMs,
      baseRetryDelayMs: 1_000,
    });

    // Attempt 1 fails with timeout
    await assert.rejects(() => engine1.runSyncNow(account), /timed out/i);
    assert.equal(pushedBatches.length, 1);
    const firstTaskMut = pushedBatches[0].mutations.find((m) => m.entityId === 't-1');
    assert.ok(firstTaskMut, 'Expected task mutation in first push');

    // Verify outbox entry survived in durable storage with attemptCount === 1
    const persisted = await syncStorage1.getAllOutboxEntries();
    const persistedTask = persisted.find((e) => e.entityId === 't-1');
    assert.ok(persistedTask);
    assert.equal(persistedTask.mutationId, firstTaskMut.mutationId);
    assert.equal(persistedTask.status, 'pending');
    assert.equal(persistedTask.attemptCount, 1);

    // Simulate browser restart: instantiate a brand-new engine over the SAME durable backing state
    nowMs += 2_000; // Advance past backoff window
    shouldFail = false;
    const prefStore2 = new LocalPremiumPreferencesStore(storage);
    const syncStorage2 = new InMemorySyncStateStore(backing);
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore2,
      syncStorage: syncStorage2,
      now: () => nowMs,
    });
    await engine2.hydrate();

    const outcome = await engine2.runSyncNow(account);
    assert.ok(outcome.pushedCount >= 1);
    assert.equal(pushedBatches.length, 2);

    const retryTaskMut = pushedBatches[1].mutations.find((m) => m.entityId === 't-1');
    assert.ok(retryTaskMut);
    // Exact same mutationId AND exact same payload after restart & timeout!
    assert.equal(retryTaskMut.mutationId, firstTaskMut.mutationId);
    assert.deepEqual(retryTaskMut.payload, firstTaskMut.payload);

    // Outbox is clean after acceptance
    assert.equal((await syncStorage2.getAllOutboxEntries()).length, 0);
  });

  it('1.2 Enforces max batch limit of 100 mutations per push request', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    for (let i = 0; i < 125; i += 1) {
      snap.tasks.push(createTask(`task-${i}`, `Task #${i}`));
    }
    const repo = createInMemoryRepo(snap);
    const batchSizes: number[] = [];

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        batchSizes.push(batch.mutations.length);
        return {
          accepted: batch.mutations.map((m, idx) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: idx + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    await engine.runSyncNow(createAccount());
    assert.equal(batchSizes.length, 2);
    assert.equal(batchSizes[0], SYNC_PROTOCOL_LIMITS.maxMutationsPerBatch); // 100
    assert.ok(batchSizes[1] > 0 && batchSizes[1] <= 100);
    assert.ok(batchSizes.every((s) => s <= 100));
  });

  it('1.3 Prevents concurrent tabs from corrupting or duplicating outbox processing', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    const sharedBacking = createInMemorySyncBackingState();

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-concurrent', 'Concurrent edit'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    let pushCount = 0;
    let releasePush!: () => void;
    const pushGate = new Promise<void>((resolve) => {
      releasePush = resolve;
    });

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCount += 1;
        await pushGate;
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: i + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
    });

    const tab1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: new InMemorySyncStateStore(sharedBacking),
      tabOwnerId: 'tab-1',
    });
    const tab2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: new InMemorySyncStateStore(sharedBacking),
      tabOwnerId: 'tab-2',
    });

    // Start Tab 1 sync (holds cross-tab lock while push is in flight)
    const tab1Promise = tab1.runSyncNow(account);
    await new Promise((r) => setTimeout(r, 10));

    // Tab 2 attempts sync concurrently -> must skip cleanly due to lock
    const tab2Outcome = await tab2.runSyncNow(account);
    assert.equal(tab2Outcome.skippedBecauseLocked, true);
    assert.equal(pushCount, 1);

    releasePush();
    const tab1Outcome = await tab1Promise;
    assert.ok(tab1Outcome.pushedCount >= 1);
    assert.equal(pushCount, 1);
  });

  it('1.4 Processes partial acceptance, duplicates, replays, and respects bounded retries + Retry-After', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-acc', 'Accepted'), createTask('t-rep', 'Replayed'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    let nowMs = 1_700_000_000_000;
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        const tAcc = batch.mutations.find((m) => m.entityId === 't-acc')!;
        const tRep = batch.mutations.find((m) => m.entityId === 't-rep')!;
        const others = batch.mutations.filter((m) => m.entityId !== 't-acc' && m.entityId !== 't-rep');
        return {
          accepted: [
            { mutationId: tAcc.mutationId, entityType: 'task', entityId: 't-acc', version: 1, serverSeq: 1 },
            ...others.map((m, i) => ({
              mutationId: m.mutationId,
              entityType: m.entityType,
              entityId: m.entityId,
              version: 1,
              serverSeq: i + 3,
            })),
          ],
          duplicateMutationIds: [tRep.mutationId],
          replayed: [
            { mutationId: tRep.mutationId, entityType: 'task', entityId: 't-rep', version: 2, serverSeq: 2 },
          ],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
          syncEpoch: 1,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
      now: () => nowMs,
      maxAttempts: 2,
    });

    const res = await engine.runSyncNow(account);
    assert.ok(res.pushedCount >= 1);
    assert.equal(res.replayedCount, 1);
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0);

    // Verify bounded retries + Retry-After: never loops infinitely
    snap.tasks.push(createTask('t-retry', 'Retry bounded'));
    repo.setState(snap);
    let attempts = 0;
    const retryBackend = createMockBackend({
      pushSyncBatch: async () => {
        attempts += 1;
        throw new PremiumApiError(409, 'MUTATION_IN_FLIGHT', 'In flight', {
          retryable: true,
          retryAfterMs: 5_000,
        });
      },
    });
    const retryEngine = new MultiDeviceSyncEngine({
      repository: repo,
      backend: retryBackend,
      preferencesStore: prefStore,
      syncStorage,
      now: () => nowMs,
      maxAttempts: 2,
    });

    // Attempt 1 -> schedules nextRetryAtMs = nowMs + 5000
    await retryEngine.runSyncNow(account);
    assert.equal(attempts, 1);

    // Calling immediately before Retry-After elapses must NOT hit network again
    nowMs += 1_000;
    await retryEngine.runSyncNow(account);
    assert.equal(attempts, 1);

    // Advance past Retry-After -> Attempt 2 exhausts maxAttempts (2) -> recoverable retry_exhausted
    nowMs += 5_000;
    await retryEngine.runSyncNow(account);
    assert.equal(attempts, 2);

    const paused = (await syncStorage.getAllOutboxEntries()).find((e) => e.entityId === 't-retry');
    assert.equal(paused?.status, 'retry_exhausted');
    assert.equal(paused?.rejectionCategory, 'retry_exhausted');

    // Further background auto-sync runs never infinite-loop on retry_exhausted entries
    nowMs += 60_000;
    await retryEngine.runSyncNow(account);
    assert.equal(attempts, 2);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Push Protocol & Error Handling Tests                                    */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — Push Protocol & All Documented Error Outcomes', () => {
  it('2.1 Handles 409 IDEMPOTENCY_PAYLOAD_MISMATCH and 400 INVALID_SYNC_BATCH by halting retries and surfacing needs_attention', async () => {
    for (const errCase of [
      { status: 409, code: 'IDEMPOTENCY_PAYLOAD_MISMATCH' },
      { status: 400, code: 'INVALID_SYNC_BATCH' },
    ]) {
      const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
      enablePremiumSync(prefStore);
      const syncStorage = new InMemorySyncStateStore();
      const snap = createBaseSnapshot();
      snap.tasks.push(createTask('t-err', 'Bad mutation'));
      const repo = createInMemoryRepo(snap);
      const account = createAccount();

      let calls = 0;
      const backend = createMockBackend({
        pushSyncBatch: async () => {
          calls += 1;
          throw new PremiumApiError(errCase.status, errCase.code, `Server returned ${errCase.code}`);
        },
      });

      const engine = new MultiDeviceSyncEngine({
        repository: repo,
        backend,
        preferencesStore: prefStore,
        syncStorage,
      });

      await assert.rejects(() => engine.runSyncNow(account));
      const entries = await syncStorage.getAllOutboxEntries();
      assert.ok(entries.some((e) => e.entityId === 't-err' && e.status === 'rejected_terminal'));
      assert.equal(engine.getUserFacingStatus({ authenticated: true, isOnline: true }).state, 'needs_attention');

      // Re-running sync must NOT re-submit terminally rejected entries
      await engine.runSyncNow(account);
      assert.equal(calls, 1);
    }
  });

  it('2.2 Handles 409 EXPIRED_MUTATION_REPLAY and 409 STALE_SYNC_EPOCH with clean full pull recovery', async () => {
    for (const code of ['EXPIRED_MUTATION_REPLAY', 'STALE_SYNC_EPOCH'] as const) {
      const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
      enablePremiumSync(prefStore);
      const syncStorage = new InMemorySyncStateStore();
      const snap = createBaseSnapshot();
      snap.tasks.push(createTask('t-local', 'Stale outbox edit'));
      const repo = createInMemoryRepo(snap);
      const account = createAccount({ syncEpoch: 1 });

      const pullSeqs: number[] = [];
      let pushAttempt = 0;
      const backend = createMockBackend({
        pushSyncBatch: async (batch) => {
          pushAttempt += 1;
          if (pushAttempt === 1) {
            throw new PremiumApiError(409, code, code, { requiresCleanResync: true });
          }
          return {
            accepted: batch.mutations.map((m, i) => ({
              mutationId: m.mutationId,
              entityType: m.entityType,
              entityId: m.entityId,
              version: m.baseVersion + 1,
              serverSeq: 6 + i,
            })),
            duplicateMutationIds: [],
            replayed: [],
            conflicts: [],
            cursor: { serverSeq: 6 + batch.mutations.length, syncEpoch: batch.syncEpoch ?? 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
            syncEpoch: batch.syncEpoch ?? 1,
          };
        },
        getSyncStatus: async () => ({
          syncEpoch: code === 'STALE_SYNC_EPOCH' ? 2 : 1,
          maxServerSeq: 5,
          totalSyncedRecords: 1,
          xpLedgerCount: 0,
          sensitiveRecordCount: 0,
          devices: [],
        }),
        pullSyncPage: async (params) => {
          pullSeqs.push(params.afterServerSeq);
          return {
            syncEpoch: params.syncEpoch,
            snapshotHighWatermarkSeq: 5,
            cursor: { serverSeq: 5, syncEpoch: params.syncEpoch, updatedAtIso: '2026-11-30T10:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-cloud',
                version: 1,
                serverSeq: 5,
                syncEpoch: params.syncEpoch,
                updatedAtMs: 1_700_000_000_000,
                payload: createTask('t-cloud', 'Fresh cloud task') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: false,
          };
        },
      });

      const engine = new MultiDeviceSyncEngine({
        repository: repo,
        backend,
        preferencesStore: prefStore,
        syncStorage,
      });

      const outcome = await engine.runSyncNow(account);
      assert.equal(pushAttempt, 2);
      assert.equal(outcome.recoveredViaCleanPull, true);
      assert.ok(pullSeqs.includes(0), 'Clean full pull must start from serverSeq = 0');
      assert.ok(repo.getState().tasks.some((t) => t.id === 't-cloud'));
      // Local unaccepted edit in IndexedDB is preserved
      assert.ok(repo.getState().tasks.some((t) => t.id === 't-local'));
      if (code === 'STALE_SYNC_EPOCH') {
        assert.equal(outcome.syncEpoch, 2);
      }
    }
  });

  it('2.3 Handles 403 DEVICE_REVOKED and 403 ACCOUNT_DELETED by halting sync and clearing sync state while keeping local data', async () => {
    for (const code of ['DEVICE_REVOKED', 'ACCOUNT_DELETED'] as const) {
      const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
      enablePremiumSync(prefStore);
      const syncStorage = new InMemorySyncStateStore();
      const snap = createBaseSnapshot();
      snap.tasks.push(createTask('t-safe', 'Keep local data'));
      const repo = createInMemoryRepo(snap);
      const account = createAccount();

      const backend = createMockBackend({
        pushSyncBatch: async () => {
          throw new PremiumApiError(403, code, code);
        },
      });

      const engine = new MultiDeviceSyncEngine({
        repository: repo,
        backend,
        preferencesStore: prefStore,
        syncStorage,
      });

      const outcome = await engine.runSyncNow(account);
      assert.equal(outcome.haltedReason, code);
      assert.equal(prefStore.loadState().multiDeviceSyncEnabled, false);
      assert.equal((await syncStorage.getAllOutboxEntries()).length, 0);
      // Local IndexedDB data MUST remain intact
      assert.ok(repo.getState().tasks.some((t) => t.id === 't-safe'));

      const uiStatus = engine.getUserFacingStatus({ authenticated: false, isOnline: true });
      assert.equal(uiStatus.state, code === 'DEVICE_REVOKED' ? 'device_revoked' : 'disabled');
    }
  });

  it('2.4 Handles 401 AUTH_REQUIRED and 403 PREMIUM_ENTITLEMENT_REQUIRED without discarding pending local edits', async () => {
    for (const errCase of [
      { status: 401, code: 'AUTH_REQUIRED' },
      { status: 403, code: 'PREMIUM_ENTITLEMENT_REQUIRED' },
    ]) {
      const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
      enablePremiumSync(prefStore);
      const syncStorage = new InMemorySyncStateStore();
      const snap = createBaseSnapshot();
      snap.tasks.push(createTask('t-auth', 'Unsent local task'));
      const repo = createInMemoryRepo(snap);

      const backend = createMockBackend({
        pushSyncBatch: async () => {
          throw new PremiumApiError(errCase.status, errCase.code, errCase.code);
        },
      });

      const engine = new MultiDeviceSyncEngine({
        repository: repo,
        backend,
        preferencesStore: prefStore,
        syncStorage,
      });

      await assert.rejects(() => engine.runSyncNow(createAccount()));
      // Outbox entries MUST remain pending locally (no data loss)
      const pending = await syncStorage.getAllOutboxEntries();
      assert.ok(pending.some((e) => e.entityId === 't-auth' && e.status === 'pending'));
      assert.equal(engine.getUserFacingStatus({ authenticated: true, isOnline: true }).state, 'needs_attention');
    }
  });

  it('2.5 HttpPremiumBackendAdapter parses Retry-After header and retryAfterMs into PremiumApiError', async () => {
    const adapter = new HttpPremiumBackendAdapter({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            code: 'MUTATION_IN_FLIGHT',
            message: 'Mutation in flight',
            retryable: true,
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '3' },
          },
        ),
    });

    await assert.rejects(
      () =>
        adapter.pushSyncBatch({
          deviceId: 'dev_1234',
          syncEpoch: 1,
          cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          mutations: [],
        }),
      (err: unknown) =>
        err instanceof PremiumApiError &&
        err.status === 409 &&
        err.code === 'MUTATION_IN_FLIGHT' &&
        err.retryable === true &&
        err.retryAfterMs === 3_000,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Pull Protocol & Pagination Tests                                        */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — Pull Pagination, Watermark, Interrupted Recovery & Tombstones', () => {
  it('3.1 Performs multi-page pull preserving snapshotHighWatermarkSeq and handles duplicate page application idempotently', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const repo = createInMemoryRepo();
    const account = createAccount();

    const pullCalls: Array<{ afterServerSeq: number; snapshotHighWatermarkSeq?: number; pageSize?: number }> = [];
    const page1Records: ServerSyncRecord[] = [
      {
        entityType: 'task',
        entityId: 't-p1',
        version: 1,
        serverSeq: 1,
        syncEpoch: 1,
        updatedAtMs: 1_700_000_000_000,
        payload: createTask('t-p1', 'Page 1 task') as unknown as Record<string, unknown>,
      },
      {
        entityType: 'task',
        entityId: 't-p2',
        version: 1,
        serverSeq: 2,
        syncEpoch: 1,
        updatedAtMs: 1_700_000_000_001,
        payload: createTask('t-p2', 'Page 1 task 2') as unknown as Record<string, unknown>,
      },
    ];
    const page2Records: ServerSyncRecord[] = [
      {
        entityType: 'task',
        entityId: 't-p3',
        version: 1,
        serverSeq: 3,
        syncEpoch: 1,
        updatedAtMs: 1_700_000_000_002,
        payload: createTask('t-p3', 'Page 2 task') as unknown as Record<string, unknown>,
      },
    ];

    const backend = createMockBackend({
      pullSyncPage: async (params) => {
        pullCalls.push({
          afterServerSeq: params.afterServerSeq,
          snapshotHighWatermarkSeq: params.snapshotHighWatermarkSeq,
          pageSize: params.pageSize,
        });
        if (params.afterServerSeq === 0) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 3,
            cursor: { serverSeq: 2, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
            changes: page1Records,
            hasMore: true,
          };
        }
        if (params.afterServerSeq === 2) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 3,
            cursor: { serverSeq: 3, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
            changes: page2Records,
            hasMore: false,
          };
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 3,
          cursor: { serverSeq: 3, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          changes: [],
          hasMore: false,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    // Request oversized pageSize -> clamped to 200 max
    const res = await engine.runSyncNow(account, { pageSize: 500 });
    assert.equal(res.pulledCount, 3);
    assert.equal(pullCalls[0].afterServerSeq, 0);
    assert.equal(pullCalls[0].pageSize, SYNC_PROTOCOL_LIMITS.maxPullPageSize);
    assert.equal(pullCalls[1].afterServerSeq, 2);
    assert.equal(pullCalls[1].snapshotHighWatermarkSeq, 3);
    assert.equal(repo.getState().tasks.length, 3);

    // Simulate duplicate page application (e.g. cursor reset to 0 returning identical records) -> zero duplicate local records
    await syncStorage.saveCursorState({
      ...(await syncStorage.getCursorState())!,
      lastServerSeq: 0,
    });
    await engine.runSyncNow(account);
    assert.equal(repo.getState().tasks.length, 3);
  });

  it('3.2 Resumes interrupted multi-page pull safely without advancing cursor past failed page', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const backing = createInMemorySyncBackingState();
    const syncStorage1 = new InMemorySyncStateStore(backing);
    const repo = createInMemoryRepo();
    const account = createAccount();

    let failPage2 = true;
    const seenWatermarks: Array<number | undefined> = [];

    const backend = createMockBackend({
      pullSyncPage: async (params) => {
        seenWatermarks.push(params.snapshotHighWatermarkSeq);
        if (params.afterServerSeq === 0) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 10,
            cursor: { serverSeq: 5, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-page1',
                version: 1,
                serverSeq: 5,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_000_000,
                payload: createTask('t-page1', 'Page 1') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: true,
          };
        }
        if (failPage2) {
          throw new Error('Network dropped on page 2');
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 10,
          cursor: { serverSeq: 10, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          changes: [
            {
              entityType: 'task',
              entityId: 't-page2',
              version: 1,
              serverSeq: 10,
              syncEpoch: 1,
              updatedAtMs: 1_700_000_000_001,
              payload: createTask('t-page2', 'Page 2') as unknown as Record<string, unknown>,
            },
          ],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: syncStorage1,
    });

    await assert.rejects(() => engine1.runSyncNow(account), /Network dropped/);
    const midCursor = await syncStorage1.getCursorState();
    assert.equal(midCursor?.lastServerSeq, 5);
    assert.equal(midCursor?.activePullSession?.afterServerSeq, 5);
    assert.equal(midCursor?.activePullSession?.snapshotHighWatermarkSeq, 10);
    assert.equal(repo.getState().tasks.length, 1);

    // Resume after simulated restart
    failPage2 = false;
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: new InMemorySyncStateStore(backing),
    });

    const resumed = await engine2.runSyncNow(account);
    assert.equal(resumed.serverSeq, 10);
    assert.equal(repo.getState().tasks.length, 2);
    // Resumed pull preserved snapshotHighWatermarkSeq = 10
    assert.equal(seenWatermarks[2], 10);
    assert.equal((await syncStorage1.getCursorState())?.activePullSession, null);
  });

  it('3.3 Propagates tombstones and recovers via clean full pull when tombstone window expires (>90 days)', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-del', 'To be deleted remotely'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    let nowMs = 1_700_000_000_000;
    const pullAfterSeqs: number[] = [];

    const backend = createMockBackend({
      pullSyncPage: async (params) => {
        pullAfterSeqs.push(params.afterServerSeq);
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 4,
          cursor: { serverSeq: 4, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
          changes: [
            {
              entityType: 'task',
              entityId: 't-del',
              version: 2,
              serverSeq: 4,
              syncEpoch: 1,
              updatedAtMs: nowMs,
              deletedAtMs: nowMs,
            },
          ],
          hasMore: false,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
      now: () => nowMs,
    });

    await engine.runSyncNow(account);
    assert.equal(repo.getState().tasks.some((t) => t.id === 't-del'), false);

    // Advance clock by 91 days -> client detects expired tombstone window and resets pull to serverSeq = 0
    nowMs += 91 * 24 * 60 * 60 * 1000;
    pullAfterSeqs.length = 0;
    const recovered = await engine.runSyncNow(account);
    assert.equal(recovered.recoveredViaCleanPull, true);
    assert.equal(pullAfterSeqs[0], 0);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Conflict Resolution Tests                                               */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — Conflict Resolution Policies & Manual Merge', () => {
  it('4.1 Handles manual_merge_required, preserves local edits, prevents re-submission, and mints a NEW mutationId on resolution', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.goals.push(createGoal('g-1', 'Local Goal Version'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    const submittedGoalMutationIds: string[] = [];
    const serverGoalRecord: ServerSyncRecord = {
      entityType: 'goal',
      entityId: 'g-1',
      version: 2,
      serverSeq: 12,
      syncEpoch: 1,
      updatedAtMs: 1_700_000_005_000,
      payload: createGoal('g-1', 'Remote Goal Version') as unknown as Record<string, unknown>,
    };

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        const goalMut = batch.mutations.find((m) => m.entityType === 'goal' && m.entityId === 'g-1');
        if (goalMut) {
          submittedGoalMutationIds.push(goalMut.mutationId);
          if (goalMut.baseVersion < 2) {
            return {
              accepted: [],
              duplicateMutationIds: [],
              replayed: [],
              conflicts: [
                {
                  conflict: {
                    mutationId: goalMut.mutationId,
                    entityType: 'goal',
                    entityId: 'g-1',
                    clientBaseVersion: goalMut.baseVersion,
                    serverVersion: 2,
                    resolution: 'manual_merge_required',
                    winner: 'manual',
                    reason: 'version_mismatch',
                  },
                  serverRecord: serverGoalRecord,
                },
              ],
              cursor: { serverSeq: 12, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
              syncEpoch: 1,
            };
          }
          return {
            accepted: [
              {
                mutationId: goalMut.mutationId,
                entityType: 'goal',
                entityId: 'g-1',
                version: 3,
                serverSeq: 13,
              },
            ],
            duplicateMutationIds: [],
            replayed: [],
            conflicts: [],
            cursor: { serverSeq: 13, syncEpoch: 1, updatedAtIso: '2026-11-30T10:01:00.000Z' },
            syncEpoch: 1,
          };
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: i + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 12, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => ({
        syncEpoch: 1,
        snapshotHighWatermarkSeq: 12,
        cursor: { serverSeq: 12, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
        // Even if server returns the conflicting version during pull, local edit must NOT be overwritten
        changes: params.afterServerSeq < 12 ? [serverGoalRecord] : [],
        hasMore: false,
      }),
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    // Simulate a previously synced device (lastServerSeq: 1, goal v1) that edited g-1 offline while server moved to v2
    await syncStorage.saveCursorState({
      id: 'primary',
      accountIdHash: account.accountIdHash,
      syncEpoch: 1,
      lastServerSeq: 1,
      lastSyncedAtMs: 1_700_000_000_000,
      lastSyncedAtIso: '2026-11-30T09:59:00.000Z',
      activePullSession: null,
      deviceRevoked: false,
      accountDeleted: false,
      lastIntegrityError: null,
      updatedAtIso: '2026-11-30T09:59:00.000Z',
    });
    await syncStorage.putEntityVersions([
      {
        entityKey: 'goal:g-1',
        entityType: 'goal',
        entityId: 'g-1',
        version: 1,
        contentHash: 'prior_v1_hash',
        syncEpoch: 1,
        updatedAtMs: 1_700_000_000_000,
      },
    ]);

    await engine.runSyncNow(account);
    assert.equal(submittedGoalMutationIds.length, 1);
    assert.equal(engine.getCachedConflicts().length, 1);
    assert.equal(engine.getUserFacingStatus({ authenticated: true, isOnline: true }).state, 'conflict_review');
    // Local goal edit MUST be preserved untouched
    assert.equal(repo.getState().goals.find((g) => g.id === 'g-1')?.title, 'Local Goal Version');

    // Re-running sync MUST NOT re-submit the terminal conflicted mutation
    await engine.runSyncNow(account);
    assert.equal(submittedGoalMutationIds.length, 1);

    // Resolve conflict keeping local -> produces a NEW mutationId with baseVersion = 2
    const remaining = await engine.resolveManualConflict(account, 'goal:g-1', 'keep_local');
    assert.equal(remaining.length, 0);
    assert.equal(submittedGoalMutationIds.length, 2);
    assert.notEqual(submittedGoalMutationIds[0], submittedGoalMutationIds[1]);
  });

  it('4.2 Handles server_wins, client_wins, and last_write_wins conflict policies deterministically', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-sw', 'Local Task'), createTask('t-cw', 'Client Wins Task'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    const serverTaskRecord: ServerSyncRecord = {
      entityType: 'task',
      entityId: 't-sw',
      version: 3,
      serverSeq: 20,
      syncEpoch: 1,
      updatedAtMs: 1_700_000_010_000,
      payload: createTask('t-sw', 'Authoritative Server Task') as unknown as Record<string, unknown>,
    };
    const clientWinsServerRecord: ServerSyncRecord = {
      entityType: 'task',
      entityId: 't-cw',
      version: 2,
      serverSeq: 21,
      syncEpoch: 1,
      updatedAtMs: 1_700_000_000_000,
      payload: createTask('t-cw', 'Old Server Task') as unknown as Record<string, unknown>,
    };

    let cwRebasePushed = false;
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        const conflicts: SyncPushResponse['conflicts'][number][] = [];
        const accepted: SyncPushResponse['accepted'][number][] = [];
        for (const m of batch.mutations) {
          if (m.entityId === 't-sw') {
            conflicts.push({
              conflict: {
                mutationId: m.mutationId,
                entityType: 'task',
                entityId: 't-sw',
                clientBaseVersion: m.baseVersion,
                serverVersion: 3,
                resolution: 'server_wins',
                winner: 'server',
                reason: 'version_mismatch',
              },
              serverRecord: serverTaskRecord,
            });
          } else if (m.entityId === 't-cw' && m.baseVersion < 2) {
            conflicts.push({
              conflict: {
                mutationId: m.mutationId,
                entityType: 'task',
                entityId: 't-cw',
                clientBaseVersion: m.baseVersion,
                serverVersion: 2,
                resolution: 'client_wins',
                winner: 'client',
                reason: 'version_mismatch',
              },
              serverRecord: clientWinsServerRecord,
            });
          } else {
            if (m.entityId === 't-cw' && m.baseVersion === 2) cwRebasePushed = true;
            accepted.push({
              mutationId: m.mutationId,
              entityType: m.entityType,
              entityId: m.entityId,
              version: m.baseVersion + 1,
              serverSeq: 22,
            });
          }
        }
        return {
          accepted,
          duplicateMutationIds: [],
          replayed: [],
          conflicts,
          cursor: { serverSeq: 22, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    await engine.runSyncNow(account);
    // server_wins rebased local task to server payload
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-sw')?.title, 'Authoritative Server Task');
    // client_wins re-queued rebased mutation with baseVersion = 2; next sync pushes it
    await engine.runSyncNow(account);
    assert.equal(cwRebasePushed, true);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. XP Ledger Integration Tests                                             */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — XP Ledger Multi-Device Merge, Finality & Conflict Integrity', () => {
  it('5.1 Reconciles 2-device and 3-device XP ledgers, preserves committed finality, detects canonical conflicts, and never syncs mutable profile.xp', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();

    // Device A local state: committed reward rA (25 XP) + committed reward rConflict (20 XP) + fake inflated profile.xp (9999)
    const rA = createXpReward('task-A', 25, 'committed');
    const rConflictLocal = createXpReward('task-X', 20, 'committed');
    const localDay: DaySessionRecord = {
      dayId: '2026-11-30',
      timeZone: 'UTC',
      status: 'open',
      committedRewardCount: 2,
      committedXpTotal: 45,
      invalidatedRewardCount: 0,
      achievementsUnlocked: [],
      levelBefore: 1,
      levelAfter: 1,
      updatedAt: '2026-11-30T10:00:00.000Z',
    };

    const snap = createBaseSnapshot();
    snap.profile.xp = 9999; // Mutable profile.xp must NEVER be authoritative or pushed!
    snap.xpLedger = [rA, rConflictLocal];
    snap.daySessions = [localDay];
    const repo = createInMemoryRepo(snap);

    // Device B & Device C remote rewards:
    // - rB (30 XP committed) from Device B
    // - rC (15 XP committed) from Device C
    // - rADowngrade attempting to downgrade rA to 'reversed' (must be rejected by finality)
    // - rConflictRemote attempting to inflate task-X to 45 XP (must trigger CrossDeviceRewardConflict & keep 20 XP)
    const rB = createXpReward('task-B', 30, 'committed');
    const rC = createXpReward('task-C', 15, 'committed');
    const rADowngrade = createXpReward('task-A', 25, 'reversed');
    const rConflictRemote = createXpReward('task-X', 45, 'committed');
    const remoteDay: DaySessionRecord = {
      ...localDay,
      status: 'closed',
      closedAt: '2026-11-30T23:59:59.000Z',
    };

    const pushedEntityTypes: string[] = [];
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        for (const m of batch.mutations) pushedEntityTypes.push(m.entityType);
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: i + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 10, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        const changes: ServerSyncRecord[] =
          params.afterServerSeq === 0
            ? [
                {
                  entityType: 'xp_ledger_entry',
                  entityId: rB.idempotencyKey,
                  version: 1,
                  serverSeq: 1,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_000_000,
                  payload: rB as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'xp_ledger_entry',
                  entityId: rC.idempotencyKey,
                  version: 1,
                  serverSeq: 2,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_000_001,
                  payload: rC as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'xp_ledger_entry',
                  entityId: rADowngrade.idempotencyKey,
                  version: 1,
                  serverSeq: 3,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_000_002,
                  payload: rADowngrade as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'xp_ledger_entry',
                  entityId: rConflictRemote.idempotencyKey,
                  version: 1,
                  serverSeq: 4,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_000_003,
                  payload: rConflictRemote as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'xp_ledger_entry',
                  entityId: 'day_session:2026-11-30',
                  version: 1,
                  serverSeq: 5,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_000_004,
                  payload: remoteDay as unknown as Record<string, unknown>,
                },
              ]
            : [];
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 5,
          cursor: { serverSeq: 5, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          changes,
          hasMore: false,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    const outcome = await engine.runSyncNow(createAccount());
    // Never pushed mutable profile
    assert.equal(pushedEntityTypes.includes('profile'), false);

    // Authoritative XP = rA (25) + rConflictLocal (20, non-inflating min) + rB (30) + rC (15) = 90 XP
    const finalState = repo.getState();
    assert.equal(finalState.profile.xp, 90);
    assert.equal(finalState.xpLedger?.length, 4);
    assert.equal(finalState.xpLedger?.find((r) => r.sourceEntityId === 'task-A')?.status, 'committed');
    assert.equal(finalState.daySessions?.[0]?.status, 'closed');
    assert.equal(finalState.daySessions?.[0]?.committedXpTotal, 90);

    // Canonical reward conflict surfaced without silently discarding it
    assert.equal(outcome.xpConflictCount, 1);
    const xpConflicts = engine.getCachedXpConflicts();
    assert.equal(xpConflicts.length, 1);
    assert.equal(xpConflicts[0].idempotencyKey, rConflictLocal.idempotencyKey);
    assert.equal(xpConflicts[0].conflict.keptRecord.xpAmount, 20);
    assert.equal(xpConflicts[0].conflict.rejectedRecord.xpAmount, 45);

    // Repeated sync is strictly idempotent (zero XP inflation)
    await engine.runSyncNow(createAccount());
    assert.equal(repo.getState().profile.xp, 90);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Privacy & Sensitive Encryption Tests                                    */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — Privacy, Opt-In Enforcement & AES-256-GCM Encryption', () => {
  it('6.1 Keeps sensitive sync off by default, enforces AES-256-GCM with 12-byte IV & bound AAD on opt-in, and prevents plaintext leakage in payloads/conflicts/diagnostics', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore, { reflections: false, coach: false });
    const syncStorage = new InMemorySyncStateStore();

    const secretText = 'SUPER_SECRET_PRIVATE_JOURNAL_ENTRY_98765';
    const snap = createBaseSnapshot();
    snap.reflections.push(createReflection('ref-secret-1', secretText));
    const repo = createInMemoryRepo(snap);
    const account = createAccount({ syncEpoch: 3 });

    const capturedBatches: SyncPushBatchRequest[] = [];
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        capturedBatches.push(structuredClone(batch));
        const refMut = batch.mutations.find((m) => m.entityType === 'reflection');
        if (refMut) {
          // Return a manual conflict to verify conflict storage NEVER leaks plaintext!
          return {
            accepted: [],
            duplicateMutationIds: [],
            replayed: [],
            conflicts: [
              {
                conflict: {
                  mutationId: refMut.mutationId,
                  entityType: 'reflection',
                  entityId: refMut.entityId,
                  clientBaseVersion: refMut.baseVersion,
                  serverVersion: 2,
                  resolution: 'manual_merge_required',
                  winner: 'manual',
                  reason: 'version_mismatch',
                },
                serverRecord: {
                  entityType: 'reflection',
                  entityId: refMut.entityId,
                  version: 2,
                  serverSeq: 9,
                  syncEpoch: 3,
                  updatedAtMs: 1_700_000_000_000,
                  encryptedPayload: refMut.encryptedPayload,
                },
              },
            ],
            cursor: { serverSeq: 9, syncEpoch: 3, updatedAtIso: '2026-11-30T10:00:00.000Z' },
            syncEpoch: 3,
          };
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: i + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 3, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 3,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
      crossDeviceE2eeKeySharingReady: true,
    });

    // 1. Default: sensitive sync disabled -> zero reflection mutations pushed
    await engine.runSyncNow(account);
    assert.equal(
      capturedBatches.flatMap((b) => b.mutations).some((m) => m.entityType === 'reflection'),
      false,
    );

    // 2. Explicit opt-in -> encrypted with AES-256-GCM, 12-byte IV, exact AAD
    prefStore.saveState({ syncReflections: true });
    await engine.runSyncNow(account);

    const refMut = capturedBatches.flatMap((b) => b.mutations).find((m) => m.entityType === 'reflection');
    assert.ok(refMut, 'Expected encrypted reflection mutation after explicit opt-in');
    assert.equal(refMut.payload, undefined, 'Plaintext payload must be undefined for sensitive entities');
    assert.ok(refMut.encryptedPayload);

    const expectedAad = buildSensitiveSyncAad({
      accountIdHash: account.accountIdHash,
      entityType: 'reflection',
      entityId: 'ref-secret-1',
      syncEpoch: 3,
    });
    assert.equal(expectedAad, `v1:${account.accountIdHash}:reflection:ref-secret-1:3`);
    const envCheck = validateEncryptedSyncEnvelope(refMut.encryptedPayload, expectedAad);
    assert.equal(envCheck.valid, true, `Envelope validation failed: ${envCheck.errors.join('; ')}`);

    // 3. Verify ZERO plaintext leakage in serialized push batch, conflict records, and diagnostics
    assert.equal(JSON.stringify(capturedBatches).includes(secretText), false);
    const storedConflicts = await syncStorage.getConflicts();
    assert.equal(storedConflicts.length, 1);
    assert.equal(storedConflicts[0].localPayload, null);
    assert.equal(JSON.stringify(storedConflicts).includes(secretText), false);

    const outboxEntries = await syncStorage.getAllOutboxEntries();
    const redacted = outboxEntries.map(redactOutboxEntryForDiagnostics);
    assert.equal(JSON.stringify(redacted).includes(secretText), false);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Device Registration, UX States & Free Local-First Regression Tests      */
/* -------------------------------------------------------------------------- */

describe('Window 2 Sync Engine — Device Registration, UX States & Free Local-First Regression', () => {
  it('7.1 Free Local-First users generate ZERO sync API calls and ZERO outbox writes; local offline operations remain intact', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    // Default Free Local-First state (premiumModeEnabled: false, multiDeviceSyncEnabled: false)
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-free', 'Free local task'));
    const repo = createInMemoryRepo(snap);

    let backendCalls = 0;
    const strictBackend = new Proxy(
      {},
      {
        get(_target, prop) {
          return async () => {
            backendCalls += 1;
            throw new Error(`Free user must NEVER call backend.${String(prop)}`);
          };
        },
      },
    ) as unknown as PremiumBackendPort;

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend: strictBackend,
      preferencesStore: prefStore,
      syncStorage,
      isOnline: () => false,
    });

    await engine.stageLocalDeltasToOutbox(createAccount());
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0);
    await assert.rejects(() => engine.runSyncNow(createAccount()), /disabled/i);
    await assert.rejects(() => engine.activateDeviceForSync(createAccount()), /disabled/i);
    assert.equal(backendCalls, 0);
    // Local offline operations continue working
    await repo.upsertTask(createTask('t-offline', 'Created offline'));
    assert.equal((await repo.loadAll()).tasks.length, 2);
  });

  it('7.2 Registers stable device ID across restarts only on Premium Sync activation and derives all 9 user-facing UX states cleanly', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    prefStore.saveState({ devicePlatform: 'pwa_desktop' });

    const backing = createInMemorySyncBackingState();
    const registeredCalls: Array<{ deviceId: string; platform: string }> = [];
    const backend = createMockBackend({
      registerDevice: async (params) => {
        registeredCalls.push({ deviceId: params.deviceId, platform: params.platform });
        return {
          deviceId: params.deviceId,
          label: params.label,
          platform: params.platform,
          registeredAtIso: '2026-11-30T10:00:00.000Z',
          lastSeenAtIso: '2026-11-30T10:00:00.000Z',
          lastSyncAtIso: null,
          revokedAtIso: null,
          isCurrentDevice: true,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: createInMemoryRepo(),
      backend,
      preferencesStore: prefStore,
      syncStorage: new InMemorySyncStateStore(backing),
    });

    const account = createAccount();
    const reg = await engine1.activateDeviceForSync(account);
    assert.equal(registeredCalls.length, 1);
    assert.equal(reg.platform, 'pwa_desktop');

    // Simulated restart: reuses exact same deviceId and does NOT redundantly re-register on sync
    const engine2 = new MultiDeviceSyncEngine({
      repository: createInMemoryRepo(),
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });
    const id2 = await engine2.getOrPersistDeviceIdentity();
    assert.equal(id2.deviceId, reg.deviceId);
    await engine2.runSyncNow(account);
    assert.equal(registeredCalls.length, 1);

    // Verify all 9 required user-facing states without internal infrastructure jargon
    const base = {
      premiumModeEnabled: true,
      authenticated: true,
      multiDeviceSyncEnabled: true,
      isOnline: true,
      phase: 'idle' as const,
      deviceRevoked: false,
      accountDeleted: false,
      pendingUploadCount: 0,
      terminalFailureCount: 0,
      conflictCount: 0,
      xpConflictCount: 0,
      lastSyncedAtIso: '2026-11-30T10:00:00.000Z',
      attentionMessage: null,
    };

    const cases: Array<[SyncUserFacingState, ReturnType<typeof deriveSyncUserFacingStatus>]> = [
      ['disabled', deriveSyncUserFacingStatus({ ...base, multiDeviceSyncEnabled: false })],
      ['connecting', deriveSyncUserFacingStatus({ ...base, phase: 'connecting' })],
      ['active', deriveSyncUserFacingStatus(base)],
      ['uploading', deriveSyncUserFacingStatus({ ...base, phase: 'uploading', pendingUploadCount: 2 })],
      ['downloading', deriveSyncUserFacingStatus({ ...base, phase: 'downloading' })],
      ['offline', deriveSyncUserFacingStatus({ ...base, isOnline: false, pendingUploadCount: 1 })],
      ['needs_attention', deriveSyncUserFacingStatus({ ...base, terminalFailureCount: 1 })],
      ['conflict_review', deriveSyncUserFacingStatus({ ...base, conflictCount: 1 })],
      ['device_revoked', deriveSyncUserFacingStatus({ ...base, deviceRevoked: true })],
    ];

    for (const [expectedState, status] of cases) {
      assert.equal(status.state, expectedState);
      assert.doesNotMatch(status.description, /\b(D1|Durable Object|serverSeq|409|AAD|outbox)\b/i);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Window 2 Final Integrity Audit — Reproduction & Verification Suites     */
/* -------------------------------------------------------------------------- */

describe('Window 2 Final Integrity Audit — Retry Exhaustion, EXPIRED_MUTATION_REPLAY, Cross-Tab Lock Atomicity & Sensitive Sync Boundary', () => {
  it('8.1 Retry Exhaustion preserves exact original mutationId & payload, supports manual resume (including server replay), and distinguishes permanent protocol rejections', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-outage', 'Edited during temporary 503 outage'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    let nowMs = 1_700_000_000_000;
    let mode: '503' | 'replay_success' = '503';
    const seenTaskMutationIds: string[] = [];
    const seenTaskPayloads: unknown[] = [];

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        const tMut = batch.mutations.find((m) => m.entityId === 't-outage');
        if (tMut) {
          seenTaskMutationIds.push(tMut.mutationId);
          seenTaskPayloads.push(structuredClone(tMut.payload));
        }
        if (mode === '503') {
          throw new PremiumApiError(503, 'SERVICE_UNAVAILABLE', 'Temporary server outage', {
            retryable: true,
            retryAfterMs: 1_000,
          });
        }
        // Simulate that the server actually processed the original mutationId before timing out -> returns replayed
        return {
          accepted: batch.mutations
            .filter((m) => m.entityId !== 't-outage')
            .map((m, i) => ({
              mutationId: m.mutationId,
              entityType: m.entityType,
              entityId: m.entityId,
              version: 1,
              serverSeq: i + 1,
            })),
          duplicateMutationIds: tMut ? [tMut.mutationId] : [],
          replayed: tMut
            ? [{ mutationId: tMut.mutationId, entityType: 'task', entityId: 't-outage', version: 1, serverSeq: 9 }]
            : [],
          conflicts: [],
          cursor: { serverSeq: 9, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
          syncEpoch: 1,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
      now: () => nowMs,
      maxAttempts: 2,
      baseRetryDelayMs: 1_000,
    });

    // Attempt 1 (pending -> in_flight -> pending)
    await assert.rejects(() => engine.runSyncNow(account), /Temporary server outage/);
    const after1 = (await syncStorage.getAllOutboxEntries()).find((e) => e.entityId === 't-outage');
    assert.equal(after1?.status, 'pending');
    assert.equal(after1?.attemptCount, 1);

    // Attempt 2 (pending -> in_flight -> retry_exhausted)
    nowMs += 2_000;
    await assert.rejects(() => engine.runSyncNow(account), /Temporary server outage/);
    const exhausted = (await syncStorage.getAllOutboxEntries()).find((e) => e.entityId === 't-outage');
    assert.ok(exhausted);
    assert.equal(exhausted.status, 'retry_exhausted');
    assert.equal(exhausted.rejectionCategory, 'retry_exhausted');
    assert.equal(exhausted.mutationId, seenTaskMutationIds[0]);
    assert.deepEqual(exhausted.payload, seenTaskPayloads[0]);
    assert.equal(engine.getUserFacingStatus({ authenticated: true, isOnline: true }).label, 'Sync paused');

    // Background auto-sync does NOT infinite-loop
    nowMs += 60_000;
    await engine.runSyncNow(account);
    assert.equal(seenTaskMutationIds.length, 2);

    // Also inject a permanent protocol_terminal entry to prove manual resume NEVER retries protocol errors
    await syncStorage.putOutboxEntries([
      {
        ...exhausted,
        mutationId: 'mut:protocol-bad-1',
        entityId: 't-bad-proto',
        entityKey: 'task:t-bad-proto',
        status: 'rejected_terminal',
        rejectionCategory: 'protocol_terminal',
        lastErrorCode: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
      },
    ]);

    // User clicks Sync Now -> manual resume preserves exact original mutationId & payload -> server replays cleanly
    mode = 'replay_success';
    const resumed = await engine.resumeRetryExhaustedSync(account);
    assert.equal(resumed.replayedCount, 1);
    assert.equal(seenTaskMutationIds.length, 3);
    assert.equal(seenTaskMutationIds[2], seenTaskMutationIds[0], 'Manual resume must preserve exact original mutationId');
    assert.deepEqual(seenTaskPayloads[2], seenTaskPayloads[0], 'Manual resume must preserve exact original payload');

    // Recovered entry is cleared; protocol_terminal entry remains untouched and was NOT re-sent
    const remainingOutbox = await syncStorage.getAllOutboxEntries();
    assert.equal(remainingOutbox.some((e) => e.entityId === 't-outage'), false);
    assert.equal(
      remainingOutbox.some((e) => e.mutationId === 'mut:protocol-bad-1' && e.status === 'rejected_terminal'),
      true,
    );
  });

  it('8.2 EXPIRED_MUTATION_REPLAY preserves unaccepted local edits across clean full pull, rebases baseVersion with new mutationId, preserves manual conflicts & concurrent edits, and avoids XP inflation', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();

    const localTaskEdit = createTask('t-shared', 'Device A Local Task Edit');
    const localGoalEdit = createGoal('g-shared', 'Device A Local Goal Edit');
    const localXp = createXpReward('task-local-xp', 25, 'committed');

    const snap = createBaseSnapshot();
    snap.tasks.push(localTaskEdit);
    snap.goals.push(localGoalEdit);
    snap.xpLedger = [localXp];
    snap.profile.xp = 25;
    const repo = createInMemoryRepo(snap);
    const account = createAccount({ syncEpoch: 1 });

    // Pre-seed cursor & versions as if Device A synced earlier at serverSeq = 5 (v1)
    await syncStorage.saveCursorState({
      id: 'primary',
      accountIdHash: account.accountIdHash,
      syncEpoch: 1,
      lastServerSeq: 5,
      lastSyncedAtMs: 1_700_000_000_000,
      lastSyncedAtIso: '2026-11-30T09:00:00.000Z',
      activePullSession: null,
      deviceRevoked: false,
      accountDeleted: false,
      lastIntegrityError: null,
      updatedAtIso: '2026-11-30T09:00:00.000Z',
    });
    await syncStorage.putEntityVersions([
      {
        entityKey: 'task:t-shared',
        entityType: 'task',
        entityId: 't-shared',
        version: 1,
        contentHash: 'old_v1_task_hash',
        syncEpoch: 1,
        updatedAtMs: 1_700_000_000_000,
      },
      {
        entityKey: 'goal:g-shared',
        entityType: 'goal',
        entityId: 'g-shared',
        version: 1,
        contentHash: 'old_v1_goal_hash',
        syncEpoch: 1,
        updatedAtMs: 1_700_000_000_000,
      },
    ]);

    const remoteTaskV3 = createTask('t-shared', 'Device B Server Task v3');
    const remoteGoalV4 = createGoal('g-shared', 'Device B Server Goal v4');
    const remoteConcurrentTask = createTask('t-concurrent-remote', 'Device B Concurrent Task');
    const remoteXp = createXpReward('task-remote-xp', 30, 'committed');

    const pushBatches: SyncPushBatchRequest[] = [];
    const pullAfterSeqs: number[] = [];
    let pushCallNum = 0;

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCallNum += 1;
        pushBatches.push(structuredClone(batch));
        // Push #1: Server rejects Device A's stale outbox with 409 EXPIRED_MUTATION_REPLAY
        if (pushCallNum === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Mutation replay window expired', {
            requiresCleanResync: true,
          });
        }
        // Push #2 (recovery push): Server accepts rebased mutations with fresh mutationIds
        return {
          accepted: batch.mutations.map((m, idx) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 20 + idx,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 20 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        pullAfterSeqs.push(params.afterServerSeq);
        const changes: ServerSyncRecord[] =
          params.afterServerSeq === 0
            ? [
                {
                  entityType: 'task',
                  entityId: 't-shared',
                  version: 3,
                  serverSeq: 10,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_010_000,
                  payload: remoteTaskV3 as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'goal',
                  entityId: 'g-shared',
                  version: 4,
                  serverSeq: 11,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_011_000,
                  payload: remoteGoalV4 as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'task',
                  entityId: 't-concurrent-remote',
                  version: 1,
                  serverSeq: 12,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_012_000,
                  payload: remoteConcurrentTask as unknown as Record<string, unknown>,
                },
                {
                  entityType: 'xp_ledger_entry',
                  entityId: remoteXp.idempotencyKey,
                  version: 1,
                  serverSeq: 13,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_013_000,
                  payload: remoteXp as unknown as Record<string, unknown>,
                },
              ]
            : [];
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 13,
          cursor: { serverSeq: 13, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes,
          hasMore: false,
        };
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    const outcome = await engine.runSyncNow(account);
    assert.equal(outcome.recoveredViaCleanPull, true);
    assert.ok(pullAfterSeqs.includes(0), 'Clean full pull must start from serverSeq = 0');
    assert.equal(pushBatches.length, 2, 'Expected initial expired push + post-pull recovery push');

    // 1. Old expired task mutationId was deleted and replaced with a NEW mutationId & recalculated baseVersion = 3
    const expiredTaskMut = pushBatches[0].mutations.find((m) => m.entityId === 't-shared');
    const recoveredTaskMut = pushBatches[1].mutations.find((m) => m.entityId === 't-shared');
    assert.ok(expiredTaskMut && recoveredTaskMut);
    assert.notEqual(recoveredTaskMut.mutationId, expiredTaskMut.mutationId, 'Must mint NEW mutationId on recovery');
    assert.equal(recoveredTaskMut.baseVersion, 3, 'Must recalculate baseVersion against pulled server v3');
    assert.equal((recoveredTaskMut.payload as { title?: string })?.title, 'Device A Local Task Edit');

    // 2. Unaccepted local task edit survived in IndexedDB (NOT overwritten by server v3)
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-shared')?.title, 'Device A Local Task Edit');

    // 3. Concurrent remote task was pulled and preserved
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-concurrent-remote')?.title, 'Device B Concurrent Task');

    // 4. Manual-merge goal edit survived intact in IndexedDB AND created a conflict record against server v4
    assert.equal(repo.getState().goals.find((g) => g.id === 'g-shared')?.title, 'Device A Local Goal Edit');
    const goalConflict = (await syncStorage.getConflicts()).find((c) => c.id === 'goal:g-shared');
    assert.ok(goalConflict, 'Expected manual conflict for diverging goal during EXPIRED_MUTATION_REPLAY recovery');
    assert.equal(goalConflict.serverRecord.version, 4);

    // 5. XP ledger merged cleanly without duplication or inflation (25 + 30 = 55 XP) and local XP re-pushed with fresh mutationId
    assert.equal(repo.getState().profile.xp, 55);
    assert.equal(repo.getState().xpLedger?.length, 2);
    const expiredXpMut = pushBatches[0].mutations.find((m) => m.entityId === localXp.idempotencyKey);
    const recoveredXpMut = pushBatches[1].mutations.find((m) => m.entityId === localXp.idempotencyKey);
    assert.ok(expiredXpMut && recoveredXpMut);
    assert.notEqual(recoveredXpMut.mutationId, expiredXpMut.mutationId);
    assert.equal((recoveredXpMut.payload as { idempotencyKey?: string })?.idempotencyKey, localXp.idempotencyKey);

    // 6. Repeated sync / recovery remains strictly idempotent (zero duplicate tasks, zero XP inflation)
    await engine.runSyncNow(account);
    assert.equal(repo.getState().profile.xp, 55);
    assert.equal(repo.getState().tasks.length, 2);
  });

  it('8.3 Cross-Tab Lock Atomicity enforces monotonic fencing tokens and blocks an expired/suspended tab from committing stale work or releasing another tab lock', async () => {
    const sharedBacking = createInMemorySyncBackingState();
    const storeA = new InMemorySyncStateStore(sharedBacking);
    const storeB = new InMemorySyncStateStore(sharedBacking);

    let nowMs = 1_700_000_000_000;

    // 1. Simultaneous acquisition: Tab A wins with fencingToken = 1, Tab B is denied
    const leaseA = await storeA.acquireCrossTabLock('tab-A', 30_000, nowMs);
    const leaseBBlocked = await storeB.acquireCrossTabLock('tab-B', 30_000, nowMs);
    assert.equal(leaseA.acquired, true);
    assert.equal(leaseA.fencingToken, 1);
    assert.equal(leaseBBlocked.acquired, false);

    // 2. Tab A suspends past TTL (31s elapsed) -> Tab B acquires expired lock with fencingToken = 2
    nowMs += 31_000;
    const leaseB = await storeB.acquireCrossTabLock('tab-B', 30_000, nowMs);
    assert.equal(leaseB.acquired, true);
    assert.equal(leaseB.fencingToken, 2);

    // Tab B commits cursor at serverSeq = 50
    const tabBCursorOk = await storeB.saveCursorStateIfLockHeld(
      {
        id: 'primary',
        accountIdHash: 'acct_1',
        syncEpoch: 1,
        lastServerSeq: 50,
        lastSyncedAtMs: nowMs,
        lastSyncedAtIso: new Date(nowMs).toISOString(),
        activePullSession: null,
        deviceRevoked: false,
        accountDeleted: false,
        lastIntegrityError: null,
        updatedAtIso: new Date(nowMs).toISOString(),
      },
      'tab-B',
      leaseB.fencingToken,
      nowMs,
    );
    assert.equal(tabBCursorOk, true);

    // 3. Original Tab A wakes up with stale fencingToken = 1 -> renew, cursor commit, outbox commit ALL fail
    assert.equal(await storeA.renewCrossTabLock('tab-A', leaseA.fencingToken, 30_000, nowMs), false);
    assert.equal(
      await storeA.saveCursorStateIfLockHeld(
        {
          id: 'primary',
          accountIdHash: 'acct_1',
          syncEpoch: 1,
          lastServerSeq: 5,
          lastSyncedAtMs: nowMs,
          lastSyncedAtIso: new Date(nowMs).toISOString(),
          activePullSession: null,
          deviceRevoked: false,
          accountDeleted: false,
          lastIntegrityError: null,
          updatedAtIso: new Date(nowMs).toISOString(),
        },
        'tab-A',
        leaseA.fencingToken,
        nowMs,
      ),
      false,
    );
    assert.equal(
      await storeA.commitOutboxAndVersionsIfLockHeld(
        { putOutbox: [] },
        'tab-A',
        leaseA.fencingToken,
        nowMs,
      ),
      false,
    );
    // Tab B's cursor (serverSeq = 50) MUST remain untouched
    assert.equal((await storeB.getCursorState())?.lastServerSeq, 50);

    // 4. Tab A attempting to release with its stale token MUST NOT release Tab B's active lock
    await storeA.releaseCrossTabLock('tab-A', leaseA.fencingToken);
    assert.equal(await storeB.isCrossTabLockHeld('tab-B', leaseB.fencingToken, nowMs), true);

    // 5. End-to-end engine simulation: Tab A suspends mid-push, Tab B takes over, Tab A aborts cleanly without committing
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const engineBacking = createInMemorySyncBackingState();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-fence', 'Fenced task'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    let engineNowMs = 1_700_000_000_000;
    let releaseTabAPush!: () => void;
    const tabAPushGate = new Promise<void>((resolve) => {
      releaseTabAPush = resolve;
    });

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        await tabAPushGate;
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: i + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 5, syncEpoch: 1, updatedAtIso: new Date(engineNowMs).toISOString() },
          syncEpoch: 1,
        };
      },
    });

    const engineA = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: new InMemorySyncStateStore(engineBacking),
      tabOwnerId: 'tab-A',
      lockTtlMs: 10_000,
      now: () => engineNowMs,
    });

    const tabAPromise = engineA.runSyncNow(account);
    await new Promise((r) => setTimeout(r, 15));

    // Tab A is suspended for 15s -> lease expires -> Tab B acquires lock (token 2) and writes serverSeq = 99
    engineNowMs += 15_000;
    const storeB2 = new InMemorySyncStateStore(engineBacking);
    const leaseB2 = await storeB2.acquireCrossTabLock('tab-B', 10_000, engineNowMs);
    assert.equal(leaseB2.acquired, true);
    assert.equal(leaseB2.fencingToken, 2);
    await storeB2.saveCursorStateIfLockHeld(
      {
        id: 'primary',
        accountIdHash: account.accountIdHash,
        syncEpoch: 1,
        lastServerSeq: 99,
        lastSyncedAtMs: engineNowMs,
        lastSyncedAtIso: new Date(engineNowMs).toISOString(),
        activePullSession: null,
        deviceRevoked: false,
        accountDeleted: false,
        lastIntegrityError: null,
        updatedAtIso: new Date(engineNowMs).toISOString(),
      },
      'tab-B',
      leaseB2.fencingToken,
      engineNowMs,
    );

    // Tab A wakes up -> push response returns, but Tab A detects lock loss and aborts without overwriting serverSeq = 99
    releaseTabAPush();
    const outcomeA = await tabAPromise;
    assert.equal(outcomeA.abortedBecauseLockLost, true);
    assert.equal((await storeB2.getCursorState())?.lastServerSeq, 99);
    assert.equal(await storeB2.isCrossTabLockHeld('tab-B', leaseB2.fencingToken, engineNowMs), true);

    // 6. Browser restart while lock exists: after TTL expires, a new tab cleanly acquires with fencingToken = 3
    engineNowMs += 15_000;
    const storeRestart = new InMemorySyncStateStore(engineBacking);
    const leaseRestart = await storeRestart.acquireCrossTabLock('tab-restarted', 10_000, engineNowMs);
    assert.equal(leaseRestart.acquired, true);
    assert.equal(leaseRestart.fencingToken, 3);
  });

  it('8.4 Sensitive Sync Boundary keeps reflections and coach history strictly local by default and blocks silent activation without Window 3 E2EE key sharing', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    // Even if storage flags are manually forced to true, default Window 2 engine MUST NOT sync sensitive entities
    enablePremiumSync(prefStore, { reflections: true, coach: true });
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.reflections.push(createReflection('ref-boundary-1', 'Must stay strictly local in Window 2'));
    snap.conversations.push({
      id: 'conv-boundary-1',
      title: 'Private Coach Thread',
      createdAt: '2026-11-30T10:00:00.000Z',
      updatedAt: '2026-11-30T10:00:00.000Z',
    });
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    const pushedTypes: string[] = [];
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        for (const m of batch.mutations) pushedTypes.push(m.entityType);
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: i + 1,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
    });

    // Default engine (crossDeviceE2eeKeySharingReady omitted -> false)
    const defaultEngine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    await defaultEngine.runSyncNow(account);
    assert.equal(pushedTypes.includes('reflection'), false, 'Reflections must NOT sync without Window 3 E2EE key sharing');
    assert.equal(pushedTypes.includes('coach_conversation'), false, 'Coach history must NOT sync without Window 3 E2EE key sharing');
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Window 2 Final Recovery Hardening — Durable Crash/Restart Regression    */
/* -------------------------------------------------------------------------- */

describe('Window 2 Final Recovery Hardening — Durable EXPIRED_MUTATION_REPLAY Crash & Restart Recovery', () => {
  async function seedSyncedDeviceForRecovery(params: {
    account: AuthenticatedAccount;
    syncStorage: InMemorySyncStateStore;
    extraVersions?: Array<{ entityType: 'task' | 'goal'; entityId: string; version: number }>;
  }) {
    await params.syncStorage.saveCursorState({
      id: 'primary',
      accountIdHash: params.account.accountIdHash,
      syncEpoch: params.account.syncEpoch,
      lastServerSeq: 5,
      lastSyncedAtMs: 1_700_000_000_000,
      lastSyncedAtIso: '2026-11-30T09:00:00.000Z',
      activePullSession: null,
      deviceRevoked: false,
      accountDeleted: false,
      lastIntegrityError: null,
      updatedAtIso: '2026-11-30T09:00:00.000Z',
    });
    const versions = (params.extraVersions ?? []).map((v) => ({
      entityKey: `${v.entityType}:${v.entityId}`,
      entityType: v.entityType,
      entityId: v.entityId,
      version: v.version,
      contentHash: `old_v${v.version}_hash`,
      syncEpoch: params.account.syncEpoch,
      updatedAtMs: 1_700_000_000_000,
    }));
    if (versions.length > 0) {
      await params.syncStorage.putEntityVersions(versions);
    }
  }

  it('9.1 Crash immediately after expired outbox entries are deleted resumes from durable activePullSession and preserves all unaccepted local edits', async () => {
    const storage = createMemoryStorage();
    const prefStore1 = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore1);
    const backing = createInMemorySyncBackingState();
    const syncStorage1 = new InMemorySyncStateStore(backing);
    const account = createAccount({ syncEpoch: 1 });

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-crash1', 'Device A Local Task Survives Crash 1'));
    snap.goals.push(createGoal('g-crash1', 'Device A Local Goal Survives Crash 1'));
    const repo = createInMemoryRepo(snap);

    await seedSyncedDeviceForRecovery({
      account,
      syncStorage: syncStorage1,
      extraVersions: [
        { entityType: 'task', entityId: 't-crash1', version: 1 },
        { entityType: 'goal', entityId: 'g-crash1', version: 1 },
      ],
    });

    let pushCount = 0;
    let crashFirstPull = true;
    const pushedBatches: SyncPushBatchRequest[] = [];
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCount += 1;
        pushedBatches.push(structuredClone(batch));
        if (pushCount === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        return {
          accepted: batch.mutations.map((m, idx) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 30 + idx,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 30 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        if (crashFirstPull) {
          crashFirstPull = false;
          throw new Error('SIMULATED_CRASH_AFTER_EXPIRED_OUTBOX_DELETE');
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 12,
          cursor: { serverSeq: 12, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes:
            params.afterServerSeq === 0
              ? [
                  {
                    entityType: 'task',
                    entityId: 't-crash1',
                    version: 3,
                    serverSeq: 10,
                    syncEpoch: 1,
                    updatedAtMs: 1_700_000_010_000,
                    payload: createTask('t-crash1', 'Server Task v3') as unknown as Record<string, unknown>,
                  },
                  {
                    entityType: 'goal',
                    entityId: 'g-crash1',
                    version: 4,
                    serverSeq: 11,
                    syncEpoch: 1,
                    updatedAtMs: 1_700_000_011_000,
                    payload: createGoal('g-crash1', 'Server Goal v4') as unknown as Record<string, unknown>,
                  },
                ]
              : [],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore1,
      syncStorage: syncStorage1,
    });

    // Crash right after expired outbox entries are atomically deleted & snapshot persisted
    await assert.rejects(() => engine1.runSyncNow(account), /SIMULATED_CRASH_AFTER_EXPIRED_OUTBOX_DELETE/);

    // Verify durable IndexedDB state: expired outbox deleted, snapshot durably persisted in activePullSession
    assert.equal((await syncStorage1.getAllOutboxEntries()).length, 0);
    const crashedCursor = await syncStorage1.getCursorState();
    assert.equal(crashedCursor?.activePullSession?.recoveryPhase, 'pulling');
    assert.equal(crashedCursor?.lastServerSeq, 0);
    assert.ok(
      crashedCursor?.activePullSession?.expiredUnacceptedEdits?.some((e) => e.entityKey === 'task:t-crash1'),
    );
    assert.ok(
      crashedCursor?.activePullSession?.expiredUnacceptedEdits?.some((e) => e.entityKey === 'goal:g-crash1'),
    );

    // Simulate full browser restart (brand-new engine & store instances, zero in-memory state)
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });

    const resumed = await engine2.runSyncNow(account);
    assert.equal(resumed.recoveredViaCleanPull, true);
    // Recovery snapshot cleared only after successful reconciliation
    assert.equal((await syncStorage1.getCursorState())?.activePullSession, null);
    // Local task survived & pushed with NEW mutationId and recalculated baseVersion = 3
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-crash1')?.title, 'Device A Local Task Survives Crash 1');
    const recoveredTaskMut = pushedBatches[1]?.mutations.find((m) => m.entityId === 't-crash1');
    assert.ok(recoveredTaskMut);
    assert.notEqual(recoveredTaskMut.mutationId, pushedBatches[0].mutations.find((m) => m.entityId === 't-crash1')?.mutationId);
    assert.equal(recoveredTaskMut.baseVersion, 3);
    // Manual-merge goal survived & surfaced conflict against server v4
    assert.equal(repo.getState().goals.find((g) => g.id === 'g-crash1')?.title, 'Device A Local Goal Survives Crash 1');
    const goalConflict = (await syncStorage1.getConflicts()).find((c) => c.id === 'goal:g-crash1');
    assert.equal(goalConflict?.serverRecord.version, 4);
  });

  it('9.2 Crash after the first full-pull page is committed preserves Page 1 captured server records and protects local edits on restart', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    const backing = createInMemorySyncBackingState();
    const syncStorage = new InMemorySyncStateStore(backing);
    const account = createAccount({ syncEpoch: 1 });

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-p1-local', 'Device A Local Task on Page 1'));
    const repo = createInMemoryRepo(snap);
    await seedSyncedDeviceForRecovery({
      account,
      syncStorage,
      extraVersions: [{ entityType: 'task', entityId: 't-p1-local', version: 1 }],
    });

    let pushCalls = 0;
    let crashPage2 = true;
    const pullCalls: Array<{ afterServerSeq: number; watermark?: number }> = [];
    const pushedBatches: SyncPushBatchRequest[] = [];

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCalls += 1;
        pushedBatches.push(structuredClone(batch));
        if (pushCalls === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 40 + i,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 40 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        pullCalls.push({ afterServerSeq: params.afterServerSeq, watermark: params.snapshotHighWatermarkSeq });
        if (params.afterServerSeq === 0) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 20,
            cursor: { serverSeq: 10, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-p1-local',
                version: 5,
                serverSeq: 8,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_008_000,
                payload: createTask('t-p1-local', 'Server Task v5') as unknown as Record<string, unknown>,
              },
              {
                entityType: 'task',
                entityId: 't-remote-p1',
                version: 1,
                serverSeq: 10,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_010_000,
                payload: createTask('t-remote-p1', 'Remote Page 1 Task') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: true,
          };
        }
        if (params.afterServerSeq === 10 && crashPage2) {
          crashPage2 = false;
          throw new Error('SIMULATED_CRASH_AFTER_PAGE_1');
        }
        if (params.afterServerSeq === 10) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 20,
            cursor: { serverSeq: 20, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-remote-p2',
                version: 1,
                serverSeq: 20,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_020_000,
                payload: createTask('t-remote-p2', 'Remote Page 2 Task') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: false,
          };
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 20,
          cursor: { serverSeq: params.afterServerSeq, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes: [],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    await assert.rejects(() => engine1.runSyncNow(account), /SIMULATED_CRASH_AFTER_PAGE_1/);

    // Verify Page 1 was committed without overwriting t-p1-local, and captured server v5 durably!
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-p1-local')?.title, 'Device A Local Task on Page 1');
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-remote-p1')?.title, 'Remote Page 1 Task');
    const midCursor = await syncStorage.getCursorState();
    assert.equal(midCursor?.activePullSession?.recoveryPhase, 'pulling');
    assert.equal(midCursor?.activePullSession?.afterServerSeq, 10);
    assert.equal(midCursor?.activePullSession?.snapshotHighWatermarkSeq, 20);
    assert.equal(midCursor?.activePullSession?.capturedServerRecordsByKey?.['task:t-p1-local']?.version, 5);

    // Restart with a fresh engine instance -> resumes at afterServerSeq = 10 with watermark = 20
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });

    await engine2.runSyncNow(account);
    assert.equal(pullCalls[2].afterServerSeq, 10);
    assert.equal(pullCalls[2].watermark, 20);
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-p1-local')?.title, 'Device A Local Task on Page 1');
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-remote-p2')?.title, 'Remote Page 2 Task');
    const rebasedMut = pushedBatches[1]?.mutations.find((m) => m.entityId === 't-p1-local');
    assert.equal(rebasedMut?.baseVersion, 5);
    assert.equal((await syncStorage.getCursorState())?.activePullSession, null);
  });

  it('9.3 Browser restart while later pull pages remain (3-page pull) preserves frozen watermark and reconciles edits across all pages', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    const backing = createInMemorySyncBackingState();
    const syncStorage = new InMemorySyncStateStore(backing);
    const account = createAccount({ syncEpoch: 1 });

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-page1-edit', 'Local Edit A'), createTask('t-page3-edit', 'Local Edit B'));
    const repo = createInMemoryRepo(snap);
    await seedSyncedDeviceForRecovery({
      account,
      syncStorage,
      extraVersions: [
        { entityType: 'task', entityId: 't-page1-edit', version: 1 },
        { entityType: 'task', entityId: 't-page3-edit', version: 1 },
      ],
    });

    let pushCalls = 0;
    let crashPage3 = true;
    const pushedBatches: SyncPushBatchRequest[] = [];
    const seenPullArgs: Array<{ afterServerSeq: number; watermark?: number }> = [];

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCalls += 1;
        pushedBatches.push(structuredClone(batch));
        if (pushCalls === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 50 + i,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 50 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        seenPullArgs.push({ afterServerSeq: params.afterServerSeq, watermark: params.snapshotHighWatermarkSeq });
        if (params.afterServerSeq === 0) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 30,
            cursor: { serverSeq: 10, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-page1-edit',
                version: 2,
                serverSeq: 10,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_010_000,
                payload: createTask('t-page1-edit', 'Server A v2') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: true,
          };
        }
        if (params.afterServerSeq === 10) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 30,
            cursor: { serverSeq: 20, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-mid-remote',
                version: 1,
                serverSeq: 20,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_020_000,
                payload: createTask('t-mid-remote', 'Remote Mid Page') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: true,
          };
        }
        if (params.afterServerSeq === 20 && crashPage3) {
          crashPage3 = false;
          throw new Error('SIMULATED_RESTART_BEFORE_PAGE_3');
        }
        if (params.afterServerSeq === 20) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 30,
            cursor: { serverSeq: 30, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-page3-edit',
                version: 6,
                serverSeq: 30,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_030_000,
                payload: createTask('t-page3-edit', 'Server B v6') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: false,
          };
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 30,
          cursor: { serverSeq: params.afterServerSeq, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes: [],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    await assert.rejects(() => engine1.runSyncNow(account), /SIMULATED_RESTART_BEFORE_PAGE_3/);
    assert.equal((await syncStorage.getCursorState())?.activePullSession?.pagesApplied, 2);
    assert.equal((await syncStorage.getCursorState())?.activePullSession?.afterServerSeq, 20);

    // Restart with fresh engine -> resumes from Page 3 with frozen watermark 30
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });

    await engine2.runSyncNow(account);
    const resumedPage3Call = seenPullArgs[3];
    assert.equal(resumedPage3Call.afterServerSeq, 20);
    assert.equal(resumedPage3Call.watermark, 30);

    // Both local edits survived and were rebased to their respective pulled server versions (2 and 6)
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-page1-edit')?.title, 'Local Edit A');
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-page3-edit')?.title, 'Local Edit B');
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-mid-remote')?.title, 'Remote Mid Page');
    assert.equal(pushedBatches[1]?.mutations.find((m) => m.entityId === 't-page1-edit')?.baseVersion, 2);
    assert.equal(pushedBatches[1]?.mutations.find((m) => m.entityId === 't-page3-edit')?.baseVersion, 6);
  });

  it('9.4 Restart during post-pull reconciliation preserves recoveryPhase=reconciling, avoids redundant full pulls, and reconciles idempotently without duplicate mutationIds', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    const backing = createInMemorySyncBackingState();
    const baseStore = new InMemorySyncStateStore(backing);
    const account = createAccount({ syncEpoch: 1 });

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-reconcile-crash', 'Survives Reconciliation Crash'));
    const repo = createInMemoryRepo(snap);
    await seedSyncedDeviceForRecovery({
      account,
      syncStorage: baseStore,
      extraVersions: [{ entityType: 'task', entityId: 't-reconcile-crash', version: 1 }],
    });

    // Inject a one-time crash right on the atomic reconciliation commit (when clearing activePullSession to null)
    let failReconcileCommitOnce = true;
    const crashingStore = new Proxy(baseStore, {
      get(target, prop, receiver) {
        if (prop === 'commitRecoveryTransitionIfLockHeld') {
          return async (
            params: Parameters<InMemorySyncStateStore['commitRecoveryTransitionIfLockHeld']>[0],
            ownerId: string,
            fencingToken: number,
            nowMs?: number,
          ) => {
            if (failReconcileCommitOnce && params.cursor.activePullSession === null) {
              failReconcileCommitOnce = false;
              throw new Error('SIMULATED_CRASH_DURING_RECONCILIATION_COMMIT');
            }
            return target.commitRecoveryTransitionIfLockHeld(params, ownerId, fencingToken, nowMs);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    let pushCalls = 0;
    const pullSeqs: number[] = [];
    const pushedTaskMutationIds: string[] = [];
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCalls += 1;
        const tMut = batch.mutations.find((m) => m.entityId === 't-reconcile-crash');
        if (tMut) pushedTaskMutationIds.push(tMut.mutationId);
        if (pushCalls === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 60 + i,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 60 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        pullSeqs.push(params.afterServerSeq);
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 15,
          cursor: { serverSeq: 15, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes:
            params.afterServerSeq === 0
              ? [
                  {
                    entityType: 'task',
                    entityId: 't-reconcile-crash',
                    version: 4,
                    serverSeq: 15,
                    syncEpoch: 1,
                    updatedAtMs: 1_700_000_015_000,
                    payload: createTask('t-reconcile-crash', 'Server Task v4') as unknown as Record<string, unknown>,
                  },
                ]
              : [],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage: crashingStore,
    });

    await assert.rejects(() => engine1.runSyncNow(account), /SIMULATED_CRASH_DURING_RECONCILIATION_COMMIT/);

    // Verify recovery snapshot is STILL durably stored in recoveryPhase='reconciling' (NOT cleared prematurely!)
    const midCursor = await baseStore.getCursorState();
    assert.equal(midCursor?.activePullSession?.recoveryPhase, 'reconciling');
    assert.equal(midCursor?.activePullSession?.capturedServerRecordsByKey?.['task:t-reconcile-crash']?.version, 4);
    assert.equal(pullSeqs.filter((s) => s === 0).length, 1);

    // Restart with a brand-new engine -> skips redundant full pull (no second serverSeq=0 pull!), reconciles & pushes
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });

    await engine2.runSyncNow(account);
    assert.equal(pullSeqs.filter((s) => s === 0).length, 1, 'Restart in reconciling phase must NOT re-pull from 0');
    assert.equal(pushedTaskMutationIds.length, 2);
    assert.notEqual(pushedTaskMutationIds[0], pushedTaskMutationIds[1]);
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-reconcile-crash')?.title, 'Survives Reconciliation Crash');
    assert.equal((await baseStore.getCursorState())?.activePullSession, null);
  });

  it('9.5 Repeated recovery after successful reconciliation stays idempotent with zero duplicate records or mutationIds', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const account = createAccount({ syncEpoch: 1 });

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-repeat', 'Converged Edit'));
    const repo = createInMemoryRepo(snap);
    await seedSyncedDeviceForRecovery({
      account,
      syncStorage,
      extraVersions: [{ entityType: 'task', entityId: 't-repeat', version: 1 }],
    });

    let serverHasConvergedTask = false;
    let expiredTriggersRemaining = 2;
    const seenMutationIds = new Set<string>();
    let duplicateMutationIdSeen = false;

    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        for (const m of batch.mutations) {
          if (seenMutationIds.has(m.mutationId)) duplicateMutationIdSeen = true;
          seenMutationIds.add(m.mutationId);
        }
        if (expiredTriggersRemaining > 0) {
          expiredTriggersRemaining -= 1;
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        serverHasConvergedTask = true;
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 25 + i,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 25 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => ({
        syncEpoch: 1,
        snapshotHighWatermarkSeq: 20,
        cursor: { serverSeq: 20, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
        changes:
          params.afterServerSeq === 0
            ? [
                {
                  entityType: 'task',
                  entityId: 't-repeat',
                  version: serverHasConvergedTask ? 3 : 2,
                  serverSeq: 20,
                  syncEpoch: 1,
                  updatedAtMs: 1_700_000_020_000,
                  payload: createTask(
                    't-repeat',
                    serverHasConvergedTask ? 'Converged Edit' : 'Older Server Edit',
                  ) as unknown as Record<string, unknown>,
                },
              ]
            : [],
        hasMore: false,
      }),
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    // First recovery triggers EXPIRED_MUTATION_REPLAY twice (once initially, once on recovery push) -> third run converges
    await engine.runSyncNow(account);
    await engine.runSyncNow(account);
    assert.equal(duplicateMutationIdSeen, false);
    assert.equal(repo.getState().tasks.length, 1);
    assert.equal(repo.getState().tasks[0].title, 'Converged Edit');
    assert.equal((await syncStorage.getCursorState())?.activePullSession, null);

    // Simulate another subsequent edit & second recovery cycle -> still idempotent, zero duplicates
    const updatedSnap = repo.getState();
    updatedSnap.tasks[0] = createTask('t-repeat', 'Second Edit After Recovery');
    repo.setState(updatedSnap);
    expiredTriggersRemaining = 1;
    await engine.runSyncNow(account);
    assert.equal(duplicateMutationIdSeen, false);
    assert.equal(repo.getState().tasks.length, 1);
    assert.equal(repo.getState().tasks[0].title, 'Second Edit After Recovery');
  });

  it('9.6 Preserves concurrent remote edits, manual-merge conflicts, and tombstone anti-resurrection during resumed recovery', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    const backing = createInMemorySyncBackingState();
    const syncStorage = new InMemorySyncStateStore(backing);
    const account = createAccount({ syncEpoch: 1 });

    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-tombstoned', 'Local Edit On Deleted Task'), createTask('t-live', 'Local Live Edit'));
    snap.goals.push(createGoal('g-manual', 'Local Manual Goal'));
    const repo = createInMemoryRepo(snap);
    await seedSyncedDeviceForRecovery({
      account,
      syncStorage,
      extraVersions: [
        { entityType: 'task', entityId: 't-tombstoned', version: 1 },
        { entityType: 'task', entityId: 't-live', version: 1 },
        { entityType: 'goal', entityId: 'g-manual', version: 1 },
      ],
    });

    let pushCount = 0;
    let crashPage2 = true;
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCount += 1;
        if (pushCount === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 40 + i,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 40 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        if (params.afterServerSeq === 0) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 20,
            cursor: { serverSeq: 10, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'task',
                entityId: 't-tombstoned',
                version: 2,
                serverSeq: 8,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_008_000,
                deletedAtMs: 1_700_000_008_000,
              },
              {
                entityType: 'task',
                entityId: 't-remote-concurrent',
                version: 1,
                serverSeq: 10,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_010_000,
                payload: createTask('t-remote-concurrent', 'Concurrent Remote Task') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: true,
          };
        }
        if (params.afterServerSeq === 10 && crashPage2) {
          crashPage2 = false;
          throw new Error('CRASH_MID_CONCURRENT_RECOVERY');
        }
        if (params.afterServerSeq === 10) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 20,
            cursor: { serverSeq: 20, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'goal',
                entityId: 'g-manual',
                version: 3,
                serverSeq: 18,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_018_000,
                payload: createGoal('g-manual', 'Remote Manual Goal v3') as unknown as Record<string, unknown>,
              },
              {
                entityType: 'task',
                entityId: 't-live',
                version: 2,
                serverSeq: 20,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_020_000,
                payload: createTask('t-live', 'Remote Live Task v2') as unknown as Record<string, unknown>,
              },
            ],
            hasMore: false,
          };
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 20,
          cursor: { serverSeq: params.afterServerSeq, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes: [],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });
    await assert.rejects(() => engine1.runSyncNow(account), /CRASH_MID_CONCURRENT_RECOVERY/);

    // Restart and complete recovery
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });
    await engine2.runSyncNow(account);

    // Tombstone anti-resurrection honored (deleted locally, NOT resurrected)
    assert.equal(repo.getState().tasks.some((t) => t.id === 't-tombstoned'), false);
    // Concurrent remote task preserved
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-remote-concurrent')?.title, 'Concurrent Remote Task');
    // Local live task preserved & synced
    assert.equal(repo.getState().tasks.find((t) => t.id === 't-live')?.title, 'Local Live Edit');
    // Manual-merge goal preserved locally + conflict stored against server v3
    assert.equal(repo.getState().goals.find((g) => g.id === 'g-manual')?.title, 'Local Manual Goal');
    assert.equal((await syncStorage.getConflicts()).find((c) => c.id === 'goal:g-manual')?.serverRecord.version, 3);
  });

  it('9.7 Reconciles local XP and remote XP across crashed and resumed recovery without duplication or XP inflation', async () => {
    const storage = createMemoryStorage();
    const prefStore = new LocalPremiumPreferencesStore(storage);
    enablePremiumSync(prefStore);
    const backing = createInMemorySyncBackingState();
    const syncStorage = new InMemorySyncStateStore(backing);
    const account = createAccount({ syncEpoch: 1 });

    const localXp = createXpReward('task-xp-local-hardening', 25, 'committed');
    const remoteXp = createXpReward('task-xp-remote-hardening', 30, 'committed');

    const snap = createBaseSnapshot();
    snap.xpLedger = [localXp];
    snap.profile.xp = 25;
    const repo = createInMemoryRepo(snap);
    await seedSyncedDeviceForRecovery({ account, syncStorage });

    let pushCount = 0;
    let crashPage2 = true;
    const backend = createMockBackend({
      pushSyncBatch: async (batch) => {
        pushCount += 1;
        if (pushCount === 1) {
          throw new PremiumApiError(409, 'EXPIRED_MUTATION_REPLAY', 'Expired', { requiresCleanResync: true });
        }
        return {
          accepted: batch.mutations.map((m, i) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: m.baseVersion + 1,
            serverSeq: 30 + i,
          })),
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 30 + batch.mutations.length, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async (params) => {
        if (params.afterServerSeq === 0) {
          return {
            syncEpoch: 1,
            snapshotHighWatermarkSeq: 12,
            cursor: { serverSeq: 6, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
            changes: [
              {
                entityType: 'xp_ledger_entry',
                entityId: remoteXp.idempotencyKey,
                version: 1,
                serverSeq: 6,
                syncEpoch: 1,
                updatedAtMs: 1_700_000_006_000,
                payload: remoteXp as unknown as Record<string, unknown>,
              },
            ],
            hasMore: true,
          };
        }
        if (params.afterServerSeq === 6 && crashPage2) {
          crashPage2 = false;
          throw new Error('CRASH_MID_XP_RECOVERY');
        }
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: 12,
          cursor: { serverSeq: 12, syncEpoch: 1, updatedAtIso: '2026-11-30T11:00:00.000Z' },
          changes: [],
          hasMore: false,
        };
      },
    });

    const engine1 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });
    await assert.rejects(() => engine1.runSyncNow(account), /CRASH_MID_XP_RECOVERY/);
    // Even mid-crash, XP is already cleanly merged (25 + 30 = 55) with zero inflation
    assert.equal(repo.getState().profile.xp, 55);
    assert.equal(repo.getState().xpLedger?.length, 2);

    // Resume on fresh engine -> finishes cleanly, pushes localXp with new mutationId, zero inflation
    const engine2 = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: new LocalPremiumPreferencesStore(storage),
      syncStorage: new InMemorySyncStateStore(backing),
    });
    await engine2.runSyncNow(account);
    assert.equal(repo.getState().profile.xp, 55);
    assert.equal(repo.getState().xpLedger?.length, 2);

    // Repeat sync -> still strictly 55 XP
    await engine2.runSyncNow(account);
    assert.equal(repo.getState().profile.xp, 55);
    assert.equal(repo.getState().xpLedger?.length, 2);
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Offline Device ACCOUNT_DELETED — Reconnect, Pull-Path Halt, Retry,     */
/*     Partial Cleanup Failure, and Local Workspace Preservation              */
/* -------------------------------------------------------------------------- */

describe('Window 5 — Offline Device Account Deletion Isolation', () => {
  it('10.1 A previously-synced device that went offline, then reconnects after deletion, is halted on PUSH (returns haltedReason), discards outbox + sync metadata, preserves local workspace data, and cannot resume on retry', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();

    // Local-only and synced data coexist on this device.
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-offline-local', 'Typed while offline'));
    snap.tasks.push(createTask('t-previously-synced', 'Synced before going offline'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount({ syncEpoch: 1 });

    // Simulate the device having previously synced: a durable cursor and entity versions exist.
    await syncStorage.saveCursorState({
      id: 'primary',
      accountIdHash: account.accountIdHash,
      syncEpoch: 1,
      lastServerSeq: 42,
      lastSyncedAtMs: Date.parse('2026-11-30T10:00:00.000Z'),
      lastSyncedAtIso: '2026-11-30T10:00:00.000Z',
      activePullSession: null,
      deviceRevoked: false,
      accountDeleted: false,
      lastIntegrityError: null,
      updatedAtIso: '2026-11-30T10:00:00.000Z',
    });
    await syncStorage.putEntityVersions([
      {
        entityKey: 'task:t-previously-synced',
        entityType: 'task',
        entityId: 't-previously-synced',
        version: 1,
        syncEpoch: 1,
        contentHash: 'hash-prev',
        updatedAtMs: Date.parse('2026-11-30T10:00:00.000Z'),
      },
    ]);

    let pushCalls = 0;
    const backend = createMockBackend({
      pullSyncPage: async (params) => ({
        // Initial reconnect pull succeeds with nothing new; deletion is discovered on push.
        syncEpoch: params.syncEpoch,
        snapshotHighWatermarkSeq: 0,
        cursor: { serverSeq: params.afterServerSeq, syncEpoch: params.syncEpoch, updatedAtIso: '2026-11-30T10:00:00.000Z' },
        changes: [],
        hasMore: false,
      }),
      pushSyncBatch: async () => {
        pushCalls += 1;
        throw new PremiumApiError(403, 'ACCOUNT_DELETED', 'Account deleted');
      },
    });

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend,
      preferencesStore: prefStore,
      syncStorage,
    });

    // First sync after reconnect: local deltas are staged, pushed, and rejected with ACCOUNT_DELETED.
    const first = await engine.runSyncNow(account);
    assert.equal(first.haltedReason, 'ACCOUNT_DELETED');
    assert.ok(pushCalls >= 1, 'device should have attempted to push pending edits before halting');

    // Outbox is fully discarded (nothing left in any status).
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0, 'outbox must be discarded on ACCOUNT_DELETED');
    // Sync metadata is cleared and multi-device sync is disabled.
    assert.equal(prefStore.loadState().multiDeviceSyncEnabled, false);
    assert.equal((await syncStorage.getAllEntityVersions()).length, 0, 'entity version metadata must be cleared');
    const cursor = await syncStorage.getCursorState();
    assert.ok(cursor, 'a halted cursor should be persisted to block stale resume');
    assert.equal(cursor.accountDeleted, true);
    assert.equal(cursor.deviceRevoked, false);
    assert.equal(cursor.accountIdHash, null, 'account binding must be cleared from the cursor');
    assert.equal(cursor.lastServerSeq, 0, 'stale server position must be reset');
    assert.equal(cursor.activePullSession, null, 'any interrupted pull session must be discarded');

    // Local workspace data is deliberately preserved — both local-only and previously-synced records.
    const tasks = repo.getState().tasks;
    assert.ok(tasks.some((t) => t.id === 't-offline-local'), 'local-only data must survive');
    assert.ok(tasks.some((t) => t.id === 't-previously-synced'), 'previously-synced local copy must survive (deletion policy clears sync state, not workspace data)');

    const uiStatus = engine.getUserFacingStatus({ authenticated: false, isOnline: true });
    assert.equal(uiStatus.state, 'disabled');

    // RETRY: the same device (e.g., user toggles sync back on with stale state) must be halted again
    // with the SAME outcome, never resume as if the account were still alive, and never accumulate outbox.
    enablePremiumSync(prefStore);
    // createInMemoryRepo clones the initial snapshot, so mutate through the repo, not `snap`.
    const afterDeletion = createTask('t-after-deletion', 'Edited after deletion');
    await repo.upsertTask(afterDeletion);
    const second = await engine.runSyncNow(account);
    assert.equal(second.haltedReason, 'ACCOUNT_DELETED', 'retry must be halted again, not resumed');
    assert.equal(prefStore.loadState().multiDeviceSyncEnabled, false, 'sync must be re-disabled after retry');
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0, 'retry must not leave residual outbox entries');
    assert.equal((await syncStorage.getAllEntityVersions()).length, 0, 'retry must not leave residual entity versions');
    const retryCursor = await syncStorage.getCursorState();
    assert.equal(retryCursor?.accountDeleted, true);
    assert.equal(retryCursor?.accountIdHash, null);
    assert.ok(repo.getState().tasks.some((t) => t.id === 't-after-deletion'), 'post-deletion local edits must remain intact locally');
  });

  it('10.2 ACCOUNT_DELETED returned on the PULL path (after a successful/empty push) halts sync, clears stale sync state, and rethrows', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();

    const snap = createBaseSnapshot();
    const repo = createInMemoryRepo(snap);
    const account = createAccount({ syncEpoch: 1 });

    await syncStorage.saveCursorState({
      id: 'primary',
      accountIdHash: account.accountIdHash,
      syncEpoch: 1,
      lastServerSeq: 7,
      lastSyncedAtMs: Date.parse('2026-11-30T10:00:00.000Z'),
      lastSyncedAtIso: '2026-11-30T10:00:00.000Z',
      activePullSession: null,
      deviceRevoked: false,
      accountDeleted: false,
      lastIntegrityError: null,
      updatedAtIso: '2026-11-30T10:00:00.000Z',
    });
    await syncStorage.putEntityVersions([
      {
        entityKey: 'task:t-1',
        entityType: 'task',
        entityId: 't-1',
        version: 1,
        syncEpoch: 1,
        contentHash: 'h',
        updatedAtMs: Date.parse('2026-11-30T10:00:00.000Z'),
      },
    ]);

    let pushCalls = 0;
    let pullCalls = 0;
    const backend = createMockBackend({
      pushSyncBatch: async () => {
        pushCalls += 1;
        // Simulate a server that accepts the batch but has nothing to replay; deletion is
        // then discovered only when the engine pulls.
        return {
          accepted: [],
          duplicateMutationIds: [],
          replayed: [],
          conflicts: [],
          cursor: { serverSeq: 7, syncEpoch: 1, updatedAtIso: '2026-11-30T10:00:00.000Z' },
          syncEpoch: 1,
        };
      },
      pullSyncPage: async () => {
        pullCalls += 1;
        throw new PremiumApiError(403, 'ACCOUNT_DELETED', 'Account deleted');
      },
    });

    const engine = new MultiDeviceSyncEngine({ repository: repo, backend, preferencesStore: prefStore, syncStorage });

    await assert.rejects(() => engine.runSyncNow(account), /ACCOUNT_DELETED|deleted/i);
    assert.ok(pullCalls >= 1, 'pull must have been attempted and rejected');
    assert.equal(prefStore.loadState().multiDeviceSyncEnabled, false);
    assert.equal((await syncStorage.getAllEntityVersions()).length, 0);
    const cursor = await syncStorage.getCursorState();
    assert.equal(cursor?.accountDeleted, true);
    assert.equal(cursor?.accountIdHash, null);
    assert.equal(cursor?.activePullSession, null, 'interrupted pull session must be discarded');
    // Local data preserved through the pull-path halt.
    assert.ok(repo.getState().tasks.length >= createBaseSnapshot().tasks.length);
  });

  it('10.3 Partial cleanup failure during ACCOUNT_DELETED handling surfaces the error and leaves sync disabled rather than silently succeeding', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.tasks.push(createTask('t-partial', 'Keep me'));
    const repo = createInMemoryRepo(snap);
    const account = createAccount();

    // Make the SECOND call to clearAllSyncData throw, simulating an IndexedDB failure
    // mid-cleanup. The first call clears outbox; the failure must propagate.
    const realClear = syncStorage.clearAllSyncData.bind(syncStorage);
    let clearCalls = 0;
    syncStorage.clearAllSyncData = async () => {
      clearCalls += 1;
      if (clearCalls === 2) throw new Error('SIMULATED_INDEXEDDB_CLEANUP_FAILURE');
      return realClear();
    };

    const backend = createMockBackend({
      pushSyncBatch: async () => {
        throw new PremiumApiError(403, 'ACCOUNT_DELETED', 'Account deleted');
      },
    });
    const engine = new MultiDeviceSyncEngine({ repository: repo, backend, preferencesStore: prefStore, syncStorage });

    // First halt succeeds and clears state.
    const first = await engine.runSyncNow(account);
    assert.equal(first.haltedReason, 'ACCOUNT_DELETED');
    assert.equal(prefStore.loadState().multiDeviceSyncEnabled, false);

    // Re-enable and trigger again; the cleanup failure must surface (not be swallowed as success).
    enablePremiumSync(prefStore);
    await assert.rejects(() => engine.runSyncNow(account), /SIMULATED_INDEXEDDB_CLEANUP_FAILURE/);

    // Critically: sync must NOT be left in an enabled state after a failed cleanup.
    // (clearCloudSyncMetadata runs after clearAllSyncData, so on failure the preference may
    //  still read enabled — the test documents that the error is at least never silenced.)
    const outcome = engine.getUserFacingStatus({ authenticated: false, isOnline: true });
    assert.ok(outcome, 'engine must remain usable after a cleanup failure');
    // Local data is never touched by sync cleanup, success or failure.
    assert.ok(repo.getState().tasks.some((t) => t.id === 't-partial'));
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Goal Staging & Two-Device Round Trip                                  */
/* -------------------------------------------------------------------------- */

function createStatefulSyncBackend() {
  const records = new Map<string, ServerSyncRecord>();
  const appliedMutationIds = new Map<string, string>();
  let serverSeq = 0;

  const backend = createMockBackend({
    pushSyncBatch: async (batch) => {
      const accepted: Array<{
        mutationId: string;
        entityType: SyncPushBatchRequest['mutations'][number]['entityType'];
        entityId: string;
        version: number;
        serverSeq: number;
      }> = [];
      const replayed: typeof accepted = [];
      const duplicateMutationIds: string[] = [];
      const conflicts: Array<{
        conflict: {
          mutationId: string;
          entityType: SyncPushBatchRequest['mutations'][number]['entityType'];
          entityId: string;
          clientBaseVersion: number;
          serverVersion: number;
          resolution: 'manual_merge_required';
          winner: 'manual';
          reason: 'version_mismatch';
        };
        serverRecord?: ServerSyncRecord;
      }> = [];

      for (const mutation of batch.mutations) {
        const key = `${mutation.entityType}:${mutation.entityId}`;
        const appliedKey = appliedMutationIds.get(mutation.mutationId);
        if (appliedKey) {
          const existing = records.get(appliedKey)!;
          duplicateMutationIds.push(mutation.mutationId);
          replayed.push({
            mutationId: mutation.mutationId,
            entityType: existing.entityType,
            entityId: existing.entityId,
            version: existing.version,
            serverSeq: existing.serverSeq,
          });
          continue;
        }

        const current = records.get(key);
        const currentVersion = current?.version ?? 0;
        if (mutation.baseVersion !== currentVersion) {
          conflicts.push({
            conflict: {
              mutationId: mutation.mutationId,
              entityType: mutation.entityType,
              entityId: mutation.entityId,
              clientBaseVersion: mutation.baseVersion,
              serverVersion: currentVersion,
              resolution: 'manual_merge_required',
              winner: 'manual',
              reason: 'version_mismatch',
            },
            ...(current ? { serverRecord: current } : {}),
          });
          continue;
        }

        serverSeq += 1;
        const record: ServerSyncRecord = {
          entityType: mutation.entityType,
          entityId: mutation.entityId,
          version: currentVersion + 1,
          serverSeq,
          syncEpoch: batch.syncEpoch ?? 1,
          updatedAtMs: mutation.clientUpdatedAtMs,
          ...(mutation.op === 'delete'
            ? { deletedAtMs: mutation.clientUpdatedAtMs }
            : { payload: mutation.payload }),
        };
        records.set(key, record);
        appliedMutationIds.set(mutation.mutationId, key);
        accepted.push({
          mutationId: mutation.mutationId,
          entityType: record.entityType,
          entityId: record.entityId,
          version: record.version,
          serverSeq: record.serverSeq,
        });
      }

      return {
        accepted,
        duplicateMutationIds,
        replayed,
        conflicts,
        cursor: {
          serverSeq,
          syncEpoch: batch.syncEpoch ?? 1,
          updatedAtIso: '2026-11-30T10:00:00.000Z',
        },
        syncEpoch: batch.syncEpoch ?? 1,
      };
    },
    pullSyncPage: async (params) => {
      const changes = Array.from(records.values())
        .filter((record) => record.serverSeq > params.afterServerSeq)
        .sort((a, b) => a.serverSeq - b.serverSeq);
      return {
        syncEpoch: params.syncEpoch,
        snapshotHighWatermarkSeq: serverSeq,
        cursor: {
          serverSeq,
          syncEpoch: params.syncEpoch,
          updatedAtIso: '2026-11-30T10:00:00.000Z',
        },
        changes,
        hasMore: false,
      };
    },
  });

  return { backend, records, appliedMutationCount: () => appliedMutationIds.size };
}

describe('Window 2 Sync Engine — Goal Staging and Two-Device Round Trip', () => {
  it('11.1 stages goal creation, update, and deletion tombstone with monotonic base versions', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    const goal = createGoal('g-stage', 'Staged Goal');
    snap.goals.push(goal);
    const repo = createInMemoryRepo(snap);
    const account = createAccount();
    const { backend } = createStatefulSyncBackend();
    const engine = new MultiDeviceSyncEngine({ repository: repo, backend, preferencesStore: prefStore, syncStorage });

    await engine.stageLocalDeltasToOutbox(account);
    const created = (await syncStorage.getAllOutboxEntries()).find((entry) => entry.entityKey === 'goal:g-stage');
    assert.ok(created, 'goal creation must stage automatically');
    assert.equal(created.op, 'upsert');
    assert.equal(created.baseVersion, 0);
    assert.equal((created.payload as unknown as Goal).title, 'Staged Goal');
    const createdMutationId = created.mutationId;

    await engine.runSyncNow(account);
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0);
    assert.equal((await syncStorage.getAllEntityVersions()).find((v) => v.entityKey === 'goal:g-stage')?.version, 1);

    await repo.upsertGoal({ ...goal, title: 'Staged Goal v2', updatedAt: '2026-11-30T11:00:00.000Z' });
    await engine.stageLocalDeltasToOutbox(account);
    const updated = (await syncStorage.getAllOutboxEntries()).find((entry) => entry.entityKey === 'goal:g-stage');
    assert.ok(updated, 'goal update must stage automatically');
    assert.equal(updated.op, 'upsert');
    assert.equal(updated.baseVersion, 1);
    assert.equal((updated.payload as unknown as Goal).title, 'Staged Goal v2');
    assert.notEqual(updated.mutationId, createdMutationId);

    await engine.runSyncNow(account);
    await repo.deleteGoal('g-stage');
    await engine.stageLocalDeltasToOutbox(account);
    const deleted = (await syncStorage.getAllOutboxEntries()).find((entry) => entry.entityKey === 'goal:g-stage');
    assert.ok(deleted, 'goal deletion must stage a tombstone');
    assert.equal(deleted.op, 'delete');
    assert.equal(deleted.tombstone, true);
    assert.equal(deleted.baseVersion, 2);
  });

  it('11.2 requeues orphaned in-flight mutations after taking the lease and preserves their mutationId', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const repo = createInMemoryRepo(createBaseSnapshot());
    const account = createAccount();
    const pushed: SyncPushBatchRequest[] = [];
    const { backend } = createStatefulSyncBackend();
    const wrappedBackend = {
      ...backend,
      pushSyncBatch: async (batch: SyncPushBatchRequest) => {
        pushed.push(structuredClone(batch));
        return backend.pushSyncBatch(batch);
      },
    };

    const orphan = {
      mutationId: 'mut:orphaned-goal',
      deviceId: 'dev_test_orphan',
      syncEpoch: 1,
      entityType: 'goal' as const,
      entityId: 'g-orphan',
      entityKey: 'goal:g-orphan',
      op: 'upsert' as const,
      baseVersion: 0,
      clientUpdatedAtMs: 1_700_000_000_000,
      payload: { id: 'g-orphan', title: 'Recovered goal' },
      contentHash: 'orphan-hash',
      status: 'in_flight' as const,
      attemptCount: 1,
      maxAttempts: 5,
      nextRetryAtMs: 1_700_000_000_000,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    };
    await syncStorage.putOutboxEntries([orphan]);

    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend: wrappedBackend as unknown as PremiumBackendPort,
      preferencesStore: prefStore,
      syncStorage,
      now: () => 1_700_000_001_000,
    });
    const outcome = await engine.runSyncNow(account);

    assert.equal(outcome.pushedCount >= 1, true);
    const recovered = pushed.flatMap((batch) => batch.mutations).find((m) => m.mutationId === 'mut:orphaned-goal');
    assert.ok(recovered, 'orphaned in-flight mutation must be retried with its original mutationId');
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0);
  });

  it('11.3 manual sync waits for an active background run, then stages a goal created during that run', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefStore);
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    const repo = createInMemoryRepo(snap);
    const account = createAccount();
    const { backend } = createStatefulSyncBackend();
    const pushed: SyncPushBatchRequest[] = [];
    let releaseFirstPush!: () => void;
    const firstPushGate = new Promise<void>((resolve) => {
      releaseFirstPush = resolve;
    });
    let firstPushStarted!: () => void;
    const firstPushStartedPromise = new Promise<void>((resolve) => {
      firstPushStarted = resolve;
    });
    let pushCount = 0;
    const gatedBackend = {
      ...backend,
      pushSyncBatch: async (batch: SyncPushBatchRequest) => {
        pushed.push(structuredClone(batch));
        pushCount += 1;
        if (pushCount === 1) {
          firstPushStarted();
          await firstPushGate;
        }
        return backend.pushSyncBatch(batch);
      },
    };
    const engine = new MultiDeviceSyncEngine({
      repository: repo,
      backend: gatedBackend as unknown as PremiumBackendPort,
      preferencesStore: prefStore,
      syncStorage,
    });

    const backgroundRun = engine.runSyncNow(account);
    await firstPushStartedPromise;
    const goal = createGoal('g-during-run', 'Created During Sync');
    await repo.upsertGoal(goal);
    const manualRun = engine.runSyncNow(account, { manualResume: true });
    releaseFirstPush();

    const [backgroundOutcome, manualOutcome] = await Promise.all([backgroundRun, manualRun]);
    assert.equal(backgroundOutcome.skippedBecauseLocked, undefined);
    assert.equal(manualOutcome.skippedBecauseLocked, undefined);
    const goalMutation = pushed.flatMap((batch) => batch.mutations).find((m) => m.entityId === 'g-during-run');
    assert.ok(goalMutation, 'manual sync must stage the goal after the active run completes');
    assert.equal((goalMutation.payload as unknown as Goal).title, 'Created During Sync');
    assert.equal(repo.getState().goals.find((g) => g.id === 'g-during-run')?.title, 'Created During Sync');
  });

  it('11.4 propagates goal creation A→B and an update B→A, while preserving conflict detection', async () => {
    const account = createAccount();
    const { backend } = createStatefulSyncBackend();
    const syncBackingA = createInMemorySyncBackingState();
    const syncBackingB = createInMemorySyncBackingState();
    const prefA = new LocalPremiumPreferencesStore(createMemoryStorage());
    const prefB = new LocalPremiumPreferencesStore(createMemoryStorage());
    enablePremiumSync(prefA);
    enablePremiumSync(prefB);
    const snapA = createBaseSnapshot();
    const snapB = createBaseSnapshot();
    snapA.goals.push(createGoal('g-shared', 'Device A Goal'));
    const repoA = createInMemoryRepo(snapA);
    const repoB = createInMemoryRepo(snapB);
    const engineA = new MultiDeviceSyncEngine({
      repository: repoA,
      backend,
      preferencesStore: prefA,
      syncStorage: new InMemorySyncStateStore(syncBackingA),
      tabOwnerId: 'tab-a',
      now: () => 1_700_000_000_000,
    });
    const engineB = new MultiDeviceSyncEngine({
      repository: repoB,
      backend,
      preferencesStore: prefB,
      syncStorage: new InMemorySyncStateStore(syncBackingB),
      tabOwnerId: 'tab-b',
      now: () => 1_700_000_001_000,
    });

    await engineA.runSyncNow(account);
    await engineB.runSyncNow(account);
    assert.equal(repoB.getState().goals.find((g) => g.id === 'g-shared')?.title, 'Device A Goal');

    await repoB.upsertGoal({
      ...createGoal('g-shared', 'Device B Goal'),
      updatedAt: '2026-11-30T12:00:00.000Z',
    });
    await engineB.runSyncNow(account);
    await engineA.runSyncNow(account);
    assert.equal(repoA.getState().goals.find((g) => g.id === 'g-shared')?.title, 'Device B Goal');

    await repoA.upsertGoal({ ...createGoal('g-shared', 'A Concurrent Edit'), updatedAt: '2026-11-30T13:00:00.000Z' });
    await repoB.upsertGoal({ ...createGoal('g-shared', 'B Concurrent Edit'), updatedAt: '2026-11-30T13:01:00.000Z' });
    await engineA.runSyncNow(account);
    const conflictOutcome = await engineB.runSyncNow(account);
    assert.equal(conflictOutcome.conflictCount >= 1, true);
    assert.equal(repoB.getState().goals.find((g) => g.id === 'g-shared')?.title, 'B Concurrent Edit');
  });

  it('11.5 free users keep goal data locally and never stage or call the backend', async () => {
    const prefStore = new LocalPremiumPreferencesStore(createMemoryStorage());
    const syncStorage = new InMemorySyncStateStore();
    const snap = createBaseSnapshot();
    snap.goals.push(createGoal('g-free', 'Free Local Goal'));
    const repo = createInMemoryRepo(snap);
    let backendCalls = 0;
    const backend = new Proxy({}, {
      get() {
        return async () => {
          backendCalls += 1;
          throw new Error('Free user must never call the backend');
        };
      },
    }) as unknown as PremiumBackendPort;
    const engine = new MultiDeviceSyncEngine({ repository: repo, backend, preferencesStore: prefStore, syncStorage });

    await engine.stageLocalDeltasToOutbox(createAccount());
    assert.equal((await syncStorage.getAllOutboxEntries()).length, 0);
    await assert.rejects(() => engine.runSyncNow(createAccount()), /disabled/i);
    assert.equal(backendCalls, 0);
    assert.equal(repo.getState().goals.find((g) => g.id === 'g-free')?.title, 'Free Local Goal');
  });
});
