/**
 * Local Backup Safety Net (domain — no DOM imports except through the
 * guarded `readBackupSafetyEnvironment` helper below).
 *
 * Local-first data lives in IndexedDB on this device only. This module is
 * the single source of truth for:
 * - the localStorage key that records the last successful JSON export
 *   (`vossan_last_backup_at_v1`, persisted on every JSON export),
 * - the 14-day backup reminder rule,
 * - the Safari / installed-PWA warning (Safari may clear local browser
 *   storage after extended inactivity; an installed PWA is still local-only
 *   storage, never a cloud backup).
 *
 * All pure helpers take their inputs explicitly so the release gate can test
 * them without a browser. Only `readBackupSafetyEnvironment` and the
 * default-storage resolution touch `window` / `navigator` / `localStorage`,
 * and both fail soft (return `null`) outside a browser.
 */
import {
  detectPwaBrowser,
  detectPwaPlatform,
  isStandaloneDisplayMode,
  type PwaPlatformInput,
  type StandaloneModeInput,
} from './pwaContracts';

/** localStorage key recording the last successful JSON backup export. */
export const LAST_BACKUP_AT_STORAGE_KEY = 'vossan_last_backup_at_v1';

/** A JSON backup is due again once this many days have passed. */
export const BACKUP_REMINDER_INTERVAL_DAYS = 14;

export const BACKUP_REMINDER_INTERVAL_MS =
  BACKUP_REMINDER_INTERVAL_DAYS * 24 * 60 * 60 * 1000;

/** Minimal storage surface used by the backup timestamp helpers. */
export type BackupTimestampStorage = Pick<Storage, 'getItem' | 'setItem'>;

function resolveDefaultStorage(): BackupTimestampStorage | null {
  try {
    if (typeof globalThis === 'undefined') return null;
    const candidate = (globalThis as { localStorage?: BackupTimestampStorage }).localStorage;
    return candidate ?? null;
  } catch {
    return null;
  }
}

/**
 * Records a successful JSON backup export. Returns the stored ISO timestamp,
 * or `null` when no storage is available (server render, private mode).
 * Never throws.
 */
export function recordBackupTimestamp(
  now: Date = new Date(),
  storage: BackupTimestampStorage | null | undefined = resolveDefaultStorage(),
): string | null {
  if (!storage) return null;
  try {
    const iso = now.toISOString();
    storage.setItem(LAST_BACKUP_AT_STORAGE_KEY, iso);
    return iso;
  } catch {
    return null;
  }
}

/**
 * Reads the last recorded JSON backup export, or `null` when there is none
 * (never backed up) or the stored value is not a valid date. Never throws.
 */
export function readLastBackupAt(
  storage: BackupTimestampStorage | null | undefined = resolveDefaultStorage(),
): Date | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LAST_BACKUP_AT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  } catch {
    return null;
  }
}

export interface BackupReminderState {
  /** Last recorded JSON backup export, or `null` when never backed up. */
  lastBackupAt: Date | null;
  /** Whole days since the last backup, or `null` when never backed up. */
  daysSinceBackup: number | null;
  /** True when there is no backup yet, or the last one is 14+ days old. */
  reminderDue: boolean;
  /** Whole days until the next reminder, or `null` when already due. */
  daysUntilReminder: number | null;
}

/**
 * Pure evaluation of the 14-day backup reminder rule from an explicit last
 * backup date. A reminder is due when there is no recorded backup yet, or
 * when the last backup is 14 or more days old.
 */
export function evaluateBackupReminderState(
  lastBackupAt: Date | null,
  now: Date = new Date(),
): BackupReminderState {
  if (!lastBackupAt) {
    return { lastBackupAt: null, daysSinceBackup: null, reminderDue: true, daysUntilReminder: null };
  }
  const elapsedMs = now.getTime() - lastBackupAt.getTime();
  const daysSinceBackup = Math.max(0, Math.floor(elapsedMs / (24 * 60 * 60 * 1000)));
  const reminderDue = elapsedMs >= BACKUP_REMINDER_INTERVAL_MS;
  return {
    lastBackupAt,
    daysSinceBackup,
    reminderDue,
    daysUntilReminder: reminderDue ? null : BACKUP_REMINDER_INTERVAL_DAYS - daysSinceBackup,
  };
}

/**
 * Evaluates the 14-day backup reminder rule from storage. A reminder is due
 * when there is no recorded backup yet, or when the last backup is 14 or
 * more days old.
 */
export function getBackupReminderState(
  now: Date = new Date(),
  storage: BackupTimestampStorage | null | undefined = resolveDefaultStorage(),
): BackupReminderState {
  return evaluateBackupReminderState(readLastBackupAt(storage), now);
}

/** Human-readable label for the last-backup date shown in the /data panel. */
export function formatLastBackupLabel(lastBackupAt: Date | null): string {
  if (!lastBackupAt) return 'Never backed up';
  return lastBackupAt.toLocaleString();
}

export type BackupSafetyEnvironmentInput = PwaPlatformInput & StandaloneModeInput;

/**
 * Reads the current browser environment for the Safari/PWA warning.
 * Returns `null` outside a browser (server render, tests without a window).
 */
export function readBackupSafetyEnvironment(): BackupSafetyEnvironmentInput | null {
  try {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
    const nav = navigator as Navigator & { standalone?: boolean; userAgentData?: { platform?: string } };
    return {
      userAgent: nav.userAgent ?? '',
      platform: nav.platform,
      maxTouchPoints: nav.maxTouchPoints,
      userAgentDataPlatform: nav.userAgentData?.platform,
      displayModeStandalone:
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches,
      displayModeMinimalUi:
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: minimal-ui)').matches,
      navigatorStandalone: nav.standalone,
    };
  } catch {
    return null;
  }
}

const SAFARI_STORAGE_WARNING =
  'Safari may clear local browser storage after extended inactivity if the app is not used regularly. ' +
  'A local backup is not a cloud backup — export a JSON backup regularly or enable Premium Cloud Backup for guaranteed recovery.';

const PWA_STORAGE_WARNING =
  'This installed app still stores data locally on this device only. ' +
  'A local backup is not a cloud backup — export a JSON backup regularly or enable Premium Cloud Backup for guaranteed recovery.';

/**
 * Returns the Safari / installed-PWA storage warning for the current
 * environment, or `null` when no warning applies. iOS Safari (and iOS
 * third-party browsers, which share the same storage eviction behaviour)
 * always warn; desktop Safari warns; an installed standalone PWA warns
 * regardless of browser.
 */
export function getBackupSafetyWarning(
  input: BackupSafetyEnvironmentInput | null,
): string | null {
  if (!input) return null;
  const platform = detectPwaPlatform(input);
  const browser = detectPwaBrowser(input);
  const installed = isStandaloneDisplayMode(input);
  if (platform === 'ios_safari' || platform === 'ios_other_browser') {
    return SAFARI_STORAGE_WARNING;
  }
  if (browser === 'safari') {
    return SAFARI_STORAGE_WARNING;
  }
  if (installed) {
    return PWA_STORAGE_WARNING;
  }
  return null;
}
