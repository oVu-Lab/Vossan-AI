import { z } from 'zod';
import {
  MeridianOptionalModuleSchema,
  parseStrictJsonWithSchema,
  SafeShortText,
  TIME_HHMM_REGEX,
  ValidDateStringSchema,
  type StrictJsonValidationResult,
} from './calibrationSchemas';

/**
 * Versioned Structured AI Coach Action Schema & Centralized Action Registry (L0 Domain).
 *
 * Directly extends the AI Personal Calibration strict-output architecture:
 * - Reuses `ValidDateStringSchema`, `TIME_HHMM_REGEX`, `SafeShortText`,
 *   `MeridianOptionalModuleSchema`, and `parseStrictJsonWithSchema`.
 * - Strictly allows ONLY registered, typed workspace operations backed by real
 *   Meridian repository/application operations.
 * - Rejects arbitrary DB operations, executable strings, unknown action types,
 *   extra keys (`.strict()`), and invalid field ranges.
 */

export const COACH_ACTION_SCHEMA_VERSION = '1.0' as const;

const RecordIdSchema = z
  .string()
  .trim()
  .min(1, 'Record ID is required')
  .max(120)
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Record ID contains unsupported characters');

const OptionalShortText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      (val) => !/<script\b|javascript:/i.test(val),
      'Text must not contain executable markup',
    );

const SafeTimeSchema = z.string().regex(TIME_HHMM_REGEX, 'Time must use HH:mm format');

const SafeResponseTextSchema = z
  .string()
  .trim()
  .min(1, 'Response text cannot be empty')
  .max(6_000)
  .refine(
    (val) => !/<script\b|javascript:/i.test(val),
    'Response must not contain executable markup',
  );

/* -------------------------------------------------------------------------- */
/* Individual Action Payload Schemas (15 Supported Operations)                */
/* -------------------------------------------------------------------------- */

// --- Goals ---
export const CreateGoalPayloadSchema = z
  .object({
    title: SafeShortText(140),
    description: OptionalShortText(450).optional(),
    category: SafeShortText(60).default('Personal'),
    horizon: z.enum(['short', 'medium', 'long']).default('short'),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
    targetDate: ValidDateStringSchema.nullable().optional(),
    notes: OptionalShortText(600).optional(),
    milestones: z
      .array(
        z
          .object({
            title: SafeShortText(140),
            dueDate: ValidDateStringSchema.nullable().optional(),
          })
          .strict(),
      )
      .max(5)
      .optional(),
  })
  .strict();

