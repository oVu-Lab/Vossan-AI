/**
 * Admin Moderation Service (PR 3, Items 2/10/11) — L2 Server.
 *
 * Admin authentication contract (docs/SECURITY.md):
 * - Every `/api/admin/*` endpoint sits behind Cloudflare Access with MFA in
 *   production AND requires `ADMIN_MODERATION_SECRET` (constant-time
 *   comparison; fail-closed 503 when unset, 403 when invalid).
 * - `Cf-Access-Authenticated-User-Email` is trusted ONLY after the signed
 *   `Cf-Access-Jwt-Assertion` JWT is verified (RS256 signature against the
 *   Cloudflare Access JWKS, `iss` = CF_ACCESS_TEAM_DOMAIN, `aud` =
 *   CF_ACCESS_AUD). Otherwise the header is ignored and audit logs record
 *   `actor = 'admin-secret'`.
 *
 * Strike ladder (4 steps): warning -> pause_24h -> suspend_7d -> permanent_ban.
 * Permanent-ban fix: resolving an appeal must NOT clear a ban while other
 * permanent-ban strikes remain, and must NOT clear a pause while another
 * active pause/suspension strike still applies.
 *
 * Under-13 fast purge (Item 10, revised review item 5): revoke sessions+devices,
 * delete synced records + profile PII + non-legal-hold posts/comments;
 * `legal_hold = 1` posts/comments stay soft-hidden (`hidden_by_moderation`)
 * with `title`/`body` PRESERVED INTACT in D1 — overwriting them would destroy
 * mandatory 1-year NCMEC / law-enforcement evidence. Hidden rows are invisible
 * to every public query (feed/detail only ever return `status = 'active'`).
 * The audit row is non-identifying (`action = 'coppa_under_13_purge'`,
 * accountIdHash/userId only — NEVER an email in details_json).
 */

import { generateSessionId } from '../security/cryptoUtils';
import type { D1DatabaseLike, MeridianWorkerEnv } from './types';

export type AdminAuthResult =
  | { ok: true; actor: string }
  | { ok: false; status: 503 | 403; code: string; message: string };

function timingSafeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) diff |= aBytes[i] ^ bBytes[i];
  return diff === 0;
}

interface CfAccessJwks {
  keys: Array<{
    kid?: string;
    kty?: string;
    alg?: string;
    use?: string;
    n?: string;
    e?: string;
  }>;
}

let cachedJwks: { teamDomain: string; fetchedAtMs: number; jwks: CfAccessJwks } | null = null;

function base64UrlDecode(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function verifyCfAccessJwt(
  token: string,
  teamDomain: string,
  audience: string,
  fetchImpl: typeof fetch,
  nowMs: number,
): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header: { kid?: string; alg?: string };
  let payload: { iss?: string; aud?: string | string[]; email?: string; exp?: number };
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as typeof header;
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as typeof payload;
  } catch {
    return null;
  }
  if (header.alg !== 'RS256') return null;
  if (payload.iss !== teamDomain && payload.iss !== `https://${teamDomain}`) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(audience)) return null;
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= nowMs) return null;
  if (!payload.email || typeof payload.email !== 'string') return null;

  const jwksUrl = `https://${teamDomain}/cdn-cgi/access/certs`;
  if (!cachedJwks || cachedJwks.teamDomain !== teamDomain || nowMs - cachedJwks.fetchedAtMs > 60_000) {
    try {
      const res = await fetchImpl(jwksUrl, { method: 'GET' });
      if (!res.ok) return null;
      const jwks = (await res.json()) as CfAccessJwks;
      cachedJwks = { teamDomain, fetchedAtMs: nowMs, jwks };
    } catch {
      return null;
    }
  }
  const key = cachedJwks.jwks.keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!key || !key.n || !key.e) return null;
  try {
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: key.n, e: key.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signature = base64UrlDecode(parts[2]);
    const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signature as BufferSource, signingInput as BufferSource);
    return valid ? payload.email : null;
  } catch {
    return null;
  }
}

