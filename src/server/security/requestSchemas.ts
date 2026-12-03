import { z } from 'zod';
import { AI_CAPABILITY_REGISTRY, type AICapabilityId } from '../../domain/aiContracts';
import { CalibrationResultSchema } from '../../domain/calibrationSchemas';
import { RESOURCE_COST_LIMITS } from './policyRegistry';

/**
 * Strict Server-Side Request & Output Validation Schemas (L2 Server).
 *
 * Enforces:
 * - Strict Zod schemas on every `/api/ai/*` endpoint before contacting any upstream provider.
 * - Maximum string lengths, array lengths, nesting depth, MIME allowlists, and token bounds.
 * - Server-authoritative validation for Calibration & Plan Generation structured outputs
 *   (duplicate tempId detection, calendar date validity, time budget sanity, and bounded plan sizes).
 */

const CAPABILITY_IDS = Object.keys(AI_CAPABILITY_REGISTRY) as [AICapabilityId, ...AICapabilityId[]];

export const CapabilityIdSchema = z.enum(CAPABILITY_IDS);
export const ProviderSchema = z.enum(['gemini', 'custom']);
export const ShortTokenSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Invalid identifier token');

export const TurnIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid turn identifier');

export const ImageAttachmentSchema = z
  .object({
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    base64Data: z
      .string()
      .min(1, 'Image data cannot be empty.')
      .max(RESOURCE_COST_LIMITS.maxImageBase64Chars, 'Image exceeds the 5 MB limit.'),
  })
  .strict();

export const SaveConfigRequestSchema = z
  .object({
    provider: ProviderSchema.optional(),
    geminiApiKey: z.string().max(512).optional(),
    customBaseUrl: z.string().max(512).optional(),
    customApiKey: z.string().max(512).optional(),
    customModel: z.string().max(200).optional(),
  })
  .strict();

export const DeleteKeyRequestSchema = z
  .object({
    provider: ProviderSchema,
  })
  .strict();

export const CustomModelsRequestSchema = z
  .object({
    baseUrl: z.string().max(512).optional(),
    apiKey: z.string().max(512).optional(),
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict();

export const TestConnectionRequestSchema = z
  .object({
    provider: ProviderSchema.optional(),
    geminiApiKey: z.string().max(512).optional(),
    customBaseUrl: z.string().max(512).optional(),
    customApiKey: z.string().max(512).optional(),
    customModel: z.string().max(200).optional(),
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict();

export const DecisionRequestSchema = z
  .object({
    currentMessage: z.string().trim().min(1, 'Current message is required.').max(4_000),
    compactHistory: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          summary: z.string().max(240),
        }),
      )
      .max(8)
      .optional(),
    contextOverview: z
      .object({
        hasGoals: z.boolean().optional(),
        hasHabits: z.boolean().optional(),
        hasTasks: z.boolean().optional(),
        hasReflections: z.boolean().optional(),
        hasWorkouts: z.boolean().optional(),
        hasNutrition: z.boolean().optional(),
        focusAreas: z.array(z.string().trim().max(64)).max(8).optional(),
      })
      .optional(),
    hasAttachment: z.boolean().optional(),
    estimatedInputTokens: z.number().int().min(0).max(500_000).optional(),
  })
  .passthrough();

export const GenerateRequestSchema = z
  .object({
    capabilityId: CapabilityIdSchema.optional(),
    systemInstruction: z.string().max(RESOURCE_COST_LIMITS.maxSystemInstructionChars).optional(),
    prompt: z.string().trim().min(1, 'Prompt is required.').max(RESOURCE_COST_LIMITS.maxPromptChars),
    jsonMode: z.boolean().optional(),
    image: ImageAttachmentSchema.optional(),
    selectedModel: z.string().trim().max(200).nullable().optional(),
    routedViaFallback: z.boolean().optional(),
    estimatedInputTokens: z.number().int().min(0).max(500_000).optional(),
    requestId: ShortTokenSchema.optional(),
    attemptNumber: z.number().int().min(1).max(10).optional(),
    primaryModel: ShortTokenSchema.optional(),
    fallbackReason: ShortTokenSchema.optional(),
    idempotencyKey: ShortTokenSchema.optional(),
    turnstileToken: z.string().max(2048).optional(),
    validateStructuredOutput: z.boolean().optional(),
  })
  .strict();

export const ChatStreamRequestSchema = z
  .object({
    capabilityId: CapabilityIdSchema.optional(),
    systemInstruction: z.string().max(RESOURCE_COST_LIMITS.maxSystemInstructionChars).optional(),
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().min(1).max(RESOURCE_COST_LIMITS.maxChatTurnChars),
        }),
      )
      .min(1, 'At least one message is required.')
      .max(RESOURCE_COST_LIMITS.maxChatMessages),
    jsonMode: z.boolean().optional(),
    selectedModel: z.string().trim().max(200).nullable().optional(),
    routedViaFallback: z.boolean().optional(),
    estimatedInputTokens: z.number().int().min(0).max(500_000).optional(),
    turnId: TurnIdSchema.optional(),
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const totalChars = val.messages.reduce((sum, m) => sum + m.content.length, 0);
    if (totalChars > RESOURCE_COST_LIMITS.maxTotalChatChars) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['messages'],
        message: `Total conversation size (${totalChars} chars) exceeds maximum allowed (${RESOURCE_COST_LIMITS.maxTotalChatChars} chars).`,
      });
    }
  });