export const UpdateGoalPayloadSchema = z
  .object({
    goalId: RecordIdSchema,
    title: SafeShortText(140).optional(),
    description: OptionalShortText(450).optional(),
    category: SafeShortText(60).optional(),
    horizon: z.enum(['short', 'medium', 'long']).optional(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
    status: z.enum(['active', 'completed', 'paused']).optional(),
    targetDate: ValidDateStringSchema.optional(),
    notes: OptionalShortText(600).optional(),
  })
  .strict()
  .refine(
    (p) =>
      p.title !== undefined ||
      p.description !== undefined ||
      p.category !== undefined ||
      p.horizon !== undefined ||
      p.priority !== undefined ||
      p.status !== undefined ||
      p.targetDate !== undefined ||
      p.notes !== undefined,
    { message: 'update_goal requires at least one field to update' },
  );

export const DeleteGoalPayloadSchema = z
  .object({
    goalId: RecordIdSchema,
    reason: OptionalShortText(240).optional(),
  })
  .strict();

export const CreateMilestonePayloadSchema = z
  .object({
    goalId: RecordIdSchema,
    title: SafeShortText(140),
    dueDate: ValidDateStringSchema.nullable().optional(),
  })
  .strict();

export const UpdateMilestonePayloadSchema = z
  .object({
    milestoneId: RecordIdSchema,
    goalId: RecordIdSchema.optional(),
    title: SafeShortText(140).optional(),
    completed: z.boolean().optional(),
    dueDate: ValidDateStringSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (p) => p.title !== undefined || p.completed !== undefined || p.dueDate !== undefined,
    { message: 'update_milestone requires at least one field to update' },
  );

// --- Habits ---
export const CreateHabitPayloadSchema = z
  .object({
    title: SafeShortText(100),
    description: OptionalShortText(280).optional(),
    category: SafeShortText(60).default('Personal Growth'),
    frequencyType: z.enum(['daily', 'weekdays', 'weekly_target']).default('daily'),
    selectedWeekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    weeklyTarget: z.number().int().min(1).max(7).optional(),
    targetValue: z.number().positive().max(1_000).default(1),
    unit: SafeShortText(40).default('session'),
    preferredTime: SafeTimeSchema.nullable().optional(),
    notes: OptionalShortText(400).optional(),
  })
  .strict();

export const UpdateHabitPayloadSchema = z
  .object({
    habitId: RecordIdSchema,
    title: SafeShortText(100).optional(),
    description: OptionalShortText(280).optional(),
    category: SafeShortText(60).optional(),
    targetValue: z.number().positive().max(1_000).optional(),
    unit: SafeShortText(40).optional(),
    paused: z.boolean().optional(),
    notes: OptionalShortText(400).optional(),
  })
  .strict()
  .refine(
    (p) =>
      p.title !== undefined ||
      p.description !== undefined ||
      p.category !== undefined ||
      p.targetValue !== undefined ||
      p.unit !== undefined ||
      p.paused !== undefined ||
      p.notes !== undefined,
    { message: 'update_habit requires at least one field to update' },
  );

export const ArchiveHabitPayloadSchema = z
  .object({
    habitId: RecordIdSchema,
    archived: z.boolean().default(true),
    reason: OptionalShortText(240).optional(),
  })
  .strict();

export const UpdateHabitSchedulePayloadSchema = z
  .object({
    habitId: RecordIdSchema,
    frequencyType: z.enum(['daily', 'weekdays', 'weekly_target']),
    selectedWeekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    weeklyTarget: z.number().int().min(1).max(7).optional(),
    preferredTime: SafeTimeSchema.nullable().optional(),
  })
  .strict();

// --- Plans (Meridian Planner Tasks) ---
export const CreatePlanPayloadSchema = z
  .object({
    title: SafeShortText(160),
    notes: OptionalShortText(400).optional(),
    date: ValidDateStringSchema.optional(),
    block: z.enum(['morning', 'afternoon', 'evening']).default('morning'),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
    category: SafeShortText(60).default('Personal'),
    estimatedMinutes: z.number().int().min(5).max(240).default(25),
    recurrence: z.enum(['none', 'daily', 'weekdays', 'weekly']).default('none'),
    goalId: RecordIdSchema.nullable().optional(),
  })
  .strict();

export const UpdatePlanPayloadSchema = z
  .object({
    planId: RecordIdSchema,
    title: SafeShortText(160).optional(),
    notes: OptionalShortText(400).optional(),
    block: z.enum(['morning', 'afternoon', 'evening']).optional(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
    category: SafeShortText(60).optional(),
    estimatedMinutes: z.number().int().min(5).max(240).optional(),
    recurrence: z.enum(['none', 'daily', 'weekdays', 'weekly']).optional(),
    goalId: RecordIdSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (p) =>
      p.title !== undefined ||
      p.notes !== undefined ||
      p.block !== undefined ||
      p.priority !== undefined ||
      p.category !== undefined ||
      p.estimatedMinutes !== undefined ||
      p.recurrence !== undefined ||
      p.goalId !== undefined,
    { message: 'update_plan requires at least one field to update' },
  );

export const ReschedulePlanPayloadSchema = z
  .object({
    planId: RecordIdSchema,
    date: ValidDateStringSchema,
    block: z.enum(['morning', 'afternoon', 'evening']).optional(),
  })
  .strict();

export const CompletePlanItemPayloadSchema = z
  .object({
    planId: RecordIdSchema,
    completed: z.boolean().default(true),
  })
  .strict();

// --- Focus ---
export const UpdateFocusSettingsPayloadSchema = z
  .object({
    preferredSessionMinutes: z.number().int().min(10).max(90).optional(),
    breakMinutes: z.number().int().min(3).max(30).optional(),
    dailyGoalMinutes: z.number().int().min(15).max(360).optional(),
    distractingSites: z.array(SafeShortText(80)).max(8).optional(),
    focusRoutineSteps: z.array(SafeShortText(160)).max(5).optional(),
    usageBoundaryNote: OptionalShortText(280).optional(),
  })
  .strict()
  .refine(
    (p) =>
      p.preferredSessionMinutes !== undefined ||
      p.breakMinutes !== undefined ||
      p.dailyGoalMinutes !== undefined ||
      p.distractingSites !== undefined ||
      p.focusRoutineSteps !== undefined ||
      p.usageBoundaryNote !== undefined,
    { message: 'update_focus_settings requires at least one setting to update' },
  );

// --- Profile & Confirmed Preferences ---
export const UpdateConfirmedPreferencesPayloadSchema = z
  .object({
    displayName: SafeShortText(60).optional(),
    bio: OptionalShortText(240).optional(),
    focusAreas: z.array(SafeShortText(60)).max(6).optional(),
    coachingTone: z.enum(['direct', 'warm', 'analytical']).optional(),
    enabledModules: z.array(MeridianOptionalModuleSchema).max(8).optional(),
  })
  .strict()
  .refine(
    (p) =>
      p.displayName !== undefined ||
      p.bio !== undefined ||
      p.focusAreas !== undefined ||
      p.coachingTone !== undefined ||
      p.enabledModules !== undefined,
    { message: 'update_confirmed_preferences requires at least one preference to update' },
  );

/* -------------------------------------------------------------------------- */
/* Discriminated Action Union & Envelope Schema                               */
/* -------------------------------------------------------------------------- */

const ActionMetaFields = {
  actionId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  summary: OptionalShortText(200).optional(),
  requiresConfirmation: z.boolean().default(true),
};

export const CoachActionItemSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create_goal'), payload: CreateGoalPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_goal'), payload: UpdateGoalPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('delete_goal'), payload: DeleteGoalPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('create_milestone'), payload: CreateMilestonePayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_milestone'), payload: UpdateMilestonePayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('create_habit'), payload: CreateHabitPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_habit'), payload: UpdateHabitPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('archive_habit'), payload: ArchiveHabitPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_habit_schedule'), payload: UpdateHabitSchedulePayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('create_plan'), payload: CreatePlanPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_plan'), payload: UpdatePlanPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('reschedule_plan'), payload: ReschedulePlanPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('complete_plan_item'), payload: CompletePlanItemPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_focus_settings'), payload: UpdateFocusSettingsPayloadSchema, ...ActionMetaFields }).strict(),
  z.object({ type: z.literal('update_confirmed_preferences'), payload: UpdateConfirmedPreferencesPayloadSchema, ...ActionMetaFields }).strict(),
]);

