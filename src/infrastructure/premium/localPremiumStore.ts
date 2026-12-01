import type { E2eeKeyRingHandle, PremiumLocalState, PremiumPreferencesStorePort } from '../../application/ports';
import type { DevicePlatform, LocalSyncConflictEntry } from '../../domain/premiumContracts';
import type { EncryptedSyncEnvelope, SyncMutationEnvelope } from '../../domain/syncContracts';
import { buildSensitiveSyncAad } from '../../domain/syncEngineContracts';

/**
 * Local Storage & Cross-Tab Synchronization Store for Premium Mode Preferences,
 * Sync Cursors, Offline Outbox, Conflict Queue, and Client-Side AES-256-GCM E2EE (L2 Infrastructure).
 *
 * - Persists `premiumModeEnabled` locally so mode survives reload.
 * - Broadcasts preference changes across tabs via `BroadcastChannel` + `storage` event.
 * - Keeps a single stable device identity across restarts and browser tabs.
 * - Never makes any network requests.
 */

const KEY_STATE = 'meridian_premium_state_v1';
const KEY_OUTBOX = 'meridian_premium_outbox_v1';
const KEY_CONFLICTS = 'meridian_premium_conflicts_v1';
const KEY_ENTITY_SYNC_STATE = 'meridian_premium_entity_sync_state_v1';
const KEY_E2EE_MASTER = 'meridian_e2ee_sync_key_v1';
const CHANNEL_NAME = 'meridian-premium-sync-channel-v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function generateDeviceId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `dev_${hex}`;
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent;
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Browser';
  if (/Windows/i.test(ua)) return 'Windows Browser';
  if (/iPhone|iPad/i.test(ua)) return 'iOS Safari';
  if (/Android/i.test(ua)) return 'Android Browser';
  return 'Web Browser';
}

function detectDevicePlatform(): DevicePlatform {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'web';
  const isStandalone =
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  if (!isStandalone) return 'web';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return 'pwa_mobile';
  return 'pwa_desktop';
}

function createDefaultState(): PremiumLocalState {
  return {
    premiumModeEnabled: false,
    adConsentState: 'unknown',
    adConsentDecidedAtIso: null,
    adConsentGranted: false,
    multiDeviceSyncEnabled: false,
    syncReflections: false,
    syncCoachHistory: false,
    deviceId: generateDeviceId(),
    deviceLabel: detectDeviceLabel(),
    devicePlatform: detectDevicePlatform(),
    syncEpoch: 1,
    lastServerSeq: 0,
    lastSyncedAtIso: null,
    updatedAtIso: new Date().toISOString(),
  };
}

export class LocalPremiumPreferencesStore implements PremiumPreferencesStorePort {
  private readonly storage: StorageLike;
  private readonly listeners = new Set<(state: PremiumLocalState) => void>();
  private channel: BroadcastChannel | null = null;
  private memoryFallback = new Map<string, string>();
  private e2eeKeyRing: E2eeKeyRingHandle | null = null;
  private requireE2eeKeyRing = false;

