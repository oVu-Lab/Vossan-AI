import type { Habit } from './types';

/**
 * Pure L0 domain helpers for quantitative, duration, and binary habit progress input.
 * Eliminates inefficient +1 stepping while guaranteeing exact numeric precision,
 * sensible quick increments, decimal support, and safe completion state transitions.
 */

export type HabitTrackingKind = 'binary' | 'duration' | 'quantity';

const DURATION_MINUTE_UNITS = new Set([
  'min',
  'mins',
  'minute',
  'minutes',
]);

const DURATION_HOUR_UNITS = new Set([
  'hr',
  'hrs',
  'hour',
  'hours',
]);

const DURATION_SECOND_UNITS = new Set([
  'sec',
  'secs',
  'second',
  'seconds',
]);

const BINARY_UNITS = new Set([
  '',
  'session',
  'sessions',
  'routine',
  'routines',
  'check-in',
  'checkin',
  'done',
  'time',
  'times',
  'day',
  'days',
  'entry',
  'entries',
]);

const DECIMAL_UNITS = new Set([
  'l',
  'liter',
  'liters',
  'litre',
  'litres',
  'hr',
  'hrs',
  'hour',
  'hours',
  'km',
  'kilometer',
  'kilometers',
  'kilometre',
  'kilometres',
  'mi',
  'mile',
  'miles',
  'kg',
  'lb',
  'lbs',
  'cup',
  'cups',
  'oz',
  'glass',
  'glasses',
  'serving',
  'servings',
  'portion',
  'portions',
]);

export function normalizeHabitUnit(unit: string): string {
  return unit.trim().toLowerCase();
}

export function roundHabitValue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatHabitNumber(value: number): string {
  const rounded = roundHabitValue(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function formatHabitProgressLabel(value: number, target: number, unit: string): string {
  const cleanUnit = unit.trim();
  const v = formatHabitNumber(value);
  const t = formatHabitNumber(target);
  return cleanUnit ? `${v} / ${t} ${cleanUnit}` : `${v} / ${t}`;
}

export function formatHabitTargetShort(target: number, unit: string): string {
  const cleanUnit = unit.trim();
  const t = formatHabitNumber(target);
  return cleanUnit ? `${t} ${cleanUnit}` : t;
}

export function classifyHabitTrackingType(
  habit: Pick<Habit, 'targetValue' | 'unit'>,
): HabitTrackingKind {
  const normUnit = normalizeHabitUnit(habit.unit);
  if (
    DURATION_MINUTE_UNITS.has(normUnit) ||
    DURATION_HOUR_UNITS.has(normUnit) ||
    DURATION_SECOND_UNITS.has(normUnit)
  ) {
    return 'duration';
  }
  if (habit.targetValue <= 1 && Number.isInteger(habit.targetValue) && BINARY_UNITS.has(normUnit)) {
    return 'binary';
  }
  return 'quantity';
}

export function supportsDecimalProgress(
  habit: Pick<Habit, 'targetValue' | 'unit'>,
): boolean {
  if (!Number.isInteger(habit.targetValue)) return true;
  return DECIMAL_UNITS.has(normalizeHabitUnit(habit.unit));
}

/**
 * Returns 2–3 contextual, fast quick-increment presets tailored to the habit's unit and target scale.
 * Example:
 * - 180 minutes -> [15, 30, 60]
 * - 30 pages -> [5, 10, 15]
 * - 2 liters -> [0.25, 0.5, 1]
 * - 10 exercises -> [1, 2, 5]
 * - Binary check-in -> []
 */
export function getHabitQuickIncrements(
  habit: Pick<Habit, 'targetValue' | 'unit'>,
): number[] {
  const kind = classifyHabitTrackingType(habit);
  if (kind === 'binary') return [];

  const target = habit.targetValue;
  const normUnit = normalizeHabitUnit(habit.unit);

  if (DURATION_MINUTE_UNITS.has(normUnit)) {
    if (target >= 120) return [15, 30, 60];
    if (target >= 45) return [10, 15, 30];
    if (target >= 15) return [5, 10, 15];
    if (target >= 5) return [1, 5];
    return [1];
  }

  if (DURATION_HOUR_UNITS.has(normUnit)) {
    if (target >= 4) return [0.5, 1, 2];
    return [0.25, 0.5, 1];
  }

  if (DURATION_SECOND_UNITS.has(normUnit)) {
    if (target >= 120) return [15, 30, 60];
    return [5, 15, 30];
  }

  if (supportsDecimalProgress(habit)) {
    if (target <= 1) return [0.1, 0.25, 0.5];
    if (target <= 3.5) return [0.25, 0.5, 1];
    if (target <= 10) return [0.5, 1, 2];
    return [1, 2, 5];
  }

  if (target >= 2000) return [500, 1000, 2500];
  if (target >= 200) return [25, 50, 100];
  if (target >= 60) return [10, 20, 30];
  if (target >= 20) return [5, 10, 15];
  if (target >= 8) return [1, 2, 5];
  if (target >= 3) return [1, 2];
  return [1];
}

export interface HabitInputParseResult {
  ok: boolean;
  value?: number;
  error?: string;
}

export function validateAndParseHabitInput(
  rawInput: string,
  habit: Pick<Habit, 'targetValue' | 'unit'>,
): HabitInputParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a number to log progress.' };
  }

  // Allow users to type e.g. "1.5" cleanly, rejecting malformed strings like "12abc"
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { ok: false, error: 'Enter a valid numeric amount (e.g., 30 or 1.5).' };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: 'Enter a finite number.' };
  }

  if (parsed < 0) {
    return { ok: false, error: 'Progress cannot be negative. Use 0 to clear.' };
  }

  const maxReasonable = Math.max(habit.targetValue * 100, 100000);
  if (parsed > maxReasonable) {
    return {
      ok: false,
      error: `Value is unusually large (max ${formatHabitNumber(maxReasonable)}).`,
    };
  }

  return { ok: true, value: roundHabitValue(parsed) };
}

