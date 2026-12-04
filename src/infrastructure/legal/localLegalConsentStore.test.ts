import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LegalConsentService } from '../../application/legalConsentService';
import type { MeridianRepository, PremiumBackendPort } from '../../application/ports';
import { PremiumService } from '../../application/premiumService';
import { APP_CONFIG } from '../../config/appConfig';
import { evaluateTermsAcceptance, type LegalConsentState } from '../../domain/legalConsent';
import { LocalPremiumPreferencesStore, type StorageLike } from '../premium/localPremiumStore';
import {
  LEGAL_CONSENT_STORAGE_KEY,
  LocalLegalConsentStore,
  type LegalConsentBroadcastChannelLike,
  type LegalConsentStorageLike,
  type LegalConsentWindowEventTargetLike,
} from './localLegalConsentStore';

function createMemoryStorage(): StorageLike & LegalConsentStorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createMockBroadcastHub() {
  const channels = new Set<{
    name: string;
    listeners: Set<(event: { data: unknown }) => void>;
    closed: boolean;
  }>();

  return (channelName: string): LegalConsentBroadcastChannelLike => {
    const entry = {
      name: channelName,
      listeners: new Set<(event: { data: unknown }) => void>(),
      closed: false,
    };
    channels.add(entry);

    return {
      postMessage(message: unknown) {
        if (entry.closed) return;
        for (const peer of channels) {
          if (peer === entry || peer.closed || peer.name !== channelName) continue;
          for (const listener of peer.listeners) {
            listener({ data: message });
          }
        }
      },
      close() {
        entry.closed = true;
        entry.listeners.clear();
        channels.delete(entry);
      },
      addEventListener(_type, listener) {
        entry.listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        entry.listeners.delete(listener);
      },
    };
  };
}

function createMockWindowTarget(): LegalConsentWindowEventTargetLike & {
  dispatchStorageEvent(key: string | null): void;
} {
  const listeners = new Set<(event: { key?: string | null }) => void>();
  return {
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
    dispatchStorageEvent(key: string | null) {
      for (const listener of listeners) {
        listener({ key });
      }
    },
  };
}

describe('LocalLegalConsentStore — persistence & fail-closed sanitization', () => {
  it('persists Terms acceptance to vossan_legal_consent_v1 across store reloads', () => {
    const storage = createMemoryStorage();
    const storeA = new LocalLegalConsentStore({ storage, windowTarget: null });
    const serviceA = new LegalConsentService({ store: storeA });

    try {
      assert.equal(serviceA.evaluateTerms().status, 'acceptance_required');
      serviceA.acceptTerms('first_use_terms', '2026-12-01T14:00:00.000Z');

      const rawPersisted = storage.getItem(LEGAL_CONSENT_STORAGE_KEY);
      assert.ok(rawPersisted, 'Expected vossan_legal_consent_v1 to be written to storage');
    } finally {
      storeA.dispose();
    }

    // Brand-new store instance B reading from the same backing storage
    const storeB = new LocalLegalConsentStore({ storage, windowTarget: null });
    try {
      const serviceB = new LegalConsentService({ store: storeB });
      const evalB = serviceB.evaluateTerms();
      assert.equal(evalB.status, 'accepted');
      assert.equal(evalB.requiresAcceptance, false);
      assert.equal(evalB.latestRecord?.policyVersion, '3.0.0');
      assert.equal(evalB.latestRecord?.acceptedAtIso, '2026-12-01T14:00:00.000Z');
    } finally {
      storeB.dispose();
    }
  });

  it('fail-closed sanitizes corrupted JSON, invalid records, and tampered optionalAnalytics.granted: true', () => {
    const storage = createMemoryStorage();
    storage.setItem(LEGAL_CONSENT_STORAGE_KEY, '{not-valid-json');

    const store = new LocalLegalConsentStore({ storage, windowTarget: null });
    try {
      const corruptedState = store.loadState();
      assert.deepEqual(corruptedState.acceptanceHistory, []);
      assert.equal(corruptedState.optionalAnalytics.available, false);
      assert.equal(corruptedState.optionalAnalytics.granted, false);
      assert.equal(evaluateTermsAcceptance(corruptedState).status, 'acceptance_required');

      // Tampered storage payload with optionalAnalytics.granted: true and invalid acceptance records
      storage.setItem(
        LEGAL_CONSENT_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: 1,
          acceptanceHistory: [
            {
              policyId: 'unknown_policy',
              policyVersion: '1.0.0',
              materialRevision: 1,
              acceptedAtIso: '2026-12-01T00:00:00.000Z',
              acceptanceType: 'first_use_terms',
            },
            {
              policyId: 'terms',
              policyVersion: '',
              materialRevision: 0,
              acceptedAtIso: '2026-12-01T00:00:00.000Z',
              acceptanceType: 'first_use_terms',
            },
            {
              policyId: 'terms',
              policyVersion: '2.0.0',
              materialRevision: 2,
              acceptedAtIso: '2026-12-01T15:00:00.000Z',
              acceptanceType: 'first_use_terms',
            },
          ],
          optionalAnalytics: {
            available: true,
            granted: true,
            note: 'Tampered',
          },
        }),
      );

      const sanitized = store.loadState();
      assert.equal(sanitized.acceptanceHistory.length, 1);
      assert.equal(sanitized.acceptanceHistory[0]!.policyId, 'terms');
      assert.equal(sanitized.optionalAnalytics.available, false);
      assert.equal(sanitized.optionalAnalytics.granted, false);
    } finally {
      store.dispose();
    }
  });
});

