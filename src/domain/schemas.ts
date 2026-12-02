import { z } from 'zod';
import { validateGeminiApiKeyFormat } from './aiContracts';

export const DateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');

export const GeminiApiKeySchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const check = validateGeminiApiKeyFormat(value);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error,
      });
    }
  });

export const HabitCreateSchema = z.object({
  name: z.string().trim().min(1, 'Habit name is required').max(80),
  description: z.string().trim().max(240).default(''),
  category: z.string().trim().min(1).max(40).default('Mindfulness'),
  icon: z.string().trim().min(1).max(32).default('compass'),
  color: z.string().trim().min(1).max(32).default('#0F766E'),
  frequencyType: z.enum(['daily', 'weekdays', 'weekly_target', 'custom']).default('daily'),
  selectedWeekdays: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
  weeklyTarget: z.number().int().min(1).max(7).default(4),
  customIntervalDays: z.number().int().min(1).max(30).optional(),
  targetValue: z.number().positive().max(10000).default(1),
  unit: z.string().trim().min(1).max(30).default('session'),
  startDate: DateKeySchema,
  endDate: DateKeySchema.optional(),
  reminderTime: z.string().optional(),
  notes: z.string().max(600).default(''),
});

export const GoalCreateSchema = z.object({
  title: z.string().trim().min(1, 'Goal title is required').max(120),
  description: z.string().trim().max(500).default(''),
  category: z.string().trim().min(1).max(40),
  horizon: z.enum(['short', 'medium', 'long']).default('medium'),
  targetDate: DateKeySchema,
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  notes: z.string().max(1000).default(''),
});

export const TaskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(140),
  notes: z.string().max(600).default(''),
  date: DateKeySchema,
  block: z.enum(['morning', 'afternoon', 'evening']).default('morning'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  category: z.string().trim().min(1).max(40).default('Personal'),
  estimatedMinutes: z.number().int().min(5).max(480).default(25),
  recurrence: z.enum(['none', 'daily', 'weekdays', 'weekly']).default('none'),
  goalId: z.string().optional(),
});

export const ChallengeCreateSchema = z.object({
  title: z.string().trim().min(2, 'Challenge title is required').max(100),
  description: z.string().trim().max(300).default(''),
  scope: z.enum(['daily', 'weekly', 'personal', 'custom']).default('custom'),
  category: z.string().trim().min(1).max(40).default('Consistency'),
  targetCount: z.number().int().min(1).max(100),
  xpReward: z.number().int().min(10).max(500).default(75),
});

// Structured AI Response Schemas
export const AIDailyPlanResponseSchema = z.object({
  summary: z.string(),
  conflictsOrNotes: z.array(z.string()).default([]),
  suggestedTasks: z.array(
    z.object({
      title: z.string().min(1),
      block: z.enum(['morning', 'afternoon', 'evening']),
      priority: z.enum(['low', 'medium', 'high']),
      estimatedMinutes: z.number().int().min(5).max(240),
      category: z.string().default('Focus'),
      rationale: z.string().default(''),
    }),
  ),
});

export const AIGoalBreakdownSchema = z.object({
  summary: z.string(),
  milestones: z.array(
    z.object({
      title: z.string().min(1),
      offsetDays: z.number().int().min(1).max(365),
    }),
  ),
  suggestedTasks: z.array(
    z.object({
      title: z.string().min(1),
      estimatedMinutes: z.number().int().min(5).max(180),
      block: z.enum(['morning', 'afternoon', 'evening']).default('morning'),
    }),
  ),
  suggestedHabits: z.array(
    z.object({
      name: z.string().min(1),
      frequencyType: z.enum(['daily', 'weekdays', 'weekly_target']).default('daily'),
      weeklyTarget: z.number().int().min(1).max(7).default(4),
      unit: z.string().default('minutes'),
      targetValue: z.number().positive().default(15),
    }),
  ),
  reviewCheckpoints: z.array(z.string()).default([]),
});

export const AIFoodRecognitionSchema = z.object({
  possibleFoodNames: z.array(z.string()).min(1),
  approximateIngredients: z.array(z.string()).default([]),
  generalNutritionInfo: z.string(),
  uncertaintyLevel: z.enum(['low', 'medium', 'high']).default('medium'),
  suggestedCorrections: z.array(z.string()).default([]),
});

