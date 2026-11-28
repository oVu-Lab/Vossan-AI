import { z } from 'zod';

/**
 * Centralized Zod validation schemas for AI Personal Calibration output
 * and Daily Affirmations (L0 Domain).
 *
 * Strictly aligned with real Meridian database models (`UserProfile`,
 * `UserPreferences`, `Goal`, `GoalMilestone`, `Habit`, `Task`, `FocusSettings`).
 * Rejects arbitrary fields, markdown-fenced prose, invalid enums, out-of-range
 * numbers, invalid dates, and excessive starter record counts.
 */

export const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_KEY_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export const ValidDateStringSchema = z
  .string()
  .regex(DATE_KEY_REGEX, 'Date must use YYYY-MM-DD format')
  .refine(isValidCalendarDate, 'Date must be a valid calendar date');

export const SafeShortText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (val) => !/<script\b|javascript:/i.test(val),
      'Text must not contain executable markup',
    );

export const MeridianOptionalModuleSchema = z.enum([
  'nutrition',
  'social',
  'wellness',
  'style',
  'workouts',
  'breathing',
  'focus',
  'analytics',
]);

export const CalibrationProfileSchema = z
  .object({
    displayName: SafeShortText(60).nullable(),
    coachingTone: z.enum(['direct', 'warm', 'analytical']),
    primaryFocusAreas: z.array(SafeShortText(60)).max(5),
    availableTimePerDayMinutes: z.number().int().min(15).max(720).nullable(),
    weekendAvailableMinutes: z.number().int().min(15).max(720).nullable().optional(),
    planningStyle: SafeShortText(80).nullable().optional(),
    bio: SafeShortText(240).nullable(),
  })
  .strict();

export const CalibrationMilestoneSchema = z
  .object({
    title: SafeShortText(140),
    dueDate: ValidDateStringSchema.nullable(),
  })
  .strict();

export const CalibrationGoalSchema = z
  .object({
    tempId: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[a-zA-Z0-9_-]+$/, 'tempId must be alphanumeric/hyphen/underscore'),
    title: SafeShortText(140),
    description: SafeShortText(400),
    category: SafeShortText(60),
    horizon: z.enum(['short', 'medium', 'long']),
    priority: z.enum(['low', 'medium', 'high']),
    targetDate: ValidDateStringSchema.nullable(),
    milestones: z.array(CalibrationMilestoneSchema).max(5),
    rationale: SafeShortText(240).optional(),
  })
  .strict();

export const CalibrationHabitSchema = z
  .object({
    title: SafeShortText(100),
    description: SafeShortText(280),
    category: SafeShortText(60),
    frequencyType: z.enum(['daily', 'weekdays', 'weekly_target']),
    selectedWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
    weeklyTarget: z.number().int().min(1).max(7),
    targetValue: z.number().positive().max(1000),
    unit: SafeShortText(40),
    preferredTime: z.string().regex(TIME_HHMM_REGEX, 'Preferred time must be HH:mm').nullable(),
    rationale: SafeShortText(240).optional(),
  })
  .strict();

export const CalibrationPlanItemSchema = z
  .object({
    title: SafeShortText(160),
    description: SafeShortText(300),
    block: z.enum(['morning', 'afternoon', 'evening']),
    priority: z.enum(['low', 'medium', 'high']),
    category: SafeShortText(60),
    estimatedMinutes: z.number().int().min(5).max(240),
    recurrence: z.enum(['none', 'daily', 'weekdays', 'weekly']),
    relatedGoalTempId: z.string().trim().min(1).max(40).nullable(),
    rationale: SafeShortText(240).optional(),
  })
  .strict();

export const CalibrationFocusSettingsSchema = z
  .object({
    preferredSessionMinutes: z.number().int().min(10).max(90),
    breakMinutes: z.number().int().min(3).max(30),
    dailyGoalMinutes: z.number().int().min(15).max(360),
    distractingSites: z.array(SafeShortText(80)).max(8),
    focusRoutineSteps: z.array(SafeShortText(160)).max(5),
  })
  .strict();

export const CalibrationResultSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    calibrationComplete: z.literal(true),
    summary: SafeShortText(500),
    profile: CalibrationProfileSchema,
    goals: z.array(CalibrationGoalSchema).max(4),
    habits: z.array(CalibrationHabitSchema).max(5),
    initialPlans: z.array(CalibrationPlanItemSchema).max(6),
    focusSettings: CalibrationFocusSettingsSchema.nullable(),
    enabledModules: z.array(MeridianOptionalModuleSchema).max(8),
    recommendations: z.array(SafeShortText(220)).max(5),
    assumptions: z.array(SafeShortText(220)).max(6).optional(),
  })
  .strict();

export type CalibrationProfilePayload = z.infer<typeof CalibrationProfileSchema>;
export type CalibrationGoalPayload = z.infer<typeof CalibrationGoalSchema>;
export type CalibrationMilestonePayload = z.infer<typeof CalibrationMilestoneSchema>;
export type CalibrationHabitPayload = z.infer<typeof CalibrationHabitSchema>;
export type CalibrationPlanItemPayload = z.infer<typeof CalibrationPlanItemSchema>;
export type CalibrationFocusSettingsPayload = z.infer<typeof CalibrationFocusSettingsSchema>;
export type CalibrationResult = z.infer<typeof CalibrationResultSchema>;

export const AIDailyAffirmationSchema = z
  .object({
    affirmation: SafeShortText(260),
    focusCue: SafeShortText(120),
    groundedIn: SafeShortText(120),
  })
  .strict();

export type AIDailyAffirmationPayload = z.infer<typeof AIDailyAffirmationSchema>;

export interface StrictJsonValidationResult<T> {
  ok: boolean;
  data?: T;
  errorSummary?: string;
}

/**
 * Shared strict JSON parser & Zod validator reused across AI Personal Calibration
 * and AI Coach Structured Action Execution.
 *
 * Enforces:
 * - Non-empty output
 * - Zero markdown code fences (```)
 * - Single JSON object with zero surrounding prose
 * - Valid JSON syntax
 * - Strict Zod schema validation with concise issue summaries
 */
export function parseStrictJsonWithSchema<T>(
  rawText: string,
  schema: z.ZodType<T>,
): StrictJsonValidationResult<T> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, errorSummary: 'Response was empty; expected a single JSON object.' };
  }

  if (trimmed.includes('```')) {
    return {
      ok: false,
      errorSummary: 'Response contained markdown code fences. Return raw JSON only without ``` fences.',
    };
  }

  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    return {
      ok: false,
      errorSummary: 'Response contained text outside the JSON object. Return ONLY a single valid JSON object.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      errorSummary: `Malformed JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}.`,
    };
  }

  const checked = schema.safeParse(parsed);
  if (!checked.success) {
    const issues = checked.error.issues
      .slice(0, 8)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    return {
      ok: false,
      errorSummary: `Schema validation failed: ${issues}`,
    };
  }

  return { ok: true, data: checked.data };
}

/**
 * Strictly validates that an AI final calibration response contains ONLY raw JSON
 * (no markdown fences, no commentary before or after the JSON object) and conforms
 * strictly to `CalibrationResultSchema`.
 */
export function parseCalibrationJsonStrict(rawText: string): StrictJsonValidationResult<CalibrationResult> {
  return parseStrictJsonWithSchema(rawText, CalibrationResultSchema);
}
