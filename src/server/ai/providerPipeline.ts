import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  AI_GOVERNANCE_CONFIG,
  GEMINI_DECISION_API_VERSION,
  GEMINI_DECISION_MODEL_ID,
} from '../../config/aiGovernanceConfig';
import {
  AIError,
  validateGeminiApiKeyFormat,
  type AICapabilityId,
  type AIChatTurn,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type AIErrorCode,
  type AIErrorOrigin,
  type AIHealthStatus,
  type AIImageAttachment,
  type AIResponse,
  type AIUsageMetadata,
  type CoachComplexityLevel,
  type CoachIntentCategory,
  type CoachModelCapabilityTier,
  type CoachResponseRequirement,
  type CustomDiscoveredModel,
  type CustomModelDiscoveryResult,
} from '../../domain/aiContracts';
import { estimateInputTokens } from '../../domain/aiRouting';
import { redactSecrets, type ServerAISessionState } from './credentialVault';
import {
  CustomProviderLimiter,
  GeminiQuotaManager,
} from './quotaManager';
import { assertSafeCustomBaseUrl, buildCustomProviderEndpoint } from './urlValidator';

/**
 * Minimal Server-Side AI Proxy & Final Safety Boundary (Server-Only).
 *
 * Local-First Architecture:
 * - Normal model routing, weighted multi-generation load balancing, and fallback selection
 *   happen locally in the client (`LocalAIRoutingService`).
 * - This proxy is responsible strictly for:
 *   1. Protecting API credentials (never returning secrets to the browser).
 *   2. Validating request payloads and enforcing the enabled Gemini model allowlist.
 *   3. Enforcing independent per-model server-side final safety limits (for shared keys,
 *      multiple devices, or cleared browser storage).
 *   4. Forwarding directly to the locally selected model without silently overriding it.
 *   5. Returning normalized responses, exact `usage` metadata, and structured error codes
 *      so the client updates local quota/health state cleanly.
 */

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 7_500_000;

function parseRetryAfterHeader(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs) && dateMs > Date.now()) {
    return dateMs - Date.now();
  }
  return undefined;
}

function extractGeminiRetryDelayMs(err: unknown): number | undefined {
  const raw = err instanceof Error ? err.message : String(err);
  const match = raw.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  if (match && match[1]) {
    const secs = Number.parseFloat(match[1]);
    if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
  }
  return undefined;
}

function isDailyQuotaErrorText(raw: string): boolean {
  return /per\s*day|daily|GenerateRequestsPerDay|RPD/i.test(raw);
}

export type { AIErrorOrigin };

export interface NormalizedHttpError {
  status: number;
  code: AIErrorCode;
  message: string;
  retryable: boolean;
  retryAfterMs?: number;
  errorOrigin: AIErrorOrigin;
  upstreamStatus?: number;
}

function extractUpstreamHttpStatus(raw: string): number | undefined {
  const match = raw.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  if (!match) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function normalizeProviderError(
  err: unknown,
  provider: 'gemini' | 'custom',
  activeSecrets: Array<string | undefined | null> = [],
): NormalizedHttpError {
  const upstreamOrigin: AIErrorOrigin = provider === 'gemini' ? 'gemini_upstream' : 'custom_upstream';

  if (err instanceof AIError) {
    const statusMap: Record<AIErrorCode, number> = {
      OFFLINE: 503,
      UNCONFIGURED: 412,
      AUTH_ERROR: 401,
      RATE_LIMITED: 429,
      QUOTA_EXHAUSTED: 429,
      MODEL_UNAVAILABLE: 404,
      CAPABILITY_UNSUPPORTED: 400,
      INVALID_ENDPOINT: 400,
      SERVICE_UNAVAILABLE: 503,
      TIMEOUT: 504,
      CANCELLED: 499,
      INVALID_RESPONSE: 502,
      INVALID_INPUT: 400,
      AI_ERROR: 500,
    };
    const isServerLocal =
      err.code === 'UNCONFIGURED' ||
      err.code === 'INVALID_INPUT' ||
      err.code === 'INVALID_ENDPOINT' ||
      err.code === 'CAPABILITY_UNSUPPORTED' ||
      err.code === 'OFFLINE';
    const errorOrigin: AIErrorOrigin =
      err.errorOrigin ??
      (err.code === 'CANCELLED' ? 'client' : isServerLocal ? 'meridian_server' : upstreamOrigin);
    return {
      status: statusMap[err.code] ?? 500,
      code: err.code,
      message: redactSecrets(err.message, activeSecrets),
      retryable: err.retryable,
      retryAfterMs: err.retryAfterMs,
      errorOrigin,
      ...(err.upstreamStatus !== undefined ? { upstreamStatus: err.upstreamStatus } : {}),
    };
  }

  const raw = redactSecrets(err instanceof Error ? err.message : String(err), activeSecrets);
  const errName = err instanceof Error ? err.name : '';
  const providerLabel = provider === 'gemini' ? 'Gemini' : 'custom AI provider';
  const upstreamStatus = extractUpstreamHttpStatus(raw);

  if (
    /API_KEY_INVALID|API_KEY_EXPIRED|API key not valid|API key expired|API key not found|UNAUTHENTICATED|PERMISSION_DENIED|invalid_api_key|Incorrect API key|Unauthorized|401|403/i.test(
      raw,
    )
  ) {
    const status = upstreamStatus === 403 || /PERMISSION_DENIED/i.test(raw) ? 403 : 401;
    return {
      status,
      code: 'AUTH_ERROR',
      message: `Authentication failed for ${providerLabel}. Please verify your API key in AI Setup.`,
      retryable: false,
      errorOrigin: upstreamOrigin,
      upstreamStatus: upstreamStatus ?? status,
    };
  }
  if (/RESOURCE_EXHAUSTED|429|rate.?limit|quota/i.test(raw)) {
    const daily = isDailyQuotaErrorText(raw);
    return {
      status: 429,
      code: daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
      message: daily
        ? `${providerLabel} daily quota has been reached. Please try again after the daily reset.`
        : `${providerLabel} rate limit reached. Please wait a moment before trying again.`,
      retryable: !daily,
      errorOrigin: upstreamOrigin,
      upstreamStatus: upstreamStatus ?? 429,
    };
  }
  if (/NOT_FOUND|model_not_found|does not exist|404/i.test(raw)) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      message: `The requested ${providerLabel} model is unavailable or not supported by this key.`,
      retryable: false,
      errorOrigin: upstreamOrigin,
      upstreamStatus: upstreamStatus ?? 404,
    };
  }
  if (
    errName === 'TimeoutError' ||
    errName === 'AbortError' ||
    upstreamStatus === 408 ||
    upstreamStatus === 504 ||
    /timeout|timed out|ETIMEDOUT|DEADLINE_EXCEEDED|GATEWAY_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|UND_ERR_CONNECT_TIMEOUT|AbortError/i.test(
      raw,
    )
  ) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: `${providerLabel} took too long to respond. Please try again.`,
      retryable: true,
      errorOrigin: upstreamOrigin,
      upstreamStatus: upstreamStatus ?? 504,
    };
  }
  if (
    upstreamStatus === 500 ||
    upstreamStatus === 502 ||
    upstreamStatus === 503 ||
    /500|502|503|UNAVAILABLE|overloaded|INTERNAL|BAD_GATEWAY/i.test(raw)
  ) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: `${providerLabel} is temporarily busy or unreachable. Please try again shortly.`,
      retryable: true,
      errorOrigin: upstreamOrigin,
      upstreamStatus: upstreamStatus ?? 503,
    };
  }
  if (
    upstreamStatus === 400 ||
    /INVALID_ARGUMENT|FAILED_PRECONDITION/i.test(raw)
  ) {
    const capabilityUnsupported = /response_mime_type|json|schema|thinking|modality|unsupported|not supported/i.test(
      raw,
    );
    return {
      status: 400,
      code: capabilityUnsupported ? 'CAPABILITY_UNSUPPORTED' : 'INVALID_INPUT',
      message: capabilityUnsupported
        ? `The requested ${providerLabel} model does not support the required output format or capability.`
        : `The ${providerLabel} request was rejected as invalid. Please check your configuration and try again.`,
      retryable: false,
      errorOrigin: upstreamOrigin,
      upstreamStatus: upstreamStatus ?? 400,
    };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|UND_ERR_|socket hang up|network/i.test(raw)) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: `Unable to reach ${providerLabel} over the network. Check network connectivity and try again.`,
      retryable: true,
      errorOrigin: upstreamOrigin,
      upstreamStatus,
    };
  }

  return {
    status: upstreamStatus && upstreamStatus >= 400 ? upstreamStatus : 500,
    code: 'AI_ERROR',
    message: `Unable to complete the ${providerLabel} request right now. Please try again.`,
    retryable: true,
    errorOrigin: upstreamOrigin,
    upstreamStatus,
  };
}