export async function authenticateAdminRequest(params: {
  request: Request;
  env: MeridianWorkerEnv;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<AdminAuthResult> {
  const secret = (params.env.ADMIN_MODERATION_SECRET ?? '').trim();
  if (!secret) {
    return { ok: false, status: 503, code: 'ADMIN_NOT_CONFIGURED', message: 'Admin moderation is not configured.' };
  }
  const provided = params.request.headers.get('X-Vossan-Admin-Secret') ?? '';
  if (!provided || !timingSafeEqual(provided, secret)) {
    return { ok: false, status: 403, code: 'ADMIN_FORBIDDEN', message: 'Admin authentication failed.' };
  }
  // Secret verified. Attribute the actor via a verified Cloudflare Access JWT
  // when present; otherwise the header is ignored (actor = 'admin-secret').
  const assertion = params.request.headers.get('Cf-Access-Jwt-Assertion') ?? '';
  const claimedEmail = params.request.headers.get('Cf-Access-Authenticated-User-Email') ?? '';
  let actor = 'admin-secret';
  const teamDomain = (params.env.CF_ACCESS_TEAM_DOMAIN ?? '').trim();
  const audience = (params.env.CF_ACCESS_AUD ?? '').trim();
  if (assertion && claimedEmail && teamDomain && audience) {
    const verifiedEmail = await verifyCfAccessJwt(
      assertion,
      teamDomain,
      audience,
      params.fetchImpl ?? fetch,
      params.nowMs ?? Date.now(),
    );
    if (verifiedEmail && verifiedEmail === claimedEmail) {
      actor = `admin:${verifiedEmail}`;
    }
  }
  return { ok: true, actor };
}

export async function writeModerationAuditLog(params: {
  db: D1DatabaseLike;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  accountIdHash?: string | null;
  details?: Record<string, unknown>;
  nowMs?: number;
}): Promise<void> {
  const nowMs = params.nowMs ?? Date.now();
  const id = `audit_${generateSessionId().slice(0, 18)}`;
  await params.db
    .prepare(
      `INSERT INTO moderation_audit_log (id, actor_user_id, action, target_type, target_id, account_id_hash, details_json, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      params.actorUserId,
      params.action,
      params.targetType,
      params.targetId,
      params.accountIdHash ?? null,
      JSON.stringify(params.details ?? {}),
      nowMs,
    )
    .run();
}

export type StrikeType = 'warning' | 'pause_24h' | 'suspend_7d' | 'permanent_ban';

const PAUSE_DURATIONS_MS: Record<Exclude<StrikeType, 'warning' | 'permanent_ban'>, number> = {
  pause_24h: 24 * 60 * 60 * 1000,
  suspend_7d: 7 * 24 * 60 * 60 * 1000,
};

export async function issueCommunityStrike(params: {
  db: D1DatabaseLike;
  userId: string;
  strikeType: StrikeType;
  reason: string;
  actorUserId?: string | null;
  nowMs?: number;
}): Promise<{ strikeId: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const strikeId = `strike_${generateSessionId().slice(0, 18)}`;
  const expiresAtMs =
    params.strikeType === 'pause_24h' || params.strikeType === 'suspend_7d'
      ? nowMs + PAUSE_DURATIONS_MS[params.strikeType]
      : null;
  await params.db
    .prepare(
      `INSERT INTO community_strikes (id, user_id, strike_type, reason, created_at_ms, expires_at_ms, resolved_at_ms, appeal_status)
       VALUES (?, ?, ?, ?, ?, ?, NULL, 'none')`,
    )
    .bind(strikeId, params.userId, params.strikeType, params.reason, nowMs, expiresAtMs)
    .run();

  if (params.strikeType === 'permanent_ban') {
    await params.db
      .prepare('UPDATE users SET community_banned_at_ms = ?, community_banned_reason = ? WHERE user_id = ?')
      .bind(nowMs, params.reason, params.userId)
      .run();
  } else if (expiresAtMs !== null) {
    await params.db
      .prepare(
        `UPDATE users SET community_paused_until_ms = MAX(COALESCE(community_paused_until_ms, 0), ?) WHERE user_id = ?`,
      )
      .bind(expiresAtMs, params.userId)
      .run();
  }

  await writeModerationAuditLog({
    db: params.db,
    actorUserId: params.actorUserId ?? null,
    action: 'strike_issued',
    targetType: 'user',
    targetId: params.userId,
    details: { strikeId, strikeType: params.strikeType, reason: params.reason },
    nowMs,
  });
  return { strikeId };
}

export async function adminResolveAppeal(params: {
  db: D1DatabaseLike;
  appealId: string;
  outcome: 'upheld' | 'overturned';
  actorUserId?: string | null;
  nowMs?: number;
}): Promise<
  | { ok: true; appealId: string; strikeId: string; outcome: 'upheld' | 'overturned' }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  // The appeal id IS the strike id (appeals are recorded on the strike row).
  const appeal = await params.db
    .prepare('SELECT id, user_id, appeal_status FROM community_strikes WHERE id = ? LIMIT 1')
    .bind(params.appealId)
    .first<{ id: string; user_id: string; appeal_status: string }>();
  if (!appeal) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Appeal not found.' };
  }
  if (appeal.appeal_status !== 'pending') {
    return { ok: false, status: 409, code: 'APPEAL_ALREADY_RESOLVED', message: 'This appeal has already been resolved.' };
  }

  await params.db
    .prepare("UPDATE community_strikes SET appeal_status = ?, resolved_at_ms = ? WHERE id = ?")
    .bind(params.outcome, nowMs, params.appealId)
    .run();

  if (params.outcome === 'overturned') {
    const strike = await params.db
      .prepare('SELECT strike_type, expires_at_ms FROM community_strikes WHERE id = ? LIMIT 1')
      .bind(params.appealId)
      .first<{ strike_type: StrikeType; expires_at_ms: number | null }>();
    const strikeType = strike?.strike_type;

    if (strikeType === 'permanent_ban') {
      // Permanent-ban fix: only clear the ban when NO other permanent-ban
      // strike remains (appeal_status != 'overturned').
      const remaining = await params.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM community_strikes
           WHERE user_id = ? AND strike_type = 'permanent_ban' AND appeal_status != 'overturned'`,
        )
        .bind(appeal.user_id)
        .first<{ cnt: number }>();
      if (Number(remaining?.cnt ?? 0) === 0) {
        await params.db
          .prepare('UPDATE users SET community_banned_at_ms = NULL, community_banned_reason = NULL WHERE user_id = ?')
          .bind(appeal.user_id)
          .run();
      }
    } else if (strikeType === 'pause_24h' || strikeType === 'suspend_7d') {
      // Only clear the pause when no other ACTIVE pause/suspension strike
      // still applies (un-overturned and not yet expired).
      const remaining = await params.db
        .prepare(
          `SELECT MAX(expires_at_ms) AS latest FROM community_strikes
           WHERE user_id = ? AND strike_type IN ('pause_24h', 'suspend_7d')
             AND appeal_status != 'overturned' AND expires_at_ms IS NOT NULL AND expires_at_ms > ?`,
        )
        .bind(appeal.user_id, nowMs)
        .first<{ latest: number | null }>();
      const latest = remaining?.latest ?? null;
      if (latest === null) {
        await params.db
          .prepare('UPDATE users SET community_paused_until_ms = NULL WHERE user_id = ?')
          .bind(appeal.user_id)
          .run();
      } else {
        await params.db
          .prepare('UPDATE users SET community_paused_until_ms = ? WHERE user_id = ?')
          .bind(latest, appeal.user_id)
          .run();
      }
    }
  }

  await writeModerationAuditLog({
    db: params.db,
    actorUserId: params.actorUserId ?? null,
    action: 'appeal_resolved',
    targetType: 'appeal',
    targetId: params.appealId,
    details: { strikeId: appeal.id, outcome: params.outcome },
    nowMs,
  });
  return { ok: true, appealId: params.appealId, strikeId: appeal.id, outcome: params.outcome };
}

