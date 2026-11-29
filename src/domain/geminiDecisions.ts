import {
  GEMINI_DECISION_API_VERSION,
  GEMINI_DECISION_MODEL_ID,
} from '../config/aiGovernanceConfig';
import {
  AIError,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type CoachComplexityLevel,
  type CoachIntentCategory,
  type CoachModelCapabilityTier,
  type CoachResponseRequirement,
} from './aiContracts';

/**
 * Official Google Gemini Decisions API (v1beta, `gemini-decision-1`) Contract,
 * Local Pre-Flight Validation, and Response Normalization (L0 Domain).
 *
 * Official REST path: `POST /v1beta/decisions` (with `x-goog-api-key` header).
 *
 * Separation of Responsibilities:
 * - Decisions API evaluates bounded closed-ended questions (`noul`, `choice`, `score`)
 *   in a single zero-output-token forward pass.
 * - It is strictly separate from conversational generation (`generateContent` /
 *   `streamGenerateContent?alt=sse`).
 */

export const GEMINI_DECISIONS_PATH = `/${GEMINI_DECISION_API_VERSION}/decisions` as const;

export type DecisionQuestionType = 'noul' | 'choice' | 'score';

export interface DecisionTextInputBlock {
  type: 'text';
  text: string;
}

export interface DecisionMediaInputBlock {
  type: 'image' | 'audio' | 'video' | 'document';
  mime_type: string;
  data?: string;
  uri?: string;
  resolution?: 'low' | 'medium' | 'high' | 'ultra_high';
}

export type DecisionInputBlock = DecisionTextInputBlock | DecisionMediaInputBlock;
export type DecisionInput = string | DecisionInputBlock | readonly DecisionInputBlock[];

export interface DecisionNoulCriteria {
  true_description?: string;
  false_description?: string;
}

export interface DecisionNoulQuestion {
  type: 'noul';
  instructions: string;
  criteria?: DecisionNoulCriteria;
}

export interface DecisionChoiceQuestion {
  type: 'choice';
  instructions: string;
  criteria: Readonly<Record<string, string>>;
}

export interface DecisionScoreQuestion {
  type: 'score';
  instructions: string;
  criteria: readonly string[];
}

export type DecisionQuestion =
  | DecisionNoulQuestion
  | DecisionChoiceQuestion
  | DecisionScoreQuestion;

export interface GeminiDecisionsApiRequest {
  model: string;
  input: DecisionInput;
  questions: Readonly<Record<string, DecisionQuestion>>;
}

export interface DecisionNoulAnswer {
  type: 'noul';
  noul: number;
  confidence: number;
}

