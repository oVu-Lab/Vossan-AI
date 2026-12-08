/**
 * Quiet hours for local notifications (PR4, Item 5).
 *
 * Teen cloud accounts (13-17) never receive local notifications during
 * quiet hours (22:00-07:00 local time by default). Adult accounts and
 * local-only (signed-out) use are never suppressed.
 *
 * There is no scheduled `new Notification(...)` dispatcher in the app:
 * `reminderTime` is stored on habits and surfaced to the AI coach, but
 * nothing fires a notification at that time. The only live local
 * notification dispatch is the in-app toast (`pushToast` in AppContext),
 * so the gate is applied there via the `quietHoursSensitive` toast flag,
 * and at the notification-permission entry points in WorkspacePages.
 * If a real scheduled dispatcher is added later, it must call
 * `shouldSuppressLocalNotification` before dispatching.
 */
import type { AgeBand } from './ageBand';

export const DEFAULT_QUIET_HOURS_START = '22:00';
export const DEFAULT_QUIET_HOURS_END = '07:00';

function parseHHMM(value: string): { hours: number; minutes: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

/** True when `now` falls inside the [start, end) window (overnight wrap handled). */
export function isWithinQuietHours(
  now: Date,
  start: string = DEFAULT_QUIET_HOURS_START,
  end: string = DEFAULT_QUIET_HOURS_END,
): boolean {
  const startParts = parseHHMM(start);
  const endParts = parseHHMM(end);
  if (!startParts || !endParts) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = startParts.hours * 60 + startParts.minutes;
  const endMinutes = endParts.hours * 60 + endParts.minutes;
  if (startMinutes === endMinutes) return false;
  if (startMinutes < endMinutes) {
    return nowMinutes >= startMinutes && nowMinutes < endMinutes;
  }
  // Overnight window, e.g. 22:00-07:00.
  return nowMinutes >= startMinutes || nowMinutes < endMinutes;
}

export function isMinorAgeBand(ageBand: AgeBand | null | undefined): boolean {
  return ageBand === '13_15' || ageBand === '16_17';
}

/**
 * True when a local notification must be suppressed for this user right now:
 * teen age band AND inside quiet hours. Adults, unknown/null bands, and
 * daytime are never suppressed.
 */
export function shouldSuppressLocalNotification(params: {
  ageBand?: AgeBand | null;
  now?: Date;
  quietHoursStart?: string;
  quietHoursEnd?: string;
}): boolean {
  if (!isMinorAgeBand(params.ageBand)) return false;
  return isWithinQuietHours(
    params.now ?? new Date(),
    params.quietHoursStart ?? DEFAULT_QUIET_HOURS_START,
    params.quietHoursEnd ?? DEFAULT_QUIET_HOURS_END,
  );
}