export const CoachActionEnvelopeSchema = z
  .object({
    schemaVersion: z.literal(COACH_ACTION_SCHEMA_VERSION),
    response: z
      .object({
        text: SafeResponseTextSchema,
        followUpPrompts: z.array(SafeShortText(120)).max(3).optional(),
      })
      .strict(),
    actions: z.array(CoachActionItemSchema).max(8),
  })
  .strict();

export type CoachActionItem = z.infer<typeof CoachActionItemSchema>;
export type CoachActionType = CoachActionItem['type'];
export type CoachActionEnvelope = z.infer<typeof CoachActionEnvelopeSchema>;
export type CoachActionDomain = 'goals' | 'habits' | 'plans' | 'focus' | 'profile';
export type CoachActionRiskLevel = 'standard' | 'destructive';

/* -------------------------------------------------------------------------- */
/* Centralized Action Registry                                                */
/* -------------------------------------------------------------------------- */

export interface CoachActionRegistryEntry {
  readonly type: CoachActionType;
  readonly domain: CoachActionDomain;
  readonly label: string;
  readonly riskLevel: CoachActionRiskLevel;
  readonly requiresConfirmation: true;
  readonly repositoryOperation: string;
  readonly payloadSchema: z.ZodTypeAny;
}

export const COACH_ACTION_REGISTRY: Readonly<Record<CoachActionType, CoachActionRegistryEntry>> = {
  create_goal: {
    type: 'create_goal',
    domain: 'goals',
    label: 'Create Goal',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertGoal (+ repository.upsertMilestone)',
    payloadSchema: CreateGoalPayloadSchema,
  },
  update_goal: {
    type: 'update_goal',
    domain: 'goals',
    label: 'Update Goal',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertGoal',
    payloadSchema: UpdateGoalPayloadSchema,
  },
  delete_goal: {
    type: 'delete_goal',
    domain: 'goals',
    label: 'Delete Goal',
    riskLevel: 'destructive',
    requiresConfirmation: true,
    repositoryOperation: 'repository.deleteGoal (transactional with milestones)',
    payloadSchema: DeleteGoalPayloadSchema,
  },
  create_milestone: {
    type: 'create_milestone',
    domain: 'goals',
    label: 'Add Milestone',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertMilestone',
    payloadSchema: CreateMilestonePayloadSchema,
  },
  update_milestone: {
    type: 'update_milestone',
    domain: 'goals',
    label: 'Update Milestone',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertMilestone',
    payloadSchema: UpdateMilestonePayloadSchema,
  },
  create_habit: {
    type: 'create_habit',
    domain: 'habits',
    label: 'Create Habit',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertHabit',
    payloadSchema: CreateHabitPayloadSchema,
  },
  update_habit: {
    type: 'update_habit',
    domain: 'habits',
    label: 'Update Habit',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertHabit',
    payloadSchema: UpdateHabitPayloadSchema,
  },
  archive_habit: {
    type: 'archive_habit',
    domain: 'habits',
    label: 'Archive Habit',
    riskLevel: 'destructive',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertHabit (archived=true)',
    payloadSchema: ArchiveHabitPayloadSchema,
  },
  update_habit_schedule: {
    type: 'update_habit_schedule',
    domain: 'habits',
    label: 'Update Habit Schedule',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertHabit',
    payloadSchema: UpdateHabitSchedulePayloadSchema,
  },
  create_plan: {
    type: 'create_plan',
    domain: 'plans',
    label: 'Create Plan Item',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertTask',
    payloadSchema: CreatePlanPayloadSchema,
  },
  update_plan: {
    type: 'update_plan',
    domain: 'plans',
    label: 'Update Plan Item',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertTask',
    payloadSchema: UpdatePlanPayloadSchema,
  },
  reschedule_plan: {
    type: 'reschedule_plan',
    domain: 'plans',
    label: 'Reschedule Plan Item',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertTask',
    payloadSchema: ReschedulePlanPayloadSchema,
  },
  complete_plan_item: {
    type: 'complete_plan_item',
    domain: 'plans',
    label: 'Complete Plan Item',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.upsertTask',
    payloadSchema: CompletePlanItemPayloadSchema,
  },
  update_focus_settings: {
    type: 'update_focus_settings',
    domain: 'focus',
    label: 'Update Focus Settings',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.saveFocusSettings',
    payloadSchema: UpdateFocusSettingsPayloadSchema,
  },
  update_confirmed_preferences: {
    type: 'update_confirmed_preferences',
    domain: 'profile',
    label: 'Update Preferences',
    riskLevel: 'standard',
    requiresConfirmation: true,
    repositoryOperation: 'repository.saveProfile / repository.savePreferences',
    payloadSchema: UpdateConfirmedPreferencesPayloadSchema,
  },
};

