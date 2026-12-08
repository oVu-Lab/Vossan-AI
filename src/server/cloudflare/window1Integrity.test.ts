import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { SYNC_PROTOCOL_LIMITS } from '../../domain/syncContracts';
import type { DaySessionRecord, XPRewardRecord } from '../../domain/types';
import {
  buildRewardId,
  buildRewardIdempotencyKey,
  mergeCrossDeviceDaySessions,
  mergeCrossDeviceXpLedgers,
  reconcileCrossDeviceRewardRecord,
} from '../../domain/xpLedger';
import { LocalSqliteD1Database } from '../localD1Adapter';
import { applyVerifiedEntitlementEvent } from './authService';
import { GlobalQuotaCoordinatorDO } from './globalQuotaCoordinatorDO';
import { SessionCoordinatorDO } from './sessionCoordinatorDO';
import type {
  DurableObjectIdLike,
  DurableObjectNamespaceLike,
  DurableObjectStateLike,
  DurableObjectStorageLike,
  MeridianWorkerEnv,
  WorkersRateLimitBinding,
} from './types';
import {
  RESERVATION_IN_FLIGHT_TTL_MS,
  UserSyncCoordinatorDO,
} from './userSyncCoordinatorDO';
import { createProviderEligibilityDeclaration } from '../../domain/eligibility';
import { getLegalPolicyById, type TermsAcceptanceProof } from '../../domain/legalConsent';
import { createMeridianWorkerHandler } from './worker';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

/** Registration requires Terms acceptance; built from live policy metadata. */
const WINDOW1_TERMS_ACCEPTANCE: TermsAcceptanceProof = (() => {
  const termsPolicy = getLegalPolicyById('terms');
  if (!termsPolicy) throw new Error('Terms policy metadata unavailable');
  return {
    policyId: 'terms',
    policyVersion: termsPolicy.version,
    materialRevision: termsPolicy.materialRevision,
    accepted: true,
    acceptedAtIso: '2026-11-30T18:30:00.000Z',
  };
})();
const SYNTHETIC_DEFAULT_KEY = ['AI', 'za', 'SyServerDefaultKeyForTesting123456'].join('');
const SYNTHETIC_USER_KEY = ['AI', 'za', 'SyUserPrivateSessionKey9876543210'].join('');

class InstrumentedDOStorage implements DurableObjectStorageLike {
  readonly store = new Map<string, unknown>();
  alarmAtMs: number | null = null;
  reads = 0;
  writes = 0;
  alarmWrites = 0;

  async get<T = unknown>(key: string): Promise<T | undefined> {
    this.reads += 1;
    const v = this.store.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async put<T = unknown>(key: string, value: T): Promise<void> {
    this.writes += 1;
    this.store.set(key, structuredClone(value));
  }
  async delete(key: string): Promise<boolean> {
    this.writes += 1;
    return this.store.delete(key);
  }
  async deleteAll(): Promise<void> {
    this.writes += 1;
    this.store.clear();
    this.alarmAtMs = null;
  }
  async setAlarm(scheduledTime: number | Date): Promise<void> {
    this.alarmWrites += 1;
    this.alarmAtMs = typeof scheduledTime === 'number' ? scheduledTime : scheduledTime.getTime();
  }
  async deleteAlarm(): Promise<void> {
    this.alarmWrites += 1;
    this.alarmAtMs = null;
  }
}

function createInstrumentedDONamespace<
  T extends { fetch(req: Request): Promise<Response>; alarm?: () => Promise<void> },
>(factory: (state: DurableObjectStateLike) => T) {
  const instances = new Map<string, { instance: T; storage: InstrumentedDOStorage; rpcCount: number }>();

  const buildState = (id: DurableObjectIdLike, storage: InstrumentedDOStorage): DurableObjectStateLike => {
    let chain: Promise<unknown> = Promise.resolve();
    return {
      id,
      storage,
      blockConcurrencyWhile<R>(cb: () => Promise<R>): Promise<R> {
        const next = chain.then(cb, cb);
        chain = next.then(
          () => undefined,
          () => undefined,
        );
        return next;
      },
    };
  };

  const namespace: DurableObjectNamespaceLike = {
    idFromName(name: string): DurableObjectIdLike {
      return { toString: () => name };
    },
    get(id: DurableObjectIdLike) {
      const key = id.toString();
      let entry = instances.get(key);
      if (!entry) {
        const storage = new InstrumentedDOStorage();
        entry = { instance: factory(buildState(id, storage)), storage, rpcCount: 0 };
        instances.set(key, entry);
      }
      return {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          entry!.rpcCount += 1;
          return entry!.instance.fetch(input instanceof Request ? input : new Request(input, init));
        },
      };
    },
  };

  return { namespace, instances };
}

function createHarness(options?: {
  now?: () => number;
  fetchImpl?: typeof fetch;
  edgeLimitMax?: number;
  timeouts?: { generateTimeoutMs?: number };
}) {
  let currentNow = options?.now ? options.now() : Date.parse('2026-11-30T12:00:00.000Z');
  const nowFn = options?.now ?? (() => currentNow);
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(MIGRATIONS_DIR);

  const counts = new Map<string, number>();
  const edgeLimitMax = options?.edgeLimitMax ?? 500;
  const edgeLimiter: WorkersRateLimitBinding = {
    async limit({ key, delta = 1 }) {
      const next = (counts.get(key) ?? 0) + delta;
      counts.set(key, next);
      return { success: next <= edgeLimitMax };
    },
  };

  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'https://vossan.test',
    SESSION_ENCRYPTION_KEY: 'window1-test-encryption-key-32bytes',
    CSRF_SIGNING_SECRET: 'window1-test-csrf-secret-32bytes',
    GEMINI_API_KEY: SYNTHETIC_DEFAULT_KEY,
    OPERATOR_APPROVED_PROVIDERS: 'gemini',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    MERIDIAN_DB: db,
    EDGE_API_RATE_LIMITER: edgeLimiter,
    EDGE_AI_RATE_LIMITER: edgeLimiter,
    EDGE_AUTH_TEST_RATE_LIMITER: edgeLimiter,
  };

  const sessionDOs = createInstrumentedDONamespace((state) => new SessionCoordinatorDO(state, env, nowFn));
  const quotaDOs = createInstrumentedDONamespace((state) => new GlobalQuotaCoordinatorDO(state, env, nowFn));
  const syncDOs = createInstrumentedDONamespace((state) => new UserSyncCoordinatorDO(state, env, nowFn));
  env.SESSION_COORDINATOR = sessionDOs.namespace;
  env.GLOBAL_QUOTA_COORDINATOR = quotaDOs.namespace;
  env.USER_SYNC_COORDINATOR = syncDOs.namespace;

  const worker = createMeridianWorkerHandler({
    fetchImpl: options?.fetchImpl,
    now: nowFn,
    timeouts: options?.timeouts,
  });

  return {
    db,
    env,
    worker,
    sessionDOs,
    quotaDOs,
    syncDOs,
    advanceTime: (ms: number) => {
      currentNow += ms;
    },
    getNow: () => currentNow,
  };
}

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? '';
  return raw.split(';')[0] ?? '';
}

