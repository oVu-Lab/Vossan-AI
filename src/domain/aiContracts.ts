import type { CoachingTone } from './types';

/**
 * Provider-independent AI service contracts, Feature Registry,
 * and version-controlled Prompt Templates (L0 Domain).
 *
 * Notice: Individual AI features pass `capabilityId`, never hardcoded
 * Gemini model IDs. Model selection and quota enforcement are centralized.
 */

export type AIProviderType = 'gemini' | 'custom';

export interface AIModelInfo {
  id: string;
  name: string;
  description: string;
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsAudio?: boolean;
  supportsStructuredJson: boolean;
}

export interface CustomDiscoveredModel {
  id: string;
  name: string;
  supportsVision: boolean;
  supportsAudio: boolean;
  supportsStreaming: boolean;
}

export interface AIConfigSnapshot {
  provider: AIProviderType;
  gemini: {
    hasUserKey: boolean;
    hasServerDefaultKey: boolean;
    configured: boolean;
  };
  custom: {
    baseUrl: string;
    hasApiKey: boolean;
    selectedModel: string;
    discoveredModels: CustomDiscoveredModel[];
    configured: boolean;
  };
  ageConsentValid?: boolean;
  requiredPolicyVersion?: number;
  platformEligibilityStatus?: import('./eligibility').EligibilityStatus;
  platformPolicyVersion?: number;
  providerEligibilityStatus?: import('./eligibility').EligibilityStatus;
  providerPolicyVersion?: number;
}

export interface AISaveConfigInput {
  provider: AIProviderType;
  geminiApiKey?: string;
  customBaseUrl?: string;
  customApiKey?: string;
  customModel?: string;
}

/**
 * Minimal structural sanity bounds for Gemini API key input.
 * Intentionally avoids enforcing a fixed length or legacy prefix (e.g. `AIza`),
 * supporting current Google AI Studio `AQ.` keys, legacy `AIza` keys, and future
 * valid Google API key formats. Real authenticity is always verified via the Gemini API.
 */
export const GEMINI_API_KEY_MIN_LENGTH = 10;
export const GEMINI_API_KEY_MAX_LENGTH = 512;

export type GeminiApiKeyValidationResult =
  | { valid: true; normalizedKey: string }
  | { valid: false; error: string };

const GEMINI_KEY_PLACEHOLDER_PATTERN = /^(MY_GEMINI_API_KEY|YOUR[_-]?API[_-]?KEY|GEMINI_API_KEY|API_KEY|REPLACE_ME)$/i;

export function validateGeminiApiKeyFormat(raw: unknown): GeminiApiKeyValidationResult {
  if (typeof raw !== 'string') {
    return {
      valid: false,
      error: 'Enter your Gemini API key from Google AI Studio.',
    };
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      error: 'Enter your Gemini API key from Google AI Studio.',
    };
  }

  if (/\s/.test(trimmed) || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return {
      valid: false,
      error: 'API key cannot contain spaces or line breaks. Copy only the key value.',
    };
  }

  if (!/^[\x21-\x7E]+$/.test(trimmed)) {
    return {
      valid: false,
      error: 'API key contains unsupported characters. Copy the key directly from Google AI Studio.',
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      error: 'Paste your Gemini API key, not a website URL.',
    };
  }

  if (GEMINI_KEY_PLACEHOLDER_PATTERN.test(trimmed)) {
    return {
      valid: false,
      error: 'Replace the placeholder text with your actual Gemini API key from Google AI Studio.',
    };
  }

  if (trimmed.length < GEMINI_API_KEY_MIN_LENGTH) {
    return {
      valid: false,
      error: 'That does not look like a complete API key. Copy the full key from Google AI Studio.',
    };
  }

  if (trimmed.length > GEMINI_API_KEY_MAX_LENGTH) {
    return {
      valid: false,
      error: 'API key is too long. Copy only the key value from Google AI Studio.',
    };
  }

  return { valid: true, normalizedKey: trimmed };
}

export interface CustomModelDiscoveryResult {
  supported: boolean;
  models: CustomDiscoveredModel[];
  message: string;
}

