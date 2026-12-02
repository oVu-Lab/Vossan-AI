import type { LegalConsentStorePort } from '../../application/ports';
import {
  createInitialLegalConsentState,
  DEFAULT_OPTIONAL_ANALYTICS_NOTE,
  isAcceptanceType,
  isLegalPolicyId,
  type LegalConsentState,
  type PolicyAcceptanceRecord,
} from '../../domain/legalConsent';

/**
 * Local Storage & Cross-Tab Synchronization Store for Legal Policy Consent (L2 Infrastructure).
 *
 * - Persists consent state under `vossan_legal_consent_v1`.
 * - Synchronizes across browser tabs via BroadcastChannel (`vossan-legal-consent-v1`)
 *   and the window `storage` event.
 * - Sanitizes all parsed JSON and NEVER defaults any acceptance or optional consent to true.
 * - Strictly local: never makes network requests.
 */

export const LEGAL_CONSENT_STORAGE_KEY = 'vossan_legal_consent_v1';
export const LEGAL_CONSENT_CHANNEL_NAME = 'vossan-legal-consent-v1';

export interface LegalConsentStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LegalConsentBroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

export type LegalConsentBroadcastChannelFactory = (
  channelName: string,
) => LegalConsentBroadcastChannelLike;

export interface LegalConsentWindowEventTargetLike {
  addEventListener(type: 'storage', listener: (event: { key?: string | null }) => void): void;
  removeEventListener(type: 'storage', listener: (event: { key?: string | null }) => void): void;
}

export interface LocalLegalConsentStoreOptions {
  storage?: LegalConsentStorageLike;
  channelFactory?: LegalConsentBroadcastChannelFactory;
  channelName?: string;
  tabId?: string;
  windowTarget?: LegalConsentWindowEventTargetLike | null;
}

function createTabId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `legal-tab-${Date.now().toString(36)}-${rand}`;
}

function sanitizeAcceptanceRecord(raw: unknown): PolicyAcceptanceRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (!isLegalPolicyId(candidate.policyId)) return null;
  if (!isAcceptanceType(candidate.acceptanceType)) return null;
  if (typeof candidate.policyVersion !== 'string' || candidate.policyVersion.trim().length === 0) {
    return null;
  }
  if (
    typeof candidate.materialRevision !== 'number' ||
    !Number.isInteger(candidate.materialRevision) ||
    candidate.materialRevision < 1
  ) {
    return null;
  }
  if (typeof candidate.acceptedAtIso !== 'string' || candidate.acceptedAtIso.trim().length === 0) {
    return null;
  }
  return {
    policyId: candidate.policyId,
    policyVersion: candidate.policyVersion.trim(),
    materialRevision: candidate.materialRevision,
    acceptedAtIso: candidate.acceptedAtIso.trim(),
    acceptanceType: candidate.acceptanceType,
  };
}

export function sanitizeLegalConsentState(raw: unknown): LegalConsentState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createInitialLegalConsentState();
  }
  const candidate = raw as Record<string, unknown>;
  const rawHistory = Array.isArray(candidate.acceptanceHistory) ? candidate.acceptanceHistory : [];
  const acceptanceHistory: PolicyAcceptanceRecord[] = [];
  for (const item of rawHistory) {
    const sanitized = sanitizeAcceptanceRecord(item);
    if (sanitized) {
      acceptanceHistory.push(sanitized);
    }
  }

  const rawAnalytics =
    candidate.optionalAnalytics &&
    typeof candidate.optionalAnalytics === 'object' &&
    !Array.isArray(candidate.optionalAnalytics)
      ? (candidate.optionalAnalytics as Record<string, unknown>)
      : null;

  const note =
    rawAnalytics && typeof rawAnalytics.note === 'string' && rawAnalytics.note.trim().length > 0
      ? rawAnalytics.note.trim()
      : DEFAULT_OPTIONAL_ANALYTICS_NOTE;

  const updatedAtIso =
    typeof candidate.updatedAtIso === 'string' && candidate.updatedAtIso.trim().length > 0
      ? candidate.updatedAtIso.trim()
      : acceptanceHistory.length > 0
        ? acceptanceHistory[acceptanceHistory.length - 1]!.acceptedAtIso
        : null;

  return {
    schemaVersion: 1,
    acceptanceHistory,
    optionalAnalytics: {
      available: false,
      granted: false,
      note,
    },
    updatedAtIso,
  };
}

