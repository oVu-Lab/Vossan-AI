import { calculateLevelInfo } from '../../domain/gamification';
import {
  checkCommunityContentModeration,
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
import type { D1DatabaseLike } from './types';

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

  const countRow = await params.db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM community_posts p
       JOIN users u ON u.user_id = p.user_id
       WHERE p.status = 'active' AND u.status = 'active' AND (? IS NULL OR p.category = ?)`,
    )
    .bind(filterCategory, filterCategory)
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
      ORDER BY p.created_at_ms DESC
      LIMIT ? OFFSET ?`,
    )
    .bind(filterCategory, filterCategory, pageSize, offset)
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
      LIMIT 1`,
    )
    .bind(params.postId)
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
      ORDER BY c.created_at_ms ASC
      LIMIT ? OFFSET ?`,
    )
    .bind(params.postId, commentsPageSize + 1, offset)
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
}): Promise<{ ok: true; post: CommunityPostRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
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

  const modCheck = checkCommunityContentModeration(`${title}\n${body}`);
  if (!modCheck.allowed) {
    return { ok: false, status: 400, code: 'MODERATION_REJECTED', message: modCheck.reason! };
  }

  const id = `post_${generateSessionId().slice(0, 18)}`;
  await params.db
    .prepare(
      `INSERT INTO community_posts (id, user_id, category, title, body, status, report_count, created_at_ms, updated_at_ms)
       VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
    )
    .bind(id, params.currentUserId, params.category, title, body, nowMs, nowMs)
    .run();

  const detail = await getCommunityPostDetail({
    db: params.db,
    currentUserId: params.currentUserId,
    postId: id,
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
}): Promise<{ ok: true; post: CommunityPostRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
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

  const modCheck = checkCommunityContentModeration(`${nextTitle}\n${nextBody}`);
  if (!modCheck.allowed) {
    return { ok: false, status: 400, code: 'MODERATION_REJECTED', message: modCheck.reason! };
  }

  await params.db
    .prepare('UPDATE community_posts SET category = ?, title = ?, body = ?, updated_at_ms = ? WHERE id = ? AND user_id = ?')
    .bind(nextCategory, nextTitle, nextBody, nowMs, params.postId, params.currentUserId)
    .run();

  const detail = await getCommunityPostDetail({
    db: params.db,
    currentUserId: params.currentUserId,
    postId: params.postId,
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
}): Promise<{ ok: true; comment: CommunityCommentRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const post = await params.db
    .prepare("SELECT id FROM community_posts WHERE id = ? AND status = 'active' LIMIT 1")
    .bind(params.postId)
    .first<{ id: string }>();
  if (!post) {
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
  const modCheck = checkCommunityContentModeration(body);
  if (!modCheck.allowed) {
    return { ok: false, status: 400, code: 'MODERATION_REJECTED', message: modCheck.reason! };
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
}): Promise<{ ok: true; comment: CommunityCommentRecord } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const existing = await params.db
    .prepare('SELECT id, user_id, status FROM community_comments WHERE id = ? LIMIT 1')
    .bind(params.commentId)
    .first<{ id: string; user_id: string; status: string }>();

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
  const modCheck = checkCommunityContentModeration(body);
  if (!modCheck.allowed) {
    return { ok: false, status: 400, code: 'MODERATION_REJECTED', message: modCheck.reason! };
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

export async function reportCommunityContent(params: {
  db: D1DatabaseLike;
  reporterUserId: string;
  targetType: 'post' | 'comment';
  targetId: string;
  reason: string;
  details?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; reportId: string; targetAutoHidden: boolean; alreadyReported: boolean }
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
    return { ok: true, reportId: existingReport.id, targetAutoHidden: false, alreadyReported: true };
  }

  const reportId = `rpt_${generateSessionId().slice(0, 18)}`;
  const details = (params.details ?? '').trim().slice(0, PREMIUM_VALIDATION_LIMITS.maxReportDetailsLength);

  await params.db
    .prepare(
      `INSERT INTO community_reports (id, reporter_user_id, target_type, target_id, reason, details, status, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    )
    .bind(reportId, params.reporterUserId, params.targetType, params.targetId, params.reason, details, nowMs)
    .run();

  const countRow = await params.db
    .prepare('SELECT COUNT(*) AS cnt FROM community_reports WHERE target_type = ? AND target_id = ?')
    .bind(params.targetType, params.targetId)
    .first<{ cnt: number }>();

  const reportCount = Number(countRow?.cnt ?? 1);
  const targetAutoHidden = reportCount >= PREMIUM_VALIDATION_LIMITS.autoHideReportThreshold;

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

  return { ok: true, reportId, targetAutoHidden, alreadyReported: false };
}

export async function getPublicCommunityProfileByHandle(
  db: D1DatabaseLike,
  handle: string,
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
      LIMIT 1`,
    )
    .bind(cleanHandle)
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
