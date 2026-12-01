import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyAdOutcome } from '../domain/adContracts';
import { evaluatePremiumExperience } from '../domain/entitlements';
import type { AuthenticatedAccount } from '../domain/premiumContracts';
import {
  canLoadAdSense,
  ensureAdSenseScriptLoaded,
  WebAdAvailabilityService,
} from '../infrastructure/ads/adSenseRuntime';
import { LocalPremiumPreferencesStore, type StorageLike } from '../infrastructure/premium/localPremiumStore';
import type { AppDataSnapshot, MeridianRepository, PremiumBackendPort } from './ports';
import { PremiumService } from './premiumService';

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

function createStubSnapshot(): AppDataSnapshot {
  const now = '2026-11-29T12:00:00.000Z';
  return {
    profile: {
      id: 'primary',
      displayName: 'Explorer',
      bio: '',
      focusAreas: [],
      onboardingCompleted: true,
      xp: 120,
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
    goals: [
      {
        id: 'g-1',
        title: 'Write daily',
        description: '',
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
      },
    ],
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
      focusRoutineSteps: [],
      usageBoundaryNote: '',
    },
    reflections: [
      {
        id: 'ref-1',
        date: '2026-11-29',
        prompt: 'What went well?',
        content: 'Deep focus session without distractions.',
        energyLevel: 4,
        gratitudeOrWin: 'Finished module',
        createdAt: now,
      },
    ],
    conversations: [],
    messages: [],
    socialSessions: [],
    wellnessEntries: [],
    outfitEntries: [],
    breathingSessions: [],
    challenges: [],
    userAchievements: [],
    progressSnapshots: [],
    xpLedger: [
      {
        id: 'xp-1',
        idempotencyKey: 'habit:h1:2026-11-29',
        sourceType: 'habit_completion',
        sourceEntityId: 'h1',
        sessionDayId: '2026-11-29',
        xpAmount: 20,
        status: 'committed',
        label: 'Morning walk',
        reversible: false,
        createdAt: now,
        updatedAt: now,
        committedAt: now,
      },
    ],
    daySessions: [],
  };
}

