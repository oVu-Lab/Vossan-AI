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
const ADMIN_SECRET = 'test-admin-secret-123';
const NOW_MS = Date.parse('2026-12-08T12:00:00.000Z');

function setupEnv(envOverrides?: Partial<MeridianWorkerEnv>, fetchImpl?: typeof fetch) {
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'production',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    ALLOWED_ORIGINS: ORIGIN,
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: createInMemorySyncCoordinatorNamespace(() => NOW_MS),
    ADMIN_MODERATION_SECRET: ADMIN_SECRET,
    ...envOverrides,
  };
  const worker = createMeridianWorkerHandler({ now: () => NOW_MS, fetchImpl });
  return { db, env, worker };
}

async function req(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  path: string,
  opts?: { body?: unknown; country?: string | null; cookie?: string; admin?: boolean },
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
  if (opts?.admin) headers['X-Vossan-Admin-Secret'] = ADMIN_SECRET;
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
  opts: { email: string; birthYear: number; birthMonth: number; handle: string },
) {
  const isMinor = opts.birthYear >= 2008;
  const reg = await req(worker, env, 'POST', '/api/auth/register', {
    body: {
      email: opts.email,
      password: 'StrongPassword123!',
      displayName: opts.handle,
      handle: opts.handle,
      birthYear: opts.birthYear,
      birthMonth: opts.birthMonth,
      ...(isMinor ? { guardianConsentAttested: true } : {}),
      termsAcceptance: TERMS_ACCEPTANCE,
    },
  });
  assert.equal(reg.res.status, 201, `register ${opts.email} should succeed: ${JSON.stringify(reg.json)}`);
  return { cookie: reg.cookie, user: reg.json.user as { userId: string; ageBand: string } };
}

async function acceptGuidelines(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  cookie: string,
  aiModerationConsented?: boolean,
) {
  const res = await req(worker, env, 'POST', '/api/community/guidelines/accept', {
    cookie,
    body: aiModerationConsented === undefined ? {} : { aiModerationConsented },
  });
  assert.equal(res.res.status, 200, `guidelines accept should succeed: ${JSON.stringify(res.json)}`);
  return res.json;
}

async function createPost(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  cookie: string,
  body: string,
  title = 'A steady morning',
) {
  return req(worker, env, 'POST', '/api/community/posts', {
    cookie,
    body: { category: 'milestone', title, body },
  });
}

