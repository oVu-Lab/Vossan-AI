import {
  AI_GOVERNANCE_CONFIG,
  GEMINI_DECISION_MODEL_ID,
  resolveGeminiDecisionRuntimeConfig,
  resolveGeminiModelPoolRuntime,
  type ResolvedDecisionModelRuntimeConfig,
  type ResolvedGeminiModelRuntimeConfig,
} from '../../config/aiGovernanceConfig';
import type {
  AICapabilityId,
  AIErrorCode,
  AIQuotaStatus,
  DecisionModelQuotaMetrics,
  LocalModelQuotaRecord,
  ModelQuotaMetrics,
} from '../../domain/aiContracts';
import {
  computeBackoffWithJitter,
  computeRecentFailureRate,
  computeRemainingCapacityScore,
  createInitialModelQuotaRecord,
  deriveModelHealthStatus,
  formatRetryWaitMessage,
  getNextPacificMidnightMs,
  getPacificDateKey,
  ROLLING_WINDOW_MS,
  selectGeminiModelWeighted,
  syncModelQuotaState,
  type RequiredModelCapabilities,
} from '../../domain/aiRouting';

export {
  computeBackoffWithJitter,
  formatRetryWaitMessage,
  getNextPacificMidnightMs,
  getPacificDateKey,
};

/**
 * Server-Side Final Safety Guard & Independent Per-Model Quota Manager (Server-Only).
 *
 * Local-First Responsibility Split:
 * - Normal model selection, weighted distribution, cooldowns, and fallback chains run
 *   locally in the user's browser (`LocalAIRoutingService` + IndexedDB).
 * - This server module acts as the minimal final safety boundary:
 *   1. Enforces the centralized Gemini model allowlist (rejects unauthorized, deprecated,
 *      or disabled models such as unverified previews).
 *   2. Enforces independent per-model RPM, TPM, and RPD (Pacific Time, America/Los_Angeles)
 *      safety caps across all enabled generations (protecting shared API keys, multiple
 *      devices, or cleared browser storage).
 *   3. NEVER silently overrides a valid client-selected Gemini model to another model.
 *
 * Also includes a separate `CustomProviderLimiter` with conservative per-host
 * concurrency and Retry-After handling that never applies Gemini's quota caps.
 */

export interface QuotaReservationLease {
  reservationId: string;
  modelId: string;
  modelConfig: ResolvedGeminiModelRuntimeConfig;
  estimatedInputTokens: number;
  routedViaFallback: boolean;
  reconcile: (actualUsage?: { promptTokens?: number; completionTokens?: number }, latencyMs?: number) => void;
  releaseOnAbortedDispatch: () => void;
}

export interface QuotaAcquireResult {
  ok: boolean;
  lease?: QuotaReservationLease;
  reason?: string;
  code?: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE' | 'CAPABILITY_UNSUPPORTED';
  retryAfterMs?: number;
  downgradeRefused?: boolean;
}

export interface DecisionQuotaReservationLease {
  reservationId: string;
  modelId: string;
  modelConfig: ResolvedDecisionModelRuntimeConfig;
  estimatedInputTokens: number;
  reconcile: (actualInputTokens?: number, latencyMs?: number) => void;
  releaseOnAbortedDispatch: () => void;
}

export interface DecisionQuotaAcquireResult {
  ok: boolean;
  lease?: DecisionQuotaReservationLease;
  reason?: string;
  code?: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE';
  retryAfterMs?: number;
}

export interface DurableModelQuotaSnapshot {
  pacificDateKey: string;
  dailyRequests: number;
  dailyExhaustedDateKey: string | null;
  dailyActualInputTokens: number;
  dailyOutputTokens: number;
  cooldownUntilMs: number;
  disabledUntilMs: number;
  disabledReason?: string;
}

export interface DurableQuotaState {
  version: 1;
  pacificDateKey: string;
  models: Record<string, DurableModelQuotaSnapshot>;
  decisionModel: DurableModelQuotaSnapshot;
  updatedAtMs: number;
}

export class GeminiQuotaManager {
  private readonly pool: ResolvedGeminiModelRuntimeConfig[];
  private readonly poolById: Map<string, ResolvedGeminiModelRuntimeConfig>;
  private readonly decisionConfig: ResolvedDecisionModelRuntimeConfig;
  private decisionState: LocalModelQuotaRecord;
  private readonly nowProvider: () => number;
  private readonly states: Map<string, LocalModelQuotaRecord>;
  private sequence = 0;

