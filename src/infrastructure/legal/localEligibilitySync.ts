import {
  isValidCustomProviderEligibilityDeclaration,
  sanitizePlatformEligibilityDeclaration,
  type CustomProviderEligibilityDeclaration,
  type PlatformEligibilityDeclaration,
} from '../../domain/eligibility';

/**
 * Local-First Cross-Tab Eligibility Synchronization Mirror (L2 Infrastructure).
 *
 * - Strictly local browser storage + BroadcastChannel (ZERO server/Worker calls).
 * - Keeps declared jurisdiction, age eligibility band, and custom AI provider
 *   declarations consistent across open browser tabs in real time.
 * - Never stores dates of birth or API keys.
 */

export const LOCAL_ELIGIBILITY_STORAGE_KEY = 'vossan_eligibility_v1';
const ELIGIBILITY_BROADCAST_CHANNEL = 'vossan-eligibility-sync-v1';

export interface LocalEligibilityMirrorState {
  readonly platformEligibility: PlatformEligibilityDeclaration | null;
  readonly customProviderEligibility: Record<string, CustomProviderEligibilityDeclaration>;
  readonly updatedAtIso: string;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadLocalEligibilityMirror(): LocalEligibilityMirrorState | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_ELIGIBILITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const platformEligibility = sanitizePlatformEligibilityDeclaration(parsed.platformEligibility);
    const customMap: Record<string, CustomProviderEligibilityDeclaration> = {};
    if (parsed.customProviderEligibility && typeof parsed.customProviderEligibility === 'object') {
      for (const [key, val] of Object.entries(parsed.customProviderEligibility as Record<string, unknown>)) {
        if (isValidCustomProviderEligibilityDeclaration(val, key)) {
          customMap[key] = val;
        }
      }
    }
    return {
      platformEligibility,
      customProviderEligibility: customMap,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function broadcastLocalEligibilityChange(state: {
  platformEligibility: PlatformEligibilityDeclaration | null;
  customProviderEligibility?: Record<string, CustomProviderEligibilityDeclaration>;
}): void {
  const payload: LocalEligibilityMirrorState = {
    platformEligibility: state.platformEligibility ?? null,
    customProviderEligibility: state.customProviderEligibility ?? {},
    updatedAtIso: new Date().toISOString(),
  };

  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(LOCAL_ELIGIBILITY_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Non-fatal in private/quota-limited storage modes
    }
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(ELIGIBILITY_BROADCAST_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Non-fatal in environments without BroadcastChannel
  }
}

export function subscribeLocalEligibilityChanges(
  onUpdate: (state: LocalEligibilityMirrorState) => void,
): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LOCAL_ELIGIBILITY_STORAGE_KEY) return;
      const latest = loadLocalEligibilityMirror();
      if (latest) onUpdate(latest);
    };
    window.addEventListener('storage', handleStorage);
    cleanups.push(() => window.removeEventListener('storage', handleStorage));
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(ELIGIBILITY_BROADCAST_CHANNEL);
      ch.onmessage = (event: MessageEvent) => {
        if (event.data && typeof event.data === 'object') {
          const parsed = event.data as Record<string, unknown>;
          const platformEligibility = sanitizePlatformEligibilityDeclaration(parsed.platformEligibility);
          const customMap: Record<string, CustomProviderEligibilityDeclaration> = {};
          if (parsed.customProviderEligibility && typeof parsed.customProviderEligibility === 'object') {
            for (const [key, val] of Object.entries(
              parsed.customProviderEligibility as Record<string, unknown>,
            )) {
              if (isValidCustomProviderEligibilityDeclaration(val, key)) {
                customMap[key] = val;
              }
            }
          }
          onUpdate({
            platformEligibility,
            customProviderEligibility: customMap,
            updatedAtIso:
              typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
          });
        }
      };
      cleanups.push(() => ch.close());
    }
  } catch {
    // BroadcastChannel unavailable
  }

  return () => {
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // ignore cleanup error
      }
    }
  };
}