describe('PR 3 — Community Safety & Moderation (gates, Layer 1/2, segments, blocks, appeals, purge)', () => {
  it('2a. Posting without accepting Community Guidelines is rejected; after acceptance it succeeds', async () => {
    const { env, worker } = setupEnv();
    const user = await registerUser(worker, env, {
      email: 'noguide@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'noguide',
    });
    const before = await createPost(worker, env, user.cookie, 'A perfectly fine post about morning focus.');
    assert.equal(before.res.status, 403);
    assert.equal(before.json.code, 'COMMUNITY_GUIDELINES_REQUIRED');

    await acceptGuidelines(worker, env, user.cookie);
    const after = await createPost(worker, env, user.cookie, 'A perfectly fine post about morning focus.');
    assert.equal(after.res.status, 201);
  });

  it('2b. Banned users cannot post; paused users cannot post until the pause expires', async () => {
    const { db, env, worker } = setupEnv();
    const banned = await registerUser(worker, env, {
      email: 'banned@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'banneduser',
    });
    const paused = await registerUser(worker, env, {
      email: 'paused@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'pauseduser',
    });
    await acceptGuidelines(worker, env, banned.cookie);
    await acceptGuidelines(worker, env, paused.cookie);

    const banStrike = await req(worker, env, 'POST', '/api/admin/moderation/strikes', {
      admin: true,
      body: { userId: banned.user.userId, strikeType: 'permanent_ban', reason: 'Severe violation' },
    });
    assert.equal(banStrike.res.status, 201);
    const pauseStrike = await req(worker, env, 'POST', '/api/admin/moderation/strikes', {
      admin: true,
      body: { userId: paused.user.userId, strikeType: 'pause_24h', reason: 'First strike' },
    });
    assert.equal(pauseStrike.res.status, 201);

    const bannedPost = await createPost(worker, env, banned.cookie, 'Trying to post while banned.');
    assert.equal(bannedPost.res.status, 403);
    assert.equal(bannedPost.json.code, 'COMMUNITY_BANNED');

    const pausedPost = await createPost(worker, env, paused.cookie, 'Trying to post while paused.');
    assert.equal(pausedPost.res.status, 403);
    assert.equal(pausedPost.json.code, 'COMMUNITY_PAUSED');

    // Standing endpoint reflects the ban/pause.
    const standing = await req(worker, env, 'GET', '/api/community/standing', { cookie: banned.cookie });
    assert.equal(standing.res.status, 200);
    assert.equal((standing.json.standing as { banned: boolean }).banned, true);
    assert.equal(((standing.json.standing as { strikes: unknown[] }).strikes).length, 1);

    // Admin without the secret is rejected; without a configured secret the route fails closed.
    const noSecret = await req(worker, env, 'POST', '/api/admin/moderation/strikes', {
      body: { userId: paused.user.userId, strikeType: 'warning', reason: 'x' },
    });
    assert.equal(noSecret.res.status, 403);
    assert.equal(noSecret.json.code, 'ADMIN_FORBIDDEN');
    void db;
  });

  it('2c. Layer 1 deterministic filter rejects contact info, URLs, self-harm, sexual content, spam floods, and teen body metrics', async () => {
    const { env, worker } = setupEnv();
    const adult = await registerUser(worker, env, {
      email: 'adult-filter@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'adultfilter',
    });
    const teen = await registerUser(worker, env, {
      email: 'teen-filter@example.com',
      birthYear: 2012,
      birthMonth: 6,
      handle: 'teenfilter',
    });
    await acceptGuidelines(worker, env, adult.cookie);
    await acceptGuidelines(worker, env, teen.cookie);

    const cases: Array<{ body: string; by: string }> = [
      { body: 'DM me at someone@example.com for the plan.', by: adult.cookie },
      { body: 'Check this out https://example.com/a and https://example.com/b', by: adult.cookie },
      { body: 'I want to kill myself, there is no point.', by: adult.cookie },
      { body: 'Send nudes, onlyfans link in bio.', by: adult.cookie },
      { body: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', by: adult.cookie },
      { body: 'I weigh 45 kg now, down from 52 kg, aiming for 40 kg.', by: teen.cookie },
      { body: 'I ate only 800 calories today and my waist is 58 cm.', by: teen.cookie },
    ];
    for (const c of cases) {
      const res = await createPost(worker, env, c.by, c.body);
      assert.equal(res.res.status, 400, `Expected rejection for: ${c.body}`);
      assert.equal(res.json.code, 'MODERATION_REJECTED');
    }

    // The same teen body-metric text from an adult passes Layer 1 (adult segment has no body-metric filter).
    const adultBodyMetric = await createPost(
      worker,
      env,
      adult.cookie,
      'I weigh 80 kg now, down from 90 kg, aiming for 75 kg.',
    );
    assert.equal(adultBodyMetric.res.status, 201);

    // Clean content passes for both segments.
    const teenClean = await createPost(worker, env, teen.cookie, 'Finished my morning focus session and feel great.');
    assert.equal(teenClean.res.status, 201);
  });

  it('2d. Segment isolation: teen and adult posts are invisible across segments (feed, detail, comments)', async () => {
    const { env, worker } = setupEnv();
    const teen = await registerUser(worker, env, {
      email: 'teen-seg@example.com',
      birthYear: 2012,
      birthMonth: 6,
      handle: 'teenseg',
    });
    const adult = await registerUser(worker, env, {
      email: 'adult-seg@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'adultseg',
    });
    await acceptGuidelines(worker, env, teen.cookie);
    await acceptGuidelines(worker, env, adult.cookie);

    const teenPost = await createPost(worker, env, teen.cookie, 'Teen space post about study habits.');
    assert.equal(teenPost.res.status, 201);
    const teenPostId = (teenPost.json.post as { id: string }).id;
    const adultPost = await createPost(worker, env, adult.cookie, 'Adult space post about deep work.');
    assert.equal(adultPost.res.status, 201);
    const adultPostId = (adultPost.json.post as { id: string }).id;

    // Feeds are segment-isolated.
    const teenFeed = await req(worker, env, 'GET', '/api/community/posts', { cookie: teen.cookie });
    assert.deepEqual(
      (teenFeed.json.posts as Array<{ id: string }>).map((p) => p.id),
      [teenPostId],
    );
    const adultFeed = await req(worker, env, 'GET', '/api/community/posts', { cookie: adult.cookie });
    assert.deepEqual(
      (adultFeed.json.posts as Array<{ id: string }>).map((p) => p.id),
      [adultPostId],
    );

    // Cross-segment detail reads as not found.
    const crossDetail = await req(worker, env, 'GET', `/api/community/posts/${adultPostId}`, { cookie: teen.cookie });
    assert.equal(crossDetail.res.status, 404);
    // Cross-segment comments are rejected as not found.
    const crossComment = await req(worker, env, 'POST', `/api/community/posts/${adultPostId}/comments`, {
      cookie: teen.cookie,
      body: { body: 'Hello from the other side.' },
    });
    assert.equal(crossComment.res.status, 404);
    // Same-segment comment works.
    const sameComment = await req(worker, env, 'POST', `/api/community/posts/${adultPostId}/comments`, {
      cookie: adult.cookie,
      body: { body: 'Great deep work routine.' },
    });
    assert.equal(sameComment.res.status, 201);
  });

  it('3. Comment edits record the prior body; blocked users vanish from feeds and comment threads', async () => {
    const { db, env, worker } = setupEnv();
    const author = await registerUser(worker, env, {
      email: 'author3@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'author3',
    });
    const commenter = await registerUser(worker, env, {
      email: 'commenter3@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'commenter3',
    });
    const viewer = await registerUser(worker, env, {
      email: 'viewer3@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'viewer3',
    });
    for (const u of [author, commenter, viewer]) await acceptGuidelines(worker, env, u.cookie);

    const post = await createPost(worker, env, author.cookie, 'Post about building a reading habit.');
    const postId = (post.json.post as { id: string }).id;
    const cmt = await req(worker, env, 'POST', `/api/community/posts/${postId}/comments`, {
      cookie: commenter.cookie,
      body: { body: 'Original comment text here.' },
    });
    assert.equal(cmt.res.status, 201);
    const commentId = (cmt.json.comment as { id: string }).id;

    const edited = await req(worker, env, 'PATCH', `/api/community/comments/${commentId}`, {
      cookie: commenter.cookie,
      body: { body: 'Edited comment text here.' },
    });
    assert.equal(edited.res.status, 200);

    const editRow = await db
      .prepare("SELECT previous_body FROM community_content_edits WHERE content_type = 'comment' AND content_id = ?")
      .bind(commentId)
      .first<{ previous_body: string }>();
    assert.equal(editRow?.previous_body, 'Original comment text here.');

    // Viewer blocks the commenter: comment disappears from the thread and the
    // commenter's posts disappear from the viewer's feed.
    const block = await req(worker, env, 'POST', '/api/community/blocks', {
      cookie: viewer.cookie,
      body: { blockedUserId: commenter.user.userId },
    });
    assert.equal(block.res.status, 201);

    const detail = await req(worker, env, 'GET', `/api/community/posts/${postId}`, { cookie: viewer.cookie });
    assert.equal(detail.res.status, 200);
    assert.equal((detail.json.comments as unknown[]).length, 0, 'Blocked author comments must be excluded');

    const blocks = await req(worker, env, 'GET', '/api/community/blocks', { cookie: viewer.cookie });
    assert.equal(blocks.res.status, 200);
    assert.equal((blocks.json.blocks as Array<{ blockedHandle: string }>).length, 1);
    assert.equal((blocks.json.blocks as Array<{ blockedHandle: string }>)[0].blockedHandle, 'commenter3');

    // Unblock restores visibility.
    const unblock = await req(worker, env, 'DELETE', `/api/community/blocks/${commenter.user.userId}`, {
      cookie: viewer.cookie,
    });
    assert.equal(unblock.res.status, 200);
    const detailAfter = await req(worker, env, 'GET', `/api/community/posts/${postId}`, { cookie: viewer.cookie });
    assert.equal((detailAfter.json.comments as unknown[]).length, 1);
    db.close();
  });

  it('9a. Layer 2 AI moderation transmits ONLY raw text and rejects flagged content with AI_SAFETY_REJECTED', async () => {
    const capturedBodies: string[] = [];
    const mockFetch = (async (input: unknown, init?: { body?: unknown }) => {
      capturedBodies.push(String(init?.body ?? ''));
      return new Response(
        JSON.stringify({ results: [{ flagged: true, categories: { hate: true }, category_scores: { hate: 0.99 } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const { env, worker } = setupEnv(
      {
        MODERATION_AI_ENDPOINT: 'https://moderation.example.test/v1/moderations',
        MODERATION_AI_API_KEY: 'test-key',
        MODERATION_AI_MODEL: 'test-model',
      },
      mockFetch,
    );
    const user = await registerUser(worker, env, {
      email: 'ai-user@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'aiuser',
    });
    // Without AI consent the Layer 2 gate blocks posting first.
    await acceptGuidelines(worker, env, user.cookie);
    const noConsent = await createPost(worker, env, user.cookie, 'A clean post that Layer 1 allows.');
    assert.equal(noConsent.res.status, 403);
    assert.equal(noConsent.json.code, 'COMMUNITY_MODERATION_CONSENT_REQUIRED');

    await req(worker, env, 'POST', '/api/community/moderation-consent', {
      cookie: user.cookie,
      body: { consented: true },
    });
    const flagged = await createPost(worker, env, user.cookie, 'A clean post that Layer 1 allows.');
    assert.equal(flagged.res.status, 400);
    assert.equal(flagged.json.code, 'AI_SAFETY_REJECTED');

    // Privacy: exactly one request, carrying ONLY the raw text.
    assert.equal(capturedBodies.length, 1);
    const sent = JSON.parse(capturedBodies[0]) as Record<string, unknown>;
    assert.deepEqual(Object.keys(sent).sort(), ['input', 'model']);
    assert.equal(sent.input, 'A steady morning\nA clean post that Layer 1 allows.');
    assert.equal(String(JSON.stringify(sent)).includes('ai-user@example.com'), false);
    assert.equal(String(JSON.stringify(sent)).includes('aiuser'), false);
    assert.equal(String(JSON.stringify(sent)).includes('18_plus'), false);
  });

  it('9b. Layer 2 provider error fails closed with 503 when configured, and falls back to Layer 1 when open', async () => {
    const failingFetch = (async () => new Response('boom', { status: 500 })) as unknown as typeof fetch;

    const closed = setupEnv(
      {
        MODERATION_AI_ENDPOINT: 'https://moderation.example.test/v1/moderations',
        MODERATION_AI_API_KEY: 'test-key',
        MODERATION_AI_FAIL_CLOSED: 'true',
      },
      failingFetch,
    );
    const userClosed = await registerUser(closed.worker, closed.env, {
      email: 'closed@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'closeduser',
    });
    await acceptGuidelines(closed.worker, closed.env, userClosed.cookie, true);
    const closedRes = await createPost(closed.worker, closed.env, userClosed.cookie, 'Clean post, provider down.');
    assert.equal(closedRes.res.status, 503);
    assert.equal(closedRes.json.code, 'MODERATION_SERVICE_UNAVAILABLE');
    closed.db.close();

    const open = setupEnv(
      {
        MODERATION_AI_ENDPOINT: 'https://moderation.example.test/v1/moderations',
        MODERATION_AI_API_KEY: 'test-key',
      },
      failingFetch,
    );
    const userOpen = await registerUser(open.worker, open.env, {
      email: 'open@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'openuser',
    });
    await acceptGuidelines(open.worker, open.env, userOpen.cookie, true);
    const openRes = await createPost(open.worker, open.env, userOpen.cookie, 'Clean post, provider down.');
    assert.equal(openRes.res.status, 201, 'Fail-open must fall back to Layer 1');
    const audit = await open.db
      .prepare("SELECT action FROM moderation_audit_log WHERE action = 'ai_moderation_provider_error' LIMIT 1")
      .first<{ action: string }>();
    assert.equal(audit?.action, 'ai_moderation_provider_error');
    open.db.close();
  });

  it('9c. Withdrawing AI moderation consent stops Layer 2 screening for later posts', async () => {
    let calls = 0;
    const flaggingFetch = (async () => {
      calls += 1;
      return new Response(
        JSON.stringify({ results: [{ flagged: true, categories: { hate: true }, category_scores: {} }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const { db, env, worker } = setupEnv(
      {
        MODERATION_AI_ENDPOINT: 'https://moderation.example.test/v1/moderations',
        MODERATION_AI_API_KEY: 'test-key',
      },
      flaggingFetch,
    );
    const user = await registerUser(worker, env, {
      email: 'withdraw@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'withdrawuser',
    });
    await acceptGuidelines(worker, env, user.cookie, true);
    const flagged = await createPost(worker, env, user.cookie, 'Clean post that Layer 1 allows.');
    assert.equal(flagged.res.status, 400);
    assert.equal(flagged.json.code, 'AI_SAFETY_REJECTED');
    assert.equal(calls, 1);

    const withdrawn = await req(worker, env, 'POST', '/api/community/moderation-consent', {
      cookie: user.cookie,
      body: { consented: false },
    });
    assert.equal(withdrawn.res.status, 200);
    assert.equal(withdrawn.json.aiModerationConsentedAtIso, null);

    const after = await createPost(worker, env, user.cookie, 'Clean post that Layer 1 allows.');
    assert.equal(after.res.status, 201, 'After withdrawal only Layer 1 applies');
    assert.equal(calls, 1, 'Layer 2 must not be called after withdrawal');
    db.close();
  });

  it('10. Under-13 fast purge revokes sessions/devices, deletes PII and non-hold content, preserves legal-hold evidence soft-hidden', async () => {
    const { db, env, worker } = setupEnv();
    // Seed a legacy account discovered to be under 13 (bypasses the register
    // gate, which would already reject under-13 signups).
    const userId = 'user_under13_seed';
    await db
      .prepare(
        `INSERT INTO users (user_id, account_id_hash, email, password_hash, password_salt, display_name, handle, age_band, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, '13_15', ?, ?)`,
      )
      .bind(userId, 'hash_under13', 'kid@example.com', 'hash', 'salt', 'Kid User', 'kiduser', NOW_MS, NOW_MS)
      .run();
    await db
      .prepare(
        `INSERT INTO user_sessions (session_hash, user_id, device_id, created_at_ms, expires_at_ms, last_seen_at_ms, revoked_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      )
      .bind('sess_under13', userId, 'dev-kid', NOW_MS, NOW_MS + 86400000, NOW_MS)
      .run();
    await db
      .prepare(
        `INSERT INTO devices (device_id, user_id, label, platform, registered_at_ms, last_seen_at_ms, revoked_at_ms)
         VALUES (?, ?, ?, 'web', ?, ?, NULL)`,
      )
      .bind('dev-kid', userId, 'Kid Laptop', NOW_MS, NOW_MS)
      .run();
    await db
      .prepare(
        `INSERT INTO sync_records (user_id, entity_type, entity_id, version, server_seq, sync_epoch, payload_json, updated_at_ms)
         VALUES (?, 'habit', 'habit-1', 1, 1, 1, '{}', ?)`,
      )
      .bind(userId, NOW_MS)
      .run();
    // One normal post + one legal-hold post; one normal comment + one hold comment.
    await db
      .prepare(
        `INSERT INTO community_posts (id, user_id, category, title, body, status, segment, report_count, legal_hold, created_at_ms, updated_at_ms)
         VALUES (?, ?, 'milestone', 'Normal post', 'Normal body', 'active', 'teen', 0, 0, ?, ?)`,
      )
      .bind('post_normal', userId, NOW_MS, NOW_MS)
      .run();
    await db
      .prepare(
        `INSERT INTO community_posts (id, user_id, category, title, body, status, segment, report_count, legal_hold, created_at_ms, updated_at_ms)
         VALUES (?, ?, 'milestone', 'Hold post', 'Hold body evidence', 'active', 'teen', 0, 1, ?, ?)`,
      )
      .bind('post_hold', userId, NOW_MS, NOW_MS)
      .run();
    await db
      .prepare(
        `INSERT INTO community_comments (id, post_id, user_id, body, status, report_count, legal_hold, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 'Normal comment', 'active', 0, 0, ?, ?)`,
      )
      .bind('cmt_normal', 'post_hold', userId, NOW_MS, NOW_MS)
      .run();
    await db
      .prepare(
        `INSERT INTO community_comments (id, post_id, user_id, body, status, report_count, legal_hold, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 'Hold comment evidence', 'active', 0, 1, ?, ?)`,
      )
      .bind('cmt_hold', 'post_hold', userId, NOW_MS, NOW_MS)
      .run();

    const purge = await req(worker, env, 'POST', `/api/admin/compliance/users/${userId}/under-13-purge`, {
      admin: true,
      body: {},
    });
    assert.equal(purge.res.status, 200, `purge should succeed: ${JSON.stringify(purge.json)}`);
    assert.equal(purge.json.revokedSessions, 1);
    assert.equal(purge.json.revokedDevices, 1);
    assert.equal(purge.json.deletedSyncRecords, 1);
    assert.equal(purge.json.deletedPosts, 1);
    assert.equal(purge.json.deletedComments, 1);
    assert.equal(purge.json.legalHoldPreserved, 2);

    // Sessions/devices revoked; sync records gone; profile PII scrubbed.
    const session = await db
      .prepare('SELECT revoked_at_ms FROM user_sessions WHERE session_hash = ?')
      .bind('sess_under13')
      .first<{ revoked_at_ms: number | null }>();
    assert.notEqual(session?.revoked_at_ms, null);
    const syncCount = await db
      .prepare('SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ?')
      .bind(userId)
      .first<{ cnt: number }>();
    assert.equal(Number(syncCount?.cnt ?? -1), 0);
    const profile = await db
      .prepare("SELECT email, display_name, handle, status FROM users WHERE user_id = ?")
      .bind(userId)
      .first<{ email: string; display_name: string; handle: string; status: string }>();
    assert.equal(profile?.email, '');
    assert.equal(profile?.display_name, '[removed]');
    assert.equal(profile?.status, 'deleted');

    // Non-hold content deleted; legal-hold content soft-hidden with metadata scrubbed.
    const normalPost = await db
      .prepare('SELECT id FROM community_posts WHERE id = ?')
      .bind('post_normal')
      .first<{ id: string }>();
    assert.equal(normalPost, null);
    const holdPost = await db
      .prepare("SELECT status, title, body FROM community_posts WHERE id = ?")
      .bind('post_hold')
      .first<{ status: string; title: string; body: string }>();
    assert.equal(holdPost?.status, 'hidden_by_moderation');
    assert.equal(holdPost?.title, '[removed]');
    assert.equal(holdPost?.body, '[removed]');
    const holdComment = await db
      .prepare("SELECT status, body FROM community_comments WHERE id = ?")
      .bind('cmt_hold')
      .first<{ status: string; body: string }>();
    assert.equal(holdComment?.status, 'hidden_by_moderation');
    assert.equal(holdComment?.body, '[removed]');

    // Audit row is non-identifying: no email anywhere in details_json.
    const audit = await db
      .prepare("SELECT account_id_hash, details_json FROM moderation_audit_log WHERE action = 'coppa_under_13_purge' LIMIT 1")
      .bind()
      .first<{ account_id_hash: string; details_json: string }>();
    assert.equal(audit?.account_id_hash, 'hash_under13');
    assert.equal((audit?.details_json ?? '').includes('kid@example.com'), false);
    assert.equal((audit?.details_json ?? '').includes('kid@example'), false);
    db.close();
  });

  it('11. Brigading reports do not auto-hide and are flagged for admin review; appeals resolve with the permanent-ban fix', async () => {
    const { db, env, worker } = setupEnv();
    const author = await registerUser(worker, env, {
      email: 'author11@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'author11',
    });
    const reporters = [];
    for (let i = 1; i <= 3; i++) {
      reporters.push(
        await registerUser(worker, env, {
          email: `reporter11-${i}@example.com`,
          birthYear: 1995,
          birthMonth: 6,
          handle: `reporter11-${i}`,
        }),
      );
    }
    for (const u of [author, ...reporters]) await acceptGuidelines(worker, env, u.cookie);
    const post = await createPost(worker, env, author.cookie, 'Post targeted by a coordinated report flood.');
    const postId = (post.json.post as { id: string }).id;

    // Three brigading-flagged reports: NO auto-hide, flag + note recorded.
    for (const r of reporters) {
      const rep = await req(worker, env, 'POST', '/api/community/reports', {
        cookie: r.cookie,
        body: { targetType: 'post', targetId: postId, reason: 'spam', brigadingDetected: true },
      });
      assert.equal(rep.res.status, 201);
      assert.equal(rep.json.targetAutoHidden, false);
      assert.equal(rep.json.brigadingDetected, true);
    }
    const reportRow = await db
      .prepare('SELECT brigading_detected, admin_note FROM community_reports WHERE target_id = ? LIMIT 1')
      .bind(postId)
      .first<{ brigading_detected: number; admin_note: string }>();
    assert.equal(reportRow?.brigading_detected, 1);
    assert.match(reportRow?.admin_note ?? '', /brigading/i);

    const feed = await req(worker, env, 'GET', '/api/community/posts', { cookie: author.cookie });
    assert.equal((feed.json.posts as unknown[]).length, 1, 'Brigading must not auto-hide the post');

    // Strike ladder + appeal: two permanent bans; overturning one keeps the ban.
    const strike1 = await req(worker, env, 'POST', '/api/admin/moderation/strikes', {
      admin: true,
      body: { userId: author.user.userId, strikeType: 'permanent_ban', reason: 'Severe violation 1' },
    });
    const strike2 = await req(worker, env, 'POST', '/api/admin/moderation/strikes', {
      admin: true,
      body: { userId: author.user.userId, strikeType: 'permanent_ban', reason: 'Severe violation 2' },
    });
    const strikeId1 = (strike1.json.strikeId as string);
    const strikeId2 = (strike2.json.strikeId as string);

    const appeal1 = await req(worker, env, 'POST', '/api/community/appeals', {
      cookie: author.cookie,
      body: { strikeId: strikeId1, reason: 'This was a mistake.' },
    });
    assert.equal(appeal1.res.status, 201);

    const resolve1 = await req(worker, env, 'POST', `/api/admin/moderation/appeals/${strikeId1}/resolve`, {
      admin: true,
      body: { outcome: 'overturned' },
    });
    assert.equal(resolve1.res.status, 200);
    const stillBanned = await db
      .prepare('SELECT community_banned_at_ms FROM users WHERE user_id = ?')
      .bind(author.user.userId)
      .first<{ community_banned_at_ms: number | null }>();
    assert.notEqual(stillBanned?.community_banned_at_ms, null, 'One remaining permanent ban must keep the ban');

    const appeal2 = await req(worker, env, 'POST', '/api/community/appeals', {
      cookie: author.cookie,
      body: { strikeId: strikeId2, reason: 'Second appeal.' },
    });
    assert.equal(appeal2.res.status, 201);
    const resolve2 = await req(worker, env, 'POST', `/api/admin/moderation/appeals/${strikeId2}/resolve`, {
      admin: true,
      body: { outcome: 'overturned' },
    });
    assert.equal(resolve2.res.status, 200);
    const cleared = await db
      .prepare('SELECT community_banned_at_ms FROM users WHERE user_id = ?')
      .bind(author.user.userId)
      .first<{ community_banned_at_ms: number | null }>();
    assert.equal(cleared?.community_banned_at_ms, null, 'Ban clears only when no permanent ban remains');
    db.close();
  });

  it('12. Leaderboard nickname reports and expanded report reasons are accepted', async () => {
    const { env, worker } = setupEnv();
    const reporter = await registerUser(worker, env, {
      email: 'reporter12@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'reporter12',
    });
    const target = await registerUser(worker, env, {
      email: 'target12@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'target12',
    });
    await acceptGuidelines(worker, env, reporter.cookie);
    await acceptGuidelines(worker, env, target.cookie);

    const nickReport = await req(worker, env, 'POST', '/api/leaderboard/report-nickname', {
      cookie: reporter.cookie,
      body: { targetUserId: target.user.userId, reason: 'sexual_content', details: 'Inappropriate nickname.' },
    });
    assert.equal(nickReport.res.status, 201);

    // Expanded reasons work on content reports too.
    const post = await createPost(worker, env, target.cookie, 'A post to report for testing reasons.');
    const postId = (post.json.post as { id: string }).id;
    for (const reason of ['eating_disorder_self_harm', 'personal_contact_info', 'under_13', 'illegal_harmful']) {
      const rep = await req(worker, env, 'POST', '/api/community/reports', {
        cookie: reporter.cookie,
        body: { targetType: 'post', targetId: postId, reason },
      });
      // Only the first report from this reporter is new; the rest are duplicates (alreadyReported).
      assert.ok(rep.res.status === 201, `reason ${reason} should be accepted`);
    }
  });

  it('13. AU teen Community access is blocked in production but standing/appeals stay reachable', async () => {
    const { env, worker } = setupEnv();
    const teen = await registerUser(worker, env, {
      email: 'teen-au@example.com',
      birthYear: 2012,
      birthMonth: 6,
      handle: 'teenau',
    });
    await acceptGuidelines(worker, env, teen.cookie);
    const feed = await req(worker, env, 'GET', '/api/community/posts', { cookie: teen.cookie, country: 'AU' });
    assert.equal(feed.res.status, 403);
    assert.equal(feed.json.code, 'REGION_RESTRICTED');

    const standing = await req(worker, env, 'GET', '/api/community/standing', { cookie: teen.cookie, country: 'AU' });
    assert.equal(standing.res.status, 200);

    const usFeed = await req(worker, env, 'GET', '/api/community/posts', { cookie: teen.cookie, country: 'US' });
    assert.equal(usFeed.res.status, 200);
  });
});
