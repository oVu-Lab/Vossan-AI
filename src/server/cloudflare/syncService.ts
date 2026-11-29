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
  type SyncPullResponse,
  type SyncPushBatchRequest,
} from '../../domain/syncContracts';
import type { D1DatabaseLike, DurableObjectNamespaceLike } from './types';

/**
 * Multi-Device Sync Service backed by Cloudflare D1 + UserSyncCoordinatorDO (L2 Server).
 *
 * Enforces all L0 contracts from `src/domain/syncContracts.ts`:
 * - Max push batch size: 100
 * - Max pull page size: 200
 * - Tombstone retention: 90 days (expired devices forced to clean resync; anti-resurrection enforced)
 * - Strictly monotonic per-user `serverSeq` via `UserSyncCoordinatorDO`
 * - Mutation idempotency via D1 `applied_mutations`
 * - Sensitive entities (`reflection`, `coach_conversation`) MUST carry valid AES-256-GCM encrypted envelopes
 * - XP Ledger (`xp_ledger_entry`) validated & mirrored append-only into `xp_ledger_entries` / `day_session_records`
 */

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

interface DeviceRow {
  device_id: string;
  last_sync_at_ms: number | null;
  revoked_at_ms: number | null;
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

export async function handleSyncPush(params: {
  db: D1DatabaseLike;
  syncCoordinator: DurableObjectNamespaceLike;
  user: AuthenticatedAccount;
  batch: SyncPushBatchRequest;
  nowMs?: number;
}): Promise<
  | { ok: true; response: SyncPushResponse }
  | { ok: false; status: number; code: string; message: string; errors?: string[]; requiresCleanResync?: boolean }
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

  // Check D1 max sequence for DO cold-start bootstrap safety
  const maxSeqRow = await db
    .prepare('SELECT COALESCE(MAX(server_seq), 0) AS max_seq FROM sync_records WHERE user_id = ?')
    .bind(user.userId)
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

  // Deduplicate already-applied mutationIds before reserving new sequences
  const duplicateMutationIds: string[] = [];
  const candidateMutations = [];
  for (const m of batch.mutations) {
    const existingApplied = await db
      .prepare('SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id = ? LIMIT 1')
      .bind(user.userId, m.mutationId)
      .first<{ mutation_id: string }>();
    if (existingApplied) {
      duplicateMutationIds.push(m.mutationId);
    } else {
      candidateMutations.push(m);
    }
  }

  if (candidateMutations.length === 0) {
    return {
      ok: true,
      response: {
        accepted: [],
        duplicateMutationIds,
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

  // Reserve strictly monotonic sequences from UserSyncCoordinatorDO
  const reserveRes = await fetchSyncDo<{
    allowed: boolean;
    code?: string;
    syncEpoch: number;
    allocations?: Array<{ mutationId: string; allocatedSeq: number }>;
  }>(syncCoordinator, user.accountIdHash, '/sync/reserve', 'POST', {
    deviceId: batch.deviceId,
    syncEpoch: effectiveEpoch,
    mutationIds: candidateMutations.map((m) => m.mutationId),
    d1MaxSeq,
  });

  if (!reserveRes.data.allowed || !reserveRes.data.allocations) {
    return {
      ok: false,
      status: reserveRes.status === 409 ? 409 : 403,
      code: reserveRes.data.code ?? 'SYNC_RESERVATION_DENIED',
      message: 'Sync batch rejected by coordinator.',
      requiresCleanResync: reserveRes.data.code === 'STALE_SYNC_EPOCH',
    };
  }

  const seqByMutationId = new Map<string, number>(
    reserveRes.data.allocations.map((a) => [a.mutationId, a.allocatedSeq]),
  );

  const accepted: SyncPushAcceptedItem[] = [];
  const conflicts: SyncPushConflictItem[] = [];
  const committedMutationIds: string[] = [];
  const rolledBackMutationIds: string[] = [];
  const d1Statements = [];
  let maxAcceptedSeq = d1MaxSeq;

  for (const m of candidateMutations) {
    const allocatedSeq = seqByMutationId.get(m.mutationId)!;

    // Fetch current server record if any
    const currentRow = await db
      .prepare('SELECT * FROM sync_records WHERE user_id = ? AND entity_type = ? AND entity_id = ? LIMIT 1')
      .bind(user.userId, m.entityType, m.entityId)
      .first<SyncRecordRow>();

    const currentServer = currentRow ? rowToServerSyncRecord(currentRow) : undefined;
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
                status = excluded.status,
                committed_reward_count = excluded.committed_reward_count,
                committed_xp_total = excluded.committed_xp_total,
                closed_at_iso = excluded.closed_at_iso,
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
        // Append-only idempotent insert into validated xp_ledger_entries mirror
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

    d1Statements.push(
      db
        .prepare(
          `INSERT INTO sync_records (
            user_id, entity_type, entity_id, version, server_seq, sync_epoch,
            payload_json, encrypted_payload_json, updated_at_ms, deleted_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, entity_type, entity_id) DO UPDATE SET
            version = excluded.version,
            server_seq = excluded.server_seq,
            sync_epoch = excluded.sync_epoch,
            payload_json = excluded.payload_json,
            encrypted_payload_json = excluded.encrypted_payload_json,
            updated_at_ms = excluded.updated_at_ms,
            deleted_at_ms = excluded.deleted_at_ms`,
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
        ),
      db
        .prepare(
          `INSERT OR IGNORE INTO applied_mutations (
            user_id, mutation_id, device_id, sync_epoch, server_seq, entity_type, entity_id, applied_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(user.userId, m.mutationId, batch.deviceId, user.syncEpoch, allocatedSeq, m.entityType, m.entityId, nowMs),
    );

    accepted.push({
      mutationId: m.mutationId,
      entityType: m.entityType,
      entityId: m.entityId,
      version: nextVersion,
      serverSeq: allocatedSeq,
    });
    committedMutationIds.push(m.mutationId);
    if (allocatedSeq > maxAcceptedSeq) maxAcceptedSeq = allocatedSeq;
  }

  // Update device last_sync_at_ms and cursor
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
      { committedMutationIds, rolledBackMutationIds },
    );

    return {
      ok: true,
      response: {
        accepted,
        duplicateMutationIds,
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
    // D1 commit failed -> mark all reserved sequences as harmless rolled-back gaps
    await fetchSyncDo(syncCoordinator, user.accountIdHash, '/sync/confirm', 'POST', {
      committedMutationIds: [],
      rolledBackMutationIds: candidateMutations.map((m) => m.mutationId),
    }).catch(() => {});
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

  // Purge tombstones older than 90 days opportunistically
  const tombstoneCutoffMs = nowMs - SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs;
  await db
    .prepare('DELETE FROM sync_records WHERE user_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?')
    .bind(user.userId, tombstoneCutoffMs)
    .run();

  const maxSeqRow = await db
    .prepare('SELECT COALESCE(MAX(server_seq), 0) AS max_seq FROM sync_records WHERE user_id = ? AND sync_epoch = ?')
    .bind(user.userId, user.syncEpoch)
    .first<{ max_seq: number }>();
  const d1MaxSeq = Number(maxSeqRow?.max_seq ?? 0);

  const doStateRes = await fetchSyncDo<{ safeHighWatermarkSeq: number; maxCommittedSeq: number }>(
    syncCoordinator,
    user.accountIdHash,
    '/sync/bootstrap',
    'POST',
    { d1MaxSeq, syncEpoch: user.syncEpoch },
  );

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
