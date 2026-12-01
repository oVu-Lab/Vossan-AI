import {
  computeSafePullHighWatermark,
  evaluatePartialFailureRecovery,
  type SyncReservationRecord,
} from '../../domain/syncContracts';
import type { DurableObjectStateLike, MeridianWorkerEnv } from './types';

/**
 * Per-User Sync Coordinator Durable Object (L2 Server).
 *
 * Concurrency & Atomicity Invariants:
 * 1. `blockConcurrencyWhile` serializes all state reads, sequence allocations, idempotency checks,
 *    and commits inside this DO without ever holding the concurrency barrier across external I/O.
 * 2. Monotonic Sequence Allocation: `lastAllocatedSeq` is strictly monotonic per `(user, syncEpoch)`.
 *    A batch reservation validates EVERY mutation BEFORE mutating `lastAllocatedSeq` or `reservations`
 *    (all-or-nothing batch reservation).
 * 3. Concurrent Duplicate Protection: If a `mutationId` is currently in-flight (`phase: 'allocated'`
 *    or `'d1_committed'`), a concurrent duplicate request is rejected with `409 MUTATION_IN_FLIGHT`
 *    (or `409 IDEMPOTENCY_PAYLOAD_MISMATCH` if payloadHash/operationType differs) instead of
 *    allocating a second sequence or double-applying to D1.
 * 4. Payload & Operation Binding: Confirmed reservations bind `(mutationId, operationType, payloadHash)`
 *    so reusing a `mutationId` with a different payload/operation fails closed with
 *    `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.
 * 5. Crash Consistency & Safe Pull High-Watermark:
 *    - `safePullHighWatermark` NEVER advances past an uncommitted/unreconciled in-flight reservation.
 *    - An `'allocated'` reservation is NEVER unilaterally marked `'rolled_back_gap'` without verifying
 *      against durable D1 `applied_mutations`!
 *    - When `alarm()` fires after `RESERVATION_IN_FLIGHT_TTL_MS` (60s), if `env.MERIDIAN_DB` and
 *      `userId` are available, it queries D1 OUTSIDE `blockConcurrencyWhile` and reconciles inside
 *      `blockConcurrencyWhile`. If D1 is unreachable or unbound, the reservation stays `'allocated'`
 *      so the next `pull` or `push` reconciles it authoritatively against D1 via `/sync/reconcile`.
 *
 * NEVER invoked for Free Mode or ordinary local UI interactions.
 */

const STORAGE_KEY_SYNC_STATE = 'meridian_user_sync_state_v1';
const MAX_STORED_RESERVATIONS = 250;
export const RESERVATION_IN_FLIGHT_TTL_MS = 60_000;

export interface ExtendedSyncReservationRecord extends SyncReservationRecord {
  operationType?: string;
  payloadHash?: string;
  entityType?: string;
  entityId?: string;
  resultingVersion?: number;
}

export interface UserSyncCoordinatorState {
  userId?: string;
  syncEpoch: number;
  lastAllocatedSeq: number;
  maxCommittedSeq: number;
  accountStatus: 'active' | 'deletion_pending' | 'deleted';
  revokedDeviceIds: string[];
  reservations: ExtendedSyncReservationRecord[];
  alarmScheduledAtMs: number;
  updatedAtMs: number;
}

export interface SyncReserveMutationInput {
  mutationId: string;
  operationType?: string;
  payloadHash?: string;
  entityType?: string;
  entityId?: string;
}

export interface SyncReserveAllocation {
  mutationId: string;
  allocatedSeq: number;
  status: 'allocated' | 'already_confirmed';
  resultingVersion?: number;
}

