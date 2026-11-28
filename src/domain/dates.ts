/**
 * Timezone-safe local calendar date utilities (YYYY-MM-DD).
 * Pure domain logic — zero DOM or external dependencies.
 */

export function toDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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
