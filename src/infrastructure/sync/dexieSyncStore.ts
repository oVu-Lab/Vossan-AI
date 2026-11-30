import type { SyncStoragePort } from '../../application/ports';
import type { LocalSyncConflictEntry } from '../../domain/premiumContracts';
import type {
  DurableDeviceIdentityRecord,
  DurableSyncCursorRecord,
  SyncCrossTabLease,
  SyncEntityVersionRecord,
  SyncOutboxEntry,
  XpIntegrityConflictEntry,
} from '../../domain/syncEngineContracts';
import { meridianDb, type MeridianDatabase } from '../db/meridianDb';

/**
 * Durable IndexedDB-backed Sync State Store (L2 Infrastructure).
 *
 * Stores outbox entries, entity versions, manual conflicts, XP integrity conflicts,
 * durable pull cursors / interrupted pull sessions, device identity, and fenced
 * cross-tab processing leases inside Dexie Schema v6 tables.
 *
 * Concurrency Guarantee:
 * - Every cross-tab lock acquisition atomically increments a monotonic `fencingToken`
 *   inside a Dexie `rw` transaction on `syncLocks`.
 * - `saveCursorStateIfLockHeld` and `commitOutboxAndVersionsIfLockHeld` verify
 *   `(ownerId, fencingToken, expiresAtMs > nowMs)` inside the SAME atomic Dexie `rw`
 *   transaction as the state mutation, making it impossible for a suspended or expired
 *   tab to commit stale work after another tab has acquired the lock.
 *
 * Invariant: Free Local-First users NEVER write to these tables.
 * `clearAllSyncData()` wipes ONLY sync tables and NEVER touches user workspace tables.
 */
export class DexieSyncStateStore implements SyncStoragePort {
  private readonly db: MeridianDatabase;

  constructor(db: MeridianDatabase = meridianDb) {
    this.db = db;
  }

  async getAllOutboxEntries(): Promise<SyncOutboxEntry[]> {
    return this.db.syncOutbox.orderBy('createdAtMs').toArray();
  }

  async putOutboxEntries(entries: readonly SyncOutboxEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.db.syncOutbox.bulkPut([...entries]);
  }

  async deleteOutboxEntries(mutationIds: readonly string[]): Promise<void> {
    if (mutationIds.length === 0) return;
    await this.db.syncOutbox.bulkDelete([...mutationIds]);
  }

  async clearOutbox(): Promise<void> {
    await this.db.syncOutbox.clear();
  }

  async getAllEntityVersions(): Promise<SyncEntityVersionRecord[]> {
    return this.db.syncEntityVersions.toArray();
  }

  async putEntityVersions(records: readonly SyncEntityVersionRecord[]): Promise<void> {
    if (records.length === 0) return;
    await this.db.syncEntityVersions.bulkPut([...records]);
  }

  async deleteEntityVersions(entityKeys: readonly string[]): Promise<void> {
    if (entityKeys.length === 0) return;
    await this.db.syncEntityVersions.bulkDelete([...entityKeys]);
  }

  async clearEntityVersions(): Promise<void> {
    await this.db.syncEntityVersions.clear();
  }

  async getConflicts(): Promise<LocalSyncConflictEntry[]> {
    return this.db.syncConflicts.orderBy('detectedAtIso').toArray();
  }

  async putConflict(entry: LocalSyncConflictEntry): Promise<void> {
    await this.db.syncConflicts.put(entry);
  }

  async deleteConflict(id: string): Promise<void> {
    await this.db.syncConflicts.delete(id);
  }

  async clearConflicts(): Promise<void> {
    await this.db.syncConflicts.clear();
  }

  async getXpConflicts(): Promise<XpIntegrityConflictEntry[]> {
    return this.db.syncXpConflicts.orderBy('detectedAtIso').toArray();
  }

  async putXpConflicts(entries: readonly XpIntegrityConflictEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.db.syncXpConflicts.bulkPut([...entries]);
  }

  async acknowledgeXpConflict(id: string): Promise<void> {
    const existing = await this.db.syncXpConflicts.get(id);
    if (!existing) return;
    await this.db.syncXpConflicts.put({ ...existing, acknowledged: true });
  }