/**
 * Checks JSON nesting depth to block deeply nested DoS payloads before schema validation.
 */
export function checkJsonNestingDepth(value: unknown, maxDepth = RESOURCE_COST_LIMITS.maxJsonDepth): boolean {
  const stack: Array<{ node: unknown; depth: number }> = [{ node: value, depth: 0 }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.depth > maxDepth) return false;
    if (current.node && typeof current.node === 'object') {
      if (Array.isArray(current.node)) {
        for (let i = 0; i < current.node.length; i += 1) {
          stack.push({ node: current.node[i], depth: current.depth + 1 });
        }
      } else {
        for (const v of Object.values(current.node as Record<string, unknown>)) {
          stack.push({ node: v, depth: current.depth + 1 });
        }
      }
    }
  }
  return true;
}

/**
 * Server-authoritative Plan & Calibration output validation.
 * Checks schema validity, duplicate tempIds, broken goal references, and daily time budget bounds.
 */
export interface ServerPlanValidationResult {
  valid: boolean;
  issues: string[];
}

export function validateCalibrationPlanServerSide(rawJsonText: string): ServerPlanValidationResult {
  const trimmed = rawJsonText.trim();
  if (!trimmed || !trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    return { valid: false, issues: ['Plan output is not a raw JSON object.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { valid: false, issues: ['Plan output contains malformed JSON.'] };
  }

  const checked = CalibrationResultSchema.safeParse(parsed);
  if (!checked.success) {
    return {
      valid: false,
      issues: checked.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
    };
  }

  const data = checked.data;
  const issues: string[] = [];

  // Duplicate goal tempId check
  const seenTempIds = new Set<string>();
  for (const goal of data.goals) {
    if (seenTempIds.has(goal.tempId)) {
      issues.push(`Duplicate goal tempId "${goal.tempId}".`);
    }
    seenTempIds.add(goal.tempId);
  }

  // Referential integrity: initialPlans.relatedGoalTempId must reference a defined goal tempId
  for (const plan of data.initialPlans) {
    if (plan.relatedGoalTempId && !seenTempIds.has(plan.relatedGoalTempId)) {
      issues.push(`Plan item "${plan.title}" references unknown goal tempId "${plan.relatedGoalTempId}".`);
    }
  }

  // Realistic total daily time budget check (max 16h = 960 minutes across starter plans)
  const totalPlanMinutes = data.initialPlans.reduce((sum, p) => sum + p.estimatedMinutes, 0);
  if (totalPlanMinutes > 960) {
    issues.push(`Starter plan total duration (${totalPlanMinutes}m) exceeds realistic daily time budget (960m).`);
  }

  return { valid: issues.length === 0, issues };
}

export const DailyPlanOutputSchema = z
  .object({
    summary: z.string().trim().min(1).max(600),
    conflictsOrNotes: z.array(z.string().trim().max(240)).max(8),
    suggestedTasks: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(160),
          block: z.enum(['morning', 'afternoon', 'evening']),
          priority: z.enum(['low', 'medium', 'high']),
          estimatedMinutes: z.number().int().min(5).max(360),
          category: z.string().trim().max(60).optional(),
          rationale: z.string().trim().max(260).optional(),
        }),
      )
      .max(15),
  })
  .strict();

export function validateDailyPlanOutputServerSide(rawJsonText: string): ServerPlanValidationResult {
  const trimmed = rawJsonText.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { valid: false, issues: ['Daily plan output is not valid JSON.'] };
  }
  const checked = DailyPlanOutputSchema.safeParse(parsed);
  if (!checked.success) {
    return {
      valid: false,
      issues: checked.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
    };
  }
  const totalMinutes = checked.data.suggestedTasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);
  if (totalMinutes > 1_080) {
    return { valid: false, issues: [`Daily plan total duration (${totalMinutes}m) exceeds 18 hours.`] };
  }
  return { valid: true, issues: [] };
}