export async function adminPurgeUnder13User(params: {
  db: D1DatabaseLike;
  userId: string;
  actorUserId?: string | null;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      userId: string;
      revokedSessions: number;
      revokedDevices: number;
      deletedSyncRecords: number;
      deletedPosts: number;
      deletedComments: number;
      legalHoldPreserved: number;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const user = await params.db
    .prepare('SELECT user_id, account_id_hash, status FROM users WHERE user_id = ? LIMIT 1')
    .bind(params.userId)
    .first<{ user_id: string; account_id_hash: string; status: string }>();
  if (!user) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'User not found.' };
  }

  const [sessionRow, deviceRow, syncRow] = await Promise.all([
    params.db
      .prepare('SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(params.userId)
      .first<{ cnt: number }>(),
    params.db
      .prepare('SELECT COUNT(*) AS cnt FROM devices WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(params.userId)
      .first<{ cnt: number }>(),
    params.db
      .prepare('SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ?')
      .bind(params.userId)
      .first<{ cnt: number }>(),
  ]);

  const holdPosts = await params.db
    .prepare("SELECT COUNT(*) AS cnt FROM community_posts WHERE user_id = ? AND legal_hold = 1")
    .bind(params.userId)
    .first<{ cnt: number }>();
  const holdComments = await params.db
    .prepare("SELECT COUNT(*) AS cnt FROM community_comments WHERE user_id = ? AND legal_hold = 1")
    .bind(params.userId)
    .first<{ cnt: number }>();
  const legalHoldPreserved = Number(holdPosts?.cnt ?? 0) + Number(holdComments?.cnt ?? 0);

  const postRow = await params.db
    .prepare("SELECT COUNT(*) AS cnt FROM community_posts WHERE user_id = ? AND legal_hold = 0")
    .bind(params.userId)
    .first<{ cnt: number }>();
  const commentRow = await params.db
    .prepare("SELECT COUNT(*) AS cnt FROM community_comments WHERE user_id = ? AND legal_hold = 0")
    .bind(params.userId)
    .first<{ cnt: number }>();

  // Step 1: revoke sessions + devices immediately.
  // Step 2: delete synced records and profile PII (email/display name/handle/bio).
  // Step 3: delete non-legal-hold posts/comments; legal_hold rows stay
  // soft-hidden with title/body PRESERVED INTACT (mandatory 1-year NCMEC /
  // law-enforcement evidence — never overwrite them with '[removed]').
  await params.db.batch([
    params.db
      .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, params.userId),
    params.db
      .prepare("UPDATE devices SET revoked_at_ms = COALESCE(revoked_at_ms, ?), label = 'Deleted Device', public_key_fingerprint = NULL WHERE user_id = ?")
      .bind(nowMs, params.userId),
    params.db.prepare('DELETE FROM sync_records WHERE user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM applied_mutations WHERE user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM sync_cursors WHERE user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM xp_ledger_entries WHERE user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM day_session_records WHERE user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM auth_action_tokens WHERE user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM community_reports WHERE reporter_user_id = ?').bind(params.userId),
    params.db.prepare('DELETE FROM community_user_blocks WHERE blocker_user_id = ? OR blocked_user_id = ?').bind(params.userId, params.userId),
    params.db.prepare('DELETE FROM community_posts WHERE user_id = ? AND legal_hold = 0').bind(params.userId),
    params.db.prepare('DELETE FROM community_comments WHERE user_id = ? AND legal_hold = 0').bind(params.userId),
    params.db
      .prepare(
        "UPDATE community_posts SET status = 'hidden_by_moderation', updated_at_ms = ? WHERE user_id = ? AND legal_hold = 1",
      )
      .bind(nowMs, params.userId),
    params.db
      .prepare(
        "UPDATE community_comments SET status = 'hidden_by_moderation', updated_at_ms = ? WHERE user_id = ? AND legal_hold = 1",
      )
      .bind(nowMs, params.userId),
    params.db
      .prepare(
        "UPDATE users SET status = 'deleted', email = '', display_name = '[removed]', handle = ?, public_bio = '', equipped_badge_id = NULL, updated_at_ms = ?, deleted_at_ms = ? WHERE user_id = ?",
      )
      .bind(`removed_${params.userId.slice(0, 12)}`, nowMs, nowMs, params.userId),
  ]);

  // Non-identifying audit row: accountIdHash/userId only — NEVER an email.
  await writeModerationAuditLog({
    db: params.db,
    actorUserId: params.actorUserId ?? null,
    action: 'coppa_under_13_purge',
    targetType: 'user',
    targetId: params.userId,
    accountIdHash: user.account_id_hash,
    details: {
      revokedSessions: Number(sessionRow?.cnt ?? 0),
      revokedDevices: Number(deviceRow?.cnt ?? 0),
      deletedSyncRecords: Number(syncRow?.cnt ?? 0),
      legalHoldPreserved,
    },
    nowMs,
  });

  return {
    ok: true,
    userId: params.userId,
    revokedSessions: Number(sessionRow?.cnt ?? 0),
    revokedDevices: Number(deviceRow?.cnt ?? 0),
    deletedSyncRecords: Number(syncRow?.cnt ?? 0),
    deletedPosts: Number(postRow?.cnt ?? 0),
    deletedComments: Number(commentRow?.cnt ?? 0),
    legalHoldPreserved,
  };
}

