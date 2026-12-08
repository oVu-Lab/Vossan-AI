import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import path from 'node:path';
import { getLegalPolicyById } from '../../domain/legalConsent';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../localD1Adapter';
import { createMeridianWorkerHandler } from './worker';
import type { MeridianWorkerEnv } from './types';

const ORIGIN = 'https://vossan-ai.pages.dev';
const TERMS_POLICY = getLegalPolicyById('terms')!;
const TERMS_ACCEPTANCE = {
  policyId: 'terms' as const,
  policyVersion: TERMS_POLICY.version,
  materialRevision: TERMS_POLICY.materialRevision,
  accepted: true,
  acceptedAtIso: '2026-12-08T00:00:00.000Z',
};
const NOW_MS = Date.parse('2026-12-08T12:00:00.000Z');

function setupEnv(envOverrides?: Partial<MeridianWorkerEnv>) {
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'production',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    ALLOWED_ORIGINS: ORIGIN,
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: createInMemorySyncCoordinatorNamespace(() => NOW_MS),
    ...envOverrides,
  };
  const worker = createMeridianWorkerHandler({ now: () => NOW_MS });
  return { db, env, worker };
}

async function req(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  path: string,
  opts?: { body?: unknown; country?: string | null; cookie?: string },
) {
  const headers: Record<string, string> = {
    Origin: ORIGIN,
    'X-Meridian-Requested-With': 'meridian-web',
    'CF-Connecting-IP': '198.51.100.55',
  };
  if (opts?.country !== null) {
    headers['X-Vossan-Country'] = opts?.country ?? 'US';
  }
  if (opts?.cookie) headers.Cookie = opts.cookie;
  let body: string | undefined;
  if (opts?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`, { method, headers, body }), env);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const cookie = setCookie ? setCookie.split(';')[0] : opts?.cookie ?? '';
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json, cookie };
}

async function registerUser(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  params: { email: string; birthYear: number; birthMonth: number; guardian?: boolean; deviceId: string },
) {
  const reg = await req(worker, env, 'POST', '/api/auth/register', {
    body: {
      email: params.email,
      password: 'StrongPassword123!',
      displayName: params.email.split('@')[0],
      deviceId: params.deviceId,
      birthYear: params.birthYear,
      birthMonth: params.birthMonth,
      ...(params.guardian ? { guardianConsentAttested: true } : {}),
      termsAcceptance: TERMS_ACCEPTANCE,
    },
  });
  assert.equal(reg.res.status, 201, `register ${params.email} failed: ${JSON.stringify(reg.json)}`);
  return {
    user: reg.json.user as { userId: string; ageBand: string; healthDataSyncConsented?: boolean },
    cookie: reg.cookie,
  };
}

function healthPushBody(deviceId: string, entityType: string, mutationId: string) {
  return {
    deviceId,
    cursor: { serverSeq: 0, updatedAtIso: '2026-12-08T12:00:00.000Z' },
    mutations: [
      {
        mutationId,
        entityType,
        entityId: 'w-1',
        op: 'upsert',
        baseVersion: 0,
        clientUpdatedAtMs: NOW_MS,
        payload: { title: 'Run' },
      },
    ],
  };
}

describe('PR 4 review items 3 — region gates on sync/community, health-sync consent, billing portal flag', () => {
  it('1. Region-restricted sync routes return 403 REGION_RESTRICTED (adult, DE) while US sync stays reachable', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult = await registerUser(worker, env, {
        email: 'adult-de@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-de',
      });

      const statusDe = await req(worker, env, 'GET', '/api/sync/status', {
        cookie: adult.cookie,
        country: 'DE',
      });
      assert.equal(statusDe.res.status, 403);
      assert.equal(statusDe.json.code, 'REGION_RESTRICTED');

      const pushDe = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'DE',
        body: healthPushBody('dev-adult-de', 'workout', 'mut-de-1'),
      });
      assert.equal(pushDe.res.status, 403);
      assert.equal(pushDe.json.code, 'REGION_RESTRICTED');

      const pullDe = await req(worker, env, 'GET', '/api/sync/pull?deviceId=dev-adult-de&syncEpoch=1&afterServerSeq=0', {
        cookie: adult.cookie,
        country: 'DE',
      });
      assert.equal(pullDe.res.status, 403);
      assert.equal(pullDe.json.code, 'REGION_RESTRICTED');

      // Same caller from the US passes the region gate (sync status is reachable).
      const statusUs = await req(worker, env, 'GET', '/api/sync/status', {
        cookie: adult.cookie,
        country: 'US',
      });
      assert.equal(statusUs.res.status, 200);
    } finally {
      db.close();
    }
  });

  it('2. Region-restricted community content routes return 403 REGION_RESTRICTED for adults (DE) and teens (AU + DE)', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult = await registerUser(worker, env, {
        email: 'adult-comm@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-comm',
      });
      const teen16 = await registerUser(worker, env, {
        email: 'teen16-comm@example.com',
        birthYear: 2009,
        birthMonth: 6,
        guardian: true,
        deviceId: 'dev-teen16-comm',
      });
      assert.equal(teen16.user.ageBand, '16_17');

      // Adult in DE: every community content route is region-restricted.
      for (const [method, path, body] of [
        ['GET', '/api/community/posts', undefined],
        ['POST', '/api/community/posts', { category: 'milestone', title: 'Hi', body: 'Hello' }],
        ['POST', '/api/community/reports', { targetType: 'post', targetId: 'p1', reason: 'spam' }],
        ['GET', '/api/community/profiles/someone', undefined],
        ['GET', '/api/community/blocks', undefined],
        ['POST', '/api/community/blocks', { blockedUserId: 'usr_other' }],
        ['DELETE', '/api/community/blocks/usr_other', undefined],
        ['DELETE', '/api/community/posts/post1', undefined],
        ['DELETE', '/api/community/comments/c1', undefined],
      ] as Array<[string, string, unknown?]>) {
        const res = await req(worker, env, method, path, { cookie: adult.cookie, country: 'DE', body });
        assert.equal(res.res.status, 403, `${method} ${path} from DE should be 403, got ${res.res.status}`);
        assert.equal(res.json.code, 'REGION_RESTRICTED', `${method} ${path} from DE`);
      }

      // Teen in AU: teen community is blocked even though cloud sync is allowed there.
      const teenAuFeed = await req(worker, env, 'GET', '/api/community/posts', {
        cookie: teen16.cookie,
        country: 'AU',
      });
      assert.equal(teenAuFeed.res.status, 403);
      assert.equal(teenAuFeed.json.code, 'REGION_RESTRICTED');
      const teenAuSync = await req(worker, env, 'GET', '/api/sync/status', {
        cookie: teen16.cookie,
        country: 'AU',
      });
      assert.equal(teenAuSync.res.status, 200, 'AU blocks teen community, not cloud sync');

      // Teen in DE: community is restricted too.
      const teenDeFeed = await req(worker, env, 'GET', '/api/community/posts', {
        cookie: teen16.cookie,
        country: 'DE',
      });
      assert.equal(teenDeFeed.res.status, 403);
      assert.equal(teenDeFeed.json.code, 'REGION_RESTRICTED');

      // Same callers from the US pass the region gate.
      const adultUsFeed = await req(worker, env, 'GET', '/api/community/posts', {
        cookie: adult.cookie,
        country: 'US',
      });
      assert.equal(adultUsFeed.res.status, 200);
      const teenUsFeed = await req(worker, env, 'GET', '/api/community/posts', {
        cookie: teen16.cookie,
        country: 'US',
      });
      assert.equal(teenUsFeed.res.status, 200);
    } finally {
      db.close();
    }
  });

  it('3. The four exempt routes stay reachable from a restricted region (standing, appeals, moderation-consent, account export)', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult = await registerUser(worker, env, {
        email: 'adult-exempt@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-exempt',
      });

      const standing = await req(worker, env, 'GET', '/api/community/standing', {
        cookie: adult.cookie,
        country: 'DE',
      });
      assert.equal(standing.res.status, 200, `standing from DE should stay reachable, got ${standing.res.status}`);

      const consent = await req(worker, env, 'POST', '/api/community/moderation-consent', {
        cookie: adult.cookie,
        country: 'DE',
        body: { consented: true },
      });
      assert.equal(consent.res.status, 200, `moderation-consent from DE should stay reachable, got ${consent.res.status}`);

      // Appeals with an unknown strikeId must surface the strike lookup (404),
      // never the region gate — the route itself stays reachable.
      const appeal = await req(worker, env, 'POST', '/api/community/appeals', {
        cookie: adult.cookie,
        country: 'DE',
        body: { strikeId: 'strike_does_not_exist', reason: 'please review' },
      });
      assert.equal(appeal.res.status, 404);
      assert.equal(appeal.json.code, 'NOT_FOUND');

      const exported = await req(worker, env, 'GET', '/api/account/export', {
        cookie: adult.cookie,
        country: 'DE',
      });
      assert.equal(exported.res.status, 200, `account export from DE should stay reachable, got ${exported.res.status}`);
    } finally {
      db.close();
    }
  });

  it('4. Health push without consent returns 403 health_data_sync_consent_required for 16_17 and 18_plus; consent unblocks it', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const teen16 = await registerUser(worker, env, {
        email: 'teen16-health@example.com',
        birthYear: 2009,
        birthMonth: 6,
        guardian: true,
        deviceId: 'dev-teen16-health',
      });
      const adult = await registerUser(worker, env, {
        email: 'adult-health@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-health',
      });

      // 16_17 without consent: workout push is rejected with the consent code.
      const teenPush = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: teen16.cookie,
        country: 'US',
        body: healthPushBody('dev-teen16-health', 'workout', 'mut-teen-health-1'),
      });
      assert.equal(teenPush.res.status, 403);
      assert.equal(teenPush.json.code, 'health_data_sync_consent_required');

      // 18_plus without consent: nutrition_log push is rejected with the consent code.
      const adultPush = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'US',
        body: healthPushBody('dev-adult-health', 'nutrition_log', 'mut-adult-health-1'),
      });
      assert.equal(adultPush.res.status, 403);
      assert.equal(adultPush.json.code, 'health_data_sync_consent_required');

      // A non-health entity is unaffected by the consent gate for the adult.
      const adultNonHealth = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'US',
        body: healthPushBody('dev-adult-health', 'focus_session', 'mut-adult-nonhealth-1'),
      });
      assert.notEqual(adultNonHealth.json.code, 'health_data_sync_consent_required');

      // Grant consent via profile, then the same health push is accepted.
      const grant = await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie: adult.cookie,
        country: 'US',
        body: { healthDataSyncConsented: true },
      });
      assert.equal(grant.res.status, 200);
      const adultPushConsented = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'US',
        body: healthPushBody('dev-adult-health', 'nutrition_log', 'mut-adult-health-2'),
      });
      assert.equal(adultPushConsented.res.status, 200, `consented health push should succeed, got ${adultPushConsented.res.status}: ${JSON.stringify(adultPushConsented.json)}`);
    } finally {
      db.close();
    }
  });

  it('5. Billing portal returns 503 paid_premium_unavailable when ENABLE_PAID_PREMIUM is off, matching checkout', async () => {
    // Flag unset (default): both portal and checkout fail closed with the same code.
    const off = setupEnv();
    try {
      const adult = await registerUser(off.worker, off.env, {
        email: 'adult-billing@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-billing',
      });
      const portal = await req(off.worker, off.env, 'POST', '/api/billing/portal', {
        cookie: adult.cookie,
        body: { returnUrl: `${ORIGIN}/profile` },
      });
      assert.equal(portal.res.status, 503);
      assert.equal(portal.json.code, 'paid_premium_unavailable');

      const checkout = await req(off.worker, off.env, 'POST', '/api/billing/checkout', {
        cookie: adult.cookie,
        body: {},
      });
      assert.equal(checkout.res.status, 503);
      assert.equal(checkout.json.code, 'paid_premium_unavailable');
    } finally {
      off.db.close();
    }

    // Flag explicitly 'false': portal still fails closed with the same code.
    const offFalse = setupEnv({ ENABLE_PAID_PREMIUM: 'false' });
    try {
      const adult = await registerUser(offFalse.worker, offFalse.env, {
        email: 'adult-billing2@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-billing2',
      });
      const portal = await req(offFalse.worker, offFalse.env, 'POST', '/api/billing/portal', {
        cookie: adult.cookie,
        body: { returnUrl: `${ORIGIN}/profile` },
      });
      assert.equal(portal.res.status, 503);
      assert.equal(portal.json.code, 'paid_premium_unavailable');
    } finally {
      offFalse.db.close();
    }

    // Flag on but Stripe unconfigured: portal now falls through to the config
    // gate (BILLING_NOT_CONFIGURED), proving the flag gate is ordered first.
    const on = setupEnv({ ENABLE_PAID_PREMIUM: 'true' });
    try {
      const adult = await registerUser(on.worker, on.env, {
        email: 'adult-billing3@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-billing3',
      });
      const portal = await req(on.worker, on.env, 'POST', '/api/billing/portal', {
        cookie: adult.cookie,
        body: { returnUrl: `${ORIGIN}/profile` },
      });
      assert.equal(portal.res.status, 503);
      assert.equal(portal.json.code, 'BILLING_NOT_CONFIGURED');
    } finally {
      on.db.close();
    }
  });

  it('6. Withdrawing healthDataSyncConsented immediately purges synced cloud health records while preserving non-health sync records', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult = await registerUser(worker, env, {
        email: 'adult-withdraw-health@example.com',
        birthYear: 1992,
        birthMonth: 5,
        deviceId: 'dev-adult-withdraw',
      });
      await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie: adult.cookie,
        country: 'US',
        body: { healthDataSyncConsented: true },
      });

      // Push one workout (health) and one habit (non-health).
      const pushHealth = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'US',
        body: healthPushBody('dev-adult-withdraw', 'workout', 'mut-w-1'),
      });
      assert.equal(pushHealth.res.status, 200);
      const pushHabit = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'US',
        body: healthPushBody('dev-adult-withdraw', 'habit', 'mut-h-1'),
      });
      assert.equal(pushHabit.res.status, 200);

      const beforeHealth = await db
        .prepare("SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ? AND entity_type IN ('workout', 'nutrition_log', 'wellbeing_log')")
        .bind(adult.user.userId)
        .first<{ cnt: number }>();
      assert.equal(Number(beforeHealth?.cnt ?? 0), 1);

      // Withdraw health-data sync consent.
      const withdraw = await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie: adult.cookie,
        country: 'US',
        body: { healthDataSyncConsented: false },
      });
      assert.equal(withdraw.res.status, 200);
      assert.equal(Boolean((withdraw.json.user as { healthDataSyncConsented?: boolean }).healthDataSyncConsented), false);

      // Previously synced cloud health records are purged; non-health sync records stay intact.
      const afterHealth = await db
        .prepare("SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ? AND entity_type IN ('workout', 'nutrition_log', 'wellbeing_log')")
        .bind(adult.user.userId)
        .first<{ cnt: number }>();
      assert.equal(Number(afterHealth?.cnt ?? 0), 0);

      const afterHabit = await db
        .prepare("SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ? AND entity_type = 'habit'")
        .bind(adult.user.userId)
        .first<{ cnt: number }>();
      assert.equal(Number(afterHabit?.cnt ?? 0), 1);

      // Subsequent health push is rejected again.
      const pushAgain = await req(worker, env, 'POST', '/api/sync/push', {
        cookie: adult.cookie,
        country: 'US',
        body: healthPushBody('dev-adult-withdraw', 'nutrition_log', 'mut-n-2'),
      });
      assert.equal(pushAgain.res.status, 403);
      assert.equal(pushAgain.json.code, 'health_data_sync_consent_required');
    } finally {
      db.close();
    }
  });
});