  constructor(options?: {
    env?: Record<string, string | undefined>;
    now?: () => number;
  }) {
    const env = options?.env ?? process.env;
    this.pool = resolveGeminiModelPoolRuntime(env);
    this.poolById = new Map(this.pool.map((m) => [m.id, m]));
    this.decisionConfig = resolveGeminiDecisionRuntimeConfig(env);
    this.nowProvider = options?.now ?? (() => Date.now());
    const nowMs = this.nowProvider();
    this.decisionState = createInitialModelQuotaRecord(this.decisionConfig.id, nowMs);
    this.states = new Map(
      this.pool.map((m) => [m.id, createInitialModelQuotaRecord(m.id, nowMs)]),
    );
  }

  getModelPool(): readonly ResolvedGeminiModelRuntimeConfig[] {
    return this.pool;
  }

  getModelConfig(modelId: string): ResolvedGeminiModelRuntimeConfig | undefined {
    return this.poolById.get(modelId);
  }

  getDecisionConfig(): ResolvedDecisionModelRuntimeConfig {
    return this.decisionConfig;
  }

  /**
   * Exports strict durable quota state (RPD counters, Pacific date key, daily exhaustion,
   * and active circuit-breaker lockouts) so Durable Objects can survive eviction/restart
   * without losing daily quota enforcement.
   * Ephemeral 60s RPM/TPM sliding timestamps are intentionally excluded.
   */
  exportDurableState(): DurableQuotaState {
    const nowMs = this.nowProvider();
    const models: Record<string, DurableModelQuotaSnapshot> = {};
    for (const cfg of this.pool) {
      const state = this.getSyncedState(cfg.id, nowMs);
      models[cfg.id] = {
        pacificDateKey: state.pacificDateKey,
        dailyRequests: state.dailyRequests,
        dailyExhaustedDateKey: state.dailyExhaustedDateKey,
        dailyActualInputTokens: state.dailyActualInputTokens,
        dailyOutputTokens: state.dailyOutputTokens,
        cooldownUntilMs: state.cooldownUntilMs,
        disabledUntilMs: state.health.disabledUntilMs,
        disabledReason: state.health.disabledReason,
      };
    }
    const dec = this.getSyncedDecisionState(nowMs);
    return {
      version: 1,
      pacificDateKey: getPacificDateKey(nowMs),
      models,
      decisionModel: {
        pacificDateKey: dec.pacificDateKey,
        dailyRequests: dec.dailyRequests,
        dailyExhaustedDateKey: dec.dailyExhaustedDateKey,
        dailyActualInputTokens: dec.dailyActualInputTokens,
        dailyOutputTokens: dec.dailyOutputTokens,
        cooldownUntilMs: dec.cooldownUntilMs,
        disabledUntilMs: dec.health.disabledUntilMs,
        disabledReason: dec.health.disabledReason,
      },
      updatedAtMs: nowMs,
    };
  }

  /**
   * Restores strict durable quota state after a Durable Object cold start or eviction.
   * Automatically rolls over daily counters if the stored Pacific date key is stale.
   */
  hydrateDurableState(snapshot: DurableQuotaState | null | undefined): void {
    if (!snapshot || snapshot.version !== 1) return;
    const nowMs = this.nowProvider();
    for (const cfg of this.pool) {
      const saved = snapshot.models?.[cfg.id];
      if (!saved) continue;
      const base = createInitialModelQuotaRecord(cfg.id, nowMs);
      base.pacificDateKey = saved.pacificDateKey;
      base.dailyRequests = Math.max(0, Math.floor(saved.dailyRequests || 0));
      base.dailyExhaustedDateKey = saved.dailyExhaustedDateKey ?? null;
      base.dailyActualInputTokens = Math.max(0, Math.floor(saved.dailyActualInputTokens || 0));
      base.dailyOutputTokens = Math.max(0, Math.floor(saved.dailyOutputTokens || 0));
      base.cooldownUntilMs = Math.max(0, Math.floor(saved.cooldownUntilMs || 0));
      base.health.disabledUntilMs = Math.max(0, Math.floor(saved.disabledUntilMs || 0));
      base.health.disabledReason = saved.disabledReason;
      this.states.set(cfg.id, syncModelQuotaState(base, nowMs));
    }
    if (snapshot.decisionModel) {
      const saved = snapshot.decisionModel;
      const base = createInitialModelQuotaRecord(this.decisionConfig.id, nowMs);
      base.pacificDateKey = saved.pacificDateKey;
      base.dailyRequests = Math.max(0, Math.floor(saved.dailyRequests || 0));
      base.dailyExhaustedDateKey = saved.dailyExhaustedDateKey ?? null;
      base.dailyActualInputTokens = Math.max(0, Math.floor(saved.dailyActualInputTokens || 0));
      base.dailyOutputTokens = Math.max(0, Math.floor(saved.dailyOutputTokens || 0));
      base.cooldownUntilMs = Math.max(0, Math.floor(saved.cooldownUntilMs || 0));
      base.health.disabledUntilMs = Math.max(0, Math.floor(saved.disabledUntilMs || 0));
      base.health.disabledReason = saved.disabledReason;
      this.decisionState = syncModelQuotaState(base, nowMs);
    }
  }