/* -------------------------------------------------------------------------- */
/* Admin Community queue + actions (PR 3 review item 7)                       */
/* -------------------------------------------------------------------------- */

export interface AdminCommunityReportRow {
  reportId: string;
  reporterUserId: string;
  targetType: 'post' | 'comment' | 'leaderboard_nickname';
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'actioned' | 'dismissed';
  brigadingDetected: boolean;
  adminNote: string;
  createdAtIso: string;
  /** Post title (post reports) / comment body (comment reports), when known. */
  targetTitle: string | null;
  targetBody: string | null;
  /** Reported user's handle/display name (leaderboard-nickname reports). */
  targetHandle: string | null;
  targetDisplayName: string | null;
}

interface AdminCommunityReportDbRow {
  id: string;
  reporter_user_id: string;
  target_type: 'post' | 'comment' | 'leaderboard_nickname';
  target_id: string;
  reason: string;
  details: string;
  status: 'open' | 'actioned' | 'dismissed';
  brigading_detected: number;
  admin_note: string;
  created_at_ms: number;
  post_title: string | null;
  comment_body: string | null;
  target_handle: string | null;
  target_display_name: string | null;
}

/**
 * Open content + leaderboard-nickname reports queue for moderators, newest
 * first. `status` filters to one status ('open' default) or 'all'.
 */
