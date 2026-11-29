import type {
  AccountDeletionResponse,
  AuthenticatedAccount,
  CloudAccountExportPayload,
  DevicePlatform,
  RegisteredDeviceInfo,
  ServerEntitlementSnapshot,
  SubscriptionLifecycleEvent,
  SubscriptionStatus,
} from '../../domain/premiumContracts';
import { SYNC_PROTOCOL_LIMITS } from '../../domain/syncContracts';
import { constantTimeEqual, generateSessionId, sha256Hex } from '../security/cryptoUtils';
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
const TEXT_ENCODER = new TextEncoder();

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

function rowToAuthenticatedAccount(row: UserRow): AuthenticatedAccount {
  return {
    userId: row.user_id,
    accountIdHash: row.account_id_hash,
    email: row.email,
    displayName: row.display_name,
    handle: row.handle,
    publicBio: row.public_bio ?? '',
    equippedBadgeId: row.equipped_badge_id ?? null,
    status: row.status,
    syncEpoch: row.current_sync_epoch,
    hasPremiumEntitlement: row.has_premium_entitlement === 1,
    subscriptionStatus: row.subscription_status,
    createdAtIso: new Date(row.created_at_ms).toISOString(),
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
      `SELECT u.*, s.device_id AS session_device_id, s.expires_at_ms AS session_expires_at_ms, s.revoked_at_ms AS session_revoked_at_ms
       FROM user_sessions s
       JOIN users u ON u.user_id = s.user_id
       WHERE s.session_hash = ?
       LIMIT 1`,
    )
    .bind(sessionHash)
    .first<
      UserRow & {
        session_device_id: string | null;
        session_expires_at_ms: number;
        session_revoked_at_ms: number | null;
      }
    >();

  if (!row) return null;
  if (row.session_revoked_at_ms !== null && row.session_revoked_at_ms !== undefined) return null;
  if (row.session_expires_at_ms <= nowMs) return null;
  if (row.status !== 'active') return null;

  return {
    user: rowToAuthenticatedAccount(row),
    sessionHash,
    sessionDeviceId: row.session_device_id ?? null,
    previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
  };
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
  const displayName = params.displayName.trim().slice(0, 60) || 'Explorer';

  const existingEmail = await params.db
    .prepare('SELECT user_id FROM users WHERE email = ? LIMIT 1')
    .bind(email)
    .first<{ user_id: string }>();
  if (existingEmail) {
    return { ok: false, status: 409, code: 'EMAIL_IN_USE', message: 'An account with this email already exists.' };
  }

  const userId = `usr_${generateSessionId().slice(0, 24)}`;
  const accountIdHash = (await sha256Hex(`meridian-acct:${userId}`)).slice(0, 32);
  let handle = sanitizeHandle(params.handle || displayName, userId);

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

  await params.db.batch([
    params.db
      .prepare(
        `INSERT INTO users (
          user_id, account_id_hash, email, password_hash, password_salt,
          display_name, handle, public_bio, status, current_sync_epoch,
          has_premium_entitlement, subscription_status, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 'active', 1, 0, 'preview_free', ?, ?)`,
      )
      .bind(userId, accountIdHash, email, hashHex, saltHex, displayName, handle, nowMs, nowMs),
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
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'account_registered', ?, ?)`,
      )
      .bind(`evt_${generateSessionId().slice(0, 16)}`, userId, accountIdHash, JSON.stringify({ deviceId, platform }), nowMs),
  ]);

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
    user: rowToAuthenticatedAccount(row),
    sessionToken,
    deviceId: effectiveDeviceId,
  };
}

export async function logoutSession(db: D1DatabaseLike, sessionHash: string, nowMs: number = Date.now()): Promise<void> {
  await db
    .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE session_hash = ?')
    .bind(nowMs, sessionHash)
    .run();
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
}): Promise<{ revoked: boolean }> {
  const nowMs = params.nowMs ?? Date.now();
  const existing = await params.db
    .prepare('SELECT device_id FROM devices WHERE user_id = ? AND device_id = ?')
    .bind(params.userId, params.deviceId)
    .first<{ device_id: string }>();

  if (!existing) return { revoked: false };

  await params.db.batch([
    params.db
      .prepare('UPDATE devices SET revoked_at_ms = ? WHERE user_id = ? AND device_id = ?')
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

  if (params.syncCoordinator) {
    const stub = params.syncCoordinator.get(params.syncCoordinator.idFromName(params.accountIdHash));
    await stub.fetch('https://sync.internal/sync/revoke-device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: params.deviceId }),
    });
  }

  return { revoked: true };
}

export async function updatePublicProfileMetadata(params: {
  db: D1DatabaseLike;
  userId: string;
  displayName?: string;
  publicBio?: string;
  equippedBadgeId?: string | null;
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

  await params.db
    .prepare('UPDATE users SET display_name = ?, public_bio = ?, equipped_badge_id = ?, updated_at_ms = ? WHERE user_id = ?')
    .bind(nextDisplayName, nextBio, nextBadge, nowMs, params.userId)
    .run();

  return rowToAuthenticatedAccount({
    ...row,
    display_name: nextDisplayName,
    public_bio: nextBio,
    equipped_badge_id: nextBadge,
    updated_at_ms: nowMs,
  });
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
  return {
    accountIdHash: row.account_id_hash,
    hasPremiumEntitlement: row.has_premium_entitlement === 1,
    subscriptionStatus: row.subscription_status,
    previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
    provider: row.subscription_provider ?? null,
    currentPeriodEndIso: row.subscription_period_end_iso ?? null,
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

  await db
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
    )
    .run();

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
      .prepare('SELECT * FROM xp_ledger_entries WHERE user_id = ? ORDER BY server_seq ASC')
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

  const [sessionCountRow, deviceCountRow, syncCountRow, mutationCountRow] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND revoked_at_ms IS NULL').bind(user.userId).first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM devices WHERE user_id = ? AND revoked_at_ms IS NULL').bind(user.userId).first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ?').bind(user.userId).first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM applied_mutations WHERE user_id = ?').bind(user.userId).first<{ cnt: number }>(),
  ]);

  const nextEpoch = user.syncEpoch + 1;

  // Step 1: Mark deletion_pending, bump epoch, revoke all sessions & devices
  await db.batch([
    db
      .prepare('UPDATE users SET status = ?, current_sync_epoch = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind('deletion_pending', nextEpoch, nowMs, user.userId),
    db
      .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, user.userId),
    db
      .prepare('UPDATE devices SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, user.userId),
  ]);

  // Step 2: Wipe UserSyncCoordinatorDO state
  if (params.syncCoordinator) {
    const stub = params.syncCoordinator.get(params.syncCoordinator.idFromName(user.accountIdHash));
    await stub.fetch('https://sync.internal/sync/wipe', { method: 'POST' });
  }

  // Step 3: Hard-delete D1 sync, XP ledger, cursor, idempotency, and community records, then mark account deleted
  await db.batch([
    db.prepare('DELETE FROM sync_records WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM applied_mutations WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM sync_cursors WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM xp_ledger_entries WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM day_session_records WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM community_reports WHERE reporter_user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM community_comments WHERE user_id = ?').bind(user.userId),
    db.prepare('DELETE FROM community_posts WHERE user_id = ?').bind(user.userId),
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
  ]);

  const backupPurgeMs = nowMs + Math.min(30 * 24 * 60 * 60 * 1000, SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs);
  return {
    accountIdHash: user.accountIdHash,
    status: 'deleted',
    deletedAtIso: new Date(nowMs).toISOString(),
    revokedSessionCount: Number(sessionCountRow?.cnt ?? 0),
    revokedDeviceCount: Number(deviceCountRow?.cnt ?? 0),
    invalidatedSyncEpoch: user.syncEpoch,
    deletedCloudSyncRecords: Number(syncCountRow?.cnt ?? 0),
    deletedCloudApiKeys: 0,
    deletedIdempotencyRecords: Number(mutationCountRow?.cnt ?? 0),
    backupPurgeScheduledByIso: new Date(backupPurgeMs).toISOString(),
  };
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
    .prepare("SELECT user_id, email FROM users WHERE email = ? AND status = 'active' LIMIT 1")
    .bind(normalizedEmail)
    .first<{ user_id: string; email: string }>();

  const expiresAtIso = new Date(nowMs + ACTION_TOKEN_TTL_MS).toISOString();
  if (!row) {
    return { ok: true, expiresAtIso };
  }

  const rawToken = generateSessionId();
  const tokenHash = await sha256Hex(`${params.purpose}:${rawToken}`);

  await params.db
    .prepare(
      `INSERT INTO auth_action_tokens (token_hash, user_id, purpose, created_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(tokenHash, row.user_id, params.purpose, nowMs, nowMs + ACTION_TOKEN_TTL_MS)
    .run();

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
  const tokenHash = await sha256Hex(`email_verification:${params.token.trim()}`);
  const row = await params.db
    .prepare('SELECT user_id, expires_at_ms, consumed_at_ms FROM auth_action_tokens WHERE token_hash = ? AND purpose = ? LIMIT 1')
    .bind(tokenHash, 'email_verification')
    .first<{ user_id: string; expires_at_ms: number; consumed_at_ms: number | null }>();

  if (!row || row.consumed_at_ms !== null || row.expires_at_ms <= nowMs) {
    return { ok: false, status: 400, code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Verification link is invalid or has expired.' };
  }

  await params.db.batch([
    params.db
      .prepare('UPDATE auth_action_tokens SET consumed_at_ms = ? WHERE token_hash = ?')
      .bind(nowMs, tokenHash),
    params.db
      .prepare('UPDATE users SET email_verified_at_ms = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind(nowMs, nowMs, row.user_id),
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
  const tokenHash = await sha256Hex(`password_recovery:${params.token.trim()}`);
  const row = await params.db
    .prepare('SELECT user_id, expires_at_ms, consumed_at_ms FROM auth_action_tokens WHERE token_hash = ? AND purpose = ? LIMIT 1')
    .bind(tokenHash, 'password_recovery')
    .first<{ user_id: string; expires_at_ms: number; consumed_at_ms: number | null }>();

  if (!row || row.consumed_at_ms !== null || row.expires_at_ms <= nowMs) {
    return { ok: false, status: 400, code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Recovery link is invalid or has expired.' };
  }

  const { hashHex, saltHex } = await hashPassword(params.newPassword);
  await params.db.batch([
    params.db
      .prepare('UPDATE auth_action_tokens SET consumed_at_ms = ? WHERE token_hash = ?')
      .bind(nowMs, tokenHash),
    params.db
      .prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind(hashHex, saltHex, nowMs, row.user_id),
    params.db
      .prepare('UPDATE user_sessions SET revoked_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(nowMs, row.user_id),
  ]);
  return { ok: true };
}
