import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { E2eeClientService } from './e2eeClientService';
import type { AppDataSnapshot, MeridianRepository } from './ports';
import { PremiumService } from './premiumService';
import {
  evaluateSensitiveSyncReadiness,
  formatShortAuthString,
} from '../domain/e2eeContracts';
import { evaluatePremiumExperience } from '../domain/entitlements';
import type { AuthenticatedAccount } from '../domain/premiumContracts';
import { InMemoryE2eeKeyStore, WebCryptoE2eeAdapter } from '../infrastructure/crypto/dexieE2eeKeyStore';
import { HttpPremiumBackendAdapter } from '../infrastructure/premium/httpPremiumBackend';
import { LocalPremiumPreferencesStore } from '../infrastructure/premium/localPremiumStore';
import { InMemorySyncStateStore } from '../infrastructure/sync/dexieSyncStore';
import type { EmailDeliveryProviderPort } from '../server/cloudflare/authService';
import type { MeridianWorkerEnv, WorkersRateLimitBinding } from '../server/cloudflare/types';
import { createMeridianWorkerHandler } from '../server/cloudflare/worker';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../server/localD1Adapter';
import { getLegalPolicyById, type TermsAcceptanceProof } from '../domain/legalConsent';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

/**
 * Registration requires Terms acceptance. This proof is built from the live policy metadata so
 * the test fixtures cannot drift away from the current published Terms version.
 */
const TEST_TERMS_ACCEPTANCE: TermsAcceptanceProof = (() => {
  const termsPolicy = getLegalPolicyById('terms');
  if (!termsPolicy) {
    throw new Error('Terms policy metadata unavailable in test fixture');
  }
  return {
    policyId: 'terms',
    policyVersion: termsPolicy.version,
    materialRevision: termsPolicy.materialRevision,
    accepted: true,
    acceptedAtIso: '2026-11-30T15:00:00.000Z',
  };
})();

