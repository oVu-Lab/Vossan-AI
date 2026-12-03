import {
  AI_GOVERNANCE_CONFIG,
  GEMINI_DECISION_MODEL_ID,
  resolveGeminiDecisionRuntimeConfig,
  resolveGeminiModelPoolRuntime,
  type ResolvedDecisionModelRuntimeConfig,
  type ResolvedGeminiModelRuntimeConfig,
  type TaskComplexity,
} from '../config/aiGovernanceConfig';
import {
  AIError,
  type AICapabilityId,
  type AICoachClassificationResult,
  type AIConfigSnapshot,
  type AIProviderType,
  type AIQuotaStatus,
  type AIUsageMetadata,
  type CustomDiscoveredModel,
  type DecisionModelQuotaMetrics,
  type LocalCustomRoutingConfig,
  type LocalModelQuotaRecord,
  type LocalRoutingHistoryEntry,
  type LocalRoutingStore,
  type ModelQuotaMetrics,
} from '../domain/aiContracts';
import {
  classifyTaskComplexity,
  computeRecentFailureRate,
  computeRemainingCapacityScore,
  createInitialModelQuotaRecord,
  deriveModelHealthStatus,
  evaluateDecision1Classification,
  formatRetryWaitMessage,
  getNextPacificMidnightMs,
  getPacificDateKey,
  ROLLING_WINDOW_MS,
  selectGeminiModelWeighted,
  syncModelQuotaState,
  type Decision1CoachRoutingEvaluation,
  type RequiredModelCapabilities,
  type WeightedRoutingDecision,
} from '../domain/aiRouting';

/**
 * Local-First Multi-Generation AI Routing Engine (L1 Application).
 *
 * Responsibilities:
 * - Runs all normal Gemini model routing decisions locally on the user's device.
 * - Tracks independent per-model RPM, TPM, RPD (Pacific Time), cooldowns, health,
 *   latency, failure rate, and routing history via `LocalRoutingStore` (IndexedDB in browser).
 * - Coordinates concurrent requests and multiple browser tabs atomically via `withExclusiveLock`.
 * - Persists non-secret Custom Provider routing metadata (baseUrl, selectedModel, discoveredModels)
 *   locally — NEVER stores API keys.
 *
 * Note on DSM governance:
 * Zero hardcoded Gemini model IDs live in this module. All models are loaded dynamically
 * from `resolveGeminiModelPoolRuntime()` and `resolveGeminiDecisionRuntimeConfig()` in
 * `src/config/aiGovernanceConfig.ts`.
 */

export interface LocalGeminiRouteLease {
  reservationId: string;
  modelId: string;
  complexity: TaskComplexity;
  routedViaFallback: boolean;
  fallbackChain: string[];
  estimatedInputTokens: number;
  startedAtMs: number;
}

export interface LocalDecisionRouteLease {
  reservationId: string;
  modelId: string;
  estimatedInputTokens: number;
  startedAtMs: number;
}

export interface LocalDecisionAcquireResult {
  available: boolean;
  lease?: LocalDecisionRouteLease;
  code?: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE';
  reason?: string;
}

export interface InMemoryRoutingBackingData {
  modelStates: Map<string, LocalModelQuotaRecord>;
  history: LocalRoutingHistoryEntry[];
  customConfig: LocalCustomRoutingConfig | null;
  lockTail: Promise<void>;
}