export interface AIUsageMetadata {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AIImageAttachment {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string;
}

export interface AIRequest {
  capabilityId: AICapabilityId;
  systemInstruction: string;
  prompt: string;
  jsonMode?: boolean;
  image?: AIImageAttachment;
  signal?: AbortSignal;
  /** Selected locally by LocalAIRoutingService — never set by individual UI features */
  selectedModel?: string;
  /** True when the local router chose a fallback candidate */
  routedViaFallback?: boolean;
  /** Conservative token estimate computed locally for server safety validation */
  estimatedInputTokens?: number;
  /** Non-sensitive correlation ID shared across fallback attempts of a single request */
  requestId?: string;
  /** 1-indexed attempt number within the bounded fallback chain */
  attemptNumber?: number;
  /** First model chosen for this logical request (for fallback observability) */
  primaryModel?: string;
  /** Short secret-free classification of why fallback was triggered */
  fallbackReason?: string;
  /** Optional Cloudflare Turnstile verification token */
  turnstileToken?: string;
}

export interface AIChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIStreamRequest {
  capabilityId: AICapabilityId;
  systemInstruction: string;
  messages: AIChatTurn[];
  jsonMode?: boolean;
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
  /** Selected locally by LocalAIRoutingService — never set by individual UI features */
  selectedModel?: string;
  /** True when the local router chose a fallback candidate */
  routedViaFallback?: boolean;
  /** Conservative token estimate computed locally for server safety validation */
  estimatedInputTokens?: number;
  /** Optional Cloudflare Turnstile verification token */
  turnstileToken?: string;
}

export interface AIResponse {
  text: string;
  model: string;
  provider?: AIProviderType;
  routedViaFallback?: boolean;
  usage?: AIUsageMetadata;
}

export interface AIHealthStatus {
  provider: AIProviderType;
  configured: boolean;
  connected: boolean;
  status: string;
  model?: string;
  latencyMs?: number;
  message: string;
  ageConsentValid?: boolean;
  requiredPolicyVersion?: number;
  platformEligibilityStatus?: import('./eligibility').EligibilityStatus;
  providerEligibilityStatus?: import('./eligibility').EligibilityStatus;
}

export type ModelHealthStatus = 'healthy' | 'degraded' | 'cooling_down' | 'disabled';

export interface ModelQuotaMetrics {
  modelId: string;
  displayName: string;
  generation: number;
  modelClass: 'flash' | 'flash_lite';
  enabled: boolean;
  rpmUsed: number;
  rpmCap: number;
  tpmUsed: number;
  tpmCap: number;
  rpdUsed: number;
  rpdCap: number;
  dailyActualInputTokens: number;
  dailyOutputTokens: number;
  remainingCapacityScore: number;
  cooldownActive: boolean;
  cooldownRemainingMs: number;
  healthStatus: ModelHealthStatus;
  recentFailureRate: number;
  avgLatencyMs: number;
  rejectedRequests: number;
  rateLimitErrors: number;
}

export interface DecisionModelQuotaMetrics {
  modelId: string;
  displayName: string;
  enabled: boolean;
  rpmUsed: number;
  rpmCap: number;
  tpmUsed: number;
  tpmCap: number;
  rpdUsed: number;
  rpdCap: number;
  dailyEstimatedInputTokens: number;
  dailyActualInputTokens: number;
  failures: number;
  cooldownActive: boolean;
  cooldownRemainingMs: number;
  healthStatus: ModelHealthStatus;
  avgLatencyMs: number;
  rejectedRequests: number;
}

export interface AIQuotaStatus {
  provider: AIProviderType;
  pacificDateKey: string;
  nextResetPacificIso: string;
  models: Record<string, ModelQuotaMetrics>;
  decisionModel?: DecisionModelQuotaMetrics;
}

/* -------------------------------------------------------------------------- */
/* Gemini Decision 1 Classification & Dual-Model Routing Contracts            */
/* -------------------------------------------------------------------------- */

export type CoachIntentCategory =
  | 'general_conversation'
  | 'personal_development'
  | 'goal_planning'
  | 'habit_assistance'
  | 'emotional_support'
  | 'productivity_assistance'
  | 'fitness_nutrition'
  | 'follow_up'
  | 'detailed_analysis'
  | 'other';

export type CoachComplexityLevel = 'simple' | 'standard' | 'complex';

export type CoachResponseRequirement =
  | 'short_direct'
  | 'conversational'
  | 'structured_explanation'
  | 'detailed_reasoning'
  | 'multi_step_plan';

export type CoachModelCapabilityTier =
  | 'lite_sufficient'
  | 'flash_preferred'
  | 'strong_reasoning';

export interface AICoachClassificationCompactTurn {
  role: 'user' | 'assistant';
  summary: string;
}

export interface AICoachClassificationContextOverview {
  hasGoals: boolean;
  hasHabits: boolean;
  hasTasks: boolean;
  hasReflections: boolean;
  hasWorkouts: boolean;
  hasNutrition: boolean;
  focusAreas: string[];
}

export interface AICoachClassificationRequest {
  currentMessage: string;
  compactHistory: AICoachClassificationCompactTurn[];
  contextOverview: AICoachClassificationContextOverview;
  hasAttachment?: boolean;
  estimatedInputTokens?: number;
  signal?: AbortSignal;
}

export interface AICoachClassificationResult {
  modelId: string;
  latencyMs: number;
  intent: {
    category: CoachIntentCategory;
    confidence: number;
    probabilities: Record<string, number>;
  };
  complexity: {
    level: CoachComplexityLevel;
    score: number;
    confidence: number;
    probabilities: Record<string, number>;
  };
  responseRequirement: {
    style: CoachResponseRequirement;
    confidence: number;
    probabilities: Record<string, number>;
  };
  modelCapability: {
    tier: CoachModelCapabilityTier;
    confidence: number;
    probabilities: Record<string, number>;
  };
  contextRequirements: {
    needsHistory: { value: boolean; probability: number; confidence: number };
    needsGoalsAndHabits: { value: boolean; probability: number; confidence: number };
    needsMeridianRecords: { value: boolean; probability: number; confidence: number };
    needsAdditionalRetrieval: { value: boolean; probability: number; confidence: number };
  };
  usage: {
    estimatedInputTokens: number;
    actualInputTokens?: number;
    totalOutputTokens: 0;
  };
  cached?: boolean;
}

export interface AICoachRoutingSummary {
  decisionUsed: boolean;
  decisionModelId?: string;
  decisionLatencyMs?: number;
  decisionCached?: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  intent?: CoachIntentCategory;
  classifiedComplexity?: CoachComplexityLevel;
  responseRequirement?: CoachResponseRequirement;
  modelCapabilityTier?: CoachModelCapabilityTier;
  decisionConfidence?: number;
  selectedGenerativeModel: string;
  selectedComplexity: 'light' | 'standard' | 'complex';
  contextIncluded: {
    historyTurnsCount: number;
    goalsAndHabits: boolean;
    meridianRecords: boolean;
    additionalRetrieval: boolean;
  };
}

/* -------------------------------------------------------------------------- */
/* Local-First Routing Persistence Records (IndexedDB / LocalRoutingStore)    */
/* -------------------------------------------------------------------------- */

export interface LocalTokenReservationRecord {
  id: string;
  timestampMs: number;
  tokens: number;
  reconciled: boolean;
}

export interface LocalModelHealthRecord {
  successCount: number;
  authErrors: number;
  notFoundErrors: number;
  rateLimitErrors: number;
  serverErrors: number;
  consecutiveFailures: number;
  disabledUntilMs: number;
  disabledReason?: string;
  lastLatencyMs: number;
  avgLatencyMs: number;
  lastUsedAtMs: number;
  /** Rolling boolean outcomes (true = success, false = failure) */
  recentOutcomes: boolean[];
}

export interface LocalModelQuotaRecord {
  modelId: string;
  requestTimestamps: number[];
  tokenReservations: LocalTokenReservationRecord[];
  pacificDateKey: string;
  dailyRequests: number;
  dailyEstimatedInputTokens: number;
  dailyActualInputTokens: number;
  dailyOutputTokens: number;
  cooldownUntilMs: number;
  dailyExhaustedDateKey: string | null;
  rejectedRequests: number;
  health: LocalModelHealthRecord;
  updatedAtMs: number;
}

export interface LocalRoutingHistoryEntry {
  id: string;
  timestampMs: number;
  provider: AIProviderType;
  capabilityId: AICapabilityId;
  complexity: 'light' | 'standard' | 'complex';
  selectedModel: string;
  routedViaFallback: boolean;
  outcome: 'success' | 'error' | 'rejected';
  latencyMs?: number;
  estimatedInputTokens: number;
  actualInputTokens?: number;
  outputTokens?: number;
  errorCode?: AIErrorCode;
  errorOrigin?: AIErrorOrigin;
  upstreamStatus?: number;
  requestId?: string;
  attemptNumber?: number;
  fallbackReason?: string;
  decisionMetadata?: {
    usedDecision1: boolean;
    fallbackUsed: boolean;
    fallbackReason?: string;
    intent?: CoachIntentCategory;
    decisionComplexity?: CoachComplexityLevel;
    decisionConfidence?: number;
    decisionLatencyMs?: number;
    cached?: boolean;
  };
}

/**
 * Local non-secret provider routing metadata stored in IndexedDB.
 * NEVER stores API keys (keys remain strictly in server RAM).
 */
export interface LocalCustomRoutingConfig {
  id: 'primary';
  provider: AIProviderType;
  customBaseUrl: string;
  customSelectedModel: string;
  discoveredModels: CustomDiscoveredModel[];
  updatedAtMs: number;
}

/**
 * Local-First AI Routing Persistence Port (L0 Domain Contract).
 *
 * Implemented in L2 Infrastructure using IndexedDB (Dexie) + Web Locks API + BroadcastChannel
 * for browser persistence and multi-tab coordination, and in-memory for Node tests.
 *
 * Security invariant: MUST NEVER persist API keys or provider secrets.
 */
export interface LocalRoutingStore {
  withExclusiveLock<T>(fn: () => Promise<T>): Promise<T>;
  getAllModelStates(): Promise<Record<string, LocalModelQuotaRecord>>;
  saveModelState(state: LocalModelQuotaRecord): Promise<void>;
  saveModelStates(states: LocalModelQuotaRecord[]): Promise<void>;
  appendHistory(entry: LocalRoutingHistoryEntry): Promise<void>;
  getHistory(limit?: number): Promise<LocalRoutingHistoryEntry[]>;
  getCustomConfig(): Promise<LocalCustomRoutingConfig | null>;
  saveCustomConfig(config: LocalCustomRoutingConfig): Promise<void>;
  clearAll(): Promise<void>;
}

export type AIErrorCode =
  | 'OFFLINE'
  | 'UNCONFIGURED'
  | 'AUTH_ERROR'
  | 'AGE_CONFIRMATION_REQUIRED'
  | 'PLATFORM_ELIGIBILITY_REQUIRED'
  | 'PLATFORM_NOT_ELIGIBLE'
  | 'GUARDIAN_CONSENT_REQUIRED'
  | 'PROVIDER_AGE_RESTRICTED'
  | 'PROVIDER_REGION_RESTRICTED'
  | 'PROVIDER_POLICY_UNKNOWN'
  | 'PROVIDER_CLIENT_RESTRICTION'
  | 'PROVIDER_REVIEW_REQUIRED'
  | 'TURNSTILE_REQUIRED'
  | 'RATE_LIMITED'
  | 'QUOTA_EXHAUSTED'
  | 'MODEL_UNAVAILABLE'
  | 'CAPABILITY_UNSUPPORTED'
  | 'INVALID_ENDPOINT'
  | 'SERVICE_UNAVAILABLE'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'INVALID_RESPONSE'
  | 'INVALID_INPUT'
  | 'AI_ERROR';

export type AIErrorOrigin =
  | 'meridian_server'
  | 'gemini_upstream'
  | 'custom_upstream'
  | 'client';

export type AIErrorCategory =
  | 'timeout'
  | 'network'
  | 'rate_limit'
  | 'quota_exhausted'
  | 'server_error'
  | 'auth'
  | 'invalid_request'
  | 'capability_unsupported'
  | 'model_unavailable'
  | 'invalid_response'
  | 'cancelled'
  | 'unknown';

export interface AIErrorDetails {
  upstreamStatus?: number;
  errorOrigin?: AIErrorOrigin;
  requestId?: string;
}

/**
 * Secret-free structured diagnostic record emitted for generation & fallback observability.
 * Never includes API keys, prompts, or private user text.
 */
export interface AIGenerationFallbackDiagnostic {
  requestId: string;
  capabilityId: AICapabilityId;
  primaryModel?: string;
  selectedModel?: string;
  selectedFallbackModel?: string;
  attemptNumber: number;
  errorCategory?: AIErrorCategory;
  errorCode?: AIErrorCode;
  errorOrigin?: AIErrorOrigin;
  upstreamStatus?: number;
  attemptDurationMs: number;
  fallbackReason?: string;
  completionStatus: 'succeeded' | 'retrying_fallback' | 'failed' | 'cancelled';
}

export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly upstreamStatus?: number;
  readonly errorOrigin?: AIErrorOrigin;
  readonly requestId?: string;

