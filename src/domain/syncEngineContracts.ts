/**
 * Multi-Device Sync Engine Domain Contracts, State Machines & Error Classification (L0 Domain).
 *
 * Architectural invariants:
 * - Pure TypeScript: ZERO React, Dexie, D1, Cloudflare, or network dependencies.
 * - Complements `src/domain/syncContracts.ts` and `src/domain/xpLedger.ts` without duplicating
 *   Window 1 server-side idempotency, sequence allocation, or XP reconciliation logic.
 * - Sensitive entities (`reflection`, `coach_conversation`) NEVER store plaintext in
 *   sync payloads, logs, diagnostics, or conflict records.
 */

import type { DevicePlatform, LocalSyncConflictEntry } from './premiumContracts';
import {
  isPlaintextPayloadForbidden,
  SYNC_PROTOCOL_LIMITS,
  type EncryptedSyncEnvelope,
  type SensitiveOptInEntityType,
  type ServerSyncRecord,
  type SyncEntityType,
  type SyncMutationOperation,
} from './syncContracts';
import type { CrossDeviceRewardConflict } from './xpLedger';

/* -------------------------------------------------------------------------- */
/* Durable Outbox Schema & State Machine                                      */
/* -------------------------------------------------------------------------- */

export type SyncOutboxStatus =
  | 'pending'
  | 'in_flight'
  | 'accepted'
  | 'conflicted'
  | 'retry_exhausted'
  | 'rejected_terminal';

export type SyncOutboxRejectionCategory = 'retry_exhausted' | 'protocol_terminal';

export interface SyncOutboxEntry {
  /** Stable idempotency key preserved verbatim across all retries and timeouts */
  readonly mutationId: string;
  readonly deviceId: string;
  readonly syncEpoch: number;
  readonly entityType: SyncEntityType;
  readonly entityId: string;
  readonly entityKey: string;
  readonly op: SyncMutationOperation;
  readonly baseVersion: number;
  readonly clientUpdatedAtMs: number;
  /** Present only for non-sensitive upserts; ALWAYS undefined for sensitive entities */
  readonly payload?: Record<string, unknown>;
  /** Mandatory for sensitive entities (`reflection`, `coach_conversation`) */
  readonly encryptedPayload?: EncryptedSyncEnvelope;
  readonly tombstone?: boolean;
  /** Deterministic content hash of the logical entity state when queued */
  readonly contentHash: string;
  readonly status: SyncOutboxStatus;
  /** Distinguishes recoverable retry exhaustion from permanent protocol rejections */
  readonly rejectionCategory?: SyncOutboxRejectionCategory;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  /** Earliest epoch ms when this entry may be retried (respects server Retry-After & backoff) */
  readonly nextRetryAtMs: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly lastErrorCode?: string;
  /** Safe, redacted error summary (never contains plaintext sensitive entity content) */
  readonly lastErrorMessage?: string;
  readonly serverVersion?: number;
  readonly serverSeq?: number;
}

export interface SyncEntityVersionRecord {
  readonly entityKey: string;
  readonly entityType: SyncEntityType;
  readonly entityId: string;
  readonly version: number;
  readonly contentHash: string;
  readonly syncEpoch: number;
  readonly updatedAtMs: number;
}

export type DurableRecoveryPhase = 'pulling' | 'reconciling';

export interface DurablePullSessionState {
  readonly syncEpoch: number;
  readonly afterServerSeq: number;
  readonly snapshotHighWatermarkSeq?: number;
  readonly pageSize: number;
  readonly pagesApplied: number;
  readonly startedAtMs: number;
  readonly updatedAtMs: number;
  /** Set when recovering from EXPIRED_MUTATION_REPLAY / STALE_SYNC_EPOCH / TOMBSTONE_WINDOW_EXPIRED */
  readonly recoveryPhase?: DurableRecoveryPhase;
  /** Unaccepted local mutations snapshotted atomically BEFORE deleting expired outbox entries */
  readonly expiredUnacceptedEdits?: readonly SyncOutboxEntry[];
  /** Pulled server records captured for protected recovery entityKeys across resumed pull pages */
  readonly capturedServerRecordsByKey?: Readonly<Record<string, ServerSyncRecord>>;
  /** Entity keys already reconciled during recoveryPhase === 'reconciling' (for idempotency) */
  readonly reconciledEntityKeys?: readonly string[];
}