describe('LocalLegalConsentStore — multi-tab synchronization', () => {
  it('synchronizes acceptance across tabs via BroadcastChannel', () => {
    const storage = createMemoryStorage();
    const channelFactory = createMockBroadcastHub();

    const storeA = new LocalLegalConsentStore({
      storage,
      channelFactory,
      tabId: 'tab-a',
      windowTarget: null,
    });
    const storeB = new LocalLegalConsentStore({
      storage,
      channelFactory,
      tabId: 'tab-b',
      windowTarget: null,
    });

    const receivedInTabB: LegalConsentState[] = [];
    storeB.subscribe((next) => receivedInTabB.push(next));

    const serviceA = new LegalConsentService({ store: storeA });
    serviceA.acceptTerms('first_use_terms', '2026-12-01T16:00:00.000Z');

    assert.equal(receivedInTabB.length, 1);
    assert.equal(evaluateTermsAcceptance(receivedInTabB[0]!).status, 'accepted');
    assert.equal(evaluateTermsAcceptance(storeB.loadState()).status, 'accepted');

    storeA.dispose();
    storeB.dispose();
  });

  it('synchronizes acceptance across tabs via window storage event', () => {
    const storage = createMemoryStorage();
    const windowTarget = createMockWindowTarget();

    const storeA = new LocalLegalConsentStore({
      storage,
      channelFactory: () => {
        throw new Error('BroadcastChannel unavailable');
      },
      tabId: 'tab-a',
      windowTarget: null,
    });
    const storeB = new LocalLegalConsentStore({
      storage,
      channelFactory: () => {
        throw new Error('BroadcastChannel unavailable');
      },
      tabId: 'tab-b',
      windowTarget,
    });

    const receivedInTabB: LegalConsentState[] = [];
    storeB.subscribe((next) => receivedInTabB.push(next));

    const serviceA = new LegalConsentService({ store: storeA });
    serviceA.acceptTerms('first_use_terms', '2026-12-01T16:30:00.000Z');
    assert.equal(receivedInTabB.length, 0);

    // Unrelated storage key does not trigger listener
    windowTarget.dispatchStorageEvent('unrelated_key');
    assert.equal(receivedInTabB.length, 0);

    // Legal consent storage key immediately notifies Tab B
    windowTarget.dispatchStorageEvent(LEGAL_CONSENT_STORAGE_KEY);
    assert.equal(receivedInTabB.length, 1);
    assert.equal(evaluateTermsAcceptance(receivedInTabB[0]!).status, 'accepted');

    storeA.dispose();
    storeB.dispose();
  });
});

