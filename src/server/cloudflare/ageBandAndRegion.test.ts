import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { forwardApiRequest } from '../../../functions/api/[[path]]';
import { getEffectiveAgeBand, resolveAgeBand } from '../../domain/ageBand';
import { BLOCKED_LAUNCH_COUNTRIES, evaluateRegionStatus } from '../../domain/regionPolicy';
import { getLegalPolicyById } from '../../domain/legalConsent';
import path from 'node:path';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../localD1Adapter';
import { createMeridianWorkerHandler } from './worker';
import { UserSyncCoordinatorDO } from './userSyncCoordinatorDO';
import type { DurableObjectNamespaceLike, DurableObjectStateLike, MeridianWorkerEnv } from './types';

const ORIGIN = 'https://vossan-ai.pages.dev';
const TERMS_POLICY = getLegalPolicyById('terms')!;
const TERMS_ACCEPTANCE = {
  policyId: 'terms' as const,
  policyVersion: TERMS_POLICY.version,
  materialRevision: TERMS_POLICY.materialRevision,
  accepted: true,
  acceptedAtIso: '2026-12-08T00:00:00.000Z',
};

function createFakeSyncDO(): DurableObjectNamespaceLike {
  const instances = new Map<string, UserSyncCoordinatorDO>();
  return {
    idFromName: (name: string) => ({ toString: () => name }),
    get: (id) => {
      const key = id.toString();
      let inst = instances.get(key);
      if (!inst) {
        const kv = new Map<string, unknown>();
        const state: DurableObjectStateLike = {
          id,
          storage: {
            get: async <T = unknown>(k: string) => kv.get(k) as T | undefined,
            put: async (k: string, v: unknown) => { kv.set(k, v); },
            delete: async (k: string) => kv.delete(k),
            deleteAll: async () => { kv.clear(); },
            setAlarm: async () => {},
            deleteAlarm: async () => {},
          },
          blockConcurrencyWhile: async (cb) => cb(),
        };
        inst = new UserSyncCoordinatorDO(state);
        instances.set(key, inst);
      }
      return {
        fetch: (input, init) => inst!.fetch(input instanceof Request ? input : new Request(input, init)),
      };
    },
  };
}

function setupEnv(nowMs = Date.parse('2026-12-08T12:00:00.000Z'), envOverrides?: Partial<MeridianWorkerEnv>) {
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'production',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    ALLOWED_ORIGINS: ORIGIN,
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: createInMemorySyncCoordinatorNamespace(() => nowMs),
    ...envOverrides,
  };
  const worker = createMeridianWorkerHandler({ now: () => nowMs });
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