  private getSyncedDecisionState(nowMs: number): LocalModelQuotaRecord {
    this.decisionState = syncModelQuotaState(this.decisionState, nowMs);
    return this.decisionState;
  }

  private getSyncedState(modelId: string, nowMs: number): LocalModelQuotaRecord {
    const existing = this.states.get(modelId) ?? createInitialModelQuotaRecord(modelId, nowMs);
    const synced = syncModelQuotaState(existing, nowMs);
    this.states.set(modelId, synced);
    return synced;
  }

  /**
   * Returns the preferred enabled & healthy Flash Lite model ID for lightweight
   * `/api/ai/test` connection verification so connection checks never burn Flash RPD.
   */
  getTestConnectionModelId(): string | null {
    const nowMs = this.nowProvider();
    const liteModels = this.pool.filter((m) => m.enabled && m.modelClass === 'flash_lite');
    for (const model of liteModels) {
      const check = this.evaluateModelSafety(model.id, 32, {}, nowMs);
      if (check.available) return model.id;
    }
    return liteModels[0]?.id ?? this.pool.find((m) => m.enabled)?.id ?? null;
  }

  private evaluateModelSafety(
    modelId: string,
    estimatedInputTokens: number,
    requiredCapabilities: RequiredModelCapabilities,
    nowMs: number,
  ): {
    available: boolean;
    cfg?: ResolvedGeminiModelRuntimeConfig;
    code?: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE' | 'CAPABILITY_UNSUPPORTED';
    retryAfterMs?: number;
    reason?: string;
  } {
    const cfg = this.poolById.get(modelId);
    if (!cfg || !cfg.enabled) {
      return {
        available: false,
        code: 'MODEL_UNAVAILABLE',
        reason: `Requested Gemini model (${modelId}) is not in the enabled allowlist.`,
      };
    }

    if (requiredCapabilities.vision && !cfg.supportsVision) {
      return {
        available: false,
        cfg,
        code: 'CAPABILITY_UNSUPPORTED',
        reason: `${cfg.displayName} does not support image input.`,
      };
    }
    if (requiredCapabilities.audio && !cfg.supportsAudio) {
      return {
        available: false,
        cfg,
        code: 'CAPABILITY_UNSUPPORTED',
        reason: `${cfg.displayName} does not support audio input.`,
      };
    }
    if (requiredCapabilities.structuredJson && !cfg.supportsStructuredJson) {
      return {
        available: false,
        cfg,
        code: 'CAPABILITY_UNSUPPORTED',
        reason: `${cfg.displayName} does not support structured JSON output.`,
      };
    }
    if (requiredCapabilities.streaming && !cfg.supportsStreaming) {
      return {
        available: false,
        cfg,
        code: 'CAPABILITY_UNSUPPORTED',
        reason: `${cfg.displayName} does not support streaming output.`,
      };
    }

    const state = this.getSyncedState(modelId, nowMs);

    // 1. Server-side health temporary disable check
    if (state.health.disabledUntilMs > nowMs) {
      return {
        available: false,
        cfg,
        code: 'MODEL_UNAVAILABLE',
        retryAfterMs: state.health.disabledUntilMs - nowMs,
        reason: state.health.disabledReason ?? `${cfg.displayName} is temporarily recovering from provider errors.`,
      };
    }

    // 2. Daily RPD / exhaustion safety check (Pacific Time)
    if (state.dailyExhaustedDateKey === state.pacificDateKey || state.dailyRequests >= cfg.rpdCap) {
      const retryAfterMs = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
      return {
        available: false,
        cfg,
        code: 'QUOTA_EXHAUSTED',
        retryAfterMs,
        reason: formatRetryWaitMessage(retryAfterMs, true, nowMs),
      };
    }

    // 3. Temporary rate-limit cooldown check
    if (state.cooldownUntilMs > nowMs) {
      const retryAfterMs = state.cooldownUntilMs - nowMs;
      return {
        available: false,
        cfg,
        code: 'RATE_LIMITED',
        retryAfterMs,
        reason: formatRetryWaitMessage(retryAfterMs, false, nowMs),
      };
    }

    // 4. Rolling 60s RPM safety cap
    if (state.requestTimestamps.length >= cfg.rpmCap) {
      const oldest = state.requestTimestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldest + ROLLING_WINDOW_MS - nowMs);
      return {
        available: false,
        cfg,
        code: 'RATE_LIMITED',
        retryAfterMs,
        reason: formatRetryWaitMessage(retryAfterMs, false, nowMs),
      };
    }