export const SUPPORTED_COACH_ACTION_TYPES = Object.keys(COACH_ACTION_REGISTRY) as CoachActionType[];

export function isSupportedCoachActionType(value: string): value is CoachActionType {
  return Object.prototype.hasOwnProperty.call(COACH_ACTION_REGISTRY, value);
}

/**
 * Strictly parses and validates an AI Coach structured action response by reusing
 * the exact same `parseStrictJsonWithSchema` utility created for AI Personal Calibration.
 */
export function parseCoachActionEnvelopeStrict(
  rawText: string,
): StrictJsonValidationResult<CoachActionEnvelope> {
  return parseStrictJsonWithSchema(rawText, CoachActionEnvelopeSchema);
}

/**
 * Produces a concise, human-readable summary for a validated action proposal when the
 * model omitted `summary`, ensuring raw JSON is never exposed in the UI.
 */
export function describeCoachAction(action: CoachActionItem): string {
  if (action.summary?.trim()) return action.summary.trim();

  switch (action.type) {
    case 'create_goal':
      return `Create ${action.payload.horizon}-term goal "${action.payload.title}" (${action.payload.category})`;
    case 'update_goal':
      return `Update goal (${action.payload.goalId})${action.payload.title ? ` to "${action.payload.title}"` : ''}`;
    case 'delete_goal':
      return `Permanently delete goal (${action.payload.goalId}) and its milestones`;
    case 'create_milestone':
      return `Add milestone "${action.payload.title}" to goal (${action.payload.goalId})`;
    case 'update_milestone':
      return `Update milestone (${action.payload.milestoneId})`;
    case 'create_habit':
      return `Create ${action.payload.frequencyType.replace('_', ' ')} habit "${action.payload.title}" (${action.payload.targetValue} ${action.payload.unit})`;
    case 'update_habit':
      return `Update habit (${action.payload.habitId})`;
    case 'archive_habit':
      return `${action.payload.archived ? 'Archive' : 'Restore'} habit (${action.payload.habitId})`;
    case 'update_habit_schedule':
      return `Change schedule for habit (${action.payload.habitId}) to ${action.payload.frequencyType.replace('_', ' ')}`;
    case 'create_plan':
      return `Add ${action.payload.block} plan "${action.payload.title}" (${action.payload.estimatedMinutes}m)`;
    case 'update_plan':
      return `Update plan item (${action.payload.planId})`;
    case 'reschedule_plan':
      return `Reschedule plan item (${action.payload.planId}) to ${action.payload.date}${action.payload.block ? ` (${action.payload.block})` : ''}`;
    case 'complete_plan_item':
      return `Mark plan item (${action.payload.planId}) as ${action.payload.completed ? 'completed' : 'incomplete'}`;
    case 'update_focus_settings':
      return 'Update Focus session & boundary settings';
    case 'update_confirmed_preferences':
      return 'Update confirmed profile & coaching preferences';
  }
}