export interface GeminiStreamChunkLike {
  text?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export interface GeminiClientLike {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<{
      text?: string;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    }>;
    generateContentStream: (
      params: Record<string, unknown>,
    ) => Promise<AsyncIterable<GeminiStreamChunkLike>>;
  };
}

export interface StreamTimeoutsConfig {
  pingTimeoutMs?: number;
  firstEventTimeoutMs: number;
  totalTimeoutMs: number;
}

export type StreamErrorCategory =
  | 'auth'
  | 'network'
  | 'timeout'
  | 'rate_limit'
  | 'provider_error'
  | 'cancelled';

export function classifyUpstreamErrorCategory(code: AIErrorCode, rawMessage = ''): StreamErrorCategory {
  if (code === 'CANCELLED') return 'cancelled';
  if (code === 'AUTH_ERROR') return 'auth';
  if (code === 'TIMEOUT') return 'timeout';
  if (code === 'RATE_LIMITED' || code === 'QUOTA_EXHAUSTED') return 'rate_limit';
  if (
    code === 'SERVICE_UNAVAILABLE' &&
    /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|UND_ERR_|socket hang up|network|Unable to reach/i.test(
      rawMessage,
    )
  ) {
    return 'network';
  }
  return 'provider_error';
}

export interface StreamLifecycleCallbacks {
  onUpstreamPingStart?: (info: { provider: 'gemini'; pingModel: string; targetModel: string }) => void;
  onUpstreamPingSuccess?: (info: {
    provider: 'gemini';
    pingModel: string;
    targetModel: string;
    pingLatencyMs: number;
  }) => void;
  onUpstreamPingFailure?: (info: {
    provider: 'gemini';
    pingModel: string;
    targetModel: string;
    pingLatencyMs: number;
    errorCode: AIErrorCode;
    errorCategory: StreamErrorCategory;
    status: number;
  }) => void;
  onUpstreamStart?: (info: { provider: 'gemini' | 'custom'; model: string }) => void;
  onUpstreamFirstEvent?: (info: {
    provider: 'gemini' | 'custom';
    model: string;
    elapsedMs: number;
  }) => void;
  onUpstreamComplete?: (info: {
    provider: 'gemini' | 'custom';
    model: string;
    elapsedMs: number;
    chunkCount: number;
    totalChars: number;
  }) => void;
}

function createGeminiClient(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as GeminiClientLike;
}

function parsePositiveIntEnv(name: string): number | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function resolveStreamTimeouts(
  overrides?: Partial<StreamTimeoutsConfig>,
): Required<StreamTimeoutsConfig> {
  const defaultPing =
    parsePositiveIntEnv('MERIDIAN_GEMINI_STREAM_PING_TIMEOUT_MS') ??
    AI_GOVERNANCE_CONFIG.geminiTimeouts.streamPingTimeoutMs;
  const defaultFirst =
    parsePositiveIntEnv('MERIDIAN_GEMINI_STREAM_FIRST_EVENT_TIMEOUT_MS') ??
    AI_GOVERNANCE_CONFIG.geminiTimeouts.streamFirstEventTimeoutMs;
  const defaultTotal =
    parsePositiveIntEnv('MERIDIAN_GEMINI_STREAM_TOTAL_TIMEOUT_MS') ??
    AI_GOVERNANCE_CONFIG.geminiTimeouts.streamTotalTimeoutMs;
  const firstEventTimeoutMs =
    typeof overrides?.firstEventTimeoutMs === 'number' && overrides.firstEventTimeoutMs > 0
      ? overrides.firstEventTimeoutMs
      : defaultFirst;
  const requestedPing =
    typeof overrides?.pingTimeoutMs === 'number' && overrides.pingTimeoutMs > 0
      ? overrides.pingTimeoutMs
      : Math.min(defaultPing, firstEventTimeoutMs);
  return {
    pingTimeoutMs: requestedPing,
    firstEventTimeoutMs,
    totalTimeoutMs:
      typeof overrides?.totalTimeoutMs === 'number' && overrides.totalTimeoutMs > 0
        ? overrides.totalTimeoutMs
        : defaultTotal,
  };
}

function createAbortRace(signal: AbortSignal) {
  return <T>(promise: Promise<T>): Promise<T> => {
    if (signal.aborted) {
      promise.catch(() => {});
      return Promise.reject(new AIError('CANCELLED', 'Stream aborted.', false));
    }
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        promise.catch(() => {});
        reject(new AIError('CANCELLED', 'Stream aborted.', false));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  };
}

export interface DecisionsClientLike {
  decisions: {
    create: (params: Record<string, unknown>) => Promise<unknown>;
  };
}

function createGeminiDecisionsClient(apiKey: string): DecisionsClientLike {
  return new GoogleGenAI({
    apiKey,
    apiVersion: GEMINI_DECISION_API_VERSION,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as DecisionsClientLike;
}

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
} as const;

function isUnitNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function validateProbabilityMap(raw: unknown, label: string): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AIError('INVALID_RESPONSE', `Malformed Decision 1 probabilities for ${label}.`, true);
  }
  const entries = Object.entries(raw as Record<string, unknown>);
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

function validateChoiceAnswer<T extends string>(
  answers: Record<string, unknown>,
  key: string,
  allowed: ReadonlySet<T>,
): { choice: T; confidence: number; probabilities: Record<string, number> } {
  const ans = answers[key] as Record<string, unknown> | undefined;
  if (!ans || typeof ans !== 'object' || ans.type !== 'choice') {
    throw new AIError('INVALID_RESPONSE', `Decision 1 missing valid choice answer for ${key}.`, true);
  }
  if (typeof ans.choice !== 'string' || !allowed.has(ans.choice as T)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned unrecognized choice "${String(ans.choice)}" for ${key}.`, true);
  }
  if (!isUnitNumber(ans.confidence)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned invalid confidence for ${key}.`, true);
  }
  const probabilities = validateProbabilityMap(ans.probabilities, key);
  return {
    choice: ans.choice as T,
    confidence: ans.confidence,
    probabilities,
  };
}

function validateScoreAnswer(
  answers: Record<string, unknown>,
  key: string,
  maxIndex: number,
): { level: CoachComplexityLevel; score: number; confidence: number; probabilities: Record<string, number> } {
  const ans = answers[key] as Record<string, unknown> | undefined;
  if (!ans || typeof ans !== 'object' || ans.type !== 'score') {
    throw new AIError('INVALID_RESPONSE', `Decision 1 missing valid score answer for ${key}.`, true);
  }
  if (typeof ans.score !== 'number' || !Number.isFinite(ans.score) || ans.score < 0 || ans.score > maxIndex) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned out-of-range score for ${key}.`, true);
  }
  if (!isUnitNumber(ans.confidence)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned invalid confidence for ${key}.`, true);
  }
  const probabilities = validateProbabilityMap(ans.probabilities, key);
  const topIndex = Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0]?.[0];

  let level: CoachComplexityLevel = 'standard';
  if (ans.score < 0.65 || (topIndex === '0' && ans.score <= 0.75)) {
    level = 'simple';
  } else if (ans.score >= 1.45 || (topIndex === '2' && ans.score >= 1.25)) {
    level = 'complex';
  }

  return {
    level,
    score: ans.score,
    confidence: ans.confidence,
    probabilities,
  };
}

function validateNoulAnswer(
  answers: Record<string, unknown>,
  key: string,
): { value: boolean; probability: number; confidence: number } {
  const ans = answers[key] as Record<string, unknown> | undefined;
  if (!ans || typeof ans !== 'object' || ans.type !== 'noul') {
    throw new AIError('INVALID_RESPONSE', `Decision 1 missing valid noul answer for ${key}.`, true);
  }
  if (!isUnitNumber(ans.noul) || !isUnitNumber(ans.confidence)) {
    throw new AIError('INVALID_RESPONSE', `Decision 1 returned invalid probability/confidence for ${key}.`, true);
  }
  return {
    value: ans.noul >= 0.5,
    probability: ans.noul,
    confidence: ans.confidence,
  };
}