    // 5. Rolling 60s TPM safety cap
    if (estimatedInputTokens > cfg.tpmCap) {
      return {
        available: false,
        cfg,
        code: 'QUOTA_EXHAUSTED',
        retryAfterMs: 0,
        reason: `This request's estimated size (${estimatedInputTokens.toLocaleString()} tokens) exceeds ${cfg.displayName}'s safety token budget (${cfg.tpmCap.toLocaleString()} TPM).`,
      };
    }
    const usedTokensMinute = state.tokenReservations.reduce((sum, entry) => sum + entry.tokens, 0);
    if (usedTokensMinute + estimatedInputTokens > cfg.tpmCap) {
      const oldestTokenTs = state.tokenReservations[0]?.timestampMs ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldestTokenTs + ROLLING_WINDOW_MS - nowMs);
      return {
        available: false,
        cfg,
        code: 'RATE_LIMITED',
        retryAfterMs,
        reason: formatRetryWaitMessage(retryAfterMs, false, nowMs),
      };
    }

    return { available: true, cfg };
  }

  /**
   * Primary Local-First Server Safety Boundary:
   * Strictly validates the client-selected Gemini model against the centralized allowlist,
   * capabilities, and independent server-side RPM/TPM/RPD safety limits, then atomically
   * reserves capacity for that exact model. NEVER silently overrides the requested model.
   */
  validateAndReserveModel(params: {
    modelId: string;
    estimatedInputTokens: number;
    requiredCapabilities?: RequiredModelCapabilities;
    routedViaFallback?: boolean;
  }): QuotaAcquireResult {
    const nowMs = this.nowProvider();
    const safeTokens = Math.max(1, Math.ceil(params.estimatedInputTokens));
    const check = this.evaluateModelSafety(
      params.modelId,
      safeTokens,
      params.requiredCapabilities ?? {},
      nowMs,
    );

    if (!check.available || !check.cfg) {
      const state = this.states.get(params.modelId);
      if (state) {
        state.rejectedRequests += 1;
        state.updatedAtMs = nowMs;
      }
      return {
        ok: false,
        code: check.code ?? 'RATE_LIMITED',
        retryAfterMs: check.retryAfterMs,
        reason: check.reason,
      };
    }

    const lease = this.commitReservation(
      check.cfg,
      safeTokens,
      nowMs,
      Boolean(params.routedViaFallback),
    );
    return { ok: true, lease };
  }

  /**
   * Defensive fallback ONLY when a legacy/direct API caller omits `selectedModel`.
   * Normal browser clients always supply `selectedModel` from `LocalAIRoutingService`.
   */
  acquireForLegacyCaller(params: {
    capabilityId: AICapabilityId;
    estimatedInputTokens: number;
    requiredCapabilities?: RequiredModelCapabilities;
  }): QuotaAcquireResult {
    const nowMs = this.nowProvider();
    const safeTokens = Math.max(1, Math.ceil(params.estimatedInputTokens));
    const syncedMap: Record<string, LocalModelQuotaRecord> = {};
    let mostRecentlyUsedModelId: string | undefined;
    let latestTs = 0;

    for (const model of this.pool) {
      const synced = this.getSyncedState(model.id, nowMs);
      syncedMap[model.id] = synced;
      if (synced.health.lastUsedAtMs > latestTs) {
        latestTs = synced.health.lastUsedAtMs;
        mostRecentlyUsedModelId = model.id;
      }
    }

    const decision = selectGeminiModelWeighted({
      capabilityId: params.capabilityId,
      estimatedInputTokens: safeTokens,
      requiredCapabilities: params.requiredCapabilities,
      pool: this.pool,
      states: syncedMap,
      mostRecentlyUsedModelId,
      nowMs,
    });

    if (!decision.allowed || !decision.selectedModel) {
      return {
        ok: false,
        code: decision.code ?? 'RATE_LIMITED',
        retryAfterMs: decision.retryAfterMs,
        downgradeRefused: decision.downgradeRefused,
        reason: decision.reason,
      };
    }

    const lease = this.commitReservation(
      decision.selectedModel,
      safeTokens,
      nowMs,
      decision.routedViaFallback,
    );
    return { ok: true, lease };
  }

  private commitReservation(
    cfg: ResolvedGeminiModelRuntimeConfig,
    estimatedInputTokens: number,
    nowMs: number,
    routedViaFallback: boolean,
  ): QuotaReservationLease {
    const state = this.getSyncedState(cfg.id, nowMs);
    const reservationId = `sres-${cfg.id}-${++this.sequence}`;

    state.requestTimestamps.push(nowMs);
    state.dailyRequests += 1;
    state.dailyEstimatedInputTokens += estimatedInputTokens;
    state.health.lastUsedAtMs = nowMs;
    const tokenEntry = {
      id: reservationId,
      timestampMs: nowMs,
      tokens: estimatedInputTokens,
      reconciled: false,
    };
    state.tokenReservations.push(tokenEntry);
    state.updatedAtMs = nowMs;

    let finalized = false;

    return {
      reservationId,
      modelId: cfg.id,
      modelConfig: cfg,
      estimatedInputTokens,
      routedViaFallback,
      reconcile: (actualUsage, latencyMs) => {
        if (finalized) return;
        finalized = true;
        const promptTokens = actualUsage?.promptTokens;
        const completionTokens = actualUsage?.completionTokens ?? 0;
        if (typeof promptTokens === 'number' && promptTokens >= 0) {
          tokenEntry.tokens = promptTokens;
          tokenEntry.reconciled = true;
          state.dailyActualInputTokens += promptTokens;
        } else {
          state.dailyActualInputTokens += estimatedInputTokens;
        }
        if (completionTokens > 0) {
          state.dailyOutputTokens += completionTokens;
        }

        state.health.successCount += 1;
        state.health.consecutiveFailures = 0;
        if (typeof latencyMs === 'number' && latencyMs >= 0) {
          const rounded = Math.round(latencyMs);
          state.health.lastLatencyMs = rounded;
          state.health.avgLatencyMs =
            state.health.avgLatencyMs <= 0
              ? rounded
              : Math.round(state.health.avgLatencyMs * 0.7 + rounded * 0.3);
        }
        state.health.recentOutcomes = [...state.health.recentOutcomes, true].slice(
          -AI_GOVERNANCE_CONFIG.healthPolicy.recentOutcomesWindow,
        );
        state.updatedAtMs = this.nowProvider();
      },
      releaseOnAbortedDispatch: () => {
        if (finalized) return;
        finalized = true;
        const idx = state.tokenReservations.findIndex((e) => e.id === reservationId);
        if (idx !== -1) state.tokenReservations.splice(idx, 1);
        const tsIdx = state.requestTimestamps.lastIndexOf(nowMs);
        if (tsIdx !== -1) state.requestTimestamps.splice(tsIdx, 1);
        state.dailyRequests = Math.max(0, state.dailyRequests - 1);
        state.dailyEstimatedInputTokens = Math.max(0, state.dailyEstimatedInputTokens - estimatedInputTokens);
        state.updatedAtMs = this.nowProvider();
      },
    };
  }

  /**
   * Records an upstream HTTP 429 / RESOURCE_EXHAUSTED response on a specific model,
   * setting temporary cooldown or daily exhaustion lockout for that model only.
   */
  recordUpstreamRateLimit(
    modelId: string,
    options: { retryAfterMs?: number; isDailyExhausted?: boolean } = {},
  ): { cooldownMs: number; isDailyExhausted: boolean } {
    const nowMs = this.nowProvider();
    const state = this.getSyncedState(modelId, nowMs);
    state.health.rateLimitErrors += 1;
    state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(
      -AI_GOVERNANCE_CONFIG.healthPolicy.recentOutcomesWindow,
    );

    if (options.isDailyExhausted) {
      state.dailyExhaustedDateKey = state.pacificDateKey;
      const untilMidnight = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
      state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + untilMidnight);
      state.updatedAtMs = nowMs;
      return { cooldownMs: untilMidnight, isDailyExhausted: true };
    }

    const cooldownMs = Math.max(
      2_000,
      Math.min(options.retryAfterMs ?? 15_000, 60_000),
    );
    state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + cooldownMs);
    state.updatedAtMs = nowMs;
    return { cooldownMs, isDailyExhausted: false };
  }

  /**
   * Records upstream 404 / 5xx / auth failures on a specific model for server-side health tracking.
   */
  recordUpstreamError(modelId: string, code: AIErrorCode): void {
    const nowMs = this.nowProvider();
    const state = this.getSyncedState(modelId, nowMs);
    const policy = AI_GOVERNANCE_CONFIG.healthPolicy;

    if (code === 'AUTH_ERROR') {
      state.health.authErrors += 1;
    } else if (code === 'MODEL_UNAVAILABLE') {
      state.health.notFoundErrors += 1;
      state.health.consecutiveFailures += 1;
      state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-policy.recentOutcomesWindow);
      const mult = Math.pow(2, Math.min(4, Math.max(0, state.health.notFoundErrors - 1)));
      state.health.disabledUntilMs = Math.max(
        state.health.disabledUntilMs,
        nowMs + Math.min(policy.notFoundDisableMs * mult, policy.maxRecoveryCooldownMs),
      );
      state.health.disabledReason = 'Model returned 404/unavailable from Gemini API.';
    } else if (code === 'SERVICE_UNAVAILABLE' || code === 'TIMEOUT' || code === 'AI_ERROR') {
      state.health.serverErrors += 1;
      state.health.consecutiveFailures += 1;
      state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-policy.recentOutcomesWindow);
      if (state.health.consecutiveFailures >= policy.consecutiveFailuresToDisable) {
        const excess = state.health.consecutiveFailures - policy.consecutiveFailuresToDisable;
        state.health.disabledUntilMs = Math.max(
          state.health.disabledUntilMs,
          nowMs + Math.min(policy.transientDisableMs * Math.pow(2, Math.min(4, excess)), policy.maxRecoveryCooldownMs),
        );
        state.health.disabledReason = `Temporarily disabled after ${state.health.consecutiveFailures} consecutive provider errors.`;
      }
    }

    state.updatedAtMs = nowMs;
  }

  /* ------------------------------------------------------------------------ */
  /* Independent Gemini Decision 1 Quota Governance                           */
  /* ------------------------------------------------------------------------ */

  validateAndReserveDecision(estimatedInputTokens: number): DecisionQuotaAcquireResult {
    const nowMs = this.nowProvider();
    const safeTokens = Math.max(1, Math.ceil(estimatedInputTokens));
    const cfg = this.decisionConfig;
    const state = this.getSyncedDecisionState(nowMs);

    const reject = (
      code: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE',
      reason: string,
      retryAfterMs?: number,
    ): DecisionQuotaAcquireResult => {
      state.rejectedRequests += 1;
      state.updatedAtMs = nowMs;
      return { ok: false, code, reason, retryAfterMs };
    };

    if (!cfg.enabled) {
      return reject('MODEL_UNAVAILABLE', `${cfg.displayName} is disabled in configuration.`);
    }

    if (state.health.disabledUntilMs > nowMs) {
      return reject(
        'MODEL_UNAVAILABLE',
        state.health.disabledReason ?? `${cfg.displayName} is temporarily recovering from errors.`,
        state.health.disabledUntilMs - nowMs,
      );
    }

    if (state.dailyExhaustedDateKey === state.pacificDateKey || state.dailyRequests >= cfg.rpdCap) {
      const retryAfterMs = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
      return reject('QUOTA_EXHAUSTED', formatRetryWaitMessage(retryAfterMs, true, nowMs), retryAfterMs);
    }

    if (state.cooldownUntilMs > nowMs) {
      const retryAfterMs = state.cooldownUntilMs - nowMs;
      return reject('RATE_LIMITED', formatRetryWaitMessage(retryAfterMs, false, nowMs), retryAfterMs);
    }

    if (state.requestTimestamps.length >= cfg.rpmCap) {
      const oldest = state.requestTimestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldest + ROLLING_WINDOW_MS - nowMs);
      return reject('RATE_LIMITED', formatRetryWaitMessage(retryAfterMs, false, nowMs), retryAfterMs);
    }

    if (safeTokens > cfg.tpmCap) {
      return reject(
        'QUOTA_EXHAUSTED',
        `Classification input (${safeTokens} tokens) exceeds ${cfg.displayName}'s safety TPM cap.`,
        0,
      );
    }

    const usedTpm = state.tokenReservations.reduce((sum, entry) => sum + entry.tokens, 0);
    if (usedTpm + safeTokens > cfg.tpmCap) {
      const oldestTok = state.tokenReservations[0]?.timestampMs ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldestTok + ROLLING_WINDOW_MS - nowMs);
      return reject('RATE_LIMITED', formatRetryWaitMessage(retryAfterMs, false, nowMs), retryAfterMs);
    }

    const reservationId = `sdec-${++this.sequence}`;
    state.requestTimestamps.push(nowMs);
    state.dailyRequests += 1;
    state.dailyEstimatedInputTokens += safeTokens;
    state.health.lastUsedAtMs = nowMs;
    const tokenEntry = {
      id: reservationId,
      timestampMs: nowMs,
      tokens: safeTokens,
      reconciled: false,
    };
    state.tokenReservations.push(tokenEntry);
    state.updatedAtMs = nowMs;

    let finalized = false;
    return {
      ok: true,
      lease: {
        reservationId,
        modelId: GEMINI_DECISION_MODEL_ID,
        modelConfig: cfg,
        estimatedInputTokens: safeTokens,
        reconcile: (actualInputTokens, latencyMs) => {
          if (finalized) return;
          finalized = true;
          if (typeof actualInputTokens === 'number' && actualInputTokens >= 0) {
            tokenEntry.tokens = actualInputTokens;
            tokenEntry.reconciled = true;
            state.dailyActualInputTokens += actualInputTokens;
          } else {
            state.dailyActualInputTokens += safeTokens;
          }
          state.health.successCount += 1;
          state.health.consecutiveFailures = 0;
          if (typeof latencyMs === 'number' && latencyMs >= 0) {
            const rounded = Math.round(latencyMs);
            state.health.lastLatencyMs = rounded;
            state.health.avgLatencyMs =
              state.health.avgLatencyMs <= 0
                ? rounded
                : Math.round(state.health.avgLatencyMs * 0.7 + rounded * 0.3);
          }
          state.health.recentOutcomes = [...state.health.recentOutcomes, true].slice(
            -AI_GOVERNANCE_CONFIG.healthPolicy.recentOutcomesWindow,
          );
          state.updatedAtMs = this.nowProvider();
        },
        releaseOnAbortedDispatch: () => {
          if (finalized) return;
          finalized = true;
          const idx = state.tokenReservations.findIndex((e) => e.id === reservationId);
          if (idx !== -1) state.tokenReservations.splice(idx, 1);
          const tsIdx = state.requestTimestamps.lastIndexOf(nowMs);
          if (tsIdx !== -1) state.requestTimestamps.splice(tsIdx, 1);
          state.dailyRequests = Math.max(0, state.dailyRequests - 1);
          state.dailyEstimatedInputTokens = Math.max(0, state.dailyEstimatedInputTokens - safeTokens);
          state.updatedAtMs = this.nowProvider();
        },
      },
    };
  }

  recordDecisionUpstreamRateLimit(
    options: { retryAfterMs?: number; isDailyExhausted?: boolean } = {},
  ): { cooldownMs: number; isDailyExhausted: boolean } {
    const nowMs = this.nowProvider();
    const state = this.getSyncedDecisionState(nowMs);
    state.health.rateLimitErrors += 1;
    state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(
      -AI_GOVERNANCE_CONFIG.healthPolicy.recentOutcomesWindow,
    );

    if (options.isDailyExhausted) {
      state.dailyExhaustedDateKey = state.pacificDateKey;
      const untilMidnight = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
      state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + untilMidnight);
      state.updatedAtMs = nowMs;
      return { cooldownMs: untilMidnight, isDailyExhausted: true };
    }

    const cooldownMs = Math.max(2_000, Math.min(options.retryAfterMs ?? 15_000, 60_000));
    state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + cooldownMs);
    state.updatedAtMs = nowMs;
    return { cooldownMs, isDailyExhausted: false };
  }

  recordDecisionUpstreamError(code: AIErrorCode): void {
    const nowMs = this.nowProvider();
    const state = this.getSyncedDecisionState(nowMs);
    const policy = AI_GOVERNANCE_CONFIG.healthPolicy;

    if (code === 'AUTH_ERROR') {
      state.health.authErrors += 1;
    } else if (code === 'MODEL_UNAVAILABLE') {
      state.health.notFoundErrors += 1;
      state.health.consecutiveFailures += 1;
      state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-policy.recentOutcomesWindow);
      const mult = Math.pow(2, Math.min(4, Math.max(0, state.health.notFoundErrors - 1)));
      state.health.disabledUntilMs = Math.max(
        state.health.disabledUntilMs,
        nowMs + Math.min(policy.notFoundDisableMs * mult, policy.maxRecoveryCooldownMs),
      );
      state.health.disabledReason = 'Decision 1 returned 404/unavailable from Gemini API.';
    } else {
      state.health.serverErrors += 1;
      state.health.consecutiveFailures += 1;
      state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-policy.recentOutcomesWindow);
      if (state.health.consecutiveFailures >= policy.consecutiveFailuresToDisable) {
        const excess = state.health.consecutiveFailures - policy.consecutiveFailuresToDisable;
        state.health.disabledUntilMs = Math.max(
          state.health.disabledUntilMs,
          nowMs + Math.min(policy.transientDisableMs * Math.pow(2, Math.min(4, excess)), policy.maxRecoveryCooldownMs),
        );
        state.health.disabledReason = `Decision 1 temporarily disabled after ${state.health.consecutiveFailures} consecutive failures.`;
      }
    }
    state.updatedAtMs = nowMs;
  }

  getQuotaSnapshot(activeProvider: 'gemini' | 'custom' = 'gemini'): AIQuotaStatus {
    const nowMs = this.nowProvider();
    const models: Record<string, ModelQuotaMetrics> = {};

    for (const cfg of this.pool) {
      const state = this.getSyncedState(cfg.id, nowMs);
      const tpmUsed = state.tokenReservations.reduce((sum, e) => sum + e.tokens, 0);
      const cooldownRemainingMs = Math.max(
        0,
        Math.max(state.cooldownUntilMs, state.health.disabledUntilMs) - nowMs,
      );
      const healthStatus = deriveModelHealthStatus(state, cfg.enabled, nowMs);
      const remainingCapacityScore =
        cfg.enabled && healthStatus !== 'disabled' && cooldownRemainingMs === 0
          ? computeRemainingCapacityScore(cfg, state)
          : 0;

      models[cfg.id] = {
        modelId: cfg.id,
        displayName: cfg.displayName,
        generation: cfg.generation,
        modelClass: cfg.modelClass,
        enabled: cfg.enabled,
        rpmUsed: state.requestTimestamps.length,
        rpmCap: cfg.rpmCap,
        tpmUsed,
        tpmCap: cfg.tpmCap,
        rpdUsed: state.dailyRequests,
        rpdCap: cfg.rpdCap,
        dailyActualInputTokens: state.dailyActualInputTokens,
        dailyOutputTokens: state.dailyOutputTokens,
        remainingCapacityScore,
        cooldownActive:
          cooldownRemainingMs > 0 || state.dailyExhaustedDateKey === state.pacificDateKey,
        cooldownRemainingMs,
        healthStatus,
        recentFailureRate: computeRecentFailureRate(state.health),
        avgLatencyMs: state.health.avgLatencyMs,
        rejectedRequests: state.rejectedRequests,
        rateLimitErrors: state.health.rateLimitErrors,
      };
    }

    const decState = this.getSyncedDecisionState(nowMs);
    const decCfg = this.decisionConfig;
    const decCooldownRemainingMs = Math.max(
      0,
      Math.max(decState.cooldownUntilMs, decState.health.disabledUntilMs) - nowMs,
    );
    const decisionModel: DecisionModelQuotaMetrics = {
      modelId: decCfg.id,
      displayName: decCfg.displayName,
      enabled: decCfg.enabled,
      rpmUsed: decState.requestTimestamps.length,
      rpmCap: decCfg.rpmCap,
      tpmUsed: decState.tokenReservations.reduce((sum, e) => sum + e.tokens, 0),
      tpmCap: decCfg.tpmCap,
      rpdUsed: decState.dailyRequests,
      rpdCap: decCfg.rpdCap,
      dailyEstimatedInputTokens: decState.dailyEstimatedInputTokens,
      dailyActualInputTokens: decState.dailyActualInputTokens,
      failures:
        decState.health.authErrors +
        decState.health.notFoundErrors +
        decState.health.rateLimitErrors +
        decState.health.serverErrors,
      cooldownActive:
        decCooldownRemainingMs > 0 || decState.dailyExhaustedDateKey === decState.pacificDateKey,
      cooldownRemainingMs: decCooldownRemainingMs,
      healthStatus: deriveModelHealthStatus(decState, decCfg.enabled, nowMs),
      avgLatencyMs: decState.health.avgLatencyMs,
      rejectedRequests: decState.rejectedRequests,
    };

    const nextResetMs = getNextPacificMidnightMs(nowMs);
    return {
      provider: activeProvider,
      pacificDateKey: getPacificDateKey(nowMs),
      nextResetPacificIso: new Date(nextResetMs).toISOString(),
      models,
      decisionModel,
    };
  }
}

