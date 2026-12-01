import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeSafePullHighWatermark,
  evaluateDeviceSyncEligibility,
  evaluatePartialFailureRecovery,
  evaluateSyncConflict,
  filterSyncableMutations,
  filterValidOutboxMutations,
  getDefaultConflictPolicy,
  isPlaintextPayloadForbidden,
  isSyncEnabledForTier,
  paginateSyncRecordsStable,
  SYNC_PROTOCOL_LIMITS,
  validateEncryptedSyncEnvelope,
  validateSyncBatch,
  type AccountDeletionReceipt,
  type AccountSyncState,
  type EncryptedSyncEnvelope,
  type ServerSyncRecord,
  type SyncMutationEnvelope,
  type SyncReservationRecord,
} from './syncContracts';

// Valid 12-byte base64 IV ("123456789012" -> 16 base64 chars) and >= 17-byte base64 ciphertext
const VALID_IV_B64 = 'MTIzNDU2Nzg5MDEy';
const VALID_CT_B64 = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=';

function makeValidEnvelope(aad = 'v1:acct1:reflection:r1:epoch1'): EncryptedSyncEnvelope {
  return {
    version: 1,
    algorithm: 'AES-256-GCM',
    keyId: 'acct-key-001',
    keyVersion: 1,
    ivBase64: VALID_IV_B64,
    ciphertextBase64: VALID_CT_B64,
    aad,
  };
}

