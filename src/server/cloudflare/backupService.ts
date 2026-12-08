/**
 * Premium Cloud Backup & Restore Service (L2 Server, Cloudflare Workers + D1).
 *
 * Implements:
 * - Initial and incremental structured cloud backups backed by D1 (`cloud_backups`)
 * - Monotonic per-account `backup_version`
 * - SHA-256 integrity checksum generation on write and verification on restore
 * - Strict account ownership and registered non-revoked device authorization
 * - Restore preview metadata (entity counts, size, timestamp, integrity status)
 * - Safe backup deletion (and automatic cleanup during account deletion)
 *
 * Cost & Privacy notes:
 * - Uses D1 structured JSON records (avoids R2 overhead until binary attachments justify it).
 * - Enforces a 2 MiB per-backup payload cap before persistence.
 * - List endpoint omits `payload_json` to keep D1 reads and response sizes small.
 */

import type {
  AuthenticatedAccount,
  CloudBackupMetadata,
  CloudBackupRestorePayload,
} from '../../domain/premiumContracts';
import {
  MAX_CLOUD_BACKUP_BYTES,
  MAX_SUPPORTED_BACKUP_SCHEMA_VERSION,
} from '../../domain/premiumContracts';
import { constantTimeEqual, generateSessionId, sha256Hex } from '../security/cryptoUtils';
import type { D1DatabaseLike } from './types';

export { MAX_CLOUD_BACKUP_BYTES } from '../../domain/premiumContracts';
export const MAX_BACKUPS_LIST_LIMIT = 50;

interface CloudBackupRow {
  backup_id: string;
  user_id: string;
  device_id: string;
  backup_type: 'initial' | 'incremental';
  parent_backup_id: string | null;
  backup_version: number;
  schema_version: number;
  sync_epoch: number;
  checksum_sha256: string;
  encrypted: number;
  payload_json?: string;
  entity_counts_json: string;
  byte_size: number;
  created_at_ms: number;
}

function summarizeEntityCounts(payload: Record<string, unknown>): Record<string, number> {
  // Current backups use the versioned export envelope ({ data: {...} }); legacy
  // backups stored the raw snapshot at the top level. Support both.
  const source =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : payload;
  const counts: Record<string, number> = {};
  for (const [key, val] of Object.entries(source)) {
    if (Array.isArray(val)) {
      counts[key] = val.length;
    } else if (val && typeof val === 'object') {
      counts[key] = 1;
    }
  }
  return counts;
}

function rowToMetadata(row: CloudBackupRow): CloudBackupMetadata {
  let entityCounts: Record<string, number> = {};
  try {
    const parsed = JSON.parse(row.entity_counts_json);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      entityCounts = parsed as Record<string, number>;
    }
  } catch {
    entityCounts = {};
  }
  return {
    backupId: row.backup_id,
    deviceId: row.device_id,
    backupType: row.backup_type,
    parentBackupId: row.parent_backup_id ?? null,
    backupVersion: Number(row.backup_version),
    schemaVersion: Number(row.schema_version),
    syncEpoch: Number(row.sync_epoch),
    checksumSha256: row.checksum_sha256,
    encrypted: row.encrypted === 1,
    entityCounts,
    byteSize: Number(row.byte_size),
    createdAtIso: new Date(Number(row.created_at_ms)).toISOString(),
  };
}