/**
 * Separate conservative concurrency & Retry-After guard for Custom Providers.
 * Never applies Gemini's RPM/TPM/RPD limits to custom providers.
 */
export class CustomProviderLimiter {
  private readonly inFlightByHost = new Map<string, number>();
  private readonly cooldownByHost = new Map<string, number>();
  private readonly maxConcurrent: number;
  private readonly nowProvider: () => number;

  constructor(options?: { maxConcurrent?: number; now?: () => number }) {
    this.maxConcurrent = options?.maxConcurrent ?? AI_GOVERNANCE_CONFIG.customProvider.maxConcurrentRequestsPerHost;
    this.nowProvider = options?.now ?? (() => Date.now());
  }

  tryAcquire(host: string): { ok: boolean; retryAfterMs?: number; release?: () => void; reason?: string } {
    const key = host.toLowerCase();
    const now = this.nowProvider();
    const cooldownUntil = this.cooldownByHost.get(key) ?? 0;

    if (cooldownUntil > now) {
      const waitMs = cooldownUntil - now;
      return {
        ok: false,
        retryAfterMs: waitMs,
        reason: `Custom provider is cooling down after a rate limit response. Try again in ${Math.max(1, Math.ceil(waitMs / 1000))}s.`,
      };
    }

    const active = this.inFlightByHost.get(key) ?? 0;
    if (active >= this.maxConcurrent) {
      return {
        ok: false,
        retryAfterMs: 1_500,
        reason: 'Too many simultaneous requests to your custom AI provider. Please wait a moment.',
      };
    }

    this.inFlightByHost.set(key, active + 1);
    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        const curr = this.inFlightByHost.get(key) ?? 1;
        if (curr <= 1) {
          this.inFlightByHost.delete(key);
        } else {
          this.inFlightByHost.set(key, curr - 1);
        }
      },
    };
  }

  recordRateLimit(host: string, retryAfterMs?: number): number {
    const key = host.toLowerCase();
    const waitMs = Math.max(
      2_000,
      Math.min(retryAfterMs ?? AI_GOVERNANCE_CONFIG.customProvider.defaultCooldownMsOn429, 120_000),
    );
    this.cooldownByHost.set(key, this.nowProvider() + waitMs);
    return waitMs;
  }
}
