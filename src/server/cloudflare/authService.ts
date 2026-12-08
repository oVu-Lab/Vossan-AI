import type {
  AccountDeletionResponse,
  AuthenticatedAccount,
  AuthenticatedSessionInfo,
  CloudAccountExportPayload,
  CloudAccountExportManifest,
  DevicePlatform,
  RegisteredDeviceInfo,
  ServerEntitlementSnapshot,
  SubscriptionLifecycleEvent,
  SubscriptionStatus,
} from '../../domain/premiumContracts';
import { validateDisplayNameSafety, validateHandleSafety } from '../../domain/premiumContracts';
import { SYNC_PROTOCOL_LIMITS } from '../../domain/syncContracts';
import { validateTermsAcceptanceProof } from '../../domain/legalConsent';
import {
  getEffectiveAgeBand,
  resolveAgeBand,
  type AgeBand,
} from '../../domain/ageBand';
import { constantTimeEqual, generateSessionId, sha256Hex } from '../security/cryptoUtils';
import { markE2eeDeviceRevoked } from './e2eeService';
import type { D1DatabaseLike, DurableObjectNamespaceLike, MeridianWorkerEnv } from './types';

/**
 * Server-Side Account Identity, Session Validation, Device Lifecycle & Entitlement Boundary (L2 Server).
 *
 * Security invariants:
 * - Pure Web Crypto (PBKDF2-SHA256 100k iterations + random 16-byte salt + SHA-256 session tokens).
 * - Zero client-trusted identity, ownership, or entitlement flags.
 * - Sessions stored as SHA-256 hashes in D1 `user_sessions`, sent via HttpOnly cookie `meridian_auth_sid`.
 * - Account deletion atomically revokes sessions & devices, deletes D1 records, and wipes `UserSyncCoordinatorDO`.
 */

export const AUTH_COOKIE_NAME = 'meridian_auth_sid';
const AUTH_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const PBKDF2_ITERATIONS = 100_000;
const DUMMY_PBKDF2_SALT_HEX = '0123456789abcdef0123456789abcdef';
const TEXT_ENCODER = new TextEncoder();

export interface AuthRateLimitPolicy {
  readonly maxAttempts: number;
  readonly windowMs: number;
  readonly blockDurationMs: number;
}