  async clearXpConflicts(): Promise<void> {
    await this.db.syncXpConflicts.clear();
  }

  async getCursorState(): Promise<DurableSyncCursorRecord | null> {
    return (await this.db.syncCursorState.get('primary')) ?? null;
  }

  async saveCursorState(cursor: DurableSyncCursorRecord): Promise<void> {
    await this.db.syncCursorState.put(cursor);
  }

  async getDeviceIdentity(): Promise<DurableDeviceIdentityRecord | null> {
    const all = await this.db.syncDevices.toArray();
    return all[0] ?? null;
  }

  async saveDeviceIdentity(device: DurableDeviceIdentityRecord): Promise<void> {
    await this.db.transaction('rw', this.db.syncDevices, async () => {
      await this.db.syncDevices.clear();
      await this.db.syncDevices.put(device);
    });
  }

  async acquireCrossTabLock(
    ownerId: string,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): Promise<{ acquired: boolean; fencingToken: number }> {
    return this.db.transaction('rw', this.db.syncLocks, async () => {
      const existing = await this.db.syncLocks.get('sync_processing_lock');
      if (existing && existing.ownerId !== ownerId && existing.expiresAtMs > nowMs) {
        return { acquired: false, fencingToken: existing.fencingToken ?? 0 };
      }
      const nextToken = (existing?.fencingToken ?? 0) + 1;
      const next: SyncCrossTabLease = {
        id: 'sync_processing_lock',
        ownerId,
        fencingToken: nextToken,
        acquiredAtMs: nowMs,
        expiresAtMs: nowMs + ttlMs,
      };
      await this.db.syncLocks.put(next);
      return { acquired: true, fencingToken: nextToken };
    });
  }

  async renewCrossTabLock(
    ownerId: string,
    fencingToken: number,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    return this.db.transaction('rw', this.db.syncLocks, async () => {
      const existing = await this.db.syncLocks.get('sync_processing_lock');
      if (
        !existing ||
        existing.ownerId !== ownerId ||
        existing.fencingToken !== fencingToken ||
        existing.expiresAtMs <= nowMs
      ) {
        return false;
      }
      await this.db.syncLocks.put({
        ...existing,
        expiresAtMs: nowMs + ttlMs,
      });
      return true;
    });
  }

  async isCrossTabLockHeld(
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    const existing = await this.db.syncLocks.get('sync_processing_lock');
    return Boolean(
      existing &&
        existing.ownerId === ownerId &&
        existing.fencingToken === fencingToken &&
        existing.expiresAtMs > nowMs,
    );
  }

  async releaseCrossTabLock(ownerId: string, fencingToken?: number): Promise<void> {
    await this.db.transaction('rw', this.db.syncLocks, async () => {
      const existing = await this.db.syncLocks.get('sync_processing_lock');
      if (
        existing &&
        existing.ownerId === ownerId &&
        (fencingToken === undefined || existing.fencingToken === fencingToken)
      ) {
        await this.db.syncLocks.delete('sync_processing_lock');
      }
    });
  }

  async saveCursorStateIfLockHeld(
    cursor: DurableSyncCursorRecord,
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    return this.db.transaction('rw', [this.db.syncLocks, this.db.syncCursorState], async () => {
      const existing = await this.db.syncLocks.get('sync_processing_lock');
      if (
        !existing ||
        existing.ownerId !== ownerId ||
        existing.fencingToken !== fencingToken ||
        existing.expiresAtMs <= nowMs
      ) {
        return false;
      }
      await this.db.syncCursorState.put(cursor);
      return true;
    });
  }