  constructor(storage?: StorageLike) {
    if (storage) {
      this.storage = storage;
    } else if (typeof window !== 'undefined' && window.localStorage) {
      this.storage = window.localStorage;
    } else {
      this.storage = {
        getItem: (k) => this.memoryFallback.get(k) ?? null,
        setItem: (k, v) => {
          this.memoryFallback.set(k, v);
        },
        removeItem: (k) => {
          this.memoryFallback.delete(k);
        },
      };
    }

    if (typeof window !== 'undefined') {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.channel = new BroadcastChannel(CHANNEL_NAME);
          this.channel.onmessage = () => {
            const fresh = this.loadState();
            this.notifyListeners(fresh);
          };
        } catch {
          this.channel = null;
        }
      }
      window.addEventListener('storage', (ev) => {
        if (ev.key === KEY_STATE) {
          this.notifyListeners(this.loadState());
        }
      });
    }
  }

  private notifyListeners(state: PremiumLocalState): void {
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {
        // isolate listener error
      }
    }
  }

  loadState(): PremiumLocalState {
    const raw = this.storage.getItem(KEY_STATE);
    if (!raw) {
      const initial = createDefaultState();
      this.storage.setItem(KEY_STATE, JSON.stringify(initial));
      return initial;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<PremiumLocalState>;
      const defaults = createDefaultState();
      const parsedState =
        parsed.adConsentState === 'granted' || parsed.adConsentState === 'denied'
          ? parsed.adConsentState
          : undefined;
      const hasExplicitDecision =
        typeof parsed.adConsentDecidedAtIso === 'string' && parsed.adConsentDecidedAtIso.length > 0;
      // Legacy `adConsentGranted: true` without an explicit decision timestamp was the
      // old implicit default and is NOT valid consent. Treat it as unknown/denied.
      const adConsentState: 'unknown' | 'granted' | 'denied' =
        parsedState ?? (parsed.adConsentGranted === true && hasExplicitDecision ? 'granted' : 'unknown');
      return {
        premiumModeEnabled: Boolean(parsed.premiumModeEnabled),
        adConsentState,
        adConsentDecidedAtIso: hasExplicitDecision ? parsed.adConsentDecidedAtIso! : null,
        adConsentGranted: adConsentState === 'granted',
        multiDeviceSyncEnabled: Boolean(parsed.multiDeviceSyncEnabled),
        syncReflections: Boolean(parsed.syncReflections),
        syncCoachHistory: Boolean(parsed.syncCoachHistory),
        deviceId:
          typeof parsed.deviceId === 'string' && parsed.deviceId.length >= 4
            ? parsed.deviceId
            : defaults.deviceId,
        deviceLabel:
          typeof parsed.deviceLabel === 'string' && parsed.deviceLabel.length > 0
            ? parsed.deviceLabel
            : defaults.deviceLabel,
        devicePlatform:
          parsed.devicePlatform === 'pwa_desktop' || parsed.devicePlatform === 'pwa_mobile' || parsed.devicePlatform === 'web'
            ? parsed.devicePlatform
            : defaults.devicePlatform,
        syncEpoch: typeof parsed.syncEpoch === 'number' && parsed.syncEpoch >= 1 ? parsed.syncEpoch : 1,
        lastServerSeq: typeof parsed.lastServerSeq === 'number' && parsed.lastServerSeq >= 0 ? parsed.lastServerSeq : 0,
        lastSyncedAtIso: typeof parsed.lastSyncedAtIso === 'string' ? parsed.lastSyncedAtIso : null,
        updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : defaults.updatedAtIso,
      };
    } catch {
      const initial = createDefaultState();
      this.storage.setItem(KEY_STATE, JSON.stringify(initial));
      return initial;
    }
  }

  saveState(patch: Partial<PremiumLocalState>): PremiumLocalState {
    const current = this.loadState();
    const explicitConsentChange =
      patch.adConsentState !== undefined || patch.adConsentGranted !== undefined;
    const nextAdConsentState: 'unknown' | 'granted' | 'denied' = explicitConsentChange
      ? patch.adConsentState ??
        (patch.adConsentGranted === true ? 'granted' : patch.adConsentGranted === false ? 'denied' : 'unknown')
      : current.adConsentState ?? (current.adConsentGranted ? 'granted' : 'unknown');
    const next: PremiumLocalState = {
      ...current,
      ...patch,
      adConsentState: nextAdConsentState,
      adConsentDecidedAtIso: explicitConsentChange
        ? patch.adConsentDecidedAtIso ?? new Date().toISOString()
        : current.adConsentDecidedAtIso ?? null,
      adConsentGranted: nextAdConsentState === 'granted',
      updatedAtIso: patch.updatedAtIso ?? new Date().toISOString(),
    };
    this.storage.setItem(KEY_STATE, JSON.stringify(next));
    this.notifyListeners(next);
    try {
      this.channel?.postMessage({ type: 'PREMIUM_STATE_UPDATED', updatedAtIso: next.updatedAtIso });
    } catch {
      // ignore channel closed error
    }
    return next;
  }

  subscribe(listener: (state: PremiumLocalState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  loadOutbox(): SyncMutationEnvelope[] {
    const raw = this.storage.getItem(KEY_OUTBOX);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SyncMutationEnvelope[]) : [];
    } catch {
      return [];
    }
  }

  saveOutbox(items: SyncMutationEnvelope[]): void {
    this.storage.setItem(KEY_OUTBOX, JSON.stringify(items));
  }

  loadConflicts(): LocalSyncConflictEntry[] {
    const raw = this.storage.getItem(KEY_CONFLICTS);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as LocalSyncConflictEntry[]) : [];
    } catch {
      return [];
    }
  }

  saveConflicts(items: LocalSyncConflictEntry[]): void {
    this.storage.setItem(KEY_CONFLICTS, JSON.stringify(items));
  }

  loadEntitySyncState(): Record<string, { version: number; hash: string }> {
    const raw = this.storage.getItem(KEY_ENTITY_SYNC_STATE);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, { version: number; hash: string }>)
        : {};
    } catch {
      return {};
    }
  }

  saveEntitySyncState(map: Record<string, { version: number; hash: string }>): void {
    this.storage.setItem(KEY_ENTITY_SYNC_STATE, JSON.stringify(map));
  }

  private async getOrCreateSyncCryptoKey(): Promise<{ keyId: string; key: CryptoKey }> {
    let raw = this.storage.getItem(KEY_E2EE_MASTER);
    if (!raw) {
      const keyBytes = new Uint8Array(32);
      crypto.getRandomValues(keyBytes);
      const record = { keyId: `sync-key-${generateDeviceId().slice(-6)}`, keyB64: bytesToBase64(keyBytes) };
      raw = JSON.stringify(record);
      this.storage.setItem(KEY_E2EE_MASTER, raw);
    }
    const parsed = JSON.parse(raw) as { keyId: string; keyB64: string };
    const keyBytes = base64ToBytes(parsed.keyB64);
    const key = await crypto.subtle.importKey(
      'raw',
      keyBytes as BufferSource,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    return { keyId: parsed.keyId, key };
  }

  attachE2eeKeyRing(ring: E2eeKeyRingHandle): void {
    this.e2eeKeyRing = ring;
  }

  detachE2eeKeyRing(): void {
    this.e2eeKeyRing?.wipe();
    this.e2eeKeyRing = null;
  }

  hasActiveE2eeKeyRing(accountIdHash?: string): boolean {
    if (!this.e2eeKeyRing) return false;
    if (accountIdHash && this.e2eeKeyRing.accountIdHash !== accountIdHash) return false;
    return this.e2eeKeyRing.getAvailableKeyVersions().length > 0;
  }

  setRequireE2eeKeyRing(required: boolean): void {
    this.requireE2eeKeyRing = required;
  }

  async encryptSensitivePayload(
    accountIdHash: string,
    entityType: 'reflection' | 'coach_conversation',
    entityId: string,
    syncEpoch: number,
    payload: Record<string, unknown>,
  ): Promise<EncryptedSyncEnvelope> {
    if (this.e2eeKeyRing && this.e2eeKeyRing.accountIdHash === accountIdHash) {
      return this.e2eeKeyRing.encryptSensitivePayload({
        entityType,
        entityId,
        syncEpoch,
        payload,
      });
    }
    if (this.requireE2eeKeyRing) {
      throw new Error('Cross-device E2EE key ring is not unlocked for this account.');
    }
    const { keyId, key } = await this.getOrCreateSyncCryptoKey();
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const aad = buildSensitiveSyncAad({ accountIdHash, entityType, entityId, syncEpoch });
    const plaintext = new TextEncoder().encode(JSON.stringify(payload));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
      key,
      plaintext,
    );
    return {
      version: 1,
      algorithm: 'AES-256-GCM',
      keyId,
      keyVersion: 1,
      ivBase64: bytesToBase64(iv),
      ciphertextBase64: bytesToBase64(new Uint8Array(ciphertext)),
      aad,
    };
  }

  async decryptSensitivePayload(
    envelope: EncryptedSyncEnvelope,
    expectedAad?: string,
  ): Promise<Record<string, unknown> | null> {
    if (this.e2eeKeyRing) {
      try {
        return await this.e2eeKeyRing.decryptSensitivePayload(envelope, expectedAad);
      } catch {
        return null;
      }
    }
    if (this.requireE2eeKeyRing) {
      return null;
    }
    if (expectedAad !== undefined && envelope.aad !== expectedAad) {
      return null;
    }
    try {
      const { key } = await this.getOrCreateSyncCryptoKey();
      const iv = base64ToBytes(envelope.ivBase64);
      const ct = base64ToBytes(envelope.ciphertextBase64);
      const plaintext = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv as BufferSource,
          additionalData: new TextEncoder().encode(expectedAad ?? envelope.aad),
        },
        key,
        ct as BufferSource,
      );
      return JSON.parse(new TextDecoder().decode(plaintext)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  clearCloudSyncMetadata(): void {
    this.detachE2eeKeyRing();
    this.storage.removeItem(KEY_E2EE_MASTER);
    this.storage.removeItem(KEY_OUTBOX);
    this.storage.removeItem(KEY_CONFLICTS);
    this.storage.removeItem(KEY_ENTITY_SYNC_STATE);
    this.saveState({
      multiDeviceSyncEnabled: false,
      syncReflections: false,
      syncCoachHistory: false,
      lastServerSeq: 0,
      lastSyncedAtIso: null,
      syncEpoch: 1,
    });
  }
}