export async function createCloudBackup(params: {
  db: D1DatabaseLike;
  user: AuthenticatedAccount;
  deviceId: string;
  backupType: 'initial' | 'incremental';
  parentBackupId?: string | null;
  schemaVersion?: number;
  encrypted?: boolean;
  payload: Record<string, unknown>;
  nowMs?: number;
}): Promise<
  | { ok: true; backup: CloudBackupMetadata }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const deviceId = params.deviceId.trim();
  if (!deviceId) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'A registered deviceId is required to create a backup.' };
  }

  // Verify device ownership and non-revoked status
  const deviceRow = await params.db
    .prepare('SELECT device_id, revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
    .bind(params.user.userId, deviceId)
    .first<{ device_id: string; revoked_at_ms: number | null }>();
  if (!deviceRow) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_NOT_REGISTERED',
      message: 'This device is not registered for your account.',
    };
  }
  if (deviceRow.revoked_at_ms !== null && deviceRow.revoked_at_ms !== undefined) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_REVOKED',
      message: 'This device has been revoked and cannot create cloud backups.',
    };
  }

  if (!params.payload || typeof params.payload !== 'object' || Array.isArray(params.payload)) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Backup payload must be a JSON object.' };
  }

  const backupType = params.backupType === 'incremental' ? 'incremental' : 'initial';
  const parentBackupId = typeof params.parentBackupId === 'string' && params.parentBackupId.trim()
    ? params.parentBackupId.trim()
    : null;

  if (backupType === 'incremental') {
    if (!parentBackupId) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        message: 'Incremental backups must reference a parentBackupId.',
      };
    }
    const parentRow = await params.db
      .prepare('SELECT backup_id FROM cloud_backups WHERE backup_id = ? AND user_id = ? LIMIT 1')
      .bind(parentBackupId, params.user.userId)
      .first<{ backup_id: string }>();
    if (!parentRow) {
      return {
        ok: false,
        status: 404,
        code: 'PARENT_BACKUP_NOT_FOUND',
        message: 'Referenced parent backup was not found for this account.',
      };
    }
  }

  const payloadJson = JSON.stringify(params.payload);
  const byteSize = new TextEncoder().encode(payloadJson).byteLength;
  if (byteSize > MAX_CLOUD_BACKUP_BYTES) {
    return {
      ok: false,
      status: 413,
      code: 'BACKUP_TOO_LARGE',
      message: `Backup payload exceeds the maximum limit of ${MAX_CLOUD_BACKUP_BYTES} bytes.`,
    };
  }

  const checksumSha256 = await sha256Hex(payloadJson);
  const entityCounts = summarizeEntityCounts(params.payload);
  const entityCountsJson = JSON.stringify(entityCounts);
  const schemaVersion =
    typeof params.schemaVersion === 'number' && Number.isInteger(params.schemaVersion) && params.schemaVersion >= 1
      ? params.schemaVersion
      : 1;
  if (schemaVersion > MAX_SUPPORTED_BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      status: 400,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: `Backup schema version ${schemaVersion} is newer than this server supports (${MAX_SUPPORTED_BACKUP_SCHEMA_VERSION}).`,
    };
  }
  const encrypted = params.encrypted === true ? 1 : 0;

  // Version assignment is read-then-insert (MAX + 1). The UNIQUE index on
  // (user_id, backup_version) makes a concurrent duplicate fail instead of
  // silently duplicating, so retry a small number of times on exactly that
  // conflict and recompute the next version. Any other error propagates.
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const latestRow = await params.db
      .prepare('SELECT MAX(backup_version) AS max_ver FROM cloud_backups WHERE user_id = ?')
      .bind(params.user.userId)
      .first<{ max_ver: number | null }>();
    const nextVersion = Number(latestRow?.max_ver ?? 0) + 1;
    const backupId = `bkp_${generateSessionId().slice(0, 24)}`;

    try {
      await params.db
        .prepare(
          `INSERT INTO cloud_backups
       (backup_id, user_id, device_id, backup_type, parent_backup_id, backup_version, schema_version, sync_epoch, checksum_sha256, encrypted, payload_json, entity_counts_json, byte_size, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          backupId,
          params.user.userId,
          deviceId,
          backupType,
          parentBackupId,
          nextVersion,
          schemaVersion,
          params.user.syncEpoch,
          checksumSha256,
          encrypted,
          payloadJson,
          entityCountsJson,
          byteSize,
          nowMs,
        )
        .run();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isVersionConflict =
        message.includes('UNIQUE constraint failed') && message.includes('cloud_backups');
      if (isVersionConflict && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }

    return {
      ok: true,
      backup: {
        backupId,
        deviceId,
        backupType,
        parentBackupId,
        backupVersion: nextVersion,
        schemaVersion,
        syncEpoch: params.user.syncEpoch,
        checksumSha256,
        encrypted: encrypted === 1,
        entityCounts,
        byteSize,
        createdAtIso: new Date(nowMs).toISOString(),
      },
    };
  }

  // Unreachable: the loop either returns or throws. Kept for exhaustiveness.
  return {
    ok: false,
    status: 409,
    code: 'BACKUP_VERSION_CONFLICT',
    message: 'Could not allocate a backup version after repeated conflicts. Try again.',
  };
}

export async function listCloudBackups(params: {
  db: D1DatabaseLike;
  userId: string;
  limit?: number;
}): Promise<CloudBackupMetadata[]> {
  const limit = Math.min(
    MAX_BACKUPS_LIST_LIMIT,
    Math.max(1, Number.isInteger(params.limit) ? (params.limit as number) : 20),
  );
  const res = await params.db
    .prepare(
      `SELECT backup_id, user_id, device_id, backup_type, parent_backup_id, backup_version, schema_version, sync_epoch, checksum_sha256, encrypted, entity_counts_json, byte_size, created_at_ms
       FROM cloud_backups
       WHERE user_id = ?
       ORDER BY backup_version DESC
       LIMIT ?`,
    )
    .bind(params.userId, limit)
    .all<CloudBackupRow>();

  return res.results.map(rowToMetadata);
}

export async function getCloudBackupForRestore(params: {
  db: D1DatabaseLike;
  userId: string;
  backupId: string;
  previewOnly?: boolean;
}): Promise<
  | { ok: true; backup: CloudBackupRestorePayload | (CloudBackupMetadata & { integrityVerified: boolean }) }
  | { ok: false; status: number; code: string; message: string }
> {
  const row = await params.db
    .prepare(
      `SELECT backup_id, user_id, device_id, backup_type, parent_backup_id, backup_version, schema_version, sync_epoch, checksum_sha256, encrypted, payload_json, entity_counts_json, byte_size, created_at_ms
       FROM cloud_backups
       WHERE backup_id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(params.backupId.trim(), params.userId)
    .first<CloudBackupRow>();

  if (!row) {
    return { ok: false, status: 404, code: 'BACKUP_NOT_FOUND', message: 'Cloud backup not found.' };
  }

  // Fail closed on backups written by a newer server: the client import
  // validator also rejects newer schemas, but the server must not hand out
  // a payload it cannot vouch for.
  if (Number(row.schema_version) > MAX_SUPPORTED_BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      status: 400,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: `Backup schema version ${row.schema_version} is newer than this server supports (${MAX_SUPPORTED_BACKUP_SCHEMA_VERSION}).`,
    };
  }

  const rawPayload = row.payload_json ?? '';
  const actualChecksum = await sha256Hex(rawPayload);
  if (!constantTimeEqual(actualChecksum, row.checksum_sha256)) {
    return {
      ok: false,
      status: 409,
      code: 'BACKUP_INTEGRITY_FAILED',
      message: 'Cloud backup failed SHA-256 integrity verification and cannot be restored safely.',
    };
  }

  const meta = rowToMetadata(row);
  if (params.previewOnly) {
    return {
      ok: true,
      backup: {
        ...meta,
        integrityVerified: true,
      },
    };
  }

  let parsedPayload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawPayload);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Not a JSON object');
    }
    parsedPayload = parsed as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      status: 409,
      code: 'BACKUP_INTEGRITY_FAILED',
      message: 'Cloud backup payload is malformed JSON.',
    };
  }

  return {
    ok: true,
    backup: {
      ...meta,
      integrityVerified: true,
      payload: parsedPayload,
    },
  };
}

export async function deleteCloudBackup(params: {
  db: D1DatabaseLike;
  userId: string;
  backupId: string;
}): Promise<{ deleted: boolean; hasChildren?: boolean }> {
  // Refuse to orphan incremental backups: a parent with children stays until
  // the children are deleted first (newest first).
  const childRow = await params.db
    .prepare('SELECT backup_id FROM cloud_backups WHERE parent_backup_id = ? AND user_id = ? LIMIT 1')
    .bind(params.backupId.trim(), params.userId)
    .first<{ backup_id: string }>();
  if (childRow) {
    return { deleted: false, hasChildren: true };
  }
  const res = await params.db
    .prepare('DELETE FROM cloud_backups WHERE backup_id = ? AND user_id = ?')
    .bind(params.backupId.trim(), params.userId)
    .run();
  return { deleted: Number(res.meta?.changes ?? 0) > 0 };
}
