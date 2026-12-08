import { getEffectiveAgeBand, getCommunitySegmentForAgeBand, type AgeBand, type CommunitySegment } from '../../domain/ageBand';
import { calculateLevelInfo } from '../../domain/gamification';
import {
  checkNormalizedContentSafety,
  PREMIUM_VALIDATION_LIMITS,
  type CommunityCommentRecord,
  type CommunityFeedResponse,
  type CommunityPostCategory,
  type CommunityPostDetailResponse,
  type CommunityPostRecord,
  type CommunityReportReason,
  type PublicCommunityProfile,
} from '../../domain/premiumContracts';
import { generateSessionId } from '../security/cryptoUtils';
import {
  getAiModerationConfig,
  isUrgentAiModerationCategory,
  moderateTextWithAi,
  type AiModerationOutcome,
} from './aiModerationAdapter';
import { writeModerationAuditLog } from './adminModerationService';
import type { D1DatabaseLike, MeridianWorkerEnv } from './types';

/**
 * Premium Community Service (L2 Server, Cloudflare D1).
 *
 * Security & Ownership guarantees:
 * - Strict server-side ownership checks on edit/delete of posts and comments (`user_id === currentUserId`).
 * - Public profile responses expose ONLY controlled public fields (never email, reflections, or Coach data).
 * - Content validation, automated spam/abuse filtering, duplicate-report prevention, and threshold auto-hide moderation.
 */

const VALID_CATEGORIES = new Set<CommunityPostCategory>([
  'milestone',
  'habit_tip',
  'reflection_prompt',
  'accountability',
  'question',
]);

const VALID_REPORT_REASONS = new Set<CommunityReportReason>([
  'spam',
  'harassment',
  'inappropriate',
  'misinformation',
  'other',
  'eating_disorder_self_harm',
  'sexual_content',
  'personal_contact_info',
  'under_13',
  'illegal_harmful',
]);

interface PostJoinedRow {
  id: string;
  user_id: string;
  category: CommunityPostCategory;
  title: string;
  body: string;
  status: 'active' | 'hidden_by_moderation' | 'deleted';
  created_at_ms: number;
  updated_at_ms: number;
  handle: string;
  display_name: string;
  public_bio: string;
  equipped_badge_id: string | null;
  user_created_at_ms: number;
  verified_xp: number;
  comment_count: number;
}

interface CommentJoinedRow {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  status: 'active' | 'hidden_by_moderation' | 'deleted';
  created_at_ms: number;
  updated_at_ms: number;
  handle: string;
  display_name: string;
  public_bio: string;
  equipped_badge_id: string | null;
  user_created_at_ms: number;
  verified_xp: number;
}

export interface UserCommunityContext {
  readonly userId: string;
  readonly ageBand: AgeBand;
  readonly segment: CommunitySegment;
  readonly bannedAtMs: number | null;
  readonly bannedReason: string | null;
  readonly pausedUntilMs: number | null;
  readonly guidelinesAcceptedAtMs: number | null;
  readonly aiModerationConsentedAtMs: number | null;
  readonly aiModerationDeclinedAtMs: number | null;
}

interface UserCommunityRow {
  user_id: string;
  age_band: AgeBand | null;
  turns_18_month: string | null;
  community_banned_at_ms: number | null;
  community_banned_reason: string | null;
  community_paused_until_ms: number | null;
  community_guidelines_accepted_at_ms: number | null;
  community_ai_moderation_consented_at_ms: number | null;
  community_ai_moderation_declined_at_ms: number | null;
}

