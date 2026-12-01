import {
  isDaySessionSyncEntityId,
  validateXpLedgerSyncPayload,
  type AuthenticatedAccount,
  type SyncPushAcceptedItem,
  type SyncPushConflictItem,
  type SyncPushResponse,
} from '../../domain/premiumContracts';
import {
  evaluateDeviceSyncEligibility,
  evaluateSyncConflict,
  getDefaultConflictPolicy,
  SYNC_PROTOCOL_LIMITS,
  validateSyncBatch,
  type ServerSyncRecord,
  type SyncEntityType,
  type SyncMutationEnvelope,
  type SyncPullResponse,
  type SyncPushBatchRequest,
} from '../../domain/syncContracts';
import { sha256Hex } from '../security/cryptoUtils';
import type { D1DatabaseLike, DurableObjectNamespaceLike } from './types';
import type { SyncReserveAllocation } from './userSyncCoordinatorDO';

/**
 * Multi-Device Sync Service backed by Cloudflare D1 + UserSyncCoordinatorDO (L2 Server).
 *
 * Enforces all L0 contracts from `src/domain/syncContracts.ts` and Window 1 integrity guarantees:
 * - Max push batch size: 100; Max pull page size: 200.
 * - Tombstone & idempotency retention: 90 days (expired devices & expired mutations rejected so
 *   pruned idempotency records can NEVER silently permit unsafe replay).
 * - Strictly monotonic per-user `serverSeq` via `UserSyncCoordinatorDO` (atomic batch reservation).
 * - Idempotency bound to `(userId, mutationId, operationType, payloadHash)` in BOTH DO & D1:
 *   - Sequential duplicates return deterministic `replayed` + `duplicateMutationIds`.
 *   - Concurrent duplicates return `409 MUTATION_IN_FLIGHT` (retryable) without double-applying.
 *   - Payload/operation mismatches return `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.
 * - Sensitive entities (`reflection`, `coach_conversation`) MUST carry valid AES-256-GCM envelopes.
 * - XP Ledger (`xp_ledger_entry`) is strictly append-only (deletes rejected, committed XP immutable).
 */

const GC_THROTTLE_INTERVAL_MS = 60 * 60 * 1000; // 1 hour (avoids redundant D1 writes on warm pulls)

interface SyncRecordRow {
  user_id: string;
  entity_type: string;
  entity_id: string;
  version: number;
  server_seq: number;
  sync_epoch: number;
  payload_json: string | null;
  encrypted_payload_json: string | null;
  updated_at_ms: number;
  deleted_at_ms: number | null;
}

interface AppliedMutationRow {
  mutation_id: string;
  entity_type: string;
  entity_id: string;
  server_seq: number;
  operation_type?: string | null;
  payload_hash?: string | null;
  resulting_version?: number | null;
  expires_at_ms?: number | null;
}

