import React, { lazy, type ComponentType } from 'react';

/**
 * Loop-safe dynamic import recovery for route-level code splitting (L3 Presentation).
 *
 * Handles stale chunk hashes after a build/deploy or Service Worker transition:
 * 1. Attempts the dynamic import normally (preserving full route-level code splitting).
 * 2. On a chunk-load error, retries the import once in-place (covers transient fetch blips).
 * 3. If still failing with a chunk-load error, performs at most ONE guarded page reload
 *    within a short cooldown window (tracked in sessionStorage) so the browser fetches
 *    the current index.html and matching asset hashes without an infinite reload loop.
 * 4. If a reload was already attempted within the window (e.g. genuinely missing asset
 *    or offline uncached chunk), rethrows the error cleanly to AppErrorBoundary.
 */

const CHUNK_RELOAD_STORAGE_KEY = 'meridian.chunk.reload.guard.v1';
const CHUNK_RELOAD_WINDOW_MS = 15_000;

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ChunkRecoveryRuntime {
  storage?: SessionStorageLike | null;
  reload?: () => void;
  now?: () => number;
}

interface ReloadGuardRecord {
  key: string;
  timestampMs: number;
}

const CHUNK_LOAD_ERROR_PATTERNS: readonly RegExp[] = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Loading chunk [\w-]+ failed/i,
  /Unable to preload CSS/i,
  /ChunkLoadError/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  if (name === 'ChunkLoadError') return true;
  return CHUNK_LOAD_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

function getDefaultStorage(): SessionStorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Restricted storage context
  }
  return null;
}

export function shouldAttemptChunkReload(
  routeKey: string,
  runtime: ChunkRecoveryRuntime = {},
): boolean {
  const storage = runtime.storage !== undefined ? runtime.storage : getDefaultStorage();
  if (!storage) return false;
  const nowMs = (runtime.now ?? (() => Date.now()))();
  try {
    const raw = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as Partial<ReloadGuardRecord>;
    if (
      parsed.key === routeKey &&
      typeof parsed.timestampMs === 'number' &&
      nowMs - parsed.timestampMs < CHUNK_RELOAD_WINDOW_MS
    ) {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export function recordChunkReloadAttempt(
  routeKey: string,
  runtime: ChunkRecoveryRuntime = {},
): void {
  const storage = runtime.storage !== undefined ? runtime.storage : getDefaultStorage();
  if (!storage) return;
  const nowMs = (runtime.now ?? (() => Date.now()))();
  try {
    storage.setItem(
      CHUNK_RELOAD_STORAGE_KEY,
      JSON.stringify({ key: routeKey, timestampMs: nowMs } satisfies ReloadGuardRecord),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearChunkReloadGuard(
  routeKey?: string,
  runtime: ChunkRecoveryRuntime = {},
): void {
  const storage = runtime.storage !== undefined ? runtime.storage : getDefaultStorage();
  if (!storage) return;
  try {
    if (!routeKey) {
      storage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
      return;
    }
    const raw = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<ReloadGuardRecord>;
    if (parsed.key === routeKey) {
      storage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function loadChunkWithRecovery<T>(
  importer: () => Promise<T>,
  routeKey: string,
  runtime: ChunkRecoveryRuntime = {},
): Promise<T> {
  try {
    const mod = await importer();
    clearChunkReloadGuard(routeKey, runtime);
    return mod;
  } catch (firstError) {
    if (!isChunkLoadError(firstError)) {
      throw firstError;
    }

    // Retry once in-place to recover from transient network/preview blips without reloading
    try {
      const retryMod = await importer();
      clearChunkReloadGuard(routeKey, runtime);
      return retryMod;
    } catch (secondError) {
      if (!isChunkLoadError(secondError)) {
        throw secondError;
      }

      if (shouldAttemptChunkReload(routeKey, runtime)) {
        recordChunkReloadAttempt(routeKey, runtime);
        const reloadFn =
          runtime.reload ??
          (() => {
            if (typeof window !== 'undefined') {
              window.location.reload();
            }
          });
        reloadFn();
        // Keep Suspense pending briefly while the browser navigates/reloads cleanly
        return new Promise<T>(() => {});
      }

      throw secondError;
    }
  }
}

export function lazyWithRecovery<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  routeKey: string,
  runtime?: ChunkRecoveryRuntime,
): React.LazyExoticComponent<T> {
  return lazy(() => loadChunkWithRecovery(importer, routeKey, runtime));
}

/**
 * Installs a loop-safe `vite:preloadError` listener so stale preloaded chunks after a
 * deployment reload cleanly once instead of crashing the first route transition.
 */
export function installVitePreloadErrorRecovery(runtime: ChunkRecoveryRuntime = {}): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const preloadEvent = event as CustomEvent<unknown> & { payload?: unknown };
    const err = preloadEvent.payload ?? preloadEvent.detail;
    if (!isChunkLoadError(err)) return;
    const routeKey = `vite-preload:${window.location.pathname || '/'}`;
    if (shouldAttemptChunkReload(routeKey, runtime)) {
      event.preventDefault();
      recordChunkReloadAttempt(routeKey, runtime);
      const reloadFn = runtime.reload ?? (() => window.location.reload());
      reloadFn();
    }
  };
  window.addEventListener('vite:preloadError', handler);
  return () => window.removeEventListener('vite:preloadError', handler);
}

export type PreloadableRoute<T extends ComponentType<any>> = React.FC<React.ComponentProps<T>> & {
  /** Loads the chunk ahead of render; once resolved the route renders without suspending. */
  preload: () => Promise<void>;
};

/**
 * Like lazyWithRecovery, but exposes `preload()`. Used for prerendered public routes: main.tsx
 * preloads the matching chunk before mounting so the static HTML is replaced by identical markup
 * in one commit (no Suspense fallback flash, no layout shift).
 */
export function preloadableLazyRoute<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  routeKey: string,
  runtime?: ChunkRecoveryRuntime,
): PreloadableRoute<T> {
  let resolved: T | null = null;
  const load = () =>
    loadChunkWithRecovery(importer, routeKey, runtime).then((mod) => {
      resolved = mod.default;
      return mod;
    });
  const Lazy = lazy(load);
  const Route = ((props: React.ComponentProps<T>) =>
    resolved ? React.createElement(resolved, props) : React.createElement(Lazy, props)) as PreloadableRoute<T>;
  Route.preload = () => load().then(() => undefined);
  return Route;
}