export async function getUserCommunityContext(
  db: D1DatabaseLike,
  userId: string,
  nowMs?: number,
): Promise<UserCommunityContext | null> {
  const row = await db
    .prepare(
      `SELECT user_id, age_band, turns_18_month, community_banned_at_ms, community_banned_reason,
              community_paused_until_ms, community_guidelines_accepted_at_ms,
              community_ai_moderation_consented_at_ms, community_ai_moderation_declined_at_ms
       FROM users WHERE user_id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<UserCommunityRow>();
  if (!row) return null;
  const now = nowMs ?? Date.now();
  const effective = getEffectiveAgeBand(
    { ageBand: row.age_band, turns18Month: row.turns_18_month },
    new Date(now),
  );
  return {
    userId: row.user_id,
    ageBand: effective.ageBand,
    segment: getCommunitySegmentForAgeBand(effective.ageBand),
    bannedAtMs: row.community_banned_at_ms,
    bannedReason: row.community_banned_reason,
    pausedUntilMs: row.community_paused_until_ms,
    guidelinesAcceptedAtMs: row.community_guidelines_accepted_at_ms,
    aiModerationConsentedAtMs: row.community_ai_moderation_consented_at_ms,
    aiModerationDeclinedAtMs: row.community_ai_moderation_declined_at_ms,
  };
}

export type CommunityGateFailure =
  | { ok: false; status: 403; code: 'COMMUNITY_BANNED'; message: string }
  | { ok: false; status: 403; code: 'COMMUNITY_PAUSED'; message: string }
  | { ok: false; status: 403; code: 'COMMUNITY_GUIDELINES_REQUIRED'; message: string }
  | { ok: false; status: 403; code: 'COMMUNITY_MODERATION_CONSENT_REQUIRED'; message: string };

/**
 * Standing gates for any Community write (create/update post or comment).
 * Order: ban -> pause -> guidelines -> (Layer 2 consent, only when the
 * operator configured AI moderation). Layer 1 safety runs separately in the
 * content check; it is never gated behind consent.
 *
 * Consent withdrawal pauses posting: when AI moderation is configured, a user
 * whose consent is absent — never given OR withdrawn (`consentedAtMs === null`)
 * — cannot post or comment until they re-confirm. The local workspace and
 * `/api/account/export` are never gated by this check.
 */
export function checkCommunityStandingGate(
  ctx: UserCommunityContext,
  nowMs: number,
  aiModerationConfigured: boolean,
): { ok: true } | CommunityGateFailure {
  if (ctx.bannedAtMs !== null) {
    return {
      ok: false,
      status: 403,
      code: 'COMMUNITY_BANNED',
      message: 'Your Community access has been permanently removed. You can appeal from Profile > Account Standing, or email vossan.contact@gmail.com with the subject [APPEAL].',
    };
  }
  if (ctx.pausedUntilMs !== null && nowMs < ctx.pausedUntilMs) {
    return {
      ok: false,
      status: 403,
      code: 'COMMUNITY_PAUSED',
      message: `Community posting is paused until ${new Date(ctx.pausedUntilMs).toLocaleString()}. You can appeal from Profile > Account Standing.`,
    };
  }
  if (ctx.guidelinesAcceptedAtMs === null) {
    return {
      ok: false,
      status: 403,
      code: 'COMMUNITY_GUIDELINES_REQUIRED',
      message: 'Please read and accept the Community Guidelines before posting.',
    };
  }
  // When AI moderation is configured, consent must be currently held: a user
  // who never consented OR who withdrew consent (consentedAtMs === null either
  // way) cannot post or comment until they re-confirm. Withdrawing consent
  // pauses new Community writes; it does not touch the local workspace or
  // account export, which are never gated here.
  if (aiModerationConfigured && ctx.aiModerationConsentedAtMs === null) {
    return {
      ok: false,
      status: 403,
      code: 'COMMUNITY_MODERATION_CONSENT_REQUIRED',
      message:
        ctx.aiModerationDeclinedAtMs !== null
          ? 'You withdrew AI screening consent, so new Community posts and comments are paused. Re-confirm AI screening in Profile > Account Standing to post again. Your local workspace and account export keep working.'
          : 'AI screening is enabled for Community posts. Please confirm or decline AI screening in Profile > Account Standing before posting.',
    };
  }
  return { ok: true };
}

/** Layer 1 (deterministic, always-on) + Layer 2 (optional AI) content check. */
async function checkCommunityContent(params: {
  db: D1DatabaseLike;
  userId: string;
  text: string;
  isTeenSegment: boolean;
  aiModerationConsented: boolean;
  env?: MeridianWorkerEnv;
  fetchImpl?: typeof fetch;
  nowMs: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  // Layer 1 is authoritative and always runs first.
  const layer1 = checkNormalizedContentSafety(params.text, { isTeenSegment: params.isTeenSegment });
  if (!layer1.allowed) {
    return { ok: false, status: 400, code: 'MODERATION_REJECTED', message: layer1.reason! };
  }
  // Layer 2 runs only when the operator configured it AND the user consented.
  const config = params.env ? getAiModerationConfig(params.env) : null;
  if (!config || !params.aiModerationConsented) return { ok: true };
  const outcome: AiModerationOutcome = await moderateTextWithAi(params.text, config, params.fetchImpl);
  if (outcome.kind === 'flagged') {
    const urgent = outcome.categories.some((c) => isUrgentAiModerationCategory(c));
    if (urgent) {
      // Severe / CSAM / self-harm: urgent audit entry, no hard delete.
      await writeModerationAuditLog({
        db: params.db,
        actorUserId: null,
        action: 'ai_moderation_urgent_flag',
        targetType: 'user',
        targetId: params.userId,
        details: { categories: outcome.categories },
        nowMs: params.nowMs,
      }).catch(() => {});
    }
    return {
      ok: false,
      status: 400,
      code: 'AI_SAFETY_REJECTED',
      message: urgent
        ? 'This content was flagged by automated safety screening. If you are struggling, call or text 988 (US Suicide & Crisis Lifeline) or text HOME to 741741. If you are in immediate danger, call 911.'
        : 'This content was flagged by automated safety screening. Please revise and try again.',
    };
  }
  if (outcome.kind === 'provider_error') {
    if (config.failClosed) {
      return {
        ok: false,
        status: 503,
        code: 'MODERATION_SERVICE_UNAVAILABLE',
        message: 'Automated safety screening is temporarily unavailable. Please try again shortly.',
      };
    }
    // Fail-open: fall back to Layer 1 (already passed) + audit warning.
    await writeModerationAuditLog({
      db: params.db,
      actorUserId: null,
      action: 'ai_moderation_provider_error',
      targetType: 'user',
      targetId: params.userId,
      details: { message: outcome.message },
      nowMs: params.nowMs,
    }).catch(() => {});
  }
  return { ok: true };
}

function buildPublicProfile(row: {
  user_id: string;
  handle: string;
  display_name: string;
  public_bio: string;
  equipped_badge_id: string | null;
  user_created_at_ms: number;
  verified_xp: number;
  post_count?: number;
}): PublicCommunityProfile {
  const verifiedXp = Number(row.verified_xp ?? 0);
  const levelInfo = calculateLevelInfo(verifiedXp);
  return {
    userId: row.user_id,
    handle: row.handle,
    displayName: row.display_name,
    bio: row.public_bio ?? '',
    level: levelInfo.level,
    title: levelInfo.title,
    equippedBadgeId: row.equipped_badge_id ?? null,
    verifiedXp,
    joinedAtIso: new Date(Number(row.user_created_at_ms)).toISOString(),
    ...(row.post_count !== undefined ? { postCount: Number(row.post_count) } : {}),
  };
}

function mapPostRow(row: PostJoinedRow, currentUserId: string): CommunityPostRecord {
  return {
    id: row.id,
    author: buildPublicProfile(row),
    category: row.category,
    title: row.title,
    body: row.body,
    status: row.status === 'hidden_by_moderation' ? 'hidden_by_moderation' : 'active',
    commentCount: Number(row.comment_count ?? 0),
    isOwnPost: row.user_id === currentUserId,
    edited: Number(row.updated_at_ms) > Number(row.created_at_ms),
    createdAtIso: new Date(Number(row.created_at_ms)).toISOString(),
    updatedAtIso: new Date(Number(row.updated_at_ms)).toISOString(),
  };
}

function mapCommentRow(row: CommentJoinedRow, currentUserId: string): CommunityCommentRecord {
  return {
    id: row.id,
    postId: row.post_id,
    author: buildPublicProfile(row),
    body: row.body,
    status: row.status === 'hidden_by_moderation' ? 'hidden_by_moderation' : 'active',
    isOwnComment: row.user_id === currentUserId,
    edited: Number(row.updated_at_ms) > Number(row.created_at_ms),
    createdAtIso: new Date(Number(row.created_at_ms)).toISOString(),
    updatedAtIso: new Date(Number(row.updated_at_ms)).toISOString(),
  };
}

export async function listCommunityPosts(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  page?: number;
  pageSize?: number;
  category?: string;
  /** Viewer segment for zero cross-segment visibility ('teen' | 'adult'). */
  viewerSegment?: CommunitySegment;
}): Promise<CommunityFeedResponse> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.max(
    1,
    Math.min(Math.floor(params.pageSize ?? 15), PREMIUM_VALIDATION_LIMITS.maxCommunityPageSize),
  );
  const offset = (page - 1) * pageSize;
  const filterCategory =
    params.category && VALID_CATEGORIES.has(params.category as CommunityPostCategory)
      ? params.category
      : null;

  const segmentFilter = params.viewerSegment ?? null;
  const countRow = await params.db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM community_posts p
       JOIN users u ON u.user_id = p.user_id
       WHERE p.status = 'active' AND u.status = 'active' AND (? IS NULL OR p.category = ?)
         AND (? IS NULL OR p.segment = ?)
         AND NOT EXISTS (SELECT 1 FROM community_user_blocks b WHERE b.blocker_user_id = ? AND b.blocked_user_id = p.user_id)`,
    )
    .bind(filterCategory, filterCategory, segmentFilter, segmentFilter, params.currentUserId)
    .first<{ cnt: number }>();

  const rowsRes = await params.db
    .prepare(
      `SELECT
        p.id, p.user_id, p.category, p.title, p.body, p.status, p.created_at_ms, p.updated_at_ms,
        u.handle, u.display_name, u.public_bio, u.equipped_badge_id, u.created_at_ms AS user_created_at_ms,
        COALESCE((SELECT SUM(xp_amount) FROM xp_ledger_entries x WHERE x.user_id = u.user_id AND x.status = 'committed'), 0) AS verified_xp,
        COALESCE((SELECT COUNT(*) FROM community_comments c WHERE c.post_id = p.id AND c.status = 'active'), 0) AS comment_count
      FROM community_posts p
      JOIN users u ON u.user_id = p.user_id
      WHERE p.status = 'active' AND u.status = 'active' AND (? IS NULL OR p.category = ?)
        AND (? IS NULL OR p.segment = ?)
        AND NOT EXISTS (SELECT 1 FROM community_user_blocks b WHERE b.blocker_user_id = ? AND b.blocked_user_id = p.user_id)
      ORDER BY p.created_at_ms DESC
      LIMIT ? OFFSET ?`,
    )
    .bind(filterCategory, filterCategory, segmentFilter, segmentFilter, params.currentUserId, pageSize, offset)
    .all<PostJoinedRow>();

  const totalCount = Number(countRow?.cnt ?? 0);
  return {
    page,
    pageSize,
    totalCount,
    hasMore: offset + pageSize < totalCount,
    posts: rowsRes.results.map((r) => mapPostRow(r, params.currentUserId)),
  };
}