describe('Meridian Future Premium Sync Contracts (L0 Domain — Zero Account/DB Coupling)', () => {
  it('1. Guarantees free_local_only tier never syncs and premium_sync enforces sensitive opt-in boundaries', () => {
    assert.equal(isSyncEnabledForTier('free_local_only'), false);
    assert.equal(isSyncEnabledForTier('premium_sync'), true);

    const mutations: SyncMutationEnvelope[] = [
      {
        mutationId: 'm1',
        deviceId: 'dev-mac-1',
        entityType: 'goal',
        entityId: 'g1',
        op: 'upsert',
        baseVersion: 0,
        clientUpdatedAtMs: 1_000,
        payload: { title: 'Ship Meridian' },
      },
      {
        mutationId: 'm2',
        deviceId: 'dev-mac-1',
        entityType: 'reflection',
        entityId: 'r1',
        op: 'upsert',
        baseVersion: 0,
        clientUpdatedAtMs: 1_001,
        encryptedPayload: makeValidEnvelope(),
      },
      {
        mutationId: 'm3',
        deviceId: 'dev-mac-1',
        entityType: 'coach_conversation',
        entityId: 'c1',
        op: 'upsert',
        baseVersion: 0,
        clientUpdatedAtMs: 1_002,
        encryptedPayload: makeValidEnvelope('v1:acct1:coach_conversation:c1:epoch1'),
      },
    ];

    // Free users: 0 synced mutations
    assert.deepEqual(
      filterSyncableMutations(mutations, 'free_local_only', { syncReflections: true, syncCoachHistory: true }),
      [],
    );

    // Premium users with default opt-in (false): only core entities sync
    const defaultPremium = filterSyncableMutations(mutations, 'premium_sync', {
      syncReflections: false,
      syncCoachHistory: false,
    });
    assert.equal(defaultPremium.length, 1);
    assert.equal(defaultPremium[0].entityType, 'goal');

    // Premium users opting into reflections only
    const withReflections = filterSyncableMutations(mutations, 'premium_sync', {
      syncReflections: true,
      syncCoachHistory: false,
    });
    assert.equal(withReflections.length, 2);
  });

  it('2. Validates incremental sync batches, duplicate mutationIds, tombstone flags, and stale syncEpoch', () => {
    const badBatch = validateSyncBatch(
      {
        deviceId: 'dev-1',
        syncEpoch: 1,
        cursor: { serverSeq: 5, syncEpoch: 1, updatedAtIso: '2026-11-28T20:00:00.000Z' },
        mutations: [
          {
            mutationId: 'dup-1',
            deviceId: 'dev-1',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't1',
            op: 'delete',
            baseVersion: 2,
            clientUpdatedAtMs: 2_000,
            // missing tombstone: true!
          },
          {
            mutationId: 'dup-1',
            deviceId: 'dev-1',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't2',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: 2_001,
          },
        ],
      },
      { expectedSyncEpoch: 2 },
    );
    assert.equal(badBatch.valid, false);
    assert.ok(badBatch.errors.some((e) => e.includes('tombstone')));
    assert.ok(badBatch.errors.some((e) => e.includes('Duplicate')));
    assert.ok(badBatch.errors.some((e) => e.includes('STALE_SYNC_EPOCH')));
  });

  it('3. Detects version conflicts, enforces anti-resurrection on tombstones, and preserves manual merge / append-only', () => {
    const serverRec: ServerSyncRecord = {
      entityType: 'habit',
      entityId: 'h1',
      version: 3,
      serverSeq: 42,
      updatedAtMs: 5_000,
      payload: { name: 'Morning Walk' },
    };

    const staleClient: SyncMutationEnvelope = {
      mutationId: 'm-stale',
      deviceId: 'dev-phone',
      entityType: 'habit',
      entityId: 'h1',
      op: 'upsert',
      baseVersion: 2,
      clientUpdatedAtMs: 6_000,
      payload: { name: 'Morning Run' },
    };

    const lww = evaluateSyncConflict(staleClient, serverRec, 'last_write_wins');
    assert.equal(lww.conflict, true);
    assert.equal(lww.applyIncoming, true);
    assert.equal(lww.record?.winner, 'client');

    const serverWins = evaluateSyncConflict(staleClient, serverRec, 'server_wins');
    assert.equal(serverWins.conflict, true);
    assert.equal(serverWins.applyIncoming, false);
    assert.equal(serverWins.record?.winner, 'server');

    const manual = evaluateSyncConflict(staleClient, serverRec, 'manual_merge_required');
    assert.equal(manual.conflict, true);
    assert.equal(manual.applyIncoming, false);
    assert.equal(manual.record?.winner, 'manual');

    // Entity default policies: prose uses manual merge, XP ledger is append-only
    assert.equal(getDefaultConflictPolicy('reflection'), 'manual_merge_required');
    assert.equal(getDefaultConflictPolicy('coach_conversation'), 'manual_merge_required');
    assert.equal(getDefaultConflictPolicy('goal'), 'manual_merge_required');
    assert.equal(getDefaultConflictPolicy('xp_ledger_entry'), 'append_only_idempotent');

    // Anti-resurrection: stale upsert against tombstoned server record is rejected even under client_wins
    const tombstonedServer: ServerSyncRecord = {
      entityType: 'task',
      entityId: 't-del',
      version: 4,
      serverSeq: 50,
      updatedAtMs: 7_000,
      deletedAtMs: 7_000,
    };
    const staleResurrection: SyncMutationEnvelope = {
      mutationId: 'm-resurrect',
      deviceId: 'dev-old',
      entityType: 'task',
      entityId: 't-del',
      op: 'upsert',
      baseVersion: 2,
      clientUpdatedAtMs: 9_999,
      payload: { title: 'Ghost task' },
    };
    const antiRes = evaluateSyncConflict(staleResurrection, tombstonedServer, 'client_wins');
    assert.equal(antiRes.conflict, true);
    assert.equal(antiRes.applyIncoming, false);
    assert.equal(antiRes.record?.reason, 'tombstone_prevents_resurrection');

    // Append-only XP ledger entry is immutable once committed
    const xpConflict = evaluateSyncConflict(
      {
        mutationId: 'm-xp-dup',
        deviceId: 'dev-2',
        entityType: 'xp_ledger_entry',
        entityId: 'xp:habit:h1:2026-11-28',
        op: 'upsert',
        baseVersion: 0,
        clientUpdatedAtMs: 8_000,
        payload: { delta: 50 },
      },
      {
        entityType: 'xp_ledger_entry',
        entityId: 'xp:habit:h1:2026-11-28',
        version: 1,
        serverSeq: 51,
        updatedAtMs: 7_500,
        payload: { delta: 50 },
      },
      'client_wins',
    );
    assert.equal(xpConflict.applyIncoming, false);
    assert.equal(xpConflict.record?.reason, 'append_only_immutable');
  });

  it('4. Enforces Sync Epoch, Tombstone Expiration, Outbox Filtering, and Account Deletion Isolation', () => {
    const nowMs = Date.parse('2026-11-28T20:00:00.000Z');
    const activeAccount: AccountSyncState = {
      accountIdHash: 'acct-hash-1',
      status: 'active',
      currentSyncEpoch: 3,
      revokedDeviceIds: ['dev-stolen'],
    };

    // Stale epoch -> rejected, triggers clean re-sync & outbox discard
    const staleEpoch = evaluateDeviceSyncEligibility({
      account: activeAccount,
      deviceId: 'dev-mac',
      deviceSyncEpoch: 2,
      deviceLastSyncAtMs: nowMs - 10_000,
      nowMs,
    });
    assert.equal(staleEpoch.allowed, false);
    assert.equal(staleEpoch.code, 'STALE_SYNC_EPOCH');
    assert.equal(staleEpoch.requiresCleanResync, true);
    assert.equal(staleEpoch.mustDiscardOutbox, true);

    // Tombstone retention exceeded (> 90 days) -> clean re-sync, discard outbox
    const expiredTombstone = evaluateDeviceSyncEligibility({
      account: activeAccount,
      deviceId: 'dev-mac',
      deviceSyncEpoch: 3,
      deviceLastSyncAtMs: nowMs - (SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs + 60_000),
      nowMs,
    });
    assert.equal(expiredTombstone.allowed, false);
    assert.equal(expiredTombstone.code, 'TOMBSTONE_WINDOW_EXPIRED');
    assert.equal(expiredTombstone.requiresCleanResync, true);
    assert.equal(expiredTombstone.mustDiscardOutbox, true);

    // Revoked device -> rejected + wipe synced local data
    const revokedDev = evaluateDeviceSyncEligibility({
      account: activeAccount,
      deviceId: 'dev-stolen',
      deviceSyncEpoch: 3,
      deviceLastSyncAtMs: nowMs - 10_000,
      nowMs,
    });
    assert.equal(revokedDev.allowed, false);
    assert.equal(revokedDev.code, 'DEVICE_REVOKED');
    assert.equal(revokedDev.mustWipeSyncedLocalData, true);

    // Deleted account -> offline device cannot recreate account or push stale mutations
    const deletedAccount: AccountSyncState = {
      ...activeAccount,
      status: 'deleted',
      currentSyncEpoch: 4,
      deletedAtIso: '2026-11-28T19:00:00.000Z',
    };
    const deletedCheck = evaluateDeviceSyncEligibility({
      account: deletedAccount,
      deviceId: 'dev-mac',
      deviceSyncEpoch: 3,
      deviceLastSyncAtMs: nowMs - 10_000,
      nowMs,
    });
    assert.equal(deletedCheck.allowed, false);
    assert.equal(deletedCheck.code, 'ACCOUNT_DELETED');
    assert.equal(deletedCheck.mustDiscardOutbox, true);
    assert.equal(deletedCheck.mustWipeSyncedLocalData, true);

    // Outbox filtering rejects stale epochs and expired mutations
    const outboxResult = filterValidOutboxMutations(
      [
        {
          mutationId: 'ok-1',
          deviceId: 'dev-mac',
          syncEpoch: 3,
          entityType: 'task',
          entityId: 't1',
          op: 'upsert',
          baseVersion: 1,
          clientUpdatedAtMs: nowMs - 5_000,
        },
        {
          mutationId: 'old-epoch',
          deviceId: 'dev-mac',
          syncEpoch: 2,
          entityType: 'task',
          entityId: 't2',
          op: 'upsert',
          baseVersion: 1,
          clientUpdatedAtMs: nowMs - 5_000,
        },
        {
          mutationId: 'expired-mut',
          deviceId: 'dev-mac',
          syncEpoch: 3,
          entityType: 'task',
          entityId: 't3',
          op: 'upsert',
          baseVersion: 1,
          clientUpdatedAtMs: nowMs - (SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs + 1_000),
        },
      ],
      3,
      nowMs,
    );
    assert.deepEqual(
      outboxResult.accepted.map((m) => m.mutationId),
      ['ok-1'],
    );
    assert.equal(outboxResult.rejected.length, 2);
    assert.equal(outboxResult.rejected[0].reason, 'stale_epoch');
    assert.equal(outboxResult.rejected[1].reason, 'expired_outbox');

    // Deletion completion receipt contract shape
    const receipt: AccountDeletionReceipt = {
      accountIdHash: 'acct-hash-1',
      status: 'deleted',
      deletedAtIso: '2026-11-28T19:00:00.000Z',
      revocationCompletedAtIso: '2026-11-28T19:00:00.000Z',
      userDataDeletionRequestedAtIso: '2026-11-28T19:00:00.000Z',
      physicalD1DeletionCompletedAtIso: '2026-11-28T19:00:00.000Z',
      deletionState: 'completed_pending_backup',
      backupOrDelayedCleanupPending: true,
      localWorkspacePreserved: true,
      revokedSessionCount: 3,
      revokedDeviceCount: 2,
      invalidatedSyncEpoch: 3,
      deletedCloudSyncRecords: 140,
      deletedCloudApiKeys: 1,
      deletedIdempotencyRecords: 22,
      backupPurgeScheduledByIso: '2026-12-28T19:00:00.000Z',
    };
    assert.equal(receipt.status, 'deleted');
  });

  it('5. Handles D1/DO partial failure recovery, harmless sequence gaps, safe pull high-watermark, and stable pagination', () => {
    // Case A: D1 failure after sequence allocation -> harmless gap + safe retry with same mutationId
    const resAllocated: SyncReservationRecord = {
      mutationId: 'mut-gap-10',
      deviceId: 'dev-1',
      syncEpoch: 1,
      allocatedSeq: 10,
      phase: 'allocated',
      reservedAtMs: 1_000,
    };
    const d1Committed = new Set<string>(['mut-9', 'mut-11']);
    const d1FailRecovery = evaluatePartialFailureRecovery(resAllocated, d1Committed);
    assert.equal(d1FailRecovery.action, 'mark_harmless_gap_and_allow_retry');
    assert.equal(d1FailRecovery.nextPhase, 'rolled_back_gap');
    assert.equal(d1FailRecovery.clientShouldRetrySameMutationId, true);

    // Case B: DO crashed AFTER D1 committed -> idempotent confirmation, no duplicate write
    const resDoCrashAfterD1: SyncReservationRecord = {
      mutationId: 'mut-11',
      deviceId: 'dev-1',
      syncEpoch: 1,
      allocatedSeq: 11,
      phase: 'allocated',
      reservedAtMs: 1_010,
    };
    const doCrashRecovery = evaluatePartialFailureRecovery(resDoCrashAfterD1, d1Committed);
    assert.equal(doCrashRecovery.action, 'confirm_existing_d1_commit');
    assert.equal(doCrashRecovery.nextPhase, 'confirmed');
    assert.equal(doCrashRecovery.clientShouldRetrySameMutationId, false);

    // Case C: Safe pull high-watermark never advances past uncommitted in-flight sequence
    assert.equal(computeSafePullHighWatermark(12, [10]), 9);
    assert.equal(computeSafePullHighWatermark(12, []), 12);

    // Case D: Stable pagination with sequence gaps (seq 2 missing) + concurrent device writes arriving mid-pull
    const committedRecords: ServerSyncRecord[] = [
      { entityType: 'task', entityId: 't1', version: 1, serverSeq: 1, syncEpoch: 1, updatedAtMs: 100 },
      // seq 2 is a harmless gap from a rolled-back D1 write
      { entityType: 'task', entityId: 't3', version: 1, serverSeq: 3, syncEpoch: 1, updatedAtMs: 102 },
      { entityType: 'task', entityId: 't4', version: 1, serverSeq: 4, syncEpoch: 1, updatedAtMs: 103 },
    ];
    const page1 = paginateSyncRecordsStable(
      committedRecords,
      { deviceId: 'dev-2', syncEpoch: 1, afterServerSeq: 0, pageSize: 2 },
      4,
      '2026-11-28T20:00:00.000Z',
    );
    assert.deepEqual(
      page1.changes.map((c) => c.serverSeq),
      [1, 3],
    );
    assert.equal(page1.hasMore, true);
    assert.equal(page1.snapshotHighWatermarkSeq, 4);

    // Concurrent device writes seq 5 & 6 BEFORE dev-2 fetches page 2 (simulating interrupted pull + concurrent write)
    const withConcurrentWrites: ServerSyncRecord[] = [
      ...committedRecords,
      { entityType: 'task', entityId: 't5', version: 1, serverSeq: 5, syncEpoch: 1, updatedAtMs: 105 },
      { entityType: 'task', entityId: 't6', version: 1, serverSeq: 6, syncEpoch: 1, updatedAtMs: 106 },
    ];
    const page2 = paginateSyncRecordsStable(
      withConcurrentWrites,
      {
        deviceId: 'dev-2',
        syncEpoch: 1,
        afterServerSeq: page1.cursor.serverSeq,
        snapshotHighWatermarkSeq: page1.snapshotHighWatermarkSeq,
        pageSize: 2,
      },
      6,
      '2026-11-28T20:00:01.000Z',
    );
    // Page 2 finishes snapshot cleanly at seq 4 without duplicating seq 3 or mixing in seq 5/6
    assert.deepEqual(
      page2.changes.map((c) => c.serverSeq),
      [4],
    );
    assert.equal(page2.hasMore, false);

    // Subsequent incremental pull picks up seq 5 & 6 with zero skips or duplicates
    const nextPull = paginateSyncRecordsStable(
      withConcurrentWrites,
      { deviceId: 'dev-2', syncEpoch: 1, afterServerSeq: page2.cursor.serverSeq, pageSize: 10 },
      6,
      '2026-11-28T20:00:02.000Z',
    );
    assert.deepEqual(
      nextPull.changes.map((c) => c.serverSeq),
      [5, 6],
    );
  });

  it('6. Enforces client-side encryption envelope contracts and forbids plaintext sensitive entities', () => {
    assert.equal(isPlaintextPayloadForbidden('reflection'), true);
    assert.equal(isPlaintextPayloadForbidden('coach_conversation'), true);
    assert.equal(isPlaintextPayloadForbidden('task'), false);

    const validEnv = makeValidEnvelope('v1:acct1:reflection:r1:epoch1');
    assert.equal(validateEncryptedSyncEnvelope(validEnv, 'v1:acct1:reflection:r1:epoch1').valid, true);

    // Mismatched AAD rejected
    assert.equal(validateEncryptedSyncEnvelope(validEnv, 'v1:acct1:reflection:r2:epoch1').valid, false);

    // Wrong IV length (not 12 bytes) rejected
    const badIv: EncryptedSyncEnvelope = { ...validEnv, ivBase64: 'c2hvcnQ=' };
    const badIvRes = validateEncryptedSyncEnvelope(badIv);
    assert.equal(badIvRes.valid, false);
    assert.ok(badIvRes.errors.some((e) => e.includes('12 bytes')));

    // Plaintext reflection in sync batch rejected
    const plaintextReflectionBatch = validateSyncBatch({
      deviceId: 'dev-mac-1',
      syncEpoch: 1,
      cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: '2026-11-28T20:00:00.000Z' },
      mutations: [
        {
          mutationId: 'm-plain-ref',
          deviceId: 'dev-mac-1',
          syncEpoch: 1,
          entityType: 'reflection',
          entityId: 'r1',
          op: 'upsert',
          baseVersion: 0,
          clientUpdatedAtMs: 1_000,
          payload: { text: 'Should never be sent in plaintext!' },
        },
      ],
    });
    assert.equal(plaintextReflectionBatch.valid, false);
    assert.ok(plaintextReflectionBatch.errors.some((e) => e.includes('Plaintext payload is forbidden')));
  });
});