interface DeviceRow {
  device_id: string;
  last_sync_at_ms: number | null;
  revoked_at_ms: number | null;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

export async function computeSyncMutationPayloadHash(
  userId: string,
  mutation: SyncMutationEnvelope,
): Promise<string> {
  const canonical = stableStringify({
    userId,
    entityType: mutation.entityType,
    entityId: mutation.entityId,
    op: mutation.op,
    tombstone: Boolean(mutation.tombstone),
    payload: mutation.payload ?? null,
    encryptedPayload: mutation.encryptedPayload ?? null,
  });
  return sha256Hex(canonical);
}

function rowToServerSyncRecord(row: SyncRecordRow): ServerSyncRecord {
  return {
    entityType: row.entity_type as SyncEntityType,
    entityId: row.entity_id,
    version: Number(row.version),
    serverSeq: Number(row.server_seq),
    syncEpoch: Number(row.sync_epoch),
    updatedAtMs: Number(row.updated_at_ms),
    ...(row.deleted_at_ms !== null && row.deleted_at_ms !== undefined ? { deletedAtMs: Number(row.deleted_at_ms) } : {}),
    ...(typeof row.payload_json === 'string' && row.payload_json.length > 0 ? { payload: JSON.parse(row.payload_json) } : {}),
    ...(typeof row.encrypted_payload_json === 'string' && row.encrypted_payload_json.length > 0
      ? { encryptedPayload: JSON.parse(row.encrypted_payload_json) }
      : {}),
  };
}

async function fetchSyncDo<T>(
  syncCoordinator: DurableObjectNamespaceLike,
  accountIdHash: string,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<{ status: number; data: T }> {
  const stub = syncCoordinator.get(syncCoordinator.idFromName(accountIdHash));
  const res = await stub.fetch(`https://sync.internal${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: (await res.json()) as T };
}

async function loadAccountDeviceEligibility(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
  deviceSyncEpoch: number;
  nowMs: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string; requiresCleanResync?: boolean }> {
  const devicesRes = await params.db
    .prepare('SELECT device_id, last_sync_at_ms, revoked_at_ms FROM devices WHERE user_id = ?')
    .bind(params.user.userId)
    .all<DeviceRow>();

  const targetDevice = devicesRes.results.find((d) => d.device_id === params.deviceId);
  if (!targetDevice) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_NOT_REGISTERED',
      message: 'This device is not registered for your account. Register the device before syncing.',
    };
  }

  const revokedDeviceIds = devicesRes.results
    .filter((d) => d.revoked_at_ms !== null && d.revoked_at_ms !== undefined)
    .map((d) => d.device_id);

  const decision = evaluateDeviceSyncEligibility({
    account: {
      accountIdHash: params.user.accountIdHash,
      status: params.user.status,
      currentSyncEpoch: params.user.syncEpoch,
      revokedDeviceIds,
    },
    deviceId: params.deviceId,
    deviceSyncEpoch: params.deviceSyncEpoch,
    deviceLastSyncAtMs: targetDevice.last_sync_at_ms ?? 0,
    nowMs: params.nowMs,
  });

  if (!decision.allowed) {
    const status = decision.code === 'STALE_SYNC_EPOCH' || decision.code === 'TOMBSTONE_WINDOW_EXPIRED' ? 409 : 403;
    return {
      ok: false,
      status,
      code: decision.code ?? 'SYNC_FORBIDDEN',
      message:
        decision.code === 'DEVICE_REVOKED'
          ? 'This device has been revoked and can no longer synchronize.'
          : decision.code === 'STALE_SYNC_EPOCH'
            ? 'Sync epoch changed. Perform a clean full resync.'
            : decision.code === 'TOMBSTONE_WINDOW_EXPIRED'
              ? 'Device was offline longer than the 90-day tombstone retention window. Perform a clean full resync.'
              : 'Account is not eligible for synchronization.',
      requiresCleanResync: decision.requiresCleanResync,
    };
  }

  return { ok: true };
}

function isOptimisticVersionRaceError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    /UNIQUE constraint failed:\s*sync_records/i.test(msg) ||
    /NOT NULL constraint failed:\s*applied_mutations\.server_seq/i.test(msg)
  );
}

export async function handleSyncPush(params: {
  db: D1DatabaseLike;
  syncCoordinator: DurableObjectNamespaceLike;
  user: AuthenticatedAccount;
  batch: SyncPushBatchRequest;
  nowMs?: number;
  _versionRaceRetryDepth?: number;
}): Promise<
  | { ok: true; response: SyncPushResponse }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      errors?: string[];
      requiresCleanResync?: boolean;
      retryable?: boolean;
      retryAfterMs?: number;
    }
> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, syncCoordinator, user, batch } = params;
  const effectiveEpoch = batch.syncEpoch ?? batch.cursor.syncEpoch ?? user.syncEpoch;

  const eligibility = await loadAccountDeviceEligibility({
    db,
    user,
    deviceId: batch.deviceId,
    deviceSyncEpoch: effectiveEpoch,
    nowMs,
  });
  if (!eligibility.ok) return eligibility;

  const validation = validateSyncBatch(
    { ...batch, syncEpoch: effectiveEpoch },
    { expectedSyncEpoch: user.syncEpoch, requireEncryptionForSensitive: true },
  );
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_SYNC_BATCH',
      message: validation.errors[0] ?? 'Invalid sync push batch.',
      errors: validation.errors,
    };
  }

  // Enforce strict timestamp & retention boundary:
  // Reject invalid/zero/future-skewed clientUpdatedAtMs, and reject mutations older than 90 days.
  for (const m of batch.mutations) {
    if (!Number.isFinite(m.clientUpdatedAtMs) || m.clientUpdatedAtMs <= 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SYNC_BATCH',
        message: `Mutation "${m.mutationId}" must include a valid positive clientUpdatedAtMs timestamp.`,
      };
    }
    if (m.clientUpdatedAtMs > nowMs + SYNC_PROTOCOL_LIMITS.maxAllowedClientClockSkewMs) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SYNC_BATCH',
        message: `Mutation "${m.mutationId}" has a clientUpdatedAtMs timestamp too far in the future.`,
      };
    }
    if (nowMs - m.clientUpdatedAtMs > SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs) {
      return {
        ok: false,
        status: 409,
        code: 'EXPIRED_MUTATION_REPLAY',
        message: `Mutation "${m.mutationId}" exceeds the 90-day retention window and cannot be replayed. Perform a clean resync.`,
        requiresCleanResync: true,
      };
    }
  }

  // Check D1 max sequence for DO cold-start bootstrap safety
  const maxSeqRow = await db
    .prepare('SELECT COALESCE(MAX(server_seq), 0) AS max_seq FROM sync_records WHERE user_id = ? AND sync_epoch = ?')
    .bind(user.userId, user.syncEpoch)
    .first<{ max_seq: number }>();
  const d1MaxSeq = Number(maxSeqRow?.max_seq ?? 0);

  if (batch.mutations.length === 0) {
    await db
      .prepare('UPDATE devices SET last_seen_at_ms = ?, last_sync_at_ms = ? WHERE user_id = ? AND device_id = ?')
      .bind(nowMs, nowMs, user.userId, batch.deviceId)
      .run();
    return {
      ok: true,
      response: {
        accepted: [],
        duplicateMutationIds: [],
        replayed: [],
        conflicts: [],
        cursor: {
          serverSeq: Math.max(batch.cursor.serverSeq, d1MaxSeq),
          syncEpoch: user.syncEpoch,
          updatedAtIso: new Date(nowMs).toISOString(),
        },
        syncEpoch: user.syncEpoch,
      },
    };
  }

  // Compute canonical payload hashes bound to (userId, entityType, entityId, op, payload)
  const payloadHashByMutationId = new Map<string, string>();
  for (const m of batch.mutations) {
    payloadHashByMutationId.set(m.mutationId, await computeSyncMutationPayloadHash(user.userId, m));
  }

  // Deduplicate already-applied mutationIds in D1, enforce pre-GC & post-GC expiry, and verify payload hash
  const duplicateMutationIds: string[] = [];
  const replayed: SyncPushAcceptedItem[] = [];
  const candidateMutations: SyncMutationEnvelope[] = [];

  for (const m of batch.mutations) {
    const existingApplied = await db
      .prepare(
        `SELECT mutation_id, entity_type, entity_id, server_seq, operation_type, payload_hash, resulting_version, expires_at_ms
         FROM applied_mutations
         WHERE user_id = ? AND mutation_id = ?
         LIMIT 1`,
      )
      .bind(user.userId, m.mutationId)
      .first<AppliedMutationRow>();

    if (existingApplied) {
      // Reject expired applied_mutations even before hourly GC runs and even if clientUpdatedAtMs was forged
      if (
        existingApplied.expires_at_ms !== null &&
        existingApplied.expires_at_ms !== undefined &&
        Number(existingApplied.expires_at_ms) <= nowMs
      ) {
        return {
          ok: false,
          status: 409,
          code: 'EXPIRED_MUTATION_REPLAY',
          message: `Mutation "${m.mutationId}" has expired past the 90-day retention window and cannot be replayed.`,
          requiresCleanResync: true,
        };
      }

      const incomingHash = payloadHashByMutationId.get(m.mutationId)!;
      const opMismatch =
        Boolean(existingApplied.operation_type) && existingApplied.operation_type !== m.op;
      const entityMismatch =
        existingApplied.entity_type !== m.entityType || existingApplied.entity_id !== m.entityId;
      const hashMismatch =
        Boolean(existingApplied.payload_hash) && existingApplied.payload_hash !== incomingHash;

      if (opMismatch || entityMismatch || hashMismatch) {
        return {
          ok: false,
          status: 409,
          code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
          message: `Mutation "${m.mutationId}" was already applied with a different operation, entity, or payload.`,
        };
      }

      duplicateMutationIds.push(m.mutationId);
      replayed.push({
        mutationId: m.mutationId,
        entityType: existingApplied.entity_type as SyncEntityType,
        entityId: existingApplied.entity_id,
        version: Number(existingApplied.resulting_version ?? 1),
        serverSeq: Number(existingApplied.server_seq),
      });
    } else {
      // Post-GC replay protection: check durable compact replay tombstone so deleted expired rows
      // can NEVER make an old mutationId appear to be a new mutation (even with forged clientUpdatedAtMs)
      const expiredTombstone = await db
        .prepare('SELECT mutation_id FROM expired_mutation_tombstones WHERE user_id = ? AND mutation_id = ? LIMIT 1')
        .bind(user.userId, m.mutationId)
        .first<{ mutation_id: string }>();
      if (expiredTombstone) {
        return {
          ok: false,
          status: 409,
          code: 'EXPIRED_MUTATION_REPLAY',
          message: `Mutation "${m.mutationId}" was previously applied and expired past the 90-day retention window.`,
          requiresCleanResync: true,
        };
      }
      candidateMutations.push(m);
    }
  }

  if (candidateMutations.length === 0) {
    return {
      ok: true,
      response: {
        accepted: [],
        duplicateMutationIds,
        replayed,
        conflicts: [],
        cursor: {
          serverSeq: Math.max(batch.cursor.serverSeq, d1MaxSeq),
          syncEpoch: user.syncEpoch,
          updatedAtIso: new Date(nowMs).toISOString(),
        },
        syncEpoch: user.syncEpoch,
      },
    };
  }

  // Reserve strictly monotonic sequences atomically from UserSyncCoordinatorDO
  const reservePayload = {
    userId: user.userId,
    deviceId: batch.deviceId,
    syncEpoch: effectiveEpoch,
    mutations: candidateMutations.map((m) => ({
      mutationId: m.mutationId,
      operationType: m.op,
      payloadHash: payloadHashByMutationId.get(m.mutationId)!,
      entityType: m.entityType,
      entityId: m.entityId,
    })),
    d1MaxSeq,
  };
  let reserveRes = await fetchSyncDo<{
    allowed: boolean;
    code?: string;
    message?: string;
    retryable?: boolean;
    retryAfterMs?: number;
    staleInFlightMutationIds?: string[];
    syncEpoch: number;
    allocations?: SyncReserveAllocation[];
  }>(syncCoordinator, user.accountIdHash, '/sync/reserve', 'POST', reservePayload);

  // If blocked by a stale in-flight reservation (> 60s), reconcile against D1 and retry reservation once
  if (
    !reserveRes.data.allowed &&
    reserveRes.data.code === 'MUTATION_IN_FLIGHT' &&
    (reserveRes.data.staleInFlightMutationIds?.length ?? 0) > 0
  ) {
    const staleIds = reserveRes.data.staleInFlightMutationIds!;
    const placeholders = staleIds.map(() => '?').join(', ');
    const committedRows = await db
      .prepare(`SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id IN (${placeholders})`)
      .bind(user.userId, ...staleIds)
      .all<{ mutation_id: string }>();
    await fetchSyncDo(syncCoordinator, user.accountIdHash, '/sync/reconcile', 'POST', {
      targetMutationIds: staleIds,
      d1CommittedMutationIds: committedRows.results.map((r) => r.mutation_id),
    });
    reserveRes = await fetchSyncDo(syncCoordinator, user.accountIdHash, '/sync/reserve', 'POST', reservePayload);
  }

  if (!reserveRes.data.allowed || !reserveRes.data.allocations) {
    return {
      ok: false,
      status: reserveRes.status === 409 ? 409 : reserveRes.status === 400 ? 400 : 403,
      code: reserveRes.data.code ?? 'SYNC_RESERVATION_DENIED',
      message: reserveRes.data.message ?? 'Sync batch rejected by coordinator.',
      requiresCleanResync: reserveRes.data.code === 'STALE_SYNC_EPOCH',
      retryable: Boolean(reserveRes.data.retryable),
      retryAfterMs: reserveRes.data.retryAfterMs,
    };
  }

  const allocationByMutationId = new Map<string, SyncReserveAllocation>(
    reserveRes.data.allocations.map((a) => [a.mutationId, a]),
  );

  const accepted: SyncPushAcceptedItem[] = [];
  const conflicts: SyncPushConflictItem[] = [];
  const committedResults: Array<{ mutationId: string; resultingVersion: number }> = [];
  const rolledBackMutationIds: string[] = [];
  const d1Statements = [];
  const stagedByEntityKey = new Map<string, ServerSyncRecord>();
  let maxAcceptedSeq = d1MaxSeq;
  const idempotencyExpiresAtMs = nowMs + SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs;

  for (const m of candidateMutations) {
    const alloc = allocationByMutationId.get(m.mutationId)!;
    if (alloc.status === 'already_confirmed') {
      duplicateMutationIds.push(m.mutationId);
      replayed.push({
        mutationId: m.mutationId,
        entityType: m.entityType,
        entityId: m.entityId,
        version: alloc.resultingVersion ?? 1,
        serverSeq: alloc.allocatedSeq,
      });
      continue;
    }

    const allocatedSeq = alloc.allocatedSeq;
    const entityKey = `${m.entityType}:${m.entityId}`;

    // Check staged intra-batch entity state first, then D1
    let currentServer = stagedByEntityKey.get(entityKey);
    if (!currentServer) {
      const currentRow = await db
        .prepare('SELECT * FROM sync_records WHERE user_id = ? AND entity_type = ? AND entity_id = ? LIMIT 1')
        .bind(user.userId, m.entityType, m.entityId)
        .first<SyncRecordRow>();
      currentServer = currentRow ? rowToServerSyncRecord(currentRow) : undefined;
    }

    // Append-only XP ledger entries can NEVER be deleted
    if (m.entityType === 'xp_ledger_entry' && m.op === 'delete') {
      rolledBackMutationIds.push(m.mutationId);
      conflicts.push({
        conflict: {
          mutationId: m.mutationId,
          entityType: m.entityType,
          entityId: m.entityId,
          clientBaseVersion: m.baseVersion,
          serverVersion: currentServer?.version ?? 0,
          resolution: 'append_only_idempotent',
          winner: 'server',
          reason: 'append_only_immutable',
        },
        serverRecord: currentServer,
      });
      continue;
    }

    const policy = getDefaultConflictPolicy(m.entityType);
    const conflictEval = evaluateSyncConflict(m, currentServer, policy);

    if (conflictEval.conflict && !conflictEval.applyIncoming) {
      conflicts.push({
        conflict: conflictEval.record!,
        serverRecord: currentServer,
      });
      rolledBackMutationIds.push(m.mutationId);
      continue;
    }

    // Validate XP ledger entries strictly before accepting into D1
    if (m.entityType === 'xp_ledger_entry' && m.op === 'upsert') {
      if (isDaySessionSyncEntityId(m.entityId)) {
        const p = (m.payload ?? {}) as Record<string, unknown>;
        const dayId = typeof p.dayId === 'string' ? p.dayId : m.entityId.replace('day_session:', '');
        const tz = typeof p.timeZone === 'string' ? p.timeZone : 'UTC';
        const status = p.status === 'open' || p.status === 'closing' || p.status === 'closed' ? p.status : 'closed';
        const rewardCount = typeof p.committedRewardCount === 'number' ? Math.max(0, Math.floor(p.committedRewardCount)) : 0;
        const xpTotal = typeof p.committedXpTotal === 'number' ? Math.max(0, Math.floor(p.committedXpTotal)) : 0;
        d1Statements.push(
          db
            .prepare(
              `INSERT INTO day_session_records (
                user_id, day_id, time_zone, status, committed_reward_count, committed_xp_total, closed_at_iso, server_seq, sync_epoch
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, day_id) DO UPDATE SET
                status = CASE WHEN day_session_records.status = 'closed' THEN 'closed' ELSE excluded.status END,
                committed_reward_count = excluded.committed_reward_count,
                committed_xp_total = excluded.committed_xp_total,
                closed_at_iso = COALESCE(day_session_records.closed_at_iso, excluded.closed_at_iso),
                server_seq = excluded.server_seq`,
            )
            .bind(
              user.userId,
              dayId,
              tz,
              status,
              rewardCount,
              xpTotal,
              typeof p.closedAt === 'string' ? p.closedAt : null,
              allocatedSeq,
              user.syncEpoch,
            ),
        );
      } else {
        const xpCheck = validateXpLedgerSyncPayload(m.payload as Record<string, unknown> | undefined);
        if (!xpCheck.valid || !xpCheck.normalized) {
          rolledBackMutationIds.push(m.mutationId);
          conflicts.push({
            conflict: {
              mutationId: m.mutationId,
              entityType: m.entityType,
              entityId: m.entityId,
              clientBaseVersion: m.baseVersion,
              serverVersion: currentServer?.version ?? 0,
              resolution: 'append_only_idempotent',
              winner: 'server',
              reason: 'append_only_immutable',
            },
            serverRecord: currentServer,
          });
          continue;
        }
        const rec = xpCheck.normalized;
        // Append-only idempotent insert into validated xp_ledger_entries mirror (never inflates committed XP)
        d1Statements.push(
          db
            .prepare(
              `INSERT INTO xp_ledger_entries (
                user_id, idempotency_key, record_id, source_type, source_entity_id,
                session_day_id, xp_amount, status, label, created_at_iso, committed_at_iso, server_seq, sync_epoch
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, idempotency_key) DO UPDATE SET
                status = CASE WHEN xp_ledger_entries.status = 'committed' THEN 'committed' ELSE excluded.status END,
                committed_at_iso = COALESCE(xp_ledger_entries.committed_at_iso, excluded.committed_at_iso)`,
            )
            .bind(
              user.userId,
              rec.idempotencyKey,
              rec.id,
              rec.sourceType,
              rec.sourceEntityId,
              rec.sessionDayId,
              rec.xpAmount,
              rec.status,
              rec.label,
              rec.createdAt,
              rec.committedAt ?? null,
              allocatedSeq,
              user.syncEpoch,
            ),
        );
      }
    }

    const nextVersion = (currentServer?.version ?? 0) + 1;
    const isDelete = m.op === 'delete';
    const deletedAtMs = isDelete ? nowMs : null;
    const payloadJson = !isDelete && m.payload !== undefined ? JSON.stringify(m.payload) : null;
    const encryptedPayloadJson =
      !isDelete && m.encryptedPayload !== undefined ? JSON.stringify(m.encryptedPayload) : null;
    const payloadHash = payloadHashByMutationId.get(m.mutationId)!;

    // Stage next entity state so subsequent mutations in the same batch see the updated version
    stagedByEntityKey.set(entityKey, {
      entityType: m.entityType,
      entityId: m.entityId,
      version: nextVersion,
      serverSeq: allocatedSeq,
      syncEpoch: user.syncEpoch,
      updatedAtMs: nowMs,
      ...(deletedAtMs !== null ? { deletedAtMs } : {}),
      ...(!isDelete && m.payload !== undefined ? { payload: m.payload } : {}),
      ...(!isDelete && m.encryptedPayload !== undefined ? { encryptedPayload: m.encryptedPayload } : {}),
    });

    // Atomic optimistic-concurrency entity write:
    // - For new entities (no currentServer), strict INSERT throws UNIQUE constraint failed if a
    //   concurrent writer already created the row, rolling back the entire D1 batch.
    // - For existing entities, conditional UPDATE matches WHERE version = expectedVersion; if a
    //   concurrent writer already advanced version, UPDATE affects 0 rows AND the immediately
    //   following applied_mutations INSERT's scalar subquery returns NULL into NOT NULL server_seq,
    //   atomically aborting and rolling back the ENTIRE D1 batch transaction.
    const entityWriteStmt = !currentServer
      ? db
          .prepare(
            `INSERT INTO sync_records (
              user_id, entity_type, entity_id, version, server_seq, sync_epoch,
              payload_json, encrypted_payload_json, updated_at_ms, deleted_at_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            user.userId,
            m.entityType,
            m.entityId,
            nextVersion,
            allocatedSeq,
            user.syncEpoch,
            payloadJson,
            encryptedPayloadJson,
            nowMs,
            deletedAtMs,
          )
      : db
          .prepare(
            `UPDATE sync_records SET
              version = ?,
              server_seq = ?,
              sync_epoch = ?,
              payload_json = ?,
              encrypted_payload_json = ?,
              updated_at_ms = ?,
              deleted_at_ms = ?
            WHERE user_id = ? AND entity_type = ? AND entity_id = ? AND version = ?`,
          )
          .bind(
            nextVersion,
            allocatedSeq,
            user.syncEpoch,
            payloadJson,
            encryptedPayloadJson,
            nowMs,
            deletedAtMs,
            user.userId,
            m.entityType,
            m.entityId,
            currentServer.version,
          );

    d1Statements.push(
      entityWriteStmt,
      // Atomic verification guard + strict INSERT: server_seq is resolved from sync_records
      // at the exact (allocatedSeq, nextVersion) written above; if the conditional UPDATE
      // affected 0 rows, the subquery yields NULL -> NOT NULL constraint aborts the whole D1 batch.
      db
        .prepare(
          `INSERT INTO applied_mutations (
            user_id, mutation_id, device_id, sync_epoch, server_seq, entity_type, entity_id,
            applied_at_ms, operation_type, payload_hash, resulting_version, expires_at_ms
          ) VALUES (
            ?, ?, ?, ?,
            (SELECT sr.server_seq FROM sync_records sr
             WHERE sr.user_id = ? AND sr.entity_type = ? AND sr.entity_id = ?
               AND sr.sync_epoch = ? AND sr.server_seq = ? AND sr.version = ?),
            ?, ?, ?, ?, ?, ?, ?
          )`,
        )
        .bind(
          user.userId,
          m.mutationId,
          batch.deviceId,
          user.syncEpoch,
          user.userId,
          m.entityType,
          m.entityId,
          user.syncEpoch,
          allocatedSeq,
          nextVersion,
          m.entityType,
          m.entityId,
          nowMs,
          m.op,
          payloadHash,
          nextVersion,
          idempotencyExpiresAtMs,
        ),
    );

    accepted.push({
      mutationId: m.mutationId,
      entityType: m.entityType,
      entityId: m.entityId,
      version: nextVersion,
      serverSeq: allocatedSeq,
    });
    committedResults.push({ mutationId: m.mutationId, resultingVersion: nextVersion });
    if (allocatedSeq > maxAcceptedSeq) maxAcceptedSeq = allocatedSeq;
  }

  // Update device last_sync_at_ms, cursor, and sync_metadata inside the SAME atomic D1 batch
  d1Statements.push(
    db
      .prepare('UPDATE devices SET last_seen_at_ms = ?, last_sync_at_ms = ? WHERE user_id = ? AND device_id = ?')
      .bind(nowMs, nowMs, user.userId, batch.deviceId),
    db
      .prepare(
        `INSERT INTO sync_cursors (user_id, device_id, sync_epoch, last_server_seq, updated_at_ms)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, device_id) DO UPDATE SET
           sync_epoch = excluded.sync_epoch,
           last_server_seq = MAX(sync_cursors.last_server_seq, excluded.last_server_seq),
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(user.userId, batch.deviceId, user.syncEpoch, maxAcceptedSeq, nowMs),
    db
      .prepare(
        `INSERT INTO sync_metadata (user_id, current_sync_epoch, last_committed_seq, updated_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           current_sync_epoch = excluded.current_sync_epoch,
           last_committed_seq = MAX(sync_metadata.last_committed_seq, excluded.last_committed_seq),
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(user.userId, user.syncEpoch, maxAcceptedSeq, nowMs),
  );

  try {
    if (d1Statements.length > 0) {
      await db.batch(d1Statements);
    }
    const confirmRes = await fetchSyncDo<{ safeHighWatermarkSeq: number; syncEpoch: number }>(
      syncCoordinator,
      user.accountIdHash,
      '/sync/confirm',
      'POST',
      {
        committedMutationIds: committedResults.map((r) => r.mutationId),
        committedResults,
        rolledBackMutationIds,
      },
    );

    return {
      ok: true,
      response: {
        accepted,
        duplicateMutationIds,
        replayed,
        conflicts,
        cursor: {
          serverSeq: Math.max(maxAcceptedSeq, confirmRes.data.safeHighWatermarkSeq),
          syncEpoch: user.syncEpoch,
          updatedAtIso: new Date(nowMs).toISOString(),
        },
        syncEpoch: user.syncEpoch,
      },
    };
  } catch (err) {
    // D1 commit failed -> mark all newly reserved sequences as harmless rolled-back gaps
    await fetchSyncDo(syncCoordinator, user.accountIdHash, '/sync/confirm', 'POST', {
      committedMutationIds: [],
      rolledBackMutationIds: candidateMutations
        .filter((m) => allocationByMutationId.get(m.mutationId)?.status === 'allocated')
        .map((m) => m.mutationId),
    }).catch(() => {});

    // If a concurrent same-entity write won the optimistic version check between SELECT and
    // db.batch(), the D1 batch rolled back atomically with zero committed rows. Re-evaluate
    // once against the newly committed D1 state so conflicts are returned deterministically.
    if (isOptimisticVersionRaceError(err) && (params._versionRaceRetryDepth ?? 0) < 1) {
      return handleSyncPush({
        ...params,
        _versionRaceRetryDepth: (params._versionRaceRetryDepth ?? 0) + 1,
      });
    }
    throw err;
  }
}

export async function handleSyncPull(params: {
  db: D1DatabaseLike;
  syncCoordinator: DurableObjectNamespaceLike;
  user: AuthenticatedAccount;
  deviceId: string;
  syncEpoch: number;
  afterServerSeq: number;
  snapshotHighWatermarkSeq?: number;
  pageSize?: number;
  nowMs?: number;
}): Promise<
  | { ok: true; response: SyncPullResponse }
  | { ok: false; status: number; code: string; message: string; requiresCleanResync?: boolean }
> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, syncCoordinator, user } = params;

  const eligibility = await loadAccountDeviceEligibility({
    db,
    user,
    deviceId: params.deviceId,
    deviceSyncEpoch: params.syncEpoch,
    nowMs,
  });
  if (!eligibility.ok) return eligibility;

  // Throttle tombstone + expired idempotency GC to at most once per hour per user (saves D1 writes)
  const metaRow = await db
    .prepare('SELECT last_tombstone_gc_at_ms FROM sync_metadata WHERE user_id = ? LIMIT 1')
    .bind(user.userId)
    .first<{ last_tombstone_gc_at_ms: number | null }>();
  const lastGcAt = Number(metaRow?.last_tombstone_gc_at_ms ?? 0);
  if (nowMs - lastGcAt >= GC_THROTTLE_INTERVAL_MS) {
    const tombstoneCutoffMs = nowMs - SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs;
    await db.batch([
      // Preserve compact replay tombstones atomically BEFORE deleting expired applied_mutations rows
      db
        .prepare(
          `INSERT OR IGNORE INTO expired_mutation_tombstones (user_id, mutation_id, sync_epoch, expired_at_ms)
           SELECT user_id, mutation_id, sync_epoch, COALESCE(expires_at_ms, ?)
           FROM applied_mutations
           WHERE user_id = ? AND expires_at_ms IS NOT NULL AND expires_at_ms <= ?`,
        )
        .bind(nowMs, user.userId, nowMs),
      db
        .prepare('DELETE FROM sync_records WHERE user_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?')
        .bind(user.userId, tombstoneCutoffMs),
      db
        .prepare('DELETE FROM applied_mutations WHERE user_id = ? AND expires_at_ms IS NOT NULL AND expires_at_ms <= ?')
        .bind(user.userId, nowMs),
      db
        .prepare(
          `INSERT INTO sync_metadata (user_id, current_sync_epoch, last_committed_seq, last_tombstone_gc_at_ms, last_idempotency_gc_at_ms, updated_at_ms)
           VALUES (?, ?, 0, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             last_tombstone_gc_at_ms = excluded.last_tombstone_gc_at_ms,
             last_idempotency_gc_at_ms = excluded.last_idempotency_gc_at_ms,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(user.userId, user.syncEpoch, nowMs, nowMs, nowMs),
    ]);
  }

  const maxSeqRow = await db
    .prepare('SELECT COALESCE(MAX(server_seq), 0) AS max_seq FROM sync_records WHERE user_id = ? AND sync_epoch = ?')
    .bind(user.userId, user.syncEpoch)
    .first<{ max_seq: number }>();
  const d1MaxSeq = Number(maxSeqRow?.max_seq ?? 0);

  let doStateRes = await fetchSyncDo<{
    safeHighWatermarkSeq: number;
    maxCommittedSeq: number;
    staleInFlightMutationIds?: string[];
  }>(syncCoordinator, user.accountIdHash, '/sync/bootstrap', 'POST', {
    userId: user.userId,
    d1MaxSeq,
    syncEpoch: user.syncEpoch,
  });

  // Auto-reconcile any stale in-flight DO reservations against D1 so crashed Workers never freeze or skip pulls
  const staleIds = doStateRes.data.staleInFlightMutationIds ?? [];
  if (staleIds.length > 0) {
    const placeholders = staleIds.map(() => '?').join(', ');
    const committedRows = await db
      .prepare(`SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id IN (${placeholders})`)
      .bind(user.userId, ...staleIds)
      .all<{ mutation_id: string }>();
    const reconciled = await fetchSyncDo<{ safeHighWatermarkSeq: number; maxCommittedSeq: number }>(
      syncCoordinator,
      user.accountIdHash,
      '/sync/reconcile',
      'POST',
      {
        targetMutationIds: staleIds,
        d1CommittedMutationIds: committedRows.results.map((r) => r.mutation_id),
      },
    );
    doStateRes = { status: reconciled.status, data: reconciled.data };
  }

  const safeWatermark = Math.max(0, doStateRes.data.safeHighWatermarkSeq);
  const frozenWatermark =
    params.snapshotHighWatermarkSeq !== undefined
      ? Math.min(params.snapshotHighWatermarkSeq, safeWatermark)
      : safeWatermark;

  const clampedPageSize = Math.max(
    1,
    Math.min(params.pageSize ?? SYNC_PROTOCOL_LIMITS.maxPullPageSize, SYNC_PROTOCOL_LIMITS.maxPullPageSize),
  );

  const rowsRes = await db
    .prepare(
      `SELECT * FROM sync_records
       WHERE user_id = ? AND sync_epoch = ? AND server_seq > ? AND server_seq <= ?
       ORDER BY server_seq ASC
       LIMIT ?`,
    )
    .bind(user.userId, user.syncEpoch, params.afterServerSeq, frozenWatermark, clampedPageSize + 1)
    .all<SyncRecordRow>();

  const hasMore = rowsRes.results.length > clampedPageSize;
  const pageRows = hasMore ? rowsRes.results.slice(0, clampedPageSize) : rowsRes.results;
  const changes = pageRows.map(rowToServerSyncRecord);
  const nextSeq = changes.length > 0 ? changes[changes.length - 1].serverSeq : params.afterServerSeq;

  await db.batch([
    db
      .prepare('UPDATE devices SET last_seen_at_ms = ?, last_sync_at_ms = ? WHERE user_id = ? AND device_id = ?')
      .bind(nowMs, nowMs, user.userId, params.deviceId),
    db
      .prepare(
        `INSERT INTO sync_cursors (user_id, device_id, sync_epoch, last_server_seq, updated_at_ms)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, device_id) DO UPDATE SET
           sync_epoch = excluded.sync_epoch,
           last_server_seq = MAX(sync_cursors.last_server_seq, excluded.last_server_seq),
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(user.userId, params.deviceId, user.syncEpoch, nextSeq, nowMs),
  ]);

  return {
    ok: true,
    response: {
      syncEpoch: user.syncEpoch,
      snapshotHighWatermarkSeq: frozenWatermark,
      cursor: {
        serverSeq: nextSeq,
        syncEpoch: user.syncEpoch,
        updatedAtIso: new Date(nowMs).toISOString(),
      },
      changes,
      hasMore,
    },
  };
}

export async function getCloudSyncOverview(
  db: D1DatabaseLike,
  user: AuthenticatedAccount,
): Promise<{
  syncEpoch: number;
  maxServerSeq: number;
  totalSyncedRecords: number;
  xpLedgerCount: number;
  sensitiveRecordCount: number;
}> {
  const [metaRow, xpRow, sensRow] = await Promise.all([
    db
      .prepare(
        'SELECT COALESCE(MAX(server_seq), 0) AS max_seq, COUNT(*) AS total FROM sync_records WHERE user_id = ? AND deleted_at_ms IS NULL',
      )
      .bind(user.userId)
      .first<{ max_seq: number; total: number }>(),
    db
      .prepare('SELECT COUNT(*) AS cnt FROM xp_ledger_entries WHERE user_id = ? AND status = ?')
      .bind(user.userId, 'committed')
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM sync_records
         WHERE user_id = ? AND deleted_at_ms IS NULL AND entity_type IN ('reflection', 'coach_conversation')`,
      )
      .bind(user.userId)
      .first<{ cnt: number }>(),
  ]);

  return {
    syncEpoch: user.syncEpoch,
    maxServerSeq: Number(metaRow?.max_seq ?? 0),
    totalSyncedRecords: Number(metaRow?.total ?? 0),
    xpLedgerCount: Number(xpRow?.cnt ?? 0),
    sensitiveRecordCount: Number(sensRow?.cnt ?? 0),
  };
}