export async function getCommunityPostDetail(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  postId: string;
  commentsPage?: number;
  commentsPageSize?: number;
  /** Viewer segment; a post from the other segment reads as not found. */
  viewerSegment?: CommunitySegment;
}): Promise<CommunityPostDetailResponse | null> {
  const commentsPage = Math.max(1, Math.floor(params.commentsPage ?? 1));
  const commentsPageSize = Math.max(
    1,
    Math.min(Math.floor(params.commentsPageSize ?? 20), PREMIUM_VALIDATION_LIMITS.maxCommunityPageSize),
  );
  const offset = (commentsPage - 1) * commentsPageSize;

  const postRow = await params.db
    .prepare(
      `SELECT
        p.id, p.user_id, p.category, p.title, p.body, p.status, p.created_at_ms, p.updated_at_ms,
        u.handle, u.display_name, u.public_bio, u.equipped_badge_id, u.created_at_ms AS user_created_at_ms,
        COALESCE((SELECT SUM(xp_amount) FROM xp_ledger_entries x WHERE x.user_id = u.user_id AND x.status = 'committed'), 0) AS verified_xp,
        COALESCE((SELECT COUNT(*) FROM community_comments c WHERE c.post_id = p.id AND c.status = 'active'), 0) AS comment_count
      FROM community_posts p
      JOIN users u ON u.user_id = p.user_id
      WHERE p.id = ? AND p.status = 'active' AND u.status = 'active'
        AND (? IS NULL OR p.segment = ?)
      LIMIT 1`,
    )
    .bind(params.postId, params.viewerSegment ?? null, params.viewerSegment ?? null)
    .first<PostJoinedRow>();

  if (!postRow) return null;

  const commentsRes = await params.db
    .prepare(
      `SELECT
        c.id, c.post_id, c.user_id, c.body, c.status, c.created_at_ms, c.updated_at_ms,
        u.handle, u.display_name, u.public_bio, u.equipped_badge_id, u.created_at_ms AS user_created_at_ms,
        COALESCE((SELECT SUM(xp_amount) FROM xp_ledger_entries x WHERE x.user_id = u.user_id AND x.status = 'committed'), 0) AS verified_xp
      FROM community_comments c
      JOIN users u ON u.user_id = c.user_id
      WHERE c.post_id = ? AND c.status = 'active' AND u.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM community_user_blocks b WHERE b.blocker_user_id = ? AND b.blocked_user_id = c.user_id)
      ORDER BY c.created_at_ms ASC
      LIMIT ? OFFSET ?`,
    )
    .bind(params.postId, params.currentUserId, commentsPageSize + 1, offset)
    .all<CommentJoinedRow>();

  const commentsHasMore = commentsRes.results.length > commentsPageSize;
  const pageComments = commentsHasMore ? commentsRes.results.slice(0, commentsPageSize) : commentsRes.results;

  return {
    post: mapPostRow(postRow, params.currentUserId),
    comments: pageComments.map((c) => mapCommentRow(c, params.currentUserId)),
    commentsPage,
    commentsPageSize,
    commentsHasMore,
  };
}

