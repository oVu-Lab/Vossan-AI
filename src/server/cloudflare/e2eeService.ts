import {
  canonicalizePublicKeyJwk,
  validateDeviceWrappedKeyEnvelope,
  validateE2eePublicKeyJwk,
  validateRecoveryKeyBlob,
  type DeviceWrappedKeyEnvelope,
  type E2eeAccountStateResponse,
  type E2eeDeviceEnrollmentStatus,
  type E2eeDeviceRecord,
  type E2eePublicKeyJwk,
  type RecoveryKeyBlob,
} from '../../domain/e2eeContracts';
import type { AuthenticatedAccount } from '../../domain/premiumContracts';
import { constantTimeEqual, generateSessionId, sha256Hex } from '../security/cryptoUtils';
import type { D1DatabaseLike } from './types';

/**
 * Server-Side Cross-Device E2EE Key Lifecycle Service (L2 Server, Cloudflare D1).
 *
 * Security Invariants:
 * 1. Zero plaintext keys: server stores ONLY device ECDH P-256 public keys, AES-256-GCM
 *    wrapped key envelopes, PBKDF2+AES-GCM recovery blobs, and a one-way `recovery_verifier_hash`.
 * 2. Unauthorized devices CANNOT enroll themselves:
 *    - `requestDeviceEnrollment` always creates `pending_approval`.
 *    - `approveDeviceEnrollment` requires an already-`authorized` calling device.
 *    - `recoverDeviceWithKeyProof` requires proving knowledge of `recoveryVerifier` matching
 *      `SHA-256('e2ee-verifier:' + recoveryVerifier) === recovery_verifier_hash` (derived from AMK).
 * 3. Revoked devices CANNOT obtain future encryption keys or re-enroll under the same deviceId.
 * 4. Device revocation sets `rotation_required = 1`, increments `state_version`, and deletes
 *    the revoked device's stored wrapped keys.
 * 5. Optimistic concurrency (`expectedStateVersion` / `expectedKeyVersion`) ensures concurrent
 *    enrollment, rotation, and revocation NEVER produce inconsistent key states.
 * 6. All mutating operations are idempotent on safe retries.
 */

interface KeyMetaRow {
  user_id: string;
  account_id_hash: string;
  current_key_version: number;
  current_key_id: string;
  state_version: number;
  rotation_required: number;
  recovery_verifier_hash: string;
  last_rotation_idempotency_key: string | null;
  created_at_ms: number;
  updated_at_ms: number;
}

interface E2eeDeviceKeyRow {
  user_id: string;
  device_id: string;
  public_key_jwk: string;
  public_key_fingerprint: string;
  enrollment_status: E2eeDeviceEnrollmentStatus;
  authorized_by_device_id: string | null;
  authorized_at_ms: number | null;
  revoked_at_ms: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

interface WrappedKeyRow {
  device_id: string;
  key_version: number;
  key_id: string;
  wrapped_key_json: string;
}

interface RecoveryBlobRow {
  key_version: number;
  key_id: string;
  recovery_blob_json: string;
}

export type E2eeServiceResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; message: string; stateVersion?: number };

async function computeServerPublicKeyFingerprint(jwk: E2eePublicKeyJwk): Promise<string> {
  return sha256Hex(canonicalizePublicKeyJwk(jwk));
}

function rowToDeviceRecord(row: E2eeDeviceKeyRow): E2eeDeviceRecord {
  return {
    deviceId: row.device_id,
    publicKeyJwk: JSON.parse(row.public_key_jwk) as E2eePublicKeyJwk,
    publicKeyFingerprint: row.public_key_fingerprint,
    enrollmentStatus: row.enrollment_status,
    authorizedByDeviceId: row.authorized_by_device_id ?? null,
    authorizedAtIso: row.authorized_at_ms ? new Date(row.authorized_at_ms).toISOString() : null,
    revokedAtIso: row.revoked_at_ms ? new Date(row.revoked_at_ms).toISOString() : null,
    createdAtIso: new Date(row.created_at_ms).toISOString(),
  };
}

function isValidHex64(val: unknown): val is string {
  return typeof val === 'string' && /^[a-f0-9]{64}$/i.test(val.trim());
}

async function assertDeviceNotRevokedInDevicesTable(
  db: D1DatabaseLike,
  userId: string,
  deviceId: string,
): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const row = await db
    .prepare('SELECT device_id, revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(userId, deviceId)
    .first<{ device_id: string; revoked_at_ms: number | null }>();
  if (!row) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_NOT_REGISTERED',
      message: 'Device must be registered for this account before E2EE operations.',
    };
  }
  if (row.revoked_at_ms !== null && row.revoked_at_ms !== undefined) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_REVOKED',
      message: 'This device has been revoked and cannot access encryption keys.',
    };
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* 1. Bootstrap Initial E2EE Account Key State (v1, Idempotent)               */
/* -------------------------------------------------------------------------- */