export function validateAndNormalizeDecisionResponse(
  rawResult: unknown,
  estimatedInputTokens: number,
  latencyMs: number,
): AICoachClassificationResult {
  if (!rawResult || typeof rawResult !== 'object') {
    throw new AIError('INVALID_RESPONSE', 'Decision 1 returned an empty response.', true);
  }

  const record = rawResult as {
    answers?: Record<string, unknown>;
    prompt_feedback?: unknown;
    usageMetadata?: { promptTokenCount?: number };
    usage?: { total_input_tokens?: number };
  };

  if (!record.answers || typeof record.answers !== 'object' || Array.isArray(record.answers)) {
    throw new AIError(
      'INVALID_RESPONSE',
      'Decision 1 did not return classification answers.',
      true,
    );
  }

  const answers = record.answers;
  const intent = validateChoiceAnswer(answers, 'intent', VALID_INTENT_CATEGORIES);
  const complexity = validateScoreAnswer(answers, 'complexity', 2);
  const responseStyle = validateChoiceAnswer(answers, 'response_style', VALID_RESPONSE_REQUIREMENTS);
  const capabilityTier = validateChoiceAnswer(answers, 'capability_tier', VALID_CAPABILITY_TIERS);
  const needsHistory = validateNoulAnswer(answers, 'needs_history');
  const needsGoalsAndHabits = validateNoulAnswer(answers, 'needs_goals_habits');
  const needsMeridianRecords = validateNoulAnswer(answers, 'needs_records');
  const needsAdditionalRetrieval = validateNoulAnswer(answers, 'needs_retrieval');

  const actualInputTokensRaw =
    record.usageMetadata?.promptTokenCount ?? record.usage?.total_input_tokens;
  const actualInputTokens =
    typeof actualInputTokensRaw === 'number' && Number.isFinite(actualInputTokensRaw) && actualInputTokensRaw >= 0
      ? actualInputTokensRaw
      : undefined;

  return {
    modelId: GEMINI_DECISION_MODEL_ID,
    latencyMs: Math.max(0, Math.round(latencyMs)),
    intent: {
      category: intent.choice,
      confidence: intent.confidence,
      probabilities: intent.probabilities,
    },
    complexity: {
      level: complexity.level,
      score: complexity.score,
      confidence: complexity.confidence,
      probabilities: complexity.probabilities,
    },
    responseRequirement: {
      style: responseStyle.choice,
      confidence: responseStyle.confidence,
      probabilities: responseStyle.probabilities,
    },
    modelCapability: {
      tier: capabilityTier.choice,
      confidence: capabilityTier.confidence,
      probabilities: capabilityTier.probabilities,
    },
    contextRequirements: {
      needsHistory,
      needsGoalsAndHabits,
      needsMeridianRecords,
      needsAdditionalRetrieval,
    },
    usage: {
      estimatedInputTokens,
      actualInputTokens,
      totalOutputTokens: 0,
    },
  };
}

function inferCustomModelCapabilities(raw: Record<string, unknown>, id: string): CustomDiscoveredModel {
  const lowerId = id.toLowerCase();
  const caps = (raw.capabilities ?? raw.architecture ?? {}) as Record<string, unknown>;
  const modalities = Array.isArray(caps.input_modalities)
    ? caps.input_modalities.map((m) => String(m).toLowerCase())
    : [];

  const explicitVision =
    caps.vision === true ||
    raw.vision === true ||
    modalities.includes('image') ||
    /(gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|claude-3|claude-4|gemini|pixtral|llava|qwen.*vl|vision|omni)/i.test(lowerId);

  const explicitAudio =
    caps.audio === true ||
    raw.audio === true ||
    modalities.includes('audio') ||
    /(audio|whisper|omni|gemini-3|gpt-4o-audio)/i.test(lowerId);

  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id,
    supportsVision: Boolean(explicitVision),
    supportsAudio: Boolean(explicitAudio),
    supportsStreaming: true,
  };
}

export function validateImageAttachment(image: unknown): AIImageAttachment | undefined {
  if (!image) return undefined;
  if (typeof image !== 'object' || image === null) {
    throw new AIError('INVALID_INPUT', 'Invalid image payload.', false);
  }
  const { mimeType, base64Data } = image as { mimeType?: string; base64Data?: string };
  if (!mimeType || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw new AIError('INVALID_INPUT', 'Unsupported image format. Please use JPEG, PNG, or WebP.', false);
  }
  if (typeof base64Data !== 'string' || base64Data.length === 0 || base64Data.length > MAX_BASE64_LENGTH) {
    throw new AIError('INVALID_INPUT', 'Image exceeds the 5 MB limit. Please choose a smaller image.', false);
  }
  return { mimeType: mimeType as AIImageAttachment['mimeType'], base64Data };
}

export interface ServerAIProviderPipelineOptions {
  createDecisionsClient?: (apiKey: string) => DecisionsClientLike;
  createGeminiClient?: (apiKey: string) => GeminiClientLike;
  streamTimeouts?: Partial<StreamTimeoutsConfig>;
  generateTimeoutMs?: number;
  complexGenerateTimeoutMs?: number;
  enablePreStreamPing?: boolean;
}

export class ServerAIProviderPipeline {
  private readonly createDecisionsClientFn: (apiKey: string) => DecisionsClientLike;
  private readonly createGeminiClientFn: (apiKey: string) => GeminiClientLike;
  private readonly streamTimeouts: Required<StreamTimeoutsConfig>;
  private readonly generateTimeoutMs: number;
  private readonly complexGenerateTimeoutMs: number;
  private readonly enablePreStreamPing: boolean;

  constructor(
    public readonly geminiQuota: GeminiQuotaManager,
    public readonly customLimiter: CustomProviderLimiter,
    options: ServerAIProviderPipelineOptions = {},
  ) {
    this.createDecisionsClientFn = options.createDecisionsClient ?? createGeminiDecisionsClient;
    this.createGeminiClientFn = options.createGeminiClient ?? createGeminiClient;
    this.streamTimeouts = resolveStreamTimeouts(options.streamTimeouts);
    this.generateTimeoutMs =
      typeof options.generateTimeoutMs === 'number' && options.generateTimeoutMs > 0
        ? options.generateTimeoutMs
        : parsePositiveIntEnv('MERIDIAN_GEMINI_GENERATE_TIMEOUT_MS') ??
          AI_GOVERNANCE_CONFIG.geminiTimeouts.generateTimeoutMs;
    this.complexGenerateTimeoutMs =
      typeof options.complexGenerateTimeoutMs === 'number' && options.complexGenerateTimeoutMs > 0
        ? options.complexGenerateTimeoutMs
        : parsePositiveIntEnv('MERIDIAN_GEMINI_COMPLEX_GENERATE_TIMEOUT_MS') ??
          (typeof options.generateTimeoutMs === 'number' && options.generateTimeoutMs > 0
            ? options.generateTimeoutMs
            : AI_GOVERNANCE_CONFIG.geminiTimeouts.complexGenerateTimeoutMs);
    this.enablePreStreamPing =
      options.enablePreStreamPing ?? process.env.MERIDIAN_GEMINI_STREAM_PRE_PING === 'true';
  }

  /* ------------------------------------------------------------------------ */
  /* Gemini Decision 1 Coach Turn Classification (Official Decisions API)     */
  /* ------------------------------------------------------------------------ */