export async function createCommunityPost(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  category: string;
  title: string;
  body: string;
  nowMs?: number;
  env?: MeridianWorkerEnv;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; post: CommunityPostRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const standing = await getUserCommunityContext(params.db, params.currentUserId, nowMs);
  if (!standing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Account not found.' };
  }
  const gate = checkCommunityStandingGate(standing, nowMs, params.env ? getAiModerationConfig(params.env) !== null : false);
  if (!gate.ok) {
    return { ok: false, status: gate.status, code: gate.code, message: gate.message };
  }
  if (!VALID_CATEGORIES.has(params.category as CommunityPostCategory)) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Invalid post category.' };
  }
  const title = params.title.trim();
  const body = params.body.trim();
  if (
    title.length < PREMIUM_VALIDATION_LIMITS.minPostTitleLength ||
    title.length > PREMIUM_VALIDATION_LIMITS.maxPostTitleLength
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: `Title must be between ${PREMIUM_VALIDATION_LIMITS.minPostTitleLength} and ${PREMIUM_VALIDATION_LIMITS.maxPostTitleLength} characters.`,
    };
  }
  if (
    body.length < PREMIUM_VALIDATION_LIMITS.minPostBodyLength ||
    body.length > PREMIUM_VALIDATION_LIMITS.maxPostBodyLength
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: `Post body must be between ${PREMIUM_VALIDATION_LIMITS.minPostBodyLength} and ${PREMIUM_VALIDATION_LIMITS.maxPostBodyLength} characters.`,
    };
  }

  // Layer 1 (always-on) + Layer 2 (optional AI, consented users only).
  const contentCheck = await checkCommunityContent({
    db: params.db,
    userId: params.currentUserId,
    text: `${title}\n${body}`,
    isTeenSegment: standing.segment === 'teen',
    aiModerationConsented: standing.aiModerationConsentedAtMs !== null,
    env: params.env,
    fetchImpl: params.fetchImpl,
    nowMs,
  });
  if (!contentCheck.ok) {
    return { ok: false, status: contentCheck.status, code: contentCheck.code, message: contentCheck.message };
  }

  const id = `post_${generateSessionId().slice(0, 18)}`;
  await params.db
    .prepare(
      `INSERT INTO community_posts (id, user_id, category, title, body, status, segment, report_count, created_at_ms, updated_at_ms)
       VALUES (?, ?, ?, ?, ?, 'active', ?, 0, ?, ?)`,
    )
    .bind(id, params.currentUserId, params.category, title, body, standing.segment, nowMs, nowMs)
    .run();

  const detail = await getCommunityPostDetail({
    db: params.db,
    currentUserId: params.currentUserId,
    postId: id,
    viewerSegment: standing.segment,
  });
  return { ok: true, post: detail!.post };
}

export async function updateCommunityPost(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  postId: string;
  title?: string;
  body?: string;
  category?: string;
  nowMs?: number;
  env?: MeridianWorkerEnv;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; post: CommunityPostRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const standing = await getUserCommunityContext(params.db, params.currentUserId, nowMs);
  if (!standing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Account not found.' };
  }
  const gate = checkCommunityStandingGate(standing, nowMs, params.env ? getAiModerationConfig(params.env) !== null : false);
  if (!gate.ok) {
    return { ok: false, status: gate.status, code: gate.code, message: gate.message };
  }
  const existing = await params.db
    .prepare('SELECT id, user_id, category, title, body, status FROM community_posts WHERE id = ? LIMIT 1')
    .bind(params.postId)
    .first<{ id: string; user_id: string; category: CommunityPostCategory; title: string; body: string; status: string }>();

  if (!existing || existing.status === 'deleted') {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Post not found.' };
  }
  if (existing.user_id !== params.currentUserId) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'You can only edit your own posts.' };
  }

  const nextCategory =
    params.category !== undefined
      ? VALID_CATEGORIES.has(params.category as CommunityPostCategory)
        ? params.category
        : null
      : existing.category;
  if (!nextCategory) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Invalid post category.' };
  }
  const nextTitle = params.title !== undefined ? params.title.trim() : existing.title;
  const nextBody = params.body !== undefined ? params.body.trim() : existing.body;

  if (
    nextTitle.length < PREMIUM_VALIDATION_LIMITS.minPostTitleLength ||
    nextTitle.length > PREMIUM_VALIDATION_LIMITS.maxPostTitleLength ||
    nextBody.length < PREMIUM_VALIDATION_LIMITS.minPostBodyLength ||
    nextBody.length > PREMIUM_VALIDATION_LIMITS.maxPostBodyLength
  ) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Post title or body length is out of bounds.' };
  }

  const contentCheck = await checkCommunityContent({
    db: params.db,
    userId: params.currentUserId,
    text: `${nextTitle}\n${nextBody}`,
    isTeenSegment: standing.segment === 'teen',
    aiModerationConsented: standing.aiModerationConsentedAtMs !== null,
    env: params.env,
    fetchImpl: params.fetchImpl,
    nowMs,
  });
  if (!contentCheck.ok) {
    return { ok: false, status: contentCheck.status, code: contentCheck.code, message: contentCheck.message };
  }

  // Keep the prior body for moderation review when the post text changes.
  if (nextBody !== existing.body || nextTitle !== existing.title) {
    await params.db
      .prepare(
        `INSERT INTO community_content_edits (id, content_type, content_id, user_id, previous_body, edited_at_ms)
         VALUES (?, 'post', ?, ?, ?, ?)`,
      )
      .bind(`edit_${generateSessionId().slice(0, 18)}`, params.postId, params.currentUserId, `${existing.title}\n${existing.body}`, nowMs)
      .run();
  }

  await params.db
    .prepare('UPDATE community_posts SET category = ?, title = ?, body = ?, updated_at_ms = ? WHERE id = ? AND user_id = ?')
    .bind(nextCategory, nextTitle, nextBody, nowMs, params.postId, params.currentUserId)
    .run();

  const detail = await getCommunityPostDetail({
    db: params.db,
    currentUserId: params.currentUserId,
    postId: params.postId,
    viewerSegment: standing.segment,
  });
  return { ok: true, post: detail!.post };
}

export async function deleteCommunityPost(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  postId: string;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const existing = await params.db
    .prepare('SELECT id, user_id, status FROM community_posts WHERE id = ? LIMIT 1')
    .bind(params.postId)
    .first<{ id: string; user_id: string; status: string }>();

  if (!existing || existing.status === 'deleted') {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Post not found.' };
  }
  if (existing.user_id !== params.currentUserId) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'You can only delete your own posts.' };
  }

  await params.db.batch([
    params.db
      .prepare("UPDATE community_posts SET status = 'deleted', deleted_at_ms = ?, updated_at_ms = ? WHERE id = ? AND user_id = ?")
      .bind(nowMs, nowMs, params.postId, params.currentUserId),
    params.db
      .prepare("UPDATE community_comments SET status = 'deleted', deleted_at_ms = ?, updated_at_ms = ? WHERE post_id = ?")
      .bind(nowMs, nowMs, params.postId),
  ]);
  return { ok: true };
}

