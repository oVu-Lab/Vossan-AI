import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluatePremiumExperience } from '../../domain/entitlements';
import { LocalPremiumPreferencesStore, type StorageLike } from '../premium/localPremiumStore';
import {
  WebPwaLifecycleManager,
  type BroadcastChannelLike,
  type RegisterSwCallbacks,
} from './pwaLifecycleManager';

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

function createChannelBus() {
  const peers = new Set<BroadcastChannelLike>();
  return (_name: string): BroadcastChannelLike => {
    const ch: BroadcastChannelLike = {
      onmessage: null,
      postMessage(message: unknown) {
        for (const peer of peers) {
          if (peer !== ch && peer.onmessage) {
            peer.onmessage({ data: message } as MessageEvent);
          }
        }
      },
      close() {
        peers.delete(ch);
      },
    };
    peers.add(ch);
    return ch;
  };
}

describe('WebPwaLifecycleManager & Multi-Tab / Device Identity Safety', () => {
  it('registers SW, surfaces update prompt without auto-reloading, and coordinates DB close across tabs on applyUpdate', async () => {
    const bus = createChannelBus();
    let capturedCallbacksA: RegisterSwCallbacks | null = null;
    let dbClosedA = 0;
    let dbClosedB = 0;
    let reloadedA = 0;
    let reloadedB = 0;
    let swUpdateTriggered = 0;
    const postedSwMessages: unknown[] = [];

    const fakeRegistration = {
      waiting: {
        postMessage: (msg: unknown) => postedSwMessages.push(msg),
      },
      update: async () => undefined,
    } as unknown as ServiceWorkerRegistration;

    const tabA = new WebPwaLifecycleManager({
      broadcastChannelFactory: bus,
      onPrepareDbClose: () => {
        dbClosedA += 1;
      },
      onReload: () => {
        reloadedA += 1;
      },
      registerSwFn: (cb) => {
        capturedCallbacksA = cb;
        cb.onRegisteredSW?.('/sw.js', fakeRegistration);
        cb.onOfflineReady?.();
        return async () => {
          swUpdateTriggered += 1;
        };
      },
    });

    const tabB = new WebPwaLifecycleManager({
      broadcastChannelFactory: bus,
      onPrepareDbClose: () => {
        dbClosedB += 1;
      },
      onReload: () => {
        reloadedB += 1;
      },
      registerSwFn: (cb) => {
        cb.onRegisteredSW?.('/sw.js', fakeRegistration);
        return async () => undefined;
      },
    });

    tabA.start();
    tabB.start();

    assert.equal(tabA.getUpdateState().registered, true);
    assert.equal(tabA.getUpdateState().offlineReady, true);
    assert.equal(reloadedA, 0, 'Must never auto-reload before user confirms');

    // Simulate new SW entering waiting state in Tab A
    capturedCallbacksA!.onNeedRefresh?.();
    assert.equal(tabA.getUpdateState().needRefresh, true);
    assert.equal(tabB.getUpdateState().needRefresh, true, 'Peer tab should be notified of waiting update');
    assert.equal(reloadedA, 0);
    assert.equal(reloadedB, 0);

    // User intentionally applies update in Tab A
    await tabA.applyUpdate();

    assert.deepEqual(postedSwMessages, [{ type: 'SKIP_WAITING' }]);
    assert.equal(swUpdateTriggered, 1);
    assert.ok(dbClosedA >= 1, 'Tab A must close IndexedDB before reload');
    assert.ok(dbClosedB >= 1, 'Tab B must close IndexedDB before reload');
    assert.equal(reloadedA, 1);
    assert.equal(reloadedB, 1);

    tabA.dispose();
    tabB.dispose();
  });

  it('handles SW registration failure gracefully without throwing or blocking local workspace', () => {
    const manager = new WebPwaLifecycleManager({
      registerSwFn: (cb) => {
        cb.onRegisterError?.(new Error('SW script blocked by browser policy'));
        return async () => undefined;
      },
    });
    manager.start();
    const state = manager.getUpdateState();
    assert.equal(state.registered, false);
    assert.match(state.registrationError ?? '', /SW script blocked/);
    manager.dispose();
  });

  it('allows dismissing the update banner without triggering reload', () => {
    let reloaded = 0;
    let callbacks: RegisterSwCallbacks | null = null;
    const manager = new WebPwaLifecycleManager({
      onReload: () => {
        reloaded += 1;
      },
      registerSwFn: (cb) => {
        callbacks = cb;
        return async () => undefined;
      },
    });
    manager.start();
    callbacks!.onNeedRefresh?.();
    assert.equal(manager.getUpdateState().needRefresh, true);
    manager.dismissUpdatePrompt();
    assert.equal(manager.getUpdateState().needRefresh, false);
    assert.equal(reloaded, 0);
    manager.dispose();
  });

  it('purges only unexpected non-static caches on logout while preserving Workbox precache and font caches', async () => {
    const cacheNames = new Set([
      'workbox-precache-v2-https://vossan.app/',
      'google-fonts-cache',
      'gstatic-fonts-cache',
      'unexpected-runtime-api-cache',
    ]);
    const origCaches = globalThis.caches;
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: async () => Array.from(cacheNames),
        delete: async (name: string) => cacheNames.delete(name),
      },
    });

    try {
      const manager = new WebPwaLifecycleManager();
      const deletedCount = await manager.purgeNonStaticCachesOnLogout();
      assert.equal(deletedCount, 1);
      assert.equal(cacheNames.has('workbox-precache-v2-https://vossan.app/'), true);
      assert.equal(cacheNames.has('google-fonts-cache'), true);
      assert.equal(cacheNames.has('gstatic-fonts-cache'), true);
      assert.equal(cacheNames.has('unexpected-runtime-api-cache'), false);
    } finally {
      Object.defineProperty(globalThis, 'caches', { configurable: true, value: origCaches });
    }
  });

  it('keeps a single persistent deviceId across browser tab and installed PWA and prevents offline entitlement fabrication', () => {
    const sharedStorage = createMemoryStorage();
    const browserTabStore = new LocalPremiumPreferencesStore(sharedStorage);
    const initialDeviceId = browserTabStore.loadState().deviceId;

    // Simulate reopening as installed PWA sharing origin storage
    const installedPwaStore = new LocalPremiumPreferencesStore(sharedStorage);
    const pwaDeviceId = installedPwaStore.loadState().deviceId;
    assert.equal(pwaDeviceId, initialDeviceId, 'Browser tab and installed PWA must share the same deviceId');

    // Offline unauthenticated device cannot invent paid Premium entitlement when previewModeFreeForAll is false
    const offlineExp = evaluatePremiumExperience({
      premiumModeEnabled: true,
      hasPremiumEntitlement: false,
      previewModeFreeForAll: false,
      isAuthenticated: false,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      adBlockRestricted: false,
    });
    assert.equal(offlineExp.canRunMultiDeviceSync, false);
    assert.equal(offlineExp.showPremiumFeatures, false);
  });
});