export class LocalLegalConsentStore implements LegalConsentStorePort {
  private readonly storage: LegalConsentStorageLike;
  private readonly channelName: string;
  private readonly tabId: string;
  private readonly listeners = new Set<(state: LegalConsentState) => void>();
  private readonly memoryFallback = new Map<string, string>();
  private readonly windowTarget: LegalConsentWindowEventTargetLike | null;
  private channel: LegalConsentBroadcastChannelLike | null = null;
  private disposed = false;

  private readonly handleChannelMessage = (event: { data: unknown }): void => {
    if (this.disposed) return;
    const payload = event?.data;
    if (
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      (payload as { sourceTabId?: unknown }).sourceTabId === this.tabId
    ) {
      return;
    }
    this.notifyListeners(this.loadState());
  };

  private readonly handleStorageEvent = (event: { key?: string | null }): void => {
    if (this.disposed) return;
    if (event.key === LEGAL_CONSENT_STORAGE_KEY || event.key === null) {
      this.notifyListeners(this.loadState());
    }
  };

  constructor(options: LocalLegalConsentStoreOptions = {}) {
    this.channelName = options.channelName ?? LEGAL_CONSENT_CHANNEL_NAME;
    this.tabId = options.tabId ?? createTabId();

    if (options.storage) {
      this.storage = options.storage;
    } else if (typeof window !== 'undefined' && window.localStorage) {
      this.storage = window.localStorage;
    } else {
      this.storage = {
        getItem: (key) => this.memoryFallback.get(key) ?? null,
        setItem: (key, value) => {
          this.memoryFallback.set(key, value);
        },
        removeItem: (key) => {
          this.memoryFallback.delete(key);
        },
      };
    }

    if (options.channelFactory) {
      try {
        this.channel = options.channelFactory(this.channelName);
        this.channel.addEventListener('message', this.handleChannelMessage);
      } catch {
        this.channel = null;
      }
    } else if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(this.channelName);
        this.channel.addEventListener('message', this.handleChannelMessage);
      } catch {
        this.channel = null;
      }
    }

    if (options.windowTarget !== undefined) {
      this.windowTarget = options.windowTarget;
    } else if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.windowTarget = window;
    } else {
      this.windowTarget = null;
    }

    if (this.windowTarget) {
      this.windowTarget.addEventListener('storage', this.handleStorageEvent);
    }
  }

  private notifyListeners(state: LegalConsentState): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(state);
      } catch {
        // Isolate subscriber errors so one listener never breaks other subscribers
      }
    }
  }

  loadState(): LegalConsentState {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(LEGAL_CONSENT_STORAGE_KEY);
    } catch {
      return createInitialLegalConsentState();
    }
    if (!raw) {
      return createInitialLegalConsentState();
    }
    try {
      return sanitizeLegalConsentState(JSON.parse(raw));
    } catch {
      return createInitialLegalConsentState();
    }
  }

  saveState(state: LegalConsentState): LegalConsentState {
    const sanitized = sanitizeLegalConsentState(state);
    try {
      this.storage.setItem(LEGAL_CONSENT_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Fall back gracefully if storage quota is exceeded or blocked
    }
    this.notifyListeners(sanitized);
    if (!this.disposed && this.channel) {
      try {
        this.channel.postMessage({
          type: 'LEGAL_CONSENT_UPDATED',
          sourceTabId: this.tabId,
          updatedAtIso: sanitized.updatedAtIso,
        });
      } catch {
        // Ignore channel closed error
      }
    }
    return sanitized;
  }

  subscribe(listener: (state: LegalConsentState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.listeners.clear();
    if (this.channel) {
      try {
        this.channel.removeEventListener('message', this.handleChannelMessage);
        this.channel.close();
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
    if (this.windowTarget) {
      try {
        this.windowTarget.removeEventListener('storage', this.handleStorageEvent);
      } catch {
        // Ignore remove errors
      }
    }
  }
}