describe('PR 2 — Neutral Age Bands, Fail-Closed Region Guard, Health Consent & Paid Gate', () => {
  it('1. Resolves age bands and auto-graduates 13_15 -> 16_17 -> 18_plus clearing turns_18_month', () => {
    const now = new Date('2026-12-08T00:00:00.000Z');
    assert.equal(resolveAgeBand(2015, 6, now), 'under_13');

    const youngTeen = resolveAgeBand(2012, 6, now);
    assert.ok(typeof youngTeen === 'object' && youngTeen.ageBand === '13_15');
    assert.equal(youngTeen.turns18Month, '2030-06');

    // Auto-graduate to 16_17 in June 2028
    const at16 = getEffectiveAgeBand(youngTeen, new Date('2028-06-01T00:00:00.000Z'));
    assert.equal(at16.ageBand, '16_17');
    assert.equal(at16.graduated, true);
    assert.equal(at16.turns18Month, '2030-06');

    // Auto-graduate to 18_plus in June 2030 and clear turns18Month to null
    const at18 = getEffectiveAgeBand(
      { ageBand: at16.ageBand, turns18Month: at16.turns18Month },
      new Date('2030-06-01T00:00:00.000Z'),
    );
    assert.equal(at18.ageBand, '18_plus');
    assert.equal(at18.turns18Month, null);
    assert.equal(at18.graduated, true);
  });

  it('2. Rejects under-13 registration with 403 under_minimum_age without storing email or creating a users row', async () => {
    const { db, env, worker } = setupEnv();
    const reg = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'child@example.com',
        password: 'StrongPassword123!',
        displayName: 'Young User',
        birthYear: 2016,
        birthMonth: 5,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(reg.res.status, 403);
    assert.equal(reg.json.code, 'under_minimum_age');

    const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>();
    assert.equal(Number(countRow?.cnt ?? -1), 0, 'Must never insert any users row for under-13');
  });

  it('3. Blocks self-editing age_band, hard-blocks 13_15 health sync, and gates Paid Premium off by default', async () => {
    const { env, worker } = setupEnv();
    const teen = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'teen14@example.com',
        password: 'StrongPassword123!',
        displayName: 'Teen Fourteen',
        deviceId: 'dev-teen-14',
        birthYear: 2012,
        birthMonth: 6,
        guardianConsentAttested: true,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(teen.res.status, 201);
    const user = teen.json.user as { ageBand: string; leaderboardOptedIn: boolean };
    assert.equal(user.ageBand, '13_15');
    assert.equal(user.leaderboardOptedIn, false, '13_15 must default to hidden on leaderboard');

    // Attempt to mutate ageBand -> 403 age_locked_contact_support
    const mutateAge = await req(worker, env, 'PATCH', '/api/auth/profile', {
      cookie: teen.cookie,
      body: { ageBand: '18_plus' },
    });
    assert.equal(mutateAge.res.status, 403);
    assert.equal(mutateAge.json.code, 'age_locked_contact_support');

    // Attempt to enable health data sync for 13_15 -> 403
    const enableHealth = await req(worker, env, 'PATCH', '/api/auth/profile', {
      cookie: teen.cookie,
      body: { healthDataSyncConsented: true },
    });
    assert.equal(enableHealth.res.status, 403);
    assert.equal(enableHealth.json.code, 'health_data_sync_blocked_for_age_band');

    // Attempt to push workout sync mutation for 13_15 -> 403
    const pushHealth = await req(worker, env, 'POST', '/api/sync/push', {
      cookie: teen.cookie,
      body: {
        deviceId: 'dev-teen-14',
        cursor: { serverSeq: 0, updatedAtIso: '2026-12-08T12:00:00.000Z' },
        mutations: [
          {
            mutationId: 'mut-workout-1',
            entityType: 'workout',
            entityId: 'w-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: Date.parse('2026-12-08T12:00:00.000Z'),
            payload: { title: 'Run' },
          },
        ],
      },
    });
    assert.equal(pushHealth.res.status, 403);
    assert.equal(pushHealth.json.code, 'health_data_sync_blocked_for_age_band');

    // Paid Premium checkout returns 503 by default when ENABLE_PAID_PREMIUM is unset
    const checkout = await req(worker, env, 'POST', '/api/billing/checkout', {
      cookie: teen.cookie,
      body: {},
    });
    assert.equal(checkout.res.status, 503);
    assert.equal(checkout.json.code, 'paid_premium_unavailable');
  });

  it('4. Strips client-spoofed X-Vossan-Country in Pages proxy and fails closed for EU27+UK+CH+unknown/XX/T1', async () => {
    assert.equal(BLOCKED_LAUNCH_COUNTRIES.size, 32);
    assert.equal(evaluateRegionStatus('DE').restricted, true);
    assert.equal(evaluateRegionStatus('GB').restricted, true);
    assert.equal(evaluateRegionStatus('CH').restricted, true);
    assert.equal(evaluateRegionStatus('XX').restricted, true);
    assert.equal(evaluateRegionStatus('T1').restricted, true);
    assert.equal(evaluateRegionStatus('').restricted, true);
    assert.equal(evaluateRegionStatus('US').restricted, false);
    assert.equal(evaluateRegionStatus('AU').teenCommunityAllowed, false);

    const { env, worker } = setupEnv();
    // Spoofed X-Vossan-Country: US with real edge request.cf.country = 'DE'
    const spoofedReq = Object.assign(
      new Request(`${ORIGIN}/api/region-status`, {
        method: 'GET',
        headers: { Origin: ORIGIN, 'X-Vossan-Country': 'US' },
      }),
      { cf: { country: 'DE' } },
    );
    const proxiedRes = await forwardApiRequest(spoofedReq, {
      MERIDIAN_API: {
        fetch: (input, init) => worker.fetch(input instanceof Request ? input : new Request(input, init), env),
      },
    });
    assert.equal(proxiedRes.status, 200);
    const status = (await proxiedRes.json()) as Record<string, unknown>;
    assert.equal(status.country, 'DE');
    assert.equal(status.restricted, true);
    assert.equal(status.cloudAllowed, false);
    assert.equal(status.adsAllowed, false);
    assert.equal(status.geminiAllowed, false);

    // Missing country header fails closed on registration
    const blockedReg = await req(worker, env, 'POST', '/api/auth/register', {
      country: null,
      body: {
        email: 'unknown@example.com',
        password: 'StrongPassword123!',
        displayName: 'Unknown Region',
        birthYear: 1995,
        birthMonth: 6,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(blockedReg.res.status, 403);
    assert.equal(blockedReg.json.code, 'REGION_RESTRICTED');
  });

  it('5. Requires guardian attestation for 13_15 and 16_17 signup, persists the attestation timestamp when given', async () => {
    const { db, env, worker } = setupEnv();

    // 13_15 without attestation -> 400 GUARDIAN_CONSENT_REQUIRED, zero rows
    const teenNoAttest = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'teen-no-attest@example.com',
        password: 'StrongPassword123!',
        displayName: 'Teen No Attest',
        birthYear: 2012,
        birthMonth: 6,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(teenNoAttest.res.status, 400);
    assert.equal(teenNoAttest.json.code, 'GUARDIAN_CONSENT_REQUIRED');

    // 16_17 without attestation -> 400 GUARDIAN_CONSENT_REQUIRED, zero rows
    const olderTeenNoAttest = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'teen16-no-attest@example.com',
        password: 'StrongPassword123!',
        displayName: 'Teen Sixteen No Attest',
        birthYear: 2009,
        birthMonth: 6,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(olderTeenNoAttest.res.status, 400);
    assert.equal(olderTeenNoAttest.json.code, 'GUARDIAN_CONSENT_REQUIRED');

    let countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>();
    assert.equal(Number(countRow?.cnt ?? -1), 0, 'No users row may be created without guardian attestation');

    // 13_15 with attestation -> 201 and the attestation timestamp is persisted
    const teenAttested = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'teen-attested@example.com',
        password: 'StrongPassword123!',
        displayName: 'Teen Attested',
        birthYear: 2012,
        birthMonth: 6,
        guardianConsentAttested: true,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(teenAttested.res.status, 201);
    const teenRow = await db
      .prepare('SELECT age_band, guardian_consent_attested_at_ms FROM users WHERE email = ?')
      .bind('teen-attested@example.com')
      .first<{ age_band: string; guardian_consent_attested_at_ms: number | null }>();
    assert.equal(teenRow?.age_band, '13_15');
    assert.equal(teenRow?.guardian_consent_attested_at_ms, Date.parse('2026-12-08T12:00:00.000Z'));

    // 16_17 with attestation -> 201 and the attestation timestamp is persisted
    const olderTeenAttested = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'teen16-attested@example.com',
        password: 'StrongPassword123!',
        displayName: 'Teen Sixteen Attested',
        birthYear: 2009,
        birthMonth: 6,
        guardianConsentAttested: true,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(olderTeenAttested.res.status, 201);
    const olderTeenRow = await db
      .prepare('SELECT age_band, guardian_consent_attested_at_ms FROM users WHERE email = ?')
      .bind('teen16-attested@example.com')
      .first<{ age_band: string; guardian_consent_attested_at_ms: number | null }>();
    assert.equal(olderTeenRow?.age_band, '16_17');
    assert.equal(olderTeenRow?.guardian_consent_attested_at_ms, Date.parse('2026-12-08T12:00:00.000Z'));

    countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>();
    assert.equal(Number(countRow?.cnt ?? -1), 2);
  });

  it('6. Adult signup needs no guardian attestation and stores a null attestation timestamp', async () => {
    const { db, env, worker } = setupEnv();
    const adult = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'adult@example.com',
        password: 'StrongPassword123!',
        displayName: 'Adult User',
        birthYear: 1995,
        birthMonth: 6,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(adult.res.status, 201);
    const row = await db
      .prepare('SELECT age_band, guardian_consent_attested_at_ms FROM users WHERE email = ?')
      .bind('adult@example.com')
      .first<{ age_band: string; guardian_consent_attested_at_ms: number | null }>();
    assert.equal(row?.age_band, '18_plus');
    assert.equal(row?.guardian_consent_attested_at_ms, null);
  });

  it('7. Direct Worker cf.country overrides a spoofed X-Vossan-Country header on /api/region-status', async () => {
    const { env, worker } = setupEnv();
    const directReq = Object.assign(
      new Request(`${ORIGIN}/api/region-status`, {
        method: 'GET',
        headers: { Origin: ORIGIN, 'X-Vossan-Country': 'US' },
      }),
      { cf: { country: 'DE' } },
    );
    const res = await worker.fetch(directReq, env);
    assert.equal(res.status, 200);
    const status = (await res.json()) as Record<string, unknown>;
    assert.equal(status.country, 'DE', 'Edge cf.country must win over the spoofed header');
    assert.equal(status.restricted, true);
    assert.equal(status.cloudAllowed, false);
    assert.equal(status.geminiAllowed, false);
  });

  it('8. Rejects missing or invalid birth month/year with 400 INVALID_BIRTH_DATE and zero users rows (no legacy NULL age-band default)', async () => {
    const { db, env, worker } = setupEnv();
    const base = {
      password: 'StrongPassword123!',
      displayName: 'No Birth Date',
      termsAcceptance: TERMS_ACCEPTANCE,
    };

    // No birth fields at all
    const missingBoth = await req(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'no-birth@example.com', ...base },
    });
    assert.equal(missingBoth.res.status, 400);
    assert.equal(missingBoth.json.code, 'INVALID_BIRTH_DATE');

    // Only birthYear, no birthMonth
    const missingMonth = await req(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'no-month@example.com', birthYear: 1995, ...base },
    });
    assert.equal(missingMonth.res.status, 400);
    assert.equal(missingMonth.json.code, 'INVALID_BIRTH_DATE');

    // Only birthMonth, no birthYear
    const missingYear = await req(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'no-year@example.com', birthMonth: 6, ...base },
    });
    assert.equal(missingYear.res.status, 400);
    assert.equal(missingYear.json.code, 'INVALID_BIRTH_DATE');

    // Invalid birthMonth (13) and invalid birthYear (1800)
    const invalidMonth = await req(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'bad-month@example.com', birthYear: 1995, birthMonth: 13, ...base },
    });
    assert.equal(invalidMonth.res.status, 400);
    assert.equal(invalidMonth.json.code, 'INVALID_BIRTH_DATE');

    const invalidYear = await req(worker, env, 'POST', '/api/auth/register', {
      body: { email: 'bad-year@example.com', birthYear: 1800, birthMonth: 6, ...base },
    });
    assert.equal(invalidYear.res.status, 400);
    assert.equal(invalidYear.json.code, 'INVALID_BIRTH_DATE');

    const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>();
    assert.equal(Number(countRow?.cnt ?? -1), 0, 'No users row may be created without valid birth month/year');
  });

  it('9. validateAuthSession persists age-band graduation in D1: 13_15 -> 16_17 keeps turns_18_month, 16_17 -> 18_plus clears it to NULL', async () => {
    const { db, env, worker } = setupEnv();
    const teen = await req(worker, env, 'POST', '/api/auth/register', {
      body: {
        email: 'graduating-teen@example.com',
        password: 'StrongPassword123!',
        displayName: 'Graduating Teen',
        deviceId: 'dev-grad-1',
        birthYear: 2012,
        birthMonth: 6,
        guardianConsentAttested: true,
        termsAcceptance: TERMS_ACCEPTANCE,
      },
    });
    assert.equal(teen.res.status, 201);
    const readRow = async () =>
      db
        .prepare('SELECT age_band, turns_18_month, updated_at_ms FROM users WHERE email = ?')
        .bind('graduating-teen@example.com')
        .first<{ age_band: string; turns_18_month: string | null; updated_at_ms: number }>();
    let row = await readRow();
    assert.equal(row?.age_band, '13_15');
    assert.equal(row?.turns_18_month, '2030-06');

    // June 2028: the account graduates to 16_17. A fresh login + /api/auth/me
    // (validateAuthSession) must persist the advance in D1 while keeping turns_18_month.
    const at16Ms = Date.parse('2028-06-01T12:00:00.000Z');
    const worker16 = createMeridianWorkerHandler({ now: () => at16Ms });
    const login16 = await req(worker16, env, 'POST', '/api/auth/login', {
      body: { email: 'graduating-teen@example.com', password: 'StrongPassword123!', deviceId: 'dev-grad-1' },
    });
    assert.equal(login16.res.status, 200);
    const me16 = await req(worker16, env, 'GET', '/api/auth/me', { cookie: login16.cookie });
    assert.equal(me16.res.status, 200);
    assert.equal((me16.json.user as { ageBand: string }).ageBand, '16_17');
    row = await readRow();
    assert.equal(row?.age_band, '16_17', 'D1 row must advance to 16_17 on graduation');
    assert.equal(row?.turns_18_month, '2030-06', 'turns_18_month must be kept while still a minor');
    assert.equal(row?.updated_at_ms, at16Ms);

    // June 2030: the account turns 18. validateAuthSession must persist 18_plus
    // AND clear turns_18_month to NULL in D1.
    const at18Ms = Date.parse('2030-06-01T12:00:00.000Z');
    const worker18 = createMeridianWorkerHandler({ now: () => at18Ms });
    const login18 = await req(worker18, env, 'POST', '/api/auth/login', {
      body: { email: 'graduating-teen@example.com', password: 'StrongPassword123!', deviceId: 'dev-grad-1' },
    });
    assert.equal(login18.res.status, 200);
    const me18 = await req(worker18, env, 'GET', '/api/auth/me', { cookie: login18.cookie });
    assert.equal(me18.res.status, 200);
    assert.equal((me18.json.user as { ageBand: string }).ageBand, '18_plus');
    row = await readRow();
    assert.equal(row?.age_band, '18_plus', 'D1 row must advance to 18_plus on turning 18');
    assert.equal(row?.turns_18_month, null, 'turns_18_month must be cleared to NULL in D1 once 18');
    assert.equal(row?.updated_at_ms, at18Ms);
  });
});
