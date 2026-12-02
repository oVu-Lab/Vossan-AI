import type { PwaLifecyclePort } from '../../application/ports';
import {
  describeStoragePersistenceGuidance,
  detectPwaPlatform,
  validateSwMessage,
  type PwaUpdateState,
  type StoragePersistenceInfo,
} from '../../domain/pwaContracts';

const PWA_BROADCAST_CHANNEL = 'vossan-pwa-lifecycle-v1';
const MIN_VISIBILITY_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const ALLOWED_STATIC_CACHE_PREFIXES = [
  'workbox-precache',
  'google-fonts-cache',
  'gstatic-fonts-cache',
];

export interface RegisterSwCallbacks {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onOfflineReady?: () => void;
  onRegisteredSW?: (swUrl: string, registration: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (error: unknown) => void;
}

export type RegisterSwFn = (callbacks: RegisterSwCallbacks) => (reloadPage?: boolean) => Promise<void>;

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

export interface WebPwaLifecycleOptions {
  registerSwFn?: RegisterSwFn;
  onPrepareDbClose?: () => void;
  onReload?: () => void;
  broadcastChannelFactory?: (name: string) => BroadcastChannelLike | null;
  now?: () => number;
}

/**
 * Production Service Worker, Update Lifecycle, Multi-Tab Coordination,
 * and Storage Persistence Manager (L2 Infrastructure).
 *
 * Safety invariants:
 * - Never auto-reloads active work; waits for explicit user confirmation (`applyUpdate()`).
 * - Coordinates `meridianDb.close()` across all open tabs via BroadcastChannel before activating a waiting SW.
 * - Validates all outgoing SW messages against a strict allowlist (`validateSwMessage`).
 * - Never polls aggressively; checks for updates on visibility resume at most once per 30 minutes.
 * - `purgeNonStaticCachesOnLogout()` removes any unexpected non-static caches while preserving Workbox precache.
 */
export class WebPwaLifecycleManager implements PwaLifecyclePort {
  private state: PwaUpdateState;
  private readonly listeners = new Set<(state: PwaUpdateState) => void>();
  private readonly options: WebPwaLifecycleOptions;
  private registration: ServiceWorkerRegistration | null = null;
  private updateSwTrigger: ((reloadPage?: boolean) => Promise<void>) | null = null;
  private channel: BroadcastChannelLike | null = null;
  private started = false;
  private disposed = false;
  private reloading = false;
  private lastVisibilityCheckMs = 0;
  private cleanupHandlers: Array<() => void> = [];

  constructor(options: WebPwaLifecycleOptions = {}) {
    this.options = options;
    const swSupported =
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    this.state = {
      swSupported,
      registered: false,
      offlineReady: false,
      needRefresh: false,
      applyingUpdate: false,
      lastCheckedAtIso: null,
      registrationError: null,
    };
  }