  constructor(
    code: AIErrorCode,
    message: string,
    retryable = false,
    retryAfterMs?: number,
    details?: AIErrorDetails,
  ) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.upstreamStatus = details?.upstreamStatus;
    this.errorOrigin = details?.errorOrigin;
    this.requestId = details?.requestId;
  }
}

export interface AIProvider {
  getConfig(): Promise<AIConfigSnapshot>;
  saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot>;
  clearUserKey(provider: AIProviderType): Promise<AIConfigSnapshot>;
  fetchCustomModels(input?: { baseUrl?: string; apiKey?: string; turnstileToken?: string }): Promise<CustomModelDiscoveryResult>;
  testConnection(input?: {
    provider?: AIProviderType;
    geminiApiKey?: string;
    customBaseUrl?: string;
    customApiKey?: string;
    customModel?: string;
    turnstileToken?: string;
  }): Promise<AIHealthStatus>;
  getQuotaStatus(): Promise<AIQuotaStatus>;
  classifyCoachTurn?(request: AICoachClassificationRequest): Promise<AICoachClassificationResult>;
  generate(request: AIRequest): Promise<AIResponse>;
  streamChat(request: AIStreamRequest): Promise<AIResponse>;
}

export type AICapabilityId =
  | 'personal_coach_chat'
  | 'onboarding_calibration_chat'
  | 'onboarding_calibration_synthesis'
  | 'daily_affirmation'
  | 'daily_plan_generator'
  | 'goal_breakdown'
  | 'workout_recommendation'
  | 'food_photo_analysis'
  | 'social_roleplay_turn'
  | 'social_session_feedback'
  | 'outfit_feedback'
  | 'weekly_progress_review'
  | 'habit_feedback'
  | 'short_summary'
  | 'basic_classification';