async function apiJson(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  pathname: string,
  opts?: { cookie?: string; body?: unknown; headers?: Record<string, string> },
) {
  const headers: Record<string, string> = {
    Origin: 'https://vossan.test',
    'X-Meridian-Requested-With': 'meridian-web',
    'X-Meridian-AI-Request': '1',
    ...(opts?.headers ?? {}),
  };
  if (opts?.cookie) headers.Cookie = opts.cookie;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`https://vossan.test${pathname}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json, cookie: extractCookie(res) };
}

describe('Window 1 — Worker, D1, Durable Objects, Idempotency & XP Ledger Integrity Suite', () => {
  /* ======================================================================== */
  /* 1. D1 Schema Constraints, Unique Keys, Foreign Keys, Rollback & Migration */
  /* ======================================================================== */

  it('D1-1: Enforces forward-compatible migration 0001 -> 0002 -> existing rows -> 0003 without data loss', () => {
    const db = new LocalSqliteD1Database(':memory:');
    const m1 = fs.readFileSync(path.join(MIGRATIONS_DIR, '0001_premium_initial_schema.sql'), 'utf8');
    const m2 = fs.readFileSync(path.join(MIGRATIONS_DIR, '0002_auth_recovery_and_verification.sql'), 'utf8');
    const m3 = fs.readFileSync(path.join(MIGRATIONS_DIR, '0003_window1_integrity_and_idempotency.sql'), 'utf8');

    db.raw.exec(m1);
    db.raw.exec(m2);

    // Seed pre-0003 production records
    const now = 1764500000000;
    db.raw
      .prepare(
        `INSERT INTO users (user_id, account_id_hash, email, password_hash, password_salt, display_name, handle, created_at_ms, updated_at_ms)
         VALUES ('u-pre', 'hash-pre', 'pre@example.com', 'ph', 'ps', 'Pre User', 'preuser', ?, ?)`,
      )
      .run(now, now);
    db.raw
      .prepare(
        `INSERT INTO applied_mutations (user_id, mutation_id, device_id, sync_epoch, server_seq, entity_type, entity_id, applied_at_ms)
         VALUES ('u-pre', 'mut-pre-1', 'dev-1', 1, 1, 'task', 't-1', ?)`,
      )
      .run(now);
    db.raw
      .prepare(
        `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, payload_json, updated_at_ms)
         VALUES ('u-pre', 'task', 't-1', 1, 1, 1, '{"title":"Existing"}', ?)`,
      )
      .run(now);

    // Apply additive migration 0003
    db.raw.exec(m3);

    // Verify existing records survived AND were backfilled cleanly
    const mut = db.raw
      .prepare('SELECT operation_type, payload_hash, resulting_version, expires_at_ms FROM applied_mutations WHERE mutation_id = ?')
      .get('mut-pre-1') as Record<string, unknown>;
    assert.equal(mut.operation_type, 'upsert');
    assert.equal(mut.resulting_version, 1);
    assert.equal(Number(mut.expires_at_ms), now + 7776000000);

    const ent = db.raw
      .prepare('SELECT subscription_status, has_premium_entitlement FROM premium_entitlements WHERE user_id = ?')
      .get('u-pre') as Record<string, unknown>;
    assert.equal(ent.subscription_status, 'preview_free');
    assert.equal(ent.has_premium_entitlement, 0);

    const meta = db.raw
      .prepare('SELECT current_sync_epoch, last_committed_seq FROM sync_metadata WHERE user_id = ?')
      .get('u-pre') as Record<string, unknown>;
    assert.equal(meta.current_sync_epoch, 1);
    assert.equal(meta.last_committed_seq, 1);

    db.close();
  });

  it('D1-2: Enforces schema CHECK constraints, UNIQUE sequence indexes, FOREIGN KEY cascades, and atomic transaction rollback', async () => {
    const { db, env, worker } = createHarness();

    const reg = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'fk@example.com', password: 'StrongPassword123!', displayName: 'FK User', deviceId: 'dev-fk', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    assert.equal(reg.res.status, 201);
    const userId = (reg.json.user as { userId: string }).userId;
    const accountIdHash = (reg.json.user as { accountIdHash: string }).accountIdHash;

    // 1. Foreign key violation rejected (non-existent user_id)
    assert.throws(() => {
      db.raw
        .prepare(
          `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, updated_at_ms)
           VALUES ('non-existent-user', 'task', 't-orphan', 1, 1, 1, 1000)`,
        )
        .run();
    }, /FOREIGN KEY/i);

    // 2. CHECK constraint rejects tampered XP amount > 500
    assert.throws(() => {
      db.raw
        .prepare(
          `INSERT INTO xp_ledger_entries (user_id, idempotency_key, record_id, source_type, source_entity_id, session_day_id, xp_amount, status, label, created_at_iso, server_seq, sync_epoch)
           VALUES (?, 'k1', 'r1', 'planner_task', 't1', '2026-11-30', 999, 'committed', 'Cheat', '2026-11-30T10:00:00.000Z', 1, 1)`,
        )
        .run(userId);
    }, /CHECK constraint/i);

    // 3. UNIQUE constraint on (user_id, sync_epoch, server_seq) prevents duplicate sequence commits
    db.raw
      .prepare(
        `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, updated_at_ms)
         VALUES (?, 'task', 't-a', 1, 10, 1, 1000)`,
      )
      .run(userId);
    assert.throws(() => {
      db.raw
        .prepare(
          `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, updated_at_ms)
           VALUES (?, 'task', 't-b', 1, 10, 1, 1000)`,
        )
        .run(userId);
    }, /UNIQUE constraint/i);

    // 4. Atomic db.batch() rollback leaves ZERO partial writes when statement 2 fails
    await assert.rejects(
      () =>
        db.batch([
          db
            .prepare(
              `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, updated_at_ms)
               VALUES (?, 'task', 't-rollback-check', 1, 11, 1, 1000)`,
            )
            .bind(userId),
          // Statement 2 intentionally collides on server_seq = 10
          db
            .prepare(
              `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, updated_at_ms)
               VALUES (?, 'task', 't-collide', 1, 10, 1, 1000)`,
            )
            .bind(userId),
        ]),
      /UNIQUE constraint/i,
    );
    const rolledBackRow = await db
      .prepare("SELECT entity_id FROM sync_records WHERE user_id = ? AND entity_id = 't-rollback-check'")
      .bind(userId)
      .first();
    assert.equal(rolledBackRow, null);

    // 5. Idempotent webhook replay on entitlement_events
    const evt = {
      eventId: 'evt-unique-001',
      provider: 'future-stripe',
      type: 'subscription_created' as const,
      accountIdHash,
      occurredAtIso: '2026-11-30T12:00:00.000Z',
      signatureVerified: true,
    };
    const e1 = await applyVerifiedEntitlementEvent(db, env, evt);
    const e2 = await applyVerifiedEntitlementEvent(db, env, evt);
    assert.equal(e1.hasPremiumEntitlement, true);
    assert.equal(e2.hasPremiumEntitlement, true);
    const evtCount = db.raw
      .prepare('SELECT COUNT(*) AS cnt FROM entitlement_events WHERE event_id = ?')
      .get('evt-unique-001') as { cnt: number };
    assert.equal(evtCount.cnt, 1);

    db.close();
  });

  /* ======================================================================== */
  /* 2. Durable Objects Concurrency, Sequence Allocation, Batch Atomicity & Alarm */
  /* ======================================================================== */

  it('DO-1: Serializes concurrent pushes with strictly monotonic unique sequences and blocks concurrent duplicate mutationIds', async () => {
    const { db, env, worker, syncDOs } = createHarness();
    const reg = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'conc@example.com', password: 'StrongPassword123!', displayName: 'Conc', deviceId: 'dev-c1', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const cookie = reg.cookie;
    const nowMs = Date.parse('2026-11-30T12:00:00.000Z');

    // Fire 5 concurrent distinct pushes simultaneously
    const pushes = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        apiJson(worker, env, 'POST', '/api/sync/push', {
          cookie,
          body: {
            deviceId: 'dev-c1',
            syncEpoch: 1,
            cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
            mutations: [
              {
                mutationId: `m-conc-${n}`,
                deviceId: 'dev-c1',
                syncEpoch: 1,
                entityType: 'task',
                entityId: `task-${n}`,
                op: 'upsert',
                baseVersion: 0,
                clientUpdatedAtMs: nowMs,
                payload: { id: `task-${n}`, title: `Task ${n}` },
              },
            ],
          },
        }),
      ),
    );

    const seqs: number[] = [];
    for (const p of pushes) {
      assert.equal(p.res.status, 200);
      const acc = p.json.accepted as Array<{ serverSeq: number }>;
      assert.equal(acc.length, 1);
      seqs.push(acc[0].serverSeq);
    }
    assert.deepEqual([...seqs].sort((a, b) => a - b), [1, 2, 3, 4, 5]);

    // Test atomic batch reservation directly on UserSyncCoordinatorDO:
    // If mutation 2 of a batch has a payload mismatch with an already-confirmed mutation,
    // mutation 1 MUST NOT allocate a sequence (all-or-nothing batch atomicity)
    const syncEntry = Array.from(syncDOs.instances.values())[0];
    const stateBefore = (await (
      await syncEntry.instance.fetch(new Request('https://sync.internal/sync/state'))
    ).json()) as { lastAllocatedSeq: number };

    const badBatchRes = await syncEntry.instance.fetch(
      new Request('https://sync.internal/sync/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: 'dev-c1',
          syncEpoch: 1,
          mutations: [
            { mutationId: 'm-new-atomic', operationType: 'upsert', payloadHash: 'hash-new', entityType: 'task', entityId: 't-new' },
            { mutationId: 'm-conc-1', operationType: 'delete', payloadHash: 'hash-DIFFERENT', entityType: 'task', entityId: 'task-1' },
          ],
        }),
      }),
    );
    assert.equal(badBatchRes.status, 409);
    const badBatchJson = (await badBatchRes.json()) as { code: string };
    assert.equal(badBatchJson.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');

    const stateAfter = (await (
      await syncEntry.instance.fetch(new Request('https://sync.internal/sync/state'))
    ).json()) as { lastAllocatedSeq: number };
    assert.equal(stateAfter.lastAllocatedSeq, stateBefore.lastAllocatedSeq);

    db.close();
  });

  it('DO-2: Blocks concurrent in-flight duplicate mutationId, protects safePullHighWatermark, and recovers via alarm & pull reconciliation', async () => {
    const { db, env, worker, syncDOs, advanceTime, getNow } = createHarness();
    const reg = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'interleave@example.com', password: 'StrongPassword123!', displayName: 'Inter', deviceId: 'dev-i1', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const cookie = reg.cookie;
    const accountIdHash = (reg.json.user as { accountIdHash: string }).accountIdHash;
    const syncStub = env.USER_SYNC_COORDINATOR!.get(env.USER_SYNC_COORDINATOR!.idFromName(accountIdHash));

    // Step 1: Request A reserves seq 1 (in-flight, not yet confirmed in D1)
    const resA = await syncStub.fetch('https://sync.internal/sync/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-i1',
        syncEpoch: 1,
        mutations: [{ mutationId: 'm-inflight-1', operationType: 'upsert', payloadHash: 'h1', entityType: 'task', entityId: 't-1' }],
      }),
    });
    assert.equal(resA.status, 200);

    // Step 2: Concurrent duplicate Request A' with same mutationId -> 409 MUTATION_IN_FLIGHT (0 new sequences!)
    const dupInFlight = await syncStub.fetch('https://sync.internal/sync/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-i1',
        syncEpoch: 1,
        mutations: [{ mutationId: 'm-inflight-1', operationType: 'upsert', payloadHash: 'h1', entityType: 'task', entityId: 't-1' }],
      }),
    });
    assert.equal(dupInFlight.status, 409);
    assert.equal(((await dupInFlight.json()) as { code: string }).code, 'MUTATION_IN_FLIGHT');

    // Step 3: Interleaved push B succeeds at seq 2 while seq 1 is still uncommitted -> safeHighWatermark stays at 0!
    const pushB = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-i1',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [
          {
            mutationId: 'm-committed-2',
            deviceId: 'dev-i1',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-2',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: getNow(),
            payload: { id: 't-2', title: 'Committed Task 2' },
          },
        ],
      },
    });
    assert.equal(pushB.res.status, 200);
    assert.equal((pushB.json.accepted as Array<{ serverSeq: number }>)[0].serverSeq, 2);

    const pullWhileBlocked = await apiJson(
      worker,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-i1&syncEpoch=1&afterServerSeq=0',
      { cookie },
    );
    assert.equal(pullWhileBlocked.res.status, 200);
    // Watermark cannot advance past uncommitted seq 1
    assert.equal(pullWhileBlocked.json.snapshotHighWatermarkSeq, 0);
    assert.equal((pullWhileBlocked.json.changes as unknown[]).length, 0);

    // Step 4: Advance past RESERVATION_IN_FLIGHT_TTL_MS (60s) -> pull auto-reconciles orphan seq 1 against D1!
    advanceTime(RESERVATION_IN_FLIGHT_TTL_MS + 5_000);
    const pullAfterReconcile = await apiJson(
      worker,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-i1&syncEpoch=1&afterServerSeq=0',
      { cookie },
    );
    assert.equal(pullAfterReconcile.res.status, 200);
    assert.equal(pullAfterReconcile.json.snapshotHighWatermarkSeq, 2);
    assert.equal((pullAfterReconcile.json.changes as unknown[]).length, 1);

    // Step 5: Verify UserSyncCoordinatorDO.alarm() reconciles stale uncommitted reservations against D1
    await syncStub.fetch('https://sync.internal/sync/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: (reg.json.user as { userId: string }).userId,
        deviceId: 'dev-i1',
        syncEpoch: 1,
        mutations: [{ mutationId: 'm-orphan-alarm', operationType: 'upsert', payloadHash: 'ha' }],
      }),
    });
    const syncEntry = Array.from(syncDOs.instances.values())[0];
    assert.ok(syncEntry.storage.alarmAtMs !== null);
    advanceTime(RESERVATION_IN_FLIGHT_TTL_MS + 1_000);
    await syncEntry.instance.alarm?.();
    const stateAfterAlarm = (await (
      await syncEntry.instance.fetch(new Request('https://sync.internal/sync/state'))
    ).json()) as { safeHighWatermarkSeq: number; staleInFlightMutationIds: string[] };
    assert.equal(stateAfterAlarm.staleInFlightMutationIds.length, 0);

    db.close();
  });

  /* ======================================================================== */
  /* 3. Idempotency: Sequential, Concurrent, Payload Mismatch, User Mismatch, Expired */
  /* ======================================================================== */

  it('IDEM-1: Enforces Sync idempotency (deterministic replay, payload mismatch, user isolation, expired replay rejection)', async () => {
    const { db, env, worker, getNow } = createHarness();
    const uA = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'idema@example.com', password: 'StrongPassword123!', displayName: 'UserA', deviceId: 'dev-a', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const uB = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'idemb@example.com', password: 'StrongPassword123!', displayName: 'UserB', deviceId: 'dev-b', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });

    const baseMutation = {
      mutationId: 'shared-mut-id-001',
      deviceId: 'dev-a',
      syncEpoch: 1,
      entityType: 'task',
      entityId: 't-idem-1',
      op: 'upsert',
      baseVersion: 0,
      clientUpdatedAtMs: getNow(),
      payload: { id: 't-idem-1', title: 'Original Task' },
    };

    // 1. Initial push succeeds
    const p1 = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: uA.cookie,
      body: { deviceId: 'dev-a', syncEpoch: 1, cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() }, mutations: [baseMutation] },
    });
    assert.equal(p1.res.status, 200);
    assert.equal((p1.json.accepted as Array<{ serverSeq: number }>)[0].serverSeq, 1);

    // 2. Sequential identical duplicate returns deterministic replayed metadata (0 new writes)
    const p2 = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: uA.cookie,
      body: { deviceId: 'dev-a', syncEpoch: 1, cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() }, mutations: [baseMutation] },
    });
    assert.equal(p2.res.status, 200);
    assert.deepEqual(p2.json.duplicateMutationIds, ['shared-mut-id-001']);
    assert.equal((p2.json.replayed as Array<{ serverSeq: number }>)[0].serverSeq, 1);

    // 3. Reusing same mutationId with DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_MISMATCH
    const mismatch = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: uA.cookie,
      body: {
        deviceId: 'dev-a',
        syncEpoch: 1,
        cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [{ ...baseMutation, payload: { id: 't-idem-1', title: 'Tampered Payload' } }],
      },
    });
    assert.equal(mismatch.res.status, 409);
    assert.equal(mismatch.json.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');

    // 4. User identity isolation: User B pushing same mutationId affects ONLY User B, never leaks/collides with User A
    const userBPush = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: uB.cookie,
      body: {
        deviceId: 'dev-b',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [{ ...baseMutation, deviceId: 'dev-b', payload: { id: 't-idem-1', title: 'User B Task' } }],
      },
    });
    assert.equal(userBPush.res.status, 200);
    assert.equal((userBPush.json.accepted as unknown[]).length, 1);

    // 5. Expired mutation (> 90 days old) cannot silently replay -> 409 EXPIRED_MUTATION_REPLAY
    const expiredPush = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: uA.cookie,
      body: {
        deviceId: 'dev-a',
        syncEpoch: 1,
        cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [
          {
            mutationId: 'm-expired-91d',
            deviceId: 'dev-a',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-old',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: getNow() - SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs - 60_000,
            payload: { id: 't-old', title: 'Ancient Task' },
          },
        ],
      },
    });
    assert.equal(expiredPush.res.status, 409);
    assert.equal(expiredPush.json.code, 'EXPIRED_MUTATION_REPLAY');

    db.close();
  });

  it('IDEM-2: Enforces /api/ai/generate concurrent in-flight lock, payload mismatch rejection, retry after failure, and BYOK 0 Global DO RPCs', async () => {
    let releaseUpstream!: () => void;
    let upstreamCalls = 0;
    let failNext = false;

    const { db, env, worker, quotaDOs } = createHarness({
      fetchImpl: async () => {
        upstreamCalls += 1;
        if (failNext) {
          failNext = false;
          return new Response('Upstream error', { status: 503 });
        }
        if (upstreamCalls === 1) {
          await new Promise<void>((resolve) => {
            releaseUpstream = resolve;
          });
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Deterministic AI result' }] } }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const eligibilityRes = await apiJson(worker, env, 'POST', '/api/ai/eligibility', {
      body: {
        providerDeclaration: createProviderEligibilityDeclaration({
          providerKey: 'gemini:google',
          providerHost: 'generativelanguage.googleapis.com',
          providerMinimumAgeKnown: true,
          providerMinimumAge: 18,
          verifiedByVossan: true,
        }),
      },
    });
    assert.equal(eligibilityRes.res.status, 200);
    const cookie = eligibilityRes.cookie;

    // Configure BYOK user key so GlobalQuotaCoordinatorDO receives 0 RPCs
    const saveKey = await apiJson(worker, env, 'POST', '/api/ai/config', {
      cookie,
      body: { provider: 'gemini', geminiApiKey: SYNTHETIC_USER_KEY },
    });
    assert.equal(saveKey.res.status, 200);

    // 1. Fire two concurrent requests with identical Idempotency-Key
    const req1Promise = apiJson(worker, env, 'POST', '/api/ai/generate', {
      cookie,
      headers: { 'Idempotency-Key': 'ai-idem-concurrent' },
      body: { capabilityId: 'short_summary', prompt: 'Summarize A', selectedModel: 'gemini-3.5-flash-lite' },
    });
    // Yield microtasks so req1 acquires in-flight idempotency lock
    await new Promise((r) => setTimeout(r, 10));

    const req2 = await apiJson(worker, env, 'POST', '/api/ai/generate', {
      cookie,
      headers: { 'Idempotency-Key': 'ai-idem-concurrent' },
      body: { capabilityId: 'short_summary', prompt: 'Summarize A', selectedModel: 'gemini-3.5-flash-lite' },
    });
    assert.equal(req2.res.status, 409);
    assert.equal(req2.json.code, 'IDEMPOTENCY_IN_FLIGHT');
    assert.equal(req2.json.retryable, true);

    releaseUpstream();
    const req1 = await req1Promise;
    assert.equal(req1.res.status, 200);
    assert.equal(upstreamCalls, 1);

    // 2. Reusing same Idempotency-Key with DIFFERENT prompt -> 409 IDEMPOTENCY_PAYLOAD_MISMATCH
    const mismatch = await apiJson(worker, env, 'POST', '/api/ai/generate', {
      cookie,
      headers: { 'Idempotency-Key': 'ai-idem-concurrent' },
      body: { capabilityId: 'short_summary', prompt: 'DIFFERENT PROMPT', selectedModel: 'gemini-3.5-flash-lite' },
    });
    assert.equal(mismatch.res.status, 409);
    assert.equal(mismatch.json.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');
    assert.equal(upstreamCalls, 1);

    // 3. Interrupted/failed upstream response clears in-flight lock so retry with same key succeeds
    failNext = true;
    const failedTry = await apiJson(worker, env, 'POST', '/api/ai/generate', {
      cookie,
      headers: { 'Idempotency-Key': 'ai-idem-retry-after-err' },
      body: { capabilityId: 'short_summary', prompt: 'Retry me', selectedModel: 'gemini-3.5-flash-lite' },
    });
    assert.notEqual(failedTry.res.status, 200);

    const retryOk = await apiJson(worker, env, 'POST', '/api/ai/generate', {
      cookie,
      headers: { 'Idempotency-Key': 'ai-idem-retry-after-err' },
      body: { capabilityId: 'short_summary', prompt: 'Retry me', selectedModel: 'gemini-3.5-flash-lite' },
    });
    assert.equal(retryOk.res.status, 200);

    // 4. Verify BYOK isolation: 0 GlobalQuotaCoordinatorDO instances created
    assert.equal(quotaDOs.instances.size, 0);

    db.close();
  });

  /* ======================================================================== */
  /* 4. XP Ledger Cross-Device Merge, Immutability & Offline Reconciliation   */
  /* ======================================================================== */

  it('XP-1: Enforces two-device commutative merge, offline reward reconciliation, duplicate rejection, and committed immutability', async () => {
    const makeReward = (overrides: Partial<XPRewardRecord> & { sourceType: XPRewardRecord['sourceType']; sourceEntityId: string }): XPRewardRecord => {
      const key = buildRewardIdempotencyKey(overrides.sourceType, overrides.sourceEntityId);
      return {
        id: buildRewardId(key),
        idempotencyKey: key,
        sourceType: overrides.sourceType,
        sourceEntityId: overrides.sourceEntityId,
        sessionDayId: overrides.sessionDayId ?? '2026-11-30',
        xpAmount: overrides.xpAmount ?? 25,
        status: overrides.status ?? 'committed',
        label: overrides.label ?? 'Reward',
        reversible: overrides.status === 'committed' ? false : true,
        createdAt: overrides.createdAt ?? '2026-11-30T08:00:00.000Z',
        updatedAt: overrides.updatedAt ?? '2026-11-30T08:00:00.000Z',
        committedAt: overrides.status === 'committed' ? (overrides.committedAt ?? '2026-11-30T23:59:00.000Z') : undefined,
        reversedAt: overrides.reversedAt,
      };
    };

    // Device A (offline): completed Task 1 (committed 25 XP) + Habit 1 (pending 20 XP)
    const devA: XPRewardRecord[] = [
      makeReward({ sourceType: 'planner_task', sourceEntityId: 't1', xpAmount: 25, status: 'committed' }),
      makeReward({ sourceType: 'habit_completion', sourceEntityId: 'h1:2026-11-30', xpAmount: 20, status: 'pending', updatedAt: '2026-11-30T09:00:00.000Z' }),
    ];

    // Device B (offline): same Task 1 (duplicate committed 25 XP + tampered pending attempt),
    // Habit 1 (already committed on Device B!), and offline Focus Session 1 (committed 30 XP)
    const devB: XPRewardRecord[] = [
      makeReward({ sourceType: 'planner_task', sourceEntityId: 't1', xpAmount: 25, status: 'committed', committedAt: '2026-11-30T23:59:59.000Z' }),
      makeReward({ sourceType: 'habit_completion', sourceEntityId: 'h1:2026-11-30', xpAmount: 20, status: 'committed', committedAt: '2026-11-30T23:59:00.000Z' }),
      makeReward({ sourceType: 'focus_session', sourceEntityId: 'f1', xpAmount: 30, status: 'committed' }),
    ];

    const mergeAB = mergeCrossDeviceXpLedgers(devA, devB);
    const mergeBA = mergeCrossDeviceXpLedgers(devB, devA);

    // Commutative & identical results with zero XP inflation or loss
    assert.equal(mergeAB.authoritativeCommittedXp, 75); // 25 + 20 + 30 (NOT 100!)
    assert.equal(mergeAB.authoritativePendingXp, 0);
    assert.equal(mergeBA.authoritativeCommittedXp, 75);
    assert.deepEqual(
      mergeAB.mergedLedger.map((r) => ({ k: r.idempotencyKey, xp: r.xpAmount, st: r.status })),
      mergeBA.mergedLedger.map((r) => ({ k: r.idempotencyKey, xp: r.xpAmount, st: r.status })),
    );

    // Idempotent retry: merging again changes nothing
    const mergeRetry = mergeCrossDeviceXpLedgers(mergeAB.mergedLedger, devB);
    assert.equal(mergeRetry.authoritativeCommittedXp, 75);
    assert.equal(mergeRetry.mergedLedger.length, 3);

    // Committed immutability: remote 'reversed' cannot alter a committed record; conflicting xpAmount is explicitly flagged
    const committedTask = mergeAB.mergedLedger.find((r) => r.sourceEntityId === 't1')!;
    const sameXpDowngrade = reconcileCrossDeviceRewardRecord(committedTask, {
      ...committedTask,
      status: 'reversed',
    });
    assert.equal(sameXpDowngrade.decision, 'kept_local_immutable');
    assert.equal(sameXpDowngrade.merged?.status, 'committed');
    assert.equal(sameXpDowngrade.merged?.xpAmount, 25);

    const inflatedDowngrade = reconcileCrossDeviceRewardRecord(committedTask, {
      ...committedTask,
      status: 'reversed',
      xpAmount: 500,
    });
    assert.equal(inflatedDowngrade.decision, 'conflict_detected');
    assert.deepEqual(inflatedDowngrade.conflict?.conflictingFields, ['xpAmount']);
    assert.equal(inflatedDowngrade.merged?.status, 'committed');
    assert.equal(inflatedDowngrade.merged?.xpAmount, 25);

    // Day session merge recomputes totals strictly from merged ledger
    const sessionsA: DaySessionRecord[] = [
      {
        dayId: '2026-11-30',
        timeZone: 'UTC',
        status: 'open',
        committedRewardCount: 1,
        committedXpTotal: 25,
        invalidatedRewardCount: 0,
        achievementsUnlocked: [],
        levelBefore: 1,
        levelAfter: 1,
        updatedAt: '2026-11-30T10:00:00.000Z',
      },
    ];
    const sessionsB: DaySessionRecord[] = [
      {
        dayId: '2026-11-30',
        timeZone: 'UTC',
        status: 'closed',
        committedRewardCount: 2,
        committedXpTotal: 50,
        invalidatedRewardCount: 0,
        achievementsUnlocked: ['first-focus'],
        levelBefore: 1,
        levelAfter: 2,
        closedAt: '2026-11-30T23:59:00.000Z',
        updatedAt: '2026-11-30T23:59:00.000Z',
      },
    ];
    const mergedSessions = mergeCrossDeviceDaySessions(sessionsA, sessionsB, mergeAB.mergedLedger);
    assert.equal(mergedSessions.length, 1);
    assert.equal(mergedSessions[0].status, 'closed');
    assert.equal(mergedSessions[0].committedRewardCount, 3);
    assert.equal(mergedSessions[0].committedXpTotal, 75);

    // Server-side append-only enforcement: DELETE on xp_ledger_entry is rejected
    const { db, env, worker, getNow } = createHarness();
    const reg = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'xpl@example.com', password: 'StrongPassword123!', displayName: 'XPL', deviceId: 'dev-xp', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const delXp = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: reg.cookie,
      body: {
        deviceId: 'dev-xp',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [
          {
            mutationId: 'm-del-xp',
            deviceId: 'dev-xp',
            syncEpoch: 1,
            entityType: 'xp_ledger_entry',
            entityId: 'planner_task:t1',
            op: 'delete',
            tombstone: true,
            baseVersion: 1,
            clientUpdatedAtMs: getNow(),
          },
        ],
      },
    });
    assert.equal(delXp.res.status, 200);
    assert.equal((delXp.json.accepted as unknown[]).length, 0);
    assert.equal((delXp.json.conflicts as Array<{ conflict: { reason: string } }>)[0].conflict.reason, 'append_only_immutable');

    db.close();
  });

  /* ======================================================================== */
  /* 5. Final Integrity Audit Regression Tests (DO/D1 Crash, Post-GC Replay, XP Conflicts) */
  /* ======================================================================== */

  it('AUDIT-1: D1 commit succeeds then Worker crashes before DO confirm -> alarm & pull reconcile against D1 without hiding or skipping seq', async () => {
    const { db, env, worker, syncDOs, advanceTime, getNow } = createHarness();

    const regA = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'crash@example.com', password: 'StrongPassword123!', displayName: 'Crash', deviceId: 'dev-a', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const loginB = await apiJson(worker, env, 'POST', '/api/auth/login', {
      body: { email: 'crash@example.com', password: 'StrongPassword123!', deviceId: 'dev-b' },
    });
    const userId = (regA.json.user as { userId: string }).userId;
    const accountIdHash = (regA.json.user as { accountIdHash: string }).accountIdHash;
    const syncStub = env.USER_SYNC_COORDINATOR!.get(env.USER_SYNC_COORDINATOR!.idFromName(accountIdHash));

    // Step 1: DO reserves seq=1 (m-crash-committed) and seq=2 (m-crash-uncommitted)
    const reserveRes = await syncStub.fetch('https://sync.internal/sync/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        deviceId: 'dev-a',
        syncEpoch: 1,
        mutations: [
          { mutationId: 'm-crash-committed', operationType: 'upsert', payloadHash: 'h-c1', entityType: 'task', entityId: 't-crash-1' },
          { mutationId: 'm-crash-uncommitted', operationType: 'upsert', payloadHash: 'h-u2', entityType: 'task', entityId: 't-crash-2' },
        ],
      }),
    });
    assert.equal(reserveRes.status, 200);

    // Step 2: Worker commits ONLY m-crash-committed (seq=1) to D1, then CRASHES before calling /sync/confirm
    const now = getNow();
    await db.batch([
      db
        .prepare(
          `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, payload_json, updated_at_ms)
           VALUES (?, 'task', 't-crash-1', 1, 1, 1, '{"id":"t-crash-1","title":"Committed Before Crash"}', ?)`,
        )
        .bind(userId, now),
      db
        .prepare(
          `INSERT INTO applied_mutations (user_id, mutation_id, device_id, sync_epoch, server_seq, entity_type, entity_id, applied_at_ms, operation_type, payload_hash, resulting_version, expires_at_ms)
           VALUES (?, 'm-crash-committed', 'dev-a', 1, 1, 'task', 't-crash-1', ?, 'upsert', 'h-c1', 1, ?)`,
        )
        .bind(userId, now, now + SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs),
    ]);

    // Before stale TTL, Device B pull MUST NOT skip seq=1 (safeHighWatermark stays 0)
    const earlyPull = await apiJson(
      worker,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-b&syncEpoch=1&afterServerSeq=0',
      { cookie: loginB.cookie },
    );
    assert.equal(earlyPull.res.status, 200);
    assert.equal(earlyPull.json.snapshotHighWatermarkSeq, 0);
    assert.equal((earlyPull.json.changes as unknown[]).length, 0);

    // Step 3: Advance 10 minutes past stale TTL and run DO alarm()
    advanceTime(10 * 60_000);
    const syncEntry = Array.from(syncDOs.instances.values())[0];
    await syncEntry.instance.alarm?.();

    // Verify alarm reconciled m-crash-committed -> 'confirmed' (NOT 'rolled_back_gap') and m-crash-uncommitted -> 'rolled_back_gap'
    const stateAfterAlarm = (await (
      await syncEntry.instance.fetch(new Request('https://sync.internal/sync/state'))
    ).json()) as { maxCommittedSeq: number; safeHighWatermarkSeq: number; staleInFlightMutationIds: string[] };
    assert.equal(stateAfterAlarm.maxCommittedSeq, 1);
    assert.equal(stateAfterAlarm.safeHighWatermarkSeq, 1);
    assert.equal(stateAfterAlarm.staleInFlightMutationIds.length, 0);

    // Step 4: Device B pulls and receives the D1-committed mutation at seq=1 (never hidden or skipped!)
    const pullAfterAlarm = await apiJson(
      worker,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-b&syncEpoch=1&afterServerSeq=0',
      { cookie: loginB.cookie },
    );
    assert.equal(pullAfterAlarm.res.status, 200);
    assert.equal(pullAfterAlarm.json.snapshotHighWatermarkSeq, 1);
    const changes = pullAfterAlarm.json.changes as Array<{ entityId: string; serverSeq: number }>;
    assert.equal(changes.length, 1);
    assert.equal(changes[0].entityId, 't-crash-1');
    assert.equal(changes[0].serverSeq, 1);

    // Step 5: Fallback when DO has NO D1 binding during alarm() -> stays allocated, pull reconciles against D1
    const noDbSyncDOs = createInstrumentedDONamespace((state) => new UserSyncCoordinatorDO(state, undefined, () => getNow()));
    const noDbStub = noDbSyncDOs.namespace.get(noDbSyncDOs.namespace.idFromName(accountIdHash));
    await noDbStub.fetch('https://sync.internal/sync/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        deviceId: 'dev-a',
        syncEpoch: 1,
        d1MaxSeq: 1,
        mutations: [{ mutationId: 'm-crash-no-db-alarm', operationType: 'upsert', payloadHash: 'h-3', entityType: 'task', entityId: 't-crash-3' }],
      }),
    });
    const t2 = getNow();
    await db.batch([
      db
        .prepare(
          `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, payload_json, updated_at_ms)
           VALUES (?, 'task', 't-crash-3', 1, 2, 1, '{"id":"t-crash-3","title":"Recovered Via Pull"}', ?)`,
        )
        .bind(userId, t2),
      db
        .prepare(
          `INSERT INTO applied_mutations (user_id, mutation_id, device_id, sync_epoch, server_seq, entity_type, entity_id, applied_at_ms, operation_type, payload_hash, resulting_version, expires_at_ms)
           VALUES (?, 'm-crash-no-db-alarm', 'dev-a', 1, 2, 'task', 't-crash-3', ?, 'upsert', 'h-3', 1, ?)`,
        )
        .bind(userId, t2, t2 + SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs),
    ]);
    advanceTime(10 * 60_000);
    const noDbEntry = Array.from(noDbSyncDOs.instances.values())[0];
    await noDbEntry.instance.alarm?.();
    const noDbState = (await (
      await noDbEntry.instance.fetch(new Request('https://sync.internal/sync/state'))
    ).json()) as { staleInFlightMutationIds: string[] };
    assert.deepEqual(noDbState.staleInFlightMutationIds, ['m-crash-no-db-alarm']);

    const envWithNoDbDo: MeridianWorkerEnv = { ...env, USER_SYNC_COORDINATOR: noDbSyncDOs.namespace };
    const pullRecovered = await apiJson(
      worker,
      envWithNoDbDo,
      'GET',
      '/api/sync/pull?deviceId=dev-b&syncEpoch=1&afterServerSeq=1',
      { cookie: loginB.cookie },
    );
    assert.equal(pullRecovered.res.status, 200);
    assert.equal(pullRecovered.json.snapshotHighWatermarkSeq, 2);
    const recChanges = pullRecovered.json.changes as Array<{ entityId: string; serverSeq: number }>;
    assert.equal(recChanges.length, 1);
    assert.equal(recChanges[0].entityId, 't-crash-3');

    db.close();
  });

  it('AUDIT-2: Prevents expired mutation replay before GC, after GC (even with forged timestamp), after epoch bump, and across repeated attempts', async () => {
    const { db, env, worker, advanceTime, getNow } = createHarness();

    const regA = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'replay@example.com', password: 'StrongPassword123!', displayName: 'Replay', deviceId: 'dev-a', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const loginB = await apiJson(worker, env, 'POST', '/api/auth/login', {
      body: { email: 'replay@example.com', password: 'StrongPassword123!', deviceId: 'dev-b' },
    });
    const userId = (regA.json.user as { userId: string }).userId;
    const t0 = getNow();

    const origMutation = {
      mutationId: 'm-90d-lifecycle',
      deviceId: 'dev-a',
      syncEpoch: 1,
      entityType: 'task',
      entityId: 't-life-1',
      op: 'upsert',
      baseVersion: 0,
      clientUpdatedAtMs: t0,
      payload: { id: 't-life-1', title: 'Initial Task' },
    };

    // Initial push at T0
    const p0 = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: { deviceId: 'dev-a', syncEpoch: 1, cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(t0).toISOString() }, mutations: [origMutation] },
    });
    assert.equal(p0.res.status, 200);

    // 1. Replay BEFORE expiration (T0 + 1 day) -> 200 deterministic replay
    advanceTime(24 * 60 * 60 * 1000);
    const beforeExpiry = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: { deviceId: 'dev-a', syncEpoch: 1, cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() }, mutations: [origMutation] },
    });
    assert.equal(beforeExpiry.res.status, 200);
    assert.deepEqual(beforeExpiry.json.duplicateMutationIds, ['m-90d-lifecycle']);

    // Keep Device A & B active across 90 days via periodic logins/pulls
    for (let step = 0; step < 3; step += 1) {
      advanceTime(30 * 24 * 60 * 60 * 1000);
      const reA = await apiJson(worker, env, 'POST', '/api/auth/login', {
        body: { email: 'replay@example.com', password: 'StrongPassword123!', deviceId: 'dev-a' },
      });
      const reB = await apiJson(worker, env, 'POST', '/api/auth/login', {
        body: { email: 'replay@example.com', password: 'StrongPassword123!', deviceId: 'dev-b' },
      });
      regA.cookie = reA.cookie;
      loginB.cookie = reB.cookie;
      if (step < 2) {
        await apiJson(worker, env, 'GET', '/api/sync/pull?deviceId=dev-a&syncEpoch=1&afterServerSeq=1', { cookie: regA.cookie });
        await apiJson(worker, env, 'GET', '/api/sync/pull?deviceId=dev-b&syncEpoch=1&afterServerSeq=1', { cookie: loginB.cookie });
      }
    }

    // Verify applied_mutations row still exists before GC
    const appliedBeforeGc = await db
      .prepare('SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id = ?')
      .bind(userId, 'm-90d-lifecycle')
      .first();
    assert.ok(appliedBeforeGc !== null);

    // 2. Replay AFTER expiration but BEFORE GC (even with forged fresh clientUpdatedAtMs = nowMs!) -> 409 EXPIRED_MUTATION_REPLAY
    const afterExpiryBeforeGc = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-a',
        syncEpoch: 1,
        cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [{ ...origMutation, clientUpdatedAtMs: getNow() }],
      },
    });
    assert.equal(afterExpiryBeforeGc.res.status, 409);
    assert.equal(afterExpiryBeforeGc.json.code, 'EXPIRED_MUTATION_REPLAY');

    // 3. Trigger hourly GC via Device B pull -> applied_mutations deleted AND compact tombstone created atomically
    const gcPull = await apiJson(
      worker,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-b&syncEpoch=1&afterServerSeq=1',
      { cookie: loginB.cookie },
    );
    assert.equal(gcPull.res.status, 200);
    const appliedAfterGc = await db
      .prepare('SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id = ?')
      .bind(userId, 'm-90d-lifecycle')
      .first();
    assert.equal(appliedAfterGc, null);
    const tombstoneAfterGc = await db
      .prepare('SELECT mutation_id FROM expired_mutation_tombstones WHERE user_id = ? AND mutation_id = ?')
      .bind(userId, 'm-90d-lifecycle')
      .first();
    assert.ok(tombstoneAfterGc !== null);

    // 4. Replay AFTER GC with forged fresh clientUpdatedAtMs -> repeated 409 EXPIRED_MUTATION_REPLAY (NEVER accepted as new!)
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const postGcReplay = await apiJson(worker, env, 'POST', '/api/sync/push', {
        cookie: regA.cookie,
        body: {
          deviceId: 'dev-a',
          syncEpoch: 1,
          cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
          mutations: [{ ...origMutation, clientUpdatedAtMs: getNow() }],
        },
      });
      assert.equal(postGcReplay.res.status, 409);
      assert.equal(postGcReplay.json.code, 'EXPIRED_MUTATION_REPLAY');
    }

    // Reject forged clientUpdatedAtMs = 0
    const zeroTs = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-a',
        syncEpoch: 1,
        cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [{ ...origMutation, clientUpdatedAtMs: 0 }],
      },
    });
    assert.equal(zeroTs.res.status, 400);

    // 5. Replay AFTER a full sync epoch change (1 -> 2)
    await db.prepare('UPDATE users SET current_sync_epoch = 2 WHERE user_id = ?').bind(userId).run();
    const staleEpochReplay = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-a',
        syncEpoch: 1,
        cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [{ ...origMutation, syncEpoch: 1, clientUpdatedAtMs: getNow() }],
      },
    });
    assert.equal(staleEpochReplay.res.status, 409);
    assert.equal(staleEpochReplay.json.code, 'STALE_SYNC_EPOCH');

    // Even if client bumps syncEpoch to 2 and tries to reuse old mutationId -> STILL 409 EXPIRED_MUTATION_REPLAY
    const crossEpochReuse = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-a',
        syncEpoch: 2,
        cursor: { serverSeq: 0, syncEpoch: 2, updatedAtIso: new Date(getNow()).toISOString() },
        mutations: [{ ...origMutation, syncEpoch: 2, clientUpdatedAtMs: getNow() }],
      },
    });
    assert.equal(crossEpochReuse.res.status, 409);
    assert.equal(crossEpochReuse.json.code, 'EXPIRED_MUTATION_REPLAY');

    db.close();
  });

  it('AUDIT-3: Detects cross-device XP identity conflicts explicitly and preserves commutativity, associativity, idempotency, and zero inflation', () => {
    const key = buildRewardIdempotencyKey('planner_task', 'task-conflict-1');
    const makeRec = (overrides: Partial<XPRewardRecord>): XPRewardRecord => ({
      id: buildRewardId(key),
      idempotencyKey: key,
      sourceType: 'planner_task',
      sourceEntityId: 'task-conflict-1',
      sessionDayId: '2026-11-30',
      xpAmount: 25,
      status: 'committed',
      label: 'Ship Audit',
      reversible: false,
      createdAt: '2026-11-30T08:00:00.000Z',
      updatedAt: '2026-11-30T08:00:00.000Z',
      committedAt: '2026-11-30T23:00:00.000Z',
      ...overrides,
    });

    const devA = [makeRec({ xpAmount: 25, committedAt: '2026-11-30T23:10:00.000Z' })];
    const devB = [makeRec({ xpAmount: 100, committedAt: '2026-11-30T22:00:00.000Z' })];
    const devC = [makeRec({ xpAmount: 50, sessionDayId: '2026-11-29', committedAt: '2026-11-29T23:00:00.000Z' })];

    // 1. Explicit conflict detection (NOT silently resolved by timestamp)
    const ab = mergeCrossDeviceXpLedgers(devA, devB);
    const ba = mergeCrossDeviceXpLedgers(devB, devA);
    assert.equal(ab.conflictCount, 1);
    assert.equal(ba.conflictCount, 1);
    assert.deepEqual(ab.conflicts[0].conflictingFields, ['xpAmount']);

    // 2. Commutativity & No Inflation: merge(A, B) === merge(B, A), 25 XP wins over inflated 100 XP
    assert.equal(ab.authoritativeCommittedXp, 25);
    assert.equal(ba.authoritativeCommittedXp, 25);
    assert.deepEqual(ab.mergedLedger, ba.mergedLedger);

    // 3. Associativity across 3 conflicting devices: merge(merge(A, B), C) === merge(A, merge(B, C))
    const abThenC = mergeCrossDeviceXpLedgers(ab.mergedLedger, devC);
    const bc = mergeCrossDeviceXpLedgers(devB, devC);
    const aThenBc = mergeCrossDeviceXpLedgers(devA, bc.mergedLedger);
    assert.deepEqual(abThenC.mergedLedger, aThenBc.mergedLedger);
    assert.equal(abThenC.authoritativeCommittedXp, 25);
    assert.equal(aThenBc.authoritativeCommittedXp, 25);

    // 4. Idempotency: merge(M, M) === M
    const idem = mergeCrossDeviceXpLedgers(abThenC.mergedLedger, abThenC.mergedLedger);
    assert.deepEqual(idem.mergedLedger, abThenC.mergedLedger);
    assert.equal(idem.conflictCount, 0);

    // 5. No silent loss of committed rewards: committed 25 XP beats conflicting pending 100 XP in BOTH directions
    const pendingInflated = [makeRec({ xpAmount: 100, status: 'pending', committedAt: undefined, reversible: true })];
    const m1 = mergeCrossDeviceXpLedgers(devA, pendingInflated);
    const m2 = mergeCrossDeviceXpLedgers(pendingInflated, devA);
    assert.equal(m1.conflictCount, 1);
    assert.equal(m2.conflictCount, 1);
    assert.equal(m1.authoritativeCommittedXp, 25);
    assert.equal(m2.authoritativeCommittedXp, 25);
    assert.deepEqual(m1.mergedLedger, m2.mergedLedger);

    // 6. Forged mismatched idempotencyKey (sourceType/sourceEntityId != idempotencyKey) is rejected
    const forged = makeRec({
      sourceType: 'habit_completion',
      sourceEntityId: 'h-forged:2026-11-30',
      idempotencyKey: key,
    });
    const forgedRes = reconcileCrossDeviceRewardRecord(devA[0], forged);
    assert.equal(forgedRes.decision, 'rejected_invalid');
    assert.equal(forgedRes.merged?.xpAmount, 25);
  });

  it('AUDIT-4: Prevents same-entity concurrent sync write race across different mutationIds (DO serialization + atomic D1 batch guard + deterministic conflict)', async () => {
    const t0 = Date.parse('2026-11-30T18:00:00.000Z');
    const { db, env, worker } = createHarness({ now: () => t0 });

    const regA = await apiJson(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'race@example.com', password: 'StrongPassword123!', displayName: 'RaceUser', deviceId: 'dev-race-a', termsAcceptance: WINDOW1_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    assert.equal(regA.res.status, 201);
    const user = regA.json.user as import('../../domain/premiumContracts').AuthenticatedAccount;

    const loginB = await apiJson(worker, env, 'POST', '/api/auth/login', {
      body: { email: 'race@example.com', password: 'StrongPassword123!', deviceId: 'dev-race-b' },
    });
    assert.equal(loginB.res.status, 200);

    // Part A: Concurrent same-entity creation at baseVersion=0 via Promise.all
    const [resA, resB] = await Promise.all([
      apiJson(worker, env, 'POST', '/api/sync/push', {
        cookie: regA.cookie,
        body: {
          deviceId: 'dev-race-a',
          syncEpoch: 1,
          cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(t0).toISOString() },
          mutations: [
            {
              mutationId: 'mut-race-create-a',
              deviceId: 'dev-race-a',
              syncEpoch: 1,
              entityType: 'task',
              entityId: 'task-race-1',
              op: 'upsert',
              baseVersion: 0,
              clientUpdatedAtMs: t0,
              payload: { id: 'task-race-1', title: 'Created by A' },
            },
          ],
        },
      }),
      apiJson(worker, env, 'POST', '/api/sync/push', {
        cookie: loginB.cookie,
        body: {
          deviceId: 'dev-race-b',
          syncEpoch: 1,
          cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(t0).toISOString() },
          mutations: [
            {
              mutationId: 'mut-race-create-b',
              deviceId: 'dev-race-b',
              syncEpoch: 1,
              entityType: 'task',
              entityId: 'task-race-1',
              op: 'upsert',
              baseVersion: 0,
              clientUpdatedAtMs: t0 + 100,
              payload: { id: 'task-race-1', title: 'Created by B' },
            },
          ],
        },
      }),
    ]);

    const acceptedA = resA.res.status === 200 ? (resA.json.accepted as unknown[]).length : 0;
    const acceptedB = resB.res.status === 200 ? (resB.json.accepted as unknown[]).length : 0;
    assert.equal(acceptedA + acceptedB, 1, 'Exactly ONE concurrent create at baseVersion=0 may succeed');

    // Verify applied_mutations contains ONLY the winning mutationId
    const appliedAfterCreate = await db
      .prepare('SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND entity_id = ?')
      .bind(user.userId, 'task-race-1')
      .all<{ mutation_id: string }>();
    assert.equal(appliedAfterCreate.results.length, 1);

    // Part B: Deterministic SELECT -> db.batch() race injection on existing version=1 record!
    // Device B reads version=1, then BEFORE Device B's db.batch() runs, Device A commits version 1 -> 2.
    // Device B's batch MUST roll back atomically (NOT NULL guard on applied_mutations.server_seq),
    // leave ZERO applied_mutations row for Device B, and deterministically return a conflict!
    const { handleSyncPush } = await import('./syncService');
    let injectedRace = false;
    const racingDb: typeof db = {
      prepare: db.prepare.bind(db),
      exec: db.exec.bind(db),
      async batch(statements: import('./types').D1PreparedStatementLike[]) {
        if (!injectedRace) {
          injectedRace = true;
          // Simulate Device A winning the race in D1 right before Device B's batch executes
          db.raw
            .prepare(
              `UPDATE sync_records
               SET version = 2, server_seq = 99, payload_json = ?, updated_at_ms = ?
               WHERE user_id = ? AND entity_type = 'task' AND entity_id = 'task-race-1' AND version = 1`,
            )
            .run(JSON.stringify({ id: 'task-race-1', title: 'Winner A v2' }), t0 + 500, user.userId);
        }
        return db.batch(statements);
      },
    } as typeof db;

    const raceOutcomeB = await handleSyncPush({
      db: racingDb,
      syncCoordinator: env.USER_SYNC_COORDINATOR!,
      user,
      batch: {
        deviceId: 'dev-race-b',
        syncEpoch: 1,
        cursor: { serverSeq: 1, syncEpoch: 1, updatedAtIso: new Date(t0 + 600).toISOString() },
        mutations: [
          {
            mutationId: 'mut-race-update-b-stale',
            deviceId: 'dev-race-b',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 'task-race-1',
            op: 'upsert',
            baseVersion: 1,
            clientUpdatedAtMs: t0 + 600,
            payload: { id: 'task-race-1', title: 'Stale Loser B v2' },
          },
        ],
      },
      nowMs: t0 + 600,
    });

    assert.equal(injectedRace, true);
    assert.equal(raceOutcomeB.ok, true);
    if (raceOutcomeB.ok) {
      assert.equal(raceOutcomeB.response.accepted.length, 0, 'Stale racing mutation must NOT be falsely acknowledged');
      assert.equal(raceOutcomeB.response.conflicts.length, 1, 'Stale racing mutation must return deterministic conflict');
      assert.equal(raceOutcomeB.response.conflicts[0].conflict.reason, 'version_mismatch');
      assert.equal(raceOutcomeB.response.conflicts[0].serverRecord?.version, 2);
    }

    // Confirm applied_mutations has NO row for the stale loser, and sync_records preserved Winner A v2
    const loserApplied = await db
      .prepare('SELECT mutation_id FROM applied_mutations WHERE user_id = ? AND mutation_id = ?')
      .bind(user.userId, 'mut-race-update-b-stale')
      .first();
    assert.equal(loserApplied, null, 'Rolled-back racing mutation must NOT persist in applied_mutations');

    const finalRecord = await db
      .prepare("SELECT version, payload_json FROM sync_records WHERE user_id = ? AND entity_id = 'task-race-1'")
      .bind(user.userId)
      .first<{ version: number; payload_json: string }>();
    assert.equal(finalRecord?.version, 2);
    assert.equal(JSON.parse(finalRecord!.payload_json).title, 'Winner A v2');

    // Part C: Replaying the winning create mutationId remains idempotent and safe
    const winningMutId = appliedAfterCreate.results[0].mutation_id;
    const winningCookie = winningMutId === 'mut-race-create-a' ? regA.cookie : loginB.cookie;
    const winningDevice = winningMutId === 'mut-race-create-a' ? 'dev-race-a' : 'dev-race-b';
    const winningTitle = winningMutId === 'mut-race-create-a' ? 'Created by A' : 'Created by B';
    const replayRes = await apiJson(worker, env, 'POST', '/api/sync/push', {
      cookie: winningCookie,
      body: {
        deviceId: winningDevice,
        syncEpoch: 1,
        cursor: { serverSeq: 2, syncEpoch: 1, updatedAtIso: new Date(t0 + 700).toISOString() },
        mutations: [
          {
            mutationId: winningMutId,
            deviceId: winningDevice,
            syncEpoch: 1,
            entityType: 'task',
            entityId: 'task-race-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: t0,
            payload: { id: 'task-race-1', title: winningTitle },
          },
        ],
      },
    });
    assert.equal(replayRes.res.status, 200);
    assert.deepEqual(replayRes.json.duplicateMutationIds, [winningMutId]);
    assert.equal((replayRes.json.accepted as unknown[]).length, 0);

    db.close();
  });
});