  private nowMs(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  private updateState(patch: Partial<PwaUpdateState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  getUpdateState(): PwaUpdateState {
    return this.state;
  }

  subscribeUpdateState(listener: (state: PwaUpdateState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private safeCloseDb(): void {
    try {
      this.options.onPrepareDbClose?.();
    } catch {
      // Ignore DB close errors if already closed
    }
  }

  private safeReload(): void {
    if (this.reloading) return;
    this.reloading = true;
    this.safeCloseDb();
    if (this.options.onReload) {
      this.options.onReload();
    } else if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload();
    }
  }

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;

    // 1. Multi-tab update coordination channel
    this.initBroadcastChannel();

    // 2. Service Worker registration
    const swSupported =
      this.options.registerSwFn !== undefined ||
      (typeof navigator !== 'undefined' && 'serviceWorker' in navigator);

    if (!swSupported) {
      this.updateState({ swSupported: false });
      return;
    }

    this.updateState({ swSupported: true });

    // Listen for controllerchange so peer tabs reload cleanly after a coordinated update
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.addEventListener) {
      const onControllerChange = () => {
        if (this.state.applyingUpdate) {
          this.safeReload();
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      this.cleanupHandlers.push(() => {
        navigator.serviceWorker?.removeEventListener?.('controllerchange', onControllerChange);
      });
    }

    // Throttled update check when user returns to the app after >=30m
    if (typeof document !== 'undefined') {
      const onVisibilityChange = () => {
        if (document.visibilityState !== 'visible') return;
        const now = this.nowMs();
        if (now - this.lastVisibilityCheckMs < MIN_VISIBILITY_CHECK_INTERVAL_MS) return;
        this.lastVisibilityCheckMs = now;
        void this.checkForUpdate();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      this.cleanupHandlers.push(() => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      });
    }

    const bindRegistration = (registerSW: RegisterSwFn) => {
      if (this.disposed) return;
      try {
        this.updateSwTrigger = registerSW({
          immediate: true,
          onNeedRefresh: () => {
            this.updateState({ needRefresh: true, applyingUpdate: false });
            try {
              this.channel?.postMessage({ type: 'PWA_UPDATE_AVAILABLE' });
            } catch {
              // ignore closed channel
            }
          },
          onOfflineReady: () => {
            this.updateState({ offlineReady: true });
          },
          onRegisteredSW: (_swUrl, reg) => {
            this.registration = reg ?? null;
            this.lastVisibilityCheckMs = this.nowMs();
            this.updateState({
              registered: true,
              registrationError: null,
              lastCheckedAtIso: new Date(this.nowMs()).toISOString(),
            });
            if (reg?.waiting) {
              this.updateState({ needRefresh: true });
            }
          },
          onRegisterError: (error) => {
            const msg = error instanceof Error ? error.message : 'Service Worker registration failed.';
            this.updateState({ registered: false, registrationError: msg });
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Service Worker registration failed.';
        this.updateState({ registered: false, registrationError: msg });
      }
    };

    if (this.options.registerSwFn) {
      bindRegistration(this.options.registerSwFn);
      return;
    }

    // Dynamic import keeps Node test runtime free of Vite virtual module resolution errors
    void import('virtual:pwa-register')
      .then((mod) => {
        if (typeof mod.registerSW === 'function') {
          bindRegistration(mod.registerSW as RegisterSwFn);
        }
      })
      .catch(() => {
        // Fallback when running outside Vite build (e.g. direct Node/Vitest environment)
      });
  }

  private initBroadcastChannel(): void {
    try {
      const ch = this.options.broadcastChannelFactory
        ? this.options.broadcastChannelFactory(PWA_BROADCAST_CHANNEL)
        : typeof BroadcastChannel !== 'undefined'
          ? new BroadcastChannel(PWA_BROADCAST_CHANNEL)
          : null;
      if (!ch) return;
      this.channel = ch;
      ch.onmessage = (event: MessageEvent) => {
        const payload = event.data as { type?: string } | null;
        if (!payload || typeof payload.type !== 'string') return;
        if (payload.type === 'PWA_UPDATE_AVAILABLE') {
          this.updateState({ needRefresh: true });
        } else if (payload.type === 'PWA_PREPARE_UPDATE') {
          // Close IndexedDB cleanly so the new version can open/migrate without blocking
          this.updateState({ applyingUpdate: true });
          this.safeCloseDb();
        } else if (payload.type === 'PWA_RELOAD_AFTER_UPDATE') {
          this.safeReload();
        }
      };
    } catch {
      this.channel = null;
    }
  }

  async checkForUpdate(): Promise<boolean> {
    if (!this.registration || typeof this.registration.update !== 'function') {
      return this.state.needRefresh;
    }
    try {
      await this.registration.update();
      const hasWaiting = Boolean(this.registration.waiting);
      this.updateState({
        lastCheckedAtIso: new Date(this.nowMs()).toISOString(),
        needRefresh: this.state.needRefresh || hasWaiting,
        registrationError: null,
      });
      return this.state.needRefresh || hasWaiting;
    } catch {
      // Offline or transient update check failure — do not disrupt active work
      return this.state.needRefresh;
    }
  }

  async applyUpdate(): Promise<void> {
    if (this.state.applyingUpdate) return;
    this.updateState({ applyingUpdate: true });

    // Notify all peer tabs to close IndexedDB cleanly before SW activation
    try {
      this.channel?.postMessage({ type: 'PWA_PREPARE_UPDATE' });
    } catch {
      // ignore
    }

    // Close local IndexedDB handle cleanly before activating waiting SW
    this.safeCloseDb();

    try {
      if (this.registration?.waiting) {
        const msg = validateSwMessage({ type: 'SKIP_WAITING' });
        if (msg) {
          this.registration.waiting.postMessage(msg);
        }
      }
      if (this.updateSwTrigger) {
        await this.updateSwTrigger(true);
      }
      try {
        this.channel?.postMessage({ type: 'PWA_RELOAD_AFTER_UPDATE' });
      } catch {
        // ignore
      }
      this.safeReload();
    } catch {
      this.updateState({ applyingUpdate: false });
    }
  }

  dismissUpdatePrompt(): void {
    this.updateState({ needRefresh: false });
  }

  async getStoragePersistenceInfo(): Promise<StoragePersistenceInfo> {
    const platform =
      typeof navigator !== 'undefined'
        ? detectPwaPlatform({
            userAgent: navigator.userAgent,
            platform: navigator.platform,
            maxTouchPoints: navigator.maxTouchPoints,
          })
        : 'unknown';

    if (typeof navigator === 'undefined' || !navigator.storage) {
      return {
        supported: false,
        persisted: null,
        usageBytes: null,
        quotaBytes: null,
        evictionRiskNote: describeStoragePersistenceGuidance(platform, null),
      };
    }

    let persisted: boolean | null = null;
    let usageBytes: number | null = null;
    let quotaBytes: number | null = null;

    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      persisted = null;
    }

    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        usageBytes = typeof est.usage === 'number' ? est.usage : null;
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      }
    } catch {
      usageBytes = null;
      quotaBytes = null;
    }

    return {
      supported: true,
      persisted,
      usageBytes,
      quotaBytes,
      evictionRiskNote: describeStoragePersistenceGuidance(platform, persisted),
    };
  }

  async requestStoragePersistence(): Promise<boolean> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.persist !== 'function'
    ) {
      return false;
    }
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }

  /**
   * Defensive logout / account deletion cache hygiene:
   * API endpoints are strictly NetworkOnly, so private responses are never cached.
   * This helper additionally removes any non-static cache buckets if any ever existed,
   * while preserving Workbox precache and font caches so offline startup keeps working.
   */
  async purgeNonStaticCachesOnLogout(): Promise<number> {
    if (typeof caches === 'undefined' || typeof caches.keys !== 'function') {
      return 0;
    }
    try {
      const names = await caches.keys();
      let deleted = 0;
      for (const name of names) {
        const isAllowedStatic = ALLOWED_STATIC_CACHE_PREFIXES.some((prefix) =>
          name.startsWith(prefix),
        );
        if (!isAllowedStatic) {
          const ok = await caches.delete(name);
          if (ok) deleted += 1;
        }
      }
      return deleted;
    } catch {
      return 0;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const fn of this.cleanupHandlers) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    this.cleanupHandlers = [];
    try {
      this.channel?.close();
    } catch {
      // ignore
    }
    this.channel = null;
    this.listeners.clear();
  }
}