  async commitOutboxAndVersionsIfLockHeld(
    params: {
      putOutbox?: readonly SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
    },
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    return this.db.transaction(
      'rw',
      [this.db.syncLocks, this.db.syncOutbox, this.db.syncEntityVersions],
      async () => {
        const existing = await this.db.syncLocks.get('sync_processing_lock');
        if (
          !existing ||
          existing.ownerId !== ownerId ||
          existing.fencingToken !== fencingToken ||
          existing.expiresAtMs <= nowMs
        ) {
          return false;
        }
        if (params.putVersions && params.putVersions.length > 0) {
          await this.db.syncEntityVersions.bulkPut([...params.putVersions]);
        }
        if (params.deleteVersionKeys && params.deleteVersionKeys.length > 0) {
          await this.db.syncEntityVersions.bulkDelete([...params.deleteVersionKeys]);
        }
        if (params.deleteOutboxIds && params.deleteOutboxIds.length > 0) {
          await this.db.syncOutbox.bulkDelete([...params.deleteOutboxIds]);
        }
        if (params.putOutbox && params.putOutbox.length > 0) {
          await this.db.syncOutbox.bulkPut([...params.putOutbox]);
        }
        return true;
      },
    );
  }

  async commitRecoveryTransitionIfLockHeld(
    params: {
      cursor: DurableSyncCursorRecord;
      putOutbox?: readonly SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
      clearEntityVersions?: boolean;
      putConflicts?: readonly LocalSyncConflictEntry[];
    },
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    return this.db.transaction(
      'rw',
      [
        this.db.syncLocks,
        this.db.syncCursorState,
        this.db.syncOutbox,
        this.db.syncEntityVersions,
        this.db.syncConflicts,
      ],
      async () => {
        const existing = await this.db.syncLocks.get('sync_processing_lock');
        if (
          !existing ||
          existing.ownerId !== ownerId ||
          existing.fencingToken !== fencingToken ||
          existing.expiresAtMs <= nowMs
        ) {
          return false;
        }
        if (params.clearEntityVersions) {
          await this.db.syncEntityVersions.clear();
        }
        if (params.putVersions && params.putVersions.length > 0) {
          await this.db.syncEntityVersions.bulkPut([...params.putVersions]);
        }
        if (params.deleteVersionKeys && params.deleteVersionKeys.length > 0) {
          await this.db.syncEntityVersions.bulkDelete([...params.deleteVersionKeys]);
        }
        if (params.deleteOutboxIds && params.deleteOutboxIds.length > 0) {
          await this.db.syncOutbox.bulkDelete([...params.deleteOutboxIds]);
        }
        if (params.putOutbox && params.putOutbox.length > 0) {
          await this.db.syncOutbox.bulkPut([...params.putOutbox]);
        }
        if (params.putConflicts && params.putConflicts.length > 0) {
          await this.db.syncConflicts.bulkPut([...params.putConflicts]);
        }
        await this.db.syncCursorState.put(params.cursor);
        return true;
      },
    );
  }