export async function createCommunityComment(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  postId: string;
  body: string;
  nowMs?: number;
  env?: MeridianWorkerEnv;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; comment: CommunityCommentRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const standing = await getUserCommunityContext(params.db, params.currentUserId, nowMs);
  if (!standing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Account not found.' };
  }
  const gate = checkCommunityStandingGate(standing, nowMs, params.env ? getAiModerationConfig(params.env) !== null : false);
  if (!gate.ok) {
    return { ok: false, status: gate.status, code: gate.code, message: gate.message };
  }
  const post = await params.db
    .prepare("SELECT id, segment FROM community_posts WHERE id = ? AND status = 'active' LIMIT 1")
    .bind(params.postId)
    .first<{ id: string; segment: string }>();
  if (!post || post.segment !== standing.segment) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Post not found.' };
  }

  const body = params.body.trim();
  if (
    body.length < PREMIUM_VALIDATION_LIMITS.minCommentBodyLength ||
    body.length > PREMIUM_VALIDATION_LIMITS.maxCommentBodyLength
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: `Comment must be between ${PREMIUM_VALIDATION_LIMITS.minCommentBodyLength} and ${PREMIUM_VALIDATION_LIMITS.maxCommentBodyLength} characters.`,
    };
  }
  const contentCheck = await checkCommunityContent({
    db: params.db,
    userId: params.currentUserId,
    text: body,
    isTeenSegment: standing.segment === 'teen',
    aiModerationConsented: standing.aiModerationConsentedAtMs !== null,
    env: params.env,
    fetchImpl: params.fetchImpl,
    nowMs,
  });
  if (!contentCheck.ok) {
    return { ok: false, status: contentCheck.status, code: contentCheck.code, message: contentCheck.message };
  }

  const id = `cmt_${generateSessionId().slice(0, 18)}`;
  await params.db
    .prepare(
      `INSERT INTO community_comments (id, post_id, user_id, body, status, report_count, created_at_ms, updated_at_ms)
       VALUES (?, ?, ?, ?, 'active', 0, ?, ?)`,
    )
    .bind(id, params.postId, params.currentUserId, body, nowMs, nowMs)
    .run();

  const row = await params.db
    .prepare(
      `SELECT
        c.id, c.post_id, c.user_id, c.body, c.status, c.created_at_ms, c.updated_at_ms,
        u.handle, u.display_name, u.public_bio, u.equipped_badge_id, u.created_at_ms AS user_created_at_ms,
        COALESCE((SELECT SUM(xp_amount) FROM xp_ledger_entries x WHERE x.user_id = u.user_id AND x.status = 'committed'), 0) AS verified_xp
      FROM community_comments c
      JOIN users u ON u.user_id = c.user_id
      WHERE c.id = ? LIMIT 1`,
    )
    .bind(id)
    .first<CommentJoinedRow>();

  return { ok: true, comment: mapCommentRow(row!, params.currentUserId) };
}

export async function updateCommunityComment(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  commentId: string;
  body: string;
  nowMs?: number;
  env?: MeridianWorkerEnv;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; comment: CommunityCommentRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const standing = await getUserCommunityContext(params.db, params.currentUserId, nowMs);
  if (!standing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Account not found.' };
  }
  const gate = checkCommunityStandingGate(standing, nowMs, params.env ? getAiModerationConfig(params.env) !== null : false);
  if (!gate.ok) {
    return { ok: false, status: gate.status, code: gate.code, message: gate.message };
  }
  const existing = await params.db
    .prepare('SELECT id, user_id, body, status FROM community_comments WHERE id = ? LIMIT 1')
    .bind(params.commentId)
    .first<{ id: string; user_id: string; body: string; status: string }>();

  if (!existing || existing.status === 'deleted') {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Comment not found.' };
  }
  if (existing.user_id !== params.currentUserId) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'You can only edit your own comments.' };
  }

  const body = params.body.trim();
  if (
    body.length < PREMIUM_VALIDATION_LIMITS.minCommentBodyLength ||
    body.length > PREMIUM_VALIDATION_LIMITS.maxCommentBodyLength
  ) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Comment length is out of bounds.' };
  }
  const contentCheck = await checkCommunityContent({
    db: params.db,
    userId: params.currentUserId,
    text: body,
    isTeenSegment: standing.segment === 'teen',
    aiModerationConsented: standing.aiModerationConsentedAtMs !== null,
    env: params.env,
    fetchImpl: params.fetchImpl,
    nowMs,
  });
  if (!contentCheck.ok) {
    return { ok: false, status: contentCheck.status, code: contentCheck.code, message: contentCheck.message };
  }

  // Record the prior comment body for moderation review (PR 3, Item 3).
  if (body !== existing.body) {
    await params.db
      .prepare(
        `INSERT INTO community_content_edits (id, content_type, content_id, user_id, previous_body, edited_at_ms)
         VALUES (?, 'comment', ?, ?, ?, ?)`,
      )
      .bind(`edit_${generateSessionId().slice(0, 18)}`, params.commentId, params.currentUserId, existing.body, nowMs)
      .run();
  }

  await params.db
    .prepare('UPDATE community_comments SET body = ?, updated_at_ms = ? WHERE id = ? AND user_id = ?')
    .bind(body, nowMs, params.commentId, params.currentUserId)
    .run();

  const row = await params.db
    .prepare(
      `SELECT
        c.id, c.post_id, c.user_id, c.body, c.status, c.created_at_ms, c.updated_at_ms,
        u.handle, u.display_name, u.public_bio, u.equipped_badge_id, u.created_at_ms AS user_created_at_ms,
        COALESCE((SELECT SUM(xp_amount) FROM xp_ledger_entries x WHERE x.user_id = u.user_id AND x.status = 'committed'), 0) AS verified_xp
      FROM community_comments c
      JOIN users u ON u.user_id = c.user_id
      WHERE c.id = ? LIMIT 1`,
    )
    .bind(params.commentId)
    .first<CommentJoinedRow>();

  return { ok: true, comment: mapCommentRow(row!, params.currentUserId) };
}