export interface DurableDeviceIdentityRecord {
  readonly deviceId: string;
  readonly label: string;
  readonly platform: DevicePlatform;
  readonly createdAtIso: string;
  readonly registeredAccountIdHash?: string;
  readonly registeredAtIso?: string;
  readonly revokedAtIso?: string;
}

export interface DurableSyncCursorRecord {
  readonly id: 'primary';
  readonly accountIdHash: string | null;
  readonly syncEpoch: number;
  readonly lastServerSeq: number;
  readonly lastSyncedAtMs: number;
  readonly lastSyncedAtIso: string | null;
  readonly activePullSession: DurablePullSessionState | null;
  readonly deviceRevoked: boolean;
  readonly accountDeleted: boolean;
  readonly lastIntegrityError: string | null;
  readonly updatedAtIso: string;
}

export interface XpIntegrityConflictEntry {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly conflict: CrossDeviceRewardConflict;
  readonly detectedAtIso: string;
  readonly acknowledged: boolean;
}

export interface SyncCrossTabLease {
  readonly id: 'sync_processing_lock';
  readonly ownerId: string;
  /** Monotonically increasing fencing token incremented on every lock acquisition */
  readonly fencingToken: number;
  readonly acquiredAtMs: number;
  readonly expiresAtMs: number;
}

export const SYNC_OUTBOX_DEFAULTS = {
  maxAttempts: 5,
  baseRetryDelayMs: 1_000,
  maxRetryDelayMs: 60_000,
  crossTabLockTtlMs: 30_000,
  maxPullPagesPerSession: 200,
} as const;

const ALLOWED_OUTBOX_TRANSITIONS: Readonly<Record<SyncOutboxStatus, readonly SyncOutboxStatus[]>> = {
  pending: ['in_flight', 'conflicted', 'retry_exhausted', 'rejected_terminal', 'accepted'],
  in_flight: ['accepted', 'pending', 'conflicted', 'retry_exhausted', 'rejected_terminal'],
  accepted: ['accepted'],
  conflicted: ['conflicted'],
  retry_exhausted: ['pending', 'retry_exhausted'],
  rejected_terminal: ['rejected_terminal'],
};

export function isValidOutboxTransition(from: SyncOutboxStatus, to: SyncOutboxStatus): boolean {
  return ALLOWED_OUTBOX_TRANSITIONS[from].includes(to);
}

/**
 * Computes bounded retry delay respecting server-provided `Retry-After` (in ms)
 * and capped exponential backoff. Never returns NaN or unbounded delays.
 */
export function computeRetryDelayMs(params: {
  attemptCount: number;
  retryAfterMs?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}): number {
  const base = params.baseDelayMs ?? SYNC_OUTBOX_DEFAULTS.baseRetryDelayMs;
  const max = params.maxDelayMs ?? SYNC_OUTBOX_DEFAULTS.maxRetryDelayMs;
  const exp = Math.min(max, base * Math.pow(2, Math.max(0, params.attemptCount - 1)));
  if (typeof params.retryAfterMs === 'number' && Number.isFinite(params.retryAfterMs) && params.retryAfterMs > 0) {
    return Math.min(max, Math.max(params.retryAfterMs, 250));
  }
  return exp;
}

/* -------------------------------------------------------------------------- */
/* Sensitive AAD Binding & Redaction Helpers                                  */
/* -------------------------------------------------------------------------- */

/**
 * Builds the exact Window 1 bound AAD for AES-256-GCM sensitive entity encryption:
 * `v1:<accountIdHash>:<entityType>:<entityId>:<syncEpoch>`
 */
