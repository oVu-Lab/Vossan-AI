/**
 * Timezone-safe local calendar date utilities (YYYY-MM-DD).
 * Pure domain logic — zero DOM or external dependencies.
 */

export const COMMON_TIMEZONES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'America/Los_Angeles', label: 'Pacific Time (America/Los_Angeles)' },
  { id: 'America/Denver', label: 'Mountain Time (America/Denver)' },
  { id: 'America/Chicago', label: 'Central Time (America/Chicago)' },
  { id: 'America/New_York', label: 'Eastern Time (America/New_York)' },
  { id: 'America/Anchorage', label: 'Alaska Time (America/Anchorage)' },
  { id: 'Pacific/Honolulu', label: 'Hawaii Time (Pacific/Honolulu)' },
  { id: 'Europe/London', label: 'London (Europe/London)' },
  { id: 'Europe/Berlin', label: 'Central Europe (Europe/Berlin)' },
  { id: 'Asia/Dubai', label: 'Dubai (Asia/Dubai)' },
  { id: 'Asia/Kolkata', label: 'India (Asia/Kolkata)' },
  { id: 'Asia/Singapore', label: 'Singapore (Asia/Singapore)' },
  { id: 'Asia/Tokyo', label: 'Tokyo (Asia/Tokyo)' },
  { id: 'Australia/Sydney', label: 'Sydney (Australia/Sydney)' },
  { id: 'UTC', label: 'UTC' },
];

export function getDefaultTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && isValidTimezone(resolved)) {
      return resolved;
    }
  } catch {
    // Fallback to UTC when Intl timezone resolution is unavailable
  }
  return 'UTC';
}

export function isValidTimezone(timeZone: string | undefined | null): boolean {
  if (!timeZone || typeof timeZone !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function resolveTimezone(preferredTimeZone?: string | null): string {
  if (preferredTimeZone && isValidTimezone(preferredTimeZone)) {
    return preferredTimeZone;
  }
  return getDefaultTimezone();
}

/**
 * Formats an exact instant into YYYY-MM-DD in the user's configured IANA timezone.
 * Correctly handles midnight boundaries and daylight-saving transitions (23h/25h days).
 */
export function getDateKeyInTimezone(date: Date = new Date(), timeZone?: string): string {
  const safeTz = timeZone && isValidTimezone(timeZone) ? timeZone : undefined;
  if (!safeTz) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? String(date.getUTCFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = parts.find((p) => p.type === 'day')?.value ?? String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Computes milliseconds from `now` until the next local calendar day starts in `timeZone`.
 * Binary-searches the exact day-key transition so spring-forward (23h) and fall-back (25h)
 * daylight-saving transitions never fire early or miss midnight.
 */
export function getMsUntilNextLocalMidnight(now: Date = new Date(), timeZone?: string): number {
  const tz = resolveTimezone(timeZone);
  const currentKey = getDateKeyInTimezone(now, tz);
  const startMs = now.getTime();

  // Upper bound: 26 hours safely spans any 25-hour DST fall-back day
  let lo = startMs;
  let hi = startMs + 26 * 60 * 60 * 1000;

  // Step in 1-hour increments first to tightly bracket the transition
  let probe = startMs + 60 * 60 * 1000;
  while (probe <= hi) {
    if (getDateKeyInTimezone(new Date(probe), tz) !== currentKey) {
      hi = probe;
      lo = probe - 60 * 60 * 1000;
      break;
    }
    probe += 60 * 60 * 1000;
  }

  // Binary search down to 1-second resolution
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (getDateKeyInTimezone(new Date(mid), tz) === currentKey) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return Math.max(1000, hi - startMs);
}

export function toDateKey(date: Date = new Date(), timeZone?: string): string {
  return getDateKeyInTimezone(date, timeZone);
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateKey: string, days: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + days);
  return toDateKey(dt);
}

export function diffDays(startKey: string, endKey: string): number {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((end.getTime() - start.getTime()) / msPerDay);
}

export function getWeekday(dateKey: string): number {
  return parseDateKey(dateKey).getDay(); // 0=Sun..6=Sat
}

export function getStartOfWeek(dateKey: string, weekStartsOnMonday = true): string {
  const day = getWeekday(dateKey);
  const offset = weekStartsOnMonday ? (day === 0 ? -6 : 1 - day) : -day;
  return addDays(dateKey, offset);
}

export function getDateRangeKeys(startKey: string, endKey: string): string[] {
  const keys: string[] = [];
  const total = diffDays(startKey, endKey);
  if (total < 0) return keys;
  for (let i = 0; i <= total; i += 1) {
    keys.push(addDays(startKey, i));
  }
  return keys;
}

export function getLastNDays(days: number, anchorDateKey: string = toDateKey()): string[] {
  const start = addDays(anchorDateKey, -(Math.max(1, days) - 1));
  return getDateRangeKeys(start, anchorDateKey);
}

export function formatDisplayDate(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function getMonthGrid(year: number, monthIndex: number): Array<{ dateKey: string; inMonth: boolean }> {
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
  const startKey = getStartOfWeek(toDateKey(firstDay), true);
  const cells: Array<{ dateKey: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i += 1) {
    const key = addDays(startKey, i);
    const dt = parseDateKey(key);
    cells.push({
      dateKey: key,
      inMonth: dt.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function getGreetingForHour(hour: number = new Date().getHours()): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