function createTestServer(options?: { now?: () => number; emailProvider?: EmailDeliveryProviderPort }) {
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(MIGRATIONS_DIR);
  const syncDo = createInMemorySyncCoordinatorNamespace(options?.now ?? (() => Date.now()));
  const counts = new Map<string, number>();
  const edgeLimiter: WorkersRateLimitBinding = {
    async limit({ key, delta = 1 }) {
      const next = (counts.get(key) ?? 0) + delta;
      counts.set(key, next);
      return { success: next <= 500 };
    },
  };
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'https://vossan.test',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: syncDo,
    EDGE_API_RATE_LIMITER: edgeLimiter,
  };
  const handler = createMeridianWorkerHandler({
    now: options?.now ?? (() => Date.now()),
    emailProvider: options?.emailProvider,
  });

  /** Creates a simulated browser client with its own cookie jar + HttpPremiumBackendAdapter */
  function createBrowserClient(deviceId: string, deviceLabel: string) {
    let cookie = '';
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      headers.set('Origin', 'https://vossan.test');
      if (cookie) headers.set('Cookie', cookie);
      const req = new Request(url, { ...init, headers });
      const res = await handler.fetch(req, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const pair = setCookie.split(';')[0] ?? '';
        if (pair.endsWith('=')) cookie = '';
        else if (pair) cookie = pair;
      }
      return res;
    };

    const backend = new HttpPremiumBackendAdapter({
      baseUrl: 'https://vossan.test',
      fetchImpl,
    });
    const memStorage = new Map<string, string>();
    const store = new LocalPremiumPreferencesStore({
      getItem: (k) => memStorage.get(k) ?? null,
      setItem: (k, v) => {
        memStorage.set(k, v);
      },
      removeItem: (k) => {
        memStorage.delete(k);
      },
    });
    store.saveState({
      premiumModeEnabled: true,
      deviceId,
      deviceLabel,
      devicePlatform: 'web',
    });

    const keyStorage = new InMemoryE2eeKeyStore();
    const cryptoPort = new WebCryptoE2eeAdapter();
    const syncStorage = new InMemorySyncStateStore();
    const e2eeService = new E2eeClientService({
      backend,
      cryptoPort,
      keyStorage,
      preferencesStore: store,
      now: options?.now,
    });

    const snapshot: AppDataSnapshot = {
      profile: {
        id: 'primary',
        displayName: 'Explorer',
        bio: '',
        focusAreas: [],
        onboardingCompleted: true,
        xp: 0,
        streakShields: 2,
        equippedBadgeId: null,
        createdAt: '2026-11-30T10:00:00.000Z',
        updatedAt: '2026-11-30T10:00:00.000Z',
      },
      preferences: {
        id: 'primary',
        theme: 'dark',
        accent: 'pine',
        timeZone: 'UTC',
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
        dashboardOrder: [],
        hiddenWidgets: [],
        developerAdPreview: false,
        usingSampleData: false,
        updatedAt: '2026-11-30T10:00:00.000Z',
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
        dailyGoalMinutes: 60,
        preferredSessionMinutes: 25,
        breakMinutes: 5,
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

    const repository = {
      loadAll: async () => structuredClone(snapshot),
      upsertReflection: async (r: AppDataSnapshot['reflections'][number]) => {
        const idx = snapshot.reflections.findIndex((x) => x.id === r.id);
        if (idx >= 0) snapshot.reflections[idx] = r;
        else snapshot.reflections.push(r);
      },
      upsertConversation: async (c: AppDataSnapshot['conversations'][number]) => {
        const idx = snapshot.conversations.findIndex((x) => x.id === c.id);
        if (idx >= 0) snapshot.conversations[idx] = c;
        else snapshot.conversations.push(c);
      },
      upsertMessage: async (m: AppDataSnapshot['messages'][number]) => {
        const idx = snapshot.messages.findIndex((x) => x.id === m.id);
        if (idx >= 0) snapshot.messages[idx] = m;
        else snapshot.messages.push(m);
      },
      upsertGoal: async () => {},
      upsertMilestone: async () => {},
      upsertHabit: async () => {},
      upsertHabitLog: async () => {},
      upsertTask: async () => {},
      upsertCalendarEvent: async () => {},
      savePreferences: async () => {},
      saveFocusSettings: async () => {},
      deleteGoal: async () => {},
      deleteMilestone: async () => {},
      deleteHabit: async () => {},
      deleteHabitLog: async () => {},
      deleteTask: async () => {},
      deleteCalendarEvent: async () => {},
      deleteReflection: async () => {},
      deleteConversation: async () => {},
      saveProfile: async () => {},
    } as unknown as MeridianRepository;

    const premiumService = new PremiumService({
      repository,
      backend,
      store,
      syncStorage,
      now: options?.now,
      isSensitiveSyncReady: () => e2eeService.isSensitiveSyncReady(),
    });

    return {
      backend,
      store,
      keyStorage,
      syncStorage,
      e2eeService,
      premiumService,
      repository,
      snapshot,
      rawStorage: memStorage,
    };
  }

  return { db, env, handler, createBrowserClient };
}