export interface AICapabilityDefinition {
  id: AICapabilityId;
  displayName: string;
  description: string;
  requiredContext: string[];
  outputFormat: 'markdown-stream' | 'structured-json';
  requiresVision: boolean;
  requiresAudio?: boolean;
  mutatesDataDirectly: false;
  promptVersion: string;
}

export const AI_CAPABILITY_REGISTRY: Record<AICapabilityId, AICapabilityDefinition> = {
  personal_coach_chat: {
    id: 'personal_coach_chat',
    displayName: 'Personal AI Coach',
    description: 'Context-aware daily coaching with Calibration reuse and user-confirmed structured workspace action proposals.',
    requiredContext: ['personalContextEngine', 'calibrationSession', 'activeGoals', 'activeHabits', 'plans', 'analytics'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '2.0.0',
  },
  onboarding_calibration_chat: {
    id: 'onboarding_calibration_chat',
    displayName: 'Personal Calibration Coach',
    description: 'Guided one-question-at-a-time onboarding conversation to understand goals, habits, schedule, and focus preferences.',
    requiredContext: ['displayName', 'coachingTone', 'calibrationTranscript'],
    outputFormat: 'markdown-stream',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.0.0',
  },
  onboarding_calibration_synthesis: {
    id: 'onboarding_calibration_synthesis',
    displayName: 'Workspace Calibration Synthesizer',
    description: 'Produces strict validated JSON to initialize a starter Meridian workspace from confirmed calibration answers.',
    requiredContext: ['calibrationTranscript', 'displayName', 'coachingTone'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.0.0',
  },
  daily_affirmation: {
    id: 'daily_affirmation',
    displayName: 'Daily Coach Affirmation',
    description: 'Crafts a grounded, concise daily affirmation anchored in the user’s real goals, habits, and focus areas.',
    requiredContext: ['profile', 'activeGoals', 'activeHabits'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.0.0',
  },
  daily_plan_generator: {
    id: 'daily_plan_generator',
    displayName: 'Daily Plan Assistant',
    description: 'Organizes tasks into realistic morning, afternoon, and evening blocks with conflict notes.',
    requiredContext: ['todayTasks', 'activeHabits', 'activeGoals'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  goal_breakdown: {
    id: 'goal_breakdown',
    displayName: 'Goal Breakdown Planner',
    description: 'Turns a broad goal into measurable milestones, starter tasks, habits, and review checkpoints.',
    requiredContext: ['targetGoal', 'existingHabits'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  workout_recommendation: {
    id: 'workout_recommendation',
    displayName: 'Workout & Movement Coach',
    description: 'Suggests sustainable workout adjustments and balanced recovery recommendations.',
    requiredContext: ['recentWorkouts', 'focusAreas'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  food_photo_analysis: {
    id: 'food_photo_analysis',
    displayName: 'Meal Photo Awareness',
    description: 'Estimates likely foods, ingredients, general nutrition notes, and uncertainty from a meal photo.',
    requiredContext: ['mealPhoto'],
    outputFormat: 'structured-json',
    requiresVision: true,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  social_roleplay_turn: {
    id: 'social_roleplay_turn',
    displayName: 'Social Practice Roleplay',
    description: 'Natural, realistic conversational partner for practicing social confidence and communication.',
    requiredContext: ['scenario', 'conversationTurns'],
    outputFormat: 'markdown-stream',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  social_session_feedback: {
    id: 'social_session_feedback',
    displayName: 'Communication Rubric Feedback',
    description: 'Reviews clarity, relevance, listening, structure, and confidence in language without personality judgment.',
    requiredContext: ['scenario', 'conversationTranscript'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  outfit_feedback: {
    id: 'outfit_feedback',
    displayName: 'Outfit & Style Feedback',
    description: 'Evaluates clothing color coordination, combinations, and context suitability respectfully.',
    requiredContext: ['outfitPhoto', 'occasion'],
    outputFormat: 'structured-json',
    requiresVision: true,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  weekly_progress_review: {
    id: 'weekly_progress_review',
    displayName: 'Weekly Progress Review',
    description: 'Synthesizes recorded weekly facts into patterns, obstacles, practical advice, and next priorities.',
    requiredContext: ['weeklyFacts', 'goalsSummary', 'recentReflections'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.1.0',
  },
  habit_feedback: {
    id: 'habit_feedback',
    displayName: 'Routine Habit Feedback',
    description: 'Brief, practical habit streak recommendations and consistency nudges.',
    requiredContext: ['activeHabits'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.0.0',
  },
  short_summary: {
    id: 'short_summary',
    displayName: 'Short Summary',
    description: 'Concise text transformation and summarization of user notes.',
    requiredContext: ['userText'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.0.0',
  },
  basic_classification: {
    id: 'basic_classification',
    displayName: 'Basic Classification',
    description: 'Lightweight categorization and structured tag extraction.',
    requiredContext: ['userText'],
    outputFormat: 'structured-json',
    requiresVision: false,
    mutatesDataDirectly: false,
    promptVersion: '1.0.0',
  },
};

export const SOCIAL_SCENARIOS = [
  {
    id: 'meeting-new',
    title: 'Meeting Someone New',
    category: 'Everyday Social',
    partnerRole: 'Alex, a friendly attendee at a local design & technology meetup',
    openingLine: "Hi there! I don't think we've met yet — I'm Alex. What brought you out to tonight's event?",
    tips: 'Ask one curious open-ended follow-up question and share a brief detail about yourself.',
  },
  {
    id: 'starting-conversation',
    title: 'Starting a Conversation',
    category: 'Everyday Social',
    partnerRole: 'Sam, a colleague standing by the coffee bar before a workshop',
    openingLine: 'Morning! That espresso machine always takes forever right before a session starts.',
    tips: 'Build on shared context instead of forcing an abrupt topic change.',
  },
  {
    id: 'group-discussion',
    title: 'Joining a Group Discussion',
    category: 'Group Dynamics',
    partnerRole: 'Jordan and Maya, discussing remote work routines at a team lunch',
    openingLine: "We were just debating whether deep focus is easier in the morning or late afternoon. What's worked for you?",
    tips: 'Acknowledge a point already made, then contribute a concise perspective.',
  },
  {
    id: 'asking-questions',
    title: 'Asking Thoughtful Questions',
    category: 'Active Listening',
    partnerRole: 'Taylor, a speaker who just finished a talk on sustainable habit building',
    openingLine: 'Thanks for coming up after the talk — happy to chat if anything sparked a question.',
    tips: 'Reference a concrete idea and ask an open "how" or "what" question.',
  },
  {
    id: 'expressing-opinion',
    title: 'Expressing an Opinion Clearly',
    category: 'Assertiveness',
    partnerRole: 'Casey, a project lead asking for feedback on an ambitious timeline',
    openingLine: "I'm thinking we ship all four features by Friday. Honestly, how does that schedule look from your side?",
    tips: 'Lead with your view calmly, give one concrete reason, and propose a practical alternative.',
  },
  {
    id: 'handling-disagreement',
    title: 'Handling Disagreement Calmly',
    category: 'Conflict Navigation',
    partnerRole: 'Morgan, a teammate who prefers a different approach to organizing shared tasks',
    openingLine: "I still think keeping everything in one massive chat thread is faster than using a structured board.",
    tips: 'Validate their intent first, focus on shared goals, and avoid personalizing the debate.',
  },
  {
    id: 'interview-conversation',
    title: 'Interview Conversation',
    category: 'Career',
    partnerRole: 'Priya, a hiring manager conducting a structured behavioral interview',
    openingLine: 'Thanks for joining today. Could you walk me through a time you had to learn something unfamiliar under a tight deadline?',
    tips: 'Use Situation, Action, and measurable Outcome concisely without rambling.',
  },
  {
    id: 'public-speaking',
    title: 'Public Speaking Q&A',
    category: 'Presentation',
    partnerRole: 'An engaged audience member raising a hand after your 5-minute talk',
    openingLine: "Great overview. I'm curious — what's the single biggest mistake people make when starting out with this?",
    tips: 'Pause briefly, frame your answer in 1-2 clear takeaways, and land cleanly.',
  },
] as const;

const TONE_DIRECTIVES: Record<CoachingTone, string> = {
  direct: 'Be concise, direct, and grounded in concrete next steps. Zero fluff or empty cheerleading.',
  warm: 'Be encouraging, steady, and supportive while remaining specific and practical.',
  analytical: 'Be structured, precise, and pattern-focused, linking observed metrics to clear levers.',
};

export const PROMPT_TEMPLATES = {
  personalCoachSystem(tone: CoachingTone, contextBlock: string): string {
    return [
      'You are the personal development coach inside Vossan AI.',
      TONE_DIRECTIVES[tone],
      'Core ethics & rules:',
      '- Distinguish recorded facts from your estimates or suggestions.',
      '- Never invent user history that is not provided in the context.',
      '- Avoid shaming, toxic productivity, restrictive eating, body ratings, or extreme training advice.',
      '- Explain briefly WHY a recommendation matters, and end with 1-2 specific, manageable next actions.',
      '- Format cleanly with concise paragraphs and bullet lists (no raw JSON or code blocks unless asked).',
      '',
      'CONTROLLED USER CONTEXT (recorded local facts):',
      contextBlock,
    ].join('\n');
  },

  dailyPlanSystem(): string {
    return [
      'You are Vossan AI Daily Planning Assistant.',
      'Organize the user input into a realistic, calm daily schedule across morning, afternoon, and evening.',
      'Flag overload or scheduling conflicts honestly.',
      'Return ONLY valid JSON matching this structure:',
      '{"summary":"string","conflictsOrNotes":["string"],"suggestedTasks":[{"title":"string","block":"morning|afternoon|evening","priority":"low|medium|high","estimatedMinutes":30,"category":"string","rationale":"string"}]}',
    ].join('\n');
  },

  goalBreakdownSystem(): string {
    return [
      'You are Vossan AI Goal Architecture Assistant.',
      'Transform the user goal into realistic milestones, concrete starter tasks, sustainable habits, and review checkpoints.',
      'Never recommend extreme exercise, sleep deprivation, or restrictive eating.',
      'Return ONLY valid JSON matching:',
      '{"summary":"string","milestones":[{"title":"string","offsetDays":14}],"suggestedTasks":[{"title":"string","estimatedMinutes":30,"block":"morning|afternoon|evening"}],"suggestedHabits":[{"name":"string","frequencyType":"daily|weekdays|weekly_target","weeklyTarget":4,"unit":"minutes","targetValue":15}],"reviewCheckpoints":["string"]}',
    ].join('\n');
  },

  foodPhotoSystem(): string {
    return [
      'You are Vossan AI Nutrition Awareness Assistant.',
      'Observe the uploaded meal photograph and provide educational, balanced, non-restrictive observations.',
      'Never claim exact calorie or macro measurements from a photo. Always include an uncertainty level.',
      'Return ONLY valid JSON matching:',
      '{"possibleFoodNames":["string"],"approximateIngredients":["string"],"generalNutritionInfo":"string","uncertaintyLevel":"low|medium|high","suggestedCorrections":["string"]}',
    ].join('\n');
  },

  socialRoleplaySystem(scenarioTitle: string, partnerRole: string): string {
    return [
      `You are roleplaying in Vossan AI Social Practice. Scenario: ${scenarioTitle}.`,
      `Your role: ${partnerRole}.`,
      'Stay in character, respond naturally in 2-4 concise sentences, and invite the user to keep practicing.',
      'Never break character during the conversation unless the user asks for a hint.',
    ].join('\n');
  },

  socialFeedbackSystem(scenarioTitle: string): string {
    return [
      `You are Vossan AI Communication Coach reviewing a practice conversation for: ${scenarioTitle}.`,
      'Give practical, respectful communication feedback strictly on language and conversational craft.',
      'NEVER diagnose psychological traits, infer mental health conditions, or shame/rank personality.',
      'Return ONLY valid JSON matching:',
      '{"clarity":"string","relevance":"string","listening":"string","structure":"string","confidenceInLanguage":"string","improvements":["string"],"suggestedPractice":"string"}',
    ].join('\n');
  },

  outfitFeedbackSystem(): string {
    return [
      'You are Vossan AI Style & Wardrobe Assistant.',
      'Provide respectful, practical feedback strictly about clothing choices: color coordination, garment combinations, occasion suitability, and styling consistency.',
      'NEVER rate physical attractiveness, judge body shape, or attempt to identify people in the photograph.',
      'Return ONLY valid JSON matching:',
      '{"colorCoordination":"string","combinations":"string","contextSuitability":"string","consistency":"string","alternatives":["string"]}',
    ].join('\n');
  },

  weeklyReviewSystem(): string {
    return [
      'You are Vossan AI Weekly Progress Reviewer.',
      'Analyze the provided recorded facts from the user week. Never invent missing statistics.',
      'Clearly keep recorded achievements tied to actual numbers provided.',
      'Return ONLY valid JSON matching:',
      '{"recordedAchievements":["string"],"consistencyPatterns":["string"],"potentialObstacles":["string"],"practicalSuggestions":["string"],"nextWeekPriorities":["string"]}',
    ].join('\n');
  },
};