export async function deleteCommunityComment(params: {
  db: D1DatabaseLike;
  currentUserId: string;
  commentId: string;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const existing = await params.db
    .prepare('SELECT id, user_id, status FROM community_comments WHERE id = ? LIMIT 1')
    .bind(params.commentId)
    .first<{ id: string; user_id: string; status: string }>();

  if (!existing || existing.status === 'deleted') {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Comment not found.' };
  }
  if (existing.user_id !== params.currentUserId) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'You can only delete your own comments.' };
  }

  await params.db
    .prepare("UPDATE community_comments SET status = 'deleted', deleted_at_ms = ?, updated_at_ms = ? WHERE id = ? AND user_id = ?")
    .bind(nowMs, nowMs, params.commentId, params.currentUserId)
    .run();

  return { ok: true };
}

/**
 * Urgent safety report reasons. Brigading must NEVER suppress auto-hide or
 * urgent handling for these — a coordinated flood cannot protect content
 * reported for child safety, sexual content, self-harm, or illegal harm.
 */
export const URGENT_REPORT_REASONS: ReadonlySet<CommunityReportReason> = new Set([
  'under_13',
  'sexual_content',
  'eating_disorder_self_harm',
  'illegal_harmful',
]);

const BRIGADING_WINDOW_MS = 15 * 60 * 1000;
const BRIGADING_MIN_REPORTS = 3;
const BRIGADING_NEW_ACCOUNT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Server-side brigading signal: >= 3 reports on the same target within 15
 * minutes from accounts created less than 7 days ago. Never derived from a
 * client-supplied value.
 */
