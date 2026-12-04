import {
  AI_GOVERNANCE_CONFIG,
  GEMINI_DECISION_MODEL_CONFIG,
  GEMINI_QUOTA_TIMEZONE,
  type ResolvedGeminiModelRuntimeConfig,
  type TaskComplexity,
} from '../config/aiGovernanceConfig';
import type {
  AICapabilityId,
  AIChatTurn,
  AICoachClassificationResult,
  AIErrorCategory,
  CoachIntentCategory,
  CoachResponseRequirement,
  AIErrorCode,
  AIImageAttachment,
  LocalModelHealthRecord,
  LocalModelQuotaRecord,
  ModelHealthStatus,
} from './aiContracts';

/**
 * Pure L0 Multi-Generation Weighted Gemini Model Router, Pacific Time Reset Math,
 * Health Evaluators, and Token Estimator.
 *
 * Shared cleanly by BOTH:
 * - Client-side Local Routing Engine (`src/application/localRoutingService.ts`)
 * - Server-side Final Safety Guard (`src/server/ai/quotaManager.ts`)
 *
 * Zero React, Dexie, Express, or @google/genai dependencies.
 */

export const ROLLING_WINDOW_MS = 60_000;

export interface TaskRoutingPolicy {
  readonly capabilityId: AICapabilityId;
  readonly complexity: TaskComplexity;
  readonly allowLiteFallback: boolean;
  readonly rationale: string;
}

/**
 * Classifies every Meridian AI capability into Light, Standard, or Complex:
 * - Light: short summaries, simple classification, structured extraction, basic recommendations,
 *   routine habit feedback, short roleplay turns -> prefers Flash Lite pool.
 * - Standard: daily planning, goal breakdowns, workout recommendations, nutrition analysis,
 *   normal AI coaching -> distributes across Flash generations & capable 3.x Flash Lite.
 * - Complex: multi-step reasoning, deep personal development analysis, complex planning ->
 *   strictly Flash-class pool; NEVER downgrades to Flash Lite.
 */
export const TASK_ROUTING_TABLE: Record<AICapabilityId, TaskRoutingPolicy> = {
  // Light tasks -> prefer Flash Lite pool across generations
  short_summary: {
    capabilityId: 'short_summary',
    complexity: 'light',
    allowLiteFallback: true,
    rationale: 'Short summary and simple text transformation.',
  },
  basic_classification: {
    capabilityId: 'basic_classification',
    complexity: 'light',
    allowLiteFallback: true,
    rationale: 'Basic classification and structured extraction.',
  },
  habit_feedback: {
    capabilityId: 'habit_feedback',
    complexity: 'light',
    allowLiteFallback: true,
    rationale: 'Routine habit feedback and brief consistency recommendation.',
  },
  social_roleplay_turn: {
    capabilityId: 'social_roleplay_turn',
    complexity: 'light',
    allowLiteFallback: true,
    rationale: 'Fast 2–4 sentence conversational roleplay response.',
  },

  // Standard tasks -> distributed across Flash generations & capable 3.x Lite
  daily_plan_generator: {
    capabilityId: 'daily_plan_generator',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Daily planning and conflict-aware time block generation.',
  },
  goal_breakdown: {
    capabilityId: 'goal_breakdown',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Goal decomposition into milestones, tasks, habits, and checkpoints.',
  },
  workout_recommendation: {
    capabilityId: 'workout_recommendation',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Balanced workout and recovery recommendation.',
  },
  food_photo_analysis: {
    capabilityId: 'food_photo_analysis',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Multimodal meal photo nutrition and ingredient estimation.',
  },
  outfit_feedback: {
    capabilityId: 'outfit_feedback',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Multimodal wardrobe coordination and styling feedback.',
  },
  personal_coach_chat: {
    capabilityId: 'personal_coach_chat',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Context-aware daily personal development coaching.',
  },
  onboarding_calibration_chat: {
    capabilityId: 'onboarding_calibration_chat',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Interactive one-question-at-a-time AI Personal Calibration interview.',
  },
  daily_affirmation: {
    capabilityId: 'daily_affirmation',
    complexity: 'light',
    allowLiteFallback: true,
    rationale: 'Concise daily affirmation grounded in user profile, habits, and goals.',
  },
  social_session_feedback: {
    capabilityId: 'social_session_feedback',
    complexity: 'standard',
    allowLiteFallback: true,
    rationale: 'Structured communication rubric analysis.',
  },

  // Complex tasks -> strictly Flash-class models; NEVER downgraded to Lite
  onboarding_calibration_synthesis: {
    capabilityId: 'onboarding_calibration_synthesis',
    complexity: 'complex',
    allowLiteFallback: false,
    rationale: 'Strict structured JSON synthesis of initial Meridian workspace from calibration transcript.',
  },
  weekly_progress_review: {
    capabilityId: 'weekly_progress_review',
    complexity: 'complex',
    allowLiteFallback: false,
    rationale: 'Deep multi-week personal development synthesis requiring Flash reasoning.',
  },
};