export async function listAdminCommunityReports(params: {
  db: D1DatabaseLike;
  status?: 'open' | 'actioned' | 'dismissed' | 'all';
  limit?: number;
}): Promise<AdminCommunityReportRow[]> {
  const status = params.status ?? 'open';
  const limit = Math.max(1, Math.min(params.limit ?? 50, 100));
  const rowsRes = await params.db
    .prepare(
      `SELECT r.id, r.reporter_user_id, r.target_type, r.target_id, r.reason, r.details, r.status,
              r.brigading_detected, r.admin_note, r.created_at_ms,
              p.title AS post_title, c.body AS comment_body,
              u.handle AS target_handle, u.display_name AS target_display_name
       FROM community_reports r
       LEFT JOIN community_posts p ON r.target_type = 'post' AND p.id = r.target_id
       LEFT JOIN community_comments c ON r.target_type = 'comment' AND c.id = r.target_id
       LEFT JOIN users u ON r.target_type = 'leaderboard_nickname' AND u.user_id = r.target_id
       WHERE (? = 'all' OR r.status = ?)
       ORDER BY r.created_at_ms DESC
       LIMIT ?`,
    )
    .bind(status, status, limit)
    .all<AdminCommunityReportDbRow>();
  return rowsRes.results.map((r) => ({
    reportId: r.id,
    reporterUserId: r.reporter_user_id,
    targetType: r.target_type,
    targetId: r.target_id,
    reason: r.reason,
    details: r.details,
    status: r.status,
    brigadingDetected: r.brigading_detected === 1,
    adminNote: r.admin_note,
    createdAtIso: new Date(Number(r.created_at_ms)).toISOString(),
    targetTitle: r.post_title,
    targetBody: r.comment_body,
    targetHandle: r.target_handle,
    targetDisplayName: r.target_display_name,
  }));
}