export function createInMemoryRoutingBackingData(): InMemoryRoutingBackingData {
  return {
    modelStates: new Map<string, LocalModelQuotaRecord>(),
    history: [],
    customConfig: null,
    lockTail: Promise.resolve(),
  };
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * In-memory implementation of `LocalRoutingStore` with an atomic serialized lock queue.
 * Passing a shared `InMemoryRoutingBackingData` across multiple store instances cleanly
 * simulates browser restarts and multi-tab atomic locking in automated tests.
 */
export class InMemoryLocalRoutingStore implements LocalRoutingStore {
  private readonly backing: InMemoryRoutingBackingData;
  private readonly maxHistoryEntries: number;

  constructor(backing: InMemoryRoutingBackingData = createInMemoryRoutingBackingData(), maxHistoryEntries = 200) {
    this.backing = backing;
    this.maxHistoryEntries = maxHistoryEntries;
  }

  async withExclusiveLock<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.backing.lockTail;
    let release!: () => void;
    this.backing.lockTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async getAllModelStates(): Promise<Record<string, LocalModelQuotaRecord>> {
    const out: Record<string, LocalModelQuotaRecord> = {};
    for (const [id, rec] of this.backing.modelStates.entries()) {
      out[id] = deepClone(rec);
    }
    return out;
  }

  async saveModelState(state: LocalModelQuotaRecord): Promise<void> {
    this.backing.modelStates.set(state.modelId, deepClone(state));
  }

  async saveModelStates(states: LocalModelQuotaRecord[]): Promise<void> {
    for (const state of states) {
      this.backing.modelStates.set(state.modelId, deepClone(state));
    }
  }

  async appendHistory(entry: LocalRoutingHistoryEntry): Promise<void> {
    this.backing.history.push(deepClone(entry));
    if (this.backing.history.length > this.maxHistoryEntries) {
      this.backing.history.splice(0, this.backing.history.length - this.maxHistoryEntries);
    }
  }

  async getHistory(limit = 50): Promise<LocalRoutingHistoryEntry[]> {
    const slice = this.backing.history.slice(-Math.max(1, limit)).reverse();
    return deepClone(slice);
  }

  async getCustomConfig(): Promise<LocalCustomRoutingConfig | null> {
    return this.backing.customConfig ? deepClone(this.backing.customConfig) : null;
  }

  async saveCustomConfig(config: LocalCustomRoutingConfig): Promise<void> {
    this.backing.customConfig = deepClone(config);
  }

  async clearAll(): Promise<void> {
    this.backing.modelStates.clear();
    this.backing.history.length = 0;
    this.backing.customConfig = null;
  }
}

async function defaultAbortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal?.aborted) {
    throw new AIError('CANCELLED', 'Request was cancelled while waiting for quota.', false);
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AIError('CANCELLED', 'Request was cancelled while waiting for quota.', false));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface LocalAIRoutingServiceOptions {
  store?: LocalRoutingStore;
  env?: Record<string, string | undefined>;
  now?: () => number;
  rng?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export class LocalAIRoutingService {
  private readonly store: LocalRoutingStore;
  private readonly pool: ResolvedGeminiModelRuntimeConfig[];
  private readonly poolById: Map<string, ResolvedGeminiModelRuntimeConfig>;
  private readonly decisionConfig: ResolvedDecisionModelRuntimeConfig;
  private readonly nowProvider: () => number;
  private readonly rng: () => number;
  private readonly sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;
  private sequence = 0;

  constructor(options: LocalAIRoutingServiceOptions = {}) {
    this.store = options.store ?? new InMemoryLocalRoutingStore();
    this.pool = resolveGeminiModelPoolRuntime(options.env ?? {});
    this.poolById = new Map(this.pool.map((m) => [m.id, m]));
    this.decisionConfig = resolveGeminiDecisionRuntimeConfig(options.env ?? {});
    this.nowProvider = options.now ?? (() => Date.now());
    this.rng = options.rng ?? Math.random;
    this.sleepFn = options.sleep ?? defaultAbortableSleep;
  }

  getModelPool(): readonly ResolvedGeminiModelRuntimeConfig[] {
    return this.pool;
  }

  getDecisionConfig(): ResolvedDecisionModelRuntimeConfig {
    return this.decisionConfig;
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.nowProvider()}-${this.sequence}`;
  }

  private findMostRecentlyUsedModelId(states: Record<string, LocalModelQuotaRecord>): string | undefined {
    let latestModelId: string | undefined;
    let latestTs = 0;
    for (const [modelId, rec] of Object.entries(states)) {
      if (rec.health.lastUsedAtMs > latestTs) {
        latestTs = rec.health.lastUsedAtMs;
        latestModelId = modelId;
      }
    }
    return latestModelId;
  }

  /**
   * Atomically evaluates eligible Gemini models across all generations, reserves RPM/TPM/RPD
   * on the selected model inside the exclusive store lock, and optionally waits briefly once
   * if all eligible models are only in a short rolling RPM/cooldown window.
   */
  async acquireGeminiRoute(params: {
    capabilityId: AICapabilityId;
    complexityOverride?: TaskComplexity;
    preferStrongestVerified?: boolean;
    preferFasterFallbackTier?: boolean;
    estimatedInputTokens: number;
    requiredCapabilities?: RequiredModelCapabilities;
    excludeModelIds?: ReadonlySet<string>;
    signal?: AbortSignal;
    decisionMetadata?: LocalRoutingHistoryEntry['decisionMetadata'];
  }): Promise<LocalGeminiRouteLease> {
    const safeTokens = Math.max(1, Math.ceil(params.estimatedInputTokens));
    let waitedOnce = false;

    while (true) {
      if (params.signal?.aborted) {
        throw new AIError('CANCELLED', 'Request was cancelled.', false);
      }

      const attemptResult = await this.store.withExclusiveLock(async (): Promise<{
        lease?: LocalGeminiRouteLease;
        waitMs?: number;
        decision: WeightedRoutingDecision;
      }> => {
        const nowMs = this.nowProvider();
        const stored = await this.store.getAllModelStates();
        const syncedMap: Record<string, LocalModelQuotaRecord> = {};

        for (const model of this.pool) {
          const existing = stored[model.id] ?? createInitialModelQuotaRecord(model.id, nowMs);
          syncedMap[model.id] = syncModelQuotaState(existing, nowMs);
        }

        const mostRecentlyUsedModelId = this.findMostRecentlyUsedModelId(syncedMap);
        const decision = selectGeminiModelWeighted({
          capabilityId: params.capabilityId,
          complexityOverride: params.complexityOverride,
          preferStrongestVerified: params.preferFasterFallbackTier ? false : params.preferStrongestVerified,
          preferFasterFallbackTier: params.preferFasterFallbackTier,
          estimatedInputTokens: safeTokens,
          requiredCapabilities: params.requiredCapabilities,
          pool: this.pool,
          states: syncedMap,
          excludeModelIds: params.excludeModelIds,
          mostRecentlyUsedModelId,
          nowMs,
          rng: this.rng,
        });

        if (decision.allowed && decision.selectedModelId) {
          const chosen = syncedMap[decision.selectedModelId];
          const reservationId = this.nextId('lres');

          chosen.requestTimestamps.push(nowMs);
          chosen.tokenReservations.push({
            id: reservationId,
            timestampMs: nowMs,
            tokens: safeTokens,
            reconciled: false,
          });
          chosen.dailyRequests += 1;
          chosen.dailyEstimatedInputTokens += safeTokens;
          chosen.health.lastUsedAtMs = nowMs;
          chosen.updatedAtMs = nowMs;

          await this.store.saveModelState(chosen);

          return {
            decision,
            lease: {
              reservationId,
              modelId: decision.selectedModelId,
              complexity: decision.complexity,
              routedViaFallback: decision.routedViaFallback,
              fallbackChain: decision.fallbackChain,
              estimatedInputTokens: safeTokens,
              startedAtMs: nowMs,
            },
          };
        }

        // If a brief single queue wait is suggested and we haven't waited yet, release lock and wait
        if (
          !waitedOnce &&
          decision.queueSuggested &&
          typeof decision.retryAfterMs === 'number' &&
          decision.retryAfterMs > 0 &&
          decision.retryAfterMs <= AI_GOVERNANCE_CONFIG.queuePolicy.maxQueueWaitMs
        ) {
          return {
            decision,
            waitMs: decision.retryAfterMs,
          };
        }

        // Otherwise record rejection cleanly on the highest-priority blocked capable model
        const blockedCapable = decision.candidates.find(
          (c) =>
            c.blockedBy === 'rpm' ||
            c.blockedBy === 'tpm' ||
            c.blockedBy === 'rpd' ||
            c.blockedBy === 'cooldown' ||
            c.blockedBy === 'health' ||
            c.blockedBy === 'oversized',
        );
        if (blockedCapable && syncedMap[blockedCapable.model.id]) {
          syncedMap[blockedCapable.model.id].rejectedRequests += 1;
          syncedMap[blockedCapable.model.id].updatedAtMs = nowMs;
          await this.store.saveModelState(syncedMap[blockedCapable.model.id]);
        }

        await this.store.appendHistory({
          id: this.nextId('hist'),
          timestampMs: nowMs,
          provider: 'gemini',
          capabilityId: params.capabilityId,
          complexity: decision.complexity,
          selectedModel: blockedCapable?.model.id ?? 'none',
          routedViaFallback: false,
          outcome: 'rejected',
          estimatedInputTokens: safeTokens,
          errorCode: decision.code ?? 'RATE_LIMITED',
          ...(params.decisionMetadata ? { decisionMetadata: params.decisionMetadata } : {}),
        });

        return { decision };
      });

      if (attemptResult.lease) {
        return attemptResult.lease;
      }

      if (attemptResult.waitMs && !waitedOnce) {
        waitedOnce = true;
        const boundedWait = Math.min(attemptResult.waitMs + 50, AI_GOVERNANCE_CONFIG.queuePolicy.maxQueueWaitMs);
        await this.sleepFn(boundedWait, params.signal);
        continue;
      }

      const { decision } = attemptResult;
      const code = decision.code ?? 'RATE_LIMITED';
      throw new AIError(
        code,
        decision.reason,
        code === 'RATE_LIMITED',
        decision.retryAfterMs,
      );
    }
  }

  /**
   * Reconciles exact token counts, latency, and healthy outcome metrics after a Gemini response succeeds.
   */
  async reconcileSuccess(
    lease: LocalGeminiRouteLease,
    params: {
      capabilityId: AICapabilityId;
      usage?: AIUsageMetadata;
      latencyMs?: number;
      requestId?: string;
      attemptNumber?: number;
      fallbackReason?: string;
      decisionMetadata?: LocalRoutingHistoryEntry['decisionMetadata'];
    },
  ): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      const nowMs = this.nowProvider();
      const stored = await this.store.getAllModelStates();
      const existing = stored[lease.modelId] ?? createInitialModelQuotaRecord(lease.modelId, nowMs);
      const state = syncModelQuotaState(existing, nowMs);

      const promptTokens =
        typeof params.usage?.promptTokens === 'number' && params.usage.promptTokens >= 0
          ? params.usage.promptTokens
          : lease.estimatedInputTokens;
      const completionTokens =
        typeof params.usage?.completionTokens === 'number' && params.usage.completionTokens >= 0
          ? params.usage.completionTokens
          : 0;

      const reservation = state.tokenReservations.find((r) => r.id === lease.reservationId);
      if (reservation && !reservation.reconciled) {
        reservation.tokens = promptTokens;
        reservation.reconciled = true;
      }

      state.dailyActualInputTokens += promptTokens;
      state.dailyOutputTokens += completionTokens;

      const measuredLatency = Math.max(0, Math.round(params.latencyMs ?? nowMs - lease.startedAtMs));
      state.health.successCount += 1;
      state.health.consecutiveFailures = 0;
      state.health.lastLatencyMs = measuredLatency;
      state.health.avgLatencyMs =
        state.health.avgLatencyMs <= 0
          ? measuredLatency
          : Math.round(state.health.avgLatencyMs * 0.7 + measuredLatency * 0.3);
      state.health.recentOutcomes = [
        ...state.health.recentOutcomes,
        true,
      ].slice(-AI_GOVERNANCE_CONFIG.healthPolicy.recentOutcomesWindow);
      state.updatedAtMs = nowMs;

      await this.store.saveModelState(state);
      await this.store.appendHistory({
        id: this.nextId('hist'),
        timestampMs: nowMs,
        provider: 'gemini',
        capabilityId: params.capabilityId,
        complexity: lease.complexity,
        selectedModel: lease.modelId,
        routedViaFallback: lease.routedViaFallback,
        outcome: 'success',
        latencyMs: measuredLatency,
        estimatedInputTokens: lease.estimatedInputTokens,
        actualInputTokens: promptTokens,
        outputTokens: completionTokens,
        ...(params.requestId ? { requestId: params.requestId } : {}),
        ...(typeof params.attemptNumber === 'number' ? { attemptNumber: params.attemptNumber } : {}),
        ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
        ...(params.decisionMetadata ? { decisionMetadata: params.decisionMetadata } : {}),
      });
    });
  }

  /**
   * Reconciles provider/proxy errors into local health & cooldown state.
   * - Synchronizes local cooldowns when the server safety boundary or Gemini API returns 429/daily exhaustion.
   * - Temporarily disables models on 404 or repeated consecutive 5xx failures (never permanent after 1 error).
   * - Releases uncommitted reservation slots on user cancellation or 404.
   */
  async reconcileFailure(
    lease: LocalGeminiRouteLease,
    params: {
      capabilityId: AICapabilityId;
      error: AIError;
      latencyMs?: number;
      requestId?: string;
      attemptNumber?: number;
      fallbackReason?: string;
      decisionMetadata?: LocalRoutingHistoryEntry['decisionMetadata'];
    },
  ): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      const nowMs = this.nowProvider();
      const stored = await this.store.getAllModelStates();
      const existing = stored[lease.modelId] ?? createInitialModelQuotaRecord(lease.modelId, nowMs);
      const state = syncModelQuotaState(existing, nowMs);
      const code = params.error.code;
      const healthPolicy = AI_GOVERNANCE_CONFIG.healthPolicy;

      const releaseSlot = () => {
        const tokIdx = state.tokenReservations.findIndex((r) => r.id === lease.reservationId);
        if (tokIdx !== -1) state.tokenReservations.splice(tokIdx, 1);
        const tsIdx = state.requestTimestamps.lastIndexOf(lease.startedAtMs);
        if (tsIdx !== -1) state.requestTimestamps.splice(tsIdx, 1);
        state.dailyRequests = Math.max(0, state.dailyRequests - 1);
        state.dailyEstimatedInputTokens = Math.max(0, state.dailyEstimatedInputTokens - lease.estimatedInputTokens);
      };

      if (code === 'CANCELLED') {
        releaseSlot();
        state.updatedAtMs = nowMs;
        await this.store.saveModelState(state);
        return;
      }

      if (code === 'AUTH_ERROR') {
        releaseSlot();
        state.health.authErrors += 1;
      } else if (code === 'MODEL_UNAVAILABLE') {
        releaseSlot();
        state.health.notFoundErrors += 1;
        state.health.consecutiveFailures += 1;
        state.health.recentOutcomes = [
          ...state.health.recentOutcomes,
          false,
        ].slice(-healthPolicy.recentOutcomesWindow);
        const multiplier = Math.pow(2, Math.min(4, Math.max(0, state.health.notFoundErrors - 1)));
        const disableMs = Math.min(healthPolicy.notFoundDisableMs * multiplier, healthPolicy.maxRecoveryCooldownMs);
        state.health.disabledUntilMs = Math.max(state.health.disabledUntilMs, nowMs + disableMs);
        state.health.disabledReason = 'Model returned 404/unavailable; scheduled for automatic recovery check.';
      } else if (code === 'QUOTA_EXHAUSTED') {
        state.health.rateLimitErrors += 1;
        state.dailyExhaustedDateKey = state.pacificDateKey;
        const untilMidnight = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
        state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + untilMidnight);
        state.health.recentOutcomes = [
          ...state.health.recentOutcomes,
          false,
        ].slice(-healthPolicy.recentOutcomesWindow);
      } else if (code === 'RATE_LIMITED') {
        state.health.rateLimitErrors += 1;
        const cooldownMs = Math.max(
          2_000,
          Math.min(params.error.retryAfterMs ?? 15_000, 120_000),
        );
        state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + cooldownMs);
        state.health.recentOutcomes = [
          ...state.health.recentOutcomes,
          false,
        ].slice(-healthPolicy.recentOutcomesWindow);
      } else if (code === 'SERVICE_UNAVAILABLE' || code === 'TIMEOUT' || code === 'AI_ERROR' || code === 'INVALID_RESPONSE') {
        state.health.serverErrors += 1;
        state.health.consecutiveFailures += 1;
        state.health.recentOutcomes = [
          ...state.health.recentOutcomes,
          false,
        ].slice(-healthPolicy.recentOutcomesWindow);

        // Controlled recovery: never permanently disable on a single transient failure
        if (state.health.consecutiveFailures >= healthPolicy.consecutiveFailuresToDisable) {
          const excess = state.health.consecutiveFailures - healthPolicy.consecutiveFailuresToDisable;
          const disableMs = Math.min(
            healthPolicy.transientDisableMs * Math.pow(2, Math.min(4, excess)),
            healthPolicy.maxRecoveryCooldownMs,
          );
          state.health.disabledUntilMs = Math.max(state.health.disabledUntilMs, nowMs + disableMs);
          state.health.disabledReason = `Temporarily disabled after ${state.health.consecutiveFailures} consecutive provider failures.`;
        }
      }

      state.updatedAtMs = nowMs;
      await this.store.saveModelState(state);
      await this.store.appendHistory({
        id: this.nextId('hist'),
        timestampMs: nowMs,
        provider: 'gemini',
        capabilityId: params.capabilityId,
        complexity: lease.complexity,
        selectedModel: lease.modelId,
        routedViaFallback: lease.routedViaFallback,
        outcome: 'error',
        latencyMs: Math.max(0, Math.round(params.latencyMs ?? nowMs - lease.startedAtMs)),
        estimatedInputTokens: lease.estimatedInputTokens,
        errorCode: code,
        ...(params.error.errorOrigin ? { errorOrigin: params.error.errorOrigin } : {}),
        ...(params.error.upstreamStatus !== undefined ? { upstreamStatus: params.error.upstreamStatus } : {}),
        ...(params.requestId ? { requestId: params.requestId } : {}),
        ...(typeof params.attemptNumber === 'number' ? { attemptNumber: params.attemptNumber } : {}),
        ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
        ...(params.decisionMetadata ? { decisionMetadata: params.decisionMetadata } : {}),
      });
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Independent Gemini Decision 1 Local Quota & Coach Dual-Model Routing     */
  /* ------------------------------------------------------------------------ */

  async acquireDecisionRoute(params: {
    estimatedInputTokens: number;
  }): Promise<LocalDecisionAcquireResult> {
    const safeTokens = Math.max(1, Math.ceil(params.estimatedInputTokens));
    return this.store.withExclusiveLock(async (): Promise<LocalDecisionAcquireResult> => {
      const nowMs = this.nowProvider();
      const cfg = this.decisionConfig;
      const stored = await this.store.getAllModelStates();
      const existing = stored[GEMINI_DECISION_MODEL_ID] ?? createInitialModelQuotaRecord(GEMINI_DECISION_MODEL_ID, nowMs);
      const state = syncModelQuotaState(existing, nowMs);

      const reject = async (
        code: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE',
        reason: string,
      ): Promise<LocalDecisionAcquireResult> => {
        state.rejectedRequests += 1;
        state.updatedAtMs = nowMs;
        await this.store.saveModelState(state);
        return { available: false, code, reason };
      };

      if (!cfg.enabled) {
        return reject('MODEL_UNAVAILABLE', `${cfg.displayName} is disabled in configuration.`);
      }
      if (state.health.disabledUntilMs > nowMs) {
        return reject('MODEL_UNAVAILABLE', state.health.disabledReason ?? `${cfg.displayName} is recovering from errors.`);
      }
      if (state.dailyExhaustedDateKey === state.pacificDateKey || state.dailyRequests >= cfg.rpdCap) {
        const waitMs = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
        return reject('QUOTA_EXHAUSTED', formatRetryWaitMessage(waitMs, true, nowMs));
      }
      if (state.cooldownUntilMs > nowMs) {
        return reject('RATE_LIMITED', formatRetryWaitMessage(state.cooldownUntilMs - nowMs, false, nowMs));
      }
      if (state.requestTimestamps.length >= cfg.rpmCap) {
        const oldest = state.requestTimestamps[0] ?? nowMs;
        return reject('RATE_LIMITED', formatRetryWaitMessage(Math.max(1_000, oldest + ROLLING_WINDOW_MS - nowMs), false, nowMs));
      }
      if (safeTokens > cfg.tpmCap) {
        return reject('QUOTA_EXHAUSTED', `Classification input exceeds ${cfg.displayName} TPM cap.`);
      }
      const usedTpm = state.tokenReservations.reduce((sum, e) => sum + e.tokens, 0);
      if (usedTpm + safeTokens > cfg.tpmCap) {
        const oldestTok = state.tokenReservations[0]?.timestampMs ?? nowMs;
        return reject('RATE_LIMITED', formatRetryWaitMessage(Math.max(1_000, oldestTok + ROLLING_WINDOW_MS - nowMs), false, nowMs));
      }

      const reservationId = this.nextId('ldec');
      state.requestTimestamps.push(nowMs);
      state.tokenReservations.push({
        id: reservationId,
        timestampMs: nowMs,
        tokens: safeTokens,
        reconciled: false,
      });
      state.dailyRequests += 1;
      state.dailyEstimatedInputTokens += safeTokens;
      state.health.lastUsedAtMs = nowMs;
      state.updatedAtMs = nowMs;

      await this.store.saveModelState(state);
      return {
        available: true,
        lease: {
          reservationId,
          modelId: GEMINI_DECISION_MODEL_ID,
          estimatedInputTokens: safeTokens,
          startedAtMs: nowMs,
        },
      };
    });
  }

  async reconcileDecisionSuccess(
    lease: LocalDecisionRouteLease,
    params: { actualInputTokens?: number; latencyMs?: number },
  ): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      const nowMs = this.nowProvider();
      const stored = await this.store.getAllModelStates();
      const existing = stored[GEMINI_DECISION_MODEL_ID] ?? createInitialModelQuotaRecord(GEMINI_DECISION_MODEL_ID, nowMs);
      const state = syncModelQuotaState(existing, nowMs);

      const promptTokens =
        typeof params.actualInputTokens === 'number' && params.actualInputTokens >= 0
          ? params.actualInputTokens
          : lease.estimatedInputTokens;

      const reservation = state.tokenReservations.find((r) => r.id === lease.reservationId);
      if (reservation && !reservation.reconciled) {
        reservation.tokens = promptTokens;
        reservation.reconciled = true;
      }

      state.dailyActualInputTokens += promptTokens;
      const measuredLatency = Math.max(0, Math.round(params.latencyMs ?? nowMs - lease.startedAtMs));
      state.health.successCount += 1;
      state.health.consecutiveFailures = 0;
      state.health.lastLatencyMs = measuredLatency;
      state.health.avgLatencyMs =
        state.health.avgLatencyMs <= 0
          ? measuredLatency
          : Math.round(state.health.avgLatencyMs * 0.7 + measuredLatency * 0.3);
      state.health.recentOutcomes = [
        ...state.health.recentOutcomes,
        true,
      ].slice(-AI_GOVERNANCE_CONFIG.healthPolicy.recentOutcomesWindow);
      state.updatedAtMs = nowMs;

      await this.store.saveModelState(state);
    });
  }

  async reconcileDecisionFailure(
    lease: LocalDecisionRouteLease,
    params: { error: AIError; latencyMs?: number },
  ): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      const nowMs = this.nowProvider();
      const stored = await this.store.getAllModelStates();
      const existing = stored[GEMINI_DECISION_MODEL_ID] ?? createInitialModelQuotaRecord(GEMINI_DECISION_MODEL_ID, nowMs);
      const state = syncModelQuotaState(existing, nowMs);
      const code = params.error.code;
      const healthPolicy = AI_GOVERNANCE_CONFIG.healthPolicy;

      const releaseSlot = () => {
        const tokIdx = state.tokenReservations.findIndex((r) => r.id === lease.reservationId);
        if (tokIdx !== -1) state.tokenReservations.splice(tokIdx, 1);
        const tsIdx = state.requestTimestamps.lastIndexOf(lease.startedAtMs);
        if (tsIdx !== -1) state.requestTimestamps.splice(tsIdx, 1);
        state.dailyRequests = Math.max(0, state.dailyRequests - 1);
        state.dailyEstimatedInputTokens = Math.max(0, state.dailyEstimatedInputTokens - lease.estimatedInputTokens);
      };

      if (code === 'CANCELLED') {
        releaseSlot();
        state.updatedAtMs = nowMs;
        await this.store.saveModelState(state);
        return;
      }

      if (code === 'AUTH_ERROR') {
        releaseSlot();
        state.health.authErrors += 1;
      } else if (code === 'MODEL_UNAVAILABLE') {
        releaseSlot();
        state.health.notFoundErrors += 1;
        state.health.consecutiveFailures += 1;
        state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-healthPolicy.recentOutcomesWindow);
        const mult = Math.pow(2, Math.min(4, Math.max(0, state.health.notFoundErrors - 1)));
        state.health.disabledUntilMs = Math.max(
          state.health.disabledUntilMs,
          nowMs + Math.min(healthPolicy.notFoundDisableMs * mult, healthPolicy.maxRecoveryCooldownMs),
        );
        state.health.disabledReason = 'Decision 1 unavailable; scheduled for automatic recovery check.';
      } else if (code === 'QUOTA_EXHAUSTED') {
        state.health.rateLimitErrors += 1;
        state.dailyExhaustedDateKey = state.pacificDateKey;
        const untilMidnight = Math.max(1_000, getNextPacificMidnightMs(nowMs) - nowMs);
        state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + untilMidnight);
        state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-healthPolicy.recentOutcomesWindow);
      } else if (code === 'RATE_LIMITED') {
        state.health.rateLimitErrors += 1;
        const cooldownMs = Math.max(2_000, Math.min(params.error.retryAfterMs ?? 15_000, 120_000));
        state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + cooldownMs);
        state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-healthPolicy.recentOutcomesWindow);
      } else {
        state.health.serverErrors += 1;
        state.health.consecutiveFailures += 1;
        state.health.recentOutcomes = [...state.health.recentOutcomes, false].slice(-healthPolicy.recentOutcomesWindow);
        if (state.health.consecutiveFailures >= healthPolicy.consecutiveFailuresToDisable) {
          const excess = state.health.consecutiveFailures - healthPolicy.consecutiveFailuresToDisable;
          const disableMs = Math.min(
            healthPolicy.transientDisableMs * Math.pow(2, Math.min(4, excess)),
            healthPolicy.maxRecoveryCooldownMs,
          );
          state.health.disabledUntilMs = Math.max(state.health.disabledUntilMs, nowMs + disableMs);
          state.health.disabledReason = `Decision 1 temporarily disabled after ${state.health.consecutiveFailures} consecutive failures.`;
        }
      }

      state.updatedAtMs = nowMs;
      await this.store.saveModelState(state);
    });
  }

  async acquireGeminiCoachRoute(params: {
    capabilityId?: AICapabilityId;
    classification: AICoachClassificationResult | null;
    fallbackReason?: string;
    estimatedInputTokens: number;
    requiredCapabilities?: RequiredModelCapabilities;
    preferStrongestVerifiedOverride?: boolean;
    preferFasterFallbackTier?: boolean;
    excludeModelIds?: ReadonlySet<string>;
    signal?: AbortSignal;
  }): Promise<{
    lease: LocalGeminiRouteLease;
    evaluation: Decision1CoachRoutingEvaluation;
    decisionMetadata: NonNullable<LocalRoutingHistoryEntry['decisionMetadata']>;
  }> {
    const capabilityId = params.capabilityId ?? 'personal_coach_chat';
    const evaluation = evaluateDecision1Classification(
      params.classification,
      this.decisionConfig.confidenceThresholds,
    );

    const decisionMetadata: NonNullable<LocalRoutingHistoryEntry['decisionMetadata']> = {
      usedDecision1: Boolean(params.classification),
      fallbackUsed: !params.classification || evaluation.lowConfidenceFallback,
      fallbackReason: params.fallbackReason ?? (evaluation.lowConfidenceFallback ? evaluation.rationale : undefined),
      intent: params.classification?.intent.category,
      decisionComplexity: params.classification?.complexity.level,
      decisionConfidence: params.classification ? evaluation.overallConfidence : undefined,
      decisionLatencyMs: params.classification?.latencyMs,
      cached: params.classification?.cached,
    };

    const lease = await this.acquireGeminiRoute({
      capabilityId,
      complexityOverride: evaluation.complexity,
      preferStrongestVerified: params.preferFasterFallbackTier
        ? false
        : params.preferStrongestVerifiedOverride ?? evaluation.preferStrongestVerified,
      preferFasterFallbackTier: params.preferFasterFallbackTier,
      estimatedInputTokens: params.estimatedInputTokens,
      requiredCapabilities: params.requiredCapabilities ?? { streaming: true },
      excludeModelIds: params.excludeModelIds,
      signal: params.signal,
      decisionMetadata,
    });

    return { lease, evaluation, decisionMetadata };
  }

  /**
   * Returns a live local-first quota and health snapshot across every model in the pool
   * plus independent Decision 1 telemetry.
   */
  async getLocalQuotaStatus(activeProviderOverride?: AIProviderType): Promise<AIQuotaStatus> {
    const nowMs = this.nowProvider();
    const [stored, customCfg] = await Promise.all([
      this.store.getAllModelStates(),
      this.store.getCustomConfig(),
    ]);

    const models: Record<string, ModelQuotaMetrics> = {};
    for (const cfg of this.pool) {
      const existing = stored[cfg.id] ?? createInitialModelQuotaRecord(cfg.id, nowMs);
      const synced = syncModelQuotaState(existing, nowMs);
      const tpmUsed = synced.tokenReservations.reduce((sum, r) => sum + r.tokens, 0);
      const cooldownRemainingMs = Math.max(
        0,
        Math.max(synced.cooldownUntilMs, synced.health.disabledUntilMs) - nowMs,
      );
      const healthStatus = deriveModelHealthStatus(synced, cfg.enabled, nowMs);
      const remainingCapacityScore =
        cfg.enabled && healthStatus !== 'disabled' && cooldownRemainingMs === 0
          ? computeRemainingCapacityScore(cfg, synced)
          : 0;

      models[cfg.id] = {
        modelId: cfg.id,
        displayName: cfg.displayName,
        generation: cfg.generation,
        modelClass: cfg.modelClass,
        enabled: cfg.enabled,
        rpmUsed: synced.requestTimestamps.length,
        rpmCap: cfg.rpmCap,
        tpmUsed,
        tpmCap: cfg.tpmCap,
        rpdUsed: synced.dailyRequests,
        rpdCap: cfg.rpdCap,
        dailyActualInputTokens: synced.dailyActualInputTokens,
        dailyOutputTokens: synced.dailyOutputTokens,
        remainingCapacityScore,
        cooldownActive:
          cooldownRemainingMs > 0 || synced.dailyExhaustedDateKey === synced.pacificDateKey,
        cooldownRemainingMs,
        healthStatus,
        recentFailureRate: computeRecentFailureRate(synced.health),
        avgLatencyMs: synced.health.avgLatencyMs,
        rejectedRequests: synced.rejectedRequests,
        rateLimitErrors: synced.health.rateLimitErrors,
      };
    }

    const decExisting = stored[GEMINI_DECISION_MODEL_ID] ?? createInitialModelQuotaRecord(GEMINI_DECISION_MODEL_ID, nowMs);
    const decSynced = syncModelQuotaState(decExisting, nowMs);
    const decCooldownRemainingMs = Math.max(
      0,
      Math.max(decSynced.cooldownUntilMs, decSynced.health.disabledUntilMs) - nowMs,
    );
    const decisionModel: DecisionModelQuotaMetrics = {
      modelId: this.decisionConfig.id,
      displayName: this.decisionConfig.displayName,
      enabled: this.decisionConfig.enabled,
      rpmUsed: decSynced.requestTimestamps.length,
      rpmCap: this.decisionConfig.rpmCap,
      tpmUsed: decSynced.tokenReservations.reduce((sum, r) => sum + r.tokens, 0),
      tpmCap: this.decisionConfig.tpmCap,
      rpdUsed: decSynced.dailyRequests,
      rpdCap: this.decisionConfig.rpdCap,
      dailyEstimatedInputTokens: decSynced.dailyEstimatedInputTokens,
      dailyActualInputTokens: decSynced.dailyActualInputTokens,
      failures:
        decSynced.health.authErrors +
        decSynced.health.notFoundErrors +
        decSynced.health.rateLimitErrors +
        decSynced.health.serverErrors,
      cooldownActive:
        decCooldownRemainingMs > 0 || decSynced.dailyExhaustedDateKey === decSynced.pacificDateKey,
      cooldownRemainingMs: decCooldownRemainingMs,
      healthStatus: deriveModelHealthStatus(decSynced, this.decisionConfig.enabled, nowMs),
      avgLatencyMs: decSynced.health.avgLatencyMs,
      rejectedRequests: decSynced.rejectedRequests,
    };

    const nextResetMs = getNextPacificMidnightMs(nowMs);
    return {
      provider: activeProviderOverride ?? customCfg?.provider ?? 'gemini',
      pacificDateKey: getPacificDateKey(nowMs),
      nextResetPacificIso: new Date(nextResetMs).toISOString(),
      models,
      decisionModel,
    };
  }

  async getRoutingHistory(limit = 50): Promise<LocalRoutingHistoryEntry[]> {
    return this.store.getHistory(limit);
  }

  /* ------------------------------------------------------------------------ */
  /* Local Non-Secret Custom Provider Routing Metadata (Zero API Keys)        */
  /* ------------------------------------------------------------------------ */

  async getLocalProviderConfig(): Promise<LocalCustomRoutingConfig | null> {
    return this.store.getCustomConfig();
  }

  async syncLocalProviderConfig(snapshot: AIConfigSnapshot): Promise<LocalCustomRoutingConfig> {
    const config: LocalCustomRoutingConfig = {
      id: 'primary',
      provider: snapshot.provider,
      customBaseUrl: snapshot.custom.baseUrl,
      customSelectedModel: snapshot.custom.selectedModel,
      discoveredModels: snapshot.custom.discoveredModels.map((m) => ({
        id: m.id,
        name: m.name,
        supportsVision: Boolean(m.supportsVision),
        supportsAudio: Boolean(m.supportsAudio),
        supportsStreaming: Boolean(m.supportsStreaming),
      })),
      updatedAtMs: this.nowProvider(),
    };
    await this.store.saveCustomConfig(config);
    return config;
  }

  async updateLocalDiscoveredModels(
    models: CustomDiscoveredModel[],
    baseUrl?: string,
  ): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      const existing = await this.store.getCustomConfig();
      const next: LocalCustomRoutingConfig = {
        id: 'primary',
        provider: existing?.provider ?? 'custom',
        customBaseUrl: baseUrl ?? existing?.customBaseUrl ?? '',
        customSelectedModel: existing?.customSelectedModel ?? models[0]?.id ?? '',
        discoveredModels: models,
        updatedAtMs: this.nowProvider(),
      };
      await this.store.saveCustomConfig(next);
    });
  }

  async recordCustomProviderOutcome(params: {
    capabilityId: AICapabilityId;
    selectedModel: string;
    outcome: 'success' | 'error';
    estimatedInputTokens: number;
    latencyMs: number;
    usage?: AIUsageMetadata;
    errorCode?: AIError['code'];
  }): Promise<void> {
    const policy = classifyTaskComplexity(params.capabilityId);
    await this.store.appendHistory({
      id: this.nextId('hist'),
      timestampMs: this.nowProvider(),
      provider: 'custom',
      capabilityId: params.capabilityId,
      complexity: policy.complexity,
      selectedModel: params.selectedModel || 'custom-default',
      routedViaFallback: false,
      outcome: params.outcome,
      latencyMs: Math.max(0, Math.round(params.latencyMs)),
      estimatedInputTokens: params.estimatedInputTokens,
      actualInputTokens: params.usage?.promptTokens,
      outputTokens: params.usage?.completionTokens,
      errorCode: params.errorCode,
    });
  }

  async clearGeminiHealthCooldowns(): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      const nowMs = this.nowProvider();
      const stored = await this.store.getAllModelStates();
      const targetIds = [...this.pool.map((m) => m.id), GEMINI_DECISION_MODEL_ID];
      for (const modelId of targetIds) {
        const existing = stored[modelId];
        if (!existing) continue;
        const needsReset =
          existing.cooldownUntilMs > 0 ||
          existing.dailyExhaustedDateKey !== null ||
          existing.health.disabledUntilMs > 0 ||
          existing.health.consecutiveFailures > 0 ||
          existing.health.notFoundErrors > 0 ||
          existing.health.authErrors > 0;
        if (!needsReset) continue;
        await this.store.saveModelState({
          ...existing,
          cooldownUntilMs: 0,
          dailyExhaustedDateKey: null,
          health: {
            ...existing.health,
            authErrors: 0,
            notFoundErrors: 0,
            consecutiveFailures: 0,
            disabledUntilMs: 0,
            disabledReason: undefined,
          },
          updatedAtMs: nowMs,
        });
      }
    });
  }

  async resetLocalState(): Promise<void> {
    await this.store.withExclusiveLock(async () => {
      await this.store.clearAll();
    });
  }

  isKnownEnabledModel(modelId: string): boolean {
    const entry = this.poolById.get(modelId);
    return Boolean(entry && entry.enabled);
  }
}
