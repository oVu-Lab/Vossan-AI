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

function setupEnv() {
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'production',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    ALLOWED_ORIGINS: ORIGIN,
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: createInMemorySyncCoordinatorNamespace(() => NOW_MS),
  };
  const worker = createMeridianWorkerHandler({ now: () => NOW_MS });
  return { db, env, worker };
}

async function req(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  path: string,
  opts?: { body?: unknown; cookie?: string },
) {
  const headers: Record<string, string> = {
    Origin: ORIGIN,
    'X-Meridian-Requested-With': 'meridian-web',
    'CF-Connecting-IP': '198.51.100.55',
    'X-Vossan-Country': 'US',
  };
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
    user: reg.json.user as { userId: string; handle: string; ageBand: string; leaderboardOptedIn?: boolean },
    cookie: reg.cookie,
  };
}

async function seedCommittedXp(
  db: LocalSqliteD1Database,
  userId: string,
  xpAmount: number,
  keySuffix: string,
) {
  await db
    .prepare(
      `INSERT INTO xp_ledger_entries
       (user_id, idempotency_key, record_id, source_type, source_entity_id, session_day_id, xp_amount, status, label, created_at_iso, committed_at_iso, server_seq, sync_epoch)
       VALUES (?, ?, ?, 'habit_completion', ?, '2026-12-08', ?, 'committed', '', '2026-12-08T08:00:00.000Z', '2026-12-08T09:00:00.000Z', 1, 1)`,
    )
    .bind(userId, `seed:${keySuffix}`, `rec:${keySuffix}`, `habit:${keySuffix}`, xpAmount)
    .run();
}

async function fetchBoard(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  cookie: string,
) {
  const board = await req(worker, env, 'GET', '/api/leaderboard?period=all_time&page=1&pageSize=20', { cookie });
  assert.equal(board.res.status, 200, `leaderboard fetch failed: ${JSON.stringify(board.json)}`);
  return board.json.entries as Array<{ userId: string; handle: string; periodXp: number; rank: number }>;
}

