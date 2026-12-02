import {
  isDaySessionSyncEntityId,
  validateXpLedgerSyncPayload,
  type AuthenticatedAccount,
  type DevicePlatform,
  type LocalSyncConflictEntry,
  type RegisteredDeviceInfo,
  type SyncPushAcceptedItem,
} from '../domain/premiumContracts';
import {
  evaluateSyncConflict,
  getDefaultConflictPolicy,
  isEntityAllowedForSync,
  isPlaintextPayloadForbidden,
  SYNC_PROTOCOL_LIMITS,
  validateEncryptedSyncEnvelope,
  type ServerSyncRecord,
  type SyncEntityType,
  type SyncMutationEnvelope,
  type SyncPrivacyOptIn,
} from '../domain/syncContracts';
import {
  buildSensitiveSyncAad,
  classifySyncError,
  computeRetryDelayMs,
  deriveSyncUserFacingStatus,
  isTombstoneWindowExpired,
  sanitizeConflictRecordForPrivacy,
  SYNC_OUTBOX_DEFAULTS,
  type DurableDeviceIdentityRecord,
  type DurablePullSessionState,
  type DurableSyncCursorRecord,
  type SyncEntityVersionRecord,
  type SyncOutboxEntry,
  type SyncUserFacingStatus,
  type XpIntegrityConflictEntry,
} from '../domain/syncEngineContracts';
import type {
  AIConversation,
  AIMessage,
  CalendarEvent,
  DaySessionRecord,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  Reflection,
  Task,
  UserPreferences,
  XPRewardRecord,
} from '../domain/types';
import {
  isValidCanonicalRewardRecord,
  mergeCrossDeviceDaySessions,
  mergeCrossDeviceXpLedgers,
  reconcileCrossDeviceRewardRecord,
} from '../domain/xpLedger';
import type {
  AppDataSnapshot,
  MeridianRepository,
  PremiumBackendPort,
  PremiumPreferencesStorePort,
  PulledSyncBatchMutation,
  SyncRunOutcome,
  SyncStoragePort,
} from './ports';

/**
 * Multi-Device Synchronization Engine (L1 Application).
 *
 * Enforces every Window 2 architectural invariant:
 * - Pure L1 Application: ZERO React, Dexie, D1, Cloudflare, or raw fetch imports.
 * - Free Local-First users NEVER trigger background sync, device registration, or outbox writes.
 * - IndexedDB remains the primary data store; local edits work immediately offline.
 * - Durable IndexedDB-backed outbox via `SyncStoragePort` preserves stable `mutationId` and
 *   exact payload across retries, timeouts, refreshes, and browser restarts.
 * - Retry exhaustion transitions transient failures to recoverable `'retry_exhausted'`
 *   (distinct from permanent `'rejected_terminal'` protocol errors), preserving exact
 *   original `mutationId` and payload for manual resume without infinite auto-retry loops.
 * - `409 EXPIRED_MUTATION_REPLAY` preserves unaccepted local edits across the clean full pull
 *   from `serverSeq = 0`, reconciles them against newly pulled server records (new `mutationId`,
 *   recalculated `baseVersion`, manual-merge conflict preservation, and zero XP inflation).
 * - Cross-tab concurrency is guarded by monotonic fencing tokens verified atomically inside
 *   IndexedDB `rw` transactions so an expired/suspended tab can never commit stale work.
 * - Sensitive entities (`reflection`, `coach_conversation`) remain disabled by default and
 *   cannot silently activate until Window 3 cross-device E2EE key sharing is enabled.
 */

class SyncLockLostError extends Error {
  constructor(message = 'Cross-tab sync lease expired or was acquired by another tab.') {
    super(message);
    this.name = 'SyncLockLostError';
  }
}

function makeEntityKey(entityType: SyncEntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

function stableJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? '';
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJsonStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableJsonStringify(obj[k])}`)
    .join(',')}}`;
}

function stableHash(value: unknown): string {
  const json = stableJsonStringify(value);
  let h = 2166136261;
  for (let i = 0; i < json.length; i += 1) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function createUniqueOwnerId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `tab_${Date.now().toString(36)}_${rand}`;
}

function createMutationNonce(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return rand;
}

function createDefaultCursor(accountIdHash: string | null, syncEpoch: number, nowIso: string): DurableSyncCursorRecord {
  return {
    id: 'primary',
    accountIdHash,
    syncEpoch,
    lastServerSeq: 0,
    lastSyncedAtMs: 0,
    lastSyncedAtIso: null,
    activePullSession: null,
    deviceRevoked: false,
    accountDeleted: false,
    lastIntegrityError: null,
    updatedAtIso: nowIso,
  };
}

function outboxEntryToEnvelope(entry: SyncOutboxEntry): SyncMutationEnvelope {
  return {
    mutationId: entry.mutationId,
    deviceId: entry.deviceId,
    syncEpoch: entry.syncEpoch,
    entityType: entry.entityType,
    entityId: entry.entityId,
    op: entry.op,
    baseVersion: entry.baseVersion,
    clientUpdatedAtMs: entry.clientUpdatedAtMs,
    ...(entry.op === 'upsert' && !isPlaintextPayloadForbidden(entry.entityType) && entry.payload !== undefined
      ? { payload: entry.payload }
      : {}),
    ...(entry.encryptedPayload !== undefined ? { encryptedPayload: entry.encryptedPayload } : {}),
    ...(entry.tombstone ? { tombstone: true } : {}),
  };
}

function extractApiErrorFields(err: unknown): {
  status?: number;
  code?: string;
  message?: string;
  retryable?: boolean;
  retryAfterMs?: number;
} {
  if (!err || typeof err !== 'object') {
    return { message: String(err ?? 'Unknown error') };
  }
  const e = err as Record<string, unknown>;
  return {
    status: typeof e.status === 'number' ? e.status : undefined,
    code: typeof e.code === 'string' ? e.code : undefined,
    message: typeof e.message === 'string' ? e.message : undefined,
    retryable: typeof e.retryable === 'boolean' ? e.retryable : undefined,
    retryAfterMs: typeof e.retryAfterMs === 'number' ? e.retryAfterMs : undefined,
  };
}

export interface MultiDeviceSyncEngineOptions {
  repository: MeridianRepository;
  backend: PremiumBackendPort;
  preferencesStore: PremiumPreferencesStorePort;
  syncStorage: SyncStoragePort;
  now?: () => number;
  tabOwnerId?: string;
  lockTtlMs?: number;
  maxAttempts?: number;
  baseRetryDelayMs?: number;
  isOnline?: () => boolean;
  /**
   * Window 3/4 cross-device E2EE key enrollment, wrapping, recovery, and rotation gate.
   * Defaults to `false` so sensitive entities (`reflection`, `coach_conversation`)
   * remain strictly local until all E2EE prerequisites are verified.
   */
  crossDeviceE2eeKeySharingReady?: boolean;
  /** Dynamic prerequisite check wired to E2eeClientService in Window 4 */
  isSensitiveSyncReady?: () => boolean;
}

export class MultiDeviceSyncEngine {
  private readonly repository: MeridianRepository;
  private readonly backend: PremiumBackendPort;
  private readonly preferencesStore: PremiumPreferencesStorePort;
  private readonly syncStorage: SyncStoragePort;
  private readonly now: () => number;
  private readonly tabOwnerId: string;
  private readonly lockTtlMs: number;
  private readonly maxAttempts: number;
  private readonly baseRetryDelayMs: number;
  private readonly isOnlineFn: () => boolean;
  private readonly crossDeviceE2eeKeySharingReady: boolean;
  private readonly isSensitiveSyncReadyFn?: () => boolean;

  private phase: 'idle' | 'connecting' | 'uploading' | 'downloading' = 'idle';
  private attentionMessage: string | null = null;
  private cachedOutbox: SyncOutboxEntry[] = [];
  private cachedConflicts: LocalSyncConflictEntry[] = [];
  private cachedXpConflicts: XpIntegrityConflictEntry[] = [];
  private cachedCursor: DurableSyncCursorRecord | null = null;
  private inTabSyncInFlight = false;
  private inTabRunPromise: Promise<SyncRunOutcome> | null = null;
  private readonly statusListeners = new Set<(status: SyncUserFacingStatus) => void>();

