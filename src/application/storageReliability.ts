/**
 * Local-first storage reliability helpers.
 *
 * Pure classification logic so failure modes can be regression-tested without a
 * real IndexedDB implementation. Every message is user-facing and reassures the
 * user that existing data was not silently discarded.
 */

export type StorageFailureKind =
  | 'unavailable'
  | 'blocked'
  | 'versionchange'
  | 'quota'
  | 'transaction-abort'
  | 'read-write'
  | 'unknown';

export interface StorageFailureInfo {
  kind: StorageFailureKind;
  userMessage: string;
  retryable: boolean;
}

export const MERIDIAN_DB_BLOCKED_EVENT = 'vossan:db-blocked';
export const MERIDIAN_DB_VERSIONCHANGE_EVENT = 'vossan:db-versionchange';

export function isIndexedDbAvailable(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined';
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name?: unknown }).name ?? '');
  }
  return '';
}

function errorCode(error: unknown): number | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = Number((error as { code?: unknown }).code);
    return Number.isFinite(code) ? code : null;
  }
  return null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return '';
}

export function classifyStorageFailure(error: unknown): StorageFailureInfo {
  const name = errorName(error);
  const message = errorMessage(error);
  const code = errorCode(error);
  const haystack = `${name} ${message}`;

  if (!isIndexedDbAvailable() || /SecurityError|InvalidStateError/i.test(name)) {
    return {
      kind: 'unavailable',
      retryable: false,
      userMessage:
        'Local storage is unavailable in this browser context. Vossan AI cannot save or load local data. Check that site data is allowed and private-browsing restrictions are not blocking IndexedDB.',
    };
  }

  if (name === 'QuotaExceededError' || code === 22 || /quota|disk full|storage exceeded|out of space/i.test(haystack)) {
    return {
      kind: 'quota',
      retryable: true,
      userMessage:
        'Your device storage is full. Free up disk space or export and remove large local data, then retry. Existing data was not deleted.',
    };
  }

  if (/versionchange|version change|VersionError/i.test(haystack)) {
    return {
      kind: 'versionchange',
      retryable: true,
      userMessage:
        'Vossan AI is upgrading its local database in another tab. Keep only one Vossan AI tab open, then retry.',
    };
  }

  if (/blocked|blocking/i.test(haystack)) {
    return {
      kind: 'blocked',
      retryable: true,
      userMessage:
        'The local database is blocked by another Vossan AI tab or browser process. Close other Vossan AI tabs, then retry. Existing data was not modified.',
    };
  }

  if (name === 'AbortError' || /transaction.*abort|abort.*transaction|\baborted\b/i.test(haystack)) {
    return {
      kind: 'transaction-abort',
      retryable: true,
      userMessage:
        'A local database transaction was interrupted, so the change was rolled back. Your previous data was left unchanged. Please retry.',
    };
  }

  if (/read|write|failed to fetch|database is not open|InvalidStateError|DataError|UnknownError/i.test(haystack)) {
    return {
      kind: 'read-write',
      retryable: true,
      userMessage:
        'Vossan AI could not read or write local data. Your existing data was not modified. Please retry.',
    };
  }

  return {
    kind: 'unknown',
    retryable: true,
    userMessage: 'Unable to access local Vossan AI storage. Your existing data was not modified. Please retry.',
  };
}

export function describeStorageFailure(error: unknown): string {
  return classifyStorageFailure(error).userMessage;
}