export interface DecisionChoiceAnswer {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface DecisionScoreAnswer {
  type: 'score';
  score: number;
  probabilities: Record<string, number>;
  legend?: Record<string, string>;
  confidence: number;
}

export type DecisionAnswer =
  | DecisionNoulAnswer
  | DecisionChoiceAnswer
  | DecisionScoreAnswer;

export interface GeminiDecisionsUsage {
  total_input_tokens?: number;
  total_output_tokens?: number;
  total_tokens?: number;
  input_tokens_by_modality?: Array<{ modality: string; tokens: number }>;
}

export interface GeminiDecisionsPromptFeedback {
  block_reason?: string;
  block_reason_message?: string;
}

export interface GeminiDecisionsApiResponse {
  answers: Record<string, DecisionAnswer>;
  usage?: GeminiDecisionsUsage;
  prompt_feedback?: GeminiDecisionsPromptFeedback;
}

const QUESTION_KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_QUESTIONS_PER_REQUEST = 1_000;
const MIN_OPTIONS_OR_LEVELS = 2;
const MAX_OPTIONS_OR_LEVELS = 255;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isUnitNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function validateInputBlock(block: unknown, indexLabel: string): void {
  if (!isPlainObject(block)) {
    throw new AIError('INVALID_INPUT', `Decisions API ${indexLabel} must be a valid content block.`, false, undefined, {
      errorOrigin: 'client',
    });
  }
  const type = block.type;
  if (type === 'text') {
    if (typeof block.text !== 'string' || block.text.trim().length === 0) {
      throw new AIError('INVALID_INPUT', `Decisions API ${indexLabel} text block cannot be empty.`, false, undefined, {
        errorOrigin: 'client',
      });
    }
    return;
  }
  if (type === 'image' || type === 'audio' || type === 'video' || type === 'document') {
    if (typeof block.mime_type !== 'string' || block.mime_type.trim().length === 0) {
      throw new AIError('INVALID_INPUT', `Decisions API ${indexLabel} requires a non-empty mime_type.`, false, undefined, {
        errorOrigin: 'client',
      });
    }
    const hasData = typeof block.data === 'string' && block.data.trim().length > 0;
    const hasUri = typeof block.uri === 'string' && block.uri.trim().length > 0;
    if (!hasData && !hasUri) {
      throw new AIError('INVALID_INPUT', `Decisions API ${indexLabel} requires inline data or uri.`, false, undefined, {
        errorOrigin: 'client',
      });
    }
    return;
  }
  throw new AIError(
    'INVALID_INPUT',
    `Decisions API ${indexLabel} has unsupported content block type "${String(type)}".`,
    false,
    undefined,
    { errorOrigin: 'client' },
  );
}

/**
 * Validates a Gemini Decisions API v1beta request payload strictly BEFORE any network call.
 * Throws `AIError('INVALID_INPUT')` on missing model, empty input, empty questions,
 * missing instructions, invalid question keys, or invalid criteria.
 */
export function validateGeminiDecisionsRequest(
  request: GeminiDecisionsApiRequest,
): GeminiDecisionsApiRequest {
  if (!isPlainObject(request)) {
    throw new AIError('INVALID_INPUT', 'Decisions API request payload must be an object.', false, undefined, {
      errorOrigin: 'client',
    });
  }

  const model = typeof request.model === 'string' ? request.model.trim() : '';
  if (!model) {
    throw new AIError('INVALID_INPUT', 'Decisions API request requires a non-empty model ID.', false, undefined, {
      errorOrigin: 'client',
    });
  }

  // Validate shared input (string, single Content block, or non-empty Content[] array)
  const { input } = request;
  if (typeof input === 'string') {
    if (input.trim().length === 0) {
      throw new AIError('INVALID_INPUT', 'Decisions API request requires a non-empty input.', false, undefined, {
        errorOrigin: 'client',
      });
    }
  } else if (Array.isArray(input)) {
    if (input.length === 0) {
      throw new AIError('INVALID_INPUT', 'Decisions API request requires at least one input block.', false, undefined, {
        errorOrigin: 'client',
      });
    }
    input.forEach((block, idx) => validateInputBlock(block, `input[${idx}]`));
  } else if (isPlainObject(input)) {
    validateInputBlock(input, 'input');
  } else {
    throw new AIError('INVALID_INPUT', 'Decisions API request requires a non-empty input.', false, undefined, {
      errorOrigin: 'client',
    });
  }

  // Validate questions map (required, non-empty plain object, 1..1,000 entries)
  if (!isPlainObject(request.questions)) {
    throw new AIError(
      'INVALID_INPUT',
      'Decisions API request must include a questions object with at least one question.',
      false,
      undefined,
      { errorOrigin: 'client' },
    );
  }

  const entries = Object.entries(request.questions);
  if (entries.length === 0) {
    throw new AIError(
      'INVALID_INPUT',
      'Decisions API request must contain at least one question.',
      false,
      undefined,
      { errorOrigin: 'client' },
    );
  }
  if (entries.length > MAX_QUESTIONS_PER_REQUEST) {
    throw new AIError(
      'INVALID_INPUT',
      `Decisions API request exceeds the maximum of ${MAX_QUESTIONS_PER_REQUEST} questions.`,
      false,
      undefined,
      { errorOrigin: 'client' },
    );
  }

  for (const [key, q] of entries) {
    if (!QUESTION_KEY_PATTERN.test(key)) {
      throw new AIError(
        'INVALID_INPUT',
        `Invalid Decisions API question key "${key}". Keys must match [A-Za-z0-9_-]{1,64}.`,
        false,
        undefined,
        { errorOrigin: 'client' },
      );
    }
    if (!isPlainObject(q)) {
      throw new AIError('INVALID_INPUT', `Decisions API question "${key}" must be an object.`, false, undefined, {
        errorOrigin: 'client',
      });
    }
    const qType = q.type;
    if (qType !== 'noul' && qType !== 'choice' && qType !== 'score') {
      throw new AIError(
        'INVALID_INPUT',
        `Decisions API question "${key}" has invalid type "${String(qType)}". Expected "noul", "choice", or "score".`,
        false,
        undefined,
        { errorOrigin: 'client' },
      );
    }
    if (typeof q.instructions !== 'string' || q.instructions.trim().length === 0) {
      throw new AIError(
        'INVALID_INPUT',
        `Decisions API question "${key}" requires non-empty instructions.`,
        false,
        undefined,
        { errorOrigin: 'client' },
      );
    }

    if (qType === 'noul') {
      if (q.criteria !== undefined) {
        if (!isPlainObject(q.criteria)) {
          throw new AIError(
            'INVALID_INPUT',
            `Decisions API noul question "${key}" criteria must be an object with true_description/false_description.`,
            false,
            undefined,
            { errorOrigin: 'client' },
          );
        }
        if (q.criteria.true_description !== undefined && typeof q.criteria.true_description !== 'string') {
          throw new AIError(
            'INVALID_INPUT',
            `Decisions API noul question "${key}" criteria.true_description must be a string.`,
            false,
            undefined,
            { errorOrigin: 'client' },
          );
        }
        if (q.criteria.false_description !== undefined && typeof q.criteria.false_description !== 'string') {
          throw new AIError(
            'INVALID_INPUT',
            `Decisions API noul question "${key}" criteria.false_description must be a string.`,
            false,
            undefined,
            { errorOrigin: 'client' },
          );
        }
      }
    } else if (qType === 'choice') {
      if (!isPlainObject(q.criteria)) {
        throw new AIError(
          'INVALID_INPUT',
          `Decisions API choice question "${key}" requires a criteria map of 2 to 255 options.`,
          false,
          undefined,
          { errorOrigin: 'client' },
        );
      }
      const optionEntries = Object.entries(q.criteria);
      if (optionEntries.length < MIN_OPTIONS_OR_LEVELS || optionEntries.length > MAX_OPTIONS_OR_LEVELS) {
        throw new AIError(
          'INVALID_INPUT',
          `Decisions API choice question "${key}" must define between ${MIN_OPTIONS_OR_LEVELS} and ${MAX_OPTIONS_OR_LEVELS} options.`,
          false,
          undefined,
          { errorOrigin: 'client' },
        );
      }
      for (const [optKey, optDesc] of optionEntries) {
        if (!optKey || optKey.length > 128 || optKey !== optKey.trim()) {
          throw new AIError(
            'INVALID_INPUT',
            `Decisions API choice question "${key}" has invalid option key "${optKey}".`,
            false,
            undefined,
            { errorOrigin: 'client' },
          );
        }
        if (typeof optDesc !== 'string') {
          throw new AIError(
            'INVALID_INPUT',
            `Decisions API choice question "${key}" option "${optKey}" description must be a string.`,
            false,
            undefined,
            { errorOrigin: 'client' },
          );
        }
      }
    } else if (qType === 'score') {
      if (!Array.isArray(q.criteria)) {
        throw new AIError(
          'INVALID_INPUT',
          `Decisions API score question "${key}" requires a criteria array of 2 to 255 non-empty level descriptions.`,
          false,
          undefined,
          { errorOrigin: 'client' },
        );
      }
      if (q.criteria.length < MIN_OPTIONS_OR_LEVELS || q.criteria.length > MAX_OPTIONS_OR_LEVELS) {
        throw new AIError(
          'INVALID_INPUT',
          `Decisions API score question "${key}" must define between ${MIN_OPTIONS_OR_LEVELS} and ${MAX_OPTIONS_OR_LEVELS} rubric levels.`,
          false,
          undefined,
          { errorOrigin: 'client' },
        );
      }
      for (let i = 0; i < q.criteria.length; i += 1) {
        if (typeof q.criteria[i] !== 'string' || q.criteria[i].trim().length === 0) {
          throw new AIError(
            'INVALID_INPUT',
            `Decisions API score question "${key}" criteria[${i}] must be a non-empty string.`,
            false,
            undefined,
            { errorOrigin: 'client' },
          );
        }
      }
    }
  }

  return {
    model,
    input,
    questions: request.questions,
  };
}

function validateProbabilityMap(raw: unknown, label: string): Record<string, number> {
  if (!isPlainObject(raw)) {
    throw new AIError('INVALID_RESPONSE', `Malformed Decision 1 probabilities for ${label}.`, true);
  }
  const entries = Object.entries(raw);
  if (entries.length === 0) {
    throw new AIError('INVALID_RESPONSE', `Empty Decision 1 probabilities for ${label}.`, true);
  }
  const out: Record<string, number> = {};
  let sum = 0;
  for (const [k, v] of entries) {
    if (!isUnitNumber(v)) {
      throw new AIError('INVALID_RESPONSE', `Invalid Decision 1 probability value for ${label}.${k}.`, true);
    }
    out[k] = v;
    sum += v;
  }
  if (sum < 0.95 || sum > 1.05) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 probabilities for ${label} do not sum to 1.`, true);
  }
  return out;
}

/**
 * Parses and strictly validates an official Gemini Decisions API `v1beta/decisions` response.
 * Preserves typed answers (`noul`, `choice`, `score`), calibrated `probabilities`, `confidence`,
 * `legend`, and `usage`. Never fabricates answers on error or blocked prompts.
 */
export function parseGeminiDecisionsResponse(
  rawResult: unknown,
  expectedQuestions: Readonly<Record<string, DecisionQuestion>>,
): GeminiDecisionsApiResponse {
  if (!isPlainObject(rawResult)) {
    throw new AIError('INVALID_RESPONSE', 'Decisions API returned an empty or malformed response.', true);
  }

  const promptFeedbackRaw = rawResult.prompt_feedback;
  if (isPlainObject(promptFeedbackRaw) && typeof promptFeedbackRaw.block_reason === 'string') {
    const reason = promptFeedbackRaw.block_reason;
    const detail =
      typeof promptFeedbackRaw.block_reason_message === 'string' && promptFeedbackRaw.block_reason_message.trim()
        ? ` ${promptFeedbackRaw.block_reason_message.trim()}`
        : '';
    throw new AIError(
      'INVALID_INPUT',
      `Decisions API blocked the input (${reason}).${detail}`,
      false,
      undefined,
      { errorOrigin: 'gemini_upstream', upstreamStatus: 400 },
    );
  }

  if (!isPlainObject(rawResult.answers)) {
    throw new AIError('INVALID_RESPONSE', 'Decisions API response did not include an answers map.', true);
  }

  const rawAnswers = rawResult.answers;
  const parsedAnswers: Record<string, DecisionAnswer> = {};

  for (const [key, question] of Object.entries(expectedQuestions)) {
    const ans = rawAnswers[key];
    if (!isPlainObject(ans)) {
      throw new AIError('INVALID_RESPONSE', `Decisions API response missing answer for "${key}".`, true);
    }

    if (question.type === 'noul') {
      if (ans.type !== 'noul' || !isUnitNumber(ans.noul) || !isUnitNumber(ans.confidence)) {
        throw new AIError('INVALID_RESPONSE', `Decisions API returned invalid noul answer for "${key}".`, true);
      }
      parsedAnswers[key] = {
        type: 'noul',
        noul: ans.noul,
        confidence: ans.confidence,
      };
    } else if (question.type === 'choice') {
      if (ans.type !== 'choice' || typeof ans.choice !== 'string' || !isUnitNumber(ans.confidence)) {
        throw new AIError('INVALID_RESPONSE', `Decisions API returned invalid choice answer for "${key}".`, true);
      }
      if (!(ans.choice in question.criteria)) {
        throw new AIError(
          'INVALID_RESPONSE',
          `Decisions API returned unrecognized choice "${ans.choice}" for "${key}".`,
          true,
        );
      }
      const probabilities = validateProbabilityMap(ans.probabilities, key);
      parsedAnswers[key] = {
        type: 'choice',
        choice: ans.choice,
        probabilities,
        confidence: ans.confidence,
      };
    } else if (question.type === 'score') {
      const maxIndex = question.criteria.length - 1;
      if (
        ans.type !== 'score' ||
        typeof ans.score !== 'number' ||
        !Number.isFinite(ans.score) ||
        ans.score < 0 ||
        ans.score > maxIndex ||
        !isUnitNumber(ans.confidence)
      ) {
        throw new AIError('INVALID_RESPONSE', `Decisions API returned invalid score answer for "${key}".`, true);
      }
      const probabilities = validateProbabilityMap(ans.probabilities, key);
      const legend: Record<string, string> | undefined = isPlainObject(ans.legend)
        ? Object.fromEntries(
            Object.entries(ans.legend).filter(([, v]) => typeof v === 'string') as Array<[string, string]>,
          )
        : undefined;
      parsedAnswers[key] = {
        type: 'score',
        score: ans.score,
        probabilities,
        ...(legend ? { legend } : {}),
        confidence: ans.confidence,
      };
    }
  }

  const rawUsage = isPlainObject(rawResult.usage) ? rawResult.usage : undefined;
  const usage: GeminiDecisionsUsage | undefined = rawUsage
    ? {
        total_input_tokens:
          typeof rawUsage.total_input_tokens === 'number' ? rawUsage.total_input_tokens : undefined,
        total_output_tokens:
          typeof rawUsage.total_output_tokens === 'number' ? rawUsage.total_output_tokens : 0,
        total_tokens: typeof rawUsage.total_tokens === 'number' ? rawUsage.total_tokens : undefined,
        input_tokens_by_modality: Array.isArray(rawUsage.input_tokens_by_modality)
          ? (rawUsage.input_tokens_by_modality as Array<{ modality: string; tokens: number }>)
          : undefined,
      }
    : undefined;

  return {
    answers: parsedAnswers,
    ...(usage ? { usage } : {}),
  };
}

/* -------------------------------------------------------------------------- */
/* Meridian AI Coach Bounded Classification Questions & Normalization         */
/* -------------------------------------------------------------------------- */

const VALID_INTENT_CATEGORIES: ReadonlySet<CoachIntentCategory> = new Set([
  'general_conversation',
  'personal_development',
  'goal_planning',
  'habit_assistance',
  'emotional_support',
  'productivity_assistance',
  'fitness_nutrition',
  'follow_up',
  'detailed_analysis',
  'other',
]);

const VALID_RESPONSE_REQUIREMENTS: ReadonlySet<CoachResponseRequirement> = new Set([
  'short_direct',
  'conversational',
  'structured_explanation',
  'detailed_reasoning',
  'multi_step_plan',
]);

const VALID_CAPABILITY_TIERS: ReadonlySet<CoachModelCapabilityTier> = new Set([
  'lite_sufficient',
  'flash_preferred',
  'strong_reasoning',
]);

export const COACH_DECISION_QUESTIONS = {
  intent: {
    type: 'choice',
    instructions: 'Classify the primary user intent for this Meridian AI Coach message.',
    criteria: {
      general_conversation: 'General check-in, casual greeting, or open-ended conversation.',
      personal_development: 'Personal growth advice, mindset, motivation, or self-reflection guidance.',
      goal_planning: 'Setting, reviewing, prioritizing, or breaking down personal goals and milestones.',
      habit_assistance: 'Building, maintaining, troubleshooting, or adjusting daily habits and streaks.',
      emotional_support: 'Processing stress, frustration, overwhelm, fatigue, or seeking calm encouragement.',
      productivity_assistance: 'Managing tasks, focus blocks, schedules, time blocking, or daily workload.',
      fitness_nutrition: 'Questions about workouts, movement, recovery, sleep, or nutrition habits.',
      follow_up: 'Short follow-up, clarification, or refinement referencing the immediately preceding coach turn.',
      detailed_analysis: 'Request for deep pattern analysis, multi-factor comparison, or comprehensive strategic planning.',
      other: 'Anything outside the above coaching categories.',
    },
  },
  complexity: {
    type: 'score',
    instructions: 'Rate the reasoning and synthesis complexity required to answer this AI Coach message accurately.',
    criteria: [
      'Simple: brief greeting, single-fact clarification, or straightforward quick answer.',
      'Standard: practical personalized coaching, habit or task guidance, or routine planning.',
      'Complex: multi-step strategic planning, deep pattern synthesis across records, or nuanced reasoning.',
    ],
  },
  response_style: {
    type: 'choice',
    instructions: 'What response format best serves the user message?',
    criteria: {
      short_direct: 'Brief, direct 1-3 sentence answer or immediate clarification.',
      conversational: 'Natural, supportive back-and-forth coaching dialogue.',
      structured_explanation: 'Organized explanation using clear sections or concise bullet points.',
      detailed_reasoning: 'Deep analytical reasoning weighing tradeoffs, patterns, and root causes.',
      multi_step_plan: 'Actionable, sequenced multi-step plan with concrete next actions.',
    },
  },
  capability_tier: {
    type: 'choice',
    instructions: 'What minimum Gemini generative model capability tier is required for a high-quality response?',
    criteria: {
      lite_sufficient: 'A fast lightweight Flash Lite model is sufficient without sacrificing quality.',
      flash_preferred: 'A balanced standard Flash model is preferred for nuanced coaching context.',
      strong_reasoning: 'A stronger Flash reasoning model is required for multi-step analysis or complex tradeoffs.',
    },
  },
  needs_history: {
    type: 'noul',
    instructions: 'Does answering this message require previous conversation history from this thread?',
    criteria: {
      true_description: 'The message references earlier turns, uses unresolved pronouns, or continues an active thread.',
      false_description: 'The message is self-contained and understandable without prior chat turns.',
    },
  },
  needs_goals_habits: {
    type: 'noul',
    instructions: 'Does answering this message benefit from the user active goals and habits?',
    criteria: {
      true_description: 'The user asks about goals, habits, streaks, routines, consistency, or personal priorities.',
      false_description: 'Active goals and habits are irrelevant to this message.',
    },
  },
  needs_records: {
    type: 'noul',
    instructions: 'Does answering this message require reviewing the user recorded tasks, reflections, workouts, or meals?',
    criteria: {
      true_description: 'The user asks about today tasks, reflections, energy levels, workouts, nutrition logs, or recent records.',
      false_description: 'Detailed Meridian activity records are unnecessary for this message.',
    },
  },
  needs_retrieval: {
    type: 'noul',
    instructions: 'Does this message require broader multi-week context or additional historical retrieval across records?',
    criteria: {
      true_description: 'The user asks for longitudinal trends, multi-week comparisons, or broad historical synthesis.',
      false_description: 'Recent or current summary context is sufficient.',
    },
  },
} as const satisfies Record<string, DecisionQuestion>;

/**
 * Builds and pre-flight validates the official `v1beta/decisions` request payload
 * for classifying a Meridian AI Coach turn.
 */
export function buildCoachDecisionRequest(
  request: AICoachClassificationRequest,
): { payload: GeminiDecisionsApiRequest; serializedInput: string } {
  const currentMessage = (request.currentMessage ?? '').trim().slice(0, 1_500);
  if (!currentMessage) {
    throw new AIError('INVALID_INPUT', 'A non-empty message is required for Decision 1 classification.', false, undefined, {
      errorOrigin: 'client',
    });
  }

  const compactPayload = {
    currentMessage,
    compactHistory: (request.compactHistory ?? []).slice(-6).map((t) => ({
      role: t.role,
      summary: t.summary.slice(0, 200),
    })),
    contextOverview: request.contextOverview,
    hasAttachment: Boolean(request.hasAttachment),
  };

  const serializedInput = JSON.stringify(compactPayload);
  const payload = validateGeminiDecisionsRequest({
    model: GEMINI_DECISION_MODEL_ID,
    input: [
      { type: 'text', text: 'Classify this Meridian AI Coach turn.\n' },
      { type: 'text', text: serializedInput },
    ],
    questions: COACH_DECISION_QUESTIONS,
  });

  return { payload, serializedInput };
}

export function validateAndNormalizeDecisionResponse(
  rawResult: unknown,
  estimatedInputTokens: number,
  latencyMs: number,
): AICoachClassificationResult {
  const parsed = parseGeminiDecisionsResponse(rawResult, COACH_DECISION_QUESTIONS);
  const answers = parsed.answers;

  const intent = answers.intent as DecisionChoiceAnswer;
  const complexity = answers.complexity as DecisionScoreAnswer;
  const responseStyle = answers.response_style as DecisionChoiceAnswer;
  const capabilityTier = answers.capability_tier as DecisionChoiceAnswer;
  const needsHistory = answers.needs_history as DecisionNoulAnswer;
  const needsGoalsAndHabits = answers.needs_goals_habits as DecisionNoulAnswer;
  const needsMeridianRecords = answers.needs_records as DecisionNoulAnswer;
  const needsAdditionalRetrieval = answers.needs_retrieval as DecisionNoulAnswer;

  if (!VALID_INTENT_CATEGORIES.has(intent.choice as CoachIntentCategory)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned unrecognized intent "${intent.choice}".`, true);
  }
  if (!VALID_RESPONSE_REQUIREMENTS.has(responseStyle.choice as CoachResponseRequirement)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned unrecognized response_style "${responseStyle.choice}".`, true);
  }
  if (!VALID_CAPABILITY_TIERS.has(capabilityTier.choice as CoachModelCapabilityTier)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned unrecognized capability_tier "${capabilityTier.choice}".`, true);
  }

  const topIndex = Object.entries(complexity.probabilities).sort(([, a], [, b]) => b - a)[0]?.[0];
  let level: CoachComplexityLevel = 'standard';
  if (complexity.score < 0.65 || (topIndex === '0' && complexity.score <= 0.75)) {
    level = 'simple';
  } else if (complexity.score >= 1.45 || (topIndex === '2' && complexity.score >= 1.25)) {
    level = 'complex';
  }

  const rawRecord = rawResult as {
    usageMetadata?: { promptTokenCount?: number };
    usage?: { total_input_tokens?: number };
  };
  const actualInputTokensRaw =
    rawRecord.usage?.total_input_tokens ?? rawRecord.usageMetadata?.promptTokenCount;
  const actualInputTokens =
    typeof actualInputTokensRaw === 'number' && Number.isFinite(actualInputTokensRaw) && actualInputTokensRaw >= 0
      ? actualInputTokensRaw
      : undefined;

  return {
    modelId: GEMINI_DECISION_MODEL_ID,
    latencyMs: Math.max(0, Math.round(latencyMs)),
    intent: {
      category: intent.choice as CoachIntentCategory,
      confidence: intent.confidence,
      probabilities: intent.probabilities,
    },
    complexity: {
      level,
      score: complexity.score,
      confidence: complexity.confidence,
      probabilities: complexity.probabilities,
    },
    responseRequirement: {
      style: responseStyle.choice as CoachResponseRequirement,
      confidence: responseStyle.confidence,
      probabilities: responseStyle.probabilities,
    },
    modelCapability: {
      tier: capabilityTier.choice as CoachModelCapabilityTier,
      confidence: capabilityTier.confidence,
      probabilities: capabilityTier.probabilities,
    },
    contextRequirements: {
      needsHistory: {
        value: needsHistory.noul >= 0.5,
        probability: needsHistory.noul,
        confidence: needsHistory.confidence,
      },
      needsGoalsAndHabits: {
        value: needsGoalsAndHabits.noul >= 0.5,
        probability: needsGoalsAndHabits.noul,
        confidence: needsGoalsAndHabits.confidence,
      },
      needsMeridianRecords: {
        value: needsMeridianRecords.noul >= 0.5,
        probability: needsMeridianRecords.noul,
        confidence: needsMeridianRecords.confidence,
      },
      needsAdditionalRetrieval: {
        value: needsAdditionalRetrieval.noul >= 0.5,
        probability: needsAdditionalRetrieval.noul,
        confidence: needsAdditionalRetrieval.confidence,
      },
    },
    usage: {
      estimatedInputTokens,
      actualInputTokens,
      totalOutputTokens: 0,
    },
  };
}