export async function bootstrapE2eeAccount(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
  publicKeyJwk: E2eePublicKeyJwk;
  publicKeyFingerprint: string;
  selfWrappedKey: DeviceWrappedKeyEnvelope;
  recoveryBlob: RecoveryKeyBlob;
  recoveryVerifierHash: string;
  nowMs?: number;
}): Promise<E2eeServiceResult<{ initialized: boolean; keyVersion: number; keyId: string; stateVersion: number; idempotentReplay: boolean }>> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, user, deviceId } = params;

  const devCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, deviceId);
  if (!devCheck.ok) return devCheck;

  const pubCheck = validateE2eePublicKeyJwk(params.publicKeyJwk);
  if (!pubCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_PUBLIC_KEY', message: pubCheck.errors[0] };
  }
  const computedFp = await computeServerPublicKeyFingerprint(params.publicKeyJwk);
  if (!constantTimeEqual(computedFp, params.publicKeyFingerprint.trim().toLowerCase())) {
    return { ok: false, status: 400, code: 'FINGERPRINT_MISMATCH', message: 'Public key fingerprint does not match publicKeyJwk.' };
  }

  const wrapCheck = validateDeviceWrappedKeyEnvelope(params.selfWrappedKey, {
    accountIdHash: user.accountIdHash,
    targetDeviceId: deviceId,
    keyVersion: 1,
  });
  if (!wrapCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_WRAPPED_KEY', message: wrapCheck.errors[0] };
  }

  const recoveryCheck = validateRecoveryKeyBlob(params.recoveryBlob, {
    accountIdHash: user.accountIdHash,
    keyVersion: 1,
  });
  if (!recoveryCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_RECOVERY_BLOB', message: recoveryCheck.errors[0] };
  }

  if (!isValidHex64(params.recoveryVerifierHash)) {
    return { ok: false, status: 400, code: 'INVALID_VERIFIER', message: 'recoveryVerifierHash must be a 64-char hex SHA-256 digest.' };
  }

  if (params.selfWrappedKey.keyId !== params.recoveryBlob.keyId) {
    return { ok: false, status: 400, code: 'KEY_ID_MISMATCH', message: 'selfWrappedKey.keyId and recoveryBlob.keyId must match.' };
  }

  const existingMeta = await db
    .prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
    .bind(user.userId)
    .first<KeyMetaRow>();

  if (existingMeta) {
    // Idempotent retry by the same bootstrap device with the same keyId
    const existingDev = await db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, deviceId)
      .first<E2eeDeviceKeyRow>();
    if (
      existingMeta.current_key_id === params.selfWrappedKey.keyId &&
      existingDev &&
      existingDev.enrollment_status === 'authorized' &&
      existingDev.public_key_fingerprint === computedFp
    ) {
      return {
        ok: true,
        status: 200,
        data: {
          initialized: true,
          keyVersion: existingMeta.current_key_version,
          keyId: existingMeta.current_key_id,
          stateVersion: existingMeta.state_version,
          idempotentReplay: true,
        },
      };
    }
    return {
      ok: false,
      status: 409,
      code: 'E2EE_ALREADY_INITIALIZED',
      message: 'E2EE is already initialized for this account. Enroll this device via an authorized device or Recovery Key.',
      stateVersion: existingMeta.state_version,
    };
  }

  await db.batch([
    db
      .prepare(
        `INSERT INTO e2ee_key_metadata (
          user_id, account_id_hash, current_key_version, current_key_id, state_version,
          rotation_required, recovery_verifier_hash, created_at_ms, updated_at_ms
        ) VALUES (?, ?, 1, ?, 1, 0, ?, ?, ?)`,
      )
      .bind(
        user.userId,
        user.accountIdHash,
        params.selfWrappedKey.keyId,
        params.recoveryVerifierHash.trim().toLowerCase(),
        nowMs,
        nowMs,
      ),
    db
      .prepare(
        `INSERT INTO e2ee_device_keys (
          user_id, device_id, public_key_jwk, public_key_fingerprint, enrollment_status,
          authorized_by_device_id, authorized_at_ms, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, 'authorized', ?, ?, ?, ?)`,
      )
      .bind(
        user.userId,
        deviceId,
        canonicalizePublicKeyJwk(params.publicKeyJwk),
        computedFp,
        deviceId,
        nowMs,
        nowMs,
        nowMs,
      ),
    db
      .prepare('UPDATE devices SET public_key_fingerprint = ? WHERE user_id = ? AND device_id = ?')
      .bind(computedFp, user.userId, deviceId),
    db
      .prepare(
        `INSERT INTO e2ee_wrapped_keys (
          user_id, device_id, key_version, key_id, wrapped_key_json, wrapped_by_device_id, created_at_ms
        ) VALUES (?, ?, 1, ?, ?, ?, ?)`,
      )
      .bind(
        user.userId,
        deviceId,
        params.selfWrappedKey.keyId,
        JSON.stringify(params.selfWrappedKey),
        deviceId,
        nowMs,
      ),
    db
      .prepare(
        `INSERT INTO e2ee_recovery_blobs (
          user_id, key_version, key_id, recovery_blob_json, created_at_ms, updated_at_ms
        ) VALUES (?, 1, ?, ?, ?, ?)`,
      )
      .bind(
        user.userId,
        params.recoveryBlob.keyId,
        JSON.stringify(params.recoveryBlob),
        nowMs,
        nowMs,
      ),
    db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'e2ee_bootstrapped', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        user.userId,
        user.accountIdHash,
        JSON.stringify({ deviceId, keyVersion: 1, keyId: params.selfWrappedKey.keyId }),
        nowMs,
      ),
  ]);

  return {
    ok: true,
    status: 201,
    data: {
      initialized: true,
      keyVersion: 1,
      keyId: params.selfWrappedKey.keyId,
      stateVersion: 1,
      idempotentReplay: false,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Query E2EE Key State & Device Wrapped Keys                              */
/* -------------------------------------------------------------------------- */

export async function getE2eeAccountState(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
}): Promise<E2eeServiceResult<E2eeAccountStateResponse>> {
  const { db, user, deviceId } = params;
  const devCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, deviceId);
  if (!devCheck.ok) return devCheck;

  const meta = await db
    .prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
    .bind(user.userId)
    .first<KeyMetaRow>();

  if (!meta) {
    return {
      ok: true,
      status: 200,
      data: {
        initialized: false,
        currentKeyVersion: 0,
        currentKeyId: null,
        stateVersion: 0,
        rotationRequired: false,
        hasRecoveryBlob: false,
        deviceStatus: 'unregistered',
        wrappedKeys: [],
      },
    };
  }

  const [selfKeyRow, recoveryRow] = await Promise.all([
    db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, deviceId)
      .first<E2eeDeviceKeyRow>(),
    db
      .prepare('SELECT key_version FROM e2ee_recovery_blobs WHERE user_id = ? AND key_version = ? LIMIT 1')
      .bind(user.userId, meta.current_key_version)
      .first<{ key_version: number }>(),
  ]);

  if (selfKeyRow?.enrollment_status === 'revoked') {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_REVOKED',
      message: 'This device has been revoked and cannot access encryption keys.',
    };
  }

  const deviceStatus: E2eeDeviceEnrollmentStatus | 'unregistered' = selfKeyRow?.enrollment_status ?? 'unregistered';

  // Only authorized devices receive wrapped keys or lists of pending/authorized devices
  if (deviceStatus !== 'authorized') {
    return {
      ok: true,
      status: 200,
      data: {
        initialized: true,
        currentKeyVersion: meta.current_key_version,
        currentKeyId: meta.current_key_id,
        stateVersion: meta.state_version,
        rotationRequired: meta.rotation_required === 1,
        hasRecoveryBlob: Boolean(recoveryRow),
        deviceStatus,
        wrappedKeys: [],
      },
    };
  }

  const [wrappedRows, allDeviceRows] = await Promise.all([
    db
      .prepare(
        'SELECT device_id, key_version, key_id, wrapped_key_json FROM e2ee_wrapped_keys WHERE user_id = ? AND device_id = ? ORDER BY key_version ASC',
      )
      .bind(user.userId, deviceId)
      .all<WrappedKeyRow>(),
    db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? ORDER BY created_at_ms ASC')
      .bind(user.userId)
      .all<E2eeDeviceKeyRow>(),
  ]);

  const wrappedKeys = wrappedRows.results.map((r) => JSON.parse(r.wrapped_key_json) as DeviceWrappedKeyEnvelope);
  const pendingDevices = allDeviceRows.results
    .filter((d) => d.enrollment_status === 'pending_approval')
    .map(rowToDeviceRecord);
  const authorizedDevices = allDeviceRows.results
    .filter((d) => d.enrollment_status === 'authorized')
    .map(rowToDeviceRecord);

  return {
    ok: true,
    status: 200,
    data: {
      initialized: true,
      currentKeyVersion: meta.current_key_version,
      currentKeyId: meta.current_key_id,
      stateVersion: meta.state_version,
      rotationRequired: meta.rotation_required === 1,
      hasRecoveryBlob: Boolean(recoveryRow),
      deviceStatus: 'authorized',
      wrappedKeys,
      pendingDevices,
      authorizedDevices,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Device Enrollment Request (Never Self-Authorizes)                       */
/* -------------------------------------------------------------------------- */

export async function requestDeviceEnrollment(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
  publicKeyJwk: E2eePublicKeyJwk;
  publicKeyFingerprint: string;
  nowMs?: number;
}): Promise<E2eeServiceResult<{ device: E2eeDeviceRecord; idempotentReplay: boolean }>> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, user, deviceId } = params;

  const devCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, deviceId);
  if (!devCheck.ok) return devCheck;

  const pubCheck = validateE2eePublicKeyJwk(params.publicKeyJwk);
  if (!pubCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_PUBLIC_KEY', message: pubCheck.errors[0] };
  }
  const computedFp = await computeServerPublicKeyFingerprint(params.publicKeyJwk);
  if (!constantTimeEqual(computedFp, params.publicKeyFingerprint.trim().toLowerCase())) {
    return { ok: false, status: 400, code: 'FINGERPRINT_MISMATCH', message: 'Public key fingerprint does not match publicKeyJwk.' };
  }

  const meta = await db
    .prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
    .bind(user.userId)
    .first<KeyMetaRow>();
  if (!meta) {
    return {
      ok: false,
      status: 409,
      code: 'E2EE_NOT_INITIALIZED',
      message: 'E2EE is not initialized for this account yet. Call /api/e2ee/bootstrap from your primary device first.',
    };
  }

  const existing = await db
    .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(user.userId, deviceId)
    .first<E2eeDeviceKeyRow>();

  if (existing) {
    if (existing.enrollment_status === 'revoked') {
      return {
        ok: false,
        status: 403,
        code: 'DEVICE_REVOKED',
        message: 'Revoked devices cannot re-enroll under the same deviceId.',
      };
    }
    if (existing.public_key_fingerprint === computedFp) {
      // Idempotent repeat enrollment request
      return {
        ok: true,
        status: 200,
        data: { device: rowToDeviceRecord(existing), idempotentReplay: true },
      };
    }
    if (existing.enrollment_status === 'authorized') {
      return {
        ok: false,
        status: 409,
        code: 'DEVICE_KEY_IMMUTABLE',
        message: 'Authorized device already has a registered public key. Revoke and register a new device to rotate device keys.',
      };
    }
    // Pending device rotated its unapproved key before approval: update pending key cleanly
    await db.batch([
      db
        .prepare(
          `UPDATE e2ee_device_keys
           SET public_key_jwk = ?, public_key_fingerprint = ?, updated_at_ms = ?
           WHERE user_id = ? AND device_id = ? AND enrollment_status = 'pending_approval'`,
        )
        .bind(canonicalizePublicKeyJwk(params.publicKeyJwk), computedFp, nowMs, user.userId, deviceId),
      db
        .prepare('UPDATE devices SET public_key_fingerprint = ? WHERE user_id = ? AND device_id = ?')
        .bind(computedFp, user.userId, deviceId),
    ]);
    const updated = await db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, deviceId)
      .first<E2eeDeviceKeyRow>();
    return {
      ok: true,
      status: 200,
      data: { device: rowToDeviceRecord(updated!), idempotentReplay: false },
    };
  }

  await db.batch([
    db
      .prepare(
        `INSERT INTO e2ee_device_keys (
          user_id, device_id, public_key_jwk, public_key_fingerprint, enrollment_status,
          created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, 'pending_approval', ?, ?)`,
      )
      .bind(user.userId, deviceId, canonicalizePublicKeyJwk(params.publicKeyJwk), computedFp, nowMs, nowMs),
    db
      .prepare('UPDATE devices SET public_key_fingerprint = ? WHERE user_id = ? AND device_id = ?')
      .bind(computedFp, user.userId, deviceId),
    db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'e2ee_enrollment_requested', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        user.userId,
        user.accountIdHash,
        JSON.stringify({ deviceId, fingerprint: computedFp }),
        nowMs,
      ),
  ]);

  const inserted = await db
    .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(user.userId, deviceId)
    .first<E2eeDeviceKeyRow>();

  return {
    ok: true,
    status: 201,
    data: { device: rowToDeviceRecord(inserted!), idempotentReplay: false },
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Approve Pending Device Enrollment (Authorized Device Only)              */
/* -------------------------------------------------------------------------- */

export async function approveDeviceEnrollment(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  approverDeviceId: string;
  targetDeviceId: string;
  wrappedKey: DeviceWrappedKeyEnvelope;
  expectedStateVersion?: number;
  nowMs?: number;
}): Promise<E2eeServiceResult<{ device: E2eeDeviceRecord; stateVersion: number; idempotentReplay: boolean }>> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, user, approverDeviceId, targetDeviceId } = params;

  const approverDevCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, approverDeviceId);
  if (!approverDevCheck.ok) return approverDevCheck;

  const [meta, approverKeyRow, targetKeyRow, targetDeviceRow] = await Promise.all([
    db.prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1').bind(user.userId).first<KeyMetaRow>(),
    db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, approverDeviceId)
      .first<E2eeDeviceKeyRow>(),
    db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, targetDeviceId)
      .first<E2eeDeviceKeyRow>(),
    db
      .prepare('SELECT device_id, revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, targetDeviceId)
      .first<{ device_id: string; revoked_at_ms: number | null }>(),
  ]);

  if (!meta) {
    return { ok: false, status: 409, code: 'E2EE_NOT_INITIALIZED', message: 'E2EE is not initialized for this account.' };
  }
  if (!approverKeyRow || approverKeyRow.enrollment_status !== 'authorized') {
    return {
      ok: false,
      status: 403,
      code: 'APPROVER_NOT_AUTHORIZED',
      message: 'Only an already authorized device can approve new device enrollments.',
    };
  }
  if (!targetKeyRow || !targetDeviceRow) {
    return { ok: false, status: 404, code: 'TARGET_DEVICE_NOT_FOUND', message: 'Target device enrollment request not found.' };
  }
  if (targetKeyRow.enrollment_status === 'revoked' || targetDeviceRow.revoked_at_ms !== null) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_REVOKED',
      message: 'Cannot authorize a revoked device.',
    };
  }

  // Idempotent repeat approval if already authorized with a wrapped key for current_key_version
  if (targetKeyRow.enrollment_status === 'authorized') {
    const existingWrap = await db
      .prepare(
        'SELECT key_version FROM e2ee_wrapped_keys WHERE user_id = ? AND device_id = ? AND key_version = ? LIMIT 1',
      )
      .bind(user.userId, targetDeviceId, meta.current_key_version)
      .first<{ key_version: number }>();
    if (existingWrap) {
      return {
        ok: true,
        status: 200,
        data: {
          device: rowToDeviceRecord(targetKeyRow),
          stateVersion: meta.state_version,
          idempotentReplay: true,
        },
      };
    }
  }

  if (params.expectedStateVersion !== undefined && params.expectedStateVersion !== meta.state_version) {
    return {
      ok: false,
      status: 409,
      code: 'E2EE_STATE_CONFLICT',
      message: 'E2EE key state changed concurrently (e.g., rotation or revocation). Refresh state and retry.',
      stateVersion: meta.state_version,
    };
  }

  if (meta.rotation_required === 1) {
    return {
      ok: false,
      status: 409,
      code: 'KEY_ROTATION_REQUIRED',
      message: 'A device was recently revoked. Rotate account keys before enrolling new devices.',
      stateVersion: meta.state_version,
    };
  }

  const wrapCheck = validateDeviceWrappedKeyEnvelope(params.wrappedKey, {
    accountIdHash: user.accountIdHash,
    targetDeviceId,
    keyVersion: meta.current_key_version,
  });
  if (!wrapCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_WRAPPED_KEY', message: wrapCheck.errors[0] };
  }
  if (params.wrappedKey.keyId !== meta.current_key_id) {
    return {
      ok: false,
      status: 400,
      code: 'KEY_ID_MISMATCH',
      message: 'wrappedKey.keyId does not match the current account keyId.',
    };
  }

  const nextStateVersion = meta.state_version + 1;
  const results = await db.batch([
    db
      .prepare(
        `UPDATE e2ee_key_metadata
         SET state_version = ?, updated_at_ms = ?
         WHERE user_id = ? AND state_version = ? AND rotation_required = 0`,
      )
      .bind(nextStateVersion, nowMs, user.userId, meta.state_version),
    db
      .prepare(
        `UPDATE e2ee_device_keys
         SET enrollment_status = 'authorized',
             authorized_by_device_id = ?,
             authorized_at_ms = ?,
             updated_at_ms = ?
         WHERE user_id = ? AND device_id = ? AND enrollment_status = 'pending_approval'`,
      )
      .bind(approverDeviceId, nowMs, nowMs, user.userId, targetDeviceId),
    db
      .prepare(
        `INSERT INTO e2ee_wrapped_keys (
          user_id, device_id, key_version, key_id, wrapped_key_json, wrapped_by_device_id, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, device_id, key_version) DO UPDATE SET
          wrapped_key_json = excluded.wrapped_key_json,
          wrapped_by_device_id = excluded.wrapped_by_device_id`,
      )
      .bind(
        user.userId,
        targetDeviceId,
        meta.current_key_version,
        meta.current_key_id,
        JSON.stringify(params.wrappedKey),
        approverDeviceId,
        nowMs,
      ),
    db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'e2ee_device_authorized', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        user.userId,
        user.accountIdHash,
        JSON.stringify({ targetDeviceId, approverDeviceId, keyVersion: meta.current_key_version }),
        nowMs,
      ),
  ]);

  // Verify optimistic concurrency guard matched
  if (results[0]?.meta?.changes === 0) {
    return {
      ok: false,
      status: 409,
      code: 'E2EE_STATE_CONFLICT',
      message: 'E2EE key state changed concurrently. Refresh state and retry.',
    };
  }

  const updatedTarget = await db
    .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(user.userId, targetDeviceId)
    .first<E2eeDeviceKeyRow>();

  return {
    ok: true,
    status: 200,
    data: {
      device: rowToDeviceRecord(updatedTarget!),
      stateVersion: nextStateVersion,
      idempotentReplay: false,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 5. Recovery Blob Fetch & Recovery-Key Device Authorization                 */
/* -------------------------------------------------------------------------- */

export async function getE2eeRecoveryBlob(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
}): Promise<E2eeServiceResult<{ recoveryBlob: RecoveryKeyBlob; currentKeyVersion: number; stateVersion: number }>> {
  const { db, user, deviceId } = params;
  const devCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, deviceId);
  if (!devCheck.ok) return devCheck;

  const meta = await db
    .prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
    .bind(user.userId)
    .first<KeyMetaRow>();
  if (!meta) {
    return { ok: false, status: 404, code: 'E2EE_NOT_INITIALIZED', message: 'No E2EE recovery blob exists for this account.' };
  }

  const blobRow = await db
    .prepare('SELECT * FROM e2ee_recovery_blobs WHERE user_id = ? AND key_version = ? LIMIT 1')
    .bind(user.userId, meta.current_key_version)
    .first<RecoveryBlobRow>();
  if (!blobRow) {
    return { ok: false, status: 404, code: 'RECOVERY_BLOB_NOT_FOUND', message: 'No E2EE recovery blob found.' };
  }

  return {
    ok: true,
    status: 200,
    data: {
      recoveryBlob: JSON.parse(blobRow.recovery_blob_json) as RecoveryKeyBlob,
      currentKeyVersion: meta.current_key_version,
      stateVersion: meta.state_version,
    },
  };
}

