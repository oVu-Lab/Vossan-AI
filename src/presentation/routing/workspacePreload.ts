type PreloadFn = () => Promise<unknown>;

interface NetworkConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

const routePreloaders = new Map<string, PreloadFn>();
const preloadedKeys = new Set<string>();
const inflightPreloads = new Map<string, Promise<void>>();

let commandPalettePreloader: PreloadFn | null = null;

function isSaveDataEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkConnectionLike }).connection;
  return Boolean(conn?.saveData);
}

export function normalizeRouteKey(pathname: string): string {
  const clean = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return '/';
  const firstSegment = `/${clean.split('/')[1]}`;
  if (routePreloaders.has(clean)) return clean;
  if (routePreloaders.has(firstSegment)) return firstSegment;
  return clean;
}

export function registerWorkspaceRoutePreloader(path: string, preload: PreloadFn): void {
  routePreloaders.set(path, preload);
}

export function registerCommandPalettePreloader(preload: PreloadFn): void {
  commandPalettePreloader = preload;
}

export function preloadWorkspaceRoute(
  pathname: string,
  options?: { force?: boolean },
): Promise<void> {
  if (!options?.force && isSaveDataEnabled()) {
    return Promise.resolve();
  }
  const key = normalizeRouteKey(pathname);
  const loader = routePreloaders.get(key);
  if (!loader || preloadedKeys.has(key)) {
    return Promise.resolve();
  }
  const existing = inflightPreloads.get(key);
  if (existing) return existing;

  const task = Promise.resolve()
    .then(() => loader())
    .then(() => {
      preloadedKeys.add(key);
    })
    .catch(() => {
      // Speculative preload failure is non-fatal; actual navigation will retry via lazyWithRecovery.
    })
    .finally(() => {
      inflightPreloads.delete(key);
    });

  inflightPreloads.set(key, task);
  return task;
}

export function preloadCommandPalette(options?: { force?: boolean }): Promise<void> {
  if (!options?.force && isSaveDataEnabled()) {
    return Promise.resolve();
  }
  const key = '__command_palette__';
  if (!commandPalettePreloader || preloadedKeys.has(key)) {
    return Promise.resolve();
  }
  const existing = inflightPreloads.get(key);
  if (existing) return existing;

  const loader = commandPalettePreloader;
  const task = Promise.resolve()
    .then(() => loader())
    .then(() => {
      preloadedKeys.add(key);
    })
    .catch(() => {
      // Non-fatal speculative preload error.
    })
    .finally(() => {
      inflightPreloads.delete(key);
    });

  inflightPreloads.set(key, task);
  return task;
}

const CORE_IDLE_ROUTES = ['/', '/planner', '/habits', '/focus', '/goals', '/social'] as const;

/**
 * Schedules low-priority speculative preloading of top workspace routes and
 * the Command Palette during browser idle time. Respects Save-Data.
 */
export function scheduleIdleWorkspacePreload(currentPathname: string): () => void {
  if (typeof window === 'undefined' || isSaveDataEnabled()) {
    return () => {};
  }

  let cancelled = false;
  const currentKey = normalizeRouteKey(currentPathname);
  const queue: Array<() => Promise<void>> = [
    ...CORE_IDLE_ROUTES.filter((route) => route !== currentKey).map(
      (route) => () => preloadWorkspaceRoute(route),
    ),
  ];

  // Warm CommandPalette immediately with zero contention from route prefetches
  let cmdkTimerId: number | null = window.setTimeout(() => {
    if (!cancelled) void preloadCommandPalette();
  }, 0);
  let timerId: number | null = null;
  let idleId: number | null = null;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  const runNext = () => {
    if (cancelled || queue.length === 0) return;
    const next = queue.shift();
    if (!next) return;
    void next().finally(() => {
      if (cancelled || queue.length === 0) return;
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(runNext, { timeout: 2400 });
      } else {
        timerId = window.setTimeout(runNext, 240);
      }
    });
  };

  // Defer secondary route prefetches until cold boot & Cmd+K warm-up settle.
  timerId = window.setTimeout(() => {
    if (cancelled) return;
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(runNext, { timeout: 2200 });
    } else {
      runNext();
    }
  }, 1200);

  return () => {
    cancelled = true;
    if (cmdkTimerId !== null) window.clearTimeout(cmdkTimerId);
    if (timerId !== null) window.clearTimeout(timerId);
    if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
      win.cancelIdleCallback(idleId);
    }
  };
}

/** Exposed strictly for deterministic unit tests. */
export function __resetWorkspacePreloadStateForTests(): void {
  routePreloaders.clear();
  preloadedKeys.clear();
  inflightPreloads.clear();
  commandPalettePreloader = null;
}