describe('PR 4 review item 4 — leaderboard hides 13_15 by default and respects leaderboardOptedIn', () => {
  it('1. 13_15 is hidden by default (leaderboard_opted_in = 0 at registration) while adults appear', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult1 = await registerUser(worker, env, {
        email: 'adult1-board@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult1-board',
      });
      const adult2 = await registerUser(worker, env, {
        email: 'adult2-board@example.com',
        birthYear: 1990,
        birthMonth: 6,
        deviceId: 'dev-adult2-board',
      });
      const teen = await registerUser(worker, env, {
        email: 'teen-board@example.com',
        birthYear: 2012,
        birthMonth: 6,
        guardian: true,
        deviceId: 'dev-teen-board',
      });
      assert.equal(teen.user.ageBand, '13_15');
      assert.equal(teen.user.leaderboardOptedIn, false, '13_15 must default to hidden on leaderboard');

      // Registration defaults, read back from D1: 13_15 stores 0, adults store 1.
      const rows = await db
        .prepare('SELECT user_id, leaderboard_opted_in FROM users WHERE user_id IN (?, ?, ?) ORDER BY user_id')
        .bind(adult1.user.userId, adult2.user.userId, teen.user.userId)
        .all<{ user_id: string; leaderboard_opted_in: number }>();
      const byId = new Map(rows.results.map((r) => [r.user_id, r.leaderboard_opted_in]));
      assert.equal(byId.get(teen.user.userId), 0, '13_15 must persist leaderboard_opted_in = 0');
      assert.equal(byId.get(adult1.user.userId), 1);
      assert.equal(byId.get(adult2.user.userId), 1);

      // All three earn committed XP; the teen earns the most so a missing
      // filter would put them at rank 1.
      await seedCommittedXp(db, adult1.user.userId, 120, 'adult1');
      await seedCommittedXp(db, adult2.user.userId, 80, 'adult2');
      await seedCommittedXp(db, teen.user.userId, 500, 'teen');

      const entries = await fetchBoard(worker, env, adult1.cookie);
      assert.equal(entries.length, 2, `only the two opted-in adults should rank, got ${JSON.stringify(entries)}`);
      const handles = entries.map((e) => e.handle);
      assert.ok(!handles.includes(teen.user.handle), '13_15 must not appear on the leaderboard');
      assert.equal(entries[0]?.handle, adult1.user.handle);
      assert.equal(entries[0]?.periodXp, 120);
      assert.equal(entries[0]?.rank, 1);
      assert.equal(entries[1]?.handle, adult2.user.handle);
      assert.equal(entries[1]?.periodXp, 80);
    } finally {
      db.close();
    }
  });

  it('2. Toggling leaderboardOptedIn hides and re-shows the user', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult1 = await registerUser(worker, env, {
        email: 'adult1-toggle@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult1-toggle',
      });
      const adult2 = await registerUser(worker, env, {
        email: 'adult2-toggle@example.com',
        birthYear: 1990,
        birthMonth: 6,
        deviceId: 'dev-adult2-toggle',
      });
      await seedCommittedXp(db, adult1.user.userId, 120, 't-adult1');
      await seedCommittedXp(db, adult2.user.userId, 200, 't-adult2');

      let entries = await fetchBoard(worker, env, adult1.cookie);
      assert.equal(entries.length, 2);
      assert.equal(entries[0]?.handle, adult2.user.handle, 'adult2 leads with 200 XP');

      // Opt out: adult2 disappears from the board entirely.
      const optOut = await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie: adult2.cookie,
        body: { leaderboardOptedIn: false },
      });
      assert.equal(optOut.res.status, 200);
      entries = await fetchBoard(worker, env, adult1.cookie);
      assert.equal(entries.length, 1);
      assert.equal(entries[0]?.handle, adult1.user.handle);
      assert.ok(!entries.some((e) => e.userId === adult2.user.userId), 'opted-out user must not rank');

      // Opt back in: adult2 returns to rank 1 with the same XP.
      const optIn = await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie: adult2.cookie,
        body: { leaderboardOptedIn: true },
      });
      assert.equal(optIn.res.status, 200);
      entries = await fetchBoard(worker, env, adult1.cookie);
      assert.equal(entries.length, 2);
      assert.equal(entries[0]?.handle, adult2.user.handle);
      assert.equal(entries[0]?.periodXp, 200);
      assert.equal(entries[0]?.rank, 1);
    } finally {
      db.close();
    }
  });

  it('3. A 13_15 who explicitly opts in via profile becomes visible (filter is driven by the column, not the age band)', async () => {
    const { db, env, worker } = setupEnv();
    try {
      const adult = await registerUser(worker, env, {
        email: 'adult-teenopt@example.com',
        birthYear: 1995,
        birthMonth: 6,
        deviceId: 'dev-adult-teenopt',
      });
      const teen = await registerUser(worker, env, {
        email: 'teen-optin@example.com',
        birthYear: 2012,
        birthMonth: 6,
        guardian: true,
        deviceId: 'dev-teen-optin',
      });
      await seedCommittedXp(db, adult.user.userId, 120, 'o-adult');
      await seedCommittedXp(db, teen.user.userId, 200, 'o-teen');

      let entries = await fetchBoard(worker, env, adult.cookie);
      assert.equal(entries.length, 1, '13_15 hidden by default');

      const optIn = await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie: teen.cookie,
        body: { leaderboardOptedIn: true },
      });
      assert.equal(optIn.res.status, 200);
      entries = await fetchBoard(worker, env, adult.cookie);
      assert.equal(entries.length, 2);
      assert.equal(entries[0]?.handle, teen.user.handle);
      assert.equal(entries[0]?.periodXp, 200);
    } finally {
      db.close();
    }
  });
});