/**
 * Authorizes a new device after the user locally unwrapped the Recovery Key blob.
 * Requires proving knowledge of `recoveryVerifier` derived from the unwrapped AMK so an
 * unauthorized device without the Recovery Key CANNOT enroll itself.
 */
export async function recoverDeviceWithKeyProof(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
  publicKeyJwk: E2eePublicKeyJwk;
  publicKeyFingerprint: string;
  selfWrappedKey: DeviceWrappedKeyEnvelope;
  recoveryVerifier: string;
  nowMs?: number;
}): Promise<E2eeServiceResult<{ device: E2eeDeviceRecord; keyVersion: number; stateVersion: number; idempotentReplay: boolean }>> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, user, deviceId } = params;

  const devCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, deviceId);
  if (!devCheck.ok) return devCheck;

  const pubCheck = validateE2eePublicKeyJwk(params.publicKeyJwk);
  if (!pubCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_PUBLIC_KEY', message: pubCheck.errors[0] };
  }
  const computedFp = await computeServerPublicKeyFingerprint(params.publicKeyJwk);
  if (!constantTimeEqual(computedFp, params.publicKeyFingerprint.trim().toLowerCase())) {
    return { ok: false, status: 400, code: 'FINGERPRINT_MISMATCH', message: 'Public key fingerprint does not match publicKeyJwk.' };
  }

  const meta = await db
    .prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
    .bind(user.userId)
    .first<KeyMetaRow>();
  if (!meta) {
    return { ok: false, status: 404, code: 'E2EE_NOT_INITIALIZED', message: 'E2EE is not initialized for this account.' };
  }

  if (!isValidHex64(params.recoveryVerifier)) {
    return { ok: false, status: 403, code: 'INVALID_RECOVERY_PROOF', message: 'Invalid recovery key verification proof.' };
  }

  const presentedHash = await sha256Hex(`e2ee-verifier:${params.recoveryVerifier.trim().toLowerCase()}`);
  if (!constantTimeEqual(presentedHash, meta.recovery_verifier_hash)) {
    return {
      ok: false,
      status: 403,
      code: 'INVALID_RECOVERY_PROOF',
      message: 'Recovery key proof verification failed. Device was not authorized.',
    };
  }

  const wrapCheck = validateDeviceWrappedKeyEnvelope(params.selfWrappedKey, {
    accountIdHash: user.accountIdHash,
    targetDeviceId: deviceId,
    keyVersion: meta.current_key_version,
  });
  if (!wrapCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_WRAPPED_KEY', message: wrapCheck.errors[0] };
  }
  if (params.selfWrappedKey.keyId !== meta.current_key_id) {
    return { ok: false, status: 400, code: 'KEY_ID_MISMATCH', message: 'selfWrappedKey.keyId does not match current account keyId.' };
  }

  const existingDev = await db
    .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(user.userId, deviceId)
    .first<E2eeDeviceKeyRow>();

  if (existingDev?.enrollment_status === 'revoked') {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_REVOKED',
      message: 'Revoked devices cannot recover under the same deviceId.',
    };
  }

  if (existingDev?.enrollment_status === 'authorized' && existingDev.public_key_fingerprint === computedFp) {
    return {
      ok: true,
      status: 200,
      data: {
        device: rowToDeviceRecord(existingDev),
        keyVersion: meta.current_key_version,
        stateVersion: meta.state_version,
        idempotentReplay: true,
      },
    };
  }

  const nextStateVersion = meta.state_version + 1;
  await db.batch([
    db
      .prepare('UPDATE e2ee_key_metadata SET state_version = ?, updated_at_ms = ? WHERE user_id = ?')
      .bind(nextStateVersion, nowMs, user.userId),
    db
      .prepare(
        `INSERT INTO e2ee_device_keys (
          user_id, device_id, public_key_jwk, public_key_fingerprint, enrollment_status,
          authorized_by_device_id, authorized_at_ms, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, 'authorized', 'recovery_key', ?, ?, ?)
        ON CONFLICT(user_id, device_id) DO UPDATE SET
          public_key_jwk = excluded.public_key_jwk,
          public_key_fingerprint = excluded.public_key_fingerprint,
          enrollment_status = 'authorized',
          authorized_by_device_id = 'recovery_key',
          authorized_at_ms = excluded.authorized_at_ms,
          updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(user.userId, deviceId, canonicalizePublicKeyJwk(params.publicKeyJwk), computedFp, nowMs, nowMs, nowMs),
    db
      .prepare('UPDATE devices SET public_key_fingerprint = ? WHERE user_id = ? AND device_id = ?')
      .bind(computedFp, user.userId, deviceId),
    db
      .prepare(
        `INSERT INTO e2ee_wrapped_keys (
          user_id, device_id, key_version, key_id, wrapped_key_json, wrapped_by_device_id, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, device_id, key_version) DO UPDATE SET
          wrapped_key_json = excluded.wrapped_key_json`,
      )
      .bind(
        user.userId,
        deviceId,
        meta.current_key_version,
        meta.current_key_id,
        JSON.stringify(params.selfWrappedKey),
        'recovery_key',
        nowMs,
      ),
    db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'e2ee_device_recovered', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        user.userId,
        user.accountIdHash,
        JSON.stringify({ deviceId, keyVersion: meta.current_key_version }),
        nowMs,
      ),
  ]);

  const updated = await db
    .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(user.userId, deviceId)
    .first<E2eeDeviceKeyRow>();

  return {
    ok: true,
    status: 200,
    data: {
      device: rowToDeviceRecord(updated!),
      keyVersion: meta.current_key_version,
      stateVersion: nextStateVersion,
      idempotentReplay: false,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 6. Key Rotation (Concurrency-Safe, Idempotent, Excludes Revoked Devices)   */
/* -------------------------------------------------------------------------- */

export async function rotateAccountE2eeKeys(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  actorDeviceId: string;
  expectedKeyVersion: number;
  expectedStateVersion: number;
  newKeyId: string;
  wrappedKeys: readonly DeviceWrappedKeyEnvelope[];
  recoveryBlob: RecoveryKeyBlob;
  recoveryVerifierHash: string;
  rotationIdempotencyKey?: string;
  nowMs?: number;
}): Promise<E2eeServiceResult<{ keyVersion: number; keyId: string; stateVersion: number; rotationRequired: boolean; idempotentReplay: boolean }>> {
  const nowMs = params.nowMs ?? Date.now();
  const { db, user, actorDeviceId } = params;

  const actorCheck = await assertDeviceNotRevokedInDevicesTable(db, user.userId, actorDeviceId);
  if (!actorCheck.ok) return actorCheck;

  const [meta, actorKeyRow, allDevicesRes] = await Promise.all([
    db.prepare('SELECT * FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1').bind(user.userId).first<KeyMetaRow>(),
    db
      .prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
      .bind(user.userId, actorDeviceId)
      .first<E2eeDeviceKeyRow>(),
    db.prepare('SELECT * FROM e2ee_device_keys WHERE user_id = ?').bind(user.userId).all<E2eeDeviceKeyRow>(),
  ]);

  if (!meta) {
    return { ok: false, status: 409, code: 'E2EE_NOT_INITIALIZED', message: 'E2EE is not initialized for this account.' };
  }
  if (!actorKeyRow || actorKeyRow.enrollment_status !== 'authorized') {
    return { ok: false, status: 403, code: 'ACTOR_NOT_AUTHORIZED', message: 'Only an authorized device can rotate E2EE keys.' };
  }

  // Idempotent retry if the exact rotation already succeeded
  if (
    params.rotationIdempotencyKey &&
    meta.last_rotation_idempotency_key === params.rotationIdempotencyKey &&
    meta.current_key_id === params.newKeyId
  ) {
    return {
      ok: true,
      status: 200,
      data: {
        keyVersion: meta.current_key_version,
        keyId: meta.current_key_id,
        stateVersion: meta.state_version,
        rotationRequired: meta.rotation_required === 1,
        idempotentReplay: true,
      },
    };
  }

  if (params.expectedKeyVersion !== meta.current_key_version || params.expectedStateVersion !== meta.state_version) {
    return {
      ok: false,
      status: 409,
      code: 'E2EE_STATE_CONFLICT',
      message: 'E2EE key state changed concurrently. Refresh state and retry key rotation.',
      stateVersion: meta.state_version,
    };
  }

  const nextKeyVersion = meta.current_key_version + 1;
  if (!params.newKeyId || params.newKeyId.trim().length < 4) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'newKeyId must be at least 4 characters.' };
  }
  if (!isValidHex64(params.recoveryVerifierHash)) {
    return { ok: false, status: 400, code: 'INVALID_VERIFIER', message: 'recoveryVerifierHash must be a 64-char hex SHA-256 digest.' };
  }

  const recoveryCheck = validateRecoveryKeyBlob(params.recoveryBlob, {
    accountIdHash: user.accountIdHash,
    keyVersion: nextKeyVersion,
  });
  if (!recoveryCheck.valid) {
    return { ok: false, status: 400, code: 'INVALID_RECOVERY_BLOB', message: recoveryCheck.errors[0] };
  }
  if (params.recoveryBlob.keyId !== params.newKeyId) {
    return { ok: false, status: 400, code: 'KEY_ID_MISMATCH', message: 'recoveryBlob.keyId must match newKeyId.' };
  }

  const authorizedSet = new Set(
    allDevicesRes.results.filter((d) => d.enrollment_status === 'authorized').map((d) => d.device_id),
  );
  const revokedSet = new Set(
    allDevicesRes.results.filter((d) => d.enrollment_status === 'revoked').map((d) => d.device_id),
  );

  const seenTargets = new Set<string>();
  for (const wrap of params.wrappedKeys) {
    if (revokedSet.has(wrap.targetDeviceId)) {
      return {
        ok: false,
        status: 400,
        code: 'REVOKED_DEVICE_INCLUDED',
        message: `Refusing to store rotated key for revoked device "${wrap.targetDeviceId}".`,
      };
    }
    if (!authorizedSet.has(wrap.targetDeviceId)) {
      return {
        ok: false,
        status: 400,
        code: 'UNAUTHORIZED_DEVICE_INCLUDED',
        message: `Target device "${wrap.targetDeviceId}" is not an authorized device.`,
      };
    }
    if (seenTargets.has(wrap.targetDeviceId)) {
      return {
        ok: false,
        status: 400,
        code: 'DUPLICATE_WRAP_TARGET',
        message: `Duplicate wrapped key for device "${wrap.targetDeviceId}".`,
      };
    }
    seenTargets.add(wrap.targetDeviceId);

    const wCheck = validateDeviceWrappedKeyEnvelope(wrap, {
      accountIdHash: user.accountIdHash,
      targetDeviceId: wrap.targetDeviceId,
      keyVersion: nextKeyVersion,
    });
    if (!wCheck.valid) {
      return { ok: false, status: 400, code: 'INVALID_WRAPPED_KEY', message: wCheck.errors[0] };
    }
    if (wrap.keyId !== params.newKeyId) {
      return { ok: false, status: 400, code: 'KEY_ID_MISMATCH', message: 'All wrappedKeys must match newKeyId.' };
    }
  }

  for (const authDevId of authorizedSet) {
    if (!seenTargets.has(authDevId)) {
      return {
        ok: false,
        status: 400,
        code: 'MISSING_AUTHORIZED_DEVICE_WRAP',
        message: `Missing wrapped key for active authorized device "${authDevId}".`,
      };
    }
  }

  const nextStateVersion = meta.state_version + 1;
  const stmts = [
    db
      .prepare(
        `UPDATE e2ee_key_metadata
         SET current_key_version = ?,
             current_key_id = ?,
             state_version = ?,
             rotation_required = 0,
             recovery_verifier_hash = ?,
             last_rotation_idempotency_key = ?,
             updated_at_ms = ?
         WHERE user_id = ? AND current_key_version = ? AND state_version = ?`,
      )
      .bind(
        nextKeyVersion,
        params.newKeyId,
        nextStateVersion,
        params.recoveryVerifierHash.trim().toLowerCase(),
        params.rotationIdempotencyKey ?? null,
        nowMs,
        user.userId,
        meta.current_key_version,
        meta.state_version,
      ),
    db
      .prepare(
        `INSERT INTO e2ee_recovery_blobs (
          user_id, key_version, key_id, recovery_blob_json, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, key_version) DO UPDATE SET
          key_id = excluded.key_id,
          recovery_blob_json = excluded.recovery_blob_json,
          updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(user.userId, nextKeyVersion, params.newKeyId, JSON.stringify(params.recoveryBlob), nowMs, nowMs),
    ...params.wrappedKeys.map((wrap) =>
      db
        .prepare(
          `INSERT INTO e2ee_wrapped_keys (
            user_id, device_id, key_version, key_id, wrapped_key_json, wrapped_by_device_id, created_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, device_id, key_version) DO UPDATE SET
            wrapped_key_json = excluded.wrapped_key_json,
            wrapped_by_device_id = excluded.wrapped_by_device_id`,
        )
        .bind(
          user.userId,
          wrap.targetDeviceId,
          nextKeyVersion,
          params.newKeyId,
          JSON.stringify(wrap),
          actorDeviceId,
          nowMs,
        ),
    ),
    db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, 'e2ee_key_rotated', ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        user.userId,
        user.accountIdHash,
        JSON.stringify({
          actorDeviceId,
          previousKeyVersion: meta.current_key_version,
          newKeyVersion: nextKeyVersion,
          newKeyId: params.newKeyId,
          recipientCount: params.wrappedKeys.length,
        }),
        nowMs,
      ),
  ];

  const results = await db.batch(stmts);
  if (results[0]?.meta?.changes === 0) {
    return {
      ok: false,
      status: 409,
      code: 'E2EE_STATE_CONFLICT',
      message: 'Concurrent E2EE key rotation or revocation detected. Refresh state and retry.',
    };
  }

  return {
    ok: true,
    status: 200,
    data: {
      keyVersion: nextKeyVersion,
      keyId: params.newKeyId,
      stateVersion: nextStateVersion,
      rotationRequired: false,
      idempotentReplay: false,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 7. Device Revocation Hook (Triggers Rotation Requirement)                  */
/* -------------------------------------------------------------------------- */

export async function markE2eeDeviceRevoked(params: {
  db: D1DatabaseLike;
  userId: string;
  deviceId: string;
  nowMs: number;
}): Promise<{ rotationRequired: boolean; stateVersion: number | null }> {
  const { db, userId, deviceId, nowMs } = params;
  const meta = await db
    .prepare('SELECT state_version, rotation_required FROM e2ee_key_metadata WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ state_version: number; rotation_required: number }>();

  const existingDev = await db
    .prepare('SELECT enrollment_status FROM e2ee_device_keys WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(userId, deviceId)
    .first<{ enrollment_status: E2eeDeviceEnrollmentStatus }>();

  if (!meta && !existingDev) {
    return { rotationRequired: false, stateVersion: null };
  }

  // Idempotent if already revoked
  if (existingDev?.enrollment_status === 'revoked') {
    return {
      rotationRequired: Boolean(meta && meta.rotation_required === 1),
      stateVersion: meta ? meta.state_version : null,
    };
  }

  const stmts = [
    db
      .prepare(
        `UPDATE e2ee_device_keys
         SET enrollment_status = 'revoked', revoked_at_ms = ?, updated_at_ms = ?
         WHERE user_id = ? AND device_id = ?`,
      )
      .bind(nowMs, nowMs, userId, deviceId),
    db
      .prepare('DELETE FROM e2ee_wrapped_keys WHERE user_id = ? AND device_id = ?')
      .bind(userId, deviceId),
  ];

  let nextStateVersion: number | null = meta ? meta.state_version : null;
  if (meta && existingDev?.enrollment_status === 'authorized') {
    // Only revoking an authorized device that held key material requires key rotation
    nextStateVersion = meta.state_version + 1;
    stmts.push(
      db
        .prepare(
          `UPDATE e2ee_key_metadata
           SET rotation_required = 1, state_version = ?, updated_at_ms = ?
           WHERE user_id = ?`,
        )
        .bind(nextStateVersion, nowMs, userId),
    );
  }

  await db.batch(stmts);
  return {
    rotationRequired: Boolean(meta && (existingDev?.enrollment_status === 'authorized' || meta.rotation_required === 1)),
    stateVersion: nextStateVersion,
  };
}