  constructor(options: MultiDeviceSyncEngineOptions) {
    this.repository = options.repository;
    this.backend = options.backend;
    this.preferencesStore = options.preferencesStore;
    this.syncStorage = options.syncStorage;
    this.now = options.now ?? (() => Date.now());
    this.tabOwnerId = options.tabOwnerId ?? createUniqueOwnerId();
    this.lockTtlMs = options.lockTtlMs ?? SYNC_OUTBOX_DEFAULTS.crossTabLockTtlMs;
    this.maxAttempts = options.maxAttempts ?? SYNC_OUTBOX_DEFAULTS.maxAttempts;
    this.baseRetryDelayMs = options.baseRetryDelayMs ?? SYNC_OUTBOX_DEFAULTS.baseRetryDelayMs;
    this.isOnlineFn =
      options.isOnline ??
      (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    this.crossDeviceE2eeKeySharingReady = options.crossDeviceE2eeKeySharingReady === true;
    this.isSensitiveSyncReadyFn = options.isSensitiveSyncReady;
  }

  private isSensitiveSyncGateSatisfied(): boolean {
    if (this.isSensitiveSyncReadyFn) {
      return this.isSensitiveSyncReadyFn();
    }
    return this.crossDeviceE2eeKeySharingReady;
  }

  /* ------------------------------------------------------------------------ */
  /* Fenced Lock Helpers                                                      */
  /* ------------------------------------------------------------------------ */

  private async assertAndRenewLock(fencingToken?: number): Promise<void> {
    if (fencingToken === undefined) return;
    const renewed = await this.syncStorage.renewCrossTabLock(
      this.tabOwnerId,
      fencingToken,
      this.lockTtlMs,
      this.now(),
    );
    if (!renewed) {
      throw new SyncLockLostError();
    }
  }

  private async saveCursorFenced(cursor: DurableSyncCursorRecord, fencingToken?: number): Promise<void> {
    if (fencingToken === undefined) {
      await this.syncStorage.saveCursorState(cursor);
      this.cachedCursor = cursor;
      return;
    }
    const ok = await this.syncStorage.saveCursorStateIfLockHeld(
      cursor,
      this.tabOwnerId,
      fencingToken,
      this.now(),
    );
    if (!ok) {
      throw new SyncLockLostError();
    }
    this.cachedCursor = cursor;
  }

  private async commitOutboxAndVersionsFenced(
    params: {
      putOutbox?: readonly SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
    },
    fencingToken?: number,
  ): Promise<void> {
    if (fencingToken === undefined) {
      if (params.putVersions && params.putVersions.length > 0) {
        await this.syncStorage.putEntityVersions(params.putVersions);
      }
      if (params.deleteVersionKeys && params.deleteVersionKeys.length > 0) {
        await this.syncStorage.deleteEntityVersions(params.deleteVersionKeys);
      }
      if (params.deleteOutboxIds && params.deleteOutboxIds.length > 0) {
        await this.syncStorage.deleteOutboxEntries(params.deleteOutboxIds);
      }
      if (params.putOutbox && params.putOutbox.length > 0) {
        await this.syncStorage.putOutboxEntries(params.putOutbox);
      }
      return;
    }
    const ok = await this.syncStorage.commitOutboxAndVersionsIfLockHeld(
      params,
      this.tabOwnerId,
      fencingToken,
      this.now(),
    );
    if (!ok) {
      throw new SyncLockLostError();
    }
  }

  private async commitRecoveryTransitionFenced(
    params: {
      cursor: DurableSyncCursorRecord;
      putOutbox?: readonly SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
      clearEntityVersions?: boolean;
      putConflicts?: readonly LocalSyncConflictEntry[];
    },
    fencingToken?: number,
  ): Promise<void> {
    if (fencingToken === undefined) {
      if (params.clearEntityVersions) await this.syncStorage.clearEntityVersions();
      if (params.putVersions && params.putVersions.length > 0) await this.syncStorage.putEntityVersions(params.putVersions);
      if (params.deleteVersionKeys && params.deleteVersionKeys.length > 0) await this.syncStorage.deleteEntityVersions(params.deleteVersionKeys);
      if (params.deleteOutboxIds && params.deleteOutboxIds.length > 0) await this.syncStorage.deleteOutboxEntries(params.deleteOutboxIds);
      if (params.putOutbox && params.putOutbox.length > 0) await this.syncStorage.putOutboxEntries(params.putOutbox);
      if (params.putConflicts && params.putConflicts.length > 0) {
        for (const c of params.putConflicts) await this.syncStorage.putConflict(c);
      }
      await this.syncStorage.saveCursorState(params.cursor);
      this.cachedCursor = params.cursor;
      return;
    }
    const ok = await this.syncStorage.commitRecoveryTransitionIfLockHeld(
      params,
      this.tabOwnerId,
      fencingToken,
      this.now(),
    );
    if (!ok) {
      throw new SyncLockLostError();
    }
    this.cachedCursor = params.cursor;
  }

  /* ------------------------------------------------------------------------ */
  /* Hydration, Status & Observability                                        */
  /* ------------------------------------------------------------------------ */

  async hydrate(): Promise<void> {
    const [outbox, conflicts, xpConflicts, cursor] = await Promise.all([
      this.syncStorage.getAllOutboxEntries(),
      this.syncStorage.getConflicts(),
      this.syncStorage.getXpConflicts(),
      this.syncStorage.getCursorState(),
    ]);
    this.cachedOutbox = outbox;
    this.cachedConflicts = conflicts;
    this.cachedXpConflicts = xpConflicts;
    this.cachedCursor = cursor;
    this.attentionMessage = cursor?.lastIntegrityError ?? null;
    this.emitStatus();
  }

  getCachedOutboxCount(): number {
    return this.cachedOutbox.filter(
      (e) => e.status === 'pending' || e.status === 'in_flight' || e.status === 'retry_exhausted',
    ).length;
  }

  getCachedConflicts(): LocalSyncConflictEntry[] {
    return [...this.cachedConflicts];
  }

  getCachedXpConflicts(): XpIntegrityConflictEntry[] {
    return [...this.cachedXpConflicts];
  }

  async acknowledgeXpConflict(conflictId: string): Promise<XpIntegrityConflictEntry[]> {
    await this.syncStorage.acknowledgeXpConflict(conflictId);
    this.cachedXpConflicts = await this.syncStorage.getXpConflicts();
    this.emitStatus();
    return [...this.cachedXpConflicts];
  }

  getUserFacingStatus(params?: { authenticated?: boolean; isOnline?: boolean }): SyncUserFacingStatus {
    const localState = this.preferencesStore.loadState();
    const pendingUploadCount = this.cachedOutbox.filter(
      (e) => e.status === 'pending' || e.status === 'in_flight' || e.status === 'retry_exhausted',
    ).length;
    const retryExhaustedCount = this.cachedOutbox.filter((e) => e.status === 'retry_exhausted').length;
    const terminalFailureCount = this.cachedOutbox.filter((e) => e.status === 'rejected_terminal').length;
    const unackedXpConflicts = this.cachedXpConflicts.filter((c) => !c.acknowledged).length;

    return deriveSyncUserFacingStatus({
      premiumModeEnabled: localState.premiumModeEnabled,
      authenticated: params?.authenticated ?? Boolean(this.cachedCursor?.accountIdHash),
      multiDeviceSyncEnabled: localState.multiDeviceSyncEnabled,
      isOnline: params?.isOnline ?? this.isOnlineFn(),
      phase: this.phase,
      deviceRevoked: Boolean(this.cachedCursor?.deviceRevoked),
      accountDeleted: Boolean(this.cachedCursor?.accountDeleted),
      pendingUploadCount,
      retryExhaustedCount,
      terminalFailureCount,
      conflictCount: this.cachedConflicts.length,
      xpConflictCount: unackedXpConflicts,
      lastSyncedAtIso: this.cachedCursor?.lastSyncedAtIso ?? localState.lastSyncedAtIso,
      attentionMessage: this.attentionMessage,
    });
  }

  subscribeStatus(listener: (status: SyncUserFacingStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private emitStatus(authenticated?: boolean): void {
    const status = this.getUserFacingStatus(authenticated !== undefined ? { authenticated } : undefined);
    for (const listener of Array.from(this.statusListeners)) {
      try {
        listener(status);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Device Identity & Registration (Premium Activation Only)                 */
  /* ------------------------------------------------------------------------ */

  async getOrPersistDeviceIdentity(): Promise<DurableDeviceIdentityRecord> {
    const existingDurable = await this.syncStorage.getDeviceIdentity();
    const localState = this.preferencesStore.loadState();

    if (existingDurable && existingDurable.deviceId.length >= 4) {
      if (localState.deviceId !== existingDurable.deviceId) {
        this.preferencesStore.saveState({
          deviceId: existingDurable.deviceId,
          deviceLabel: existingDurable.label,
          devicePlatform: existingDurable.platform,
        });
      }
      return existingDurable;
    }

    const platform: DevicePlatform = localState.devicePlatform ?? 'web';
    const created: DurableDeviceIdentityRecord = {
      deviceId: localState.deviceId,
      label: localState.deviceLabel || 'Web Browser',
      platform,
      createdAtIso: new Date(this.now()).toISOString(),
    };
    await this.syncStorage.saveDeviceIdentity(created);
    return created;
  }

  /**
   * Registers this device with `POST /api/auth/devices` strictly when Premium Sync is activated.
   * Free Local-First users NEVER call this method.
   */
  async activateDeviceForSync(account: AuthenticatedAccount): Promise<RegisteredDeviceInfo> {
    const state = this.preferencesStore.loadState();
    if (!state.premiumModeEnabled || !state.multiDeviceSyncEnabled) {
      throw new Error('Multi-device sync is disabled. Enable Premium Mode and Multi-Device Sync first.');
    }

    const identity = await this.getOrPersistDeviceIdentity();
    this.phase = 'connecting';
    this.emitStatus(true);

    try {
      const registered = await this.backend.registerDevice({
        deviceId: identity.deviceId,
        label: identity.label,
        platform: identity.platform,
      });

      const updatedIdentity: DurableDeviceIdentityRecord = {
        ...identity,
        deviceId: registered.deviceId,
        label: registered.label,
        platform: registered.platform,
        registeredAccountIdHash: account.accountIdHash,
        registeredAtIso: registered.registeredAtIso,
        revokedAtIso: registered.revokedAtIso ?? undefined,
      };
      await this.syncStorage.saveDeviceIdentity(updatedIdentity);
      this.preferencesStore.saveState({
        deviceId: registered.deviceId,
        deviceLabel: registered.label,
        devicePlatform: registered.platform,
      });

      const existingCursor = await this.syncStorage.getCursorState();
      if (existingCursor?.deviceRevoked && !registered.revokedAtIso) {
        const resetCursor: DurableSyncCursorRecord = {
          ...existingCursor,
          deviceRevoked: false,
          updatedAtIso: new Date(this.now()).toISOString(),
        };
        await this.syncStorage.saveCursorState(resetCursor);
        this.cachedCursor = resetCursor;
      }

      this.phase = 'idle';
      this.emitStatus(true);
      return registered;
    } catch (err) {
      this.phase = 'idle';
      await this.handleHaltingAuthOrLifecycleError(err);
      throw err;
    }
  }

  private async ensureDeviceRegisteredIfNeeded(account: AuthenticatedAccount): Promise<DurableDeviceIdentityRecord> {
    const identity = await this.getOrPersistDeviceIdentity();
    if (identity.registeredAccountIdHash === account.accountIdHash && !identity.revokedAtIso) {
      return identity;
    }
    if (typeof this.backend.registerDevice === 'function') {
      await this.activateDeviceForSync(account);
      return (await this.syncStorage.getDeviceIdentity()) ?? identity;
    }
    return identity;
  }

  /* ------------------------------------------------------------------------ */
  /* Local Mutation Staging & Durable Outbox                                  */
  /* ------------------------------------------------------------------------ */

  /**
   * A persisted `in_flight` mutation can only be live while its tab holds the
   * cross-tab lease. Once this tab acquires the lease, any remaining in-flight
   * entries are orphans from a closed, reloaded, or crashed tab. Requeue them
   * with their original mutationId and payload so retries stay idempotent.
   */
  private async recoverOrphanedInFlightEntries(fencingToken?: number): Promise<number> {
    const entries = await this.syncStorage.getAllOutboxEntries();
    const orphaned = entries.filter((entry) => entry.status === 'in_flight');
    if (orphaned.length === 0) return 0;

    const nowMs = this.now();
    await this.commitOutboxAndVersionsFenced(
      {
        putOutbox: orphaned.map((entry) => ({
          ...entry,
          status: 'pending' as const,
          nextRetryAtMs: nowMs,
          updatedAtMs: nowMs,
        })),
      },
      fencingToken,
    );
    this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
    return orphaned.length;
  }

  /**
   * Stages changed local entities and tombstones into the durable IndexedDB outbox.
   * - Local writes in IndexedDB have already completed before this runs.
   * - Reuses the exact existing `mutationId` & payload when the same logical mutation is
   *   already pending/in-flight/retry_exhausted (never mints a new `mutationId` on retry or timeout).
   * - Enforces the Window 3 sensitive sync boundary (`crossDeviceE2eeKeySharingReady`).
   */
  async stageLocalDeltasToOutbox(
    account: AuthenticatedAccount,
    snapshot?: AppDataSnapshot,
    fencingToken?: number,
  ): Promise<SyncOutboxEntry[]> {
    const state = this.preferencesStore.loadState();
    if (!state.premiumModeEnabled || !state.multiDeviceSyncEnabled) {
      return [];
    }

    const nowMs = this.now();
    const device = await this.getOrPersistDeviceIdentity();
    const data = snapshot ?? (await this.repository.loadAll());
    const sensitiveReady = this.isSensitiveSyncGateSatisfied();
    const optIn: SyncPrivacyOptIn = {
      syncReflections: sensitiveReady && state.syncReflections,
      syncCoachHistory: sensitiveReady && state.syncCoachHistory,
    };

    const [existingOutbox, versionRecords, unresolvedConflicts] = await Promise.all([
      this.syncStorage.getAllOutboxEntries(),
      this.syncStorage.getAllEntityVersions(),
      this.syncStorage.getConflicts(),
    ]);

    const versionByKey = new Map<string, SyncEntityVersionRecord>(
      versionRecords.map((v) => [v.entityKey, v]),
    );
    const unresolvedConflictIds = new Set(unresolvedConflicts.map((c) => c.id));

    // Purge any pending unsent sensitive entries if the user opted out or E2EE key sharing is not ready
    const toDeleteIds: string[] = [];
    const retainedOutbox: SyncOutboxEntry[] = [];
    for (const entry of existingOutbox) {
      if (
        (entry.status === 'pending' || entry.status === 'in_flight' || entry.status === 'retry_exhausted') &&
        !isEntityAllowedForSync(entry.entityType, optIn)
      ) {
        toDeleteIds.push(entry.mutationId);
        continue;
      }
      retainedOutbox.push(entry);
    }

    const activeByEntityKey = new Map<string, SyncOutboxEntry>();
    const terminalByEntityKey = new Map<string, SyncOutboxEntry>();
    for (const entry of retainedOutbox) {
      if (entry.status === 'pending' || entry.status === 'in_flight' || entry.status === 'retry_exhausted') {
        activeByEntityKey.set(entry.entityKey, entry);
      } else if (entry.status === 'conflicted' || entry.status === 'rejected_terminal') {
        terminalByEntityKey.set(entry.entityKey, entry);
      }
    }

    const upsertsToStore: SyncOutboxEntry[] = [];
    const currentKeys = new Set<string>();

    const stageEntityUpsert = async (
      entityType: SyncEntityType,
      entityId: string,
      rawPayload: Record<string, unknown>,
      deterministicMutationId?: string,
    ): Promise<void> => {
      if (!isEntityAllowedForSync(entityType, optIn)) return;

      const key = makeEntityKey(entityType, entityId);
      currentKeys.add(key);

      // Do not re-submit an entity with an unresolved manual conflict until user resolves it
      if (unresolvedConflictIds.has(key)) return;

      const contentHash = stableHash(rawPayload);
      const known = versionByKey.get(key);
      if (known && known.contentHash === contentHash && known.syncEpoch === account.syncEpoch) {
        return; // Unchanged since last confirmed sync
      }

      // If this exact logical mutation already reached terminal conflicted or rejected_terminal state, never re-submit it
      const existingTerminal = terminalByEntityKey.get(key);
      if (existingTerminal && existingTerminal.contentHash === contentHash) {
        return;
      }

      // Stable mutationId guarantee: reuse exact existing pending/in-flight/retry_exhausted mutationId & payload
      const existingActive = activeByEntityKey.get(key);
      if (existingActive) {
        if (
          existingActive.op === 'upsert' &&
          existingActive.contentHash === contentHash &&
          existingActive.syncEpoch === account.syncEpoch
        ) {
          return; // Exact same logical mutation already queued -> preserve mutationId & payload
        }
        if (existingActive.status === 'in_flight' || existingActive.status === 'retry_exhausted') {
          return; // Never mutate an in-flight or retry-exhausted entry (preserves original mutationId for replay)
        }
        // User edited the entity again locally before upload: supersede old unsent pending entry
        toDeleteIds.push(existingActive.mutationId);
      }

      const baseVersion = known && known.syncEpoch === account.syncEpoch ? known.version : 0;
      const mutationId =
        deterministicMutationId ??
        `mut:${device.deviceId}:${entityType}:${entityId}:${baseVersion}:${contentHash}:${createMutationNonce()}`;

      let payload: Record<string, unknown> | undefined = rawPayload;
      let encryptedPayload: SyncOutboxEntry['encryptedPayload'];

      if (isPlaintextPayloadForbidden(entityType)) {
        const sensitiveType = entityType as 'reflection' | 'coach_conversation';
        const expectedAad = buildSensitiveSyncAad({
          accountIdHash: account.accountIdHash,
          entityType: sensitiveType,
          entityId,
          syncEpoch: account.syncEpoch,
        });
        encryptedPayload = await this.preferencesStore.encryptSensitivePayload(
          account.accountIdHash,
          sensitiveType,
          entityId,
          account.syncEpoch,
          rawPayload,
        );
        const envValidation = validateEncryptedSyncEnvelope(encryptedPayload, expectedAad);
        if (!envValidation.valid) {
          throw new Error(`Sensitive payload encryption validation failed: ${envValidation.errors.join('; ')}`);
        }
        payload = undefined;
      }

      const entry: SyncOutboxEntry = {
        mutationId,
        deviceId: device.deviceId,
        syncEpoch: account.syncEpoch,
        entityType,
        entityId,
        entityKey: key,
        op: 'upsert',
        baseVersion,
        clientUpdatedAtMs: nowMs,
        ...(payload !== undefined ? { payload } : {}),
        ...(encryptedPayload !== undefined ? { encryptedPayload } : {}),
        contentHash,
        status: 'pending',
        attemptCount: 0,
        maxAttempts: this.maxAttempts,
        nextRetryAtMs: nowMs,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      upsertsToStore.push(entry);
      activeByEntityKey.set(key, entry);
    };

    // Core entities (enabled by default for Premium Sync)
    for (const goal of data.goals) {
      await stageEntityUpsert('goal', goal.id, goal as unknown as Record<string, unknown>);
    }
    for (const ms of data.milestones) {
      await stageEntityUpsert('milestone', ms.id, ms as unknown as Record<string, unknown>);
    }
    for (const habit of data.habits) {
      await stageEntityUpsert('habit', habit.id, habit as unknown as Record<string, unknown>);
    }
    for (const log of data.habitLogs) {
      await stageEntityUpsert('habit_log', log.id, log as unknown as Record<string, unknown>);
    }
    for (const task of data.tasks) {
      await stageEntityUpsert('task', task.id, task as unknown as Record<string, unknown>);
    }
    for (const ev of data.calendarEvents) {
      await stageEntityUpsert('calendar_event', ev.id, ev as unknown as Record<string, unknown>);
    }
    await stageEntityUpsert('preferences', data.preferences.id, data.preferences as unknown as Record<string, unknown>);
    await stageEntityUpsert(
      'focus_settings',
      data.focusSettings.id,
      data.focusSettings as unknown as Record<string, unknown>,
    );

    // Append-only XP Ledger & Day Sessions (NEVER sync raw mutable profile.xp)
    for (const entry of data.xpLedger ?? []) {
      const raw = entry as unknown as Record<string, unknown>;
      if (!isValidCanonicalRewardRecord(entry) && !validateXpLedgerSyncPayload(raw).valid) continue;
      await stageEntityUpsert(
        'xp_ledger_entry',
        entry.idempotencyKey,
        entry as unknown as Record<string, unknown>,
        `xp:${entry.idempotencyKey}:${entry.status}`,
      );
    }
    for (const session of data.daySessions ?? []) {
      const entityId = `day_session:${session.dayId}`;
      await stageEntityUpsert(
        'xp_ledger_entry',
        entityId,
        session as unknown as Record<string, unknown>,
        `day_session:${session.dayId}:${session.status}:${session.committedXpTotal}`,
      );
    }

    // Sensitive entities (strictly gated on Window 3 crossDeviceE2eeKeySharingReady + explicit opt-in)
    if (optIn.syncReflections) {
      for (const ref of data.reflections) {
        await stageEntityUpsert('reflection', ref.id, ref as unknown as Record<string, unknown>);
      }
    }
    if (optIn.syncCoachHistory) {
      for (const conv of data.conversations) {
        const convMessages = data.messages.filter((m) => m.conversationId === conv.id);
        await stageEntityUpsert('coach_conversation', conv.id, {
          conversation: conv,
          messages: convMessages,
        });
      }
    }

    // Tombstone deletions for previously synced entities removed locally
    const deletableTypes = new Set<SyncEntityType>([
      'goal',
      'milestone',
      'habit',
      'habit_log',
      'task',
      'calendar_event',
      ...(optIn.syncReflections ? (['reflection'] as const) : []),
      ...(optIn.syncCoachHistory ? (['coach_conversation'] as const) : []),
    ]);

    for (const ver of versionRecords) {
      if (currentKeys.has(ver.entityKey)) continue;
      if (ver.syncEpoch !== account.syncEpoch) continue;
      if (!deletableTypes.has(ver.entityType)) continue;
      if (unresolvedConflictIds.has(ver.entityKey)) continue;

      const existingActive = activeByEntityKey.get(ver.entityKey);
      if (existingActive && existingActive.op === 'delete' && existingActive.baseVersion === ver.version) {
        continue; // Stable tombstone mutationId already queued
      }
      if (existingActive?.status === 'in_flight' || existingActive?.status === 'retry_exhausted') continue;
      if (existingActive) toDeleteIds.push(existingActive.mutationId);

      const deleteEntry: SyncOutboxEntry = {
        mutationId: `del:${device.deviceId}:${ver.entityType}:${ver.entityId}:${ver.version}:${createMutationNonce()}`,
        deviceId: device.deviceId,
        syncEpoch: account.syncEpoch,
        entityType: ver.entityType,
        entityId: ver.entityId,
        entityKey: ver.entityKey,
        op: 'delete',
        baseVersion: ver.version,
        clientUpdatedAtMs: nowMs,
        tombstone: true,
        contentHash: `tombstone:${ver.version}`,
        status: 'pending',
        attemptCount: 0,
        maxAttempts: this.maxAttempts,
        nextRetryAtMs: nowMs,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      upsertsToStore.push(deleteEntry);
      activeByEntityKey.set(ver.entityKey, deleteEntry);
    }

    // Batch IndexedDB writes atomically under fencing token
    if (toDeleteIds.length > 0 || upsertsToStore.length > 0) {
      await this.commitOutboxAndVersionsFenced(
        {
          deleteOutboxIds: toDeleteIds,
          putOutbox: upsertsToStore,
        },
        fencingToken,
      );
    }

    this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
    this.emitStatus(true);
    return this.cachedOutbox;
  }

  /**
   * Transitions recoverable `'retry_exhausted'` entries back to `'pending'` while preserving
   * the EXACT original `mutationId` and exact original payload.
   * Permanent `'rejected_terminal'` protocol errors are NEVER automatically or manually resumed.
   */
  private async restoreRetryExhaustedEntriesForManualResume(fencingToken?: number): Promise<number> {
    const allEntries = await this.syncStorage.getAllOutboxEntries();
    const nowMs = this.now();
    const toResume: SyncOutboxEntry[] = [];

    for (const entry of allEntries) {
      if (entry.status === 'retry_exhausted') {
        toResume.push({
          ...entry,
          status: 'pending',
          rejectionCategory: undefined,
          attemptCount: 0,
          nextRetryAtMs: nowMs,
          updatedAtMs: nowMs,
        });
      }
    }

    if (toResume.length > 0) {
      await this.commitOutboxAndVersionsFenced({ putOutbox: toResume }, fencingToken);
      this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
      this.attentionMessage = null;
    }

    return toResume.length;
  }

  /**
   * Explicit user-initiated recovery for paused (`retry_exhausted`) mutations.
   * Preserves exact original `mutationId` and payload so server-side replay/idempotency works safely.
   */
  async resumeRetryExhaustedSync(
    account: AuthenticatedAccount,
    options?: { pageSize?: number },
  ): Promise<SyncRunOutcome> {
    return this.runSyncNow(account, { ...options, manualResume: true });
  }

  /* ------------------------------------------------------------------------ */
  /* Push Protocol (POST /api/sync/push)                                      */
  /* ------------------------------------------------------------------------ */

  private async pushPendingOutbox(
    account: AuthenticatedAccount,
    cursor: DurableSyncCursorRecord,
    device: DurableDeviceIdentityRecord,
    fencingToken?: number,
    allowDeviceReregister = true,
  ): Promise<{
    pushedCount: number;
    replayedCount: number;
    conflictCount: number;
    latestSeq: number;
    requiresCleanPull: boolean;
    recoveryCursor?: DurableSyncCursorRecord;
    haltedReason?: string;
    newSyncEpoch?: number;
  }> {
    const nowMs = this.now();
    const allEntries = await this.syncStorage.getAllOutboxEntries();
    const readyEntries = allEntries.filter(
      (e) =>
        e.status === 'pending' &&
        e.attemptCount < e.maxAttempts &&
        e.nextRetryAtMs <= nowMs,
    );

    if (readyEntries.length === 0) {
      return {
        pushedCount: 0,
        replayedCount: 0,
        conflictCount: 0,
        latestSeq: cursor.lastServerSeq,
        requiresCleanPull: false,
      };
    }

    this.phase = 'uploading';
    this.emitStatus(true);

    let pushedCount = 0;
    let replayedCount = 0;
    let conflictCount = 0;
    let latestSeq = cursor.lastServerSeq;

    for (let i = 0; i < readyEntries.length; i += SYNC_PROTOCOL_LIMITS.maxMutationsPerBatch) {
      await this.assertAndRenewLock(fencingToken);

      const chunk = readyEntries.slice(i, i + SYNC_PROTOCOL_LIMITS.maxMutationsPerBatch);
      const attemptNowMs = this.now();

      // Mark chunk in_flight durably under fencing token BEFORE network request
      const inFlightChunk: SyncOutboxEntry[] = chunk.map((e) => ({
        ...e,
        status: 'in_flight',
        updatedAtMs: attemptNowMs,
      }));
      await this.commitOutboxAndVersionsFenced({ putOutbox: inFlightChunk }, fencingToken);
      this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();

      try {
        const pushRes = await this.backend.pushSyncBatch({
          deviceId: device.deviceId,
          syncEpoch: account.syncEpoch,
          cursor: {
            serverSeq: latestSeq,
            syncEpoch: account.syncEpoch,
            updatedAtIso: new Date(attemptNowMs).toISOString(),
          },
          mutations: inFlightChunk.map(outboxEntryToEnvelope),
        });

        // Verify lease is still held after network round-trip before committing anything
        await this.assertAndRenewLock(fencingToken);

        latestSeq = Math.max(latestSeq, pushRes.cursor.serverSeq);
        const byMutationId = new Map(inFlightChunk.map((e) => [e.mutationId, e]));
        const acceptedIdsToDelete: string[] = [];
        const versionUpdates: SyncEntityVersionRecord[] = [];
        const versionDeletes: string[] = [];
        const updatedEntries: SyncOutboxEntry[] = [];
        const serverWinsToApply: ServerSyncRecord[] = [];

        const handleSettledItem = (item: SyncPushAcceptedItem, isReplay: boolean) => {
          const orig = byMutationId.get(item.mutationId);
          if (!orig) return;
          acceptedIdsToDelete.push(item.mutationId);
          if (isReplay) replayedCount += 1;
          else pushedCount += 1;

          if (orig.op === 'delete') {
            versionDeletes.push(orig.entityKey);
          } else {
            versionUpdates.push({
              entityKey: orig.entityKey,
              entityType: item.entityType,
              entityId: item.entityId,
              version: item.version,
              contentHash: orig.contentHash,
              syncEpoch: pushRes.syncEpoch,
              updatedAtMs: this.now(),
            });
          }
        };

        for (const acc of pushRes.accepted) {
          handleSettledItem(acc, false);
        }

        const replayedSet = new Set<string>();
        for (const rep of pushRes.replayed ?? []) {
          replayedSet.add(rep.mutationId);
          handleSettledItem(rep, true);
        }
        for (const dupId of pushRes.duplicateMutationIds ?? []) {
          if (replayedSet.has(dupId)) continue;
          const orig = byMutationId.get(dupId);
          if (orig) {
            acceptedIdsToDelete.push(dupId);
            replayedCount += 1;
            if (orig.op === 'delete') {
              versionDeletes.push(orig.entityKey);
            } else {
              versionUpdates.push({
                entityKey: orig.entityKey,
                entityType: orig.entityType,
                entityId: orig.entityId,
                version: orig.baseVersion + 1,
                contentHash: orig.contentHash,
                syncEpoch: pushRes.syncEpoch,
                updatedAtMs: this.now(),
              });
            }
          }
        }

        for (const conflictItem of pushRes.conflicts) {
          const orig = byMutationId.get(conflictItem.conflict.mutationId);
          if (!orig) continue;
          conflictCount += 1;

          const policy = conflictItem.conflict.resolution ?? getDefaultConflictPolicy(orig.entityType);
          const localEval = evaluateSyncConflict(
            outboxEntryToEnvelope(orig),
            conflictItem.serverRecord,
            policy,
          );
          const effectiveWinner = conflictItem.conflict.winner ?? localEval.record?.winner ?? 'server';

          if (policy === 'manual_merge_required' && conflictItem.serverRecord) {
            // Preserve local edits untouched; mark outbox entry terminally conflicted so it is never re-submitted
            updatedEntries.push({
              ...orig,
              status: 'conflicted',
              lastErrorCode: conflictItem.conflict.reason ?? 'version_mismatch',
              lastErrorMessage: 'Conflict requires user review.',
              serverVersion: conflictItem.serverRecord.version,
              serverSeq: conflictItem.serverRecord.serverSeq,
              updatedAtMs: this.now(),
            });

            const conflictRecord: LocalSyncConflictEntry = sanitizeConflictRecordForPrivacy({
              id: orig.entityKey,
              entityType: orig.entityType,
              entityId: orig.entityId,
              localPayload: isPlaintextPayloadForbidden(orig.entityType) ? null : (orig.payload ?? null),
              serverRecord: conflictItem.serverRecord,
              conflict: conflictItem.conflict,
              detectedAtIso: new Date(this.now()).toISOString(),
            });
            await this.syncStorage.putConflict(conflictRecord);
          } else if (effectiveWinner === 'client' && conflictItem.serverRecord) {
            // Rebase to server version with a NEW mutationId so client_wins / LWW-client succeeds
            acceptedIdsToDelete.push(orig.mutationId);
            const rebasedNow = this.now();
            updatedEntries.push({
              ...orig,
              mutationId: `rebase:${device.deviceId}:${orig.entityType}:${orig.entityId}:${conflictItem.serverRecord.version}:${createMutationNonce()}`,
              baseVersion: conflictItem.serverRecord.version,
              clientUpdatedAtMs: rebasedNow,
              status: 'pending',
              attemptCount: 0,
              nextRetryAtMs: rebasedNow,
              updatedAtMs: rebasedNow,
            });
          } else if (conflictItem.serverRecord) {
            // server_wins / append_only_idempotent / tombstone anti-resurrection -> apply server record locally
            acceptedIdsToDelete.push(orig.mutationId);
            serverWinsToApply.push(conflictItem.serverRecord);
          } else {
            updatedEntries.push({
              ...orig,
              status: 'conflicted',
              lastErrorCode: conflictItem.conflict.reason ?? 'version_mismatch',
              lastErrorMessage: 'Server rejected conflicting mutation.',
              updatedAtMs: this.now(),
            });
          }
        }

        // Atomically commit settled outbox & version state ONLY if fencing token is still valid
        await this.commitOutboxAndVersionsFenced(
          {
            putVersions: versionUpdates,
            deleteVersionKeys: versionDeletes,
            deleteOutboxIds: acceptedIdsToDelete,
            putOutbox: updatedEntries,
          },
          fencingToken,
        );

        if (serverWinsToApply.length > 0) {
          await this.applyServerRecordsPage(serverWinsToApply, account.syncEpoch, {
            fencingToken,
            accountIdHash: account.accountIdHash,
          });
        }

        this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
        this.cachedConflicts = await this.syncStorage.getConflicts();
      } catch (err) {
        if (err instanceof SyncLockLostError) throw err;

        const classified = classifySyncError(extractApiErrorFields(err));

        if (classified.action === 'device_revoked_halt' || classified.action === 'account_deleted_halt') {
          await this.handleHaltingAuthOrLifecycleError(err);
          return {
            pushedCount,
            replayedCount,
            conflictCount,
            latestSeq,
            requiresCleanPull: false,
            haltedReason: classified.code,
          };
        }

        if (classified.action === 'device_not_registered_reregister' && allowDeviceReregister) {
          // Restore chunk to pending with exact same mutationIds, register device once, and retry
          await this.commitOutboxAndVersionsFenced(
            { putOutbox: inFlightChunk.map((e) => ({ ...e, status: 'pending', updatedAtMs: this.now() })) },
            fencingToken,
          );
          await this.activateDeviceForSync(account);
          return this.pushPendingOutbox(account, cursor, device, fencingToken, false);
        }

        if (classified.action === 'retry_after_in_flight') {
          const retryNow = this.now();
          const updated: SyncOutboxEntry[] = inFlightChunk.map((e) => {
            const nextAttempts = e.attemptCount + 1;
            const exhausted = nextAttempts >= e.maxAttempts;
            const delayMs = computeRetryDelayMs({
              attemptCount: nextAttempts,
              retryAfterMs: classified.retryAfterMs,
              baseDelayMs: this.baseRetryDelayMs,
            });
            return {
              ...e,
              status: exhausted ? 'retry_exhausted' : 'pending',
              ...(exhausted ? { rejectionCategory: 'retry_exhausted' as const } : {}),
              attemptCount: nextAttempts,
              nextRetryAtMs: retryNow + delayMs,
              lastErrorCode: classified.code,
              lastErrorMessage: classified.userFriendlyMessage,
              updatedAtMs: retryNow,
            };
          });
          await this.commitOutboxAndVersionsFenced({ putOutbox: updated }, fencingToken);
          this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
          this.attentionMessage = updated.some((e) => e.status === 'retry_exhausted')
            ? classified.userFriendlyMessage
            : null;
          return {
            pushedCount,
            replayedCount,
            conflictCount,
            latestSeq,
            requiresCleanPull: false,
            haltedReason: classified.code,
          };
        }

        if (
          classified.action === 'integrity_mismatch_terminal' ||
          classified.action === 'invalid_batch_terminal'
        ) {
          const failNow = this.now();
          const terminalEntries: SyncOutboxEntry[] = inFlightChunk.map((e) => ({
            ...e,
            status: 'rejected_terminal',
            rejectionCategory: 'protocol_terminal',
            attemptCount: e.attemptCount + 1,
            lastErrorCode: classified.code,
            lastErrorMessage: classified.userFriendlyMessage,
            updatedAtMs: failNow,
          }));
          await this.commitOutboxAndVersionsFenced({ putOutbox: terminalEntries }, fencingToken);
          this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
          this.attentionMessage = classified.userFriendlyMessage;
          const nextCursor: DurableSyncCursorRecord = {
            ...cursor,
            lastIntegrityError: classified.userFriendlyMessage,
            updatedAtIso: new Date(failNow).toISOString(),
          };
          await this.saveCursorFenced(nextCursor, fencingToken);
          throw err;
        }

        if (
          classified.action === 'expired_mutation_clean_pull' ||
          classified.action === 'stale_epoch_clean_pull' ||
          classified.action === 'tombstone_expired_clean_pull'
        ) {
          let newSyncEpoch = account.syncEpoch;
          if (
            (classified.action === 'stale_epoch_clean_pull' ||
              classified.action === 'tombstone_expired_clean_pull') &&
            typeof this.backend.getSyncStatus === 'function'
          ) {
            const statusRes = await this.backend.getSyncStatus().catch(() => null);
            if (statusRes && typeof statusRes.syncEpoch === 'number') {
              newSyncEpoch = statusRes.syncEpoch;
            }
          }

          // Snapshot unaccepted local edits and persist recoveryPhase='pulling' ATOMICALLY
          // inside IndexedDB BEFORE deleting the expired outbox mutationIds so a crash or
          // browser restart at ANY point resumes the exact same recovery session safely.
          const preservedEdits = inFlightChunk.map((e) => structuredClone(e));
          const recoveryNowMs = this.now();
          const recoveryNowIso = new Date(recoveryNowMs).toISOString();
          const recoverySession: DurablePullSessionState = {
            syncEpoch: newSyncEpoch,
            afterServerSeq: 0,
            snapshotHighWatermarkSeq: undefined,
            pageSize: SYNC_PROTOCOL_LIMITS.maxPullPageSize,
            pagesApplied: 0,
            startedAtMs: recoveryNowMs,
            updatedAtMs: recoveryNowMs,
            recoveryPhase: 'pulling',
            expiredUnacceptedEdits: preservedEdits,
            capturedServerRecordsByKey: {},
            reconciledEntityKeys: [],
          };
          const recoveryCursor: DurableSyncCursorRecord = {
            ...cursor,
            accountIdHash: account.accountIdHash,
            syncEpoch: newSyncEpoch,
            lastServerSeq: 0,
            activePullSession: recoverySession,
            updatedAtIso: recoveryNowIso,
          };

          await this.commitRecoveryTransitionFenced(
            {
              cursor: recoveryCursor,
              deleteOutboxIds: inFlightChunk.map((e) => e.mutationId),
              clearEntityVersions: true,
            },
            fencingToken,
          );
          this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
          return {
            pushedCount,
            replayedCount,
            conflictCount,
            latestSeq: 0,
            requiresCleanPull: true,
            recoveryCursor,
            newSyncEpoch,
          };
        }

        if (classified.action === 'auth_or_entitlement_halt') {
          // Preserve exact outbox entries locally without discarding unaccepted edits
          await this.commitOutboxAndVersionsFenced(
            {
              putOutbox: inFlightChunk.map((e) => ({
                ...e,
                status: 'pending',
                lastErrorCode: classified.code,
                lastErrorMessage: classified.userFriendlyMessage,
                updatedAtMs: this.now(),
              })),
            },
            fencingToken,
          );
          this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
          this.attentionMessage = classified.userFriendlyMessage;
          throw err;
        }

        // Transient network / timeout / 5xx / rate limit: preserve exact mutationId & payload,
        // bounded backoff -> recoverable `retry_exhausted` (NEVER permanent data loss).
        const retryNow = this.now();
        const backoffEntries: SyncOutboxEntry[] = inFlightChunk.map((e) => {
          const nextAttempts = e.attemptCount + 1;
          const exhausted = nextAttempts >= e.maxAttempts;
          const delayMs = computeRetryDelayMs({
            attemptCount: nextAttempts,
            retryAfterMs: classified.retryAfterMs,
            baseDelayMs: this.baseRetryDelayMs,
          });
          return {
            ...e,
            status: exhausted ? 'retry_exhausted' : 'pending',
            ...(exhausted ? { rejectionCategory: 'retry_exhausted' as const } : {}),
            attemptCount: nextAttempts,
            nextRetryAtMs: retryNow + delayMs,
            lastErrorCode: classified.code,
            lastErrorMessage: classified.userFriendlyMessage,
            updatedAtMs: retryNow,
          };
        });
        await this.commitOutboxAndVersionsFenced({ putOutbox: backoffEntries }, fencingToken);
        this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
        this.attentionMessage = classified.userFriendlyMessage;
        throw err;
      }
    }

    return {
      pushedCount,
      replayedCount,
      conflictCount,
      latestSeq,
      requiresCleanPull: false,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* Post-Clean-Pull Reconciliation of Unaccepted Local Edits                 */
  /* ------------------------------------------------------------------------ */

  private async reconcileDurableRecoverySession(
    account: AuthenticatedAccount,
    device: DurableDeviceIdentityRecord,
    cursor: DurableSyncCursorRecord,
    fencingToken?: number,
  ): Promise<{ requeuedCount: number; conflictsCreated: number; cursor: DurableSyncCursorRecord }> {
    const session = cursor.activePullSession;
    if (!session || session.recoveryPhase !== 'reconciling') {
      return { requeuedCount: 0, conflictsCreated: 0, cursor };
    }

    await this.assertAndRenewLock(fencingToken);

    const preservedEdits = session.expiredUnacceptedEdits ?? [];
    const capturedByKey = session.capturedServerRecordsByKey ?? {};
    const alreadyReconciled = new Set(session.reconciledEntityKeys ?? []);
    const [existingOutbox, existingConflicts] = await Promise.all([
      this.syncStorage.getAllOutboxEntries(),
      this.syncStorage.getConflicts(),
    ]);
    const existingConflictIds = new Set(existingConflicts.map((c) => c.id));

    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const newOutboxEntries: SyncOutboxEntry[] = [];
    const versionUpdates: SyncEntityVersionRecord[] = [];
    const newConflicts: LocalSyncConflictEntry[] = [];
    const tombstonesToApply: ServerSyncRecord[] = [];

    for (const preserved of preservedEdits) {
      if (alreadyReconciled.has(preserved.entityKey)) {
        continue;
      }

      const alreadyQueued = existingOutbox.some(
        (e) =>
          e.entityKey === preserved.entityKey &&
          e.status === 'pending' &&
          e.op === preserved.op &&
          e.contentHash === preserved.contentHash,
      );
      if (alreadyQueued) {
        continue;
      }

      const pulledServer = capturedByKey[preserved.entityKey];

      if (preserved.entityType === 'xp_ledger_entry') {
        if (pulledServer && pulledServer.payload) {
          const pulledStatus = (pulledServer.payload as Record<string, unknown>).status;
          const localStatus = preserved.payload?.status;
          if (pulledStatus === 'committed' || pulledStatus === localStatus) {
            continue;
          }
        }
        const recoveryMutationId = `recovery:${device.deviceId}:${preserved.entityType}:${preserved.entityId}:${pulledServer?.version ?? 0}:${createMutationNonce()}`;
        newOutboxEntries.push({
          ...preserved,
          mutationId: recoveryMutationId,
          syncEpoch: account.syncEpoch,
          baseVersion: pulledServer?.version ?? 0,
          status: 'pending',
          rejectionCategory: undefined,
          attemptCount: 0,
          nextRetryAtMs: nowMs,
          lastErrorCode: undefined,
          lastErrorMessage: undefined,
          updatedAtMs: nowMs,
        });
        continue;
      }

      if (!pulledServer) {
        if (preserved.op === 'delete') {
          continue;
        }
        const recoveryMutationId = `recovery:${device.deviceId}:${preserved.entityType}:${preserved.entityId}:0:${createMutationNonce()}`;
        newOutboxEntries.push({
          ...preserved,
          mutationId: recoveryMutationId,
          syncEpoch: account.syncEpoch,
          baseVersion: 0,
          status: 'pending',
          rejectionCategory: undefined,
          attemptCount: 0,
          nextRetryAtMs: nowMs,
          lastErrorCode: undefined,
          lastErrorMessage: undefined,
          updatedAtMs: nowMs,
        });
        continue;
      }

      if (pulledServer.deletedAtMs !== undefined) {
        tombstonesToApply.push(pulledServer);
        continue;
      }

      let serverPayload: Record<string, unknown> | null = pulledServer.payload ?? null;
      if (isPlaintextPayloadForbidden(preserved.entityType) && pulledServer.encryptedPayload) {
        const expectedAad = buildSensitiveSyncAad({
          accountIdHash: account.accountIdHash,
          entityType: preserved.entityType as 'reflection' | 'coach_conversation',
          entityId: preserved.entityId,
          syncEpoch: pulledServer.syncEpoch ?? account.syncEpoch,
        });
        serverPayload = await this.preferencesStore.decryptSensitivePayload(
          pulledServer.encryptedPayload,
          expectedAad,
        );
      }
      const serverHash = serverPayload ? stableHash(serverPayload) : null;

      if (serverHash !== null) {
        versionUpdates.push({
          entityKey: preserved.entityKey,
          entityType: preserved.entityType,
          entityId: preserved.entityId,
          version: pulledServer.version,
          contentHash: serverHash,
          syncEpoch: account.syncEpoch,
          updatedAtMs: nowMs,
        });
      }

      if (preserved.op === 'upsert' && serverHash !== null && serverHash === preserved.contentHash) {
        continue;
      }

      const policy = getDefaultConflictPolicy(preserved.entityType);
      if (policy === 'manual_merge_required') {
        if (!existingConflictIds.has(preserved.entityKey)) {
          newConflicts.push(
            sanitizeConflictRecordForPrivacy({
              id: preserved.entityKey,
              entityType: preserved.entityType,
              entityId: preserved.entityId,
              localPayload: isPlaintextPayloadForbidden(preserved.entityType) ? null : (preserved.payload ?? null),
              serverRecord: pulledServer,
              conflict: {
                mutationId: preserved.mutationId,
                entityType: preserved.entityType,
                entityId: preserved.entityId,
                resolution: 'manual_merge_required',
                winner: 'manual',
                reason: 'version_mismatch',
                serverVersion: pulledServer.version,
                clientBaseVersion: preserved.baseVersion,
              },
              detectedAtIso: nowIso,
            }),
          );
        }
        continue;
      }

      const recoveryMutationId = `recovery:${device.deviceId}:${preserved.entityType}:${preserved.entityId}:${pulledServer.version}:${createMutationNonce()}`;
      newOutboxEntries.push({
        ...preserved,
        mutationId: recoveryMutationId,
        syncEpoch: account.syncEpoch,
        baseVersion: pulledServer.version,
        clientUpdatedAtMs: nowMs,
        status: 'pending',
        rejectionCategory: undefined,
        attemptCount: 0,
        nextRetryAtMs: nowMs,
        lastErrorCode: undefined,
        lastErrorMessage: undefined,
        updatedAtMs: nowMs,
      });
    }

    if (tombstonesToApply.length > 0) {
      await this.applyServerRecordsPage(tombstonesToApply, account.syncEpoch, {
        fencingToken,
        accountIdHash: account.accountIdHash,
      });
    }

    const clearedCursor: DurableSyncCursorRecord = {
      ...cursor,
      activePullSession: null,
      lastSyncedAtMs: nowMs,
      lastSyncedAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    await this.commitRecoveryTransitionFenced(
      {
        cursor: clearedCursor,
        putOutbox: newOutboxEntries,
        putVersions: versionUpdates,
        putConflicts: newConflicts,
      },
      fencingToken,
    );

    this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
    this.cachedConflicts = await this.syncStorage.getConflicts();
    return {
      requeuedCount: newOutboxEntries.length,
      conflictsCreated: newConflicts.length,
      cursor: clearedCursor,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* Pull Protocol, Pagination & Transactional Page Application               */
  /* ------------------------------------------------------------------------ */

  private async applyServerRecordsPage(
    changes: readonly ServerSyncRecord[],
    syncEpoch: number,
    options?: {
      fencingToken?: number;
      accountIdHash?: string;
      protectedEntityKeys?: ReadonlySet<string>;
      captureKeys?: ReadonlySet<string>;
      capturedServerRecords?: Map<string, ServerSyncRecord>;
    },
  ): Promise<{ appliedCount: number; xpConflictsAdded: number }> {
    if (changes.length === 0) return { appliedCount: 0, xpConflictsAdded: 0 };

    // Verify cross-tab lease BEFORE mutating IndexedDB workspace tables
    await this.assertAndRenewLock(options?.fencingToken);

    const unresolvedConflicts = await this.syncStorage.getConflicts();
    const unresolvedByKey = new Map(unresolvedConflicts.map((c) => [c.id, c]));

    const upserts = {
      goals: [] as Goal[],
      milestones: [] as GoalMilestone[],
      habits: [] as Habit[],
      habitLogs: [] as HabitLog[],
      tasks: [] as Task[],
      calendarEvents: [] as CalendarEvent[],
      preferences: null as UserPreferences | null,
      focusSettings: null as FocusSettings | null,
      reflections: [] as Reflection[],
      conversations: [] as AIConversation[],
      messages: [] as AIMessage[],
    };
    const deletes: PulledSyncBatchMutation['deletes'] = {
      goalIds: [],
      milestoneIds: [],
      habitIds: [],
      habitLogIds: [],
      taskIds: [],
      calendarEventIds: [],
      reflectionIds: [],
      conversationIds: [],
    };

    const remoteXpRewards: XPRewardRecord[] = [];
    const remoteDaySessions: DaySessionRecord[] = [];
    const versionUpdates: SyncEntityVersionRecord[] = [];
    const versionDeletes: string[] = [];
    const nowMs = this.now();

    for (const rec of changes) {
      const key = makeEntityKey(rec.entityType, rec.entityId);

      if (options?.captureKeys?.has(key) && options.capturedServerRecords) {
        options.capturedServerRecords.set(key, rec);
      }

      // During EXPIRED_MUTATION_REPLAY clean pull, do NOT silently overwrite protected
      // unaccepted local non-XP edits in IndexedDB; post-pull reconciliation handles them safely.
      if (options?.protectedEntityKeys?.has(key) && rec.entityType !== 'xp_ledger_entry') {
        continue;
      }

      // Preserve local edits if an unresolved manual conflict exists for this entity
      const activeConflict = unresolvedByKey.get(key);
      if (activeConflict && rec.version <= activeConflict.serverRecord.version) {
        continue;
      }

      if (rec.deletedAtMs !== undefined) {
        if (rec.entityType === 'goal') deletes.goalIds.push(rec.entityId);
        else if (rec.entityType === 'milestone') deletes.milestoneIds.push(rec.entityId);
        else if (rec.entityType === 'habit') deletes.habitIds.push(rec.entityId);
        else if (rec.entityType === 'habit_log') deletes.habitLogIds.push(rec.entityId);
        else if (rec.entityType === 'task') deletes.taskIds.push(rec.entityId);
        else if (rec.entityType === 'calendar_event') deletes.calendarEventIds.push(rec.entityId);
        else if (rec.entityType === 'reflection') deletes.reflectionIds.push(rec.entityId);
        else if (rec.entityType === 'coach_conversation') deletes.conversationIds.push(rec.entityId);
        versionDeletes.push(key);
        continue;
      }

      let payload: Record<string, unknown> | null = rec.payload ?? null;
      if (isPlaintextPayloadForbidden(rec.entityType)) {
        // Sensitive entities MUST be decrypted from encryptedPayload (never trust plaintext)
        if (!rec.encryptedPayload) continue;
        const expectedAad = options?.accountIdHash
          ? buildSensitiveSyncAad({
              accountIdHash: options.accountIdHash,
              entityType: rec.entityType as 'reflection' | 'coach_conversation',
              entityId: rec.entityId,
              syncEpoch: rec.syncEpoch ?? syncEpoch,
            })
          : undefined;
        payload = await this.preferencesStore.decryptSensitivePayload(rec.encryptedPayload, expectedAad);
      }
      if (!payload) continue;

      if (rec.entityType === 'goal') upserts.goals.push(payload as unknown as Goal);
      else if (rec.entityType === 'milestone') upserts.milestones.push(payload as unknown as GoalMilestone);
      else if (rec.entityType === 'habit') upserts.habits.push(payload as unknown as Habit);
      else if (rec.entityType === 'habit_log') upserts.habitLogs.push(payload as unknown as HabitLog);
      else if (rec.entityType === 'task') upserts.tasks.push(payload as unknown as Task);
      else if (rec.entityType === 'calendar_event') upserts.calendarEvents.push(payload as unknown as CalendarEvent);
      else if (rec.entityType === 'preferences') upserts.preferences = payload as unknown as UserPreferences;
      else if (rec.entityType === 'focus_settings') upserts.focusSettings = payload as unknown as FocusSettings;
      else if (rec.entityType === 'reflection') upserts.reflections.push(payload as unknown as Reflection);
      else if (rec.entityType === 'coach_conversation') {
        const conv = payload.conversation as AIConversation | undefined;
        const msgs = Array.isArray(payload.messages) ? (payload.messages as AIMessage[]) : [];
        if (conv) upserts.conversations.push(conv);
        for (const m of msgs) upserts.messages.push(m);
      } else if (rec.entityType === 'xp_ledger_entry') {
        if (isDaySessionSyncEntityId(rec.entityId)) {
          remoteDaySessions.push(payload as unknown as DaySessionRecord);
        } else {
          const candidate = payload as unknown as XPRewardRecord;
          if (isValidCanonicalRewardRecord(candidate)) {
            remoteXpRewards.push(candidate);
          }
        }
      }

      versionUpdates.push({
        entityKey: key,
        entityType: rec.entityType,
        entityId: rec.entityId,
        version: rec.version,
        contentHash: stableHash(payload),
        syncEpoch: rec.syncEpoch ?? syncEpoch,
        updatedAtMs: nowMs,
      });
    }

    // Reconcile XP Ledger & Day Sessions using Window 1 domain functions (NEVER sync raw profile.xp)
    let mergedXpLedger: XPRewardRecord[] | undefined;
    let mergedDaySessions: DaySessionRecord[] | undefined;
    let authoritativeCommittedXp: number | undefined;
    let xpConflictsAdded = 0;

    if (remoteXpRewards.length > 0 || remoteDaySessions.length > 0) {
      const currentSnapshot = await this.repository.loadAll();
      const localLedger = currentSnapshot.xpLedger ?? [];
      const localSessions = currentSnapshot.daySessions ?? [];

      const localByKey = new Map(localLedger.map((r) => [r.idempotencyKey, r]));
      for (const remote of remoteXpRewards) {
        reconcileCrossDeviceRewardRecord(localByKey.get(remote.idempotencyKey), remote);
      }

      const mergeResult = mergeCrossDeviceXpLedgers(localLedger, remoteXpRewards);
      mergedXpLedger = mergeResult.mergedLedger;
      authoritativeCommittedXp = mergeResult.authoritativeCommittedXp;
      mergedDaySessions = mergeCrossDeviceDaySessions(localSessions, remoteDaySessions, mergedXpLedger);

      if (mergeResult.conflicts.length > 0) {
        const detectedAtIso = new Date(nowMs).toISOString();
        const newXpConflicts: XpIntegrityConflictEntry[] = mergeResult.conflicts.map((conflict) => ({
          id: `xp_conflict:${conflict.idempotencyKey}`,
          idempotencyKey: conflict.idempotencyKey,
          conflict,
          detectedAtIso,
          acknowledged: false,
        }));
        await this.syncStorage.putXpConflicts(newXpConflicts);
        this.cachedXpConflicts = await this.syncStorage.getXpConflicts();
        xpConflictsAdded = newXpConflicts.length;
      }
    }

    const batch: PulledSyncBatchMutation = {
      upserts,
      deletes,
      ...(mergedXpLedger ? { mergedXpLedger } : {}),
      ...(mergedDaySessions ? { mergedDaySessions } : {}),
      ...(authoritativeCommittedXp !== undefined ? { authoritativeCommittedXp } : {}),
    };

    // Final fencing check right before applying batch to IndexedDB
    await this.assertAndRenewLock(options?.fencingToken);

    if (typeof this.repository.applyPulledSyncBatch === 'function') {
      await this.repository.applyPulledSyncBatch(batch);
    } else {
      await this.applyPulledSyncBatchFallback(batch);
    }

    if (versionUpdates.length > 0 || versionDeletes.length > 0) {
      await this.commitOutboxAndVersionsFenced(
        {
          putVersions: versionUpdates,
          deleteVersionKeys: versionDeletes,
        },
        options?.fencingToken,
      );
    }

    return { appliedCount: changes.length, xpConflictsAdded };
  }

  private async applyPulledSyncBatchFallback(batch: PulledSyncBatchMutation): Promise<void> {
    for (const g of batch.upserts.goals) await this.repository.upsertGoal(g);
    for (const m of batch.upserts.milestones) await this.repository.upsertMilestone(m);
    for (const h of batch.upserts.habits) await this.repository.upsertHabit(h);
    for (const l of batch.upserts.habitLogs) await this.repository.upsertHabitLog(l);
    for (const t of batch.upserts.tasks) await this.repository.upsertTask(t);
    for (const e of batch.upserts.calendarEvents) await this.repository.upsertCalendarEvent(e);
    if (batch.upserts.preferences) await this.repository.savePreferences(batch.upserts.preferences);
    if (batch.upserts.focusSettings) await this.repository.saveFocusSettings(batch.upserts.focusSettings);
    for (const r of batch.upserts.reflections) await this.repository.upsertReflection(r);
    for (const c of batch.upserts.conversations) await this.repository.upsertConversation(c);
    for (const m of batch.upserts.messages) await this.repository.upsertMessage(m);

    for (const id of batch.deletes.goalIds) await this.repository.deleteGoal(id);
    for (const id of batch.deletes.milestoneIds) await this.repository.deleteMilestone(id);
    for (const id of batch.deletes.habitIds) await this.repository.deleteHabit(id);
    for (const id of batch.deletes.habitLogIds) await this.repository.deleteHabitLog(id);
    for (const id of batch.deletes.taskIds) await this.repository.deleteTask(id);
    for (const id of batch.deletes.calendarEventIds) await this.repository.deleteCalendarEvent(id);
    for (const id of batch.deletes.reflectionIds) await this.repository.deleteReflection(id);
    for (const id of batch.deletes.conversationIds) await this.repository.deleteConversation(id);

    for (const r of batch.mergedXpLedger ?? []) {
      await this.repository.upsertXpLedgerRecord?.(r);
    }
    for (const s of batch.mergedDaySessions ?? []) {
      await this.repository.upsertDaySessionRecord?.(s);
    }
    if (typeof batch.authoritativeCommittedXp === 'number') {
      const snap = await this.repository.loadAll();
      if (snap.profile.xp !== batch.authoritativeCommittedXp) {
        await this.repository.saveProfile({
          ...snap.profile,
          xp: batch.authoritativeCommittedXp,
          updatedAt: new Date(this.now()).toISOString(),
        });
      }
    }
  }

  private async runPullSession(
    account: AuthenticatedAccount,
    device: DurableDeviceIdentityRecord,
    cursor: DurableSyncCursorRecord,
    options?: {
      forceCleanFullPull?: boolean;
      pageSize?: number;
      fencingToken?: number;
    },
  ): Promise<{
    pulledCount: number;
    xpConflictsAdded: number;
    cursor: DurableSyncCursorRecord;
    recoveredViaCleanPull: boolean;
  }> {
    this.phase = 'downloading';
    this.emitStatus(true);

    let effectiveCursor = { ...cursor };
    const existingSession =
      effectiveCursor.activePullSession && effectiveCursor.activePullSession.syncEpoch === account.syncEpoch
        ? effectiveCursor.activePullSession
        : null;
    const isDurableRecovery = existingSession?.recoveryPhase === 'pulling';
    const durableExpiredEdits = isDurableRecovery ? (existingSession?.expiredUnacceptedEdits ?? []) : [];
    const durableReconciledKeys = isDurableRecovery ? (existingSession?.reconciledEntityKeys ?? []) : [];

    const protectedEntityKeys = new Set<string>(
      durableExpiredEdits.filter((e) => e.entityType !== 'xp_ledger_entry').map((e) => e.entityKey),
    );
    const captureKeys = new Set<string>(durableExpiredEdits.map((e) => e.entityKey));
    const capturedServerRecords = new Map<string, ServerSyncRecord>(
      Object.entries(existingSession?.capturedServerRecordsByKey ?? {}),
    );

    let recoveredViaCleanPull = Boolean(options?.forceCleanFullPull) || isDurableRecovery;
    const nowMs = this.now();

    if (
      !options?.forceCleanFullPull &&
      !isDurableRecovery &&
      isTombstoneWindowExpired(effectiveCursor.lastSyncedAtMs, nowMs)
    ) {
      recoveredViaCleanPull = true;
    }

    if (recoveredViaCleanPull && !isDurableRecovery) {
      await this.assertAndRenewLock(options?.fencingToken);
      await this.syncStorage.clearEntityVersions();
      effectiveCursor = {
        ...effectiveCursor,
        syncEpoch: account.syncEpoch,
        lastServerSeq: 0,
        activePullSession: null,
        updatedAtIso: new Date(nowMs).toISOString(),
      };
      await this.saveCursorFenced(effectiveCursor, options?.fencingToken);
    }

    let afterSeq = existingSession ? existingSession.afterServerSeq : effectiveCursor.lastServerSeq;
    let frozenWatermark = existingSession ? existingSession.snapshotHighWatermarkSeq : undefined;
    let pagesApplied = existingSession ? existingSession.pagesApplied : 0;
    const sessionStartedAtMs = existingSession ? existingSession.startedAtMs : nowMs;

    const clampedPageSize = Math.max(
      1,
      Math.min(options?.pageSize ?? SYNC_PROTOCOL_LIMITS.maxPullPageSize, SYNC_PROTOCOL_LIMITS.maxPullPageSize),
    );

    let pulledCount = 0;
    let xpConflictsAdded = 0;
    let hasMore = true;

    while (hasMore && pagesApplied < SYNC_OUTBOX_DEFAULTS.maxPullPagesPerSession) {
      await this.assertAndRenewLock(options?.fencingToken);

      try {
        const pullRes = await this.backend.pullSyncPage({
          deviceId: device.deviceId,
          syncEpoch: effectiveCursor.syncEpoch,
          afterServerSeq: afterSeq,
          snapshotHighWatermarkSeq: frozenWatermark,
          pageSize: clampedPageSize,
        });

        if (frozenWatermark === undefined && pullRes.snapshotHighWatermarkSeq !== undefined) {
          frozenWatermark = pullRes.snapshotHighWatermarkSeq;
        }

        const applied = await this.applyServerRecordsPage(pullRes.changes, effectiveCursor.syncEpoch, {
          fencingToken: options?.fencingToken,
          accountIdHash: account.accountIdHash,
          protectedEntityKeys: protectedEntityKeys.size > 0 ? protectedEntityKeys : undefined,
          captureKeys: captureKeys.size > 0 ? captureKeys : undefined,
          capturedServerRecords: captureKeys.size > 0 ? capturedServerRecords : undefined,
        });
        pulledCount += applied.appliedCount;
        xpConflictsAdded += applied.xpConflictsAdded;
        pagesApplied += 1;

        const nextSeq = Math.max(afterSeq, pullRes.cursor.serverSeq);
        const pageNowMs = this.now();
        const pageNowIso = new Date(pageNowMs).toISOString();
        const serializedCaptured = Object.fromEntries(capturedServerRecords.entries());

        let nextPullSession: DurablePullSessionState | null = null;
        if (pullRes.hasMore) {
          nextPullSession = {
            syncEpoch: effectiveCursor.syncEpoch,
            afterServerSeq: nextSeq,
            snapshotHighWatermarkSeq: frozenWatermark,
            pageSize: clampedPageSize,
            pagesApplied,
            startedAtMs: sessionStartedAtMs,
            updatedAtMs: pageNowMs,
            ...(isDurableRecovery
              ? {
                  recoveryPhase: 'pulling' as const,
                  expiredUnacceptedEdits: durableExpiredEdits,
                  capturedServerRecordsByKey: serializedCaptured,
                  reconciledEntityKeys: durableReconciledKeys,
                }
              : {}),
          };
        } else if (isDurableRecovery && durableExpiredEdits.length > 0) {
          nextPullSession = {
            syncEpoch: effectiveCursor.syncEpoch,
            afterServerSeq: nextSeq,
            snapshotHighWatermarkSeq: frozenWatermark,
            pageSize: clampedPageSize,
            pagesApplied,
            startedAtMs: sessionStartedAtMs,
            updatedAtMs: pageNowMs,
            recoveryPhase: 'reconciling',
            expiredUnacceptedEdits: durableExpiredEdits,
            capturedServerRecordsByKey: serializedCaptured,
            reconciledEntityKeys: durableReconciledKeys,
          };
        }

        effectiveCursor = {
          ...effectiveCursor,
          accountIdHash: account.accountIdHash,
          syncEpoch: pullRes.syncEpoch ?? effectiveCursor.syncEpoch,
          lastServerSeq: nextSeq,
          ...(pullRes.hasMore || nextPullSession !== null
            ? {}
            : {
                lastSyncedAtMs: pageNowMs,
                lastSyncedAtIso: pageNowIso,
              }),
          activePullSession: nextPullSession,
          updatedAtIso: pageNowIso,
        };
        await this.saveCursorFenced(effectiveCursor, options?.fencingToken);

        afterSeq = nextSeq;
        hasMore = pullRes.hasMore;
      } catch (err) {
        if (err instanceof SyncLockLostError) throw err;

        const classified = classifySyncError(extractApiErrorFields(err));
        if (
          !recoveredViaCleanPull &&
          (classified.action === 'stale_epoch_clean_pull' ||
            classified.action === 'tombstone_expired_clean_pull')
        ) {
          let refreshedEpoch = account.syncEpoch;
          if (typeof this.backend.getSyncStatus === 'function') {
            const st = await this.backend.getSyncStatus().catch(() => null);
            if (st && typeof st.syncEpoch === 'number') refreshedEpoch = st.syncEpoch;
          }
          const resetAccount: AuthenticatedAccount = { ...account, syncEpoch: refreshedEpoch };
          return this.runPullSession(resetAccount, device, { ...effectiveCursor, syncEpoch: refreshedEpoch }, {
            forceCleanFullPull: true,
            pageSize: clampedPageSize,
            fencingToken: options?.fencingToken,
          });
        }
        await this.handleHaltingAuthOrLifecycleError(err);
        throw err;
      }
    }

    return {
      pulledCount,
      xpConflictsAdded,
      cursor: effectiveCursor,
      recoveredViaCleanPull,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* End-to-End Synchronized Cycle (Fenced Cross-Tab Locked)                  */
  /* ------------------------------------------------------------------------ */

  /**
   * Serializes runs within this tab. A manual Sync Now request issued while a
   * background run is active waits for that run, then performs a fresh staging
   * pass so records created during the previous run are uploaded immediately.
   */
  async runSyncNow(
    account: AuthenticatedAccount,
    options?: { pageSize?: number; manualResume?: boolean },
  ): Promise<SyncRunOutcome> {
    if (this.inTabRunPromise) {
      if (!options?.manualResume) {
        return this.buildSkippedRunOutcome(account);
      }
      await this.inTabRunPromise.then(
        () => undefined,
        () => undefined,
      );
    }

    if (this.inTabRunPromise) {
      return this.buildSkippedRunOutcome(account);
    }

    const run = this.runSyncNowInternal(account, options);
    this.inTabRunPromise = run;
    const clearRun = () => {
      if (this.inTabRunPromise === run) this.inTabRunPromise = null;
    };
    run.then(clearRun, clearRun);
    return run;
  }

  private buildSkippedRunOutcome(account: AuthenticatedAccount): SyncRunOutcome {
    const state = this.preferencesStore.loadState();
    const nowIso = new Date(this.now()).toISOString();
    return {
      pushedCount: 0,
      replayedCount: 0,
      pulledCount: 0,
      conflictCount: this.cachedConflicts.length,
      xpConflictCount: this.cachedXpConflicts.filter((c) => !c.acknowledged).length,
      serverSeq: this.cachedCursor?.lastServerSeq ?? state.lastServerSeq,
      syncEpoch: this.cachedCursor?.syncEpoch ?? account.syncEpoch,
      syncedAtIso: this.cachedCursor?.lastSyncedAtIso ?? nowIso,
      skippedBecauseLocked: true,
    };
  }

  private async runSyncNowInternal(
    account: AuthenticatedAccount,
    options?: { pageSize?: number; manualResume?: boolean },
  ): Promise<SyncRunOutcome> {
    const state = this.preferencesStore.loadState();
    if (!state.premiumModeEnabled || !state.multiDeviceSyncEnabled) {
      throw new Error('Multi-device sync is disabled. Enable Premium Mode and Multi-Device Sync first.');
    }

    if (this.inTabSyncInFlight) {
      const nowIso = new Date(this.now()).toISOString();
      return {
        pushedCount: 0,
        replayedCount: 0,
        pulledCount: 0,
        conflictCount: this.cachedConflicts.length,
        xpConflictCount: this.cachedXpConflicts.filter((c) => !c.acknowledged).length,
        serverSeq: this.cachedCursor?.lastServerSeq ?? state.lastServerSeq,
        syncEpoch: this.cachedCursor?.syncEpoch ?? account.syncEpoch,
        syncedAtIso: this.cachedCursor?.lastSyncedAtIso ?? nowIso,
        skippedBecauseLocked: true,
      };
    }

    const lease = await this.syncStorage.acquireCrossTabLock(this.tabOwnerId, this.lockTtlMs, this.now());
    if (!lease.acquired) {
      const nowIso = new Date(this.now()).toISOString();
      return {
        pushedCount: 0,
        replayedCount: 0,
        pulledCount: 0,
        conflictCount: this.cachedConflicts.length,
        xpConflictCount: this.cachedXpConflicts.filter((c) => !c.acknowledged).length,
        serverSeq: this.cachedCursor?.lastServerSeq ?? state.lastServerSeq,
        syncEpoch: this.cachedCursor?.syncEpoch ?? account.syncEpoch,
        syncedAtIso: this.cachedCursor?.lastSyncedAtIso ?? nowIso,
        skippedBecauseLocked: true,
      };
    }

    const fencingToken = lease.fencingToken;
    this.inTabSyncInFlight = true;
    try {
      await this.recoverOrphanedInFlightEntries(fencingToken);

      const nowMs = this.now();
      const nowIso = new Date(nowMs).toISOString();
      const device = await this.ensureDeviceRegisteredIfNeeded(account);

      let cursor =
        (await this.syncStorage.getCursorState()) ??
        createDefaultCursor(account.accountIdHash, account.syncEpoch, nowIso);
      if (cursor.accountIdHash !== account.accountIdHash) {
        cursor = createDefaultCursor(account.accountIdHash, account.syncEpoch, nowIso);
        await this.saveCursorFenced(cursor, fencingToken);
      }

      let activeAccount = account;
      let pushedCount = 0;
      let replayedCount = 0;
      let pulledCount = 0;
      let xpConflictCount = 0;
      let recoveredViaCleanPull = false;

      // 0. If user explicitly triggered manual resume, re-enable recoverable retry_exhausted entries
      //    while preserving their exact original mutationId & payload.
      if (options?.manualResume) {
        await this.restoreRetryExhaustedEntriesForManualResume(fencingToken);
      }

      // 1. Resume durable expired-mutation recovery session (pulling or reconciling) OR normal initial/interrupted pull
      if (cursor.activePullSession?.recoveryPhase === 'pulling') {
        recoveredViaCleanPull = true;
        activeAccount = { ...activeAccount, syncEpoch: cursor.activePullSession.syncEpoch };
        const resumedPull = await this.runPullSession(activeAccount, device, cursor, {
          pageSize: options?.pageSize,
          fencingToken,
        });
        cursor = resumedPull.cursor;
        pulledCount += resumedPull.pulledCount;
        xpConflictCount += resumedPull.xpConflictsAdded;
        activeAccount = { ...activeAccount, syncEpoch: cursor.syncEpoch };

        if (cursor.activePullSession?.recoveryPhase === 'reconciling') {
          const reconciled = await this.reconcileDurableRecoverySession(activeAccount, device, cursor, fencingToken);
          cursor = reconciled.cursor;
        }
      } else if (cursor.activePullSession?.recoveryPhase === 'reconciling') {
        recoveredViaCleanPull = true;
        activeAccount = { ...activeAccount, syncEpoch: cursor.activePullSession.syncEpoch };
        const reconciled = await this.reconcileDurableRecoverySession(activeAccount, device, cursor, fencingToken);
        cursor = reconciled.cursor;
      } else if (cursor.lastServerSeq === 0 || cursor.activePullSession !== null) {
        const initialPull = await this.runPullSession(activeAccount, device, cursor, {
          pageSize: options?.pageSize,
          fencingToken,
        });
        cursor = initialPull.cursor;
        pulledCount += initialPull.pulledCount;
        xpConflictCount += initialPull.xpConflictsAdded;
        recoveredViaCleanPull = recoveredViaCleanPull || initialPull.recoveredViaCleanPull;
        activeAccount = { ...activeAccount, syncEpoch: cursor.syncEpoch };
      }

      // 2. Stage local deltas into durable outbox (preserving existing mutationIds across retries)
      await this.stageLocalDeltasToOutbox(activeAccount, undefined, fencingToken);

      // 3. Push outbox batches (max 100/batch)
      const pushOutcome = await this.pushPendingOutbox(activeAccount, cursor, device, fencingToken);
      pushedCount += pushOutcome.pushedCount;
      replayedCount += pushOutcome.replayedCount;
      let latestSeq = Math.max(cursor.lastServerSeq, pushOutcome.latestSeq);

      if (pushOutcome.haltedReason === 'DEVICE_REVOKED' || pushOutcome.haltedReason === 'ACCOUNT_DELETED') {
        return {
          pushedCount,
          replayedCount,
          pulledCount,
          conflictCount: this.cachedConflicts.length,
          xpConflictCount,
          serverSeq: 0,
          syncEpoch: activeAccount.syncEpoch,
          syncedAtIso: nowIso,
          haltedReason: pushOutcome.haltedReason,
        };
      }

      if (pushOutcome.requiresCleanPull) {
        recoveredViaCleanPull = true;
        if (pushOutcome.newSyncEpoch && pushOutcome.newSyncEpoch !== activeAccount.syncEpoch) {
          activeAccount = { ...activeAccount, syncEpoch: pushOutcome.newSyncEpoch };
        }
        cursor = pushOutcome.recoveryCursor ?? (await this.syncStorage.getCursorState()) ?? cursor;

        const recoveryPull = await this.runPullSession(activeAccount, device, cursor, {
          pageSize: options?.pageSize,
          fencingToken,
        });
        cursor = recoveryPull.cursor;
        pulledCount += recoveryPull.pulledCount;
        xpConflictCount += recoveryPull.xpConflictsAdded;
        latestSeq = cursor.lastServerSeq;

        const reconciliation = await this.reconcileDurableRecoverySession(
          activeAccount,
          device,
          cursor,
          fencingToken,
        );
        cursor = reconciliation.cursor;

        if (reconciliation.requeuedCount > 0) {
          const recoveryPush = await this.pushPendingOutbox(activeAccount, cursor, device, fencingToken);
          pushedCount += recoveryPush.pushedCount;
          replayedCount += recoveryPush.replayedCount;
          latestSeq = Math.max(latestSeq, recoveryPush.latestSeq);
          if (recoveryPush.haltedReason === 'DEVICE_REVOKED' || recoveryPush.haltedReason === 'ACCOUNT_DELETED') {
            return {
              pushedCount,
              replayedCount,
              pulledCount,
              conflictCount: this.cachedConflicts.length,
              xpConflictCount,
              serverSeq: 0,
              syncEpoch: activeAccount.syncEpoch,
              syncedAtIso: nowIso,
              recoveredViaCleanPull,
              haltedReason: recoveryPush.haltedReason,
            };
          }
        }
      } else {
        // 4. Pull any remaining changes from other devices
        const trailingPull = await this.runPullSession(activeAccount, device, cursor, {
          pageSize: options?.pageSize,
          fencingToken,
        });
        cursor = trailingPull.cursor;
        pulledCount += trailingPull.pulledCount;
        xpConflictCount += trailingPull.xpConflictsAdded;
        latestSeq = Math.max(latestSeq, cursor.lastServerSeq);
        recoveredViaCleanPull = recoveredViaCleanPull || trailingPull.recoveredViaCleanPull;
      }

      const finalNowMs = this.now();
      const finalNowIso = new Date(finalNowMs).toISOString();
      const finalSeq = Math.max(cursor.lastServerSeq, latestSeq);
      const finalCursor: DurableSyncCursorRecord = {
        ...cursor,
        accountIdHash: activeAccount.accountIdHash,
        syncEpoch: activeAccount.syncEpoch,
        lastServerSeq: finalSeq,
        lastSyncedAtMs: finalNowMs,
        lastSyncedAtIso: finalNowIso,
        activePullSession: null,
        lastIntegrityError: null,
        updatedAtIso: finalNowIso,
      };
      await this.saveCursorFenced(finalCursor, fencingToken);
      this.attentionMessage = null;

      this.preferencesStore.saveState({
        syncEpoch: activeAccount.syncEpoch,
        lastServerSeq: finalSeq,
        lastSyncedAtIso: finalNowIso,
        updatedAtIso: finalNowIso,
      });

      this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
      this.cachedConflicts = await this.syncStorage.getConflicts();
      this.cachedXpConflicts = await this.syncStorage.getXpConflicts();

      return {
        pushedCount,
        replayedCount,
        pulledCount,
        conflictCount: this.cachedConflicts.length,
        xpConflictCount: this.cachedXpConflicts.filter((c) => !c.acknowledged).length,
        serverSeq: finalSeq,
        syncEpoch: activeAccount.syncEpoch,
        syncedAtIso: finalNowIso,
        recoveredViaCleanPull,
        ...(pushOutcome.haltedReason ? { haltedReason: pushOutcome.haltedReason } : {}),
      };
    } catch (err) {
      if (err instanceof SyncLockLostError) {
        const nowIso = new Date(this.now()).toISOString();
        return {
          pushedCount: 0,
          replayedCount: 0,
          pulledCount: 0,
          conflictCount: this.cachedConflicts.length,
          xpConflictCount: this.cachedXpConflicts.filter((c) => !c.acknowledged).length,
          serverSeq: this.cachedCursor?.lastServerSeq ?? state.lastServerSeq,
          syncEpoch: this.cachedCursor?.syncEpoch ?? account.syncEpoch,
          syncedAtIso: this.cachedCursor?.lastSyncedAtIso ?? nowIso,
          abortedBecauseLockLost: true,
        };
      }
      throw err;
    } finally {
      this.phase = 'idle';
      this.inTabSyncInFlight = false;
      // Release ONLY if we still own this exact fencingToken (never releases another tab's lock!)
      await this.syncStorage.releaseCrossTabLock(this.tabOwnerId, fencingToken);
      this.emitStatus(true);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Manual Conflict Resolution (Produces a New Valid Mutation & MutationId)  */
  /* ------------------------------------------------------------------------ */

  async resolveManualConflict(
    account: AuthenticatedAccount,
    conflictId: string,
    choice: 'keep_local' | 'keep_server',
    customMergedPayload?: Record<string, unknown>,
  ): Promise<LocalSyncConflictEntry[]> {
    const conflicts = await this.syncStorage.getConflicts();
    const target = conflicts.find((c) => c.id === conflictId);
    if (!target) {
      this.cachedConflicts = conflicts;
      return conflicts;
    }

    const device = await this.getOrPersistDeviceIdentity();
    const nowMs = this.now();

    // Remove any terminally conflicted outbox entry for this entity
    const outbox = await this.syncStorage.getAllOutboxEntries();
    const staleConflictedIds = outbox
      .filter((e) => e.entityKey === target.id && e.status === 'conflicted')
      .map((e) => e.mutationId);
    if (staleConflictedIds.length > 0) {
      await this.syncStorage.deleteOutboxEntries(staleConflictedIds);
    }

    if (choice === 'keep_server') {
      await this.syncStorage.deleteConflict(conflictId);
      await this.applyServerRecordsPage([target.serverRecord], account.syncEpoch, {
        accountIdHash: account.accountIdHash,
      });
    } else {
      let resolvedPayload: Record<string, unknown> | null = customMergedPayload ?? target.localPayload;
      if (!resolvedPayload) {
        resolvedPayload = await this.loadLocalEntityPayload(target.entityType, target.entityId);
      }

      if (resolvedPayload) {
        const contentHash = stableHash(resolvedPayload);
        const newMutationId = `resolve:${device.deviceId}:${target.entityType}:${target.entityId}:${target.serverRecord.version}:${createMutationNonce()}`;
        let payload: Record<string, unknown> | undefined = resolvedPayload;
        let encryptedPayload: SyncOutboxEntry['encryptedPayload'];

        if (isPlaintextPayloadForbidden(target.entityType)) {
          const localState = this.preferencesStore.loadState();
          const optIn: SyncPrivacyOptIn = {
            syncReflections: this.isSensitiveSyncGateSatisfied() && localState.syncReflections,
            syncCoachHistory: this.isSensitiveSyncGateSatisfied() && localState.syncCoachHistory,
          };
          if (!isEntityAllowedForSync(target.entityType, optIn)) {
            throw new Error(
              'Sensitive encrypted sync prerequisites are not satisfied or opt-in is disabled. Complete E2EE setup or key rotation before syncing this item.',
            );
          }
          const sensitiveType = target.entityType as 'reflection' | 'coach_conversation';
          const expectedAad = buildSensitiveSyncAad({
            accountIdHash: account.accountIdHash,
            entityType: sensitiveType,
            entityId: target.entityId,
            syncEpoch: account.syncEpoch,
          });
          encryptedPayload = await this.preferencesStore.encryptSensitivePayload(
            account.accountIdHash,
            sensitiveType,
            target.entityId,
            account.syncEpoch,
            resolvedPayload,
          );
          const envCheck = validateEncryptedSyncEnvelope(encryptedPayload, expectedAad);
          if (!envCheck.valid) {
            throw new Error(`Unable to encrypt resolved sensitive entity: ${envCheck.errors.join('; ')}`);
          }
          payload = undefined;
        }

        if (customMergedPayload) {
          await this.applyServerRecordsPage(
            [
              {
                entityType: target.entityType,
                entityId: target.entityId,
                version: target.serverRecord.version,
                serverSeq: target.serverRecord.serverSeq,
                syncEpoch: account.syncEpoch,
                updatedAtMs: nowMs,
                ...(payload !== undefined ? { payload } : {}),
                ...(encryptedPayload !== undefined ? { encryptedPayload } : {}),
              },
            ],
            account.syncEpoch,
            { accountIdHash: account.accountIdHash },
          );
        }

        const resolutionEntry: SyncOutboxEntry = {
          mutationId: newMutationId,
          deviceId: device.deviceId,
          syncEpoch: account.syncEpoch,
          entityType: target.entityType,
          entityId: target.entityId,
          entityKey: target.id,
          op: 'upsert',
          baseVersion: target.serverRecord.version,
          clientUpdatedAtMs: nowMs,
          ...(payload !== undefined ? { payload } : {}),
          ...(encryptedPayload !== undefined ? { encryptedPayload } : {}),
          contentHash,
          status: 'pending',
          attemptCount: 0,
          maxAttempts: this.maxAttempts,
          nextRetryAtMs: nowMs,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        await this.syncStorage.putOutboxEntries([resolutionEntry]);
        await this.syncStorage.deleteConflict(conflictId);

        const cursor =
          (await this.syncStorage.getCursorState()) ??
          createDefaultCursor(account.accountIdHash, account.syncEpoch, new Date(nowMs).toISOString());

        try {
          await this.pushPendingOutbox(account, cursor, device);
        } catch {
          // Resolution mutation stays safely queued in durable outbox for retry when back online
        }
      } else {
        await this.syncStorage.deleteConflict(conflictId);
      }
    }

    this.cachedOutbox = await this.syncStorage.getAllOutboxEntries();
    this.cachedConflicts = await this.syncStorage.getConflicts();
    this.emitStatus(true);
    return [...this.cachedConflicts];
  }

  private async loadLocalEntityPayload(
    entityType: SyncEntityType,
    entityId: string,
  ): Promise<Record<string, unknown> | null> {
    const snap = await this.repository.loadAll();
    if (entityType === 'goal') {
      return (snap.goals.find((g) => g.id === entityId) as unknown as Record<string, unknown>) ?? null;
    }
    if (entityType === 'reflection') {
      return (snap.reflections.find((r) => r.id === entityId) as unknown as Record<string, unknown>) ?? null;
    }
    if (entityType === 'coach_conversation') {
      const conv = snap.conversations.find((c) => c.id === entityId);
      if (!conv) return null;
      return {
        conversation: conv,
        messages: snap.messages.filter((m) => m.conversationId === entityId),
      };
    }
    if (entityType === 'task') {
      return (snap.tasks.find((t) => t.id === entityId) as unknown as Record<string, unknown>) ?? null;
    }
    if (entityType === 'habit') {
      return (snap.habits.find((h) => h.id === entityId) as unknown as Record<string, unknown>) ?? null;
    }
    return null;
  }

  /* ------------------------------------------------------------------------ */
  /* Revocation & Account Deletion Privacy Cleanup                            */
  /* ------------------------------------------------------------------------ */

  async clearSyncStateForSignOutOrDeletion(flags?: {
    deviceRevoked?: boolean;
    accountDeleted?: boolean;
  }): Promise<void> {
    await this.syncStorage.clearAllSyncData();
    this.preferencesStore.clearCloudSyncMetadata();

    const nowIso = new Date(this.now()).toISOString();
    if (flags?.deviceRevoked || flags?.accountDeleted) {
      const haltedCursor: DurableSyncCursorRecord = {
        ...createDefaultCursor(null, 1, nowIso),
        deviceRevoked: Boolean(flags.deviceRevoked),
        accountDeleted: Boolean(flags.accountDeleted),
      };
      await this.syncStorage.saveCursorState(haltedCursor);
      this.cachedCursor = haltedCursor;
      if (flags.deviceRevoked) {
        const dev = await this.syncStorage.getDeviceIdentity();
        if (dev) {
          await this.syncStorage.saveDeviceIdentity({ ...dev, revokedAtIso: nowIso });
        }
      }
    } else {
      this.cachedCursor = null;
    }

    this.cachedOutbox = [];
    this.cachedConflicts = [];
    this.cachedXpConflicts = [];
    this.attentionMessage = null;
    this.emitStatus(false);
  }

  private async handleHaltingAuthOrLifecycleError(err: unknown): Promise<void> {
    const classified = classifySyncError(extractApiErrorFields(err));
    if (classified.action === 'device_revoked_halt') {
      await this.clearSyncStateForSignOutOrDeletion({ deviceRevoked: true });
    } else if (classified.action === 'account_deleted_halt') {
      await this.clearSyncStateForSignOutOrDeletion({ accountDeleted: true });
    }
  }
}
