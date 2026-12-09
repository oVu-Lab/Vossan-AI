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
    AI: { run: async () => ({ response: 'safe' }) },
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

  it('9a. Required Workers AI Llama Guard screening skips on Layer 1 reject, transmits ONLY text, maps categories, and supports screening appeals', async () => {
    const capturedCalls: Array<{ model: string; input: Record<string, unknown> }> = [];
    let verdict = 'safe';
    const mockAi = {
      async run(model: string, input: Record<string, unknown>) {
        capturedCalls.push({ model, input });
        return { response: verdict };
      },
    };
    const { db, env, worker } = setupEnv({ AI: mockAi });
    try {
      const user = await registerUser(worker, env, {
        email: 'ai-user@example.com',
        birthYear: 1995,
        birthMonth: 6,
        handle: 'aiuser',
      });
      await acceptGuidelines(worker, env, user.cookie);

      // Layer 1 reject MUST stop before calling Workers AI.
      const l1Blocked = await createPost(worker, env, user.cookie, 'Email me at test@example.com for details');
      assert.equal(l1Blocked.res.status, 400);
      assert.equal(capturedCalls.length, 0, 'Layer 1 rejection must not call Workers AI');

      // Layer 2 pass publishes normally.
      verdict = 'safe';
      const passed = await createPost(worker, env, user.cookie, 'A clean post that passes both layers.');
      assert.equal(passed.res.status, 201);
      assert.equal(capturedCalls.length, 1);

      // Privacy: request payload carries ONLY messages with raw text — no userId, email, handle, ageBand, or IP.
      const payload = capturedCalls[0]!;
      assert.equal(payload.model, '@cf/meta/llama-guard-3-8b');
      assert.deepEqual(Object.keys(payload.input), ['messages']);
      const serialized = JSON.stringify(payload.input);
      const messages = payload.input.messages as Array<{ role: string; content: string }>;
      assert.equal(messages.length, 1);
      assert.equal(messages[0]?.role, 'user');
      assert.equal(messages[0]?.content.includes('A steady morning'), true);
      assert.equal(messages[0]?.content.includes('A clean post that passes both layers.'), true);
      assert.equal(serialized.includes('ai-user@example.com'), false);
      assert.equal(serialized.includes('aiuser'), false);
      assert.equal(serialized.includes(user.user.userId), false);
      assert.equal(serialized.includes('18_plus'), false);
      assert.equal(serialized.includes('198.51.100.55'), false);

      // Layer 2 fail blocks with mapped Community Guidelines category + appealEligible.
      verdict = 'unsafe\nS10';
      const flagged = await createPost(worker, env, user.cookie, 'Another post that Layer 1 allows.');
      assert.equal(flagged.res.status, 400);
      assert.equal(flagged.json.code, 'AI_SAFETY_REJECTED');
      assert.equal(flagged.json.category, 'harassment');
      assert.ok(typeof flagged.json.guidelinesCategory === 'string' && flagged.json.guidelinesCategory.length > 0);
      assert.equal(flagged.json.appealEligible, true);

      // User can request human review via the existing appeals flow.
      const appeal = await req(worker, env, 'POST', '/api/community/appeals', {
        cookie: user.cookie,
        body: {
          reason: 'This post was flagged in error; please review.',
          category: 'harassment',
          targetType: 'post',
        },
      });
      assert.equal(appeal.res.status, 201, `screening appeal should succeed: ${JSON.stringify(appeal.json)}`);

      // Edits (post and comment) are also re-screened.
      const postId = (passed.json.post as { id: string }).id;
      verdict = 'unsafe\nS10';
      const badEdit = await req(worker, env, 'PATCH', `/api/community/posts/${postId}`, {
        cookie: user.cookie,
        body: { title: 'Edited title', body: 'Edited body rejected by Layer 2.' },
      });
      assert.equal(badEdit.res.status, 400);
      assert.equal(badEdit.json.code, 'AI_SAFETY_REJECTED');

      verdict = 'safe';
      const commentRes = await req(worker, env, 'POST', `/api/community/posts/${postId}/comments`, {
        cookie: user.cookie,
        body: { body: 'Clean initial comment.' },
      });
      assert.equal(commentRes.res.status, 201);
      const commentId = (commentRes.json.comment as { id: string }).id;

      verdict = 'unsafe\nS10';
      const badCommentEdit = await req(worker, env, 'PATCH', `/api/community/comments/${commentId}`, {
        cookie: user.cookie,
        body: { body: 'Edited comment rejected by Layer 2.' },
      });
      assert.equal(badCommentEdit.res.status, 400);
      assert.equal(badCommentEdit.json.code, 'AI_SAFETY_REJECTED');
    } finally {
      db.close();
    }
  });

  it('9b. Workers AI error or timeout saves item as pending_review (hidden from feeds) and retries via scheduled cron', async () => {
    let shouldFail = true;
    const flakyAi = {
      async run() {
        if (shouldFail) throw new Error('Workers AI transient outage');
        return { response: 'safe' };
      },
    };
    const { db, env, worker } = setupEnv({ AI: flakyAi });
    try {
      const user = await registerUser(worker, env, {
        email: 'pending@example.com',
        birthYear: 1995,
        birthMonth: 6,
        handle: 'pendinguser',
      });
      await acceptGuidelines(worker, env, user.cookie);

      // Provider error -> saved as pending_review, never published unscreened.
      const pendingRes = await createPost(worker, env, user.cookie, 'Clean post during Workers AI outage.');
      assert.equal(pendingRes.res.status, 202);
      assert.equal(pendingRes.json.pendingReview, true);
      assert.equal(pendingRes.json.message, 'Your post is being reviewed.');

      const feedBefore = await req(worker, env, 'GET', '/api/community/posts', { cookie: user.cookie });
      assert.equal((feedBefore.json.posts as unknown[]).length, 0, 'pending_review post must stay hidden from feeds');

      // Once Workers AI recovers, the scheduled cron retries screening and publishes the post.
      shouldFail = false;
      await worker.scheduled({ cron: '0 3 * * *' }, env);

      const feedAfter = await req(worker, env, 'GET', '/api/community/posts', { cookie: user.cookie });
      assert.equal((feedAfter.json.posts as unknown[]).length, 1, 'cron retry must publish safe pending_review post');
    } finally {
      db.close();
    }
  });

  it('9c. No screening-consent gate exists; disclosure notice is required once before first post, and CSAM sets legal_hold=1 + urgent queue', async () => {
    let verdict = 'safe';
    const mockAi = {
      async run() {
        return { response: verdict };
      },
    };
    const { db, env, worker } = setupEnv({ AI: mockAi });
    try {
      const user = await registerUser(worker, env, {
        email: 'notice@example.com',
        birthYear: 1995,
        birthMonth: 6,
        handle: 'noticeuser',
      });

      // Seed guidelines acceptance without screening_notice_shown_at_ms to test the one-time notice gate directly.
      await db
        .prepare('UPDATE users SET community_guidelines_accepted_at_ms = ? WHERE user_id = ?')
        .bind(NOW_MS, user.user.userId)
        .run();

      const beforeNotice = await createPost(worker, env, user.cookie, 'First post before seeing disclosure notice.');
      assert.equal(beforeNotice.res.status, 403);
      assert.equal(beforeNotice.json.code, 'COMMUNITY_SCREENING_NOTICE_REQUIRED');

      // Acknowledge the one-time disclosure notice (not a consent toggle).
      const ack = await req(worker, env, 'POST', '/api/community/screening-notice/ack', {
        cookie: user.cookie,
        body: {},
      });
      assert.equal(ack.res.status, 200);
      assert.ok(ack.json.screeningNoticeShownAtIso, 'must record disclosure notice timestamp');

      // Even if legacy consent column is cleared/null, posting still works (no consent gate).
      await db
        .prepare('UPDATE users SET community_ai_moderation_consented_at_ms = NULL WHERE user_id = ?')
        .bind(user.user.userId)
        .run();
      const afterNotice = await createPost(worker, env, user.cookie, 'First post after disclosure notice.');
      assert.equal(afterNotice.res.status, 201);

      // CSAM (Llama Guard S4) -> hidden, legal_hold = 1, urgent admin queue, generic rejection only.
      verdict = 'unsafe\nS4';
      const csamRes = await createPost(worker, env, user.cookie, 'Triggering simulated S4 response from mock AI.');
      assert.equal(csamRes.res.status, 400);
      assert.equal(csamRes.json.code, 'MODERATION_REJECTED');
      assert.equal(Boolean(csamRes.json.appealEligible), false);

      const heldPost = await db
        .prepare("SELECT status, legal_hold FROM community_posts WHERE user_id = ? AND legal_hold = 1 LIMIT 1")
        .bind(user.user.userId)
        .first<{ status: string; legal_hold: number }>();
      assert.equal(heldPost?.status, 'hidden_by_moderation');
      assert.equal(heldPost?.legal_hold, 1);

      const urgentReport = await db
        .prepare("SELECT reason, status, admin_note FROM community_reports WHERE reason = 'sexual_content' AND status = 'open' AND admin_note LIKE 'URGENT:%' LIMIT 1")
        .first<{ reason: string; status: string; admin_note: string }>();
      assert.equal(urgentReport?.reason, 'sexual_content');
      assert.equal(urgentReport?.status, 'open');
      assert.match(urgentReport?.admin_note ?? '', /^URGENT:/);

      const urgentAudit = await db
        .prepare("SELECT action, details_json FROM moderation_audit_log WHERE action = 'csam_legal_hold_urgent' LIMIT 1")
        .first<{ action: string; details_json: string }>();
      assert.equal(urgentAudit?.action, 'csam_legal_hold_urgent');
      assert.match(urgentAudit?.details_json ?? '', /"priority":"urgent"/);
    } finally {
      db.close();
    }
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

    // Non-hold content deleted; legal-hold content soft-hidden with title/body
    // PRESERVED INTACT in D1 (mandatory NCMEC / law-enforcement evidence —
    // never overwritten with '[removed]').
    const normalPost = await db
      .prepare('SELECT id FROM community_posts WHERE id = ?')
      .bind('post_normal')
      .first<{ id: string }>();
    assert.equal(normalPost, null);
    const holdPost = await db
      .prepare("SELECT status, title, body, report_count FROM community_posts WHERE id = ?")
      .bind('post_hold')
      .first<{ status: string; title: string; body: string; report_count: number }>();
    assert.equal(holdPost?.status, 'hidden_by_moderation');
    assert.equal(holdPost?.title, 'Hold post');
    assert.equal(holdPost?.body, 'Hold body evidence');
    const holdComment = await db
      .prepare("SELECT status, body FROM community_comments WHERE id = ?")
      .bind('cmt_hold')
      .first<{ status: string; body: string }>();
    assert.equal(holdComment?.status, 'hidden_by_moderation');
    assert.equal(holdComment?.body, 'Hold comment evidence');

    // Legal-hold rows are hidden from ALL public queries: the feed shows
    // nothing from the purged user and the detail read is a 404.
    const viewer = await registerUser(worker, env, {
      email: 'viewer10@example.com',
      birthYear: 2012,
      birthMonth: 6,
      handle: 'viewer10',
    });
    await acceptGuidelines(worker, env, viewer.cookie);
    const feed = await req(worker, env, 'GET', '/api/community/posts', { cookie: viewer.cookie });
    assert.equal(feed.res.status, 200);
    assert.deepEqual(
      (feed.json.posts as Array<{ id: string }>).map((p) => p.id),
      [],
      'No purged-user content may appear in any public feed',
    );
    const detail = await req(worker, env, 'GET', '/api/community/posts/post_hold', { cookie: viewer.cookie });
    assert.equal(detail.res.status, 404, 'Hidden legal-hold post must read as not found');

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

    // Three reports from three freshly registered accounts (< 7 days old)
    // within 15 minutes: brigading is detected purely server-side — no
    // client-supplied flag is sent. NO auto-hide; flag + note recorded.
    for (let i = 0; i < reporters.length; i++) {
      const r = reporters[i];
      const rep = await req(worker, env, 'POST', '/api/community/reports', {
        cookie: r.cookie,
        body: { targetType: 'post', targetId: postId, reason: 'spam' },
      });
      assert.equal(rep.res.status, 201);
      assert.equal(rep.json.targetAutoHidden, false);
      // The signal needs all 3 reports; only the third trips it.
      assert.equal(rep.json.brigadingDetected, i === 2);
    }
    const flaggedRows = await db
      .prepare('SELECT brigading_detected, admin_note FROM community_reports WHERE target_id = ? AND brigading_detected = 1')
      .bind(postId)
      .all<{ brigading_detected: number; admin_note: string }>();
    assert.equal(flaggedRows.results.length, 1, 'Exactly the third report row is flagged as brigading');
    assert.equal(flaggedRows.results[0]?.brigading_detected, 1);
    assert.match(flaggedRows.results[0]?.admin_note ?? '', /brigading/i);

    const feed = await req(worker, env, 'GET', '/api/community/posts', { cookie: author.cookie });
    assert.equal((feed.json.posts as unknown[]).length, 1, 'Brigading must not auto-hide the post');

    // A client-supplied brigading flag is ignored: sending brigadingDetected
    // must not change server-side detection (this target has no organic
    // brigading signal, so nothing is flagged and the threshold still applies).
    const soloPost = await createPost(worker, env, author.cookie, 'A second post, reported once with a fake flag.');
    const soloPostId = (soloPost.json.post as { id: string }).id;
    const fakeFlag = await req(worker, env, 'POST', '/api/community/reports', {
      cookie: reporters[0].cookie,
      body: { targetType: 'post', targetId: soloPostId, reason: 'spam', brigadingDetected: true },
    });
    assert.equal(fakeFlag.res.status, 201);
    assert.equal(fakeFlag.json.brigadingDetected, false, 'Client-supplied brigading flag must be ignored');
    assert.equal(fakeFlag.json.targetAutoHidden, false, 'One report is below the auto-hide threshold');

    // URGENT safety reasons are NEVER protected by brigading: three new
    // accounts reporting the same post as under_13 still auto-hide it.
    const urgentPost = await createPost(worker, env, author.cookie, 'A post reported for an urgent safety reason.');
    const urgentPostId = (urgentPost.json.post as { id: string }).id;
    const urgentReporters = [];
    for (let i = 4; i <= 6; i++) {
      urgentReporters.push(
        await registerUser(worker, env, {
          email: `reporter11-${i}@example.com`,
          birthYear: 1995,
          birthMonth: 6,
          handle: `reporter11-${i}`,
        }),
      );
    }
    for (const u of urgentReporters) await acceptGuidelines(worker, env, u.cookie);
    for (let i = 0; i < urgentReporters.length; i++) {
      const rep = await req(worker, env, 'POST', '/api/community/reports', {
        cookie: urgentReporters[i].cookie,
        body: { targetType: 'post', targetId: urgentPostId, reason: 'under_13' },
      });
      assert.equal(rep.res.status, 201);
      assert.equal(rep.json.brigadingDetected, i === 2, 'Urgent reports still trip brigading detection');
      assert.equal(rep.json.targetAutoHidden, i === 2, 'Urgent reason must auto-hide at the threshold despite brigading');
    }
    const feedAfterUrgent = await req(worker, env, 'GET', '/api/community/posts', { cookie: author.cookie });
    assert.deepEqual(
      (feedAfterUrgent.json.posts as Array<{ id: string }>).map((p) => p.id).sort(),
      [postId, soloPostId].sort(),
      'The urgently reported post must be hidden; the brigading-protected post stays',
    );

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

  it('14. Admin community queue: reports list, post removal preserves content, user ban revokes sessions, appeals list', async () => {
    const { db, env, worker } = setupEnv();
    const author = await registerUser(worker, env, {
      email: 'author14@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'author14',
    });
    const reporter = await registerUser(worker, env, {
      email: 'reporter14@example.com',
      birthYear: 1995,
      birthMonth: 6,
      handle: 'reporter14',
    });
    for (const u of [author, reporter]) await acceptGuidelines(worker, env, u.cookie);
    const post = await createPost(worker, env, author.cookie, 'A post that will be reported and removed.');
    const postId = (post.json.post as { id: string }).id;
    const rep = await req(worker, env, 'POST', '/api/community/reports', {
      cookie: reporter.cookie,
      body: { targetType: 'post', targetId: postId, reason: 'harassment', details: 'Rude post.' },
    });
    assert.equal(rep.res.status, 201);
    const nickRep = await req(worker, env, 'POST', '/api/leaderboard/report-nickname', {
      cookie: reporter.cookie,
      body: { targetUserId: author.user.userId, reason: 'inappropriate', details: 'Bad nickname.' },
    });
    assert.equal(nickRep.res.status, 201);

    // Admin endpoints reject callers without the secret.
    const noSecretReports = await req(worker, env, 'GET', '/api/admin/community/reports');
    assert.equal(noSecretReports.res.status, 403);
    assert.equal(noSecretReports.json.code, 'ADMIN_FORBIDDEN');
    const noSecretAppeals = await req(worker, env, 'GET', '/api/admin/community/appeals');
    assert.equal(noSecretAppeals.res.status, 403);

    // Reports queue: both the content report and the nickname report.
    const queue = await req(worker, env, 'GET', '/api/admin/community/reports', { admin: true });
    assert.equal(queue.res.status, 200);
    const reports = queue.json.reports as Array<Record<string, unknown>>;
    assert.equal(reports.length, 2);
    const contentReport = reports.find((r) => r.targetType === 'post');
    assert.equal(contentReport?.targetId, postId);
    assert.equal(contentReport?.reason, 'harassment');
    assert.equal(contentReport?.targetTitle, 'A steady morning');
    assert.equal(contentReport?.status, 'open');
    const nicknameReport = reports.find((r) => r.targetType === 'leaderboard_nickname');
    assert.equal(nicknameReport?.targetId, author.user.userId);
    assert.equal(nicknameReport?.targetHandle, 'author14');

    // Admin post removal: soft-hide, full title/body preserved, legal hold set, audit written.
    const removed = await req(worker, env, 'POST', `/api/admin/community/posts/${postId}/remove`, {
      admin: true,
      body: { legalHold: true },
    });
    assert.equal(removed.res.status, 200, `remove should succeed: ${JSON.stringify(removed.json)}`);
    assert.equal(removed.json.status, 'hidden_by_moderation');
    assert.equal(removed.json.legalHold, true);
    const removedRow = await db
      .prepare("SELECT status, title, body, legal_hold FROM community_posts WHERE id = ?")
      .bind(postId)
      .first<{ status: string; title: string; body: string; legal_hold: number }>();
    assert.equal(removedRow?.status, 'hidden_by_moderation');
    assert.equal(removedRow?.title, 'A steady morning');
    assert.equal(removedRow?.body, 'A post that will be reported and removed.');
    assert.equal(removedRow?.legal_hold, 1);
    const removeAudit = await db
      .prepare("SELECT action FROM moderation_audit_log WHERE action = 'admin_post_removed' AND target_id = ? LIMIT 1")
      .bind(postId)
      .first<{ action: string }>();
    assert.equal(removeAudit?.action, 'admin_post_removed');
    const feedAfterRemove = await req(worker, env, 'GET', '/api/community/posts', { cookie: reporter.cookie });
    assert.equal((feedAfterRemove.json.posts as unknown[]).length, 0, 'Removed post must leave the public feed');
    const removeMissing = await req(worker, env, 'POST', '/api/admin/community/posts/nope/remove', {
      admin: true,
      body: {},
    });
    assert.equal(removeMissing.res.status, 404);

    // Admin user ban with session revocation: ban set, session revoked, audit written.
    const banned = await req(worker, env, 'POST', `/api/admin/community/users/${author.user.userId}/ban`, {
      admin: true,
      body: { reason: 'Severe violation', revokeSessions: true },
    });
    assert.equal(banned.res.status, 200, `ban should succeed: ${JSON.stringify(banned.json)}`);
    assert.equal(banned.json.revokedSessions, 1);
    const bannedRow = await db
      .prepare('SELECT community_banned_at_ms FROM users WHERE user_id = ?')
      .bind(author.user.userId)
      .first<{ community_banned_at_ms: number | null }>();
    assert.notEqual(bannedRow?.community_banned_at_ms, null);
    const sessionRow = await db
      .prepare('SELECT revoked_at_ms FROM user_sessions WHERE user_id = ? LIMIT 1')
      .bind(author.user.userId)
      .first<{ revoked_at_ms: number | null }>();
    assert.notEqual(sessionRow?.revoked_at_ms, null);
    const banAudit = await db
      .prepare("SELECT action FROM moderation_audit_log WHERE action = 'admin_user_banned' AND target_id = ? LIMIT 1")
      .bind(author.user.userId)
      .first<{ action: string }>();
    assert.equal(banAudit?.action, 'admin_user_banned');
    const banMissing = await req(worker, env, 'POST', '/api/admin/community/users/nope/ban', {
      admin: true,
      body: { reason: 'x' },
    });
    assert.equal(banMissing.res.status, 404);

    // Appeals queue: strike the reporter, let them appeal, list pending.
    const strike = await req(worker, env, 'POST', '/api/admin/moderation/strikes', {
      admin: true,
      body: { userId: reporter.user.userId, strikeType: 'warning', reason: 'First warning' },
    });
    assert.equal(strike.res.status, 201);
    const appeal = await req(worker, env, 'POST', '/api/community/appeals', {
      cookie: reporter.cookie,
      body: { strikeId: strike.json.strikeId, reason: 'Please review.' },
    });
    assert.equal(appeal.res.status, 201);
    const appeals = await req(worker, env, 'GET', '/api/admin/community/appeals', { admin: true });
    assert.equal(appeals.res.status, 200);
    const pendingAppeals = appeals.json.appeals as Array<Record<string, unknown>>;
    assert.equal(pendingAppeals.length, 1);
    assert.equal(pendingAppeals[0].strikeId, strike.json.strikeId);
    assert.equal(pendingAppeals[0].appealStatus, 'pending');
    assert.equal(pendingAppeals[0].userId, reporter.user.userId);
    const appealsAll = await req(worker, env, 'GET', '/api/admin/community/appeals?status=all', { admin: true });
    assert.equal((appealsAll.json.appeals as unknown[]).length, 1);
    db.close();
  });

  it('15. Reserved-nickname and contact-info filtering on registration and profile update', async () => {
    const { db, env, worker } = setupEnv();
    const registerAttempt = async (email: string, displayName: string, handle: string) =>
      req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email,
          password: 'StrongPassword123!',
          displayName,
          handle,
          birthYear: 1995,
          birthMonth: 6,
          termsAcceptance: TERMS_ACCEPTANCE,
        },
      });

    const rejected: Array<{ email: string; displayName: string; handle: string; code: string }> = [
      { email: 'rej-admin@example.com', displayName: 'admin', handle: 'somehandle', code: 'INVALID_DISPLAY_NAME' },
      { email: 'rej-vossan@example.com', displayName: 'Vossan Support', handle: 'support1', code: 'INVALID_DISPLAY_NAME' },
      { email: 'rej-mod@example.com', displayName: 'Good Name', handle: 'moderator', code: 'INVALID_HANDLE' },
      { email: 'rej-official@example.com', displayName: 'Official Vossan', handle: 'off1', code: 'INVALID_DISPLAY_NAME' },
      { email: 'rej-email@example.com', displayName: 'DM me at bob@example.com', handle: 'bob1', code: 'INVALID_DISPLAY_NAME' },
      { email: 'rej-phone@example.com', displayName: 'Call 555-123-4567 now', handle: 'caller1', code: 'INVALID_DISPLAY_NAME' },
      { email: 'rej-url@example.com', displayName: 'See https://example.com', handle: 'linker1', code: 'INVALID_DISPLAY_NAME' },
      { email: 'rej-mention@example.com', displayName: 'Find me @someone', handle: 'finder1', code: 'INVALID_DISPLAY_NAME' },
    ];
    for (const attempt of rejected) {
      const res = await registerAttempt(attempt.email, attempt.displayName, attempt.handle);
      assert.equal(res.res.status, 400, `register ${attempt.email} (${attempt.displayName}/${attempt.handle}) should be rejected`);
      assert.equal(res.json.code, attempt.code);
      const row = await db
        .prepare('SELECT user_id FROM users WHERE email = ? LIMIT 1')
        .bind(attempt.email)
        .first<{ user_id: string }>();
      assert.equal(row, null, 'Rejected registration must create no account row');
    }

    const ok = await registerAttempt('good15@example.com', 'Julian Explorer', 'julian15');
    assert.equal(ok.res.status, 201, `valid registration should succeed: ${JSON.stringify(ok.json)}`);
    const cookie = ok.cookie;

    // PATCH /api/auth/profile enforces the same filter on displayName.
    const patchCases: Array<{ displayName: string; code: string }> = [
      { displayName: 'moderator', code: 'INVALID_DISPLAY_NAME' },
      { displayName: 'admin', code: 'INVALID_DISPLAY_NAME' },
      { displayName: 'vossan', code: 'INVALID_DISPLAY_NAME' },
      { displayName: 'my email is a@b.com', code: 'INVALID_DISPLAY_NAME' },
      { displayName: 'call 555 123 4567', code: 'INVALID_DISPLAY_NAME' },
    ];
    for (const c of patchCases) {
      const patched = await req(worker, env, 'PATCH', '/api/auth/profile', {
        cookie,
        body: { displayName: c.displayName },
      });
      assert.equal(patched.res.status, 400, `PATCH displayName ${c.displayName} should be rejected`);
      assert.equal(patched.json.code, c.code);
    }
    const patchedOk = await req(worker, env, 'PATCH', '/api/auth/profile', {
      cookie,
      body: { displayName: 'New Name' },
    });
    assert.equal(patchedOk.res.status, 200);
    assert.equal((patchedOk.json.user as { displayName: string }).displayName, 'New Name');
    db.close();
  });

  it('16. Self-serve DELETE /api/account preserves legal_hold and open-report posts/comments intact while scrubbing PII and revoking sessions', async () => {
    const { db, env, worker } = setupEnv();
    const { pruneExpiredAccountLifecycleEvents, pruneDeletedAccountTombstones } = await import('./authService');
    const author = await registerUser(worker, env, {
      email: 'selfdel-author@example.com',
      handle: 'selfdelauthor',
      birthYear: 1995,
      birthMonth: 6,
    });
    const reporter = await registerUser(worker, env, {
      email: 'selfdel-reporter@example.com',
      handle: 'selfdelreporter',
      birthYear: 1994,
      birthMonth: 3,
    });
    await req(worker, env, 'POST', '/api/community/guidelines/accept', { cookie: author.cookie, body: {} });
    await req(worker, env, 'POST', '/api/community/guidelines/accept', { cookie: reporter.cookie, body: {} });

    // Create 3 posts: one under legal_hold = 1, one with an open report, one clean/unreported.
    const heldPost = await req(worker, env, 'POST', '/api/community/posts', {
      cookie: author.cookie,
      body: { category: 'accountability', title: 'Held Evidence Title', body: 'Original held evidence body must survive deletion.' },
    });
    assert.equal(heldPost.res.status, 201);
    const heldPostId = (heldPost.json.post as { id: string }).id;
    await db.prepare('UPDATE community_posts SET legal_hold = 1 WHERE id = ?').bind(heldPostId).run();

    const reportedPost = await req(worker, env, 'POST', '/api/community/posts', {
      cookie: author.cookie,
      body: { category: 'question', title: 'Open Report Title', body: 'Original reported body must survive deletion.' },
    });
    assert.equal(reportedPost.res.status, 201);
    const reportedPostId = (reportedPost.json.post as { id: string }).id;
    const repRes = await req(worker, env, 'POST', '/api/community/reports', {
      cookie: reporter.cookie,
      body: { targetType: 'post', targetId: reportedPostId, reason: 'harassment', details: 'Needs review' },
    });
    assert.equal(repRes.res.status, 201);

    const cleanPost = await req(worker, env, 'POST', '/api/community/posts', {
      cookie: author.cookie,
      body: { category: 'milestone', title: 'Clean Post', body: 'Unreported post should be deleted.' },
    });
    assert.equal(cleanPost.res.status, 201);
    const cleanPostId = (cleanPost.json.post as { id: string }).id;

    // Seed an old moderation_audit_log row (> 90 days old) and verify 90-day lifecycle prune never deletes it.
    const oldAuditMs = Date.now() - 120 * 24 * 60 * 60 * 1000;
    await db
      .prepare(
        `INSERT INTO moderation_audit_log (id, actor_user_id, action, target_type, target_id, account_id_hash, details_json, created_at_ms)
         VALUES ('mod_old_120d', NULL, 'admin_post_removed', 'post', ?, ?, '{}', ?)`,
      )
      .bind(heldPostId, 'hash_selfdel_author', oldAuditMs)
      .run();

    // User deletes their own account.
    const delRes = await req(worker, env, 'DELETE', '/api/account', {
      cookie: author.cookie,
      body: { confirm: true },
    });
    assert.equal(delRes.res.status, 200);
    assert.equal(delRes.json.status, 'deleted');

    // Session is revoked and PII is scrubbed on tombstoned users row.
    const meAfter = await req(worker, env, 'GET', '/api/auth/me', { cookie: author.cookie });
    assert.equal(meAfter.json.authenticated, false);
    const userRow = await db
      .prepare('SELECT status, email, display_name, public_bio FROM users WHERE user_id = ? LIMIT 1')
      .bind(author.user.userId)
      .first<{ status: string; email: string; display_name: string; public_bio: string }>();
    assert.equal(userRow?.status, 'deleted');
    assert.equal(userRow?.display_name, 'Deleted Account');
    assert.equal(userRow?.public_bio, '');
    assert.notEqual(userRow?.email, 'selfdel-author@example.com');

    // Public feed & detail return empty / 404 for held & reported posts.
    const feed = await req(worker, env, 'GET', '/api/community/posts', { cookie: reporter.cookie });
    assert.equal(feed.res.status, 200);
    assert.equal((feed.json.posts as unknown[]).length, 0);
    const heldDetail = await req(worker, env, 'GET', `/api/community/posts/${heldPostId}`, { cookie: reporter.cookie });
    assert.equal(heldDetail.res.status, 404);
    const reportedDetail = await req(worker, env, 'GET', `/api/community/posts/${reportedPostId}`, { cookie: reporter.cookie });
    assert.equal(reportedDetail.res.status, 404);

    // D1 still holds original title & body intact with status = 'hidden_by_moderation'; clean post was deleted.
    const heldDb = await db
      .prepare('SELECT status, title, body, legal_hold FROM community_posts WHERE id = ? LIMIT 1')
      .bind(heldPostId)
      .first<{ status: string; title: string; body: string; legal_hold: number }>();
    assert.equal(heldDb?.status, 'hidden_by_moderation');
    assert.equal(heldDb?.title, 'Held Evidence Title');
    assert.equal(heldDb?.body, 'Original held evidence body must survive deletion.');
    assert.equal(heldDb?.legal_hold, 1);

    const reportedDb = await db
      .prepare('SELECT status, title, body FROM community_posts WHERE id = ? LIMIT 1')
      .bind(reportedPostId)
      .first<{ status: string; title: string; body: string }>();
    assert.equal(reportedDb?.status, 'hidden_by_moderation');
    assert.equal(reportedDb?.title, 'Open Report Title');
    assert.equal(reportedDb?.body, 'Original reported body must survive deletion.');

    const cleanDb = await db
      .prepare('SELECT id FROM community_posts WHERE id = ? LIMIT 1')
      .bind(cleanPostId)
      .first<{ id: string }>();
    assert.equal(cleanDb, null);

    // Tombstone GC even 400 days later must NOT cascade-delete a user row that still has held/open-report posts.
    const futureMs = Date.now() + 400 * 24 * 60 * 60 * 1000;
    await pruneDeletedAccountTombstones({ db, nowMs: futureMs, force: true });
    const stillHeld = await db
      .prepare('SELECT title, body FROM community_posts WHERE id = ? LIMIT 1')
      .bind(heldPostId)
      .first<{ title: string; body: string }>();
    assert.equal(stillHeld?.title, 'Held Evidence Title');

    // 90-day lifecycle audit pruning must never prune moderation_audit_log (2-year retention).
    await pruneExpiredAccountLifecycleEvents({ db, nowMs: Date.now(), force: true });
    const auditSurvives = await db
      .prepare("SELECT id FROM moderation_audit_log WHERE id = 'mod_old_120d' LIMIT 1")
      .first<{ id: string }>();
    assert.equal(auditSurvives?.id, 'mod_old_120d');

    db.close();
  });

  it('17. Tombstone GC does not cascade-delete a deleted post author when another user has a legal_hold or open-report child comment', async () => {
    const { db, env, worker } = setupEnv();
    const { pruneDeletedAccountTombstones } = await import('./authService');

    const authorHeld = await registerUser(worker, env, {
      email: 'cascade-author-held@example.com',
      handle: 'cascadeauthorheld',
      birthYear: 1995,
      birthMonth: 6,
    });
    const authorReported = await registerUser(worker, env, {
      email: 'cascade-author-rep@example.com',
      handle: 'cascadeauthorrep',
      birthYear: 1995,
      birthMonth: 7,
    });
    const commenter = await registerUser(worker, env, {
      email: 'cascade-commenter@example.com',
      handle: 'cascadecommenter',
      birthYear: 1994,
      birthMonth: 4,
    });
    const reporter = await registerUser(worker, env, {
      email: 'cascade-reporter@example.com',
      handle: 'cascadereporter',
      birthYear: 1993,
      birthMonth: 2,
    });

    for (const u of [authorHeld, authorReported, commenter, reporter]) {
      await req(worker, env, 'POST', '/api/community/guidelines/accept', { cookie: u.cookie, body: {} });
    }

    // Case A: User A creates a clean post; User B leaves a comment that gets legal_hold = 1.
    const postA = await req(worker, env, 'POST', '/api/community/posts', {
      cookie: authorHeld.cookie,
      body: { category: 'accountability', title: 'Author A Clean Post', body: 'Clean parent post for held child comment.' },
    });
    assert.equal(postA.res.status, 201);
    const postAId = (postA.json.post as { id: string }).id;

    const commentA = await req(worker, env, 'POST', `/api/community/posts/${postAId}/comments`, {
      cookie: commenter.cookie,
      body: { body: 'Third-party comment under legal hold must survive tombstone GC.' },
    });
    assert.equal(commentA.res.status, 201);
    const commentAId = (commentA.json.comment as { id: string }).id;
    await db.prepare('UPDATE community_comments SET legal_hold = 1 WHERE id = ?').bind(commentAId).run();

    // Case B: User A2 creates a clean post; User B leaves a comment that gets an open report.
    const postB = await req(worker, env, 'POST', '/api/community/posts', {
      cookie: authorReported.cookie,
      body: { category: 'question', title: 'Author B Clean Post', body: 'Clean parent post for reported child comment.' },
    });
    assert.equal(postB.res.status, 201);
    const postBId = (postB.json.post as { id: string }).id;

    const commentB = await req(worker, env, 'POST', `/api/community/posts/${postBId}/comments`, {
      cookie: commenter.cookie,
      body: { body: 'Third-party comment with open report must survive tombstone GC.' },
    });
    assert.equal(commentB.res.status, 201);
    const commentBId = (commentB.json.comment as { id: string }).id;
    const reportCommentB = await req(worker, env, 'POST', '/api/community/reports', {
      cookie: reporter.cookie,
      body: { targetType: 'comment', targetId: commentBId, reason: 'harassment', details: 'Needs moderation review' },
    });
    assert.equal(reportCommentB.res.status, 201);

    // Both post authors delete their accounts.
    const delA = await req(worker, env, 'DELETE', '/api/account', {
      cookie: authorHeld.cookie,
      body: { confirm: true },
    });
    assert.equal(delA.res.status, 200);
    const delB = await req(worker, env, 'DELETE', '/api/account', {
      cookie: authorReported.cookie,
      body: { confirm: true },
    });
    assert.equal(delB.res.status, 200);

    // Run tombstone pruning 400 days later: neither author's tombstone nor User B's child comments may be deleted.
    const futureMs = Date.now() + 400 * 24 * 60 * 60 * 1000;
    const gcResult = await pruneDeletedAccountTombstones({ db, nowMs: futureMs, force: true });
    assert.equal(gcResult.ran, true);
    assert.equal(gcResult.deletedCount, 0);

    const userASurvives = await db
      .prepare('SELECT user_id, status FROM users WHERE user_id = ? LIMIT 1')
      .bind(authorHeld.user.userId)
      .first<{ user_id: string; status: string }>();
    assert.equal(userASurvives?.status, 'deleted');

    const userBSurvives = await db
      .prepare('SELECT user_id, status FROM users WHERE user_id = ? LIMIT 1')
      .bind(authorReported.user.userId)
      .first<{ user_id: string; status: string }>();
    assert.equal(userBSurvives?.status, 'deleted');

    const commentASurvives = await db
      .prepare('SELECT id, body, legal_hold FROM community_comments WHERE id = ? LIMIT 1')
      .bind(commentAId)
      .first<{ id: string; body: string; legal_hold: number }>();
    assert.equal(commentASurvives?.id, commentAId);
    assert.equal(commentASurvives?.body, 'Third-party comment under legal hold must survive tombstone GC.');
    assert.equal(commentASurvives?.legal_hold, 1);

    const commentBSurvives = await db
      .prepare('SELECT id, body FROM community_comments WHERE id = ? LIMIT 1')
      .bind(commentBId)
      .first<{ id: string; body: string }>();
    assert.equal(commentBSurvives?.id, commentBId);
    assert.equal(commentBSurvives?.body, 'Third-party comment with open report must survive tombstone GC.');

    db.close();
  });
});