export const AISocialFeedbackSchema = z.object({
  clarity: z.string(),
  relevance: z.string(),
  listening: z.string(),
  structure: z.string(),
  confidenceInLanguage: z.string(),
  improvements: z.array(z.string()).default([]),
  suggestedPractice: z.string(),
});

export const AIOutfitFeedbackSchema = z.object({
  colorCoordination: z.string(),
  combinations: z.string(),
  contextSuitability: z.string(),
  consistency: z.string(),
  alternatives: z.array(z.string()).default([]),
});

export const AIWeeklyReviewSchema = z.object({
  recordedAchievements: z.array(z.string()).default([]),
  consistencyPatterns: z.array(z.string()).default([]),
  potentialObstacles: z.array(z.string()).default([]),
  practicalSuggestions: z.array(z.string()).default([]),
  nextWeekPriorities: z.array(z.string()).default([]),
});

/** Latest export schema. Must stay in sync with APP_CONFIG.dbVersion / Dexie. */
export const CURRENT_EXPORT_SCHEMA_VERSION = 7;

/** Hard ceiling for a local JSON backup before it is parsed (DoS guard). */
export const MAX_LOCAL_BACKUP_BYTES = 25 * 1024 * 1024;

/** Upper bound per collection to keep validation and memory use bounded. */
export const MAX_RECORDS_PER_COLLECTION = 200_000;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Every imported collection row must be a plain object with a bounded,
 * non-empty string id. Arbitrary extra domain fields are preserved.
 */
export const EntityRecordSchema = z.custom<Record<string, unknown>>(
  (value) =>
    isPlainRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    value.id.length <= 200,
  { message: 'Each record must be an object with a non-empty string id (max 200 chars)' },
);

export const DaySessionRecordSchema = z.custom<Record<string, unknown>>(
  (value) =>
    isPlainRecord(value) &&
    typeof value.dayId === 'string' &&
    value.dayId.trim().length > 0 &&
    value.dayId.length <= 40,
  { message: 'Each day session must be an object with a non-empty dayId' },
);

export const SingleObjectRecordSchema = z.custom<Record<string, unknown>>(
  (value) =>
    isPlainRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    value.id.length <= 200,
  { message: 'Expected an object with a non-empty string id' },
);

const boundedRecords = z.array(EntityRecordSchema).max(MAX_RECORDS_PER_COLLECTION).default([]);

export const ExportPayloadSchema = z.object({
  schemaVersion: z.number().int().min(1),
  exportedAt: z
    .string()
    .refine((value) => {
      const parsed = Date.parse(value);
      return (
        Number.isFinite(parsed) &&
        parsed >= Date.UTC(2000, 0, 1) &&
        parsed <= Date.UTC(2100, 0, 1)
      );
    }, 'Export timestamp must be a valid ISO date'),
  appName: z.string().trim().min(1).max(80),
  data: z.object({
    profile: SingleObjectRecordSchema.nullable(),
    preferences: SingleObjectRecordSchema.nullable(),
    habits: boundedRecords,
    habitLogs: boundedRecords,
    goals: boundedRecords,
    milestones: boundedRecords,
    tasks: boundedRecords,
    calendarEvents: boundedRecords,
    exercises: boundedRecords,
    workoutTemplates: boundedRecords,
    workoutSessions: boundedRecords,
    meals: boundedRecords,
    focusSessions: boundedRecords,
    distractions: boundedRecords,
    focusSettings: SingleObjectRecordSchema.nullable().default(null),
    reflections: boundedRecords,
    conversations: boundedRecords,
    messages: boundedRecords,
    socialSessions: boundedRecords,
    wellnessEntries: boundedRecords,
    outfitEntries: boundedRecords,
    breathingSessions: boundedRecords,
    challenges: boundedRecords,
    userAchievements: boundedRecords,
    progressSnapshots: boundedRecords,
    xpLedger: z.array(EntityRecordSchema).max(MAX_RECORDS_PER_COLLECTION).optional(),
    daySessions: z.array(DaySessionRecordSchema).max(MAX_RECORDS_PER_COLLECTION).optional(),
    xpMeta: SingleObjectRecordSchema.nullable().optional(),
  }),
});