export const AUTH_RATE_LIMIT_POLICIES: Readonly<Record<string, AuthRateLimitPolicy>> = {
  login: { maxAttempts: 10, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
  register: { maxAttempts: 10, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
  verify_email_request: { maxAttempts: 5, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
  verify_email_confirm: { maxAttempts: 8, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
  recovery_request: { maxAttempts: 5, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
  recovery_confirm: { maxAttempts: 8, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
  e2ee_recover: { maxAttempts: 6, windowMs: 15 * 60 * 1000, blockDurationMs: 15 * 60 * 1000 },
};

// Max active policy window (15m) + max block duration (15m) = 30m.
// Retain rows for 60m (2x worst-case active lifetime) and guard DELETE on blocked_until_ms <= nowMs
// so cleanup can NEVER reset an active rate-limit window or active block.
export const AUTH_RATE_LIMIT_RETENTION_MS = 60 * 60 * 1000; // 1 hour
export const AUTH_RATE_LIMIT_GC_INTERVAL_MS = 60 * 60 * 1000; // 1 hour durable throttle
export const AUTH_RATE_LIMIT_GC_BATCH_LIMIT = 200;
const AUTH_RATE_LIMIT_GC_CHECKPOINT_KEY = '__meta__:gc_checkpoint';

/**
 * Proposed retention for account lifecycle audit rows. This period is an engineering
 * default pending legal/business approval; it is intentionally conservative and bounded.
 * Deletion receipts are stored separately and are not purged by this cleanup.
 */
export const ACCOUNT_LIFECYCLE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days (proposed)
export const ACCOUNT_LIFECYCLE_GC_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const ACCOUNT_LIFECYCLE_GC_BATCH_LIMIT = 200;
export const DELETED_ACCOUNT_TOMBSTONE_RETENTION_MS = 365 * 24 * 60 * 60 * 1000; // 365 days (proposed)
export const DELETED_ACCOUNT_GC_BATCH_LIMIT = 100;
const warmAccountLifecycleGcByDb = new WeakMap<D1DatabaseLike, number>();
const warmDeletedAccountTombstoneGcByDb = new WeakMap<D1DatabaseLike, number>();

// Per-DB warm-isolate cache avoids even the 1-row checkpoint read within the 1h interval,
// while falling back to the durable D1 checkpoint row immediately after any Worker restart.
const warmAuthRateLimitGcByDb = new WeakMap<D1DatabaseLike, number>();

/**
 * Bounded, restart-safe cleanup for expired `auth_rate_limits` rows.
 * - Throttled to at most once per hour using a durable checkpoint row in `auth_rate_limits`.
 * - Deletes at most `batchLimit` (default 200) expired rows per run.
 * - Never deletes any row with an active window or active block (`blocked_until_ms > nowMs`).
 */
export async function pruneExpiredAuthRateLimits(params: {
  db: D1DatabaseLike;
  nowMs?: number;
  batchLimit?: number;
  retentionMs?: number;
  force?: boolean;
}): Promise<{ ran: boolean; deletedCount: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const batchLimit = Math.max(1, Math.min(params.batchLimit ?? AUTH_RATE_LIMIT_GC_BATCH_LIMIT, 500));
  const retentionMs = Math.max(AUTH_RATE_LIMIT_RETENTION_MS, params.retentionMs ?? AUTH_RATE_LIMIT_RETENTION_MS);

  if (!params.force) {
    const warmLastAt = warmAuthRateLimitGcByDb.get(params.db);
    if (warmLastAt !== undefined && nowMs >= warmLastAt && nowMs - warmLastAt < AUTH_RATE_LIMIT_GC_INTERVAL_MS) {
      return { ran: false, deletedCount: 0 };
    }
  }

  try {
    if (!params.force) {
      const checkpoint = await params.db
        .prepare('SELECT updated_at_ms FROM auth_rate_limits WHERE bucket_key = ? LIMIT 1')
        .bind(AUTH_RATE_LIMIT_GC_CHECKPOINT_KEY)
        .first<{ updated_at_ms: number }>();
      if (checkpoint) {
        const lastGcAt = Number(checkpoint.updated_at_ms);
        if (nowMs >= lastGcAt && nowMs - lastGcAt < AUTH_RATE_LIMIT_GC_INTERVAL_MS) {
          warmAuthRateLimitGcByDb.set(params.db, lastGcAt);
          return { ran: false, deletedCount: 0 };
        }
      }
    }

    const cutoffMs = nowMs - retentionMs;
    const results = await params.db.batch([
      params.db
        .prepare(
          `DELETE FROM auth_rate_limits
           WHERE bucket_key IN (
             SELECT bucket_key FROM auth_rate_limits
             WHERE bucket_key != ?
               AND updated_at_ms <= ?
               AND blocked_until_ms <= ?
               AND window_start_ms <= ?
             ORDER BY updated_at_ms ASC
             LIMIT ?
           )`,
        )
        .bind(AUTH_RATE_LIMIT_GC_CHECKPOINT_KEY, cutoffMs, nowMs, cutoffMs, batchLimit),
      params.db
        .prepare(
          `INSERT INTO auth_rate_limits (bucket_key, attempt_count, window_start_ms, blocked_until_ms, updated_at_ms)
           VALUES (?, 0, 0, 0, ?)
           ON CONFLICT(bucket_key) DO UPDATE SET updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(AUTH_RATE_LIMIT_GC_CHECKPOINT_KEY, nowMs),
    ]);

    warmAuthRateLimitGcByDb.set(params.db, nowMs);
    return { ran: true, deletedCount: Number(results[0]?.meta?.changes ?? 0) };
  } catch {
    // Non-fatal: never interfere with auth requests or legacy DBs lacking auth_rate_limits
    return { ran: false, deletedCount: 0 };
  }
}

/**
 * Bounded, idempotent cleanup for expired account lifecycle audit rows.
 * - Deletes at most `batchLimit` rows per run (default 200).
 * - Throttled to once per 24h on warm isolates unless `force` is set.
 * - Never touches account_deletion_receipts, users, or sync records.
 */
export async function pruneExpiredAccountLifecycleEvents(params: {
  db: D1DatabaseLike;
  nowMs?: number;
  batchLimit?: number;
  retentionMs?: number;
  force?: boolean;
}): Promise<{ ran: boolean; deletedCount: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const batchLimit = Math.max(1, Math.min(params.batchLimit ?? ACCOUNT_LIFECYCLE_GC_BATCH_LIMIT, 500));
  const retentionMs = Math.max(0, params.retentionMs ?? ACCOUNT_LIFECYCLE_RETENTION_MS);

  if (!params.force) {
    const lastAt = warmAccountLifecycleGcByDb.get(params.db);
    if (lastAt !== undefined && nowMs >= lastAt && nowMs - lastAt < ACCOUNT_LIFECYCLE_GC_INTERVAL_MS) {
      return { ran: false, deletedCount: 0 };
    }
  }

  try {
    const cutoffMs = nowMs - retentionMs;
    const result = await params.db
      .prepare(
        `DELETE FROM account_lifecycle_events
         WHERE id IN (
           SELECT id FROM account_lifecycle_events
           WHERE created_at_ms <= ?
           ORDER BY created_at_ms ASC
           LIMIT ?
         )`,
      )
      .bind(cutoffMs, batchLimit)
      .run();
    warmAccountLifecycleGcByDb.set(params.db, nowMs);
    const changes = Number((result as { meta?: { changes?: number } }).meta?.changes ?? 0);
    return { ran: true, deletedCount: changes };
  } catch {
    // Legacy/test DB without account_lifecycle_events; never block auth or account routes.
    return { ran: false, deletedCount: 0 };
  }
}

/**
 * Bounded cleanup for deleted-account tombstones and their deletion receipts.
 * Retains non-identifying evidence for a proposed 365 days, then removes the
 * `users` row (devices/community rows cascade) and its receipt.
 * Requires legal/business approval before treating the period as final.
 */
export async function pruneDeletedAccountTombstones(params: {
  db: D1DatabaseLike;
  nowMs?: number;
  batchLimit?: number;
  retentionMs?: number;
  force?: boolean;
}): Promise<{ ran: boolean; deletedCount: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const batchLimit = Math.max(1, Math.min(params.batchLimit ?? DELETED_ACCOUNT_GC_BATCH_LIMIT, 500));
  const retentionMs = Math.max(0, params.retentionMs ?? DELETED_ACCOUNT_TOMBSTONE_RETENTION_MS);
  if (!params.force) {
    const lastAt = warmDeletedAccountTombstoneGcByDb.get(params.db);
    if (lastAt !== undefined && nowMs >= lastAt && nowMs - lastAt < ACCOUNT_LIFECYCLE_GC_INTERVAL_MS) {
      return { ran: false, deletedCount: 0 };
    }
  }
  try {
    const cutoffMs = nowMs - retentionMs;
    let hasLegalHoldColumn = false;
    try {
      const cols = await params.db.prepare('PRAGMA table_info(community_posts)').all<{ name: string }>();
      hasLegalHoldColumn = (cols.results ?? []).some((c) => c.name === 'legal_hold');
    } catch {
      hasLegalHoldColumn = false;
    }
    const preservedEvidenceGuard = hasLegalHoldColumn
      ? ` AND NOT EXISTS (
          SELECT 1 FROM community_posts p
          WHERE p.user_id = users.user_id
            AND (
              p.legal_hold = 1
              OR EXISTS (
                SELECT 1 FROM community_reports r
                WHERE r.target_type = 'post' AND r.target_id = p.id AND r.status = 'open'
              )
              OR EXISTS (
                SELECT 1 FROM community_comments c
                WHERE c.post_id = p.id
                  AND (
                    c.legal_hold = 1
                    OR EXISTS (
                      SELECT 1 FROM community_reports r
                      WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.status = 'open'
                    )
                  )
              )
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM community_comments c
          WHERE c.user_id = users.user_id
            AND (
              c.legal_hold = 1
              OR EXISTS (
                SELECT 1 FROM community_reports r
                WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.status = 'open'
              )
            )
        )`
      : ` AND NOT EXISTS (
          SELECT 1 FROM community_posts p
          WHERE p.user_id = users.user_id
            AND (
              EXISTS (
                SELECT 1 FROM community_reports r
                WHERE r.target_type = 'post' AND r.target_id = p.id AND r.status = 'open'
              )
              OR EXISTS (
                SELECT 1 FROM community_comments c
                WHERE c.post_id = p.id
                  AND EXISTS (
                    SELECT 1 FROM community_reports r
                    WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.status = 'open'
                  )
              )
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM community_comments c
          WHERE c.user_id = users.user_id
            AND EXISTS (
              SELECT 1 FROM community_reports r
              WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.status = 'open'
            )
        )`;
    const selectDeletedUsers = `SELECT user_id FROM users
      WHERE status = 'deleted' AND deleted_at_ms IS NOT NULL AND deleted_at_ms <= ?${preservedEvidenceGuard}
      ORDER BY deleted_at_ms ASC LIMIT ?`;
    const results = await params.db.batch([
      params.db
        .prepare(`DELETE FROM account_deletion_receipts WHERE user_id IN (${selectDeletedUsers})`)
        .bind(cutoffMs, batchLimit),
      params.db
        .prepare(`DELETE FROM users WHERE user_id IN (${selectDeletedUsers})`)
        .bind(cutoffMs, batchLimit),
    ]);
    warmDeletedAccountTombstoneGcByDb.set(params.db, nowMs);
    const changes = Number((results[1] as { meta?: { changes?: number } }).meta?.changes ?? 0);
    return { ran: true, deletedCount: changes };
  } catch {
    return { ran: false, deletedCount: 0 };
  }
}

/**
 * D1-backed sliding-window rate limiter for sensitive auth & recovery operations.
 * Never leaks whether an account exists; keys are hashed before storage.
 */
export async function checkAuthRateLimit(params: {
  db: D1DatabaseLike;
  action: keyof typeof AUTH_RATE_LIMIT_POLICIES;
  subjectKey: string;
  policyOverride?: AuthRateLimitPolicy;
  nowMs?: number;
}): Promise<{ allowed: true; remaining: number } | { allowed: false; retryAfterMs: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const policy = params.policyOverride ?? AUTH_RATE_LIMIT_POLICIES[params.action];
  const bucketKey = `${params.action}:${await sha256Hex(params.subjectKey)}`;

  try {
    const row = await params.db
      .prepare('SELECT attempt_count, window_start_ms, blocked_until_ms FROM auth_rate_limits WHERE bucket_key = ? LIMIT 1')
      .bind(bucketKey)
      .first<{ attempt_count: number; window_start_ms: number; blocked_until_ms: number }>();

    if (row && Number(row.blocked_until_ms) > nowMs) {
      await pruneExpiredAuthRateLimits({ db: params.db, nowMs }).catch(() => {});
      return { allowed: false, retryAfterMs: Math.max(1_000, Number(row.blocked_until_ms) - nowMs) };
    }

    const windowExpired = !row || nowMs - Number(row.window_start_ms) >= policy.windowMs;
    const nextCount = windowExpired ? 1 : Number(row.attempt_count) + 1;
    const nextWindowStart = windowExpired ? nowMs : Number(row.window_start_ms);
    const blockedUntil = nextCount > policy.maxAttempts ? nowMs + policy.blockDurationMs : 0;

    await params.db
      .prepare(
        `INSERT INTO auth_rate_limits (bucket_key, attempt_count, window_start_ms, blocked_until_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET
           attempt_count = excluded.attempt_count,
           window_start_ms = excluded.window_start_ms,
           blocked_until_ms = excluded.blocked_until_ms,
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(bucketKey, nextCount, nextWindowStart, blockedUntil, nowMs)
      .run();

    // Opportunistic, hourly-throttled bounded GC (0 extra reads/writes on warm isolates within 1h)
    await pruneExpiredAuthRateLimits({ db: params.db, nowMs }).catch(() => {});

    if (blockedUntil > nowMs) {
      return { allowed: false, retryAfterMs: policy.blockDurationMs };
    }
    return { allowed: true, remaining: Math.max(0, policy.maxAttempts - nextCount) };
  } catch {
    // Graceful fallback if auth_rate_limits table is absent in a legacy test DB
    return { allowed: true, remaining: policy.maxAttempts };
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function hashPassword(password: string, existingSaltHex?: string): Promise<{ hashHex: string; saltHex: string }> {
  const saltBytes = existingSaltHex ? hexToBytes(existingSaltHex) : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = existingSaltHex ?? bytesToHex(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes as BufferSource,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256,
  );
  return { hashHex: bytesToHex(new Uint8Array(bits)), saltHex };
}

export async function verifyPassword(password: string, expectedHashHex: string, saltHex: string): Promise<boolean> {
  const { hashHex } = await hashPassword(password, saltHex);
  return constantTimeEqual(hashHex, expectedHashHex);
}

export function extractAuthTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      if (name === AUTH_COOKIE_NAME) {
        const val = decodeURIComponent(part.slice(idx + 1).trim());
        if (/^[a-f0-9]{64}$/i.test(val)) return val;
      }
    }
  }
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (/^[a-f0-9]{64}$/i.test(token)) return token;
  }
  return null;
}

export function buildAuthSessionCookieHeader(token: string, request: Request): string {
  const url = new URL(request.url);
  const isHttps =
    url.protocol === 'https:' ||
    (request.headers.get('x-forwarded-proto') ?? '').toLowerCase().includes('https');
  const maxAgeSec = Math.floor(AUTH_SESSION_TTL_MS / 1000);
  const parts = [
    `${AUTH_COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearAuthCookieHeader(request: Request): string {
  const url = new URL(request.url);
  const isHttps =
    url.protocol === 'https:' ||
    (request.headers.get('x-forwarded-proto') ?? '').toLowerCase().includes('https');
  const parts = [`${AUTH_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

interface UserRow {
  user_id: string;
  account_id_hash: string;
  email: string;
  email_verified_at_ms?: number | null;
  password_hash: string;
  password_salt: string;
  display_name: string;
  handle: string;
  public_bio: string;
  equipped_badge_id: string | null;
  status: 'active' | 'deletion_pending' | 'deleted';
  current_sync_epoch: number;
  has_premium_entitlement: number;
  subscription_status: SubscriptionStatus;
  subscription_provider: string | null;
  subscription_external_id: string | null;
  subscription_period_end_iso: string | null;
  created_at_ms: number;
  updated_at_ms: number;
  deleted_at_ms: number | null;
  age_band?: AgeBand | null;
  turns_18_month?: string | null;
  health_data_sync_consented_at_ms?: number | null;
  leaderboard_opted_in?: number | null;
  guardian_consent_attested_at_ms?: number | null;
}

interface DeviceRow {
  device_id: string;
  user_id: string;
  label: string;
  platform: DevicePlatform;
  registered_at_ms: number;
  last_seen_at_ms: number;
  last_sync_at_ms: number | null;
  revoked_at_ms: number | null;
}

export interface ValidatedAuthContext {
  readonly user: AuthenticatedAccount;
  readonly sessionHash: string;
  readonly sessionDeviceId: string | null;
  readonly previewModeFreeForAll: boolean;
}

function rowToAuthenticatedAccount(row: UserRow, nowMs?: number): AuthenticatedAccount {
  const effective = getEffectiveAgeBand(
    { ageBand: row.age_band ?? null, turns18Month: row.turns_18_month ?? null },
    new Date(nowMs ?? Date.now()),
  );
  return {
    userId: row.user_id,
    accountIdHash: row.account_id_hash,
    email: row.email,
    emailVerifiedAtIso:
      row.email_verified_at_ms !== null && row.email_verified_at_ms !== undefined
        ? new Date(Number(row.email_verified_at_ms)).toISOString()
        : null,
    displayName: row.display_name,
    handle: row.handle,
    publicBio: row.public_bio ?? '',
    equippedBadgeId: row.equipped_badge_id ?? null,
    status: row.status,
    syncEpoch: row.current_sync_epoch,
    hasPremiumEntitlement: row.has_premium_entitlement === 1,
    subscriptionStatus: row.subscription_status,
    createdAtIso: new Date(row.created_at_ms).toISOString(),
    ageBand: effective.ageBand,
    healthDataSyncConsented:
      row.health_data_sync_consented_at_ms !== null && row.health_data_sync_consented_at_ms !== undefined
        ? true
        : undefined,
    leaderboardOptedIn:
      row.leaderboard_opted_in === 1 ? true : row.leaderboard_opted_in === 0 ? false : undefined,
  };
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function sanitizeHandle(raw: string, fallbackSeed: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 28);
  if (cleaned.length >= 3) return cleaned;
  return `meridian-${fallbackSeed.slice(0, 6)}`;
}

export function isPreviewPremiumFreeForAll(env: MeridianWorkerEnv): boolean {
  return env.PREVIEW_PREMIUM_FREE_FOR_ALL !== 'false';
}

export async function validateAuthSession(
  request: Request,
  db: D1DatabaseLike,
  env: MeridianWorkerEnv,
  nowMs: number = Date.now(),
): Promise<ValidatedAuthContext | null> {
  const token = extractAuthTokenFromRequest(request);
  if (!token) return null;

  const sessionHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.*, s.device_id AS session_device_id, s.expires_at_ms AS session_expires_at_ms, s.revoked_at_ms AS session_revoked_at_ms,
              d.revoked_at_ms AS device_revoked_at_ms
       FROM user_sessions s
       JOIN users u ON u.user_id = s.user_id
       LEFT JOIN devices d ON d.user_id = s.user_id AND d.device_id = s.device_id
       WHERE s.session_hash = ?
       LIMIT 1`,
    )
    .bind(sessionHash)
    .first<
      UserRow & {
        session_device_id: string | null;
        session_expires_at_ms: number;
        session_revoked_at_ms: number | null;
        device_revoked_at_ms: number | null;
      }
    >();

  if (!row) return null;
  if (row.session_revoked_at_ms !== null && row.session_revoked_at_ms !== undefined) return null;
  if (row.device_revoked_at_ms !== null && row.device_revoked_at_ms !== undefined) return null;
  if (row.session_expires_at_ms <= nowMs) return null;
  if (row.status !== 'active') return null;

  // Persist age-band graduation in D1: when the stored band has graduated
  // (13_15 -> 16_17 -> 18_plus, or a stale turns_18_month on an 18_plus row),
  // write the effective band back and clear turns_18_month to NULL once the
  // account reaches 18_plus. The effective values are bound so the 13_15 ->
  // 16_17 step persists its advance (turns_18_month kept) while the 18_plus
  // step clears it; after the write `graduated` is false, so this is a
  // one-time update per graduation step.
  const effective = getEffectiveAgeBand(
    { ageBand: row.age_band ?? null, turns18Month: row.turns_18_month ?? null },
    new Date(nowMs),
  );
  if (effective.graduated) {
    await db
      .prepare('UPDATE users SET age_band = ?, turns_18_month = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind(effective.ageBand, effective.turns18Month, nowMs, row.user_id)
      .run();
  }

  return {
    user: rowToAuthenticatedAccount(row, nowMs),
    sessionHash,
    sessionDeviceId: row.session_device_id ?? null,
    previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
  };
}

export interface TermsAcceptanceInput {
  policyId: string;
  policyVersion: string;
  materialRevision: number;
  accepted: boolean;
}

export async function registerAccount(params: {
  db: D1DatabaseLike;
  env: MeridianWorkerEnv;
  email: string;
  password: string;
  displayName: string;
  handle?: string;
  deviceId?: string;
  deviceLabel?: string;
  platform?: DevicePlatform;
  termsAcceptance?: TermsAcceptanceInput | unknown;
  birthYear?: number;
  birthMonth?: number;
  guardianConsentAttested?: boolean;
  nowMs?: number;
}): Promise<{ ok: true; user: AuthenticatedAccount; sessionToken: string; deviceId: string } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const email = normalizeEmail(params.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Please enter a valid email address.' };
  }
  if (params.password.length < 8 || params.password.length > 128) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Password must be between 8 and 128 characters.' };
  }
  let validatedTermsAcceptance: { policyId: 'terms'; policyVersion: string; materialRevision: number } | null = null;
  {
    // Terms acceptance is MANDATORY for every account registration path. Validation is now
    // unconditional: missing, malformed, or outdated acceptance is rejected with a stable
    // code before any account row is created. The accepted version is checked against the
    // currently applicable Terms policy version, so a stale acceptance cannot be reused.
    const acceptanceResult = validateTermsAcceptanceProof(params.termsAcceptance);
    if (!acceptanceResult.ok) {
      return {
        ok: false,
        status: 400,
        code: acceptanceResult.code,
        message: acceptanceResult.message,
      };
    }
    validatedTermsAcceptance = acceptanceResult.record;
  }

  // Neutral birth month/year age-band resolution (PR 2). The full date of birth is
  // never persisted: only `age_band` ('13_15' | '16_17' | '18_plus') and, for minors,
  // `turns_18_month` are stored. Birth month/year are REQUIRED: missing or invalid
  // fields are rejected with 400 INVALID_BIRTH_DATE before any `users` row is
  // created, so a blocked signup leaves zero rows behind. There is no legacy
  // NULL-age-band default.
  if (params.birthYear === undefined || params.birthMonth === undefined) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_BIRTH_DATE',
      message: 'Enter a valid birth month and year.',
    };
  }
  const resolution = resolveAgeBand(params.birthYear, params.birthMonth, new Date(nowMs));
  if (resolution === 'under_13') {
    return {
      ok: false,
      status: 403,
      code: 'under_minimum_age',
      message: 'Cloud accounts are available from age 13. You can keep using the free offline workspace on this device without an account.',
    };
  }
  if (resolution === 'invalid') {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_BIRTH_DATE',
      message: 'Enter a valid birth month and year.',
    };
  }
  const resolvedAgeBand = resolution.ageBand;
  const resolvedTurns18Month = resolution.turns18Month;
  if (
    (resolvedAgeBand === '13_15' || resolvedAgeBand === '16_17') &&
    params.guardianConsentAttested !== true
  ) {
    return {
      ok: false,
      status: 400,
      code: 'GUARDIAN_CONSENT_REQUIRED',
      message: 'A parent or legal guardian must review and agree to the Vossan AI Terms of Service and Privacy Policy on your behalf before a 13–17 account can be created.',
    };
  }
  const guardianConsentAttestedAtMs =
    (resolvedAgeBand === '13_15' || resolvedAgeBand === '16_17') &&
    params.guardianConsentAttested === true
      ? nowMs
      : null;
  // Leaderboard defaults: hidden for 13_15, nickname-only visible otherwise.
  const leaderboardOptedIn = resolvedAgeBand === '13_15' ? 0 : 1;

  const displayName = params.displayName.trim().slice(0, 60) || 'Explorer';

  // Reserved-nickname + contact-info safety filter (admin / moderator /
  // vossan / official, URLs, emails, phones, @handles).
  const displayNameSafety = validateDisplayNameSafety(displayName);
  if (!displayNameSafety.allowed) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DISPLAY_NAME',
      message: displayNameSafety.reason ?? 'Display name is not allowed.',
    };
  }
  if (params.handle !== undefined) {
    const rawHandleSafety = validateHandleSafety(params.handle);
    if (!rawHandleSafety.allowed) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_HANDLE',
        message: rawHandleSafety.reason ?? 'Handle is not allowed.',
      };
    }
  }

  const existingEmail = await params.db
    .prepare('SELECT user_id FROM users WHERE email = ? LIMIT 1')
    .bind(email)
    .first<{ user_id: string }>();
  if (existingEmail) {
    // Equalize PBKDF2 timing and return a generic response to resist email enumeration
    await hashPassword(params.password, DUMMY_PBKDF2_SALT_HEX);
    return {
      ok: false,
      status: 400,
      code: 'REGISTRATION_UNAVAILABLE',
      message: 'Unable to complete registration with the provided details. Please verify your information or sign in.',
    };
  }

  const userId = `usr_${generateSessionId().slice(0, 24)}`;
  const accountIdHash = (await sha256Hex(`meridian-acct:${userId}`)).slice(0, 32);
  let handle = sanitizeHandle(params.handle || displayName, userId);
  // Belt-and-braces: the sanitized handle itself must also pass the safety
  // filter (e.g. a raw handle that only becomes reserved after sanitizing).
  const handleSafety = validateHandleSafety(handle);
  if (!handleSafety.allowed) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_HANDLE',
      message: handleSafety.reason ?? 'Handle is not allowed.',
    };
  }

  const existingHandle = await params.db
    .prepare('SELECT user_id FROM users WHERE handle = ? LIMIT 1')
    .bind(handle)
    .first<{ user_id: string }>();
  if (existingHandle) {
    handle = `${handle.slice(0, 22)}-${userId.slice(-5)}`;
  }

  const { hashHex, saltHex } = await hashPassword(params.password);
  const deviceId =
    params.deviceId && params.deviceId.trim().length >= 4 && params.deviceId.trim().length <= 64
      ? params.deviceId.trim()
      : `dev_${generateSessionId().slice(0, 16)}`;
  const deviceLabel = (params.deviceLabel?.trim() || 'Web Browser').slice(0, 64);
  const platform: DevicePlatform = params.platform ?? 'web';

  const sessionToken = generateSessionId();
  const sessionHash = await sha256Hex(sessionToken);

  const registrationBatch = [
    params.db
      .prepare(
        `INSERT INTO users (
          user_id, account_id_hash, email, password_hash, password_salt,
          display_name, handle, age_band, turns_18_month, leaderboard_opted_in,
          guardian_consent_attested_at_ms, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        userId,
        accountIdHash,
        email,
        hashHex,
        saltHex,
        displayName,
        handle,
        resolvedAgeBand,
        resolvedTurns18Month,
        leaderboardOptedIn,
        guardianConsentAttestedAtMs,
        nowMs,
        nowMs,
      ),
    params.db
      .prepare(
        `INSERT INTO devices (
          device_id, user_id, label, platform, registered_at_ms, last_seen_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(deviceId, userId, deviceLabel, platform, nowMs, nowMs),
    params.db
      .prepare(
        `INSERT INTO user_sessions (
          session_hash, user_id, device_id, created_at_ms, expires_at_ms, last_seen_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(sessionHash, userId, deviceId, nowMs, nowMs + AUTH_SESSION_TTL_MS, nowMs),
    params.db
      .prepare(
        `INSERT OR IGNORE INTO premium_entitlements (
          user_id, account_id_hash, has_premium_entitlement, subscription_status, updated_at_ms
        ) VALUES (?, ?, 0, 'preview_free', ?)`,
      )
      .bind(userId, accountIdHash, nowMs),
    params.db
      .prepare(
        `INSERT OR IGNORE INTO sync_metadata (
          user_id, current_sync_epoch, last_committed_seq, updated_at_ms
        ) VALUES (?, 1, 0, ?)`,
      )
      .bind(userId, nowMs),
    params.db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'account_registered', ?, ?)`,
      )
      .bind(`evt_${generateSessionId().slice(0, 16)}`, userId, accountIdHash, JSON.stringify({ deviceId, platform }), nowMs),
  ];

  if (validatedTermsAcceptance) {
    registrationBatch.push(
      params.db
        .prepare(
          `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
           VALUES (?, ?, ?, 'terms_accepted', ?, ?)`,
        )
        .bind(
          `evt_${generateSessionId().slice(0, 16)}`,
          userId,
          accountIdHash,
          JSON.stringify({
            policyId: validatedTermsAcceptance.policyId,
            policyVersion: validatedTermsAcceptance.policyVersion,
            materialRevision: validatedTermsAcceptance.materialRevision,
          }),
          nowMs,
        ),
    );
  }

  await params.db.batch(registrationBatch);

  return {
    ok: true,
    user: {
      userId,
      accountIdHash,
      email,
      displayName,
      handle,
      publicBio: '',
      equippedBadgeId: null,
      status: 'active',
      syncEpoch: 1,
      hasPremiumEntitlement: false,
      subscriptionStatus: 'preview_free',
      createdAtIso: new Date(nowMs).toISOString(),
      ageBand: resolvedAgeBand,
      healthDataSyncConsented: undefined,
      leaderboardOptedIn: leaderboardOptedIn === 1,
    },
    sessionToken,
    deviceId,
  };
}

export async function loginAccount(params: {
  db: D1DatabaseLike;
  email: string;
  password: string;
  deviceId?: string;
  deviceLabel?: string;
  platform?: DevicePlatform;
  nowMs?: number;
}): Promise<{ ok: true; user: AuthenticatedAccount; sessionToken: string; deviceId: string } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const email = normalizeEmail(params.email);

  const row = await params.db
    .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
    .bind(email)
    .first<UserRow>();

  if (!row || row.status !== 'active') {
    // Equalize PBKDF2 work so non-existent/deleted accounts cannot be distinguished by timing
    await hashPassword(params.password, DUMMY_PBKDF2_SALT_HEX);
    return { ok: false, status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
  }

  const valid = await verifyPassword(params.password, row.password_hash, row.password_salt);
  if (!valid) {
    return { ok: false, status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
  }

  const deviceId =
    params.deviceId && params.deviceId.trim().length >= 4 && params.deviceId.trim().length <= 64
      ? params.deviceId.trim()
      : `dev_${generateSessionId().slice(0, 16)}`;
  const deviceLabel = (params.deviceLabel?.trim() || 'Web Browser').slice(0, 64);
  const platform: DevicePlatform = params.platform ?? 'web';

  // Ensure device is not revoked; if previously revoked, require a new deviceId
  const existingDevice = await params.db
    .prepare('SELECT * FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(row.user_id, deviceId)
    .first<DeviceRow>();

  const effectiveDeviceId =
    existingDevice && existingDevice.revoked_at_ms !== null
      ? `dev_${generateSessionId().slice(0, 16)}`
      : deviceId;

  const sessionToken = generateSessionId();
  const sessionHash = await sha256Hex(sessionToken);

  const stmts = [
    params.db
      .prepare(
        `INSERT INTO devices (device_id, user_id, label, platform, registered_at_ms, last_seen_at_ms)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, device_id) DO UPDATE SET last_seen_at_ms = excluded.last_seen_at_ms, label = excluded.label`,
      )
      .bind(effectiveDeviceId, row.user_id, deviceLabel, platform, nowMs, nowMs),
    params.db
      .prepare(
        `INSERT INTO user_sessions (session_hash, user_id, device_id, created_at_ms, expires_at_ms, last_seen_at_ms)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(sessionHash, row.user_id, effectiveDeviceId, nowMs, nowMs + AUTH_SESSION_TTL_MS, nowMs),
  ];

  await params.db.batch(stmts);

  return {
    ok: true,
    user: rowToAuthenticatedAccount(row, nowMs),
    sessionToken,
    deviceId: effectiveDeviceId,
  };
}

export async function logoutSession(db: D1DatabaseLike, sessionHash: string, nowMs: number = Date.now()): Promise<void> {
  await db
    .prepare('UPDATE user_sessions SET revoked_at_ms = COALESCE(revoked_at_ms, ?) WHERE session_hash = ?')
    .bind(nowMs, sessionHash)
    .run();
}

export async function listUserSessions(
  db: D1DatabaseLike,
  userId: string,
  currentSessionHash: string,
): Promise<AuthenticatedSessionInfo[]> {
  const res = await db
    .prepare(
      `SELECT session_hash, device_id, created_at_ms, expires_at_ms, last_seen_at_ms, revoked_at_ms
       FROM user_sessions
       WHERE user_id = ?
       ORDER BY created_at_ms DESC`,
    )
    .bind(userId)
    .all<{
      session_hash: string;
      device_id: string | null;
      created_at_ms: number;
      expires_at_ms: number;
      last_seen_at_ms: number;
      revoked_at_ms: number | null;
    }>();

  return res.results.map((s) => ({
    sessionIdPrefix: s.session_hash.slice(0, 12),
    deviceId: s.device_id ?? null,
    createdAtIso: new Date(s.created_at_ms).toISOString(),
    expiresAtIso: new Date(s.expires_at_ms).toISOString(),
    lastSeenAtIso: new Date(s.last_seen_at_ms).toISOString(),
    revokedAtIso: s.revoked_at_ms ? new Date(s.revoked_at_ms).toISOString() : null,
    isCurrentSession: constantTimeEqual(s.session_hash, currentSessionHash),
  }));
}

export async function revokeAllOtherSessions(params: {
  db: D1DatabaseLike;
  userId: string;
  accountIdHash: string;
  currentSessionHash: string;
  nowMs?: number;
}): Promise<{ revokedCount: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const countRow = await params.db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND session_hash != ? AND revoked_at_ms IS NULL',
    )
    .bind(params.userId, params.currentSessionHash)
    .first<{ cnt: number }>();

  await params.db.batch([
    params.db
      .prepare(
        'UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND session_hash != ? AND revoked_at_ms IS NULL',
      )
      .bind(nowMs, params.userId, params.currentSessionHash),
    params.db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'sessions_revoked_other', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        params.userId,
        params.accountIdHash,
        JSON.stringify({ revokedCount: Number(countRow?.cnt ?? 0) }),
        nowMs,
      ),
  ]);

  return { revokedCount: Number(countRow?.cnt ?? 0) };
}

export async function listUserDevices(
  db: D1DatabaseLike,
  userId: string,
  currentDeviceId?: string | null,
): Promise<RegisteredDeviceInfo[]> {
  const res = await db
    .prepare('SELECT * FROM devices WHERE user_id = ? ORDER BY registered_at_ms DESC')
    .bind(userId)
    .all<DeviceRow>();
  return res.results.map((d) => ({
    deviceId: d.device_id,
    label: d.label,
    platform: d.platform,
    registeredAtIso: new Date(d.registered_at_ms).toISOString(),
    lastSeenAtIso: new Date(d.last_seen_at_ms).toISOString(),
    lastSyncAtIso: d.last_sync_at_ms ? new Date(d.last_sync_at_ms).toISOString() : null,
    revokedAtIso: d.revoked_at_ms ? new Date(d.revoked_at_ms).toISOString() : null,
    isCurrentDevice: Boolean(currentDeviceId && d.device_id === currentDeviceId),
  }));
}

export async function registerOrUpdateDevice(params: {
  db: D1DatabaseLike;
  userId: string;
  deviceId: string;
  label: string;
  platform: DevicePlatform;
  nowMs?: number;
}): Promise<RegisteredDeviceInfo> {
  const nowMs = params.nowMs ?? Date.now();
  const existing = await params.db
    .prepare('SELECT revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(params.userId, params.deviceId)
    .first<{ revoked_at_ms: number | null }>();
  if (existing && existing.revoked_at_ms !== null && existing.revoked_at_ms !== undefined) {
    const err = new Error('This device has been revoked and cannot be re-registered under the same deviceId.');
    (err as Error & { code?: string; status?: number }).code = 'DEVICE_REVOKED';
    (err as Error & { code?: string; status?: number }).status = 403;
    throw err;
  }

  const cleanLabel = params.label.trim().slice(0, 64) || 'Web Browser';
  await params.db
    .prepare(
      `INSERT INTO devices (device_id, user_id, label, platform, registered_at_ms, last_seen_at_ms)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, device_id) DO UPDATE SET
         label = excluded.label,
         platform = excluded.platform,
         last_seen_at_ms = excluded.last_seen_at_ms`,
    )
    .bind(params.deviceId, params.userId, cleanLabel, params.platform, nowMs, nowMs)
    .run();

  const row = await params.db
    .prepare('SELECT * FROM devices WHERE user_id = ? AND device_id = ?')
    .bind(params.userId, params.deviceId)
    .first<DeviceRow>();

  return {
    deviceId: row!.device_id,
    label: row!.label,
    platform: row!.platform,
    registeredAtIso: new Date(row!.registered_at_ms).toISOString(),
    lastSeenAtIso: new Date(row!.last_seen_at_ms).toISOString(),
    lastSyncAtIso: row!.last_sync_at_ms ? new Date(row!.last_sync_at_ms).toISOString() : null,
    revokedAtIso: row!.revoked_at_ms ? new Date(row!.revoked_at_ms).toISOString() : null,
  };
}

export async function revokeUserDevice(params: {
  db: D1DatabaseLike;
  syncCoordinator?: DurableObjectNamespaceLike;
  userId: string;
  accountIdHash: string;
  deviceId: string;
  nowMs?: number;
}): Promise<{ revoked: boolean; alreadyRevoked?: boolean; rotationRequired?: boolean }> {
  const nowMs = params.nowMs ?? Date.now();
  const existing = await params.db
    .prepare('SELECT device_id, revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ?')
    .bind(params.userId, params.deviceId)
    .first<{ device_id: string; revoked_at_ms: number | null }>();

  if (!existing) return { revoked: false };

  const alreadyRevoked = existing.revoked_at_ms !== null && existing.revoked_at_ms !== undefined;

  if (!alreadyRevoked) {
    await params.db.batch([
      params.db
        .prepare('UPDATE devices SET revoked_at_ms = COALESCE(revoked_at_ms, ?) WHERE user_id = ? AND device_id = ?')
        .bind(nowMs, params.userId, params.deviceId),
      params.db
        .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND device_id = ? AND revoked_at_ms IS NULL')
        .bind(nowMs, params.userId, params.deviceId),
      params.db
        .prepare(
          `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
           VALUES (?, ?, ?, 'device_revoked', ?, ?)`,
        )
        .bind(`evt_${generateSessionId().slice(0, 16)}`, params.userId, params.accountIdHash, JSON.stringify({ deviceId: params.deviceId }), nowMs),
    ]);
  }

  // Trigger E2EE revocation & key rotation requirement (idempotent)
  let rotationRequired = false;
  try {
    const e2eeRevoke = await markE2eeDeviceRevoked({
      db: params.db,
      userId: params.userId,
      deviceId: params.deviceId,
      nowMs,
    });
    rotationRequired = e2eeRevoke.rotationRequired;
  } catch {
    // Graceful fallback if e2ee tables are absent in a legacy test DB
  }

  if (params.syncCoordinator) {
    const stub = params.syncCoordinator.get(params.syncCoordinator.idFromName(params.accountIdHash));
    await stub.fetch('https://sync.internal/sync/revoke-device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: params.deviceId }),
    });
  }

  return { revoked: true, alreadyRevoked, rotationRequired };
}

export async function updatePublicProfileMetadata(params: {
  db: D1DatabaseLike;
  userId: string;
  displayName?: string;
  publicBio?: string;
  equippedBadgeId?: string | null;
  healthDataSyncConsented?: boolean;
  leaderboardOptedIn?: boolean;
  nowMs?: number;
}): Promise<AuthenticatedAccount | null> {
  const nowMs = params.nowMs ?? Date.now();
  const row = await params.db
    .prepare('SELECT * FROM users WHERE user_id = ? AND status = ?')
    .bind(params.userId, 'active')
    .first<UserRow>();
  if (!row) return null;

  const nextDisplayName =
    params.displayName !== undefined ? params.displayName.trim().slice(0, 60) || row.display_name : row.display_name;
  const nextBio = params.publicBio !== undefined ? params.publicBio.trim().slice(0, 240) : row.public_bio;
  const nextBadge = params.equippedBadgeId !== undefined ? params.equippedBadgeId : row.equipped_badge_id;
  const nextHealthConsentedAtMs =
    params.healthDataSyncConsented === true
      ? nowMs
      : params.healthDataSyncConsented === false
        ? null
        : (row.health_data_sync_consented_at_ms ?? null);
  const nextLeaderboardOptedIn =
    params.leaderboardOptedIn !== undefined ? (params.leaderboardOptedIn ? 1 : 0) : (row.leaderboard_opted_in ?? 1);

  const updateStmt = params.db
    .prepare(
      'UPDATE users SET display_name = ?, public_bio = ?, equipped_badge_id = ?, health_data_sync_consented_at_ms = ?, leaderboard_opted_in = ?, updated_at_ms = ? WHERE user_id = ?',
    )
    .bind(nextDisplayName, nextBio, nextBadge, nextHealthConsentedAtMs, nextLeaderboardOptedIn, nowMs, params.userId);

  if (params.healthDataSyncConsented === false) {
    await params.db.batch([
      updateStmt,
      params.db
        .prepare(
          "DELETE FROM sync_records WHERE user_id = ? AND entity_type IN ('workout', 'nutrition_log', 'wellbeing_log')",
        )
        .bind(params.userId),
    ]);
  } else {
    await updateStmt.run();
  }

  return rowToAuthenticatedAccount(
    {
      ...row,
      display_name: nextDisplayName,
      public_bio: nextBio,
      equipped_badge_id: nextBadge,
      health_data_sync_consented_at_ms: nextHealthConsentedAtMs,
      leaderboard_opted_in: nextLeaderboardOptedIn,
      updated_at_ms: nowMs,
    },
    nowMs,
  );
}

export async function getServerEntitlementSnapshot(
  db: D1DatabaseLike,
  env: MeridianWorkerEnv,
  userId: string,
  nowMs: number = Date.now(),
): Promise<ServerEntitlementSnapshot | null> {
  const row = await db
    .prepare('SELECT * FROM users WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<UserRow>();
  if (!row) return null;

  let cancelAtPeriodEnd = false;
  let billingInterval: 'month' | null = row.subscription_provider ? 'month' : null;
  try {
    const subRow = await db
      .prepare('SELECT cancel_at_period_end, billing_interval FROM subscriptions WHERE user_id = ? ORDER BY updated_at_ms DESC LIMIT 1')
      .bind(userId)
      .first<{ cancel_at_period_end: number; billing_interval: string }>();
    if (subRow) {
      cancelAtPeriodEnd = subRow.cancel_at_period_end === 1;
      billingInterval = subRow.billing_interval === 'month' ? 'month' : null;
    }
  } catch {
    // subscriptions table not present in legacy partial-migration tests
  }

  let hasEntitlement = row.has_premium_entitlement === 1;
  let subscriptionStatus = row.subscription_status;
  if (hasEntitlement && subscriptionStatus === 'canceled' && row.subscription_period_end_iso) {
    const endMs = Date.parse(row.subscription_period_end_iso);
    if (Number.isFinite(endMs) && endMs <= nowMs) {
      hasEntitlement = false;
      subscriptionStatus = 'expired';
    }
  }

  return {
    accountIdHash: row.account_id_hash,
    hasPremiumEntitlement: hasEntitlement,
    subscriptionStatus,
    previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
    provider: row.subscription_provider ?? null,
    currentPeriodEndIso: row.subscription_period_end_iso ?? null,
    cancelAtPeriodEnd,
    billingInterval,
    verifiedAtIso: new Date(nowMs).toISOString(),
  };
}

/**
 * Future server-side payment webhook handler boundary.
 * Only accepts events whose cryptographic signature was verified server-side.
 */
export async function applyVerifiedEntitlementEvent(
  db: D1DatabaseLike,
  env: MeridianWorkerEnv,
  event: SubscriptionLifecycleEvent,
  nowMs: number = Date.now(),
): Promise<ServerEntitlementSnapshot> {
  if (!event.signatureVerified) {
    throw new Error('Refusing to update entitlement from an unverified subscription lifecycle event.');
  }
  const row = await db
    .prepare('SELECT * FROM users WHERE account_id_hash = ? LIMIT 1')
    .bind(event.accountIdHash)
    .first<UserRow>();
  if (!row) {
    throw new Error('Account not found for subscription lifecycle event.');
  }

  // Idempotency guard: ignore duplicate verified webhook event replays cleanly
  const existingEvent = await db
    .prepare('SELECT event_id FROM entitlement_events WHERE event_id = ? LIMIT 1')
    .bind(event.eventId)
    .first<{ event_id: string }>();
  if (existingEvent) {
    return (await getServerEntitlementSnapshot(db, env, row.user_id, nowMs))!;
  }

  let hasEntitlement = 0;
  let status: SubscriptionStatus = 'none';
  if (event.type === 'subscription_created' || event.type === 'subscription_renewed') {
    hasEntitlement = 1;
    status = 'active';
  } else if (event.type === 'subscription_canceled') {
    hasEntitlement = 0;
    status = 'canceled';
  } else if (event.type === 'subscription_expired' || event.type === 'entitlement_revoked') {
    hasEntitlement = 0;
    status = 'expired';
  }

  await db.batch([
    db
      .prepare(
        `INSERT INTO entitlement_events (event_id, user_id, provider, event_type, occurred_at_iso, applied_at_ms)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(event.eventId, row.user_id, event.provider, event.type, event.occurredAtIso, nowMs),
    db
      .prepare(
        `INSERT INTO premium_entitlements (
          user_id, account_id_hash, has_premium_entitlement, subscription_status,
          provider, external_subscription_id, current_period_end_iso, last_verified_event_id, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          has_premium_entitlement = excluded.has_premium_entitlement,
          subscription_status = excluded.subscription_status,
          provider = excluded.provider,
          external_subscription_id = excluded.external_subscription_id,
          current_period_end_iso = excluded.current_period_end_iso,
          last_verified_event_id = excluded.last_verified_event_id,
          updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(
        row.user_id,
        row.account_id_hash,
        hasEntitlement,
        status,
        event.provider,
        event.providerSubscriptionId ?? null,
        event.currentPeriodEndIso ?? null,
        event.eventId,
        nowMs,
      ),
    db
      .prepare(
        `UPDATE users SET
          has_premium_entitlement = ?,
          subscription_status = ?,
          subscription_provider = ?,
          subscription_external_id = ?,
          subscription_period_end_iso = ?,
          updated_at_ms = ?
         WHERE user_id = ?`,
      )
      .bind(
        hasEntitlement,
        status,
        event.provider,
        event.providerSubscriptionId ?? null,
        event.currentPeriodEndIso ?? null,
        nowMs,
        row.user_id,
      ),
  ]);

  return (await getServerEntitlementSnapshot(db, env, row.user_id, nowMs))!;
}

export async function exportCloudAccountData(
  db: D1DatabaseLike,
  user: AuthenticatedAccount,
  nowMs: number = Date.now(),
): Promise<CloudAccountExportPayload> {
  const [devices, syncRes, xpRes, dayRes, postRes, commentRes] = await Promise.all([
    listUserDevices(db, user.userId),
    db
      .prepare('SELECT * FROM sync_records WHERE user_id = ? ORDER BY server_seq ASC')
      .bind(user.userId)
      .all<Record<string, unknown>>(),
    db
      .prepare('SELECT * FROM xp_ledger_entries WHERE user_id = ? ORDER BY created_at_iso ASC')
      .bind(user.userId)
      .all<Record<string, unknown>>(),
    db
      .prepare('SELECT * FROM day_session_records WHERE user_id = ? ORDER BY day_id ASC')
      .bind(user.userId)
      .all<Record<string, unknown>>(),
    db
      .prepare('SELECT * FROM community_posts WHERE user_id = ? AND status != ? ORDER BY created_at_ms DESC')
      .bind(user.userId, 'deleted')
      .all<Record<string, unknown>>(),
    db
      .prepare('SELECT * FROM community_comments WHERE user_id = ? AND status != ? ORDER BY created_at_ms DESC')
      .bind(user.userId, 'deleted')
      .all<Record<string, unknown>>(),
  ]);

  const syncRecords = syncRes.results.map((r) => ({
    entityType: r.entity_type as CloudAccountExportPayload['syncRecords'][number]['entityType'],
    entityId: String(r.entity_id),
    version: Number(r.version),
    serverSeq: Number(r.server_seq),
    syncEpoch: Number(r.sync_epoch),
    updatedAtMs: Number(r.updated_at_ms),
    ...(r.deleted_at_ms !== null && r.deleted_at_ms !== undefined ? { deletedAtMs: Number(r.deleted_at_ms) } : {}),
    ...(typeof r.payload_json === 'string' ? { payload: JSON.parse(r.payload_json) } : {}),
    ...(typeof r.encrypted_payload_json === 'string' ? { encryptedPayload: JSON.parse(r.encrypted_payload_json) } : {}),
  }));

  const xpLedgerEntries = xpRes.results.map((r) => ({
    id: String(r.record_id),
    idempotencyKey: String(r.idempotency_key),
    sourceType: String(r.source_type) as CloudAccountExportPayload['xpLedgerEntries'][number]['sourceType'],
    sourceEntityId: String(r.source_entity_id),
    sessionDayId: String(r.session_day_id),
    xpAmount: Number(r.xp_amount),
    status: String(r.status) as CloudAccountExportPayload['xpLedgerEntries'][number]['status'],
    label: String(r.label ?? ''),
    reversible: false,
    createdAt: String(r.created_at_iso),
    updatedAt: String(r.committed_at_iso ?? r.created_at_iso),
    committedAt: r.committed_at_iso ? String(r.committed_at_iso) : undefined,
  }));

  const daySessions = dayRes.results.map((r) => ({
    dayId: String(r.day_id),
    timeZone: String(r.time_zone),
    status: String(r.status) as CloudAccountExportPayload['daySessions'][number]['status'],
    committedRewardCount: Number(r.committed_reward_count),
    committedXpTotal: Number(r.committed_xp_total),
    invalidatedRewardCount: 0,
    achievementsUnlocked: [],
    levelBefore: 1,
    levelAfter: 1,
    closedAt: r.closed_at_iso ? String(r.closed_at_iso) : undefined,
    updatedAt: String(r.closed_at_iso ?? new Date(nowMs).toISOString()),
  }));

  return {
    exportedAtIso: new Date(nowMs).toISOString(),
    manifest: {
      format: 'vossan-cloud-account-export',
      version: 1,
      generatedAtIso: new Date(nowMs).toISOString(),
      included: [
        'account profile (non-secret fields)',
        'registered devices',
        'sync records (E2EE envelopes where applicable)',
        'XP ledger entries',
        'day session records',
        'community posts and comments',
        'E2EE key metadata and recovery-blob presence',
      ],
      excluded: [
        'password hashes',
        'session tokens',
        'recovery token hashes',
        'E2EE private keys',
        'recovery key plaintext',
        'Stripe secrets and provider API keys',
      ],
      counts: {
        devices: devices.length,
        syncRecords: syncRecords.length,
        xpLedgerEntries: xpLedgerEntries.length,
        daySessions: daySessions.length,
        communityPosts: postRes.results.length,
        communityComments: commentRes.results.length,
      },
      sensitiveDataHandling:
        'Reflections and AI Coach conversations are exported only as AES-256-GCM envelopes; the server has no decryption keys.',
    } satisfies CloudAccountExportManifest,
    account: user,
    devices,
    syncRecords,
    xpLedgerEntries,
    daySessions,
    communityPosts: postRes.results.map((p) => ({
      id: String(p.id),
      author: {
        userId: user.userId,
        handle: user.handle,
        displayName: user.displayName,
        bio: user.publicBio,
        level: 1,
        title: 'Explorer',
        equippedBadgeId: user.equippedBadgeId,
        verifiedXp: 0,
        joinedAtIso: user.createdAtIso,
      },
      category: String(p.category) as CloudAccountExportPayload['communityPosts'][number]['category'],
      title: String(p.title),
      body: String(p.body),
      status: String(p.status) as 'active' | 'hidden_by_moderation',
      commentCount: 0,
      isOwnPost: true,
      edited: Number(p.updated_at_ms) > Number(p.created_at_ms),
      createdAtIso: new Date(Number(p.created_at_ms)).toISOString(),
      updatedAtIso: new Date(Number(p.updated_at_ms)).toISOString(),
    })),
    communityComments: commentRes.results.map((c) => ({
      id: String(c.id),
      postId: String(c.post_id),
      author: {
        userId: user.userId,
        handle: user.handle,
        displayName: user.displayName,
        bio: user.publicBio,
        level: 1,
        title: 'Explorer',
        equippedBadgeId: user.equippedBadgeId,
        verifiedXp: 0,
        joinedAtIso: user.createdAtIso,
      },
      body: String(c.body),
      status: String(c.status) as 'active' | 'hidden_by_moderation',
      isOwnComment: true,
      edited: Number(c.updated_at_ms) > Number(c.created_at_ms),
      createdAtIso: new Date(Number(c.created_at_ms)).toISOString(),
      updatedAtIso: new Date(Number(c.updated_at_ms)).toISOString(),
    })),
    e2eeMetadata: await (async () => {
      const encryptedSensitiveRecordCount = syncRecords.filter((r) => Boolean(r.encryptedPayload)).length;
      try {
        const [e2eeMeta, recoveryRow] = await Promise.all([
          db
            .prepare('SELECT current_key_version, rotation_required FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
            .bind(user.userId)
            .first<{ current_key_version: number; rotation_required: number }>(),
          db
            .prepare('SELECT key_version FROM e2ee_recovery_blobs WHERE user_id = ? LIMIT 1')
            .bind(user.userId)
            .first<{ key_version: number }>(),
        ]);
        await db
          .prepare(
            `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
             VALUES (?, ?, ?, 'account_data_exported', ?, ?)`,
          )
          .bind(
            `evt_${generateSessionId().slice(0, 16)}`,
            user.userId,
            user.accountIdHash,
            JSON.stringify({ syncRecordCount: syncRecords.length, encryptedSensitiveRecordCount }),
            nowMs,
          )
          .run();
        return {
          initialized: Boolean(e2eeMeta),
          currentKeyVersion: e2eeMeta ? Number(e2eeMeta.current_key_version) : 0,
          rotationRequired: Boolean(e2eeMeta && Number(e2eeMeta.rotation_required) === 1),
          hasRecoveryBlob: Boolean(recoveryRow),
          encryptedSensitiveRecordCount,
          sensitivePayloadNote:
            'Sensitive entities (reflections and AI Coach conversations) are exported as end-to-end encrypted AES-256-GCM envelopes. The server never has decryption keys.',
        };
      } catch {
        return {
          initialized: false,
          currentKeyVersion: 0,
          rotationRequired: false,
          hasRecoveryBlob: false,
          encryptedSensitiveRecordCount,
          sensitivePayloadNote:
            'Sensitive entities (reflections and AI Coach conversations) are exported as end-to-end encrypted AES-256-GCM envelopes. The server never has decryption keys.',
        };
      }
    })(),
  };
}

export async function deleteCloudAccount(params: {
  db: D1DatabaseLike;
  syncCoordinator?: DurableObjectNamespaceLike;
  user: AuthenticatedAccount;
  nowMs?: number;
}): Promise<AccountDeletionResponse> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, user } = params;

  // Idempotent retry check: if deletion already completed, return the stored durable receipt
  try {
    const existingReceipt = await db
      .prepare('SELECT receipt_json FROM account_deletion_receipts WHERE user_id = ? LIMIT 1')
      .bind(user.userId)
      .first<{ receipt_json: string }>();
    if (existingReceipt) {
      return JSON.parse(existingReceipt.receipt_json) as AccountDeletionResponse;
    }
  } catch {
    // Legacy DB without account_deletion_receipts table
  }

  const [sessionCountRow, deviceCountRow, syncCountRow, mutationCountRow] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND revoked_at_ms IS NULL').bind(user.userId).first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM devices WHERE user_id = ? AND revoked_at_ms IS NULL').bind(user.userId).first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ?').bind(user.userId).first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM applied_mutations WHERE user_id = ?').bind(user.userId).first<{ cnt: number }>(),
  ]);

  const nextEpoch = user.syncEpoch + 1;

  // Step 1: Mark deletion_pending, bump epoch, revoke all sessions & devices immediately
  await db.batch([
    db
      .prepare('UPDATE users SET status = ?, current_sync_epoch = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind('deletion_pending', nextEpoch, nowMs, user.userId),
    db
      .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, user.userId),
    db
      .prepare(
        `UPDATE devices
         SET revoked_at_ms = COALESCE(revoked_at_ms, ?),
             label = 'Deleted Device',
             public_key_fingerprint = NULL,
             last_sync_at_ms = NULL
         WHERE user_id = ?`,
      )
      .bind(nowMs, user.userId),
  ]);

  // Step 2: Immediately block new sync operations and wipe UserSyncCoordinatorDO state
  if (params.syncCoordinator) {
    const stub = params.syncCoordinator.get(params.syncCoordinator.idFromName(user.accountIdHash));
    await stub.fetch('https://sync.internal/sync/bump-epoch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountStatus: 'deletion_pending' }),
    });
    await stub.fetch('https://sync.internal/sync/wipe', { method: 'POST' });
  }

  const backupPurgeMs = nowMs + Math.min(30 * 24 * 60 * 60 * 1000, SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs);
  const receipt: AccountDeletionResponse = {
    accountIdHash: user.accountIdHash,
    status: 'deleted',
    deletedAtIso: new Date(nowMs).toISOString(),
    revocationCompletedAtIso: new Date(nowMs).toISOString(),
    userDataDeletionRequestedAtIso: new Date(nowMs).toISOString(),
    physicalD1DeletionCompletedAtIso: new Date(nowMs).toISOString(),
    deletionState: 'completed_pending_backup',
    backupOrDelayedCleanupPending: true,
    localWorkspacePreserved: true,
    revokedSessionCount: Number(sessionCountRow?.cnt ?? 0),
    revokedDeviceCount: Number(deviceCountRow?.cnt ?? 0),
    invalidatedSyncEpoch: user.syncEpoch,
    deletedCloudSyncRecords: Number(syncCountRow?.cnt ?? 0),
    deletedCloudApiKeys: 0,
    deletedIdempotencyRecords: Number(mutationCountRow?.cnt ?? 0),
    backupPurgeScheduledByIso: new Date(backupPurgeMs).toISOString(),
  };

  // Detect optional Window 3 tables so legacy databases can still complete deletion.
  const tableExists = async (name: string): Promise<boolean> => {
    try {
      const row = await db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
        .bind(name)
        .first<{ name: string }>();
      return Boolean(row);
    } catch {
      return false;
    }
  };
  const [
    hasE2eeWrapped,
    hasE2eeRecovery,
    hasE2eeDeviceKeys,
    hasE2eeMetadata,
    hasDeletionReceipts,
    hasCloudBackups,
    hasSubscriptions,
    hasBillingCustomers,
    hasPaymentWebhookEvents,
    hasCommunityBlocks,
  ] =
    await Promise.all([
      tableExists('e2ee_wrapped_keys'),
      tableExists('e2ee_recovery_blobs'),
      tableExists('e2ee_device_keys'),
      tableExists('e2ee_key_metadata'),
      tableExists('account_deletion_receipts'),
      tableExists('cloud_backups'),
      tableExists('subscriptions'),
      tableExists('billing_customers'),
      tableExists('payment_webhook_events'),
      tableExists('community_user_blocks'),
    ]);

  let hasLegalHoldColumn = false;
  try {
    const postCols = await db.prepare('PRAGMA table_info(community_posts)').all<{ name: string }>();
    hasLegalHoldColumn = (postCols.results ?? []).some((c) => c.name === 'legal_hold');
  } catch {
    hasLegalHoldColumn = false;
  }

  const commentHoldCond = hasLegalHoldColumn
    ? `(legal_hold = 1 OR EXISTS (SELECT 1 FROM community_reports r WHERE r.target_type = 'comment' AND r.target_id = community_comments.id AND r.status = 'open'))`
    : `EXISTS (SELECT 1 FROM community_reports r WHERE r.target_type = 'comment' AND r.target_id = community_comments.id AND r.status = 'open')`;

  const childCommentHoldCond = hasLegalHoldColumn
    ? `EXISTS (SELECT 1 FROM community_comments c WHERE c.post_id = community_posts.id AND (c.legal_hold = 1 OR EXISTS (SELECT 1 FROM community_reports r WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.status = 'open')))`
    : `EXISTS (SELECT 1 FROM community_comments c WHERE c.post_id = community_posts.id AND EXISTS (SELECT 1 FROM community_reports r WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.status = 'open'))`;

  const postHoldCond = hasLegalHoldColumn
    ? `(legal_hold = 1 OR EXISTS (SELECT 1 FROM community_reports r WHERE r.target_type = 'post' AND r.target_id = community_posts.id AND r.status = 'open') OR ${childCommentHoldCond})`
    : `(EXISTS (SELECT 1 FROM community_reports r WHERE r.target_type = 'post' AND r.target_id = community_posts.id AND r.status = 'open') OR ${childCommentHoldCond})`;

  // Step 3: Hard-delete all user-owned D1 records (sync, XP, idempotency, E2EE, tokens, community, sessions)
  const deleteStatements = [
    db.prepare('DELETE FROM sync_records WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM applied_mutations WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM expired_mutation_tombstones WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM sync_cursors WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM sync_metadata WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM xp_ledger_entries WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM day_session_records WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM premium_entitlements WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM entitlement_events WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM auth_action_tokens WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM community_reports WHERE reporter_user_id = ?').bind(user.userId),
    db.prepare(`DELETE FROM community_comments WHERE user_id = ? AND NOT ${commentHoldCond}`).bind(user.userId),
    db
      .prepare(
        `UPDATE community_comments SET status = 'hidden_by_moderation', updated_at_ms = ? WHERE user_id = ? AND ${commentHoldCond}`,
      )
      .bind(nowMs, user.userId),
    db.prepare(`DELETE FROM community_posts WHERE user_id = ? AND NOT ${postHoldCond}`).bind(user.userId),
    db
      .prepare(
        `UPDATE community_posts SET status = 'hidden_by_moderation', updated_at_ms = ? WHERE user_id = ? AND ${postHoldCond}`,
      )
      .bind(nowMs, user.userId),
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(user.userId),
    db
      .prepare(
        `UPDATE users SET
          status = 'deleted',
          email = ?,
          handle = ?,
          display_name = 'Deleted Account',
          public_bio = '',
          equipped_badge_id = NULL,
          password_hash = '',
          password_salt = '',
          deleted_at_ms = ?,
          updated_at_ms = ?
         WHERE user_id = ?`,
      )
      .bind(`deleted-${user.accountIdHash}@deleted.meridian.invalid`, `deleted-${user.accountIdHash.slice(0, 12)}`, nowMs, nowMs, user.userId),
    db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'account_deleted', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        user.userId,
        user.accountIdHash,
        JSON.stringify({ invalidatedSyncEpoch: user.syncEpoch }),
        nowMs,
      ),
  ];

  if (hasE2eeWrapped) {
    deleteStatements.push(db.prepare('DELETE FROM e2ee_wrapped_keys WHERE user_id = ?').bind(user.userId));
  }
  if (hasE2eeRecovery) {
    deleteStatements.push(db.prepare('DELETE FROM e2ee_recovery_blobs WHERE user_id = ?').bind(user.userId));
  }
  if (hasE2eeDeviceKeys) {
    deleteStatements.push(db.prepare('DELETE FROM e2ee_device_keys WHERE user_id = ?').bind(user.userId));
  }
  if (hasE2eeMetadata) {
    deleteStatements.push(db.prepare('DELETE FROM e2ee_key_metadata WHERE user_id = ?').bind(user.userId));
  }
  if (hasCloudBackups) {
    deleteStatements.push(db.prepare('DELETE FROM cloud_backups WHERE user_id = ?').bind(user.userId));
  }
  if (hasSubscriptions) {
    deleteStatements.push(db.prepare('DELETE FROM subscriptions WHERE user_id = ?').bind(user.userId));
  }
  if (hasBillingCustomers) {
    deleteStatements.push(db.prepare('DELETE FROM billing_customers WHERE user_id = ?').bind(user.userId));
  }
  if (hasPaymentWebhookEvents) {
    deleteStatements.push(
      db.prepare('UPDATE payment_webhook_events SET user_id = NULL WHERE user_id = ?').bind(user.userId),
    );
  }
  if (hasCommunityBlocks) {
    deleteStatements.push(
      db
        .prepare('DELETE FROM community_user_blocks WHERE blocker_user_id = ? OR blocked_user_id = ?')
        .bind(user.userId, user.userId),
    );
  }
  if (hasDeletionReceipts) {
    deleteStatements.push(
      db
        .prepare(
          `INSERT OR REPLACE INTO account_deletion_receipts (user_id, account_id_hash, receipt_json, created_at_ms)
           VALUES (?, ?, ?, ?)`,
        )
        .bind(user.userId, user.accountIdHash, JSON.stringify(receipt), nowMs),
    );
  }
  await db.batch(deleteStatements);

  return receipt;
}

/* -------------------------------------------------------------------------- */
/* Email Verification & Account Recovery Integration Boundaries               */
/* -------------------------------------------------------------------------- */

export interface EmailDeliveryProviderPort {
  readonly configured: boolean;
  sendVerificationEmail(params: { toEmail: string; token: string; expiresAtIso: string }): Promise<void>;
  sendPasswordRecoveryEmail(params: { toEmail: string; token: string; expiresAtIso: string }): Promise<void>;
}

const ACTION_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function requestAuthActionToken(params: {
  db: D1DatabaseLike;
  email: string;
  purpose: 'email_verification' | 'password_recovery';
  emailProvider?: EmailDeliveryProviderPort;
  nowMs?: number;
}): Promise<{ ok: true; expiresAtIso: string } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  if (!params.emailProvider || !params.emailProvider.configured) {
    return {
      ok: false,
      status: 503,
      code: 'EMAIL_DELIVERY_NOT_CONFIGURED',
      message:
        params.purpose === 'email_verification'
          ? 'Email verification requires an external transactional email provider, which is not configured in this environment.'
          : 'Password recovery requires an external transactional email provider, which is not configured in this environment.',
    };
  }

  const normalizedEmail = normalizeEmail(params.email);
  const row = await params.db
    .prepare("SELECT user_id, account_id_hash, email FROM users WHERE email = ? AND status = 'active' LIMIT 1")
    .bind(normalizedEmail)
    .first<{ user_id: string; account_id_hash: string; email: string }>();

  const expiresAtIso = new Date(nowMs + ACTION_TOKEN_TTL_MS).toISOString();
  if (!row) {
    // Equalize hash work and return identical response to resist account enumeration
    await sha256Hex(`${params.purpose}:${generateSessionId()}`);
    return { ok: true, expiresAtIso };
  }

  const rawToken = generateSessionId();
  const tokenHash = await sha256Hex(`${params.purpose}:${rawToken}`);

  // Invalidate prior unconsumed tokens of the same purpose and issue a fresh single-use token
  await params.db.batch([
    params.db
      .prepare(
        'UPDATE auth_action_tokens SET consumed_at_ms = ? WHERE user_id = ? AND purpose = ? AND consumed_at_ms IS NULL',
      )
      .bind(nowMs, row.user_id, params.purpose),
    params.db
      .prepare(
        `INSERT INTO auth_action_tokens (token_hash, user_id, purpose, created_at_ms, expires_at_ms)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(tokenHash, row.user_id, params.purpose, nowMs, nowMs + ACTION_TOKEN_TTL_MS),
    params.db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        row.user_id,
        row.account_id_hash,
        params.purpose === 'email_verification' ? 'email_verification_requested' : 'password_recovery_requested',
        JSON.stringify({ expiresAtIso }),
        nowMs,
      ),
  ]);

  if (params.purpose === 'email_verification') {
    await params.emailProvider.sendVerificationEmail({ toEmail: row.email, token: rawToken, expiresAtIso });
  } else {
    await params.emailProvider.sendPasswordRecoveryEmail({ toEmail: row.email, token: rawToken, expiresAtIso });
  }

  return { ok: true, expiresAtIso };
}

export async function confirmEmailVerificationToken(params: {
  db: D1DatabaseLike;
  token: string;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const trimmedToken = params.token.trim();
  if (!trimmedToken) {
    return { ok: false, status: 400, code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Verification link is invalid or has expired.' };
  }
  const tokenHash = await sha256Hex(`email_verification:${trimmedToken}`);
  const row = await params.db
    .prepare(
      `SELECT t.user_id, t.expires_at_ms, t.consumed_at_ms, u.status AS user_status, u.account_id_hash
       FROM auth_action_tokens t
       JOIN users u ON u.user_id = t.user_id
       WHERE t.token_hash = ? AND t.purpose = ?
       LIMIT 1`,
    )
    .bind(tokenHash, 'email_verification')
    .first<{
      user_id: string;
      expires_at_ms: number;
      consumed_at_ms: number | null;
      user_status: string;
      account_id_hash: string;
    }>();

  if (!row || row.user_status !== 'active' || row.consumed_at_ms !== null || row.expires_at_ms <= nowMs) {
    return { ok: false, status: 400, code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Verification link is invalid or has expired.' };
  }

  await params.db.batch([
    params.db
      .prepare('UPDATE auth_action_tokens SET consumed_at_ms = ? WHERE token_hash = ?')
      .bind(nowMs, tokenHash),
    params.db
      .prepare('UPDATE users SET email_verified_at_ms = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind(nowMs, nowMs, row.user_id),
    params.db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'email_verified', '{}', ?)`,
      )
      .bind(`evt_${generateSessionId().slice(0, 16)}`, row.user_id, row.account_id_hash, nowMs),
  ]);
  return { ok: true };
}

export async function confirmPasswordRecoveryToken(params: {
  db: D1DatabaseLike;
  token: string;
  newPassword: string;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.newPassword.length < 8 || params.newPassword.length > 128) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'New password must be between 8 and 128 characters.' };
  }
  const trimmedToken = params.token.trim();
  if (!trimmedToken) {
    return { ok: false, status: 400, code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Recovery link is invalid or has expired.' };
  }
  const tokenHash = await sha256Hex(`password_recovery:${trimmedToken}`);
  const row = await params.db
    .prepare(
      `SELECT t.user_id, t.expires_at_ms, t.consumed_at_ms, u.status AS user_status, u.account_id_hash
       FROM auth_action_tokens t
       JOIN users u ON u.user_id = t.user_id
       WHERE t.token_hash = ? AND t.purpose = ?
       LIMIT 1`,
    )
    .bind(tokenHash, 'password_recovery')
    .first<{
      user_id: string;
      expires_at_ms: number;
      consumed_at_ms: number | null;
      user_status: string;
      account_id_hash: string;
    }>();

  if (!row || row.user_status !== 'active' || row.consumed_at_ms !== null || row.expires_at_ms <= nowMs) {
    return { ok: false, status: 400, code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Recovery link is invalid or has expired.' };
  }

  const { hashHex, saltHex } = await hashPassword(params.newPassword);
  await params.db.batch([
    params.db
      .prepare('UPDATE auth_action_tokens SET consumed_at_ms = ? WHERE user_id = ? AND purpose = ? AND consumed_at_ms IS NULL')
      .bind(nowMs, row.user_id, 'password_recovery'),
    params.db
      .prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind(hashHex, saltHex, nowMs, row.user_id),
    params.db
      .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, row.user_id),
    params.db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'password_recovered', '{}', ?)`,
      )
      .bind(`evt_${generateSessionId().slice(0, 16)}`, row.user_id, row.account_id_hash, nowMs),
  ]);
  return { ok: true };
}