describe('Window 4 — Premium Entitlements, Account Lifecycle, E2EE Client & Sensitive Sync Gate Integration', () => {
  it('1. Enforces all three monetization tiers cleanly (Free Local-First, Free Premium, Paid Premium) without conflating entitlement with sync', () => {
    const freeLocal = evaluatePremiumExperience({
      premiumModeEnabled: false,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(freeLocal.showPremiumFeatures, false);
    assert.equal(freeLocal.shouldShowAds, false);
    assert.equal(freeLocal.canRunMultiDeviceSync, false);
    assert.equal(freeLocal.isStrictlyLocalFirst, true);

    const freePremium = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: true,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(freePremium.showPremiumFeatures, true);
    assert.equal(freePremium.shouldShowAds, true);
    assert.equal(freePremium.canRunMultiDeviceSync, false);

    // Paid Premium suppresses ads but STILL requires explicit multiDeviceSyncEnabled opt-in
    const paidPremiumSyncOff = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: true,
      previewModeFreeForAll: true,
      isAuthenticated: true,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: true,
    });
    assert.equal(paidPremiumSyncOff.showPremiumFeatures, true);
    assert.equal(paidPremiumSyncOff.shouldShowAds, false);
    assert.equal(paidPremiumSyncOff.adDependentFeaturesRestricted, false);
    assert.equal(paidPremiumSyncOff.canRunMultiDeviceSync, false);
  });

  it('2. Executes full E2EE client lifecycle: enrollment, mid-enrollment refresh safety, pending device approval with SAS, Recovery Key restoration, invalid key handling, revocation + key rotation, and sensitive sync gate', async () => {
    const nowMs = Date.parse('2026-11-30T15:00:00.000Z');
    const server = createTestServer({ now: () => nowMs });

    const devA = server.createBrowserClient('dev_w4_alpha', 'MacBook Pro');
    const regA = await devA.premiumService.registerAccount({
      email: 'w4user@example.com',
      password: 'StrongPassword123!',
      displayName: 'Window 4 User',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });
    const acctA: AuthenticatedAccount = regA.user;

    // Before E2EE enrollment: sensitive sync gate MUST remain false even if user tries to opt in
    await devA.e2eeService.refreshState(acctA, regA.deviceId);
    assert.equal(devA.e2eeService.isSensitiveSyncReady(), false);
    assert.equal(devA.premiumService.isSensitiveSyncReady(), false);
    const blockedOptIn = devA.premiumService.updateSyncConsents({
      multiDeviceSyncEnabled: true,
      syncReflections: true,
      syncCoachHistory: true,
    });
    assert.equal(blockedOptIn.syncReflections, false);
    assert.equal(blockedOptIn.syncCoachHistory, false);

    // Step 1: Prepare enrollment -> simulates refresh BEFORE user confirms saving Recovery Key
    const prep1 = await devA.e2eeService.prepareInitialEnrollment(acctA, regA.deviceId);
    assert.ok(prep1.recoveryKey.startsWith('VOSN-'));
    // Recovery Key MUST NEVER be persisted in localStorage / preferences
    const serializedStorage = JSON.stringify(Array.from(devA.rawStorage.entries()));
    assert.equal(serializedStorage.includes(prep1.recoveryKey), false);

    // Refresh mid-enrollment: server is still uninitialized -> no partial enrollment committed
    const stateAfterRefresh = await devA.e2eeService.refreshState(acctA, regA.deviceId);
    assert.equal(stateAfterRefresh.serverState?.initialized, false);
    assert.equal(stateAfterRefresh.readiness.ready, false);

    // Attempting completion without explicit save confirmation MUST fail
    await assert.rejects(
      () =>
        devA.e2eeService.completeInitialEnrollment({
          account: acctA,
          deviceId: regA.deviceId,
          recoveryKey: prep1.recoveryKey,
          userConfirmedSaved: false,
        }),
      /confirm that you have saved your Recovery Key/i,
    );

    // Complete initial enrollment with explicit confirmation
    const enrolledA = await devA.e2eeService.completeInitialEnrollment({
      account: acctA,
      deviceId: regA.deviceId,
      recoveryKey: prep1.recoveryKey,
      userConfirmedSaved: true,
    });
    assert.equal(enrolledA.serverState?.initialized, true);
    assert.equal(enrolledA.serverState?.currentKeyVersion, 1);
    assert.equal(enrolledA.serverState?.deviceStatus, 'authorized');
    assert.equal(enrolledA.readiness.ready, true);
    assert.equal(devA.premiumService.isSensitiveSyncReady(), true);

    // Now explicit opt-in succeeds and sensitive reflection syncs as ciphertext-only!
    const enabledOptIn = devA.premiumService.updateSyncConsents({
      multiDeviceSyncEnabled: true,
      syncReflections: true,
      syncCoachHistory: true,
    });
    assert.equal(enabledOptIn.syncReflections, true);
    assert.equal(enabledOptIn.syncCoachHistory, true);

    devA.snapshot.reflections.push({
      id: 'ref-w4-1',
      date: '2026-11-30',
      prompt: 'Evening check-in',
      content: 'PRIVATE_SENSITIVE_WINDOW4_SECRET',
      energyLevel: 4,
      gratitudeOrWin: 'Completed E2EE enrollment',
      createdAt: '2026-11-30T15:05:00.000Z',
    });

    const syncOutcomeA = await devA.premiumService.runSyncNow(acctA);
    assert.ok(syncOutcomeA.pushedCount >= 1);

    // Verify D1 stores ONLY ciphertext (never plaintext reflection)
    const d1Ref = await server.db
      .prepare('SELECT payload_json, encrypted_payload_json FROM sync_records WHERE entity_id = ?')
      .bind('ref-w4-1')
      .first<{ payload_json: string | null; encrypted_payload_json: string | null }>();
    assert.equal(d1Ref?.payload_json, null);
    assert.ok(d1Ref?.encrypted_payload_json && !d1Ref.encrypted_payload_json.includes('PRIVATE_SENSITIVE_WINDOW4_SECRET'));

    // Device B signs in and requests enrollment -> pending_approval with SAS (never auto-approved)
    const devB = server.createBrowserClient('dev_w4_beta', 'iPad Browser');
    const loginB = await devB.premiumService.loginAccount({
      email: 'w4user@example.com',
      password: 'StrongPassword123!',
    });
    const reqB = await devB.e2eeService.requestDeviceEnrollment(loginB.user, loginB.deviceId);
    assert.equal(reqB.device.enrollmentStatus, 'pending_approval');
    assert.equal(reqB.deviceSas, formatShortAuthString(reqB.device.publicKeyFingerprint));
    assert.equal(devB.e2eeService.isSensitiveSyncReady(), false);

    // Authorized Device A sees pending Device B and approves it
    const stateAWithPending = await devA.e2eeService.refreshState(acctA, regA.deviceId);
    const pendingB = stateAWithPending.serverState?.pendingDevices?.find((d) => d.deviceId === 'dev_w4_beta');
    assert.ok(pendingB, 'Authorized device A should see pending device B');

    await devA.e2eeService.approvePendingDevice({
      account: acctA,
      approverDeviceId: regA.deviceId,
      targetDevice: pendingB,
    });

    // Device B refreshes, unlocks E2EE key ring, pulls & decrypts the private reflection!
    const stateBAuth = await devB.e2eeService.refreshState(loginB.user, loginB.deviceId);
    assert.equal(stateBAuth.readiness.ready, true);
    devB.premiumService.updateSyncConsents({ multiDeviceSyncEnabled: true, syncReflections: true });
    await devB.premiumService.runSyncNow(loginB.user);
    assert.equal(devB.snapshot.reflections[0]?.content, 'PRIVATE_SENSITIVE_WINDOW4_SECRET');

    // Device A revokes Device B -> rotationRequired=true -> sensitive sync gate locks until rotated!
    const revokeRes = await devA.premiumService.revokeDevice('dev_w4_beta');
    assert.equal(revokeRes?.revoked, true);
    assert.equal(revokeRes?.rotationRequired, true);

    const stateARotationNeeded = await devA.e2eeService.refreshState(acctA, regA.deviceId);
    assert.equal(stateARotationNeeded.serverState?.rotationRequired, true);
    assert.equal(stateARotationNeeded.readiness.ready, false);
    assert.ok(stateARotationNeeded.readiness.missingPrerequisites.includes('rotation_not_required'));

    // Rotate encryption key to v2 with a fresh Recovery Key
    const newRecoveryKey = devA.e2eeService.prepareKeyRotationRecoveryKey();
    const rotatedState = await devA.e2eeService.rotateAccountKeys({
      account: acctA,
      actorDeviceId: regA.deviceId,
      recoveryKey: newRecoveryKey,
      userConfirmedSaved: true,
    });
    assert.equal(rotatedState.serverState?.currentKeyVersion, 2);
    assert.equal(rotatedState.serverState?.rotationRequired, false);
    assert.equal(rotatedState.readiness.ready, true);

    // Device C tests Recovery Key restoration: invalid key fails cleanly, valid new key succeeds!
    const devC = server.createBrowserClient('dev_w4_gamma', 'Linux Laptop');
    const loginC = await devC.premiumService.loginAccount({
      email: 'w4user@example.com',
      password: 'StrongPassword123!',
    });
    await assert.rejects(
      () =>
        devC.e2eeService.recoverWithRecoveryKey({
          account: loginC.user,
          deviceId: loginC.deviceId,
          recoveryKey: 'VOSN-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000',
        }),
      /not valid for this account/i,
    );

    const recoveredC = await devC.e2eeService.recoverWithRecoveryKey({
      account: loginC.user,
      deviceId: loginC.deviceId,
      recoveryKey: newRecoveryKey,
    });
    assert.equal(recoveredC.serverState?.deviceStatus, 'authorized');
    assert.equal(recoveredC.serverState?.currentKeyVersion, 2);
    assert.equal(recoveredC.readiness.ready, true);

    await devA.e2eeService.clearInMemoryState();
    await devB.e2eeService.clearInMemoryState();
    await devC.e2eeService.clearInMemoryState();
    server.db.close();
  });

  it('3. Integrates sessions, revoke-all, email delivery unavailable vs configured states, export, and confirmed account deletion', async () => {
    const nowMs = Date.parse('2026-11-30T16:00:00.000Z');
    // Unconfigured email provider first -> must return EMAIL_DELIVERY_NOT_CONFIGURED (never fake success)
    const serverNoEmail = createTestServer({ now: () => nowMs });
    const c1 = serverNoEmail.createBrowserClient('dev_s1', 'Primary Browser');
    await c1.premiumService.registerAccount({
      email: 'acct@example.com',
      password: 'Password123!',
      displayName: 'Session Tester',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });

    await assert.rejects(
      () => c1.premiumService.requestEmailVerification('acct@example.com'),
      (err: unknown) => (err as { code?: string })?.code === 'EMAIL_DELIVERY_NOT_CONFIGURED',
    );
    await assert.rejects(
      () => c1.premiumService.requestPasswordRecovery('acct@example.com'),
      (err: unknown) => (err as { code?: string })?.code === 'EMAIL_DELIVERY_NOT_CONFIGURED',
    );

    // Second browser signs in -> listSessions shows 2, revokeAllOtherSessions revokes the second
    const c2 = serverNoEmail.createBrowserClient('dev_s2', 'Secondary Browser');
    await c2.premiumService.loginAccount({
      email: 'acct@example.com',
      password: 'Password123!',
    });

    const sessions = await c1.premiumService.listSessions();
    assert.equal(sessions.length, 2);
    const revoked = await c1.premiumService.revokeAllOtherSessions();
    assert.equal(revoked.revokedOtherSessions, 1);

    // Export and delete cloud account
    const exported = await c1.premiumService.exportCloudAccount();
    assert.equal(exported.account.email, 'acct@example.com');
    const delReceipt = await c1.premiumService.deleteCloudAccount();
    assert.equal(delReceipt.status, 'deleted');
    assert.ok(delReceipt.backupPurgeScheduledByIso);
    serverNoEmail.db.close();

    // Configured email provider -> verification updates account.emailVerifiedAtIso!
    const sentTokens: string[] = [];
    const serverWithEmail = createTestServer({
      now: () => nowMs,
      emailProvider: {
        configured: true,
        async sendVerificationEmail({ token }) {
          sentTokens.push(token);
        },
        async sendPasswordRecoveryEmail({ token }) {
          sentTokens.push(token);
        },
      },
    });
    const c3 = serverWithEmail.createBrowserClient('dev_s3', 'Verified Browser');
    const reg3 = await c3.premiumService.registerAccount({
      email: 'verify@example.com',
      password: 'Password123!',
      displayName: 'Verify User',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });
    assert.equal(reg3.user.emailVerifiedAtIso ?? null, null);

    await c3.premiumService.requestEmailVerification('verify@example.com');
    assert.equal(sentTokens.length, 1);
    const confirmRes = await c3.premiumService.confirmEmailVerification(sentTokens[0]);
    assert.equal(confirmRes.verified, true);

    const sessionAfterVerify = await c3.premiumService.checkSession();
    assert.ok(sessionAfterVerify.user?.emailVerifiedAtIso, 'emailVerifiedAtIso should be populated after confirmation');
    serverWithEmail.db.close();
  });

  it('4. evaluateSensitiveSyncReadiness strictly rejects any single missing prerequisite', () => {
    const base = {
      webCryptoSupported: true,
      deviceKeypairPersisted: true,
      accountInitialized: true,
      hasRecoveryBlob: true,
      deviceStatus: 'authorized' as const,
      currentKeyVersion: 1,
      hasCurrentKeyVersionUnlocked: true,
      rotationRequired: false,
    };
    assert.equal(evaluateSensitiveSyncReadiness(base).ready, true);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, webCryptoSupported: false }).ready, false);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, deviceKeypairPersisted: false }).ready, false);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, accountInitialized: false }).ready, false);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, hasRecoveryBlob: false }).ready, false);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, deviceStatus: 'pending_approval' }).ready, false);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, hasCurrentKeyVersionUnlocked: false }).ready, false);
    assert.equal(evaluateSensitiveSyncReadiness({ ...base, rotationRequired: true }).ready, false);
  });

  it('5. Cross-window regression: ACCOUNT_DELETED during recoveryPush preserves halted cursor instead of overwriting with active cursor', async () => {
    const nowMs = Date.parse('2026-11-30T17:10:00.000Z');
    const server = createTestServer({ now: () => nowMs });
    const client = server.createBrowserClient('dev_rec_halt', 'MacBook');
    const reg = await client.premiumService.registerAccount({
      email: 'rechalt@example.com',
      password: 'StrongPassword123!',
      displayName: 'Recovery Halt User',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });
    client.premiumService.updateSyncConsents({ multiDeviceSyncEnabled: true });

    // Seed a local goal and wrap backend.pushSyncBatch: first call -> EXPIRED_MUTATION_REPLAY, second call (recoveryPush) -> ACCOUNT_DELETED
    client.snapshot.goals.push({
      id: 'goal-rec-1',
      title: 'Local Unaccepted Goal',
      description: 'Edited offline',
      category: 'Focus',
      horizon: 'short',
      status: 'active',
      priority: 'medium',
      linkedHabitIds: [],
      notes: '',
      reflections: [],
      targetDate: '2026-12-31',
      createdAt: '2026-11-30T17:00:00.000Z',
      updatedAt: '2026-11-30T17:00:00.000Z',
    });

    const origPush = client.backend.pushSyncBatch.bind(client.backend);
    let pushCalls = 0;
    client.backend.pushSyncBatch = async (batch) => {
      pushCalls += 1;
      if (pushCalls === 1) {
        const err = new Error('Expired mutation replay') as Error & { status?: number; code?: string };
        err.status = 409;
        err.code = 'EXPIRED_MUTATION_REPLAY';
        throw err;
      }
      if (pushCalls === 2) {
        const err = new Error('Account deleted') as Error & { status?: number; code?: string };
        err.status = 403;
        err.code = 'ACCOUNT_DELETED';
        throw err;
      }
      return origPush(batch);
    };

    const outcome = await client.premiumService.runSyncNow(reg.user);
    assert.equal(pushCalls, 2);
    assert.equal(outcome.haltedReason, 'ACCOUNT_DELETED');
    assert.equal(outcome.serverSeq, 0);

    const savedCursor = await client.syncStorage.getCursorState();
    assert.equal(savedCursor?.accountDeleted, true);
    assert.equal(savedCursor?.accountIdHash, null);
    assert.equal((await client.syncStorage.getAllOutboxEntries()).length, 0);
    server.db.close();
  });

  it('6. Cross-window regression: resolveManualConflict blocks sensitive keep_local upload when Sensitive Sync Gate is unsatisfied (e.g. rotationRequired)', async () => {
    const nowMs = Date.parse('2026-11-30T17:20:00.000Z');
    const server = createTestServer({ now: () => nowMs });
    const devA = server.createBrowserClient('dev_gate_a', 'MacBook');
    const regA = await devA.premiumService.registerAccount({
      email: 'gateconflict@example.com',
      password: 'StrongPassword123!',
      displayName: 'Gate User',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });

    // Enroll Device A and enable sensitive reflection sync
    const prep = await devA.e2eeService.prepareInitialEnrollment(regA.user, regA.deviceId);
    await devA.e2eeService.completeInitialEnrollment({
      account: regA.user,
      deviceId: regA.deviceId,
      recoveryKey: prep.recoveryKey,
      userConfirmedSaved: true,
    });
    devA.premiumService.updateSyncConsents({ multiDeviceSyncEnabled: true, syncReflections: true });

    // Enroll & approve Device B, then revoke Device B so rotationRequired=true (gate becomes FALSE while keyRing is still attached!)
    const devB = server.createBrowserClient('dev_gate_b', 'iPhone');
    const loginB = await devB.premiumService.loginAccount({
      email: 'gateconflict@example.com',
      password: 'StrongPassword123!',
    });
    await devB.e2eeService.requestDeviceEnrollment(loginB.user, loginB.deviceId);
    const stA = await devA.e2eeService.refreshState(regA.user, regA.deviceId);
    const pendB = stA.serverState?.pendingDevices?.find((d) => d.deviceId === 'dev_gate_b');
    assert.ok(pendB);
    await devA.e2eeService.approvePendingDevice({ account: regA.user, approverDeviceId: regA.deviceId, targetDevice: pendB });
    await devA.premiumService.revokeDevice('dev_gate_b');
    const afterRevoke = await devA.e2eeService.refreshState(regA.user, regA.deviceId);
    assert.equal(afterRevoke.serverState?.rotationRequired, true);
    assert.equal(devA.e2eeService.isSensitiveSyncReady(), false);

    // Seed a reflection & manual conflict for it
    devA.snapshot.reflections.push({
      id: 'ref-conflict-1',
      date: '2026-11-30',
      prompt: 'Check-in',
      content: 'LOCAL_PRE_ROTATION_SENSITIVE_TEXT',
      energyLevel: 4,
      gratitudeOrWin: 'Win',
      createdAt: '2026-11-30T17:20:00.000Z',
    });
    await devA.syncStorage.putConflict({
      id: 'reflection:ref-conflict-1',
      entityType: 'reflection',
      entityId: 'ref-conflict-1',
      localPayload: null,
      serverRecord: {
        entityType: 'reflection',
        entityId: 'ref-conflict-1',
        version: 2,
        serverSeq: 5,
        syncEpoch: 1,
        updatedAtMs: nowMs,
      },
      conflict: {
        mutationId: 'm-old',
        entityType: 'reflection',
        entityId: 'ref-conflict-1',
        clientBaseVersion: 1,
        serverVersion: 2,
        resolution: 'manual_merge_required',
        winner: 'manual',
        reason: 'version_mismatch',
      },
      detectedAtIso: new Date(nowMs).toISOString(),
    });

    await assert.rejects(
      () => devA.premiumService.resolveManualConflict(regA.user, 'reflection:ref-conflict-1', 'keep_local'),
      /Sensitive encrypted sync prerequisites are not satisfied/i,
    );
    assert.equal((await devA.syncStorage.getAllOutboxEntries()).length, 0);
    await devA.e2eeService.clearInMemoryState();
    await devB.e2eeService.clearInMemoryState();
    server.db.close();
  });

  it('7. Cross-window regression: rejects AAD cross-entity ciphertext substitution during sensitive pull decryption', async () => {
    const nowMs = Date.parse('2026-11-30T17:30:00.000Z');
    const server = createTestServer({ now: () => nowMs });
    const devA = server.createBrowserClient('dev_aad_a', 'MacBook');
    const regA = await devA.premiumService.registerAccount({
      email: 'aadcheck@example.com',
      password: 'StrongPassword123!',
      displayName: 'AAD User',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });
    const prep = await devA.e2eeService.prepareInitialEnrollment(regA.user, regA.deviceId);
    await devA.e2eeService.completeInitialEnrollment({
      account: regA.user,
      deviceId: regA.deviceId,
      recoveryKey: prep.recoveryKey,
      userConfirmedSaved: true,
    });
    devA.premiumService.updateSyncConsents({ multiDeviceSyncEnabled: true, syncReflections: true });

    // Encrypt a payload legitimately bound to reflection ref-legit-1
    const legitimateEnvelope = await devA.store.encryptSensitivePayload(
      regA.user.accountIdHash,
      'reflection',
      'ref-legit-1',
      1,
      {
        id: 'ref-legit-1',
        date: '2026-11-30',
        prompt: 'Evening',
        content: 'LEGIT_REFLECTION_CONTENT',
        energyLevel: 5,
        gratitudeOrWin: 'Win',
        createdAt: '2026-11-30T17:30:00.000Z',
      },
    );

    // Malicious server substitutes ref-legit-1's encryptedPayload into entityId='ref-substituted-2'
    devA.backend.pullSyncPage = async () => ({
      syncEpoch: 1,
      snapshotHighWatermarkSeq: 1,
      cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
      hasMore: false,
      changes: [
        {
          entityType: 'reflection',
          entityId: 'ref-substituted-2',
          version: 1,
          serverSeq: 1,
          syncEpoch: 1,
          updatedAtMs: nowMs,
          encryptedPayload: legitimateEnvelope,
        },
      ],
    });

    await devA.premiumService.runSyncNow(regA.user);
    // Substituted ciphertext MUST be rejected by expectedAad check -> never written into local reflections
    assert.equal(devA.snapshot.reflections.length, 0);
    await devA.e2eeService.clearInMemoryState();
    server.db.close();
  });

  it('8. Cross-window regression: logoutAccount clears sync metadata tables while preserving local workspace data', async () => {
    const nowMs = Date.parse('2026-11-30T17:40:00.000Z');
    const server = createTestServer({ now: () => nowMs });
    const devA = server.createBrowserClient('dev_logout_a', 'MacBook');
    const regA = await devA.premiumService.registerAccount({
      email: 'logoutclean@example.com',
      password: 'StrongPassword123!',
      displayName: 'Logout User',
      termsAcceptance: TEST_TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    });
    devA.premiumService.updateSyncConsents({ multiDeviceSyncEnabled: true });

    devA.snapshot.goals.push({
      id: 'goal-stay-local',
      title: 'Keep Me Local',
      description: 'Local workspace goal',
      category: 'Focus',
      horizon: 'short',
      status: 'active',
      priority: 'medium',
      linkedHabitIds: [],
      notes: '',
      reflections: [],
      targetDate: '2026-12-31',
      createdAt: '2026-11-30T17:40:00.000Z',
      updatedAt: '2026-11-30T17:40:00.000Z',
    });
    await devA.premiumService.runSyncNow(regA.user);
    assert.ok((await devA.syncStorage.getAllEntityVersions()).length > 0);
    assert.ok(await devA.syncStorage.getCursorState());

    await devA.premiumService.logoutAccount();
    assert.equal((await devA.syncStorage.getAllOutboxEntries()).length, 0);
    assert.equal((await devA.syncStorage.getAllEntityVersions()).length, 0);
    assert.equal(await devA.syncStorage.getCursorState(), null);
    assert.equal(devA.store.loadState().multiDeviceSyncEnabled, false);
    // Local workspace data stays untouched
    assert.equal(devA.snapshot.goals.length, 1);
    assert.equal(devA.snapshot.goals[0].id, 'goal-stay-local');
    server.db.close();
  });
});
