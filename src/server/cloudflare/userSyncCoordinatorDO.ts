import {
  computeSafePullHighWatermark,
  evaluatePartialFailureRecovery,
  type SyncReservationRecord,
} from '../../domain/syncContracts';
import type { DurableObjectStateLike, MeridianWorkerEnv } from './types';

/**
 * Per-User Sync Coordinator Durable Object (L2 Server).
 *
 * Responsibilities (strictly minimal per PREMIUM_SYNC_ARCHITECTURE.md & CLOUDFLARE_COST_MODEL.md):
 * - Serializes concurrent per-user sync push batches via `blockConcurrencyWhile`.
 * - Allocates strictly monotonic `serverSeq` values per user account.
 * - Tracks in-flight sequence reservations to compute `safePullHighWatermark` (never advances
 *   pull cursors past uncommitted in-flight mutations) and supports partial-failure recovery.
 * - Maintains `currentSyncEpoch` and `revokedDeviceIds` for instant stale-epoch / revoked-device rejection.
 * - Completely wipes DO state via `storage.deleteAll()` on account deletion.
 *
 * NEVER invoked for Free Mode or ordinary local UI interactions.
 */

const STORAGE_KEY_SYNC_STATE = 'meridian_user_sync_state_v1';
const MAX_STORED_RESERVATIONS = 250;

export interface UserSyncCoordinatorState {
  syncEpoch: number;
  lastAllocatedSeq: number;
  maxCommittedSeq: number;
  accountStatus: 'active' | 'deletion_pending' | 'deleted';
  revokedDeviceIds: string[];
  reservations: SyncReservationRecord[];
  updatedAtMs: number;
}