describe('Meridian Premium Mode — Toggle Persistence, Free Mode Zero-Cloud, AdSense Classification & Sync Client', () => {
  it('1. Persists Premium Mode preference locally and keeps premiumModeEnabled strictly separate from hasPremiumEntitlement', () => {
    const storage = createMemoryStorage();
    const store1 = new LocalPremiumPreferencesStore(storage);
    assert.equal(store1.loadState().premiumModeEnabled, false);

    store1.saveState({ premiumModeEnabled: true });

    // Simulate reload with a fresh store instance over the same storage
    const store2 = new LocalPremiumPreferencesStore(storage);
    assert.equal(store2.loadState().premiumModeEnabled, true);

    // Evaluate experience: Free Preview enables features & ads, while hasPremiumEntitlement stays FALSE
    const previewExp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(previewExp.premiumModeEnabled, true);
    assert.equal(previewExp.hasPremiumEntitlement, false);
    assert.equal(previewExp.showPremiumFeatures, true);
    assert.equal(previewExp.shouldShowAds, true);
    assert.equal(previewExp.canRunMultiDeviceSync, false);
    assert.equal(previewExp.isStrictlyLocalFirst, true);

    // Paid Premium tier: Premium features enabled, ZERO ads
    const paidExp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: true,
      previewModeFreeForAll: true,
      isAuthenticated: true,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(paidExp.showPremiumFeatures, true);
    assert.equal(paidExp.shouldShowAds, false);

    // Disabling Premium Mode hides Premium features & ads and keeps local data strictly local-first
    const freeExp = evaluatePremiumExperience({
      premiumModeEnabled: false,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: true,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: true,
      coachHistorySyncConsent: true,
      adBlockRestricted: false,
    });
    assert.equal(freeExp.showPremiumFeatures, false);
    assert.equal(freeExp.shouldShowAds, false);
    assert.equal(freeExp.canRunMultiDeviceSync, false);
    assert.equal(freeExp.isStrictlyLocalFirst, true);

    // Enabling Free Premium via PremiumService must NEVER grant advertising consent.
    const repo = { loadAll: async () => createStubSnapshot() } as unknown as MeridianRepository;
    const svc = new PremiumService({
      repository: repo,
      backend: {} as unknown as PremiumBackendPort,
      store: store2,
    });
    store2.saveState({ adConsentGranted: false, premiumModeEnabled: false });
    const activated = svc.setPremiumModeEnabled(true);
    assert.equal(activated.premiumModeEnabled, true);
    assert.equal(activated.adConsentGranted, false);
    assert.equal(activated.adConsentState, 'denied');
  });

  it('1b. Advertising consent defaults to unknown/denied, requires an explicit grant, and cannot load scripts before consent', async () => {
    const storage = createMemoryStorage();
    const store = new LocalPremiumPreferencesStore(storage);
    const initial = store.loadState();
    assert.equal(initial.adConsentGranted, false);
    assert.equal(initial.adConsentState, 'unknown');

    // Legacy implicit true without a decision timestamp must not become valid consent.
    const legacy = createMemoryStorage();
    legacy.setItem(
      'meridian_premium_state_v1',
      JSON.stringify({ premiumModeEnabled: true, adConsentGranted: true }),
    );
    const legacyStore = new LocalPremiumPreferencesStore(legacy);
    const legacyState = legacyStore.loadState();
    assert.equal(legacyState.adConsentGranted, false);
    assert.equal(legacyState.adConsentState, 'unknown');

    // Explicit grant persists as granted with a decision timestamp.
    const repo = { loadAll: async () => createStubSnapshot() } as unknown as MeridianRepository;
    const svc = new PremiumService({
      repository: repo,
      backend: {} as unknown as PremiumBackendPort,
      store,
    });
    const granted = svc.setAdConsentGranted(true);
    assert.equal(granted.adConsentGranted, true);
    assert.equal(granted.adConsentState, 'granted');
    assert.ok(granted.adConsentDecidedAtIso);

    // Explicit denial also persists and remains non-granted.
    const denied = svc.setAdConsentGranted(false);
    assert.equal(denied.adConsentGranted, false);
    assert.equal(denied.adConsentState, 'denied');

    // Denied consent cannot pass the script/network gate.
    assert.equal(
      canLoadAdSense({
        publisherId: 'ca-pub-1234567890123456',
        slots: { dashboard_footer: '1234567' },
        consentGranted: false,
      }),
      false,
    );
    assert.equal(
      canLoadAdSense({
        publisherId: 'ca-pub-1234567890123456',
        slots: { dashboard_footer: '1234567' },
        consentGranted: true,
      }),
      true,
    );

    // Denied/unknown consent short-circuits before any fetch or script load.
    let fetchCalls = 0;
    const adService = new WebAdAvailabilityService({
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response('', { status: 200 });
      },
      overrideConfig: (consentGranted) => ({
        publisherId: 'ca-pub-1234567890123456',
        slots: { dashboard_footer: '1234567' },
        consentGranted,
      }),
    });
    const noConsentResult = await adService.probeAvailability({
      consentGranted: false,
      placementId: 'dashboard_footer',
    });
    assert.equal(noConsentResult.status, 'consent_unavailable');
    assert.equal(noConsentResult.shouldRestrictPremiumAdFeatures, false);
    assert.equal(fetchCalls, 0, 'no advertising request may be made without consent');

    // Even a direct call to the exported script loader cannot inject a script without consent.
    const globalWithDom = globalThis as unknown as {
      document?: unknown;
      window?: unknown;
    };
    const originalDocument = globalWithDom.document;
    const originalWindow = globalWithDom.window;
    let appendedScripts = 0;
    globalWithDom.document = {
      head: {
        appendChild: () => {
          appendedScripts += 1;
        },
      },
      querySelector: () => null,
    } as unknown as Document;
    globalWithDom.window = {} as unknown as Window & typeof globalThis;
    try {
      const scriptResult = await ensureAdSenseScriptLoaded('ca-pub-1234567890123456', false);
      assert.equal(scriptResult, 'failed');
      assert.equal(appendedScripts, 0, 'ad script must not be injected without explicit consent');
    } finally {
      if (originalDocument === undefined) delete globalWithDom.document;
      else globalWithDom.document = originalDocument;
      if (originalWindow === undefined) delete globalWithDom.window;
      else globalWithDom.window = originalWindow;
    }
  });

  it('2. Guarantees Free Mode performs ZERO backend API calls', async () => {
    const storage = createMemoryStorage();
    const store = new LocalPremiumPreferencesStore(storage);
    const calls: string[] = [];
    const backend = new Proxy(
      {},
      {
        get(_target, prop) {
          return async () => {
            calls.push(String(prop));
            throw new Error(`Unexpected backend call in Free Mode: ${String(prop)}`);
          };
        },
      },
    ) as unknown as PremiumBackendPort;

    const repo = { loadAll: async () => createStubSnapshot() } as unknown as MeridianRepository;
    const service = new PremiumService({ repository: repo, backend, store });

    // Free Mode is default
    const session = await service.checkSession();
    assert.equal(session.authenticated, false);
    assert.equal(calls.length, 0);

    // Attempting sync while Free Mode is active throws locally with 0 backend calls
    const dummyAccount: AuthenticatedAccount = {
      userId: 'u1',
      accountIdHash: 'h1',
      email: 'a@b.com',
      displayName: 'A',
      handle: 'a',
      publicBio: '',
      equippedBadgeId: null,
      status: 'active',
      syncEpoch: 1,
      hasPremiumEntitlement: false,
      subscriptionStatus: 'preview_free',
      createdAtIso: new Date().toISOString(),
    };
    await assert.rejects(() => service.runSyncNow(dummyAccount), /disabled/i);
    assert.equal(calls.length, 0);
  });

  it('3. Accurately classifies AdSense failure modes and never misclassifies network/config/consent/no-fill/script errors as ad-blocking', () => {
    // Missing configuration -> config_missing, NOT ad blocker
    const missingCfg = classifyAdOutcome({
      isOnline: true,
      configValid: false,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(missingCfg.status, 'config_missing');
    assert.equal(missingCfg.isAdBlockerDetected, false);
    assert.equal(missingCfg.shouldRestrictPremiumAdFeatures, false);

    // Consent not granted -> consent_unavailable, NOT ad blocker
    const noConsent = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: false,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(noConsent.status, 'consent_unavailable');
    assert.equal(noConsent.isAdBlockerDetected, false);

    // Offline / network failure -> network_error, NOT ad blocker
    const offline = classifyAdOutcome({
      isOnline: false,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: true,
      networkProbeSucceeded: false,
      adResourceBlocked: true,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(offline.status, 'network_error');
    assert.equal(offline.isAdBlockerDetected, false);

    // Empty ad inventory -> no_fill, NOT ad blocker
    const noFill = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: false,
      networkProbeSucceeded: true,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: true,
    });
    assert.equal(noFill.status, 'no_fill');
    assert.equal(noFill.isAdBlockerDetected, false);

    // Generic script error without corroborating blocking evidence -> script_error, NOT ad blocker
    const scriptErr = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: true,
      networkProbeSucceeded: false,
      adResourceBlocked: false,
      baitElementHidden: false,
      slotUnfilled: false,
    });
    assert.equal(scriptErr.status, 'script_error');
    assert.equal(scriptErr.isAdBlockerDetected, false);

    // Genuine ad blocker (network works, ad resource specifically blocked) -> ad_blocked
    const blocked = classifyAdOutcome({
      isOnline: true,
      configValid: true,
      consentGranted: true,
      scriptLoadFailed: true,
      networkProbeSucceeded: true,
      adResourceBlocked: true,
      baitElementHidden: true,
      slotUnfilled: false,
    });
    assert.equal(blocked.status, 'ad_blocked');
    assert.equal(blocked.isAdBlockerDetected, true);
    assert.equal(blocked.shouldRestrictPremiumAdFeatures, true);

    // Even when ad-blocked, essential account settings, local data, export, and deletion remain accessible
    const restrictedExp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: true,
      isAuthenticated: true,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: true,
    });
    assert.equal(restrictedExp.adDependentFeaturesRestricted, true);
    assert.equal(restrictedExp.essentialAccountControlsAccessible, true);
  });

  it('4. Enforces sensitive-entity opt-in consent and AES-256-GCM client-side encryption during Premium sync', async () => {
    const storage = createMemoryStorage();
    const store = new LocalPremiumPreferencesStore(storage);
    const pushedMutations: Array<{ entityType: string; payload?: unknown; encryptedPayload?: unknown }> = [];

    const backend = {
      async pushSyncBatch(batch: { mutations: Array<{ entityType: string; entityId: string; mutationId: string; payload?: unknown; encryptedPayload?: unknown }> }) {
        pushedMutations.push(...batch.mutations);
        return {
          accepted: batch.mutations.map((m, idx) => ({
            mutationId: m.mutationId,
            entityType: m.entityType,
            entityId: m.entityId,
            version: 1,
            serverSeq: idx + 1,
          })),
          duplicateMutationIds: [],
          conflicts: [],
          cursor: { serverSeq: batch.mutations.length, syncEpoch: 1, updatedAtIso: new Date().toISOString() },
          syncEpoch: 1,
        };
      },
      async pullSyncPage() {
        return {
          syncEpoch: 1,
          snapshotHighWatermarkSeq: pushedMutations.length,
          cursor: { serverSeq: pushedMutations.length, syncEpoch: 1, updatedAtIso: new Date().toISOString() },
          changes: [],
          hasMore: false,
        };
      },
    } as unknown as PremiumBackendPort;

    const repo = { loadAll: async () => createStubSnapshot() } as unknown as MeridianRepository;
    const service = new PremiumService({
      repository: repo,
      backend,
      store,
      crossDeviceE2eeKeySharingReady: true,
    });
    const acct: AuthenticatedAccount = {
      userId: 'usr-1',
      accountIdHash: 'acct-hash-1',
      email: 'u@example.com',
      displayName: 'Explorer',
      handle: 'explorer',
      publicBio: '',
      equippedBadgeId: null,
      status: 'active',
      syncEpoch: 1,
      hasPremiumEntitlement: false,
      subscriptionStatus: 'preview_free',
      createdAtIso: new Date().toISOString(),
    };

    // Enable Premium Mode + Multi-Device Sync (reflections consent stays FALSE by default)
    service.setPremiumModeEnabled(true);
    service.updateSyncConsents({ multiDeviceSyncEnabled: true });

    await service.runSyncNow(acct);
    assert.ok(pushedMutations.some((m) => m.entityType === 'goal'));
    assert.ok(pushedMutations.some((m) => m.entityType === 'xp_ledger_entry'));
    assert.equal(pushedMutations.some((m) => m.entityType === 'reflection'), false);

    // Now explicitly opt into reflections -> uploaded ONLY as encryptedPayload (no plaintext payload)
    pushedMutations.length = 0;
    service.updateSyncConsents({ syncReflections: true });
    await service.runSyncNow(acct);

    const refMut = pushedMutations.find((m) => m.entityType === 'reflection');
    assert.ok(refMut, 'Expected encrypted reflection mutation after explicit consent');
    assert.equal(refMut.payload, undefined);
    assert.ok(refMut.encryptedPayload, 'Sensitive entity must carry AES-256-GCM encryptedPayload');
  });
});