describe('Local-First & Premium tier isolation, independent optional consents, and withdrawal effects', () => {
  it('keeps ad consent denied by default even with the AdSense integration enabled, zero network calls on Terms acceptance, and isolates consent toggles', () => {
    // The AdSense integration is enabled for site verification, but that must not imply consent:
    // every optional consent (advertising included) still starts ungranted and stays ungranted
    // after Terms acceptance.
    assert.equal(APP_CONFIG.ads.enabled, true);

    const sharedStorage = createMemoryStorage();
    const legalStore = new LocalLegalConsentStore({ storage: sharedStorage, windowTarget: null });
    const legalService = new LegalConsentService({ store: legalStore });
    const premiumStore = new LocalPremiumPreferencesStore(sharedStorage);
    const premiumService = new PremiumService({
      repository: {} as MeridianRepository,
      backend: {} as PremiumBackendPort,
      store: premiumStore,
    });

    const initialPremium = premiumStore.loadState();
    assert.equal(initialPremium.premiumModeEnabled, false);
    assert.equal(initialPremium.adConsentState, 'unknown');
    assert.equal(initialPremium.adConsentGranted, false);
    assert.equal(initialPremium.multiDeviceSyncEnabled, false);
    assert.equal(initialPremium.syncReflections, false);
    assert.equal(initialPremium.syncCoachHistory, false);

    // Spy on globalThis.fetch to prove LegalConsentService makes zero network calls
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('Unexpected network call during local legal consent acceptance');
    }) as typeof fetch;

    try {
      const beforePremiumSnapshot = JSON.stringify(premiumStore.loadState());
      legalService.acceptTerms('first_use_terms', '2026-12-01T17:00:00.000Z');
      assert.equal(fetchCalls, 0);
      assert.equal(JSON.stringify(premiumStore.loadState()), beforePremiumSnapshot);
      assert.equal(premiumStore.loadState().premiumModeEnabled, false);
      assert.equal(premiumStore.loadState().multiDeviceSyncEnabled, false);
      assert.equal(
        premiumStore.loadState().adConsentGranted,
        false,
        'accepting Terms must never grant advertising consent',
      );
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Independent consent controls: granting ad consent does NOT enable sync flags
    const afterAdGrant = premiumService.setAdConsentGranted(true);
    assert.equal(afterAdGrant.adConsentState, 'granted');
    assert.equal(afterAdGrant.adConsentGranted, true);
    assert.equal(afterAdGrant.multiDeviceSyncEnabled, false);
    assert.equal(afterAdGrant.syncReflections, false);
    assert.equal(afterAdGrant.syncCoachHistory, false);

    // Enable multi-device sync independently, then withdraw ad consent
    const afterSyncEnable = premiumService.updateSyncConsents({ multiDeviceSyncEnabled: true });
    assert.equal(afterSyncEnable.multiDeviceSyncEnabled, true);

    const afterAdWithdraw = premiumService.setAdConsentGranted(false);
    assert.equal(afterAdWithdraw.adConsentState, 'denied');
    assert.equal(afterAdWithdraw.adConsentGranted, false);
    assert.equal(afterAdWithdraw.multiDeviceSyncEnabled, true);

    // Withdrawing multiDeviceSyncEnabled disables sync cleanly without affecting Terms acceptance
    const afterSyncWithdraw = premiumService.updateSyncConsents({ multiDeviceSyncEnabled: false });
    assert.equal(afterSyncWithdraw.multiDeviceSyncEnabled, false);
    assert.equal(legalService.evaluateTerms().status, 'accepted');
    assert.equal(legalService.getState().acceptanceHistory.length, 1);

    legalStore.dispose();
  });
});