function createInitialState(nowMs: number): UserSyncCoordinatorState {
  return {
    syncEpoch: 1,
    lastAllocatedSeq: 0,
    maxCommittedSeq: 0,
    accountStatus: 'active',
    revokedDeviceIds: [],
    reservations: [],
    updatedAtMs: nowMs,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export class UserSyncCoordinatorDO {
  private readonly state: DurableObjectStateLike;
  private readonly now: () => number;
  private cached: UserSyncCoordinatorState | null = null;

  constructor(state: DurableObjectStateLike, _env?: MeridianWorkerEnv, now: () => number = () => Date.now()) {
    this.state = state;
    this.now = now;
  }

  private async loadState(): Promise<UserSyncCoordinatorState> {
    if (this.cached) return this.cached;
    const stored = await this.state.storage.get<UserSyncCoordinatorState>(STORAGE_KEY_SYNC_STATE);
    this.cached = stored ?? createInitialState(this.now());
    return this.cached;
  }

  private async saveState(next: UserSyncCoordinatorState): Promise<void> {
    next.updatedAtMs = this.now();
    if (next.reservations.length > MAX_STORED_RESERVATIONS) {
      // Retain all in-flight allocated reservations + most recent confirmed/rolled-back ones
      const active = next.reservations.filter((r) => r.phase === 'allocated' || r.phase === 'd1_committed');
      const settled = next.reservations
        .filter((r) => r.phase === 'confirmed' || r.phase === 'rolled_back_gap')
        .slice(-(MAX_STORED_RESERVATIONS - active.length));
      next.reservations = [...settled, ...active];
    }
    this.cached = next;
    await this.state.storage.put(STORAGE_KEY_SYNC_STATE, next);
  }

  private computeWatermark(st: UserSyncCoordinatorState): number {
    const inFlight = st.reservations
      .filter((r) => r.phase === 'allocated' || r.phase === 'd1_committed')
      .map((r) => r.allocatedSeq);
    return computeSafePullHighWatermark(st.maxCommittedSeq, inFlight);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    return this.state.blockConcurrencyWhile(async () => {
      const st = await this.loadState();

      // GET /sync/state — read-only high-watermark & epoch snapshot (0 SQLite writes)
      if (pathname === '/sync/state' && method === 'GET') {
        return jsonResponse({
          syncEpoch: st.syncEpoch,
          lastAllocatedSeq: st.lastAllocatedSeq,
          maxCommittedSeq: st.maxCommittedSeq,
          safeHighWatermarkSeq: this.computeWatermark(st),
          accountStatus: st.accountStatus,
          revokedDeviceIds: st.revokedDeviceIds,
        });
      }

      // POST /sync/bootstrap — recover maxCommittedSeq/epoch from D1 after cold start if DO was empty
      if (pathname === '/sync/bootstrap' && method === 'POST') {
        const body = (await request.json()) as {
          d1MaxSeq?: number;
          syncEpoch?: number;
          revokedDeviceIds?: string[];
          accountStatus?: 'active' | 'deletion_pending' | 'deleted';
        };
        let dirty = false;
        if (typeof body.d1MaxSeq === 'number' && body.d1MaxSeq > st.lastAllocatedSeq) {
          st.lastAllocatedSeq = body.d1MaxSeq;
          st.maxCommittedSeq = Math.max(st.maxCommittedSeq, body.d1MaxSeq);
          dirty = true;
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
          accountStatus: st.accountStatus,
          revokedDeviceIds: st.revokedDeviceIds,
        });
      }

      // POST /sync/reserve — allocate strictly monotonic sequences for a push batch
      if (pathname === '/sync/reserve' && method === 'POST') {
        const body = (await request.json()) as {
          deviceId: string;
          syncEpoch: number;
          mutationIds: string[];
          d1MaxSeq?: number;
        };

        if (st.accountStatus !== 'active') {
          return jsonResponse({ allowed: false, code: 'ACCOUNT_DELETED', syncEpoch: st.syncEpoch }, 403);
        }
        if (st.revokedDeviceIds.includes(body.deviceId)) {
          return jsonResponse({ allowed: false, code: 'DEVICE_REVOKED', syncEpoch: st.syncEpoch }, 403);
        }
        if (typeof body.d1MaxSeq === 'number' && body.d1MaxSeq > st.lastAllocatedSeq) {
          st.lastAllocatedSeq = body.d1MaxSeq;
          st.maxCommittedSeq = Math.max(st.maxCommittedSeq, body.d1MaxSeq);
        }
        if (body.syncEpoch !== st.syncEpoch) {
          return jsonResponse({ allowed: false, code: 'STALE_SYNC_EPOCH', syncEpoch: st.syncEpoch }, 409);
        }

        const nowMs = this.now();
        const allocations: Array<{ mutationId: string; allocatedSeq: number }> = [];
        for (const mutationId of body.mutationIds) {
          const existing = st.reservations.find(
            (r) => r.mutationId === mutationId && r.phase === 'confirmed',
          );
          if (existing) {
            allocations.push({ mutationId, allocatedSeq: existing.allocatedSeq });
            continue;
          }
          st.lastAllocatedSeq += 1;
          const allocatedSeq = st.lastAllocatedSeq;
          st.reservations.push({
            mutationId,
            deviceId: body.deviceId,
            syncEpoch: st.syncEpoch,
            allocatedSeq,
            phase: 'allocated',
            reservedAtMs: nowMs,
          });
          allocations.push({ mutationId, allocatedSeq });
        }

        await this.saveState(st);
        return jsonResponse({
          allowed: true,
          syncEpoch: st.syncEpoch,
          allocations,
          safeHighWatermarkSeq: this.computeWatermark(st),
        });
      }

      // POST /sync/confirm — confirm D1 commit or mark rolled-back gaps
      if (pathname === '/sync/confirm' && method === 'POST') {
        const body = (await request.json()) as {
          committedMutationIds: string[];
          rolledBackMutationIds?: string[];
        };
        const committedSet = new Set(body.committedMutationIds ?? []);
        const rolledBackSet = new Set(body.rolledBackMutationIds ?? []);

        for (let i = 0; i < st.reservations.length; i += 1) {
          const res = st.reservations[i];
          if (committedSet.has(res.mutationId)) {
            st.reservations[i] = { ...res, phase: 'confirmed' };
            if (res.allocatedSeq > st.maxCommittedSeq) {
              st.maxCommittedSeq = res.allocatedSeq;
            }
          } else if (rolledBackSet.has(res.mutationId)) {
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
        const body = (await request.json()) as { d1CommittedMutationIds: string[] };
        const d1Set = new Set(body.d1CommittedMutationIds ?? []);
        const decisions: Array<{ mutationId: string; action: string; nextPhase: string }> = [];

        for (let i = 0; i < st.reservations.length; i += 1) {
          const res = st.reservations[i];
          if (res.phase === 'allocated' || res.phase === 'd1_committed') {
            const decision = evaluatePartialFailureRecovery(res, d1Set);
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
        }

        await this.saveState(st);
        return jsonResponse({
          decisions,
          maxCommittedSeq: st.maxCommittedSeq,
          safeHighWatermarkSeq: this.computeWatermark(st),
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
        await this.state.storage.deleteAll();
        this.cached = null;
        return jsonResponse({ wiped: true, invalidatedSyncEpoch: invalidatedEpoch });
      }

      return jsonResponse({ error: 'Not found' }, 404);
    });
  }
}