export async function adminRemoveCommunityPost(params: {
  db: D1DatabaseLike;
  postId: string;
  legalHold?: boolean;
  actorUserId?: string | null;
  nowMs?: number;
}): Promise<
  | { ok: true; postId: string; status: 'hidden_by_moderation'; legalHold: boolean }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const post = await params.db
    .prepare('SELECT id, legal_hold FROM community_posts WHERE id = ? LIMIT 1')
    .bind(params.postId)
    .first<{ id: string; legal_hold: number }>();
  if (!post) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Post not found.' };
  }
  // Soft-hide only: title/body are PRESERVED INTACT (evidence for mandatory
  // reporting must never be overwritten). legal_hold is set when requested
  // and never cleared by this action.
  const legalHold = params.legalHold === true || post.legal_hold === 1;
  await params.db
    .prepare(
      "UPDATE community_posts SET status = 'hidden_by_moderation', legal_hold = ?, updated_at_ms = ? WHERE id = ?",
    )
    .bind(legalHold ? 1 : 0, nowMs, params.postId)
    .run();
  await writeModerationAuditLog({
    db: params.db,
    actorUserId: params.actorUserId ?? null,
    action: 'admin_post_removed',
    targetType: 'post',
    targetId: params.postId,
    details: { legalHold },
    nowMs,
  });
  return { ok: true, postId: params.postId, status: 'hidden_by_moderation', legalHold };
}

export async function adminBanCommunityUser(params: {
  db: D1DatabaseLike;
  userId: string;
  reason: string;
  revokeSessions?: boolean;
  actorUserId?: string | null;
  nowMs?: number;
}): Promise<
  | { ok: true; userId: string; bannedAtIso: string; revokedSessions: number }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const user = await params.db
    .prepare('SELECT user_id, account_id_hash FROM users WHERE user_id = ? LIMIT 1')
    .bind(params.userId)
    .first<{ user_id: string; account_id_hash: string }>();
  if (!user) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'User not found.' };
  }
  // Permanent community ban via the strike ladder (sets
  // community_banned_at_ms + writes the strike_issued audit row).
  await issueCommunityStrike({
    db: params.db,
    userId: params.userId,
    strikeType: 'permanent_ban',
    reason: params.reason,
    actorUserId: params.actorUserId ?? null,
    nowMs,
  });
  let revokedSessions = 0;
  if (params.revokeSessions === true) {
    const countRow = await params.db
      .prepare('SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(params.userId)
      .first<{ cnt: number }>();
    revokedSessions = Number(countRow?.cnt ?? 0);
    await params.db
      .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, params.userId)
      .run();
  }
  await writeModerationAuditLog({
    db: params.db,
    actorUserId: params.actorUserId ?? null,
    action: 'admin_user_banned',
    targetType: 'user',
    targetId: params.userId,
    accountIdHash: user.account_id_hash,
    details: { reason: params.reason, revokeSessions: params.revokeSessions === true, revokedSessions },
    nowMs,
  });
  return { ok: true, userId: params.userId, bannedAtIso: new Date(nowMs).toISOString(), revokedSessions };
}