function createInitialState(nowMs: number): UserSyncCoordinatorState {
  return {
    syncEpoch: 1,
    lastAllocatedSeq: 0,
    maxCommittedSeq: 0,
    accountStatus: 'active',
    revokedDeviceIds: [],
    reservations: [],
    alarmScheduledAtMs: 0,
    updatedAtMs: nowMs,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function hasPayloadOrOpMismatch(
  existing: ExtendedSyncReservationRecord,
  incoming: SyncReserveMutationInput,
): boolean {
  if (
    existing.operationType &&
    incoming.operationType &&
    existing.operationType !== incoming.operationType
  ) {
    return true;
  }
  if (
    existing.payloadHash &&
    incoming.payloadHash &&
    existing.payloadHash !== incoming.payloadHash
  ) {
    return true;
  }
  if (existing.entityType && incoming.entityType && existing.entityType !== incoming.entityType) {
    return true;
  }
  if (existing.entityId && incoming.entityId && existing.entityId !== incoming.entityId) {
    return true;
  }
  return false;
}

export class UserSyncCoordinatorDO {
  private readonly state: DurableObjectStateLike;
  private readonly env?: MeridianWorkerEnv;
  private readonly now: () => number;
  private cached: UserSyncCoordinatorState | null = null;

  constructor(state: DurableObjectStateLike, env?: MeridianWorkerEnv, now: () => number = () => Date.now()) {
    this.state = state;
    this.env = env;
    this.now = now;
  }

  private async loadState(): Promise<UserSyncCoordinatorState> {
    if (this.cached) return this.cached;
    const stored = await this.state.storage.get<UserSyncCoordinatorState>(STORAGE_KEY_SYNC_STATE);
    if (stored) {
      if (typeof stored.alarmScheduledAtMs !== 'number') {
        stored.alarmScheduledAtMs = 0;
      }
      this.cached = stored;
    } else {
      this.cached = createInitialState(this.now());
    }
    return this.cached;
  }

  private getInFlightReservations(st: UserSyncCoordinatorState): ExtendedSyncReservationRecord[] {
    return st.reservations.filter((r) => r.phase === 'allocated' || r.phase === 'd1_committed');
  }

  private getStaleInFlightMutationIds(st: UserSyncCoordinatorState, nowMs: number): string[] {
    return this.getInFlightReservations(st)
      .filter((r) => nowMs - r.reservedAtMs >= RESERVATION_IN_FLIGHT_TTL_MS)
      .map((r) => r.mutationId);
  }

  private async syncAlarmSchedule(st: UserSyncCoordinatorState, nowMs: number): Promise<void> {
    const inFlight = this.getInFlightReservations(st);
    if (inFlight.length === 0) {
      if (st.alarmScheduledAtMs !== 0) {
        st.alarmScheduledAtMs = 0;
        await this.state.storage.deleteAlarm();
      }
      return;
    }
    const earliestReserved = Math.min(...inFlight.map((r) => r.reservedAtMs));
    const targetAlarmAtMs = Math.max(nowMs + 1_000, earliestReserved + RESERVATION_IN_FLIGHT_TTL_MS);
    if (st.alarmScheduledAtMs === 0 || targetAlarmAtMs < st.alarmScheduledAtMs) {
      st.alarmScheduledAtMs = targetAlarmAtMs;
      await this.state.storage.setAlarm(targetAlarmAtMs);
    }
  }

  private async saveState(next: UserSyncCoordinatorState, syncAlarm = true): Promise<void> {
    const nowMs = this.now();
    next.updatedAtMs = nowMs;
    if (next.reservations.length > MAX_STORED_RESERVATIONS) {
      const active = this.getInFlightReservations(next);
      const settled = next.reservations
        .filter((r) => r.phase === 'confirmed' || r.phase === 'rolled_back_gap')
        .slice(-Math.max(0, MAX_STORED_RESERVATIONS - active.length));
      next.reservations = [...settled, ...active];
    }
    if (syncAlarm) {
      await this.syncAlarmSchedule(next, nowMs);
    }
    this.cached = next;
    await this.state.storage.put(STORAGE_KEY_SYNC_STATE, next);
  }

  private computeWatermark(st: UserSyncCoordinatorState): number {
    const inFlight = this.getInFlightReservations(st).map((r) => r.allocatedSeq);
    return computeSafePullHighWatermark(st.maxCommittedSeq, inFlight);
  }

  private applyReconciliation(
    st: UserSyncCoordinatorState,
    targetMutationIds: ReadonlySet<string> | null,
    d1CommittedSet: ReadonlySet<string>,
  ): Array<{ mutationId: string; action: string; nextPhase: string }> {
    const decisions: Array<{ mutationId: string; action: string; nextPhase: string }> = [];
    for (let i = 0; i < st.reservations.length; i += 1) {
      const res = st.reservations[i];
      if (res.phase !== 'allocated' && res.phase !== 'd1_committed') continue;
      if (targetMutationIds !== null && !targetMutationIds.has(res.mutationId)) continue;

      const decision = evaluatePartialFailureRecovery(res, d1CommittedSet);
      st.reservations[i] = { ...res, phase: decision.nextPhase };
      if (decision.nextPhase === 'confirmed' && res.allocatedSeq > st.maxCommittedSeq) {
        st.maxCommittedSeq = res.allocatedSeq;
      }
      decisions.push({
        mutationId: res.mutationId,
        action: decision.action,
        nextPhase: decision.nextPhase,
      });
    }
    return decisions;
  }

  /**
   * Alarm handler for stale in-flight reservations.
   * NEVER unilaterally marks an `'allocated'` reservation as `'rolled_back_gap'` without D1 verification.
   * Queries D1 OUTSIDE `blockConcurrencyWhile` so no concurrency barrier is ever held across external I/O.
   */
  async alarm(): Promise<void> {
    const snapshot = await this.state.blockConcurrencyWhile(async () => {
      const st = await this.loadState();
      const nowMs = this.now();
      st.alarmScheduledAtMs = 0;
      const staleIds = this.getStaleInFlightMutationIds(st, nowMs);
      return { userId: st.userId, staleIds };
    });

    let d1CommittedIds: string[] | null = null;
    if (snapshot.staleIds.length > 0 && snapshot.userId && this.env?.MERIDIAN_DB) {
      try {
        const placeholders = snapshot.staleIds.map(() => '?').join(', ');
        const rows = await this.env.MERIDIAN_DB
          .prepare(
            `SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id IN (${placeholders})`,
          )
          .bind(snapshot.userId, ...snapshot.staleIds)
          .all<{ mutation_id: string }>();
        d1CommittedIds = rows.results.map((r) => r.mutation_id);
      } catch {
        // Transient D1 error: do NOT mark rolled_back_gap; leave allocated for next pull/alarm retry
        d1CommittedIds = null;
      }
    }

    await this.state.blockConcurrencyWhile(async () => {
      const st = await this.loadState();
      const nowMs = this.now();
      let dirty = false;

      if (d1CommittedIds !== null && snapshot.staleIds.length > 0) {
        const decisions = this.applyReconciliation(
          st,
          new Set(snapshot.staleIds),
          new Set(d1CommittedIds),
        );
        if (decisions.length > 0) dirty = true;
      }

      const remainingInFlight = this.getInFlightReservations(st);
      if (remainingInFlight.length > 0) {
        const nextCheckMs = nowMs + RESERVATION_IN_FLIGHT_TTL_MS;
        st.alarmScheduledAtMs = nextCheckMs;
        await this.state.storage.setAlarm(nextCheckMs);
        dirty = true;
      }

      if (dirty) {
        await this.saveState(st, false);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    return this.state.blockConcurrencyWhile(async () => {
      const st = await this.loadState();
      const nowMs = this.now();

      // GET /sync/state — read-only high-watermark & epoch snapshot (0 SQLite writes)
      if (pathname === '/sync/state' && method === 'GET') {
        return jsonResponse({
          syncEpoch: st.syncEpoch,
          lastAllocatedSeq: st.lastAllocatedSeq,
          maxCommittedSeq: st.maxCommittedSeq,
          safeHighWatermarkSeq: this.computeWatermark(st),
          staleInFlightMutationIds: this.getStaleInFlightMutationIds(st, nowMs),
          accountStatus: st.accountStatus,
          revokedDeviceIds: st.revokedDeviceIds,
        });
      }

      // POST /sync/bootstrap — recover maxCommittedSeq/epoch from D1 after cold start (0 writes if warm & clean)
      if (pathname === '/sync/bootstrap' && method === 'POST') {
        const body = (await request.json()) as {
          userId?: string;
          d1MaxSeq?: number;
          syncEpoch?: number;
          revokedDeviceIds?: string[];
          accountStatus?: 'active' | 'deletion_pending' | 'deleted';
        };
        let dirty = false;
        if (body.userId && st.userId !== body.userId) {
          st.userId = body.userId;
          dirty = true;
        }
        if (typeof body.d1MaxSeq === 'number') {
          if (body.d1MaxSeq > st.lastAllocatedSeq) {
            st.lastAllocatedSeq = body.d1MaxSeq;
            dirty = true;
          }
          if (body.d1MaxSeq > st.maxCommittedSeq) {
            st.maxCommittedSeq = body.d1MaxSeq;
            dirty = true;
          }
        }
        if (typeof body.syncEpoch === 'number' && body.syncEpoch > st.syncEpoch) {
          st.syncEpoch = body.syncEpoch;
          dirty = true;
        }
        if (Array.isArray(body.revokedDeviceIds)) {
          const merged = Array.from(new Set([...st.revokedDeviceIds, ...body.revokedDeviceIds]));
          if (merged.length !== st.revokedDeviceIds.length) {
            st.revokedDeviceIds = merged;
            dirty = true;
          }
        }
        if (body.accountStatus && body.accountStatus !== st.accountStatus) {
          st.accountStatus = body.accountStatus;
          dirty = true;
        }
        if (dirty) {
          await this.saveState(st);
        }
        return jsonResponse({
          syncEpoch: st.syncEpoch,
          maxCommittedSeq: st.maxCommittedSeq,
          safeHighWatermarkSeq: this.computeWatermark(st),
          staleInFlightMutationIds: this.getStaleInFlightMutationIds(st, nowMs),
          accountStatus: st.accountStatus,
          revokedDeviceIds: st.revokedDeviceIds,
        });
      }

      // POST /sync/reserve — atomic all-or-nothing monotonic sequence allocation with idempotency & in-flight guards
      if (pathname === '/sync/reserve' && method === 'POST') {
        const body = (await request.json()) as {
          userId?: string;
          deviceId: string;
          syncEpoch: number;
          mutationIds?: string[];
          mutations?: SyncReserveMutationInput[];
          d1MaxSeq?: number;
        };

        if (st.accountStatus !== 'active') {
          return jsonResponse({ allowed: false, code: 'ACCOUNT_DELETED', syncEpoch: st.syncEpoch }, 403);
        }
        if (st.revokedDeviceIds.includes(body.deviceId)) {
          return jsonResponse({ allowed: false, code: 'DEVICE_REVOKED', syncEpoch: st.syncEpoch }, 403);
        }
        if (body.userId && !st.userId) {
          st.userId = body.userId;
        }
        if (typeof body.d1MaxSeq === 'number') {
          if (body.d1MaxSeq > st.lastAllocatedSeq) st.lastAllocatedSeq = body.d1MaxSeq;
          if (body.d1MaxSeq > st.maxCommittedSeq) st.maxCommittedSeq = body.d1MaxSeq;
        }
        if (body.syncEpoch !== st.syncEpoch) {
          return jsonResponse({ allowed: false, code: 'STALE_SYNC_EPOCH', syncEpoch: st.syncEpoch }, 409);
        }

        const incomingList: SyncReserveMutationInput[] = Array.isArray(body.mutations)
          ? body.mutations
          : (body.mutationIds ?? []).map((mutationId) => ({ mutationId }));

        // Phase 1: Validate EVERY mutation in the batch before mutating any state (atomic batch invariant)
        const seenInBatch = new Set<string>();
        for (const item of incomingList) {
          if (!item.mutationId || seenInBatch.has(item.mutationId)) {
            return jsonResponse(
              {
                allowed: false,
                code: 'INVALID_SYNC_BATCH',
                message: `Duplicate or empty mutationId "${item.mutationId}" in reservation batch.`,
                syncEpoch: st.syncEpoch,
              },
              400,
            );
          }
          seenInBatch.add(item.mutationId);

          const existing = st.reservations.find(
            (r) => r.mutationId === item.mutationId && r.phase !== 'rolled_back_gap',
          );
          if (existing) {
            if (hasPayloadOrOpMismatch(existing, item)) {
              return jsonResponse(
                {
                  allowed: false,
                  code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
                  mutationId: item.mutationId,
                  message: `Mutation "${item.mutationId}" was already used with a different operation or payload.`,
                  syncEpoch: st.syncEpoch,
                },
                409,
              );
            }
            if (existing.phase === 'allocated' || existing.phase === 'd1_committed') {
              return jsonResponse(
                {
                  allowed: false,
                  code: 'MUTATION_IN_FLIGHT',
                  mutationId: item.mutationId,
                  retryable: true,
                  retryAfterMs: 1_000,
                  staleInFlightMutationIds: this.getStaleInFlightMutationIds(st, nowMs),
                  message: `Mutation "${item.mutationId}" is currently in progress. Retry briefly.`,
                  syncEpoch: st.syncEpoch,
                },
                409,
              );
            }
          }

          // Serialize concurrent in-flight writes targeting the same (entityType, entityId)
          // across different mutationIds so two devices cannot race through SELECT -> D1 batch.
          if (item.entityType && item.entityId) {
            const conflictingInFlight = st.reservations.find(
              (r) =>
                r.mutationId !== item.mutationId &&
                (r.phase === 'allocated' || r.phase === 'd1_committed') &&
                r.entityType === item.entityType &&
                r.entityId === item.entityId,
            );
            if (conflictingInFlight) {
              return jsonResponse(
                {
                  allowed: false,
                  code: 'MUTATION_IN_FLIGHT',
                  mutationId: item.mutationId,
                  retryable: true,
                  retryAfterMs: 1_000,
                  staleInFlightMutationIds: this.getStaleInFlightMutationIds(st, nowMs),
                  message: `Another mutation for "${item.entityType}:${item.entityId}" is currently in progress. Retry briefly.`,
                  syncEpoch: st.syncEpoch,
                },
                409,
              );
            }
          }
        }

        // Phase 2: Commit allocations atomically
        const allocations: SyncReserveAllocation[] = [];
        let mutatedState = false;

        for (const item of incomingList) {
          const existingConfirmed = st.reservations.find(
            (r) => r.mutationId === item.mutationId && r.phase === 'confirmed',
          );
          if (existingConfirmed) {
            allocations.push({
              mutationId: item.mutationId,
              allocatedSeq: existingConfirmed.allocatedSeq,
              status: 'already_confirmed',
              resultingVersion: existingConfirmed.resultingVersion,
            });
            continue;
          }

          st.lastAllocatedSeq += 1;
          const allocatedSeq = st.lastAllocatedSeq;
          st.reservations.push({
            mutationId: item.mutationId,
            deviceId: body.deviceId,
            syncEpoch: st.syncEpoch,
            allocatedSeq,
            phase: 'allocated',
            reservedAtMs: nowMs,
            operationType: item.operationType,
            payloadHash: item.payloadHash,
            entityType: item.entityType,
            entityId: item.entityId,
          });
          allocations.push({
            mutationId: item.mutationId,
            allocatedSeq,
            status: 'allocated',
          });
          mutatedState = true;
        }

        if (mutatedState) {
          await this.saveState(st);
        }
        return jsonResponse({
          allowed: true,
          syncEpoch: st.syncEpoch,
          allocations,
          safeHighWatermarkSeq: this.computeWatermark(st),
          staleInFlightMutationIds: this.getStaleInFlightMutationIds(st, nowMs),
        });
      }

      // POST /sync/confirm — confirm D1 commit or mark rolled-back gaps
      if (pathname === '/sync/confirm' && method === 'POST') {
        const body = (await request.json()) as {
          committedMutationIds?: string[];
          committedResults?: Array<{ mutationId: string; resultingVersion?: number }>;
          rolledBackMutationIds?: string[];
        };
        const committedSet = new Set(body.committedMutationIds ?? []);
        const versionByMutationId = new Map<string, number>();
        for (const item of body.committedResults ?? []) {
          committedSet.add(item.mutationId);
          if (typeof item.resultingVersion === 'number') {
            versionByMutationId.set(item.mutationId, item.resultingVersion);
          }
        }
        const rolledBackSet = new Set(body.rolledBackMutationIds ?? []);

        for (let i = 0; i < st.reservations.length; i += 1) {
          const res = st.reservations[i];
          if (committedSet.has(res.mutationId)) {
            st.reservations[i] = {
              ...res,
              phase: 'confirmed',
              resultingVersion: versionByMutationId.get(res.mutationId) ?? res.resultingVersion,
            };
            if (res.allocatedSeq > st.maxCommittedSeq) {
              st.maxCommittedSeq = res.allocatedSeq;
            }
          } else if (rolledBackSet.has(res.mutationId) && res.phase !== 'confirmed') {
            st.reservations[i] = { ...res, phase: 'rolled_back_gap' };
          }
        }

        await this.saveState(st);
        return jsonResponse({
          syncEpoch: st.syncEpoch,
          maxCommittedSeq: st.maxCommittedSeq,
          safeHighWatermarkSeq: this.computeWatermark(st),
        });
      }

      // POST /sync/reconcile — reconcile in-flight reservations against D1 committed set
      if (pathname === '/sync/reconcile' && method === 'POST') {
        const body = (await request.json()) as {
          d1CommittedMutationIds: string[];
          targetMutationIds?: string[];
        };
        const d1Set = new Set(body.d1CommittedMutationIds ?? []);
        const targetSet = Array.isArray(body.targetMutationIds) ? new Set(body.targetMutationIds) : null;
        const decisions = this.applyReconciliation(st, targetSet, d1Set);

        await this.saveState(st);
        return jsonResponse({
          decisions,
          maxCommittedSeq: st.maxCommittedSeq,
          safeHighWatermarkSeq: this.computeWatermark(st),
          staleInFlightMutationIds: this.getStaleInFlightMutationIds(st, nowMs),
        });
      }

      // POST /sync/revoke-device — immediately block a revoked device
      if (pathname === '/sync/revoke-device' && method === 'POST') {
        const body = (await request.json()) as { deviceId: string };
        if (body.deviceId && !st.revokedDeviceIds.includes(body.deviceId)) {
          st.revokedDeviceIds.push(body.deviceId);
          await this.saveState(st);
        }
        return jsonResponse({ revokedDeviceIds: st.revokedDeviceIds, syncEpoch: st.syncEpoch });
      }

      // POST /sync/bump-epoch — increment sync epoch (used for reset or account deletion)
      if (pathname === '/sync/bump-epoch' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          accountStatus?: 'active' | 'deletion_pending' | 'deleted';
        };
        st.syncEpoch += 1;
        if (body.accountStatus) {
          st.accountStatus = body.accountStatus;
        }
        await this.saveState(st);
        return jsonResponse({ syncEpoch: st.syncEpoch, accountStatus: st.accountStatus });
      }

      // POST /sync/wipe — clear all DO state on account deletion
      if (pathname === '/sync/wipe' && method === 'POST') {
        const invalidatedEpoch = st.syncEpoch;
        await this.state.storage.deleteAlarm();
        await this.state.storage.deleteAll();
        this.cached = null;
        return jsonResponse({ wiped: true, invalidatedSyncEpoch: invalidatedEpoch });
      }

      return jsonResponse({ error: 'Not found' }, 404);
    });
  }
}