  async classifyCoachMessage(params: {
    session: ServerAISessionState;
    geminiApiKey: string | null;
    request: AICoachClassificationRequest;
  }): Promise<AICoachClassificationResult> {
    if (params.session.provider === 'custom') {
      throw new AIError(
        'CAPABILITY_UNSUPPORTED',
        'Decision 1 classification applies only when Google Gemini is the active provider.',
        false,
      );
    }

    if (!params.geminiApiKey) {
      throw new AIError(
        'UNCONFIGURED',
        'Google Gemini is not configured yet. Add your Gemini API key in AI Setup.',
        false,
      );
    }

    const compactPayload = {
      currentMessage: params.request.currentMessage.trim().slice(0, 1_500),
      compactHistory: (params.request.compactHistory ?? []).slice(-6).map((t) => ({
        role: t.role,
        summary: t.summary.slice(0, 200),
      })),
      contextOverview: params.request.contextOverview,
      hasAttachment: Boolean(params.request.hasAttachment),
    };

    const serializedInput = JSON.stringify(compactPayload);
    const estimatedTokens = estimateInputTokens({
      systemInstruction: JSON.stringify(COACH_DECISION_QUESTIONS),
      prompt: serializedInput,
    });

    const acquired = this.geminiQuota.validateAndReserveDecision(estimatedTokens);
    if (!acquired.ok || !acquired.lease) {
      throw new AIError(
        acquired.code ?? 'RATE_LIMITED',
        acquired.reason ?? 'Decision model quota limit reached.',
        acquired.code === 'RATE_LIMITED',
        acquired.retryAfterMs,
      );
    }

    const { lease } = acquired;
    const timeoutMs = lease.modelConfig.timeoutMs;
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const decisionsAi = this.createDecisionsClientFn(params.geminiApiKey);
      const apiPromise = decisionsAi.decisions.create({
        model: GEMINI_DECISION_MODEL_ID,
        input: [
          {
            type: 'text',
            text: `Classify this Meridian AI Coach turn.\n`,
          },
          {
            type: 'text',
            text: serializedInput,
          },
        ],
        questions: COACH_DECISION_QUESTIONS,
      });

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new AIError('TIMEOUT', `Decision 1 classification exceeded ${timeoutMs}ms timeout.`, true));
        }, timeoutMs);
      });

      const rawResult = await Promise.race([apiPromise, timeoutPromise]);
      const latencyMs = Date.now() - start;
      const normalized = validateAndNormalizeDecisionResponse(rawResult, estimatedTokens, latencyMs);

      lease.reconcile(normalized.usage.actualInputTokens, latencyMs);
      return normalized;
    } catch (err) {
      if (err instanceof AIError) {
        if (err.code === 'TIMEOUT' || err.code === 'INVALID_RESPONSE') {
          this.geminiQuota.recordDecisionUpstreamError(err.code);
        }
        throw err;
      }

      const raw = err instanceof Error ? err.message : String(err);
      const norm = normalizeProviderError(err, 'gemini', [params.geminiApiKey]);

      if (norm.code === 'RATE_LIMITED' || norm.code === 'QUOTA_EXHAUSTED') {
        const daily = isDailyQuotaErrorText(raw);
        const { cooldownMs } = this.geminiQuota.recordDecisionUpstreamRateLimit({
          retryAfterMs: extractGeminiRetryDelayMs(err),
          isDailyExhausted: daily,
        });
        throw new AIError(
          daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
          norm.message,
          !daily,
          cooldownMs,
        );
      }

      if (norm.code === 'MODEL_UNAVAILABLE') {
        lease.releaseOnAbortedDispatch();
      }
      this.geminiQuota.recordDecisionUpstreamError(norm.code);
      throw new AIError(norm.code, norm.message, norm.retryable, norm.retryAfterMs);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Connection Tests & Custom Model Discovery                                */
  /* ------------------------------------------------------------------------ */

  async testGeminiConnection(apiKey: string | null): Promise<AIHealthStatus> {
    if (!apiKey) {
      return {
        provider: 'gemini',
        configured: false,
        connected: false,
        status: 'unconfigured',
        message: 'Enter your Gemini API key or configure a server key to connect.',
      };
    }

    const formatCheck = validateGeminiApiKeyFormat(apiKey);
    if (!formatCheck.valid) {
      return {
        provider: 'gemini',
        configured: false,
        connected: false,
        status: 'invalid_input',
        message: formatCheck.error,
      };
    }
    const normalizedApiKey = formatCheck.normalizedKey;

    const testModelId = this.geminiQuota.getTestConnectionModelId();
    if (!testModelId) {
      return {
        provider: 'gemini',
        configured: true,
        connected: false,
        status: 'model_unavailable',
        message: 'No Gemini models are currently enabled in configuration.',
      };
    }

    const estimatedTokens = estimateInputTokens({ prompt: 'Respond with the single word: ready' });
    const acquired = this.geminiQuota.validateAndReserveModel({
      modelId: testModelId,
      estimatedInputTokens: estimatedTokens,
    });

    if (!acquired.ok || !acquired.lease) {
      return {
        provider: 'gemini',
        configured: true,
        connected: false,
        status: acquired.code?.toLowerCase() ?? 'rate_limited',
        message: acquired.reason ?? 'Gemini quota limit reached. Please try again shortly.',
      };
    }

    const { lease } = acquired;
    const start = Date.now();
    const timeoutMs = AI_GOVERNANCE_CONFIG.geminiTimeouts.testConnectionTimeoutMs;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ai = this.createGeminiClientFn(normalizedApiKey);
      const thinkingConfig = lease.modelConfig.supportsMinimalThinking
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
        : lease.modelConfig.supportsThinkingLevel
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : undefined;
      const response = await Promise.race([
        ai.models.generateContent({
          model: lease.modelId,
          contents: 'Respond with the single word: ready',
          config: thinkingConfig,
        }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new AIError('TIMEOUT', `Gemini connection test timed out after ${timeoutMs}ms.`, true));
          }, timeoutMs);
        }),
      ]);
      const latencyMs = Date.now() - start;
      lease.reconcile(
        {
          promptTokens: response.usageMetadata?.promptTokenCount,
          completionTokens: response.usageMetadata?.candidatesTokenCount,
        },
        latencyMs,
      );
      const hasText = Boolean(response.text && response.text.trim().length > 0);
      return {
        provider: 'gemini',
        configured: true,
        connected: hasText,
        status: hasText ? 'connected' : 'invalid_response',
        model: lease.modelId,
        latencyMs,
        message: hasText
          ? 'Connected to Google Gemini successfully.'
          : 'Google Gemini returned an empty response. Please try testing again.',
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const norm = normalizeProviderError(err, 'gemini', [normalizedApiKey]);
      if (norm.code === 'RATE_LIMITED' || norm.code === 'QUOTA_EXHAUSTED') {
        this.geminiQuota.recordUpstreamRateLimit(lease.modelId, {
          retryAfterMs: extractGeminiRetryDelayMs(err),
          isDailyExhausted: isDailyQuotaErrorText(raw),
        });
      } else {
        this.geminiQuota.recordUpstreamError(lease.modelId, norm.code);
      }
      return {
        provider: 'gemini',
        configured: true,
        connected: false,
        status: norm.code.toLowerCase(),
        model: lease.modelId,
        message: norm.message,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async discoverCustomModels(baseUrl: string, apiKey?: string): Promise<CustomModelDiscoveryResult> {
    let safe: { normalizedBaseUrl: string; hostname: string };
    try {
      safe = await assertSafeCustomBaseUrl(baseUrl);
    } catch (err) {
      throw new AIError('INVALID_ENDPOINT', err instanceof Error ? err.message : 'Invalid Base URL.', false);
    }

    const endpoint = buildCustomProviderEndpoint(safe.normalizedBaseUrl, '/models');
    const acq = this.customLimiter.tryAcquire(safe.hostname);
    if (!acq.ok || !acq.release) {
      throw new AIError('RATE_LIMITED', acq.reason ?? 'Custom provider busy.', true, acq.retryAfterMs);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (apiKey?.trim()) {
        headers.Authorization = `Bearer ${apiKey.trim()}`;
      }
      const res = await fetch(endpoint, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new AIError('AUTH_ERROR', 'Authentication failed while fetching models. Check your API key.', false);
      }
      if (res.status === 429) {
        const waitMs = this.customLimiter.recordRateLimit(
          safe.hostname,
          parseRetryAfterHeader(res.headers.get('retry-after')),
        );
        throw new AIError('RATE_LIMITED', 'Custom provider rate limit reached while fetching models.', true, waitMs);
      }
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        return {
          supported: false,
          models: [],
          message: 'This provider does not expose a /models discovery endpoint. Enter a model ID manually below.',
        };
      }
      if (!res.ok) {
        throw new AIError(
          'SERVICE_UNAVAILABLE',
          `Model discovery failed with HTTP ${res.status}. Verify your Base URL or enter a model ID manually.`,
          false,
        );
      }

      const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      const list = Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.models)
          ? payload.models
          : Array.isArray(payload)
            ? payload
            : null;

      if (!list) {
        return {
          supported: false,
          models: [],
          message: 'Unexpected response from model discovery endpoint. You can enter a model ID manually.',
        };
      }

      const discovered: CustomDiscoveredModel[] = [];
      const seen = new Set<string>();
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const rawId = typeof rec.id === 'string' ? rec.id.trim() : typeof rec.name === 'string' ? rec.name.trim() : '';
        if (!rawId || seen.has(rawId)) continue;
        seen.add(rawId);
        discovered.push(inferCustomModelCapabilities(rec, rawId));
      }

      discovered.sort((a, b) => a.id.localeCompare(b.id));

      return {
        supported: true,
        models: discovered,
        message:
          discovered.length > 0
            ? `Discovered ${discovered.length} available model${discovered.length === 1 ? '' : 's'}.`
            : 'No models were returned by the provider. You can enter a model ID manually.',
      };
    } catch (err) {
      if (err instanceof AIError) throw err;
      const msg = redactSecrets(err instanceof Error ? err.message : String(err), [apiKey]);
      if (/redirect/i.test(msg)) {
        throw new AIError('INVALID_ENDPOINT', 'Custom provider endpoint redirected unexpectedly and was blocked.', false);
      }
      throw new AIError('SERVICE_UNAVAILABLE', `Unable to reach custom provider endpoint: ${msg}`, true);
    } finally {
      clearTimeout(timer);
      acq.release();
    }
  }

  async testCustomConnection(baseUrl: string, apiKey: string | undefined, model: string): Promise<AIHealthStatus> {
    if (!baseUrl.trim()) {
      return {
        provider: 'custom',
        configured: false,
        connected: false,
        status: 'unconfigured',
        message: 'Enter a valid HTTPS Base URL to test your custom provider.',
      };
    }
    if (!model.trim()) {
      return {
        provider: 'custom',
        configured: false,
        connected: false,
        status: 'unconfigured',
        message: 'Fetch and select a model (or enter a model ID) before testing the connection.',
      };
    }

    const start = Date.now();
    try {
      const response = await this.executeCustomGenerate({
        baseUrl,
        apiKey,
        model: model.trim(),
        systemInstruction: 'Respond concisely.',
        prompt: 'Respond with the single word: ready',
        jsonMode: false,
        discoveredModels: [],
      });
      return {
        provider: 'custom',
        configured: true,
        connected: Boolean(response.text),
        status: 'connected',
        model: response.model,
        latencyMs: Date.now() - start,
        message: `Connected to custom provider (${response.model}) successfully.`,
      };
    } catch (err) {
      const norm = normalizeProviderError(err, 'custom', [apiKey]);
      return {
        provider: 'custom',
        configured: true,
        connected: false,
        status: norm.code.toLowerCase(),
        model,
        message: norm.message,
      };
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Unified Generate (Text, Structured JSON, Multimodal Vision)              */
  /* ------------------------------------------------------------------------ */

  async generate(params: {
    session: ServerAISessionState;
    geminiApiKey: string | null;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    prompt: string;
    jsonMode?: boolean;
    image?: AIImageAttachment;
    requestedModel?: string;
    routedViaFallback?: boolean;
    signal?: AbortSignal;
  }): Promise<AIResponse> {
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
        errorOrigin: 'client',
      });
    }

    if (params.session.provider === 'custom') {
      const targetModel = params.requestedModel?.trim() || params.session.customModel;
      if (!params.session.customBaseUrl || !targetModel) {
        throw new AIError(
          'UNCONFIGURED',
          'Custom AI provider is not fully configured. Open AI Setup to enter your Base URL and select a model.',
          false,
          undefined,
          { errorOrigin: 'meridian_server' },
        );
      }
      return this.executeCustomGenerate({
        baseUrl: params.session.customBaseUrl,
        apiKey: params.session.customApiKey,
        model: targetModel,
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        jsonMode: Boolean(params.jsonMode),
        image: params.image,
        discoveredModels: params.session.discoveredModels,
        signal: params.signal,
      });
    }

    return this.executeGeminiGenerate({
      apiKey: params.geminiApiKey,
      capabilityId: params.capabilityId,
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      jsonMode: Boolean(params.jsonMode),
      image: params.image,
      requestedModel: params.requestedModel,
      routedViaFallback: Boolean(params.routedViaFallback),
      signal: params.signal,
    });
  }

  private async executeGeminiGenerate(params: {
    apiKey: string | null;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    prompt: string;
    jsonMode: boolean;
    image?: AIImageAttachment;
    requestedModel?: string;
    routedViaFallback: boolean;
    signal?: AbortSignal;
  }): Promise<AIResponse> {
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
        errorOrigin: 'client',
      });
    }

    if (!params.apiKey) {
      throw new AIError(
        'UNCONFIGURED',
        'Google Gemini is not configured yet. Add your Gemini API key in AI Setup.',
        false,
        undefined,
        { errorOrigin: 'meridian_server' },
      );
    }

    const estimatedTokens = estimateInputTokens({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      image: params.image,
    });

    const requiredCapabilities = {
      vision: Boolean(params.image),
      structuredJson: params.jsonMode,
    };

    // Normal local-first path: validate & reserve the EXACT model chosen locally (never override!)
    const acquired = params.requestedModel?.trim()
      ? this.geminiQuota.validateAndReserveModel({
          modelId: params.requestedModel.trim(),
          estimatedInputTokens: estimatedTokens,
          requiredCapabilities,
          routedViaFallback: params.routedViaFallback,
        })
      : this.geminiQuota.acquireForLegacyCaller({
          capabilityId: params.capabilityId,
          estimatedInputTokens: estimatedTokens,
          requiredCapabilities,
        });

    if (!acquired.ok || !acquired.lease) {
      throw new AIError(
        acquired.code ?? 'RATE_LIMITED',
        acquired.reason ?? 'Gemini quota limit reached. Please try again later.',
        acquired.code === 'RATE_LIMITED',
        acquired.retryAfterMs,
        { errorOrigin: 'meridian_server' },
      );
    }

    const { lease } = acquired;
    const start = Date.now();
    const isComplexGeneration =
      params.capabilityId === 'onboarding_calibration_synthesis' ||
      params.capabilityId === 'weekly_progress_review';
    const timeoutMs = isComplexGeneration ? this.complexGenerateTimeoutMs : this.generateTimeoutMs;

    const genController = new AbortController();
    let abortReason: 'client' | 'timeout' | null = null;
    const onExternalAbort = () => {
      if (!abortReason) abortReason = 'client';
      genController.abort();
    };
    if (params.signal?.aborted) {
      lease.releaseOnAbortedDispatch();
      throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
        errorOrigin: 'client',
      });
    }
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const timer = setTimeout(() => {
      if (!abortReason) abortReason = 'timeout';
      genController.abort();
    }, timeoutMs);

    const raceWithAbort = createAbortRace(genController.signal);

    try {
      const ai = this.createGeminiClientFn(params.apiKey);
      const contents = params.image
        ? {
            parts: [
              { inlineData: { mimeType: params.image.mimeType, data: params.image.base64Data } },
              { text: params.prompt.trim() },
            ],
          }
        : params.prompt.trim();

      const config: Record<string, unknown> = {
        abortSignal: genController.signal,
      };
      if (params.systemInstruction.trim()) {
        config.systemInstruction = params.systemInstruction.trim();
      }
      if (params.jsonMode) {
        config.responseMimeType = 'application/json';
      }
      if (lease.modelConfig.supportsThinkingLevel) {
        // Keep Gemini 3.x structured JSON generation responsive instead of stalling in default high thinking
        config.thinkingConfig = {
          thinkingLevel: ThinkingLevel.LOW,
        };
      }

      const response = await raceWithAbort(
        ai.models.generateContent({
          model: lease.modelId,
          contents: contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
          config,
        }),
      );

      if (abortReason === 'client' || params.signal?.aborted) {
        lease.releaseOnAbortedDispatch();
        throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
          errorOrigin: 'client',
        });
      }

      const usage: AIUsageMetadata | undefined = response.usageMetadata
        ? {
            promptTokens: response.usageMetadata.promptTokenCount ?? 0,
            completionTokens: response.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: response.usageMetadata.totalTokenCount ?? 0,
          }
        : undefined;

      lease.reconcile(usage, Date.now() - start);

      return {
        text: response.text ?? '',
        model: lease.modelId,
        provider: 'gemini',
        routedViaFallback: lease.routedViaFallback,
        usage,
      };
    } catch (err) {
      if (abortReason === 'client' || params.signal?.aborted) {
        lease.releaseOnAbortedDispatch();
        throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
          errorOrigin: 'client',
        });
      }

      if (abortReason === 'timeout') {
        this.geminiQuota.recordUpstreamError(lease.modelId, 'TIMEOUT');
        throw new AIError(
          'TIMEOUT',
          `Gemini (${lease.modelConfig.displayName}) timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s.`,
          true,
          undefined,
          { errorOrigin: 'gemini_upstream', upstreamStatus: 504 },
        );
      }

      const raw = err instanceof Error ? err.message : String(err);
      const norm = normalizeProviderError(err, 'gemini', [params.apiKey]);

      if (norm.code === 'RATE_LIMITED' || norm.code === 'QUOTA_EXHAUSTED') {
        const daily = isDailyQuotaErrorText(raw);
        const retryMs = extractGeminiRetryDelayMs(err);
        const { cooldownMs } = this.geminiQuota.recordUpstreamRateLimit(lease.modelId, {
          retryAfterMs: retryMs,
          isDailyExhausted: daily,
        });
        throw new AIError(
          daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
          norm.message,
          !daily,
          cooldownMs,
          { errorOrigin: norm.errorOrigin, upstreamStatus: norm.upstreamStatus ?? 429 },
        );
      }

      if (
        norm.code === 'MODEL_UNAVAILABLE' ||
        norm.code === 'AUTH_ERROR' ||
        norm.code === 'INVALID_INPUT' ||
        norm.code === 'CAPABILITY_UNSUPPORTED'
      ) {
        lease.releaseOnAbortedDispatch();
      }
      this.geminiQuota.recordUpstreamError(lease.modelId, norm.code);
      throw new AIError(norm.code, norm.message, norm.retryable, norm.retryAfterMs, {
        errorOrigin: norm.errorOrigin,
        upstreamStatus: norm.upstreamStatus,
      });
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private async executeCustomGenerate(params: {
    baseUrl: string;
    apiKey?: string;
    model: string;
    systemInstruction: string;
    prompt: string;
    jsonMode: boolean;
    image?: AIImageAttachment;
    discoveredModels: CustomDiscoveredModel[];
    signal?: AbortSignal;
  }): Promise<AIResponse> {
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
        errorOrigin: 'client',
      });
    }

    if (params.image) {
      const matched = params.discoveredModels.find((m) => m.id === params.model);
      const inferred = matched ?? inferCustomModelCapabilities({}, params.model);
      if (!inferred.supportsVision) {
        throw new AIError(
          'CAPABILITY_UNSUPPORTED',
          `The selected custom model (${params.model}) does not advertise image/vision support. Select a vision-capable model or switch to Google Gemini.`,
          false,
          undefined,
          { errorOrigin: 'meridian_server' },
        );
      }
    }

    let safe: { normalizedBaseUrl: string; hostname: string };
    try {
      safe = await assertSafeCustomBaseUrl(params.baseUrl);
    } catch (err) {
      throw new AIError('INVALID_ENDPOINT', err instanceof Error ? err.message : 'Invalid Base URL.', false, undefined, {
        errorOrigin: 'meridian_server',
      });
    }

    const endpoint = buildCustomProviderEndpoint(safe.normalizedBaseUrl, '/chat/completions');
    const acq = this.customLimiter.tryAcquire(safe.hostname);
    if (!acq.ok || !acq.release) {
      throw new AIError('RATE_LIMITED', acq.reason ?? 'Custom provider busy.', true, acq.retryAfterMs, {
        errorOrigin: 'meridian_server',
      });
    }

    const controller = new AbortController();
    let abortReason: 'client' | 'timeout' | null = null;
    const onExternalAbort = () => {
      if (!abortReason) abortReason = 'client';
      controller.abort();
    };
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      if (!abortReason) abortReason = 'timeout';
      controller.abort();
    }, AI_GOVERNANCE_CONFIG.customProvider.requestTimeoutMs);

    try {
      const messages: Array<Record<string, unknown>> = [];
      if (params.systemInstruction.trim()) {
        messages.push({ role: 'system', content: params.systemInstruction.trim() });
      }
      if (params.image) {
        messages.push({
          role: 'user',
          content: [
            { type: 'text', text: params.prompt.trim() },
            {
              type: 'image_url',
              image_url: { url: `data:${params.image.mimeType};base64,${params.image.base64Data}` },
            },
          ],
        });
      } else {
        messages.push({ role: 'user', content: params.prompt.trim() });
      }

      const body: Record<string, unknown> = {
        model: params.model,
        messages,
        stream: false,
      };
      if (params.jsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (params.apiKey?.trim()) {
        headers.Authorization = `Bearer ${params.apiKey.trim()}`;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        redirect: 'error',
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new AIError(
          'AUTH_ERROR',
          'Custom provider rejected the API key. Check your credentials in AI Setup.',
          false,
          undefined,
          { errorOrigin: 'custom_upstream', upstreamStatus: res.status },
        );
      }
      if (res.status === 429) {
        const waitMs = this.customLimiter.recordRateLimit(
          safe.hostname,
          parseRetryAfterHeader(res.headers.get('retry-after')),
        );
        throw new AIError(
          'RATE_LIMITED',
          `Custom provider rate limit reached. Try again in ${Math.max(1, Math.ceil(waitMs / 1000))}s.`,
          true,
          waitMs,
          { errorOrigin: 'custom_upstream', upstreamStatus: 429 },
        );
      }

      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const errMsg =
          typeof (json.error as { message?: unknown } | undefined)?.message === 'string'
            ? String((json.error as { message: string }).message)
            : `HTTP ${res.status}`;
        throw new Error(`HTTP ${res.status}: ${errMsg}`);
      }

      const choices = Array.isArray(json.choices) ? json.choices : [];
      const first = (choices[0] ?? {}) as { message?: { content?: unknown } };
      const text = typeof first.message?.content === 'string' ? first.message.content : '';
      const rawUsage = json.usage as
        | { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
        | undefined;

      return {
        text,
        model: typeof json.model === 'string' ? json.model : params.model,
        provider: 'custom',
        usage: rawUsage
          ? {
              promptTokens: rawUsage.prompt_tokens ?? 0,
              completionTokens: rawUsage.completion_tokens ?? 0,
              totalTokens: rawUsage.total_tokens ?? 0,
            }
          : undefined,
      };
    } catch (err) {
      if (abortReason === 'client' || params.signal?.aborted) {
        throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, {
          errorOrigin: 'client',
        });
      }
      if (abortReason === 'timeout') {
        throw new AIError('TIMEOUT', 'Custom AI provider took too long to respond. Please try again.', true, undefined, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: 504,
        });
      }
      if (err instanceof AIError) throw err;
      const norm = normalizeProviderError(err, 'custom', [params.apiKey]);
      throw new AIError(norm.code, norm.message, norm.retryable, norm.retryAfterMs, {
        errorOrigin: norm.errorOrigin,
        upstreamStatus: norm.upstreamStatus,
      });
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
      acq.release();
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Unified Streaming Chat (SSE)                                             */
  /* ------------------------------------------------------------------------ */

  async streamChat(params: {
    session: ServerAISessionState;
    geminiApiKey: string | null;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    messages: AIChatTurn[];
    isAborted: () => boolean;
    onDelta: (text: string) => void;
    requestedModel?: string;
    routedViaFallback?: boolean;
    signal?: AbortSignal;
    callbacks?: StreamLifecycleCallbacks;
  }): Promise<AIResponse> {
    if (params.session.provider === 'custom') {
      const targetModel = params.requestedModel?.trim() || params.session.customModel;
      if (!params.session.customBaseUrl || !targetModel) {
        throw new AIError(
          'UNCONFIGURED',
          'Custom AI provider is not fully configured. Open AI Setup to enter your Base URL and select a model.',
          false,
        );
      }
      return this.executeCustomStream({
        baseUrl: params.session.customBaseUrl,
        apiKey: params.session.customApiKey,
        model: targetModel,
        systemInstruction: params.systemInstruction,
        messages: params.messages,
        isAborted: params.isAborted,
        onDelta: params.onDelta,
        signal: params.signal,
        callbacks: params.callbacks,
      });
    }

    return this.executeGeminiStream({
      apiKey: params.geminiApiKey,
      capabilityId: params.capabilityId,
      systemInstruction: params.systemInstruction,
      messages: params.messages,
      isAborted: params.isAborted,
      onDelta: params.onDelta,
      requestedModel: params.requestedModel,
      routedViaFallback: Boolean(params.routedViaFallback),
      signal: params.signal,
      callbacks: params.callbacks,
    });
  }

  private async executeGeminiStream(params: {
    apiKey: string | null;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    messages: AIChatTurn[];
    isAborted: () => boolean;
    onDelta: (text: string) => void;
    requestedModel?: string;
    routedViaFallback: boolean;
    signal?: AbortSignal;
    callbacks?: StreamLifecycleCallbacks;
  }): Promise<AIResponse> {
    if (!params.apiKey) {
      throw new AIError(
        'UNCONFIGURED',
        'Google Gemini is not configured yet. Add your Gemini API key in AI Setup.',
        false,
      );
    }

    const estimatedTokens = estimateInputTokens({
      systemInstruction: params.systemInstruction,
      messages: params.messages,
    });

    const requiredCapabilities = { streaming: true };

    const acquired = params.requestedModel?.trim()
      ? this.geminiQuota.validateAndReserveModel({
          modelId: params.requestedModel.trim(),
          estimatedInputTokens: estimatedTokens,
          requiredCapabilities,
          routedViaFallback: params.routedViaFallback,
        })
      : this.geminiQuota.acquireForLegacyCaller({
          capabilityId: params.capabilityId,
          estimatedInputTokens: estimatedTokens,
          requiredCapabilities,
        });

    if (!acquired.ok || !acquired.lease) {
      throw new AIError(
        acquired.code ?? 'RATE_LIMITED',
        acquired.reason ?? 'Gemini quota limit reached. Please try again shortly.',
        acquired.code === 'RATE_LIMITED',
        acquired.retryAfterMs,
      );
    }

    const { lease } = acquired;
    const formattedContents = params.messages.slice(-16).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.slice(0, 6000) }],
    }));

    if (params.isAborted() || params.signal?.aborted) {
      lease.releaseOnAbortedDispatch();
      throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
    }

    const ai = this.createGeminiClientFn(params.apiKey);
    const { pingTimeoutMs, firstEventTimeoutMs, totalTimeoutMs } = this.streamTimeouts;

    // Optional pre-stream Gemini ping (disabled by default to avoid duplicate untracked
    // upstream requests per stream turn and prevent ping-model contention from blocking
    // healthy target models). Enable via `enablePreStreamPing` or MERIDIAN_GEMINI_STREAM_PRE_PING=true.
    if (this.enablePreStreamPing) {
      const pingModelId = this.geminiQuota.getTestConnectionModelId() ?? lease.modelId;
      const pingModelConfig = this.geminiQuota.getModelConfig(pingModelId) ?? lease.modelConfig;
      const pingController = new AbortController();
      let pingAbortReason: 'client' | 'ping_timeout' | null = null;
      const triggerPingAbort = (reason: 'client' | 'ping_timeout') => {
        if (!pingAbortReason) pingAbortReason = reason;
        if (!pingController.signal.aborted) pingController.abort();
      };
      const onPingExternalAbort = () => triggerPingAbort('client');
      params.signal?.addEventListener('abort', onPingExternalAbort, { once: true });
      const pingTimer = setTimeout(() => triggerPingAbort('ping_timeout'), pingTimeoutMs);
      const racePingWithAbort = createAbortRace(pingController.signal);
      const pingStartedAt = Date.now();

      params.callbacks?.onUpstreamPingStart?.({
        provider: 'gemini',
        pingModel: pingModelId,
        targetModel: lease.modelId,
      });

      try {
        const pingConfig: Record<string, unknown> = {
          abortSignal: pingController.signal,
        };
        if (pingModelConfig.supportsMinimalThinking) {
          pingConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
        } else if (pingModelConfig.supportsThinkingLevel) {
          pingConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        await racePingWithAbort(
          ai.models.generateContent({
            model: pingModelId,
            contents: 'Respond with the single word: ok',
            config: pingConfig,
          }),
        );

        if (pingAbortReason === 'client' || params.isAborted() || params.signal?.aborted) {
          throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
        }

        params.callbacks?.onUpstreamPingSuccess?.({
          provider: 'gemini',
          pingModel: pingModelId,
          targetModel: lease.modelId,
          pingLatencyMs: Date.now() - pingStartedAt,
        });
      } catch (pingErr) {
        lease.releaseOnAbortedDispatch();
        const pingLatencyMs = Date.now() - pingStartedAt;

        if (pingAbortReason === 'client' || params.isAborted() || params.signal?.aborted) {
          params.callbacks?.onUpstreamPingFailure?.({
            provider: 'gemini',
            pingModel: pingModelId,
            targetModel: lease.modelId,
            pingLatencyMs,
            errorCode: 'CANCELLED',
            errorCategory: 'cancelled',
            status: 499,
          });
          throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
        }

        if (pingAbortReason === 'ping_timeout') {
          params.callbacks?.onUpstreamPingFailure?.({
            provider: 'gemini',
            pingModel: pingModelId,
            targetModel: lease.modelId,
            pingLatencyMs,
            errorCode: 'TIMEOUT',
            errorCategory: 'timeout',
            status: 504,
          });
          throw new AIError(
            'TIMEOUT',
            `Gemini connection ping timed out after ${Math.max(1, Math.round(pingTimeoutMs / 1000))}s before starting stream. Check network connectivity and try again.`,
            true,
          );
        }

        const rawPingErr = pingErr instanceof Error ? pingErr.message : String(pingErr);
        const normPing = normalizeProviderError(pingErr, 'gemini', [params.apiKey]);
        const category = classifyUpstreamErrorCategory(normPing.code, rawPingErr);
        params.callbacks?.onUpstreamPingFailure?.({
          provider: 'gemini',
          pingModel: pingModelId,
          targetModel: lease.modelId,
          pingLatencyMs,
          errorCode: normPing.code,
          errorCategory: category,
          status: normPing.status,
        });
        throw new AIError(normPing.code, normPing.message, normPing.retryable, normPing.retryAfterMs);
      } finally {
        clearTimeout(pingTimer);
        params.signal?.removeEventListener('abort', onPingExternalAbort);
      }
    }

    const streamController = new AbortController();
    let abortReason: 'client' | 'first_event_timeout' | 'total_timeout' | null = null;
    let firstEventSeen = false;
    let iterator: AsyncIterator<GeminiStreamChunkLike> | undefined;

    const triggerAbort = (reason: 'client' | 'first_event_timeout' | 'total_timeout') => {
      if (!abortReason) {
        abortReason = reason;
      }
      if (!streamController.signal.aborted) {
        streamController.abort();
      }
    };

    const onExternalAbort = () => triggerAbort('client');
    if (params.isAborted() || params.signal?.aborted) {
      triggerAbort('client');
    } else {
      params.signal?.addEventListener('abort', onExternalAbort, { once: true });
    }

    const firstEventTimer = setTimeout(() => {
      if (!firstEventSeen) {
        triggerAbort('first_event_timeout');
      }
    }, firstEventTimeoutMs);

    const totalTimer = setTimeout(() => {
      triggerAbort('total_timeout');
    }, totalTimeoutMs);

    const raceWithAbort = createAbortRace(streamController.signal);
    const start = Date.now();

    try {
      if (abortReason === 'client' || params.isAborted()) {
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }

      const streamConfig: Record<string, unknown> = {
        abortSignal: streamController.signal,
      };
      if (params.systemInstruction.trim()) {
        streamConfig.systemInstruction = params.systemInstruction.trim();
      }
      // Configure explicit, model-safe thinking level for interactive streaming so
      // Gemini 3.x Flash models do not stall in default medium/high thinking before
      // emitting the first visible text token.
      const isLatencySensitiveDialogue =
        params.capabilityId === 'onboarding_calibration_chat' ||
        params.capabilityId === 'social_roleplay_turn';
      if (isLatencySensitiveDialogue && lease.modelConfig.supportsMinimalThinking) {
        streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      } else if (lease.modelConfig.supportsThinkingLevel) {
        streamConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      params.callbacks?.onUpstreamStart?.({
        provider: 'gemini',
        model: lease.modelId,
      });

      const stream = await raceWithAbort(
        ai.models.generateContentStream({
          model: lease.modelId,
          contents: formattedContents,
          config: streamConfig,
        }),
      );

      let fullText = '';
      let chunkCount = 0;
      let usage: AIUsageMetadata | undefined;

      iterator = stream[Symbol.asyncIterator]();
      while (true) {
        if (params.isAborted() || streamController.signal.aborted) {
          if (!abortReason && params.isAborted()) {
            abortReason = 'client';
          }
          break;
        }

        const step = await raceWithAbort(iterator.next());
        if (step.done) break;

        const chunk = step.value;
        if (params.isAborted() || streamController.signal.aborted) {
          if (!abortReason && params.isAborted()) {
            abortReason = 'client';
          }
          break;
        }

        const delta = chunk?.text ?? '';
        if (delta) {
          // Only clear first-event timeout once visible text actually arrives
          // (ignore empty/thought-only chunks so the client cannot hang on Thinking...).
          if (!firstEventSeen) {
            firstEventSeen = true;
            clearTimeout(firstEventTimer);
            params.callbacks?.onUpstreamFirstEvent?.({
              provider: 'gemini',
              model: lease.modelId,
              elapsedMs: Date.now() - start,
            });
          }
          chunkCount += 1;
          fullText += delta;
          params.onDelta(delta);
        }
        if (chunk?.usageMetadata) {
          usage = {
            promptTokens: chunk.usageMetadata.promptTokenCount ?? 0,
            completionTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: chunk.usageMetadata.totalTokenCount ?? 0,
          };
        }
      }

      if (abortReason === 'client' || params.isAborted()) {
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }
      if (abortReason === 'first_event_timeout') {
        throw new AIError(
          'TIMEOUT',
          `Gemini (${lease.modelConfig.displayName}) did not respond within ${Math.max(1, Math.round(firstEventTimeoutMs / 1000))}s. Please try again.`,
          true,
        );
      }
      if (abortReason === 'total_timeout') {
        throw new AIError(
          'TIMEOUT',
          `Gemini (${lease.modelConfig.displayName}) stream exceeded the ${Math.max(1, Math.round(totalTimeoutMs / 1000))}s limit. Please try again.`,
          true,
        );
      }
      if (!fullText.trim()) {
        throw new AIError(
          'INVALID_RESPONSE',
          `Gemini (${lease.modelConfig.displayName}) closed the stream without generating text. Please try again.`,
          true,
        );
      }

      const elapsedMs = Date.now() - start;
      lease.reconcile(usage, elapsedMs);
      params.callbacks?.onUpstreamComplete?.({
        provider: 'gemini',
        model: lease.modelId,
        elapsedMs,
        chunkCount,
        totalChars: fullText.length,
      });

      return {
        text: fullText,
        model: lease.modelId,
        provider: 'gemini',
        routedViaFallback: lease.routedViaFallback,
        usage,
      };
    } catch (err) {
      if (
        abortReason === 'client' ||
        params.isAborted() ||
        (err instanceof AIError && err.code === 'CANCELLED' && abortReason === null)
      ) {
        if (!firstEventSeen) {
          lease.releaseOnAbortedDispatch();
        }
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }

      if (abortReason === 'first_event_timeout') {
        this.geminiQuota.recordUpstreamError(lease.modelId, 'TIMEOUT');
        throw new AIError(
          'TIMEOUT',
          `Gemini (${lease.modelConfig.displayName}) did not respond within ${Math.max(1, Math.round(firstEventTimeoutMs / 1000))}s. Please try again.`,
          true,
        );
      }

      if (abortReason === 'total_timeout') {
        this.geminiQuota.recordUpstreamError(lease.modelId, 'TIMEOUT');
        throw new AIError(
          'TIMEOUT',
          `Gemini (${lease.modelConfig.displayName}) stream exceeded the ${Math.max(1, Math.round(totalTimeoutMs / 1000))}s limit. Please try again.`,
          true,
        );
      }

      const raw = err instanceof Error ? err.message : String(err);
      const norm = normalizeProviderError(err, 'gemini', [params.apiKey]);
      if (norm.code === 'RATE_LIMITED' || norm.code === 'QUOTA_EXHAUSTED') {
        const daily = isDailyQuotaErrorText(raw);
        const { cooldownMs } = this.geminiQuota.recordUpstreamRateLimit(lease.modelId, {
          retryAfterMs: extractGeminiRetryDelayMs(err),
          isDailyExhausted: daily,
        });
        throw new AIError(
          daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
          norm.message,
          !daily,
          cooldownMs,
        );
      }
      if (norm.code === 'MODEL_UNAVAILABLE') {
        lease.releaseOnAbortedDispatch();
      }
      this.geminiQuota.recordUpstreamError(lease.modelId, norm.code);
      throw new AIError(norm.code, norm.message, norm.retryable, norm.retryAfterMs);
    } finally {
      clearTimeout(firstEventTimer);
      clearTimeout(totalTimer);
      params.signal?.removeEventListener('abort', onExternalAbort);
      if (iterator?.return) {
        iterator.return().catch(() => {});
      }
    }
  }

  private async executeCustomStream(params: {
    baseUrl: string;
    apiKey?: string;
    model: string;
    systemInstruction: string;
    messages: AIChatTurn[];
    isAborted: () => boolean;
    onDelta: (text: string) => void;
    signal?: AbortSignal;
    callbacks?: StreamLifecycleCallbacks;
  }): Promise<AIResponse> {
    let safe: { normalizedBaseUrl: string; hostname: string };
    try {
      safe = await assertSafeCustomBaseUrl(params.baseUrl);
    } catch (err) {
      throw new AIError('INVALID_ENDPOINT', err instanceof Error ? err.message : 'Invalid Base URL.', false);
    }

    const endpoint = buildCustomProviderEndpoint(safe.normalizedBaseUrl, '/chat/completions');
    const acq = this.customLimiter.tryAcquire(safe.hostname);
    if (!acq.ok || !acq.release) {
      throw new AIError('RATE_LIMITED', acq.reason ?? 'Custom provider busy.', true, acq.retryAfterMs);
    }

    const firstEventTimeoutMs = Math.min(
      this.streamTimeouts.firstEventTimeoutMs,
      AI_GOVERNANCE_CONFIG.customProvider.requestTimeoutMs,
    );
    const totalTimeoutMs = Math.max(
      this.streamTimeouts.totalTimeoutMs,
      AI_GOVERNANCE_CONFIG.customProvider.requestTimeoutMs * 2,
    );

    const controller = new AbortController();
    let abortReason: 'client' | 'first_event_timeout' | 'total_timeout' | null = null;
    let firstEventSeen = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    const triggerAbort = (reason: 'client' | 'first_event_timeout' | 'total_timeout') => {
      if (!abortReason) {
        abortReason = reason;
      }
      if (!controller.signal.aborted) {
        controller.abort();
      }
    };

    const onExternalAbort = () => triggerAbort('client');
    if (params.isAborted() || params.signal?.aborted) {
      triggerAbort('client');
    } else {
      params.signal?.addEventListener('abort', onExternalAbort, { once: true });
    }

    const firstEventTimer = setTimeout(() => {
      if (!firstEventSeen) {
        triggerAbort('first_event_timeout');
      }
    }, firstEventTimeoutMs);

    const totalTimer = setTimeout(() => {
      triggerAbort('total_timeout');
    }, totalTimeoutMs);

    const raceWithAbort = createAbortRace(controller.signal);
    const start = Date.now();

    try {
      if (abortReason === 'client' || params.isAborted()) {
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }

      const messages: Array<{ role: string; content: string }> = [];
      if (params.systemInstruction.trim()) {
        messages.push({ role: 'system', content: params.systemInstruction.trim() });
      }
      for (const m of params.messages.slice(-16)) {
        messages.push({ role: m.role, content: m.content.slice(0, 6000) });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      };
      if (params.apiKey?.trim()) {
        headers.Authorization = `Bearer ${params.apiKey.trim()}`;
      }

      params.callbacks?.onUpstreamStart?.({
        provider: 'custom',
        model: params.model,
      });

      const res = await raceWithAbort(
        fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({ model: params.model, messages, stream: true }),
          redirect: 'error',
          signal: controller.signal,
        }),
      );

      if (res.status === 401 || res.status === 403) {
        throw new AIError('AUTH_ERROR', 'Custom provider rejected the API key. Check your credentials in AI Setup.', false);
      }
      if (res.status === 429) {
        const waitMs = this.customLimiter.recordRateLimit(
          safe.hostname,
          parseRetryAfterHeader(res.headers.get('retry-after')),
        );
        throw new AIError(
          'RATE_LIMITED',
          `Custom provider rate limit reached. Try again in ${Math.max(1, Math.ceil(waitMs / 1000))}s.`,
          true,
          waitMs,
        );
      }

      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(errJson.error?.message ?? `HTTP ${res.status}`);
      }

      if (contentType.includes('application/json') || !res.body) {
        const json = (await raceWithAbort(res.json().catch(() => ({})))) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content ?? '';
        firstEventSeen = true;
        clearTimeout(firstEventTimer);
        params.callbacks?.onUpstreamFirstEvent?.({
          provider: 'custom',
          model: json.model ?? params.model,
          elapsedMs: Date.now() - start,
        });
        if (text) params.onDelta(text);
        params.callbacks?.onUpstreamComplete?.({
          provider: 'custom',
          model: json.model ?? params.model,
          elapsedMs: Date.now() - start,
          chunkCount: text ? 1 : 0,
          totalChars: text.length,
        });
        return { text, model: json.model ?? params.model, provider: 'custom' };
      }

      reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let chunkCount = 0;

      while (true) {
        if (params.isAborted() || controller.signal.aborted) {
          if (!abortReason && params.isAborted()) {
            abortReason = 'client';
          }
          controller.abort();
          break;
        }
        const { done, value } = await raceWithAbort(reader.read());
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const delta = parsed.choices?.[0]?.delta?.content ?? '';
            if (delta) {
              if (!firstEventSeen) {
                firstEventSeen = true;
                clearTimeout(firstEventTimer);
                params.callbacks?.onUpstreamFirstEvent?.({
                  provider: 'custom',
                  model: params.model,
                  elapsedMs: Date.now() - start,
                });
              }
              chunkCount += 1;
              fullText += delta;
              params.onDelta(delta);
            }
          } catch {
            // Skip malformed SSE heartbeat chunks cleanly
          }
        }
      }

      if (abortReason === 'client' || params.isAborted()) {
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'Custom AI provider stream timed out. Please try again.', true);
      }

      params.callbacks?.onUpstreamComplete?.({
        provider: 'custom',
        model: params.model,
        elapsedMs: Date.now() - start,
        chunkCount,
        totalChars: fullText.length,
      });

      return { text: fullText, model: params.model, provider: 'custom' };
    } catch (err) {
      if (abortReason === 'client' || params.isAborted()) {
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'Custom AI provider stream timed out. Please try again.', true);
      }
      if (err instanceof AIError) throw err;
      const norm = normalizeProviderError(err, 'custom', [params.apiKey]);
      throw new AIError(norm.code, norm.message, norm.retryable, norm.retryAfterMs);
    } finally {
      clearTimeout(firstEventTimer);
      clearTimeout(totalTimer);
      params.signal?.removeEventListener('abort', onExternalAbort);
      if (reader) {
        reader.cancel().catch(() => {});
      }
      acq.release();
    }
  }
}