  async clearAllSyncData(): Promise<void> {
    await this.db.transaction(
      'rw',
      [
        this.db.syncOutbox,
        this.db.syncEntityVersions,
        this.db.syncConflicts,
        this.db.syncXpConflicts,
        this.db.syncCursorState,
        this.db.syncLocks,
      ],
      async () => {
        await this.db.syncOutbox.clear();
        await this.db.syncEntityVersions.clear();
        await this.db.syncConflicts.clear();
        await this.db.syncXpConflicts.clear();
        await this.db.syncCursorState.clear();
        await this.db.syncLocks.clear();
      },
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Deterministic In-Memory Backing Store (for Tests & Non-IDB Environments)   */
/* -------------------------------------------------------------------------- */

export interface InMemorySyncBackingState {
  outbox: Map<string, SyncOutboxEntry>;
  entityVersions: Map<string, SyncEntityVersionRecord>;
  conflicts: Map<string, LocalSyncConflictEntry>;
  xpConflicts: Map<string, XpIntegrityConflictEntry>;
  cursor: DurableSyncCursorRecord | null;
  device: DurableDeviceIdentityRecord | null;
  lock: SyncCrossTabLease | null;
  lastFencingToken: number;
}

export function createInMemorySyncBackingState(): InMemorySyncBackingState {
  return {
    outbox: new Map(),
    entityVersions: new Map(),
    conflicts: new Map(),
    xpConflicts: new Map(),
    cursor: null,
    device: null,
    lock: null,
    lastFencingToken: 0,
  };
}

export class InMemorySyncStateStore implements SyncStoragePort {
  public readonly backing: InMemorySyncBackingState;

  constructor(backing: InMemorySyncBackingState = createInMemorySyncBackingState()) {
    this.backing = backing;
  }

  async getAllOutboxEntries(): Promise<SyncOutboxEntry[]> {
    return Array.from(this.backing.outbox.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
  }

  async putOutboxEntries(entries: readonly SyncOutboxEntry[]): Promise<void> {
    for (const entry of entries) {
      this.backing.outbox.set(entry.mutationId, { ...entry });
    }
  }

  async deleteOutboxEntries(mutationIds: readonly string[]): Promise<void> {
    for (const id of mutationIds) {
      this.backing.outbox.delete(id);
    }
  }

  async clearOutbox(): Promise<void> {
    this.backing.outbox.clear();
  }

  async getAllEntityVersions(): Promise<SyncEntityVersionRecord[]> {
    return Array.from(this.backing.entityVersions.values());
  }

  async putEntityVersions(records: readonly SyncEntityVersionRecord[]): Promise<void> {
    for (const r of records) {
      this.backing.entityVersions.set(r.entityKey, { ...r });
    }
  }

  async deleteEntityVersions(entityKeys: readonly string[]): Promise<void> {
    for (const key of entityKeys) {
      this.backing.entityVersions.delete(key);
    }
  }

  async clearEntityVersions(): Promise<void> {
    this.backing.entityVersions.clear();
  }

  async getConflicts(): Promise<LocalSyncConflictEntry[]> {
    return Array.from(this.backing.conflicts.values()).sort((a, b) =>
      a.detectedAtIso.localeCompare(b.detectedAtIso),
    );
  }

  async putConflict(entry: LocalSyncConflictEntry): Promise<void> {
    this.backing.conflicts.set(entry.id, { ...entry });
  }

  async deleteConflict(id: string): Promise<void> {
    this.backing.conflicts.delete(id);
  }

  async clearConflicts(): Promise<void> {
    this.backing.conflicts.clear();
  }

  async getXpConflicts(): Promise<XpIntegrityConflictEntry[]> {
    return Array.from(this.backing.xpConflicts.values()).sort((a, b) =>
      a.detectedAtIso.localeCompare(b.detectedAtIso),
    );
  }

  async putXpConflicts(entries: readonly XpIntegrityConflictEntry[]): Promise<void> {
    for (const e of entries) {
      this.backing.xpConflicts.set(e.id, { ...e });
    }
  }

  async acknowledgeXpConflict(id: string): Promise<void> {
    const existing = this.backing.xpConflicts.get(id);
    if (existing) {
      this.backing.xpConflicts.set(id, { ...existing, acknowledged: true });
    }
  }

  async clearXpConflicts(): Promise<void> {
    this.backing.xpConflicts.clear();
  }

  async getCursorState(): Promise<DurableSyncCursorRecord | null> {
    return this.backing.cursor ? { ...this.backing.cursor } : null;
  }

  async saveCursorState(cursor: DurableSyncCursorRecord): Promise<void> {
    this.backing.cursor = { ...cursor };
  }

  async getDeviceIdentity(): Promise<DurableDeviceIdentityRecord | null> {
    return this.backing.device ? { ...this.backing.device } : null;
  }

  async saveDeviceIdentity(device: DurableDeviceIdentityRecord): Promise<void> {
    this.backing.device = { ...device };
  }

  async acquireCrossTabLock(
    ownerId: string,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): Promise<{ acquired: boolean; fencingToken: number }> {
    const existing = this.backing.lock;
    if (existing && existing.ownerId !== ownerId && existing.expiresAtMs > nowMs) {
      return { acquired: false, fencingToken: existing.fencingToken };
    }
    const nextToken = Math.max(this.backing.lastFencingToken, existing?.fencingToken ?? 0) + 1;
    this.backing.lastFencingToken = nextToken;
    this.backing.lock = {
      id: 'sync_processing_lock',
      ownerId,
      fencingToken: nextToken,
      acquiredAtMs: nowMs,
      expiresAtMs: nowMs + ttlMs,
    };
    return { acquired: true, fencingToken: nextToken };
  }

  async renewCrossTabLock(
    ownerId: string,
    fencingToken: number,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    const existing = this.backing.lock;
    if (
      !existing ||
      existing.ownerId !== ownerId ||
      existing.fencingToken !== fencingToken ||
      existing.expiresAtMs <= nowMs
    ) {
      return false;
    }
    this.backing.lock = {
      ...existing,
      expiresAtMs: nowMs + ttlMs,
    };
    return true;
  }

  async isCrossTabLockHeld(
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    const existing = this.backing.lock;
    return Boolean(
      existing &&
        existing.ownerId === ownerId &&
        existing.fencingToken === fencingToken &&
        existing.expiresAtMs > nowMs,
    );
  }

  async releaseCrossTabLock(ownerId: string, fencingToken?: number): Promise<void> {
    const existing = this.backing.lock;
    if (
      existing &&
      existing.ownerId === ownerId &&
      (fencingToken === undefined || existing.fencingToken === fencingToken)
    ) {
      this.backing.lock = null;
    }
  }

  async saveCursorStateIfLockHeld(
    cursor: DurableSyncCursorRecord,
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    if (!(await this.isCrossTabLockHeld(ownerId, fencingToken, nowMs))) {
      return false;
    }
    this.backing.cursor = { ...cursor };
    return true;
  }

  async commitOutboxAndVersionsIfLockHeld(
    params: {
      putOutbox?: readonly SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
    },
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    if (!(await this.isCrossTabLockHeld(ownerId, fencingToken, nowMs))) {
      return false;
    }
    if (params.putVersions) {
      for (const r of params.putVersions) this.backing.entityVersions.set(r.entityKey, { ...r });
    }
    if (params.deleteVersionKeys) {
      for (const k of params.deleteVersionKeys) this.backing.entityVersions.delete(k);
    }
    if (params.deleteOutboxIds) {
      for (const id of params.deleteOutboxIds) this.backing.outbox.delete(id);
    }
    if (params.putOutbox) {
      for (const e of params.putOutbox) this.backing.outbox.set(e.mutationId, { ...e });
    }
    return true;
  }

  async commitRecoveryTransitionIfLockHeld(
    params: {
      cursor: DurableSyncCursorRecord;
      putOutbox?: readonly SyncOutboxEntry[];
      deleteOutboxIds?: readonly string[];
      putVersions?: readonly SyncEntityVersionRecord[];
      deleteVersionKeys?: readonly string[];
      clearEntityVersions?: boolean;
      putConflicts?: readonly LocalSyncConflictEntry[];
    },
    ownerId: string,
    fencingToken: number,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    if (!(await this.isCrossTabLockHeld(ownerId, fencingToken, nowMs))) {
      return false;
    }
    if (params.clearEntityVersions) {
      this.backing.entityVersions.clear();
    }
    if (params.putVersions) {
      for (const r of params.putVersions) this.backing.entityVersions.set(r.entityKey, { ...r });
    }
    if (params.deleteVersionKeys) {
      for (const k of params.deleteVersionKeys) this.backing.entityVersions.delete(k);
    }
    if (params.deleteOutboxIds) {
      for (const id of params.deleteOutboxIds) this.backing.outbox.delete(id);
    }
    if (params.putOutbox) {
      for (const e of params.putOutbox) this.backing.outbox.set(e.mutationId, { ...e });
    }
    if (params.putConflicts) {
      for (const c of params.putConflicts) this.backing.conflicts.set(c.id, { ...c });
    }
    this.backing.cursor = structuredClone(params.cursor);
    return true;
  }

  async clearAllSyncData(): Promise<void> {
    this.backing.outbox.clear();
    this.backing.entityVersions.clear();
    this.backing.conflicts.clear();
    this.backing.xpConflicts.clear();
    this.backing.cursor = null;
    this.backing.lock = null;
  }
}