export type HabitProgressAction =
  | { mode: 'set'; amount: number }
  | { mode: 'add'; amount: number }
  | { mode: 'complete' }
  | { mode: 'reset' };

export interface ComputedHabitProgress {
  nextValue: number;
  completed: boolean;
  remaining: number;
  percent: number;
}

export function computeHabitProgressUpdate(
  currentValue: number,
  targetValue: number,
  action: HabitProgressAction,
): ComputedHabitProgress {
  const safeTarget = Math.max(0.01, targetValue);
  const safeCurrent = Math.max(0, roundHabitValue(currentValue));

  let nextValue = safeCurrent;
  switch (action.mode) {
    case 'set':
      nextValue = Math.max(0, roundHabitValue(action.amount));
      break;
    case 'add':
      nextValue = Math.max(0, roundHabitValue(safeCurrent + action.amount));
      break;
    case 'complete':
      // Idempotent target completion: if already at/above target, do not double-add
      nextValue = Math.max(safeCurrent, roundHabitValue(safeTarget));
      break;
    case 'reset':
      nextValue = 0;
      break;
  }

  const completed = nextValue >= roundHabitValue(safeTarget);
  const remaining = Math.max(0, roundHabitValue(safeTarget - nextValue));
  const percent = Math.min(100, Math.round((nextValue / safeTarget) * 100));

  return {
    nextValue,
    completed,
    remaining,
    percent,
  };
}

export interface HabitUnitPreset {
  label: string;
  unit: string;
  defaultTarget: number;
  kind: HabitTrackingKind;
}

export const HABIT_UNIT_PRESETS: readonly HabitUnitPreset[] = [
  { label: 'Check-in', unit: 'session', defaultTarget: 1, kind: 'binary' },
  { label: 'Minutes', unit: 'minutes', defaultTarget: 30, kind: 'duration' },
  { label: 'Hours', unit: 'hours', defaultTarget: 1.5, kind: 'duration' },
  { label: 'Pages', unit: 'pages', defaultTarget: 20, kind: 'quantity' },
  { label: 'Liters', unit: 'liters', defaultTarget: 2, kind: 'quantity' },
  { label: 'Exercises', unit: 'exercises', defaultTarget: 10, kind: 'quantity' },
  { label: 'Tasks', unit: 'tasks', defaultTarget: 5, kind: 'quantity' },
  { label: 'Kilometers', unit: 'km', defaultTarget: 5, kind: 'quantity' },
] as const;