export async function detectBrigading(params: {
  db: D1DatabaseLike;
  targetType: 'post' | 'comment';
  targetId: string;
  nowMs: number;
}): Promise<boolean> {
  const row = await params.db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM community_reports r
       JOIN users u ON u.user_id = r.reporter_user_id
       WHERE r.target_type = ? AND r.target_id = ?
         AND r.created_at_ms >= ? AND u.created_at_ms >= ?`,
    )
    .bind(
      params.targetType,
      params.targetId,
      params.nowMs - BRIGADING_WINDOW_MS,
      params.nowMs - BRIGADING_NEW_ACCOUNT_MAX_AGE_MS,
    )
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0) >= BRIGADING_MIN_REPORTS;
}

export async function reportCommunityContent(params: {
  db: D1DatabaseLike;
  reporterUserId: string;
  targetType: 'post' | 'comment';
  targetId: string;
  reason: string;
  details?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; reportId: string; targetAutoHidden: boolean; alreadyReported: boolean; brigadingDetected: boolean }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.targetType !== 'post' && params.targetType !== 'comment') {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'targetType must be "post" or "comment".' };
  }
  if (!VALID_REPORT_REASONS.has(params.reason as CommunityReportReason)) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Invalid report reason.' };
  }

  const table = params.targetType === 'post' ? 'community_posts' : 'community_comments';
  const target = await params.db
    .prepare(`SELECT id, user_id, status FROM ${table} WHERE id = ? LIMIT 1`)
    .bind(params.targetId)
    .first<{ id: string; user_id: string; status: string }>();

  if (!target || target.status === 'deleted') {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Target content not found.' };
  }
  if (target.user_id === params.reporterUserId) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'You cannot report your own content.' };
  }

  const existingReport = await params.db
    .prepare(
      'SELECT id FROM community_reports WHERE reporter_user_id = ? AND target_type = ? AND target_id = ? LIMIT 1',
    )
    .bind(params.reporterUserId, params.targetType, params.targetId)
    .first<{ id: string }>();

  if (existingReport) {
    return { ok: true, reportId: existingReport.id, targetAutoHidden: false, alreadyReported: true, brigadingDetected: false };
  }

  const reportId = `rpt_${generateSessionId().slice(0, 18)}`;
  const details = (params.details ?? '').trim().slice(0, PREMIUM_VALIDATION_LIMITS.maxReportDetailsLength);

  await params.db
    .prepare(
      `INSERT INTO community_reports (id, reporter_user_id, target_type, target_id, reason, details, status, brigading_detected, admin_note, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, 'open', 0, '', ?)`,
    )
    .bind(reportId, params.reporterUserId, params.targetType, params.targetId, params.reason, details, nowMs)
    .run();

  // Brigading is computed PURELY server-side — a client-supplied
  // `brigadingDetected` value is never accepted (the route does not forward
  // one). Signal: >= 3 reports on the same target within 15 minutes from
  // accounts created less than 7 days ago (the count includes the report just
  // inserted above). When brigading is detected the content is NOT
  // auto-hidden; the report is flagged + noted for admin review instead —
  // EXCEPT for urgent safety reasons (under_13, sexual_content,
  // eating_disorder_self_harm, illegal_harmful), where brigading must NEVER
  // suppress auto-hide or urgent handling.
  const isUrgentReason = URGENT_REPORT_REASONS.has(params.reason as CommunityReportReason);
  const brigadingDetected = await detectBrigading({
    db: params.db,
    targetType: params.targetType,
    targetId: params.targetId,
    nowMs,
  });
  if (brigadingDetected) {
    await params.db
      .prepare('UPDATE community_reports SET brigading_detected = 1, admin_note = ? WHERE id = ?')
      .bind(
        'Suspected coordinated reporting (brigading) — auto-hide suppressed; held for admin review.',
        reportId,
      )
      .run();
  }

  const countRow = await params.db
    .prepare('SELECT COUNT(*) AS cnt FROM community_reports WHERE target_type = ? AND target_id = ?')
    .bind(params.targetType, params.targetId)
    .first<{ cnt: number }>();

  const reportCount = Number(countRow?.cnt ?? 1);
  const targetAutoHidden =
    (isUrgentReason || !brigadingDetected) && reportCount >= PREMIUM_VALIDATION_LIMITS.autoHideReportThreshold;

  await params.db
    .prepare(
      `UPDATE ${table} SET
        report_count = ?,
        status = CASE WHEN ? = 1 THEN 'hidden_by_moderation' ELSE status END,
        updated_at_ms = ?
       WHERE id = ?`,
    )
    .bind(reportCount, targetAutoHidden ? 1 : 0, nowMs, params.targetId)
    .run();

  return { ok: true, reportId, targetAutoHidden, alreadyReported: false, brigadingDetected };
}

export async function getPublicCommunityProfileByHandle(
  db: D1DatabaseLike,
  handle: string,
  viewerSegment?: CommunitySegment,
): Promise<PublicCommunityProfile | null> {
  const cleanHandle = handle.trim().toLowerCase().replace(/^@+/, '');
  const row = await db
    .prepare(
      `SELECT
        u.user_id, u.handle, u.display_name, u.public_bio, u.equipped_badge_id, u.created_at_ms AS user_created_at_ms,
        COALESCE((SELECT SUM(xp_amount) FROM xp_ledger_entries x WHERE x.user_id = u.user_id AND x.status = 'committed'), 0) AS verified_xp,
        COALESCE((SELECT COUNT(*) FROM community_posts p WHERE p.user_id = u.user_id AND p.status = 'active'), 0) AS post_count
      FROM users u
      WHERE u.handle = ? AND u.status = 'active'
        AND (? IS NULL OR (CASE WHEN u.age_band IN ('13_15', '16_17') THEN 'teen' ELSE 'adult' END) = ?)
      LIMIT 1`,
    )
    .bind(cleanHandle, viewerSegment ?? null, viewerSegment ?? null)
    .first<{
      user_id: string;
      handle: string;
      display_name: string;
      public_bio: string;
      equipped_badge_id: string | null;
      user_created_at_ms: number;
      verified_xp: number;
      post_count: number;
    }>();

  if (!row) return null;
  return buildPublicProfile(row);
}

/* -------------------------------------------------------------------------- */
/* Community standing, guidelines consent, blocks, appeals (PR 3)            */
/* -------------------------------------------------------------------------- */

export async function getCommunityStanding(params: {
  db: D1DatabaseLike;
  userId: string;
  nowMs?: number;
}): Promise<
  | {
      banned: boolean;
      bannedAtIso: string | null;
      bannedReason: string | null;
      pausedUntilIso: string | null;
      guidelinesAcceptedAtIso: string | null;
      aiModerationConsentedAtIso: string | null;
      aiModerationDeclinedAtIso: string | null;
      strikes: Array<{
        id: string;
        type: 'warning' | 'pause_24h' | 'suspend_7d' | 'permanent_ban';
        reason: string;
        createdAtIso: string;
        expiresAtIso: string | null;
        appealStatus: 'none' | 'pending' | 'upheld' | 'overturned';
      }>;
    }
  | null
> {
  const ctx = await getUserCommunityContext(params.db, params.userId, params.nowMs);
  if (!ctx) return null;
  const rowsRes = await params.db
    .prepare(
      `SELECT id, strike_type, reason, created_at_ms, expires_at_ms, appeal_status
       FROM community_strikes WHERE user_id = ? ORDER BY created_at_ms DESC LIMIT 20`,
    )
    .bind(params.userId)
    .all<{
      id: string;
      strike_type: 'warning' | 'pause_24h' | 'suspend_7d' | 'permanent_ban';
      reason: string;
      created_at_ms: number;
      expires_at_ms: number | null;
      appeal_status: 'none' | 'pending' | 'upheld' | 'overturned';
    }>();
  return {
    banned: ctx.bannedAtMs !== null,
    bannedAtIso: ctx.bannedAtMs !== null ? new Date(ctx.bannedAtMs).toISOString() : null,
    bannedReason: ctx.bannedReason,
    pausedUntilIso: ctx.pausedUntilMs !== null ? new Date(ctx.pausedUntilMs).toISOString() : null,
    guidelinesAcceptedAtIso:
      ctx.guidelinesAcceptedAtMs !== null ? new Date(ctx.guidelinesAcceptedAtMs).toISOString() : null,
    aiModerationConsentedAtIso:
      ctx.aiModerationConsentedAtMs !== null ? new Date(ctx.aiModerationConsentedAtMs).toISOString() : null,
    aiModerationDeclinedAtIso:
      ctx.aiModerationDeclinedAtMs !== null ? new Date(ctx.aiModerationDeclinedAtMs).toISOString() : null,
    strikes: rowsRes.results.map((r) => ({
      id: r.id,
      type: r.strike_type,
      reason: r.reason,
      createdAtIso: new Date(Number(r.created_at_ms)).toISOString(),
      expiresAtIso: r.expires_at_ms !== null ? new Date(Number(r.expires_at_ms)).toISOString() : null,
      appealStatus: r.appeal_status,
    })),
  };
}

export async function acceptCommunityGuidelines(params: {
  db: D1DatabaseLike;
  userId: string;
  aiModerationConsented?: boolean;
  nowMs?: number;
}): Promise<{ guidelinesAcceptedAtIso: string; aiModerationConsentedAtIso: string | null }> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.aiModerationConsented === true) {
    await params.db
      .prepare(
        `UPDATE users SET community_guidelines_accepted_at_ms = ?,
          community_ai_moderation_consented_at_ms = ?, community_ai_moderation_declined_at_ms = NULL
         WHERE user_id = ?`,
      )
      .bind(nowMs, nowMs, params.userId)
      .run();
  } else if (params.aiModerationConsented === false) {
    await params.db
      .prepare(
        `UPDATE users SET community_guidelines_accepted_at_ms = ?,
          community_ai_moderation_consented_at_ms = NULL, community_ai_moderation_declined_at_ms = ?
         WHERE user_id = ?`,
      )
      .bind(nowMs, nowMs, params.userId)
      .run();
  } else {
    await params.db
      .prepare('UPDATE users SET community_guidelines_accepted_at_ms = ? WHERE user_id = ?')
      .bind(nowMs, params.userId)
      .run();
  }
  const row = await params.db
    .prepare(
      'SELECT community_ai_moderation_consented_at_ms, community_ai_moderation_declined_at_ms FROM users WHERE user_id = ? LIMIT 1',
    )
    .bind(params.userId)
    .first<{ community_ai_moderation_consented_at_ms: number | null; community_ai_moderation_declined_at_ms: number | null }>();
  return {
    guidelinesAcceptedAtIso: new Date(nowMs).toISOString(),
    aiModerationConsentedAtIso:
      row?.community_ai_moderation_consented_at_ms !== null && row?.community_ai_moderation_consented_at_ms !== undefined
        ? new Date(Number(row.community_ai_moderation_consented_at_ms)).toISOString()
        : null,
  };
}

export async function setCommunityModerationConsent(params: {
  db: D1DatabaseLike;
  userId: string;
  consented: boolean;
  nowMs?: number;
}): Promise<{ aiModerationConsentedAtIso: string | null }> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.consented) {
    await params.db
      .prepare(
        'UPDATE users SET community_ai_moderation_consented_at_ms = ?, community_ai_moderation_declined_at_ms = NULL WHERE user_id = ?',
      )
      .bind(nowMs, params.userId)
      .run();
    return { aiModerationConsentedAtIso: new Date(nowMs).toISOString() };
  }
  await params.db
    .prepare(
      'UPDATE users SET community_ai_moderation_consented_at_ms = NULL, community_ai_moderation_declined_at_ms = ? WHERE user_id = ?',
    )
    .bind(nowMs, params.userId)
    .run();
  return { aiModerationConsentedAtIso: null };
}

export async function blockCommunityUser(params: {
  db: D1DatabaseLike;
  blockerUserId: string;
  blockedUserId: string;
  nowMs?: number;
}): Promise<{ ok: true; blockId: string } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.blockerUserId === params.blockedUserId) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'You cannot block yourself.' };
  }
  const target = await params.db
    .prepare("SELECT user_id FROM users WHERE user_id = ? AND status = 'active' LIMIT 1")
    .bind(params.blockedUserId)
    .first<{ user_id: string }>();
  if (!target) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'User not found.' };
  }
  const existing = await params.db
    .prepare('SELECT id FROM community_user_blocks WHERE blocker_user_id = ? AND blocked_user_id = ? LIMIT 1')
    .bind(params.blockerUserId, params.blockedUserId)
    .first<{ id: string }>();
  if (existing) return { ok: true, blockId: existing.id };
  const blockId = `blk_${generateSessionId().slice(0, 18)}`;
  await params.db
    .prepare(
      `INSERT INTO community_user_blocks (id, blocker_user_id, blocked_user_id, created_at_ms)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(blockId, params.blockerUserId, params.blockedUserId, nowMs)
    .run();
  return { ok: true, blockId };
}

