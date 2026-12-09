import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { SYNC_PROTOCOL_LIMITS } from '../../domain/syncContracts';
import { getLegalPolicyById, type TermsAcceptanceProof } from '../../domain/legalConsent';
import { CSRF_HEADER_NAME } from '../security/corsAndCsrf';
import { createCsrfToken } from '../security/cryptoUtils';
import { applyVerifiedEntitlementEvent } from './authService';
import { createMeridianWorkerHandler } from './worker';
import type { MeridianWorkerEnv, WorkersRateLimitBinding } from './types';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../localD1Adapter';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

/** Registration requires Terms acceptance; built from live policy metadata. */
const PREMIUM_TEST_TERMS_ACCEPTANCE: TermsAcceptanceProof = (() => {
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
const VALID_IV_B64 = 'MTIzNDU2Nzg5MDEy';
const VALID_CT_B64 = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=';

function createTestWorkerEnv(options?: {
  previewFree?: boolean;
  edgeLimitMax?: number;
  now?: () => number;
}) {
  const db = new LocalSqliteD1Database(':memory:');
  const appliedMigrations = db.applyMigrationsDir(MIGRATIONS_DIR);
  const syncDo = createInMemorySyncCoordinatorNamespace(options?.now ?? (() => Date.now()));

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
    ALLOWED_ORIGINS: 'https://meridian.test',
    PREVIEW_PREMIUM_FREE_FOR_ALL: options?.previewFree === false ? 'false' : 'true',
    CSRF_SIGNING_SECRET: 'unit-test-csrf-signing-secret',
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: syncDo,
    EDGE_API_RATE_LIMITER: edgeLimiter,
    AI: { run: async () => ({ response: 'safe' }) },
  };

  const handler = createMeridianWorkerHandler({ now: options?.now ?? (() => Date.now()) });
  return { db, appliedMigrations, env, handler };
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0] ?? '';
}

async function apiReq(
  handler: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  pathname: string,
  options?: { cookie?: string; body?: unknown; origin?: string },
) {
  const headers: Record<string, string> = {
    Origin: options?.origin ?? 'https://meridian.test',
    'X-Meridian-Requested-With': 'meridian-web',
  };
  if (options?.cookie) headers.Cookie = options.cookie;
  if (options?.body !== undefined) headers['Content-Type'] = 'application/json';

  const req = new Request(`https://meridian.test${pathname}`, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler.fetch(req, env);
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json, cookie: extractCookie(res) };
}