export interface AdminCommunityAppealRow {
  appealId: string;
  strikeId: string | null;
  userId: string;
  strikeType: StrikeType | 'screening_rejection';
  reason: string;
  appealStatus: 'pending' | 'upheld' | 'overturned';
  createdAtIso: string;
  resolvedAtIso: string | null;
}

interface AdminCommunityAppealDbRow {
  id: string;
  user_id: string;
  strike_type: StrikeType;
  reason: string;
  appeal_status: 'pending' | 'upheld' | 'overturned';
  created_at_ms: number;
  resolved_at_ms: number | null;
}

/**
 * Pending (default) or all recent appeals for moderators. The appeal id IS
 * the strike id; resolve via `POST /api/admin/moderation/appeals/:appealId/resolve`.
 */
export async function listAdminCommunityAppeals(params: {
  db: D1DatabaseLike;
  status?: 'pending' | 'all';
  limit?: number;
}): Promise<AdminCommunityAppealRow[]> {
  const status = params.status ?? 'pending';
  const limit = Math.max(1, Math.min(params.limit ?? 50, 100));
  const rowsRes = await params.db
    .prepare(
      `SELECT id, user_id, strike_type, reason, appeal_status, created_at_ms, resolved_at_ms
       FROM community_strikes
       WHERE appeal_status != 'none' AND (? = 'all' OR appeal_status = 'pending')
       ORDER BY created_at_ms DESC
       LIMIT ?`,
    )
    .bind(status, limit)
    .all<AdminCommunityAppealDbRow>();
  const strikeAppeals: AdminCommunityAppealRow[] = rowsRes.results.map((r) => ({
    appealId: r.id,
    strikeId: r.id,
    userId: r.user_id,
    strikeType: r.strike_type,
    reason: r.reason,
    appealStatus: r.appeal_status,
    createdAtIso: new Date(Number(r.created_at_ms)).toISOString(),
    resolvedAtIso: r.resolved_at_ms !== null ? new Date(Number(r.resolved_at_ms)).toISOString() : null,
  }));
  let screeningAppeals: AdminCommunityAppealRow[] = [];
  try {
    const scrRes = await params.db
      .prepare(
        `SELECT id, user_id, target_type, mapped_category, reason, status, created_at_ms, resolved_at_ms
         FROM community_screening_appeals
         WHERE (? = 'all' OR status = 'pending')
         ORDER BY created_at_ms DESC
         LIMIT ?`,
      )
      .bind(status, limit)
      .all<{
        id: string;
        user_id: string;
        target_type: string;
        mapped_category: string;
        reason: string;
        status: 'pending' | 'upheld' | 'overturned';
        created_at_ms: number;
        resolved_at_ms: number | null;
      }>();
    screeningAppeals = scrRes.results.map((r) => ({
      appealId: r.id,
      strikeId: null,
      userId: r.user_id,
      strikeType: 'screening_rejection',
      reason: `[${r.target_type}:${r.mapped_category}] ${r.reason}`.trim(),
      appealStatus: r.status,
      createdAtIso: new Date(Number(r.created_at_ms)).toISOString(),
      resolvedAtIso: r.resolved_at_ms !== null ? new Date(Number(r.resolved_at_ms)).toISOString() : null,
    }));
  } catch {
    // Backwards-compatible if migration 0012 is not present in legacy test fixtures.
  }
  return [...strikeAppeals, ...screeningAppeals]
    .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso))
    .slice(0, limit);
}