export async function listCommunityBlocks(params: {
  db: D1DatabaseLike;
  blockerUserId: string;
}): Promise<Array<{ blockedUserId: string; blockedHandle: string; blockedDisplayName: string; createdAtIso: string }>> {
  const rowsRes = await params.db
    .prepare(
      `SELECT b.blocked_user_id, u.handle, u.display_name, b.created_at_ms
       FROM community_user_blocks b JOIN users u ON u.user_id = b.blocked_user_id
       WHERE b.blocker_user_id = ? ORDER BY b.created_at_ms DESC`,
    )
    .bind(params.blockerUserId)
    .all<{ blocked_user_id: string; handle: string; display_name: string; created_at_ms: number }>();
  return rowsRes.results.map((r) => ({
    blockedUserId: r.blocked_user_id,
    blockedHandle: r.handle,
    blockedDisplayName: r.display_name,
    createdAtIso: new Date(Number(r.created_at_ms)).toISOString(),
  }));
}

export async function unblockCommunityUser(params: {
  db: D1DatabaseLike;
  blockerUserId: string;
  blockedUserId: string;
}): Promise<{ ok: true; removed: boolean }> {
  const res = await params.db
    .prepare('DELETE FROM community_user_blocks WHERE blocker_user_id = ? AND blocked_user_id = ?')
    .bind(params.blockerUserId, params.blockedUserId)
    .run();
  return { ok: true, removed: (res.meta?.changes ?? 0) > 0 };
}

export async function submitCommunityAppeal(params: {
  db: D1DatabaseLike;
  userId: string;
  strikeId: string;
  reason?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; appealId: string; strikeId: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const strike = await params.db
    .prepare('SELECT id, user_id, appeal_status FROM community_strikes WHERE id = ? LIMIT 1')
    .bind(params.strikeId)
    .first<{ id: string; user_id: string; appeal_status: string }>();
  if (!strike) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Strike not found.' };
  }
  if (strike.user_id !== params.userId) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'You can only appeal your own strikes.' };
  }
  if (strike.appeal_status !== 'none') {
    return { ok: false, status: 409, code: 'APPEAL_ALREADY_SUBMITTED', message: 'This strike already has an appeal.' };
  }
  await params.db
    .prepare("UPDATE community_strikes SET appeal_status = 'pending' WHERE id = ?")
    .bind(params.strikeId)
    .run();
  await writeModerationAuditLog({
    db: params.db,
    actorUserId: params.userId,
    action: 'appeal_submitted',
    targetType: 'appeal',
    targetId: params.strikeId,
    details: { reason: (params.reason ?? '').slice(0, 500) },
    nowMs,
  }).catch(() => {});
  return { ok: true, appealId: params.strikeId, strikeId: params.strikeId };
}

export async function reportLeaderboardNickname(params: {
  db: D1DatabaseLike;
  reporterUserId: string;
  targetUserId: string;
  reason: string;
  details?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; reportId: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  if (!VALID_REPORT_REASONS.has(params.reason as CommunityReportReason)) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Invalid report reason.' };
  }
  if (params.reporterUserId === params.targetUserId) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'You cannot report your own nickname.' };
  }
  const target = await params.db
    .prepare("SELECT user_id FROM users WHERE user_id = ? AND status = 'active' LIMIT 1")
    .bind(params.targetUserId)
    .first<{ user_id: string }>();
  if (!target) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'User not found.' };
  }
  const reportId = `rpt_${generateSessionId().slice(0, 18)}`;
  await params.db
    .prepare(
      `INSERT INTO community_reports (id, reporter_user_id, target_type, target_id, reason, details, status, brigading_detected, admin_note, created_at_ms)
       VALUES (?, ?, 'leaderboard_nickname', ?, ?, ?, 'open', 0, '', ?)`,
    )
    .bind(
      reportId,
      params.reporterUserId,
      params.targetUserId,
      params.reason,
      (params.details ?? '').trim().slice(0, PREMIUM_VALIDATION_LIMITS.maxReportDetailsLength),
      nowMs,
    )
    .run();
  return { ok: true, reportId };
}