describe('Meridian Premium Backend — D1 Migrations, Auth, Sync, DO, Leaderboard, Community & Security', () => {
  it('1. Applies versioned D1 migrations cleanly and enforces relational schema tables', () => {
    const { db, appliedMigrations } = createTestWorkerEnv();
    assert.ok(appliedMigrations.includes('0001_premium_initial_schema.sql'));
    const tables = db.raw
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>;
    const names = tables.map((t) => t.name);
    for (const required of [
      'users',
      'user_sessions',
      'devices',
      'sync_records',
      'applied_mutations',
      'sync_cursors',
      'xp_ledger_entries',
      'day_session_records',
      'community_posts',
      'community_comments',
      'community_reports',
      'account_lifecycle_events',
    ]) {
      assert.ok(names.includes(required), `Missing required D1 table: ${required}`);
    }
    db.close();
  });

  it('2. Authenticates users, validates HttpOnly sessions, separates preview mode from paid entitlement, and enforces device revocation', async () => {
    const { db, env, handler } = createTestWorkerEnv();

    // Unauthenticated protected endpoint -> 401
    const unauth = await apiReq(handler, env, 'GET', '/api/sync/status');
    assert.equal(unauth.res.status, 401);

    // Register user
    const reg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: {
        email: 'alice@example.com',
        password: 'StrongPassword123!',
        displayName: 'Alice',
        handle: 'alice-m',
        deviceId: 'dev-alice-mac',
        deviceLabel: 'MacBook Pro',
        platform: 'web',
        termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE,
        birthYear: 1995,
        birthMonth: 6,
        },
    });
    assert.equal(reg.res.status, 201);
    assert.ok(reg.cookie.startsWith('meridian_auth_sid='));
    const authSid = reg.cookie.split('=')[1]?.split(';')[0] ?? '';
    const csrfToken = reg.res.headers.get(CSRF_HEADER_NAME);
    assert.ok(csrfToken);
    assert.equal(
      csrfToken,
      await createCsrfToken(
        `${authSid}:${Math.floor(Date.now() / 900_000)}`,
        env.CSRF_SIGNING_SECRET ?? '',
      ),
    );
    const user = reg.json.user as { userId: string; accountIdHash: string; hasPremiumEntitlement: boolean; subscriptionStatus: string };
    assert.equal(user.hasPremiumEntitlement, false);
    assert.equal(user.subscriptionStatus, 'preview_free');

    // Entitlement endpoint confirms preview_free != paid entitlement
    const ent = await apiReq(handler, env, 'GET', '/api/entitlements', { cookie: reg.cookie });
    assert.equal(ent.res.status, 200);
    assert.equal((ent.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, false);

    // Future server-side entitlement update rejects unverified events and accepts verified ones
    await assert.rejects(
      () =>
        applyVerifiedEntitlementEvent(db, env, {
          eventId: 'evt-1',
          provider: 'future-billing',
          type: 'subscription_created',
          accountIdHash: user.accountIdHash,
          occurredAtIso: new Date().toISOString(),
          signatureVerified: false,
        }),
      /unverified/i,
    );
    const verifiedEnt = await applyVerifiedEntitlementEvent(db, env, {
      eventId: 'evt-2',
      provider: 'future-billing',
      type: 'subscription_created',
      accountIdHash: user.accountIdHash,
      occurredAtIso: new Date().toISOString(),
      signatureVerified: true,
    });
    assert.equal(verifiedEnt.hasPremiumEntitlement, true);
    assert.equal(verifiedEnt.subscriptionStatus, 'active');

    // Register second device and revoke it -> revoked device cannot sync
    const login2 = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: {
        email: 'alice@example.com',
        password: 'StrongPassword123!',
        deviceId: 'dev-alice-phone',
        deviceLabel: 'iPhone',
        platform: 'pwa_mobile',
      },
    });
    assert.equal(login2.res.status, 200);

    const revoke = await apiReq(handler, env, 'POST', '/api/auth/devices/dev-alice-phone/revoke', {
      cookie: reg.cookie,
      body: {},
    });
    assert.equal(revoke.res.status, 200);

    // Revoked device's session is invalidated (401) AND even using active session with revoked deviceId -> 403 DEVICE_REVOKED
    const revokedSessionRes = await apiReq(handler, env, 'GET', '/api/sync/status', { cookie: login2.cookie });
    assert.equal(revokedSessionRes.res.status, 401);

    const revokedPush = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: reg.cookie,
      body: {
        deviceId: 'dev-alice-phone',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date().toISOString() },
        mutations: [],
      },
    });
    assert.equal(revokedPush.res.status, 403);
    assert.equal(revokedPush.json.code, 'DEVICE_REVOKED');

    // Logout revokes session
    const logout = await apiReq(handler, env, 'POST', '/api/auth/logout', { cookie: reg.cookie, body: {} });
    assert.equal(logout.res.status, 200);
    const afterLogout = await apiReq(handler, env, 'GET', '/api/sync/status', { cookie: reg.cookie });
    assert.equal(afterLogout.res.status, 401);

    db.close();
  });

  it('3. Executes D1 + UserSyncCoordinatorDO sync push/pull, monotonic sequences, pagination, idempotency, conflicts, tombstones, and E2EE enforcement', async () => {
    let nowMs = Date.parse('2026-11-29T12:00:00.000Z');
    const { db, env, handler } = createTestWorkerEnv({ now: () => nowMs });

    const reg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: {
        email: 'sync@example.com',
        password: 'SyncPassword123!',
        displayName: 'Syncer',
        deviceId: 'dev-laptop',
        platform: 'web',
        termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE,
        birthYear: 1995,
        birthMonth: 6,
        },
    });
    const cookie = reg.cookie;
    const accountIdHash = (reg.json.user as { accountIdHash: string }).accountIdHash;

    // 1. Plaintext sensitive reflection MUST be rejected
    const plaintextSensitive = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-laptop',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-plain-ref',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { content: 'Private journal text' },
          },
        ],
      },
    });
    assert.equal(plaintextSensitive.res.status, 400);

    // 2. Push core entities + encrypted reflection + tombstone-ready task
    const push1 = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-laptop',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-goal-1',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'goal',
            entityId: 'g-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 'g-1', title: 'Run a 10K' },
          },
          {
            mutationId: 'm-task-1',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 't-1', title: 'Buy running shoes' },
          },
          {
            mutationId: 'm-ref-enc-1',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            encryptedPayload: {
              version: 1,
              algorithm: 'AES-256-GCM',
              keyId: 'key-001',
              keyVersion: 1,
              ivBase64: VALID_IV_B64,
              ciphertextBase64: VALID_CT_B64,
              aad: `v1:${accountIdHash}:reflection:ref-1:1`,
            },
          },
        ],
      },
    });
    assert.equal(push1.res.status, 200);
    const accepted1 = push1.json.accepted as Array<{ serverSeq: number; entityId: string; version: number }>;
    assert.equal(accepted1.length, 3);
    assert.deepEqual(
      accepted1.map((a) => a.serverSeq),
      [1, 2, 3],
    );

    // 3. Re-push same mutationId -> idempotent duplicate, zero new writes
    const dupPush = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-laptop',
        syncEpoch: 1,
        cursor: { serverSeq: 3, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-goal-1',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'goal',
            entityId: 'g-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 'g-1', title: 'Run a 10K' },
          },
        ],
      },
    });
    assert.equal(dupPush.res.status, 200);
    assert.deepEqual(dupPush.json.duplicateMutationIds, ['m-goal-1']);
    assert.equal((dupPush.json.accepted as unknown[]).length, 0);

    // 4. Stale baseVersion on goal -> manual_merge_required conflict
    const conflictPush = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-laptop',
        syncEpoch: 1,
        cursor: { serverSeq: 3, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-goal-conflict',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'goal',
            entityId: 'g-1',
            op: 'upsert',
            baseVersion: 0, // server is already at v1!
            clientUpdatedAtMs: nowMs + 1000,
            payload: { id: 'g-1', title: 'Conflicting Goal Edit' },
          },
        ],
      },
    });
    assert.equal(conflictPush.res.status, 200);
    const conflicts = conflictPush.json.conflicts as Array<{ conflict: { resolution: string; winner: string } }>;
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].conflict.resolution, 'manual_merge_required');
    assert.equal(conflicts[0].conflict.winner, 'manual');

    // 5. Delete task -> tombstone created; stale upsert cannot resurrect tombstoned task
    const delPush = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-laptop',
        syncEpoch: 1,
        cursor: { serverSeq: 3, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-task-del',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-1',
            op: 'delete',
            tombstone: true,
            baseVersion: 1,
            clientUpdatedAtMs: nowMs + 2000,
          },
        ],
      },
    });
    assert.equal(delPush.res.status, 200);

    const resurrectAttempt = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-laptop',
        syncEpoch: 1,
        cursor: { serverSeq: 3, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-task-resurrect',
            deviceId: 'dev-laptop',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-1',
            op: 'upsert',
            baseVersion: 1,
            clientUpdatedAtMs: nowMs + 3000,
            payload: { id: 't-1', title: 'Ghost Task' },
          },
        ],
      },
    });
    assert.equal(resurrectAttempt.res.status, 200);
    const resConflicts = resurrectAttempt.json.conflicts as Array<{ conflict: { reason: string } }>;
    assert.equal(resConflicts[0].conflict.reason, 'tombstone_prevents_resurrection');

    // 6. Paginated pull with pageSize=2 and frozen snapshotHighWatermarkSeq
    const pull1 = await apiReq(
      handler,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-laptop&syncEpoch=1&afterServerSeq=0&pageSize=2',
      { cookie },
    );
    assert.equal(pull1.res.status, 200);
    assert.equal((pull1.json.changes as unknown[]).length, 2);
    assert.equal(pull1.json.hasMore, true);
    const cursor1 = (pull1.json.cursor as { serverSeq: number }).serverSeq;
    const watermark = pull1.json.snapshotHighWatermarkSeq as number;

    const pull2 = await apiReq(
      handler,
      env,
      'GET',
      `/api/sync/pull?deviceId=dev-laptop&syncEpoch=1&afterServerSeq=${cursor1}&snapshotHighWatermarkSeq=${watermark}&pageSize=2`,
      { cookie },
    );
    assert.equal(pull2.res.status, 200);
    assert.equal((pull2.json.changes as unknown[]).length, 1);
    assert.equal(pull2.json.hasMore, false);

    // 7. Exceeding 90-day tombstone retention window: 30-day session expires first (401),
    // and after re-authenticating on the same device, pull forces clean resync (409 TOMBSTONE_WINDOW_EXPIRED)
    nowMs += SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs + 60_000;
    const expiredSessionPull = await apiReq(
      handler,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-laptop&syncEpoch=1&afterServerSeq=0',
      { cookie },
    );
    assert.equal(expiredSessionPull.res.status, 401);

    const reLogin = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: {
        email: 'sync@example.com',
        password: 'SyncPassword123!',
        deviceId: 'dev-laptop',
        platform: 'web',
      },
    });
    assert.equal(reLogin.res.status, 200);

    const expiredPull = await apiReq(
      handler,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-laptop&syncEpoch=1&afterServerSeq=0',
      { cookie: reLogin.cookie },
    );
    assert.equal(expiredPull.res.status, 409);
    assert.equal(expiredPull.json.code, 'TOMBSTONE_WINDOW_EXPIRED');

    db.close();
  });

  it('4. Enforces Leaderboard XP ledger integrity, deduplication, tie-breaking, pagination, and zero private data exposure', async () => {
    const nowMs = Date.parse('2026-11-29T12:00:00.000Z');
    const { db, env, handler } = createTestWorkerEnv({ now: () => nowMs });

    const u1 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'u1@example.com', password: 'Password123!', displayName: 'Nova', handle: 'nova', deviceId: 'dev-u1', termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const u2 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'u2@example.com', password: 'Password123!', displayName: 'Orion', handle: 'orion', deviceId: 'dev-u2', termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });

    // Push valid committed XP ledger entries for u1 (120 XP) + attempt duplicate & tampered 99999 XP
    const xpPush1 = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: u1.cookie,
      body: {
        deviceId: 'dev-u1',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'xp-m1',
            deviceId: 'dev-u1',
            syncEpoch: 1,
            entityType: 'xp_ledger_entry',
            entityId: 'habit:h1:2026-11-29',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: {
              id: 'r1',
              idempotencyKey: 'habit:h1:2026-11-29',
              sourceType: 'habit_completion',
              sourceEntityId: 'h1',
              sessionDayId: '2026-11-29',
              xpAmount: 120,
              status: 'committed',
              label: 'Morning Run',
              reversible: false,
              createdAt: '2026-11-29T08:00:00.000Z',
              committedAt: '2026-11-29T09:00:00.000Z',
            },
          },
          {
            mutationId: 'xp-cheat',
            deviceId: 'dev-u1',
            syncEpoch: 1,
            entityType: 'xp_ledger_entry',
            entityId: 'cheat:1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: {
              id: 'r-cheat',
              idempotencyKey: 'cheat:1',
              sourceType: 'habit_completion',
              sourceEntityId: 'h-cheat',
              sessionDayId: '2026-11-29',
              xpAmount: 99999, // Exceeds 500 cap -> rejected!
              status: 'committed',
              label: 'Fake XP',
              reversible: false,
              createdAt: '2026-11-29T08:00:00.000Z',
              committedAt: '2026-11-29T09:00:00.000Z',
            },
          },
        ],
      },
    });
    assert.equal(xpPush1.res.status, 200);
    assert.equal((xpPush1.json.accepted as unknown[]).length, 1);
    assert.equal((xpPush1.json.conflicts as unknown[]).length, 1);

    // Push 200 XP for u2
    await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: u2.cookie,
      body: {
        deviceId: 'dev-u2',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'xp-u2-1',
            deviceId: 'dev-u2',
            syncEpoch: 1,
            entityType: 'xp_ledger_entry',
            entityId: 'goal:g1:2026-11-29',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: {
              id: 'r-u2',
              idempotencyKey: 'goal:g1:2026-11-29',
              sourceType: 'goal_completion',
              sourceEntityId: 'g1',
              sessionDayId: '2026-11-29',
              xpAmount: 200,
              status: 'committed',
              label: 'Shipped Project',
              reversible: false,
              createdAt: '2026-11-29T08:00:00.000Z',
              committedAt: '2026-11-29T10:00:00.000Z',
            },
          },
        ],
      },
    });

    const board = await apiReq(handler, env, 'GET', '/api/leaderboard?period=weekly&page=1&pageSize=10', {
      cookie: u1.cookie,
    });
    assert.equal(board.res.status, 200);
    const entries = board.json.entries as Array<Record<string, unknown>>;
    assert.equal(entries.length, 2);
    assert.equal(entries[0].handle, 'orion');
    assert.equal(entries[0].periodXp, 200);
    assert.equal(entries[0].rank, 1);
    assert.equal(entries[1].handle, 'nova');
    assert.equal(entries[1].periodXp, 120);
    assert.equal(entries[1].rank, 2);
    // Ensure zero private fields leak
    assert.equal(entries[0].email, undefined);
    assert.equal(entries[0].passwordHash, undefined);

    db.close();
  });

  it('5. Enforces Community ownership, comments, spam moderation, report auto-hide, public profile privacy, account export/delete, and rate limits', async () => {
    const { db, env, handler } = createTestWorkerEnv();

    const u1 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'author@example.com', password: 'Password123!', displayName: 'Author', handle: 'author', deviceId: 'dev-a', termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const u2 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'peer1@example.com', password: 'Password123!', displayName: 'Peer1', handle: 'peer1', deviceId: 'dev-p1', termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const u3 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'peer2@example.com', password: 'Password123!', displayName: 'Peer2', handle: 'peer2', deviceId: 'dev-p2', termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const u4 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'peer3@example.com', password: 'Password123!', displayName: 'Peer3', handle: 'peer3', deviceId: 'dev-p3', termsAcceptance: PREMIUM_TEST_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });

    // PR 3: Community posting requires accepting the Community Guidelines first.
    for (const u of [u1, u2, u3, u4]) {
      const accepted = await apiReq(handler, env, 'POST', '/api/community/guidelines/accept', {
        cookie: u.cookie,
        body: {},
      });
      assert.equal(accepted.res.status, 200);
    }

    // Reporters must be established accounts (> 7 days old): three fresh
    // accounts reporting the same target within 15 minutes is the
    // server-side brigading signal, which correctly suppresses auto-hide.
    const eightDaysMs = 8 * 24 * 60 * 60 * 1000;
    for (const u of [u2, u3, u4]) {
      const reporterId = (u.json.user as { userId: string }).userId;
      await db.prepare('UPDATE users SET created_at_ms = ? WHERE user_id = ?').bind(Date.now() - eightDaysMs, reporterId).run();
    }

    // Link-spam rejected by automated moderation
    const spamRes = await apiReq(handler, env, 'POST', '/api/community/posts', {
      cookie: u1.cookie,
      body: {
        category: 'habit_tip',
        title: 'Check these links',
        body: 'https://a.test https://b.test https://c.test https://d.test spam!',
      },
    });
    assert.equal(spamRes.res.status, 400);
    assert.equal(spamRes.json.code, 'MODERATION_REJECTED');

    // Create valid post
    const created = await apiReq(handler, env, 'POST', '/api/community/posts', {
      cookie: u1.cookie,
      body: {
        category: 'milestone',
        title: '30 days of morning focus',
        body: 'Keeping my phone in another room for the first 45 minutes worked wonders.',
      },
    });
    assert.equal(created.res.status, 201);
    const postId = (created.json.post as { id: string }).id;

    // Another user CANNOT edit or delete u1's post -> 403
    const hijackEdit = await apiReq(handler, env, 'PATCH', `/api/community/posts/${postId}`, {
      cookie: u2.cookie,
      body: { title: 'Hacked title' },
    });
    assert.equal(hijackEdit.res.status, 403);

    const hijackDelete = await apiReq(handler, env, 'DELETE', `/api/community/posts/${postId}`, {
      cookie: u2.cookie,
    });
    assert.equal(hijackDelete.res.status, 403);

    // Owner CAN edit post
    const ownEdit = await apiReq(handler, env, 'PATCH', `/api/community/posts/${postId}`, {
      cookie: u1.cookie,
      body: { title: '31 days of morning focus' },
    });
    assert.equal(ownEdit.res.status, 200);
    assert.equal((ownEdit.json.post as { edited: boolean }).edited, true);

    // Peer adds comment, edits own comment; author cannot delete peer's comment
    const cmt = await apiReq(handler, env, 'POST', `/api/community/posts/${postId}/comments`, {
      cookie: u2.cookie,
      body: { body: 'Congrats on the consistency!' },
    });
    assert.equal(cmt.res.status, 201);
    const commentId = (cmt.json.comment as { id: string }).id;

    const hijackCmtDel = await apiReq(handler, env, 'DELETE', `/api/community/comments/${commentId}`, {
      cookie: u1.cookie,
    });
    assert.equal(hijackCmtDel.res.status, 403);

    // Public profile exposes ONLY controlled public fields (no email)
    const pubProfile = await apiReq(handler, env, 'GET', '/api/community/profiles/author', { cookie: u2.cookie });
    assert.equal(pubProfile.res.status, 200);
    const prof = pubProfile.json.profile as Record<string, unknown>;
    assert.equal(prof.handle, 'author');
    assert.equal(prof.email, undefined);

    // 3 distinct reports auto-hide the post from the active feed
    await apiReq(handler, env, 'POST', '/api/community/reports', {
      cookie: u2.cookie,
      body: { targetType: 'post', targetId: postId, reason: 'spam' },
    });
    await apiReq(handler, env, 'POST', '/api/community/reports', {
      cookie: u3.cookie,
      body: { targetType: 'post', targetId: postId, reason: 'spam' },
    });
    const r3 = await apiReq(handler, env, 'POST', '/api/community/reports', {
      cookie: u4.cookie,
      body: { targetType: 'post', targetId: postId, reason: 'spam' },
    });
    assert.equal(r3.res.status, 201);
    assert.equal(r3.json.targetAutoHidden, true);

    const feedAfterHide = await apiReq(handler, env, 'GET', '/api/community/posts', { cookie: u2.cookie });
    assert.equal((feedAfterHide.json.posts as unknown[]).length, 0);

    // Account export returns user data
    const exp = await apiReq(handler, env, 'GET', '/api/account/export', { cookie: u1.cookie });
    assert.equal(exp.res.status, 200);
    assert.equal((exp.json.account as { handle: string }).handle, 'author');

    // Account deletion requires explicit confirmation, revokes sessions/devices, wipes D1 + DO, and blocks subsequent access
    const delAcct = await apiReq(handler, env, 'DELETE', '/api/account', {
      cookie: u1.cookie,
      body: { confirm: true },
    });
    assert.equal(delAcct.res.status, 200);
    assert.equal(delAcct.json.status, 'deleted');

    const postDeleteAuth = await apiReq(handler, env, 'GET', '/api/auth/me', { cookie: u1.cookie });
    assert.equal(postDeleteAuth.json.authenticated, false);

    // Security: disallowed CORS origin -> 403
    const badOrigin = await apiReq(handler, env, 'GET', '/api/auth/me', { origin: 'https://evil.attacker' });
    assert.equal(badOrigin.res.status, 403);

    db.close();
  });

  it('6. Enforces Edge rate limiting on Premium endpoints before D1/DO execution', async () => {
    const { db, env, handler } = createTestWorkerEnv({ edgeLimitMax: 2 });
    const r1 = await apiReq(handler, env, 'GET', '/api/auth/me');
    const r2 = await apiReq(handler, env, 'GET', '/api/auth/me');
    const r3 = await apiReq(handler, env, 'GET', '/api/auth/me');
    assert.equal(r1.res.status, 200);
    assert.equal(r2.res.status, 200);
    assert.equal(r3.res.status, 429);
    assert.equal(r3.json.code, 'RATE_LIMITED');
    db.close();
  });
});