export function buildSensitiveSyncAad(params: {
  accountIdHash: string;
  entityType: SensitiveOptInEntityType;
  entityId: string;
  syncEpoch: number;
}): string {
  return `v1:${params.accountIdHash}:${params.entityType}:${params.entityId}:${params.syncEpoch}`;
}

/**
 * Ensures a conflict record NEVER retains plaintext sensitive content for
 * `reflection` or `coach_conversation` entities.
 */
export function sanitizeConflictRecordForPrivacy(entry: LocalSyncConflictEntry): LocalSyncConflictEntry {
  if (!isPlaintextPayloadForbidden(entry.entityType)) {
    return entry;
  }
  return {
    ...entry,
    localPayload: null,
    serverRecord: {
      ...entry.serverRecord,
      payload: undefined,
    },
  };
}

/**
 * Produces a safe, privacy-redacted diagnostic summary of an outbox entry
 * (never includes payload or sensitive text).
 */
export function redactOutboxEntryForDiagnostics(entry: SyncOutboxEntry): Record<string, unknown> {
  return {
    mutationId: entry.mutationId,
    entityType: entry.entityType,
    entityId: entry.entityId,
    op: entry.op,
    baseVersion: entry.baseVersion,
    syncEpoch: entry.syncEpoch,
    status: entry.status,
    attemptCount: entry.attemptCount,
    maxAttempts: entry.maxAttempts,
    hasEncryptedPayload: Boolean(entry.encryptedPayload),
    lastErrorCode: entry.lastErrorCode ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* HTTP / Protocol Error Classification                                       */
/* -------------------------------------------------------------------------- */

export type SyncErrorAction =
  | 'retry_after_in_flight'
  | 'integrity_mismatch_terminal'
  | 'expired_mutation_clean_pull'
  | 'stale_epoch_clean_pull'
  | 'tombstone_expired_clean_pull'
  | 'invalid_batch_terminal'
  | 'device_revoked_halt'
  | 'account_deleted_halt'
  | 'device_not_registered_reregister'
  | 'auth_or_entitlement_halt'
  | 'transient_retry';

export interface ClassifiedSyncError {
  readonly action: SyncErrorAction;
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly requiresCleanPull: boolean;
  readonly mustClearSyncCredentials: boolean;
  readonly userFriendlyMessage: string;
}

export function classifySyncError(error: {
  status?: number;
  code?: string;
  message?: string;
  retryable?: boolean;
  retryAfterMs?: number;
}): ClassifiedSyncError {
  const status = error.status ?? 0;
  const code = error.code ?? (status === 0 ? 'NETWORK_ERROR' : 'REQUEST_FAILED');

  if (code === 'MUTATION_IN_FLIGHT' && status === 409) {
    return {
      action: 'retry_after_in_flight',
      code,
      status,
      retryable: true,
      retryAfterMs: error.retryAfterMs ?? 1_000,
      requiresCleanPull: false,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'Sync is finishing an earlier update and will retry shortly.',
    };
  }

  if (code === 'IDEMPOTENCY_PAYLOAD_MISMATCH' && status === 409) {
    return {
      action: 'integrity_mismatch_terminal',
      code,
      status,
      retryable: false,
      requiresCleanPull: false,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'A pending update could not be verified. Please review your recent changes.',
    };
  }

  if (code === 'EXPIRED_MUTATION_REPLAY' && status === 409) {
    return {
      action: 'expired_mutation_clean_pull',
      code,
      status,
      retryable: false,
      requiresCleanPull: true,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'Refreshing your workspace from the latest cloud copy after a long offline period.',
    };
  }

  if (code === 'STALE_SYNC_EPOCH' && status === 409) {
    return {
      action: 'stale_epoch_clean_pull',
      code,
      status,
      retryable: false,
      requiresCleanPull: true,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'Sync was reset on another device. Refreshing this device now.',
    };
  }

  if (code === 'TOMBSTONE_WINDOW_EXPIRED' && status === 409) {
    return {
      action: 'tombstone_expired_clean_pull',
      code,
      status,
      retryable: false,
      requiresCleanPull: true,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'This device was offline for over 90 days. Performing a clean refresh.',
    };
  }

  if (code === 'INVALID_SYNC_BATCH' || status === 400) {
    return {
      action: 'invalid_batch_terminal',
      code,
      status: status || 400,
      retryable: false,
      requiresCleanPull: false,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'Some changes could not be uploaded and need attention.',
    };
  }

  if (code === 'DEVICE_REVOKED') {
    return {
      action: 'device_revoked_halt',
      code,
      status: status || 403,
      retryable: false,
      requiresCleanPull: false,
      mustClearSyncCredentials: true,
      userFriendlyMessage: 'This device has been disconnected from your account. Your local data is still safe on this device.',
    };
  }

  if (code === 'ACCOUNT_DELETED') {
    return {
      action: 'account_deleted_halt',
      code,
      status: status || 403,
      retryable: false,
      requiresCleanPull: false,
      mustClearSyncCredentials: true,
      userFriendlyMessage: 'This cloud account is no longer active. Sync has been turned off while keeping your local data.',
    };
  }

  if (code === 'DEVICE_NOT_REGISTERED') {
    return {
      action: 'device_not_registered_reregister',
      code,
      status: status || 403,
      retryable: true,
      requiresCleanPull: false,
      mustClearSyncCredentials: false,
      userFriendlyMessage: 'Reconnecting this device to your account...',
    };
  }

  if (status === 401 || code === 'AUTH_REQUIRED' || code === 'PREMIUM_ENTITLEMENT_REQUIRED' || status === 403) {
    return {
      action: 'auth_or_entitlement_halt',
      code,
      status: status || 401,
      retryable: false,
      requiresCleanPull: false,
      mustClearSyncCredentials: false,
      userFriendlyMessage:
        code === 'PREMIUM_ENTITLEMENT_REQUIRED'
          ? 'Multi-device sync requires an active Premium plan.'
          : 'Please sign in again to continue syncing across devices.',
    };
  }

  return {
    action: 'transient_retry',
    code,
    status,
    retryable: true,
    retryAfterMs: error.retryAfterMs,
    requiresCleanPull: false,
    mustClearSyncCredentials: false,
    userFriendlyMessage: 'Unable to reach sync right now. Your changes are safely saved on this device.',
  };
}

export function isTombstoneWindowExpired(lastSyncedAtMs: number, nowMs: number): boolean {
  return lastSyncedAtMs > 0 && nowMs - lastSyncedAtMs > SYNC_PROTOCOL_LIMITS.tombstoneRetentionMs;
}

/* -------------------------------------------------------------------------- */
/* Consumer-Facing Sync UX States (Zero Infrastructure Jargon)                */
/* -------------------------------------------------------------------------- */

export type SyncUserFacingState =
  | 'disabled'
  | 'connecting'
  | 'active'
  | 'uploading'
  | 'downloading'
  | 'offline'
  | 'needs_attention'
  | 'conflict_review'
  | 'device_revoked';

export interface SyncUserFacingStatus {
  readonly state: SyncUserFacingState;
  readonly label: string;
  readonly description: string;
  readonly pendingUploadCount: number;
  readonly conflictCount: number;
  readonly xpConflictCount: number;
  readonly lastSyncedAtIso: string | null;
  readonly isOffline: boolean;
  readonly requiresAction: boolean;
}

export function deriveSyncUserFacingStatus(input: {
  premiumModeEnabled: boolean;
  authenticated: boolean;
  multiDeviceSyncEnabled: boolean;
  isOnline: boolean;
  phase: 'idle' | 'connecting' | 'uploading' | 'downloading';
  deviceRevoked: boolean;
  accountDeleted: boolean;
  pendingUploadCount: number;
  retryExhaustedCount?: number;
  terminalFailureCount: number;
  conflictCount: number;
  xpConflictCount: number;
  lastSyncedAtIso: string | null;
  attentionMessage: string | null;
}): SyncUserFacingStatus {
  if (input.deviceRevoked) {
    return {
      state: 'device_revoked',
      label: 'Device disconnected',
      description: 'This device was disconnected from your account. Your local data remains safe here.',
      pendingUploadCount: 0,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: !input.isOnline,
      requiresAction: true,
    };
  }

  if (input.accountDeleted || !input.premiumModeEnabled || !input.authenticated || !input.multiDeviceSyncEnabled) {
    return {
      state: 'disabled',
      label: 'Sync off',
      description: !input.authenticated
        ? 'Sign in to enable multi-device sync. Your data stays on this device.'
        : 'Off — your data stays strictly on this device until you turn sync on.',
      pendingUploadCount: 0,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: !input.isOnline,
      requiresAction: false,
    };
  }

  if (!input.isOnline) {
    return {
      state: 'offline',
      label: 'Offline',
      description:
        input.pendingUploadCount > 0
          ? `Offline — ${input.pendingUploadCount} change${input.pendingUploadCount === 1 ? '' : 's'} saved on this device and waiting to upload.`
          : 'Offline — you can keep working and changes will sync when you reconnect.',
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: true,
      requiresAction: false,
    };
  }

  if (input.phase === 'connecting') {
    return {
      state: 'connecting',
      label: 'Connecting',
      description: 'Connecting this device to your account...',
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: false,
    };
  }

  if (input.phase === 'uploading') {
    return {
      state: 'uploading',
      label: 'Uploading',
      description:
        input.pendingUploadCount > 0
          ? `Uploading ${input.pendingUploadCount} pending change${input.pendingUploadCount === 1 ? '' : 's'}...`
          : 'Uploading your latest changes...',
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: false,
    };
  }

  if (input.phase === 'downloading') {
    return {
      state: 'downloading',
      label: 'Downloading',
      description: 'Downloading updates from your other devices...',
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: false,
    };
  }

  if (input.conflictCount > 0) {
    return {
      state: 'conflict_review',
      label: 'Conflict needs review',
      description: `${input.conflictCount} item${input.conflictCount === 1 ? '' : 's'} changed on multiple devices and need${input.conflictCount === 1 ? 's' : ''} your choice.`,
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: true,
    };
  }

  if ((input.retryExhaustedCount ?? 0) > 0 && input.terminalFailureCount === 0) {
    const count = input.retryExhaustedCount ?? 0;
    return {
      state: 'needs_attention',
      label: 'Sync paused',
      description: `${count} local change${count === 1 ? '' : 's'} paused after repeated connection failures. Your changes are safe on this device — tap Sync Now to retry.`,
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: true,
    };
  }

  if (input.terminalFailureCount > 0 || input.attentionMessage) {
    return {
      state: 'needs_attention',
      label: 'Sync needs attention',
      description: input.attentionMessage ?? 'Some updates could not be synced automatically. Try syncing again.',
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: true,
    };
  }

  if (input.pendingUploadCount > 0) {
    return {
      state: 'uploading',
      label: 'Waiting to upload',
      description: `${input.pendingUploadCount} change${input.pendingUploadCount === 1 ? '' : 's'} waiting to upload.`,
      pendingUploadCount: input.pendingUploadCount,
      conflictCount: input.conflictCount,
      xpConflictCount: input.xpConflictCount,
      lastSyncedAtIso: input.lastSyncedAtIso,
      isOffline: false,
      requiresAction: false,
    };
  }

  return {
    state: 'active',
    label: 'Sync active',
    description: input.lastSyncedAtIso
      ? 'Up to date across your signed-in devices.'
      : 'Connected and ready to sync across your devices.',
    pendingUploadCount: 0,
    conflictCount: 0,
    xpConflictCount: input.xpConflictCount,
    lastSyncedAtIso: input.lastSyncedAtIso,
    isOffline: false,
    requiresAction: false,
  };
}