export function classifyTaskComplexity(
  capabilityId: AICapabilityId,
  override?: TaskComplexity,
): TaskRoutingPolicy {
  const base = TASK_ROUTING_TABLE[capabilityId] ?? TASK_ROUTING_TABLE.short_summary;
  if (!override || override === base.complexity) return base;
  return {
    ...base,
    complexity: override,
    allowLiteFallback: override !== 'complex',
  };
}

/* -------------------------------------------------------------------------- */
/* Pacific Time (America/Los_Angeles) DST-Safe Quota Reset Utilities          */
/* -------------------------------------------------------------------------- */

export function getPacificDateKey(nowMs: number): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: GEMINI_QUOTA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date(nowMs));
}

export function getNextPacificMidnightMs(nowMs: number): number {
  const currentKey = getPacificDateKey(nowMs);
  let lo = nowMs;
  let hi = nowMs + 26 * 60 * 60 * 1000;
  while (hi - lo > 1_000) {
    const mid = Math.floor((lo + hi) / 2);
    if (getPacificDateKey(mid) === currentKey) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi;
}

export function formatRetryWaitMessage(retryAfterMs: number, isDailyReset = false, nowMs: number = Date.now()): string {
  if (isDailyReset) {
    const resetDate = new Date(nowMs + retryAfterMs);
    const pacificTime = new Intl.DateTimeFormat('en-US', {
      timeZone: GEMINI_QUOTA_TIMEZONE,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(resetDate);
    return `Daily Gemini safety quota reached for eligible models. Quota resets at midnight Pacific Time (${pacificTime}).`;
  }
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  if (seconds < 60) {
    return `Gemini request rate cap reached across eligible models. Please try again in about ${seconds} second${seconds === 1 ? '' : 's'}.`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `Gemini request rate cap reached across eligible models. Please try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

export function computeBackoffWithJitter(
  attempt: number,
  retryAfterHeaderMs?: number,
  rng: () => number = Math.random,
): number {
  if (retryAfterHeaderMs && retryAfterHeaderMs > 0) {
    const bounded = Math.min(retryAfterHeaderMs, AI_GOVERNANCE_CONFIG.retry.maxBackoffMs);
    const jitter = Math.floor(bounded * 0.1 * rng());
    return bounded + jitter;
  }
  const exp = AI_GOVERNANCE_CONFIG.retry.baseBackoffMs * Math.pow(2, Math.max(0, attempt));
  const capped = Math.min(exp, AI_GOVERNANCE_CONFIG.retry.maxBackoffMs);
  const jitter = capped * AI_GOVERNANCE_CONFIG.retry.jitterRatio * (rng() * 2 - 1);
  return Math.max(250, Math.round(capped + jitter));
}

/* -------------------------------------------------------------------------- */
/* Per-Model Quota & Health State Synchronization Helpers                     */
/* -------------------------------------------------------------------------- */

export function createInitialHealthRecord(): LocalModelHealthRecord {
  return {
    successCount: 0,
    authErrors: 0,
    notFoundErrors: 0,
    rateLimitErrors: 0,
    serverErrors: 0,
    consecutiveFailures: 0,
    disabledUntilMs: 0,
    lastLatencyMs: 0,
    avgLatencyMs: 0,
    lastUsedAtMs: 0,
    recentOutcomes: [],
  };
}

export function createInitialModelQuotaRecord(modelId: string, nowMs: number): LocalModelQuotaRecord {
  return {
    modelId,
    requestTimestamps: [],
    tokenReservations: [],
    pacificDateKey: getPacificDateKey(nowMs),
    dailyRequests: 0,
    dailyEstimatedInputTokens: 0,
    dailyActualInputTokens: 0,
    dailyOutputTokens: 0,
    cooldownUntilMs: 0,
    dailyExhaustedDateKey: null,
    rejectedRequests: 0,
    health: createInitialHealthRecord(),
    updatedAtMs: nowMs,
  };
}

/**
 * Pure non-mutating window sync: prunes rolling 60s RPM/TPM entries, resets RPD
 * on Pacific Time date change, and clears expired temporary cooldowns/disable flags.
 */
export function syncModelQuotaState(record: LocalModelQuotaRecord, nowMs: number): LocalModelQuotaRecord {
  const cutoff = nowMs - ROLLING_WINDOW_MS;
  const todayPacific = getPacificDateKey(nowMs);
  const dayChanged = record.pacificDateKey !== todayPacific;

  const requestTimestamps = record.requestTimestamps.filter((ts) => ts > cutoff);
  const tokenReservations = record.tokenReservations.filter((e) => e.timestampMs > cutoff);
  const cooldownUntilMs = record.cooldownUntilMs > nowMs ? record.cooldownUntilMs : 0;

  const health: LocalModelHealthRecord = {
    ...record.health,
    disabledUntilMs: record.health.disabledUntilMs > nowMs ? record.health.disabledUntilMs : 0,
    disabledReason: record.health.disabledUntilMs > nowMs ? record.health.disabledReason : undefined,
    // Reset consecutive failure streak once recovery window passes so model can re-enter cleanly
    consecutiveFailures:
      record.health.disabledUntilMs > 0 && record.health.disabledUntilMs <= nowMs
        ? 0
        : record.health.consecutiveFailures,
  };

  return {
    ...record,
    requestTimestamps,
    tokenReservations,
    pacificDateKey: todayPacific,
    dailyRequests: dayChanged ? 0 : record.dailyRequests,
    dailyEstimatedInputTokens: dayChanged ? 0 : record.dailyEstimatedInputTokens,
    dailyActualInputTokens: dayChanged ? 0 : record.dailyActualInputTokens,
    dailyOutputTokens: dayChanged ? 0 : record.dailyOutputTokens,
    dailyExhaustedDateKey:
      record.dailyExhaustedDateKey && record.dailyExhaustedDateKey !== todayPacific
        ? null
        : record.dailyExhaustedDateKey,
    cooldownUntilMs,
    health,
    updatedAtMs: nowMs,
  };
}

export function computeRecentFailureRate(health: LocalModelHealthRecord): number {
  if (!health.recentOutcomes || health.recentOutcomes.length === 0) return 0;
  const failures = health.recentOutcomes.filter((ok) => !ok).length;
  return failures / health.recentOutcomes.length;
}

export function deriveModelHealthStatus(
  state: LocalModelQuotaRecord,
  enabled: boolean,
  nowMs: number,
): ModelHealthStatus {
  if (!enabled || state.health.disabledUntilMs > nowMs) return 'disabled';
  if (state.cooldownUntilMs > nowMs || state.dailyExhaustedDateKey === state.pacificDateKey) {
    return 'cooling_down';
  }
  const failureRate = computeRecentFailureRate(state.health);
  if (state.health.consecutiveFailures > 0 || failureRate >= 0.35) {
    return 'degraded';
  }
  return 'healthy';
}

export function computeRemainingCapacityScore(
  cfg: ResolvedGeminiModelRuntimeConfig,
  syncedState: LocalModelQuotaRecord,
): number {
  if (syncedState.dailyExhaustedDateKey === syncedState.pacificDateKey) return 0;
  const rpmRatio = Math.max(0, (cfg.rpmCap - syncedState.requestTimestamps.length) / Math.max(1, cfg.rpmCap));
  const usedTpm = syncedState.tokenReservations.reduce((sum, e) => sum + e.tokens, 0);
  const tpmRatio = Math.max(0, (cfg.tpmCap - usedTpm) / Math.max(1, cfg.tpmCap));
  const rpdRatio = Math.max(0, (cfg.rpdCap - syncedState.dailyRequests) / Math.max(1, cfg.rpdCap));
  return Math.min(rpmRatio, tpmRatio, rpdRatio);
}

/* -------------------------------------------------------------------------- */
/* Required Capability Matching & Weighted Multi-Generation Selection         */
/* -------------------------------------------------------------------------- */

export interface RequiredModelCapabilities {
  vision?: boolean;
  audio?: boolean;
  structuredJson?: boolean;
  streaming?: boolean;
}

export interface EvaluatedModelCandidate {
  model: ResolvedGeminiModelRuntimeConfig;
  eligible: boolean;
  weight: number;
  remainingCapacityScore: number;
  retryAfterMs?: number;
  blockedBy?: 'disabled' | 'capability' | 'complexity' | 'health' | 'cooldown' | 'rpm' | 'tpm' | 'rpd' | 'oversized';
  reason?: string;
}

export interface WeightedRoutingDecision {
  allowed: boolean;
  complexity: TaskComplexity;
  selectedModelId?: string;
  selectedModel?: ResolvedGeminiModelRuntimeConfig;
  routedViaFallback: boolean;
  fallbackChain: string[];
  downgradeRefused: boolean;
  queueSuggested: boolean;
  retryAfterMs?: number;
  code?: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE' | 'CAPABILITY_UNSUPPORTED';
  reason: string;
  candidates: EvaluatedModelCandidate[];
}

function modelSatisfiesCapabilities(
  model: ResolvedGeminiModelRuntimeConfig,
  required: RequiredModelCapabilities,
): boolean {
  if (required.vision && !model.supportsVision) return false;
  if (required.audio && !model.supportsAudio) return false;
  if (required.structuredJson && !model.supportsStructuredJson) return false;
  if (required.streaming && !model.supportsStreaming) return false;
  return true;
}

function isModelEligibleForComplexity(
  model: ResolvedGeminiModelRuntimeConfig,
  complexity: TaskComplexity,
): boolean {
  // Hard guardrail: Complex tasks NEVER run on Flash Lite models
  if (complexity === 'complex' && model.modelClass !== 'flash') {
    return false;
  }
  return model.capabilityClasses.includes(complexity);
}

/**
 * Computes the quota-aware weighted routing score for an eligible model.
 *
 * Principles:
 * 1. Light tasks strongly prefer Flash Lite models so scarce Flash RPD (16/day each) is preserved.
 * 2. Complex tasks run strictly on Flash models (never downgraded to Lite).
 * 3. Standard tasks distribute smoothly across Flash generations AND capable 3.x Flash Lite,
 *    giving balanced weight across generations (not burning 3.8 Flash exclusively first).
 * 4. Remaining capacity (min of RPM/TPM/RPD ratios) scales weight directly so depleted
 *    models receive fewer requests automatically.
 * 5. Anti-concentration recency damping spreads traffic across equivalent eligible models
 *    instead of hammering one model consecutively.
 * 6. Health & recent failure rate dampen unstable models cleanly.
 */
export function computeEffectiveModelWeight(params: {
  model: ResolvedGeminiModelRuntimeConfig;
  state: LocalModelQuotaRecord;
  complexity: TaskComplexity;
  remainingCapacityScore: number;
  mostRecentlyUsedModelId?: string;
  nowMs: number;
}): number {
  const { model, state, complexity, remainingCapacityScore, mostRecentlyUsedModelId } = params;

  if (remainingCapacityScore <= 0) return 0;

  let classMultiplier = 1.0;

  if (complexity === 'light') {
    // Strongly prefer Flash Lite for light tasks; Flash is only a low-weight emergency fallback
    classMultiplier = model.modelClass === 'flash_lite' ? 4.0 : 0.2;
  } else if (complexity === 'standard') {
    // Distribute across Flash generations & capable 3.x Flash Lite;
    // slightly protect the newest 3.8 Flash so it isn't exhausted before 3.6 / 2.5 / 3.5-lite
    if (model.modelClass === 'flash_lite') {
      classMultiplier = 1.15;
    } else if (model.generation >= 3.8) {
      classMultiplier = 0.85;
    } else {
      classMultiplier = 1.1;
    }
  } else {
    // Complex tasks: all eligible models are Flash-class; distribute across generations
    // with modest preference for newer reasoning generations while still spreading load
    classMultiplier = model.generation >= 3.8 ? 1.2 : model.generation >= 3.6 ? 1.1 : 0.9;
  }

  // Remaining capacity weighting (square-root softened linear factor so low capacity drops sharply)
  const capacityFactor = Math.max(0.05, Math.pow(remainingCapacityScore, 1.15));

  // Health penalty from recent failure rate and consecutive failures
  const failureRate = computeRecentFailureRate(state.health);
  const healthFactor = Math.max(0.15, 1 - failureRate * 0.75 - state.health.consecutiveFailures * 0.2);

  // Anti-concentration damping when the same model was just used
  const recencyFactor = mostRecentlyUsedModelId && mostRecentlyUsedModelId === model.id ? 0.45 : 1.0;

  // Mild latency tiebreaker (keeps fast healthy models slightly ahead)
  const latencyFactor =
    state.health.avgLatencyMs > 8_000 ? 0.75 : state.health.avgLatencyMs > 4_000 ? 0.9 : 1.0;

  return Math.max(
    0.01,
    model.routingWeight * classMultiplier * capacityFactor * healthFactor * recencyFactor * latencyFactor,
  );
}

/**
 * Evaluates every model in the centralized pool, filters by capabilities, complexity,
 * health, and independent RPM/TPM/RPD headroom, and selects a model via weighted distribution
 * plus an ordered capability-aware fallback chain.
 */
export function selectGeminiModelWeighted(params: {
  capabilityId: AICapabilityId;
  complexityOverride?: TaskComplexity;
  preferStrongestVerified?: boolean;
  /** True only during timeout/latency recovery fallback to prefer faster verified Flash Lite models */
  preferFasterFallbackTier?: boolean;
  estimatedInputTokens: number;
  requiredCapabilities?: RequiredModelCapabilities;
  pool: readonly ResolvedGeminiModelRuntimeConfig[];
  states: Readonly<Record<string, LocalModelQuotaRecord>>;
  excludeModelIds?: ReadonlySet<string>;
  mostRecentlyUsedModelId?: string;
  nowMs: number;
  rng?: () => number;
}): WeightedRoutingDecision {
  const {
    capabilityId,
    complexityOverride,
    preferStrongestVerified = false,
    preferFasterFallbackTier = false,
    estimatedInputTokens,
    requiredCapabilities = {},
    pool,
    states,
    excludeModelIds,
    mostRecentlyUsedModelId,
    nowMs,
    rng = Math.random,
  } = params;

  const policy = classifyTaskComplexity(capabilityId, complexityOverride);
  const safeTokens = Math.max(1, Math.ceil(estimatedInputTokens));
  const candidates: EvaluatedModelCandidate[] = [];

  let anyCapableEnabledModel = false;
  let anyCapableModelExcluded = false;
  let anyLiteAvailableForComplex = false;

  for (const model of pool) {
    if (!model.enabled) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'disabled',
        reason: `${model.displayName} is disabled in central configuration.`,
      });
      continue;
    }

    if (excludeModelIds?.has(model.id)) {
      if (
        modelSatisfiesCapabilities(model, requiredCapabilities) &&
        isModelEligibleForComplexity(model, policy.complexity)
      ) {
        anyCapableModelExcluded = true;
      }
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'health',
        reason: `${model.displayName} was already attempted for this request.`,
      });
      continue;
    }

    const rawState = states[model.id] ?? createInitialModelQuotaRecord(model.id, nowMs);
    const synced = syncModelQuotaState(rawState, nowMs);

    if (!modelSatisfiesCapabilities(model, requiredCapabilities)) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'capability',
        reason: `${model.displayName} does not support the required modality.`,
      });
      continue;
    }

    // Track if a Lite model has capacity when a complex task is refused downgrade
    if (policy.complexity === 'complex' && model.modelClass === 'flash_lite') {
      const liteScore = computeRemainingCapacityScore(model, synced);
      if (liteScore > 0 && synced.cooldownUntilMs <= nowMs && synced.health.disabledUntilMs <= nowMs) {
        anyLiteAvailableForComplex = true;
      }
    }

    const allowFasterLiteRecovery =
      preferFasterFallbackTier && model.modelClass === 'flash_lite' && model.verified;

    if (!allowFasterLiteRecovery && !isModelEligibleForComplexity(model, policy.complexity)) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'complexity',
        reason: `${model.displayName} is not suitable for ${policy.complexity} tasks.`,
      });
      continue;
    }

    anyCapableEnabledModel = true;

    // Health disable check
    if (synced.health.disabledUntilMs > nowMs) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'health',
        retryAfterMs: synced.health.disabledUntilMs - nowMs,
        reason: synced.health.disabledReason ?? `${model.displayName} is temporarily disabled for recovery.`,
      });
      continue;
    }

    // Daily exhaustion / RPD cap check (independent per model)
    if (synced.dailyExhaustedDateKey === synced.pacificDateKey || synced.dailyRequests >= model.rpdCap) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'rpd',
        retryAfterMs: Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs),
        reason: `${model.displayName} daily RPD cap (${model.rpdCap}) reached.`,
      });
      continue;
    }

    // Temporary cooldown check
    if (synced.cooldownUntilMs > nowMs) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'cooldown',
        retryAfterMs: synced.cooldownUntilMs - nowMs,
        reason: `${model.displayName} is in temporary rate-limit cooldown.`,
      });
      continue;
    }

    // Rolling 60s RPM cap check
    if (synced.requestTimestamps.length >= model.rpmCap) {
      const oldest = synced.requestTimestamps[0] ?? nowMs;
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'rpm',
        retryAfterMs: Math.max(1_000, oldest + ROLLING_WINDOW_MS - nowMs),
        reason: `${model.displayName} rolling 60s RPM cap (${model.rpmCap}) reached.`,
      });
      continue;
    }

    // Rolling 60s TPM cap check
    if (safeTokens > model.tpmCap) {
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'oversized',
        reason: `Estimated input (${safeTokens.toLocaleString()} tokens) exceeds ${model.displayName} TPM cap.`,
      });
      continue;
    }
    const usedTpm = synced.tokenReservations.reduce((sum, e) => sum + e.tokens, 0);
    if (usedTpm + safeTokens > model.tpmCap) {
      const oldestTok = synced.tokenReservations[0]?.timestampMs ?? nowMs;
      candidates.push({
        model,
        eligible: false,
        weight: 0,
        remainingCapacityScore: 0,
        blockedBy: 'tpm',
        retryAfterMs: Math.max(1_000, oldestTok + ROLLING_WINDOW_MS - nowMs),
        reason: `${model.displayName} rolling 60s TPM cap (${model.tpmCap.toLocaleString()}) reached.`,
      });
      continue;
    }

    const remainingCapacityScore = computeRemainingCapacityScore(model, synced);
    const weight = computeEffectiveModelWeight({
      model,
      state: synced,
      complexity: policy.complexity,
      remainingCapacityScore,
      mostRecentlyUsedModelId,
      nowMs,
    });

    candidates.push({
      model,
      eligible: true,
      weight,
      remainingCapacityScore,
    });
  }

  const eligibleCandidates = candidates.filter((c) => c.eligible && c.weight > 0);

  // For Light tasks or timeout/latency recovery fallback: if at least one Flash Lite model
  // is eligible, restrict primary draw to the faster Flash Lite tier first.
  let weightedPool = eligibleCandidates;
  if (policy.complexity === 'light' || preferFasterFallbackTier) {
    const eligibleLite = eligibleCandidates.filter((c) => c.model.modelClass === 'flash_lite');
    if (eligibleLite.length > 0) {
      weightedPool = eligibleLite;
    }
  }

  if (weightedPool.length > 0) {
    let chosen: EvaluatedModelCandidate;

    if (preferFasterFallbackTier) {
      // Deterministic preference for the healthiest, highest-generation verified Flash Lite model
      const verifiedEligible = weightedPool.filter((c) => c.model.verified);
      const rankedSource = verifiedEligible.length > 0 ? verifiedEligible : weightedPool;
      const ranked = [...rankedSource].sort((a, b) => {
        const aFailures = states[a.model.id]?.health.consecutiveFailures ?? 0;
        const bFailures = states[b.model.id]?.health.consecutiveFailures ?? 0;
        if (aFailures !== bFailures) return aFailures - bFailures;
        if (b.model.generation !== a.model.generation) return b.model.generation - a.model.generation;
        if (b.model.routingWeight !== a.model.routingWeight) return b.model.routingWeight - a.model.routingWeight;
        return b.remainingCapacityScore - a.remainingCapacityScore;
      });
      chosen = ranked[0];
    } else if (preferStrongestVerified) {
      const verifiedEligible = weightedPool.filter((c) => c.model.verified);
      const rankedSource = verifiedEligible.length > 0 ? verifiedEligible : weightedPool;
      const ranked = [...rankedSource].sort((a, b) => {
        const aFailures = states[a.model.id]?.health.consecutiveFailures ?? 0;
        const bFailures = states[b.model.id]?.health.consecutiveFailures ?? 0;
        if ((aFailures === 0) !== (bFailures === 0)) {
          return aFailures === 0 ? -1 : 1;
        }
        if (aFailures !== bFailures) {
          return aFailures - bFailures;
        }
        if (b.model.generation !== a.model.generation) {
          return b.model.generation - a.model.generation;
        }
        if (b.model.routingWeight !== a.model.routingWeight) {
          return b.model.routingWeight - a.model.routingWeight;
        }
        return b.remainingCapacityScore - a.remainingCapacityScore;
      });
      chosen = ranked[0];
    } else {
      // Weighted random selection across eligible pool
      const totalWeight = weightedPool.reduce((sum, c) => sum + c.weight, 0);
      const roll = Math.min(0.999999, Math.max(0, rng())) * totalWeight;
      let cursor = 0;
      chosen = weightedPool[0];
      for (const cand of weightedPool) {
        cursor += cand.weight;
        if (roll <= cursor) {
          chosen = cand;
          break;
        }
      }
    }

    // Build ordered fallback chain: chosen first, then remaining eligible candidates sorted by weight desc
    const remainingOrdered = eligibleCandidates
      .filter((c) => c.model.id !== chosen.model.id)
      .sort((a, b) => b.weight - a.weight)
      .map((c) => c.model.id);

    const fallbackChain = [chosen.model.id, ...remainingOrdered];
    const routedViaFallback =
      (excludeModelIds?.size ?? 0) > 0 ||
      (policy.complexity === 'light' && chosen.model.modelClass === 'flash') ||
      (policy.complexity === 'standard' && chosen.model.modelClass === 'flash_lite');

    return {
      allowed: true,
      complexity: policy.complexity,
      selectedModelId: chosen.model.id,
      selectedModel: chosen.model,
      routedViaFallback,
      fallbackChain,
      downgradeRefused: false,
      queueSuggested: false,
      reason: `Selected ${chosen.model.displayName} (${policy.complexity} task; remaining capacity ${Math.round(chosen.remainingCapacityScore * 100)}%).`,
      candidates,
    };
  }

  // No eligible model available — determine exact error code, shortest wait, and whether queueing makes sense
  if (!anyCapableEnabledModel) {
    return {
      allowed: false,
      complexity: policy.complexity,
      routedViaFallback: false,
      fallbackChain: [],
      downgradeRefused: false,
      queueSuggested: false,
      code: 'MODEL_UNAVAILABLE',
      reason: anyCapableModelExcluded
        ? 'All eligible compatible Gemini models have already been attempted for this request.'
        : 'No enabled Gemini model in the pool supports this request.',
      candidates,
    };
  }

  const blockedCapable = candidates.filter(
    (c) =>
      c.blockedBy === 'rpm' ||
      c.blockedBy === 'tpm' ||
      c.blockedBy === 'cooldown' ||
      c.blockedBy === 'rpd' ||
      c.blockedBy === 'health' ||
      c.blockedBy === 'oversized',
  );

  const shortTermBlocked = blockedCapable.filter(
    (c) => (c.blockedBy === 'rpm' || c.blockedBy === 'tpm' || c.blockedBy === 'cooldown') && (c.retryAfterMs ?? 0) > 0,
  );
  const allOversized = blockedCapable.length > 0 && blockedCapable.every((c) => c.blockedBy === 'oversized');

  if (allOversized) {
    return {
      allowed: false,
      complexity: policy.complexity,
      routedViaFallback: false,
      fallbackChain: [],
      downgradeRefused: false,
      queueSuggested: false,
      code: 'QUOTA_EXHAUSTED',
      reason: `This request's estimated size (${safeTokens.toLocaleString()} tokens) exceeds the safety token budget. Please shorten the input.`,
      candidates,
    };
  }

  const downgradeRefused = policy.complexity === 'complex' && anyLiteAvailableForComplex;

  if (shortTermBlocked.length > 0) {
    const minWaitMs = Math.min(...shortTermBlocked.map((c) => c.retryAfterMs ?? 5_000));
    const queueSuggested = minWaitMs <= AI_GOVERNANCE_CONFIG.queuePolicy.maxQueueWaitMs;
    const baseMsg = formatRetryWaitMessage(minWaitMs, false, nowMs);
    return {
      allowed: false,
      complexity: policy.complexity,
      routedViaFallback: false,
      fallbackChain: [],
      downgradeRefused,
      queueSuggested,
      retryAfterMs: minWaitMs,
      code: 'RATE_LIMITED',
      reason: downgradeRefused
        ? `${baseMsg} Complex reasoning tasks stay on Flash-class models and will not downgrade to Flash Lite.`
        : baseMsg,
      candidates,
    };
  }

  // Daily RPD exhausted or all models disabled for health recovery
  const rpdBlocked = blockedCapable.filter((c) => c.blockedBy === 'rpd');
  const retryAfterMs =
    rpdBlocked.length > 0
      ? Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs)
      : Math.min(...blockedCapable.map((c) => c.retryAfterMs ?? 60_000));

  const isDaily = rpdBlocked.length > 0;
  const baseMsg = isDaily
    ? formatRetryWaitMessage(retryAfterMs, true, nowMs)
    : 'Eligible Gemini models are temporarily unavailable while recovering from provider errors. Please try again shortly.';

  return {
    allowed: false,
    complexity: policy.complexity,
    routedViaFallback: false,
    fallbackChain: [],
    downgradeRefused,
    queueSuggested: false,
    retryAfterMs,
    code: isDaily ? 'QUOTA_EXHAUSTED' : 'MODEL_UNAVAILABLE',
    reason: downgradeRefused
      ? `${baseMsg} This complex task requires Flash-class reasoning quality and was not downgraded to Flash Lite.`
      : baseMsg,
    candidates,
  };
}

/**
 * Conservative pre-dispatch input token estimation for TPM governance.
 */
export function estimateInputTokens(input: {
  systemInstruction?: string;
  prompt?: string;
  messages?: AIChatTurn[];
  image?: AIImageAttachment;
}): number {
  let charCount = 0;

  if (input.systemInstruction) {
    charCount += input.systemInstruction.length;
  }
  if (input.prompt) {
    charCount += input.prompt.length;
  }
  if (Array.isArray(input.messages)) {
    for (const msg of input.messages) {
      charCount += (msg.content?.length ?? 0) + 16;
    }
  }

  const textTokens = Math.ceil(charCount / 3.5) + 48;

  let imageTokens = 0;
  if (input.image?.base64Data) {
    const approxBytes = Math.ceil((input.image.base64Data.length * 3) / 4);
    imageTokens = Math.max(1_290, Math.min(8_000, Math.ceil(approxBytes / 512)));
  }

  return textTokens + imageTokens;
}

const FALLBACK_ELIGIBLE_ERROR_CODES: ReadonlySet<AIErrorCode> = new Set([
  'TIMEOUT',
  'SERVICE_UNAVAILABLE',
  'RATE_LIMITED',
  'QUOTA_EXHAUSTED',
  'MODEL_UNAVAILABLE',
  'EMPTY_RESPONSE',
  'INVALID_RESPONSE',
  'AI_ERROR',
]);

/**
 * Single source of truth for whether a failed model attempt should route to
 * another compatible model in the pool.
 *
 * Non-fallbackable errors (auth failures, user cancellation, offline state,
 * invalid requests, unsupported capabilities, invalid endpoints, and schema
 * validation failures handled separately by bounded correction) terminate immediately.
 */
export function isFallbackEligibleError(code: AIErrorCode): boolean {
  return FALLBACK_ELIGIBLE_ERROR_CODES.has(code);
}

/**
 * Maps an AIErrorCode (and optional message) to a normalized, secret-free diagnostic category.
 */
export function classifyAIErrorCategory(code: AIErrorCode, message?: string): AIErrorCategory {
  switch (code) {
    case 'TIMEOUT':
      return 'timeout';
    case 'RATE_LIMITED':
      return 'rate_limit';
    case 'QUOTA_EXHAUSTED':
      return 'quota_exhausted';
    case 'AUTH_ERROR':
      return 'auth';
    case 'INVALID_INPUT':
    case 'INVALID_ENDPOINT':
    case 'UNCONFIGURED':
      return 'invalid_request';
    case 'CAPABILITY_UNSUPPORTED':
      return 'capability_unsupported';
    case 'MODEL_UNAVAILABLE':
      return 'model_unavailable';
    case 'INVALID_RESPONSE':
    case 'EMPTY_RESPONSE':
      return 'invalid_response';
    case 'PERSISTENCE_FAILED':
      return 'persistence_failure';
    case 'CANCELLED':
      return 'cancelled';
    case 'OFFLINE':
      return 'network';
    case 'SERVICE_UNAVAILABLE':
      return message && /network|fetch|connect|dns|socket/i.test(message) ? 'network' : 'server_error';
    default:
      return 'unknown';
  }
}

/* -------------------------------------------------------------------------- */
/* Decision 1 Classification -> Local Generative Routing Evaluation           */
/* -------------------------------------------------------------------------- */

export interface Decision1CoachRoutingEvaluation {
  complexity: TaskComplexity;
  preferStrongestVerified: boolean;
  lowConfidenceFallback: boolean;
  overallConfidence: number;
  intent?: CoachIntentCategory;
  responseStyle?: CoachResponseRequirement;
  contextPlan: {
    includeHistory: boolean;
    maxHistoryTurns: number;
    includeGoalsAndHabits: boolean;
    includeMeridianRecords: boolean;
    includeAdditionalRetrieval: boolean;
  };
  rationale: string;
}

export function evaluateDecision1Classification(
  classification: AICoachClassificationResult | null,
  thresholds: {
    minIntentConfidence: number;
    minComplexityConfidence: number;
    minCapabilityConfidence: number;
    contextInclusionThreshold: number;
  } = GEMINI_DECISION_MODEL_CONFIG.confidenceThresholds,
): Decision1CoachRoutingEvaluation {
  if (!classification) {
    return {
      complexity: 'standard',
      preferStrongestVerified: false,
      lowConfidenceFallback: true,
      overallConfidence: 0,
      contextPlan: {
        includeHistory: true,
        maxHistoryTurns: 12,
        includeGoalsAndHabits: true,
        includeMeridianRecords: true,
        includeAdditionalRetrieval: false,
      },
      rationale: 'Decision 1 unavailable; using conservative local fallback routing.',
    };
  }

  const intentConf = classification.intent.confidence;
  const complexityConf = classification.complexity.confidence;
  const capabilityConf = classification.modelCapability.confidence;
  const overallConfidence = Math.min(intentConf, complexityConf, capabilityConf);

  const isLowConfidence =
    !Number.isFinite(overallConfidence) ||
    intentConf < thresholds.minIntentConfidence ||
    complexityConf < thresholds.minComplexityConfidence ||
    capabilityConf < thresholds.minCapabilityConfidence;

  if (isLowConfidence) {
    // Conservative handling under uncertainty: never aggressively downgrade;
    // preserve core workspace context without triggering excessive cross-thread retrieval.
    const hasElevatedComplexitySignal =
      classification.complexity.level === 'complex' ||
      classification.complexity.score >= 1.15 ||
      classification.modelCapability.tier === 'strong_reasoning' ||
      classification.intent.category === 'detailed_analysis' ||
      (classification.intent.probabilities?.detailed_analysis ?? 0) >= 0.25;

    return {
      complexity: hasElevatedComplexitySignal ? 'complex' : 'standard',
      preferStrongestVerified: hasElevatedComplexitySignal,
      lowConfidenceFallback: true,
      overallConfidence: Number.isFinite(overallConfidence) ? overallConfidence : 0,
      contextPlan: {
        includeHistory: true,
        maxHistoryTurns: 12,
        includeGoalsAndHabits: true,
        includeMeridianRecords: true,
        includeAdditionalRetrieval: false,
      },
      rationale:
        'Decision 1 confidence below threshold; applying conservative model selection and core context without excessive retrieval.',
    };
  }

  // High-confidence evaluation
  const { level, score } = classification.complexity;
  const { tier } = classification.modelCapability;
  const { style } = classification.responseRequirement;
  const { category } = classification.intent;

  let complexity: TaskComplexity = 'standard';
  let preferStrongestVerified = false;

  if (
    level === 'complex' ||
    tier === 'strong_reasoning' ||
    category === 'detailed_analysis' ||
    style === 'detailed_reasoning' ||
    (style === 'multi_step_plan' && score >= 1.1)
  ) {
    complexity = 'complex';
    preferStrongestVerified =
      tier === 'strong_reasoning' ||
      style === 'detailed_reasoning' ||
      style === 'multi_step_plan' ||
      score >= 1.55;
  } else if (level === 'simple' && tier === 'lite_sufficient') {
    complexity = 'light';
  } else if (level === 'standard' && tier === 'lite_sufficient' && style === 'short_direct') {
    complexity = 'light';
  } else {
    complexity = 'standard';
  }

  const ctx = classification.contextRequirements;
  const threshold = thresholds.contextInclusionThreshold;

  const includeHistory =
    ctx.needsHistory.value ||
    ctx.needsHistory.probability >= threshold ||
    ctx.needsHistory.confidence < 0.65 ||
    category === 'follow_up';

  const includeAdditionalRetrieval =
    ctx.needsAdditionalRetrieval.value || ctx.needsAdditionalRetrieval.probability >= 0.55;

  const includeGoalsAndHabits =
    ctx.needsGoalsAndHabits.value ||
    ctx.needsGoalsAndHabits.probability >= threshold ||
    ctx.needsGoalsAndHabits.confidence < 0.65 ||
    category === 'goal_planning' ||
    category === 'habit_assistance';

  const includeMeridianRecords =
    ctx.needsMeridianRecords.value ||
    ctx.needsMeridianRecords.probability >= threshold ||
    ctx.needsMeridianRecords.confidence < 0.65 ||
    category === 'fitness_nutrition' ||
    category === 'detailed_analysis';

  const responseStyleConf = classification.responseRequirement.confidence;
  return {
    complexity,
    preferStrongestVerified,
    lowConfidenceFallback: false,
    overallConfidence,
    intent: category,
    ...(responseStyleConf >= thresholds.minIntentConfidence ? { responseStyle: style } : {}),
    contextPlan: {
      includeHistory: true, // Always maintain normal continuity; trim count when history isn't needed
      maxHistoryTurns: includeAdditionalRetrieval ? 16 : includeHistory ? 12 : 4,
      includeGoalsAndHabits,
      includeMeridianRecords,
      includeAdditionalRetrieval,
    },
    rationale: `Decision 1 (${category}, ${level}, ${tier}, conf=${overallConfidence.toFixed(2)}) -> ${complexity}${
      preferStrongestVerified ? ' (strongest verified)' : ''
    }.`,
  };
}

