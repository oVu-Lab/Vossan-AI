import {
  isValidProviderEligibilityDeclaration,
  migrateLegacyGeminiDeclaration,
  type ProviderEligibilityDeclaration,
} from '../../domain/eligibility';
import {
  THIRD_PARTY_DISCLOSURE_VERSION,
  type ThirdPartyDisclosureMap,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';

/**
 * Local-First Cross-Tab Provider Eligibility & Consent Synchronization Mirror (L2 Infrastructure).
 *
 * - Strictly local browser storage + BroadcastChannel (ZERO server/Worker calls).
 * - Keeps per-provider AI eligibility declarations and disclosure consent records consistent across open browser tabs.
 * - Never stores dates of birth, global country/age declarations, or API keys.
 */

export const LOCAL_ELIGIBILITY_STORAGE_KEY = 'vossan_eligibility_v1';
const ELIGIBILITY_BROADCAST_CHANNEL = 'vossan-provider-eligibility-sync-v3';

export interface LocalEligibilityMirrorState {
  readonly providerEligibility: Record<string, ProviderEligibilityDeclaration>;
  readonly aiDisclosures: ThirdPartyDisclosureMap;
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

function sanitizeProviderMap(raw: unknown): Record<string, ProviderEligibilityDeclaration> {
  const next: Record<string, ProviderEligibilityDeclaration> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const isGeminiKey = key === 'gemini:google' || key === 'gemini' || key === 'google-gemini';
    if (isGeminiKey) {
      const migrated = migrateLegacyGeminiDeclaration(value);
      if (migrated) {
        next['gemini:google'] = migrated;
      }
      continue;
    }
    if (isValidProviderEligibilityDeclaration(value, key)) {
      next[key] = value;
    }
  }
  return next;
}

function sanitizeDisclosureMap(raw: unknown): ThirdPartyDisclosureMap {
  const next: ThirdPartyDisclosureMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  const purposes: readonly ThirdPartyDisclosurePurpose[] = [
    'image_analysis',
    'audio_analysis',
    'coach_conversation',
  ];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const record = value as Record<string, unknown>;
    const [providerKey, purpose] = key.split('::');
    if (
      typeof record.providerKey !== 'string' ||
      record.providerKey !== providerKey ||
      !purposes.includes(record.purpose as ThirdPartyDisclosurePurpose) ||
      record.purpose !== purpose ||
      typeof record.consentedAt !== 'string' ||
      Number.isNaN(Date.parse(record.consentedAt)) ||
      record.disclosureVersion !== THIRD_PARTY_DISCLOSURE_VERSION
    ) {
      continue;
    }
    next[key] = {
      providerKey,
      purpose: record.purpose as ThirdPartyDisclosurePurpose,
      consentedAt: record.consentedAt,
      disclosureVersion: THIRD_PARTY_DISCLOSURE_VERSION,
    };
  }
  return next;
}

function parseMirror(raw: string): LocalEligibilityMirrorState | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    // Accept the previous customProviderEligibility field for in-place migration.
    const source = parsed.providerEligibility ?? parsed.customProviderEligibility;
    return {
      providerEligibility: sanitizeProviderMap(source),
      aiDisclosures: sanitizeDisclosureMap(parsed.aiDisclosures),
      updatedAtIso:
        typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function loadLocalEligibilityMirror(): LocalEligibilityMirrorState | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_ELIGIBILITY_STORAGE_KEY);
    if (!raw) return null;
    return parseMirror(raw);
  } catch {
    return null;
  }
}

export function broadcastLocalEligibilityChange(state: {
  providerEligibility?: Record<string, ProviderEligibilityDeclaration>;
  aiDisclosures?: ThirdPartyDisclosureMap;
}): void {
  // Merge with any already-persisted mirror so a broadcast that supplies only one half
  // (for example, consent updates) never erases the other half (provider declarations),
  // and vice versa. Fields explicitly present in `state` replace the stored values;
  // fields absent from `state` retain what is already on disk.
  const existing = loadLocalEligibilityMirror();
  const payload: LocalEligibilityMirrorState = {
    providerEligibility:
      state.providerEligibility !== undefined
        ? sanitizeProviderMap(state.providerEligibility)
        : (existing?.providerEligibility ?? {}),
    aiDisclosures:
      state.aiDisclosures !== undefined
        ? sanitizeDisclosureMap(state.aiDisclosures)
        : (existing?.aiDisclosures ?? {}),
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
          const source = parsed.providerEligibility ?? parsed.customProviderEligibility;
          onUpdate({
            providerEligibility: sanitizeProviderMap(source),
            aiDisclosures: sanitizeDisclosureMap(parsed.aiDisclosures),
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
