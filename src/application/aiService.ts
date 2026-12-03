import type { z } from 'zod';
import { AI_GOVERNANCE_CONFIG, type TaskComplexity } from '../config/aiGovernanceConfig';
import {
  AIError,
  PROMPT_TEMPLATES,
  type AICapabilityId,
  type AIChatTurn,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type AICoachRoutingSummary,
  type AIConfigSnapshot,
  type AIErrorCode,
  type AIGenerationFallbackDiagnostic,
  type AIHealthStatus,
  type AIImageAttachment,
  type AIProvider,
  type AIProviderType,
  type AIQuotaStatus,
  type AIResponse,
  type AISaveConfigInput,
  type CoachIntentCategory,
  type CoachResponseRequirement,
  type CustomModelDiscoveryResult,
  type LocalRoutingHistoryEntry,
} from '../domain/aiContracts';
import {
  classifyAIErrorCategory,
  estimateInputTokens,
  evaluateDecision1Classification,
  isFallbackEligibleError,
} from '../domain/aiRouting';
import type { CoachingTone } from '../domain/types';
import { EligibilityError } from '../domain/eligibility';
import { ThirdPartyDisclosureRequiredError } from '../domain/permissions';
import {
  buildDecisionClassificationInput,
  buildTargetedCoachingContext,
  type DailyCoachingContextInput,
} from './contextBuilders';
import { LocalAIRoutingService } from './localRoutingService';

/**
 * Centralized AI Service Layer (L1 Application).
 *
 * All Meridian AI features MUST go through this shared pipeline.
 * Individual features pass `capabilityId`, never hardcoded Gemini model IDs.
 *
 * Local-First Routing Architecture:
 * - Normal model selection, weighted multi-generation distribution, local RPM/TPM/RPD
 *   tracking, health/cooldown state, and fallback chains run locally via `LocalAIRoutingService`
 *   (persisted in IndexedDB on the user's device).
 * - Server proxy routes (`/api/ai/*`) protect API credentials, validate allowlisted models,
 *   enforce server-side final safety limits, and forward requests directly to the selected model.
 */

let generationRequestCounter = 0;

function createGenerationRequestId(): string {
  generationRequestCounter += 1;
  return `genreq-${Date.now().toString(36)}-${generationRequestCounter}`;
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function parseStructuredAIResponse<T>(rawText: string, schema: z.ZodType<T>): T {
  const candidate = extractJsonBlock(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new AIError(
      'INVALID_RESPONSE',
      'The AI returned an incomplete or malformed structured response. Please try again.',
      true,
    );
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new AIError(
      'INVALID_RESPONSE',
      'The AI response did not match the expected structure. Please retry.',
      true,
    );
  }
  return result.data;
}

const MAX_DECISION_CACHE_ENTRIES = 64;

function buildDecisionCacheKey(request: AICoachClassificationRequest): string {
  return JSON.stringify([
    request.currentMessage.trim().toLowerCase(),
    request.compactHistory.map((t) => `${t.role}:${t.summary.trim().toLowerCase()}`),
    {
      hasGoals: request.contextOverview.hasGoals,
      hasHabits: request.contextOverview.hasHabits,
      hasTasks: request.contextOverview.hasTasks,
      hasReflections: request.contextOverview.hasReflections,
      hasWorkouts: request.contextOverview.hasWorkouts,
      hasNutrition: request.contextOverview.hasNutrition,
      focusAreas: [...request.contextOverview.focusAreas].sort(),
    },
    Boolean(request.hasAttachment),
  ]);
}

function sliceConversationPreservingLatest(messages: AIChatTurn[], maxTurns: number): AIChatTurn[] {
  if (messages.length <= maxTurns) return messages;
  const count = Math.max(1, maxTurns);
  return messages.slice(-count);
}

export interface StreamCoachConversationParams {
  capabilityId?: AICapabilityId;
  coachingTone: CoachingTone;
  coachContext?: DailyCoachingContextInput;
  systemInstructionFallback?: string;
  messages: AIChatTurn[];
  hasAttachment?: boolean;
  signal?: AbortSignal;
  onPhaseChange?: (phase: CoachTurnPhase) => void;
  onDelta: (chunk: string) => void;
  onResetStream?: (info: { failedModel: string; reason: string }) => void;
}

export interface CoachStreamResponse extends AIResponse {
  coachRouting: AICoachRoutingSummary;
}

export type CoachTurnPhase =
  | 'selecting_context'
  | 'classifying'
  | 'generating'
  | 'switching_model'
  | 'validating'
  | 'correcting';

export interface GenerateCoachStructuredTurnParams {
  capabilityId?: AICapabilityId;
  classificationInput: AICoachClassificationRequest;
  messages: AIChatTurn[];
  buildSystemAndPrompt: (
    contextPlan: {
      includeHistory: boolean;
      maxHistoryTurns: number;
      includeGoalsAndHabits: boolean;
      includeMeridianRecords: boolean;
      includeAdditionalRetrieval: boolean;
    },
    guidance?: {
      responseStyle?: CoachResponseRequirement;
      intent?: CoachIntentCategory;
    },
  ) => { systemInstruction: string; prompt: string };
  preferStrongestVerified?: boolean;
  onPhaseChange?: (phase: CoachTurnPhase) => void;
  onDelta?: (chunk: string) => void;
  onResetStream?: (info: { failedModel: string; reason: string }) => void;
  signal?: AbortSignal;
}

export interface CoachStructuredTurnResponse extends AIResponse {
  coachRouting: AICoachRoutingSummary;
}

export class AIService {
  private readonly localRouter: LocalAIRoutingService;
  private readonly nowProvider: () => number;
  private readonly onGenerationDiagnostic?: (event: AIGenerationFallbackDiagnostic) => void;
  private readonly decisionCache = new Map<
    string,
    { result: AICoachClassificationResult; expiresAtMs: number }
  >();
  private readonly inFlightDecisions = new Map<
    string,
    Promise<{ result: AICoachClassificationResult | null; fallbackReason?: string }>
  >();
  private providerHydrated = false;

  constructor(
    private readonly provider: AIProvider,
    localRouter?: LocalAIRoutingService,
    options?: {
      now?: () => number;
      onGenerationDiagnostic?: (event: AIGenerationFallbackDiagnostic) => void;
    },
  ) {
    this.localRouter = localRouter ?? new LocalAIRoutingService();
    this.nowProvider = options?.now ?? (() => Date.now());
    this.onGenerationDiagnostic = options?.onGenerationDiagnostic;
  }

  private emitGenerationDiagnostic(event: AIGenerationFallbackDiagnostic): void {
    this.onGenerationDiagnostic?.(event);
    if (
      event.capabilityId === 'onboarding_calibration_synthesis' &&
      (event.completionStatus !== 'succeeded' || event.attemptNumber > 1)
    ) {
      const payload = JSON.stringify({ scope: 'ai_plan_fallback', ...event });
      if (event.completionStatus === 'succeeded') {
        console.info(payload);
      } else {
        console.warn(payload);
      }
    }
  }

  private assertOnline(): void {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new AIError(
        'OFFLINE',
        'You are currently offline. Local features work normally; AI requires an internet connection.',
        false,
      );
    }
  }

  private async resolveActiveProviderLocally(): Promise<{
    provider: AIProviderType;
    customSelectedModel: string;
  }> {
    let localCfg = await this.localRouter.getLocalProviderConfig();
    if (!localCfg && !this.providerHydrated) {
      this.providerHydrated = true;
      try {
        const remote = await this.provider.getConfig();
        localCfg = await this.localRouter.syncLocalProviderConfig(remote);
      } catch {
        // Default cleanly to Google Gemini when initial config fetch isn't reachable
      }
    }
    return {
      provider: localCfg?.provider ?? 'gemini',
      customSelectedModel: localCfg?.customSelectedModel ?? '',
    };
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    const snapshot = await this.provider.getConfig();
    this.providerHydrated = true;
    await this.localRouter.syncLocalProviderConfig(snapshot);
    return snapshot;
  }

  async saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot> {
    this.assertOnline();
    const snapshot = await this.provider.saveConfig(input);
    this.providerHydrated = true;
    await this.localRouter.syncLocalProviderConfig(snapshot);
    if (input.geminiApiKey !== undefined) {
      await this.localRouter.clearGeminiHealthCooldowns();
    }
    return snapshot;
  }

  async clearUserKey(provider: AIProviderType): Promise<AIConfigSnapshot> {
    const snapshot = await this.provider.clearUserKey(provider);
    this.providerHydrated = true;
    await this.localRouter.syncLocalProviderConfig(snapshot);
    return snapshot;
  }

  async fetchCustomModels(input?: { baseUrl?: string; apiKey?: string }): Promise<CustomModelDiscoveryResult> {
    this.assertOnline();
    const result = await this.provider.fetchCustomModels(input);
    if (result.models.length > 0) {
      await this.localRouter.updateLocalDiscoveredModels(result.models, input?.baseUrl);
    }
    return result;
  }

  async testConnection(input?: {
    provider?: AIProviderType;
    geminiApiKey?: string;
    customBaseUrl?: string;
    customApiKey?: string;
    customModel?: string;
  }): Promise<AIHealthStatus> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        provider: input?.provider ?? 'gemini',
        configured: true,
        connected: false,
        status: 'offline',
        message: 'You are currently offline. Local features work normally; AI requires an internet connection.',
      };
    }
    const result = await this.provider.testConnection(input);
    if (result.connected && result.provider === 'gemini') {
      await this.localRouter.clearGeminiHealthCooldowns();
      try {
        const snapshot = await this.provider.getConfig();
        this.providerHydrated = true;
        await this.localRouter.syncLocalProviderConfig(snapshot);
      } catch {
        // Keep connection test result even if secondary snapshot sync is unavailable
      }
    }
    return result;
  }

  async getQuotaStatus(): Promise<AIQuotaStatus> {
    return this.localRouter.getLocalQuotaStatus();
  }

  async getRoutingHistory(limit = 50): Promise<LocalRoutingHistoryEntry[]> {
    return this.localRouter.getRoutingHistory(limit);
  }

  async generateStructured<T>(params: {
    capabilityId: AICapabilityId;
    complexityOverride?: TaskComplexity;
    preferStrongestVerified?: boolean;
    systemInstruction: string;
    prompt: string;
    schema: z.ZodType<T>;
    image?: AIImageAttachment;
    signal?: AbortSignal;
  }): Promise<{ data: T; response: AIResponse }> {
    const response = await this.generateRawJson({
      capabilityId: params.capabilityId,
      complexityOverride: params.complexityOverride,
      preferStrongestVerified: params.preferStrongestVerified,
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      image: params.image,
      signal: params.signal,
    });
    const data = parseStructuredAIResponse(response.text, params.schema);
    return { data, response };
  }

  /**
   * Executes a JSON-mode routed generation through LocalAIRoutingService (or Custom Provider)
   * and returns the raw response text so callers like Personal Calibration can perform
   * strict no-fence Zod validation and controlled correction retries.
   */
  async generateRawJson(params: {
    capabilityId: AICapabilityId;
    complexityOverride?: TaskComplexity;
    preferStrongestVerified?: boolean;
    systemInstruction: string;
    prompt: string;
    image?: AIImageAttachment;
    signal?: AbortSignal;
    onPhaseChange?: (phase: CoachTurnPhase) => void;
    onFallbackSwitch?: (info: { failedModel: string; reason: string; attemptNumber: number }) => void;
  }): Promise<AIResponse> {
    this.assertOnline();
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }

    const estimatedInputTokens = estimateInputTokens({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      image: params.image,
    });

    const requestId = createGenerationRequestId();
    const active = await this.resolveActiveProviderLocally();

    // Custom provider local-first routing path (never applies Gemini quotas)
    if (active.provider === 'custom') {
      const start = this.nowProvider();
      try {
        const response = await this.provider.generate({
          capabilityId: params.capabilityId,
          systemInstruction: params.systemInstruction,
          prompt: params.prompt,
          jsonMode: true,
          image: params.image,
          signal: params.signal,
          selectedModel: active.customSelectedModel || undefined,
          estimatedInputTokens,
          requestId,
          attemptNumber: 1,
          primaryModel: active.customSelectedModel || undefined,
        });
        const durationMs = Math.max(0, this.nowProvider() - start);
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId: params.capabilityId,
          selectedModel: response.model || active.customSelectedModel,
          outcome: 'success',
          estimatedInputTokens,
          latencyMs: durationMs,
          usage: response.usage,
        });
        this.emitGenerationDiagnostic({
          requestId,
          capabilityId: params.capabilityId,
          primaryModel: response.model || active.customSelectedModel || undefined,
          selectedModel: response.model || active.customSelectedModel || undefined,
          attemptNumber: 1,
          attemptDurationMs: durationMs,
          completionStatus: 'succeeded',
        });
        return response;
      } catch (err) {
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          throw err;
        }
        const durationMs = Math.max(0, this.nowProvider() - start);
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Custom provider request failed.', true, undefined, {
                errorOrigin: 'custom_upstream',
                requestId,
              });
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId: params.capabilityId,
          selectedModel: active.customSelectedModel,
          outcome: 'error',
          estimatedInputTokens,
          latencyMs: durationMs,
          errorCode: aiErr.code,
        });
        this.emitGenerationDiagnostic({
          requestId,
          capabilityId: params.capabilityId,
          primaryModel: active.customSelectedModel || undefined,
          selectedModel: active.customSelectedModel || undefined,
          attemptNumber: 1,
          errorCategory: classifyAIErrorCategory(aiErr.code, aiErr.message),
          errorCode: aiErr.code,
          errorOrigin: aiErr.errorOrigin,
          upstreamStatus: aiErr.upstreamStatus,
          attemptDurationMs: durationMs,
          completionStatus: aiErr.code === 'CANCELLED' ? 'cancelled' : 'failed',
        });
        throw aiErr;
      }
    }

    // Google Gemini local-first multi-generation weighted routing & controlled fallback path
    const maxAttempts = 1 + AI_GOVERNANCE_CONFIG.queuePolicy.maxFallbackAttempts;
    const triedModels = new Set<string>();
    let primaryModel: string | undefined;
    let lastError: AIError | null = null;
    let preferFasterFallback = false;
    let lastFallbackReason: string | undefined;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (params.signal?.aborted) {
        const cancelErr = new AIError('CANCELLED', 'Request was cancelled.', false, undefined, {
          errorOrigin: 'client',
          requestId,
        });
        this.emitGenerationDiagnostic({
          requestId,
          capabilityId: params.capabilityId,
          primaryModel,
          attemptNumber: attempt + 1,
          errorCategory: 'cancelled',
          errorCode: 'CANCELLED',
          errorOrigin: 'client',
          attemptDurationMs: 0,
          fallbackReason: lastFallbackReason,
          completionStatus: 'cancelled',
        });
        throw cancelErr;
      }

      const attemptNumber = attempt + 1;
      let lease;
      try {
        lease = await this.localRouter.acquireGeminiRoute({
          capabilityId: params.capabilityId,
          complexityOverride: params.complexityOverride,
          preferStrongestVerified: preferFasterFallback ? false : params.preferStrongestVerified,
          preferFasterFallbackTier: preferFasterFallback,
          estimatedInputTokens,
          requiredCapabilities: {
            vision: Boolean(params.image),
            structuredJson: true,
          },
          excludeModelIds: triedModels,
          signal: params.signal,
        });
      } catch (routeErr) {
        const normalizedRouteErr =
          routeErr instanceof AIError
            ? routeErr
            : new AIError('AI_ERROR', routeErr instanceof Error ? routeErr.message : 'Unable to route AI request.', true);

        if (normalizedRouteErr.code === 'CANCELLED' || params.signal?.aborted) {
          const cancelErr = new AIError('CANCELLED', 'Request was cancelled.', false, undefined, {
            errorOrigin: 'client',
            requestId,
          });
          this.emitGenerationDiagnostic({
            requestId,
            capabilityId: params.capabilityId,
            primaryModel,
            attemptNumber,
            errorCategory: 'cancelled',
            errorCode: 'CANCELLED',
            errorOrigin: 'client',
            attemptDurationMs: 0,
            fallbackReason: lastFallbackReason,
            completionStatus: 'cancelled',
          });
          throw cancelErr;
        }

        if (lastError && attempt > 0) {
          const exhaustedMessage =
            normalizedRouteErr.code === 'RATE_LIMITED' || normalizedRouteErr.code === 'QUOTA_EXHAUSTED'
              ? `${lastError.message} No other compatible model has available quota right now (${normalizedRouteErr.message})`
              : `${lastError.message} No other compatible fallback model was available to complete this request.`;
          const finalErr = new AIError(
            lastError.code,
            exhaustedMessage,
            lastError.retryable,
            normalizedRouteErr.retryAfterMs ?? lastError.retryAfterMs,
            {
              upstreamStatus: lastError.upstreamStatus,
              errorOrigin: lastError.errorOrigin,
              requestId,
            },
          );
          this.emitGenerationDiagnostic({
            requestId,
            capabilityId: params.capabilityId,
            primaryModel,
            attemptNumber,
            errorCategory: classifyAIErrorCategory(finalErr.code, finalErr.message),
            errorCode: finalErr.code,
            errorOrigin: finalErr.errorOrigin,
            upstreamStatus: finalErr.upstreamStatus,
            attemptDurationMs: 0,
            fallbackReason: lastFallbackReason,
            completionStatus: 'failed',
          });
          throw finalErr;
        }

        this.emitGenerationDiagnostic({
          requestId,
          capabilityId: params.capabilityId,
          primaryModel,
          attemptNumber,
          errorCategory: classifyAIErrorCategory(normalizedRouteErr.code, normalizedRouteErr.message),
          errorCode: normalizedRouteErr.code,
          errorOrigin: normalizedRouteErr.errorOrigin ?? 'client',
          upstreamStatus: normalizedRouteErr.upstreamStatus,
          attemptDurationMs: 0,
          completionStatus: 'failed',
        });
        throw normalizedRouteErr;
      }

      // Defensive invariant: never dispatch the same failed model twice in one fallback chain
      if (triedModels.has(lease.modelId)) {
        throw lastError ?? new AIError('MODEL_UNAVAILABLE', 'No distinct compatible fallback model was available.', true, undefined, { requestId });
      }
      if (!primaryModel) {
        primaryModel = lease.modelId;
      }
      triedModels.add(lease.modelId);
      const isFallbackAttempt = attempt > 0 || lease.routedViaFallback;
      const start = this.nowProvider();

      try {
        const response = await this.provider.generate({
          capabilityId: params.capabilityId,
          systemInstruction: params.systemInstruction,
          prompt: params.prompt,
          jsonMode: true,
          image: params.image,
          signal: params.signal,
          selectedModel: lease.modelId,
          routedViaFallback: isFallbackAttempt,
          estimatedInputTokens,
          requestId,
          attemptNumber,
          primaryModel,
          fallbackReason: lastFallbackReason,
        });

        const durationMs = Math.max(0, this.nowProvider() - start);
        await this.localRouter.reconcileSuccess(lease, {
          capabilityId: params.capabilityId,
          usage: response.usage,
          latencyMs: durationMs,
          requestId,
          attemptNumber,
          fallbackReason: lastFallbackReason,
        });

        this.emitGenerationDiagnostic({
          requestId,
          capabilityId: params.capabilityId,
          primaryModel,
          selectedModel: lease.modelId,
          ...(isFallbackAttempt ? { selectedFallbackModel: lease.modelId } : {}),
          attemptNumber,
          attemptDurationMs: durationMs,
          fallbackReason: lastFallbackReason,
          completionStatus: 'succeeded',
        });

        return {
          ...response,
          routedViaFallback: Boolean(response.routedViaFallback || isFallbackAttempt),
        };
      } catch (err) {
        const durationMs = Math.max(0, this.nowProvider() - start);
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          await this.localRouter.reconcileFailure(lease, {
            capabilityId: params.capabilityId,
            error: new AIError('CANCELLED', 'Request blocked before dispatch.', false),
            latencyMs: durationMs,
            requestId,
            attemptNumber,
            fallbackReason: lastFallbackReason,
          });
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'AI request failed.', true, undefined, {
                errorOrigin: 'client',
                requestId,
              });

        await this.localRouter.reconcileFailure(lease, {
          capabilityId: params.capabilityId,
          error: aiErr,
          latencyMs: durationMs,
          requestId,
          attemptNumber,
          fallbackReason: lastFallbackReason,
        });
        lastError = aiErr;

        const errorCategory = classifyAIErrorCategory(aiErr.code, aiErr.message);
        const userCancelled = aiErr.code === 'CANCELLED' || Boolean(params.signal?.aborted);
        const canAttemptFallback =
          !userCancelled &&
          isFallbackEligibleError(aiErr.code) &&
          attempt + 1 < maxAttempts;

        this.emitGenerationDiagnostic({
          requestId,
          capabilityId: params.capabilityId,
          primaryModel,
          selectedModel: lease.modelId,
          ...(isFallbackAttempt ? { selectedFallbackModel: lease.modelId } : {}),
          attemptNumber,
          errorCategory,
          errorCode: aiErr.code,
          errorOrigin: aiErr.errorOrigin,
          upstreamStatus: aiErr.upstreamStatus,
          attemptDurationMs: durationMs,
          fallbackReason: lastFallbackReason,
          completionStatus: userCancelled
            ? 'cancelled'
            : canAttemptFallback
              ? 'retrying_fallback'
              : 'failed',
        });

        if (userCancelled) {
          throw aiErr.code === 'CANCELLED'
            ? aiErr
            : new AIError('CANCELLED', 'Request was cancelled.', false, undefined, {
                errorOrigin: 'client',
                requestId,
              });
        }

        if (!canAttemptFallback) {
          throw aiErr;
        }

        lastFallbackReason = `primary_${errorCategory}`;
        if (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE') {
          preferFasterFallback = true;
        }
        params.onFallbackSwitch?.({
          failedModel: lease.modelId,
          reason: lastFallbackReason,
          attemptNumber,
        });
        params.onPhaseChange?.('switching_model');
      }
    }

    throw lastError ?? new AIError('AI_ERROR', 'Unable to complete AI request.', true, undefined, { requestId });
  }

  async streamConversation(params: {
    capabilityId: AICapabilityId;
    complexityOverride?: TaskComplexity;
    systemInstruction: string;
    messages: AIChatTurn[];
    signal?: AbortSignal;
    onDelta: (chunk: string) => void;
    onResetStream?: (info: { failedModel: string; reason: string }) => void;
  }): Promise<AIResponse> {
    this.assertOnline();
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }

    const estimatedInputTokens = estimateInputTokens({
      systemInstruction: params.systemInstruction,
      messages: params.messages,
    });

    const active = await this.resolveActiveProviderLocally();

    // Custom provider local-first streaming path
    if (active.provider === 'custom') {
      const start = Date.now();
      try {
        const response = await this.provider.streamChat({
          capabilityId: params.capabilityId,
          systemInstruction: params.systemInstruction,
          messages: params.messages,
          signal: params.signal,
          onDelta: params.onDelta,
          selectedModel: active.customSelectedModel || undefined,
          estimatedInputTokens,
        });
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId: params.capabilityId,
          selectedModel: response.model || active.customSelectedModel,
          outcome: 'success',
          estimatedInputTokens,
          latencyMs: Date.now() - start,
          usage: response.usage,
        });
        return response;
      } catch (err) {
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Custom provider stream failed.', true);
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId: params.capabilityId,
          selectedModel: active.customSelectedModel,
          outcome: 'error',
          estimatedInputTokens,
          latencyMs: Date.now() - start,
          errorCode: aiErr.code,
        });
        throw aiErr;
      }
    }

    // Google Gemini local-first multi-generation streaming with automatic Flash Lite timeout recovery
    const maxAttempts = 1 + AI_GOVERNANCE_CONFIG.queuePolicy.maxFallbackAttempts;
    const triedModels = new Set<string>();
    let lastError: AIError | null = null;
    let preferFasterFallback = false;
    let lastFallbackReason: string | undefined;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (params.signal?.aborted) {
        throw new AIError('CANCELLED', 'Request was cancelled.', false, undefined, { errorOrigin: 'client' });
      }
      let lease;
      try {
        lease = await this.localRouter.acquireGeminiRoute({
          capabilityId: params.capabilityId,
          complexityOverride: params.complexityOverride,
          preferFasterFallbackTier: preferFasterFallback,
          estimatedInputTokens,
          requiredCapabilities: {
            streaming: true,
          },
          excludeModelIds: triedModels,
          signal: params.signal,
        });
      } catch (routeErr) {
        if (lastError && attempt > 0 && routeErr instanceof AIError && routeErr.code === 'MODEL_UNAVAILABLE') {
          throw lastError;
        }
        throw routeErr;
      }

      triedModels.add(lease.modelId);
      const start = Date.now();
      let emittedAnyDelta = false;
      let attemptActive = true;
      const isFallbackAttempt = attempt > 0 || lease.routedViaFallback;

      try {
        const response = await this.provider.streamChat({
          capabilityId: params.capabilityId,
          systemInstruction: params.systemInstruction,
          messages: params.messages,
          signal: params.signal,
          selectedModel: lease.modelId,
          routedViaFallback: isFallbackAttempt,
          estimatedInputTokens,
          onDelta: (chunk) => {
            if (!attemptActive || params.signal?.aborted) return;
            if (chunk) emittedAnyDelta = true;
            params.onDelta(chunk);
          },
        });
        attemptActive = false;

        await this.localRouter.reconcileSuccess(lease, {
          capabilityId: params.capabilityId,
          usage: response.usage,
          latencyMs: Date.now() - start,
          attemptNumber: attempt + 1,
          fallbackReason: lastFallbackReason,
        });

        return {
          ...response,
          routedViaFallback: Boolean(response.routedViaFallback || isFallbackAttempt),
        };
      } catch (err) {
        attemptActive = false;
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          await this.localRouter.reconcileFailure(lease, {
            capabilityId: params.capabilityId,
            error: new AIError('CANCELLED', 'Stream blocked before dispatch.', false),
            latencyMs: Date.now() - start,
            attemptNumber: attempt + 1,
            fallbackReason: lastFallbackReason,
          });
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Streaming connection failed.', true);

        await this.localRouter.reconcileFailure(lease, {
          capabilityId: params.capabilityId,
          error: aiErr,
          latencyMs: Date.now() - start,
          attemptNumber: attempt + 1,
          fallbackReason: lastFallbackReason,
        });
        lastError = aiErr;

        const userCancelled = aiErr.code === 'CANCELLED' || Boolean(params.signal?.aborted);
        const canResetMidStream =
          emittedAnyDelta &&
          Boolean(params.onResetStream) &&
          (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE');
        const canRetry =
          !userCancelled &&
          isFallbackEligibleError(aiErr.code) &&
          (!emittedAnyDelta || canResetMidStream) &&
          attempt + 1 < maxAttempts;

        if (!canRetry) {
          throw userCancelled && aiErr.code !== 'CANCELLED'
            ? new AIError('CANCELLED', 'Request was cancelled.', false, undefined, { errorOrigin: 'client' })
            : aiErr;
        }

        const errCat = classifyAIErrorCategory(aiErr.code, aiErr.message);
        lastFallbackReason = `stream_${errCat}`;
        if (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE') {
          preferFasterFallback = true;
        }
        if (emittedAnyDelta) {
          params.onResetStream?.({ failedModel: lease.modelId, reason: lastFallbackReason });
        }
      }
    }

    throw lastError ?? new AIError('AI_ERROR', 'Unable to start AI stream.', true);
  }

  /**
   * Dual-Model AI Coach Conversation Pipeline (Decision 1 + Dynamic Generative Pool).
   *
   * Workflow:
   * 1. Receive user's message & collect only compact non-PII classification context.
   * 2. Check TTL cache & in-flight deduplication; otherwise reserve independent Decision 1
   *    quota locally and call Gemini Decision 1 via the server proxy.
   * 3. Evaluate classification & confidence thresholds locally.
   * 4. Build targeted context & conversation window (preserving original user message).
   * 5. Select & reserve an eligible generative model from the dynamic verified pool.
   * 6. Stream generative response with pre-delta fallback and reconcile local telemetry.
   */
  async streamCoachConversation(params: StreamCoachConversationParams): Promise<CoachStreamResponse> {
    this.assertOnline();
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }
    if (params.messages.length === 0) {
      throw new AIError('INVALID_INPUT', 'At least one message is required for AI Coach.', false);
    }

    const capabilityId = params.capabilityId ?? 'personal_coach_chat';
    const active = await this.resolveActiveProviderLocally();

    // Custom provider path: skip Gemini Decision 1 and route locally to custom model
    if (active.provider === 'custom') {
      const fullContext = params.coachContext
        ? buildTargetedCoachingContext(params.coachContext)
        : '';
      const systemInstruction = params.coachContext
        ? PROMPT_TEMPLATES.personalCoachSystem(params.coachingTone, fullContext)
        : params.systemInstructionFallback ?? '';
      const estimatedInputTokens = estimateInputTokens({
        systemInstruction,
        messages: params.messages,
      });

      const start = this.nowProvider();
      try {
        const response = await this.provider.streamChat({
          capabilityId,
          systemInstruction,
          messages: params.messages,
          signal: params.signal,
          onDelta: params.onDelta,
          selectedModel: active.customSelectedModel || undefined,
          estimatedInputTokens,
        });
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId,
          selectedModel: response.model || active.customSelectedModel,
          outcome: 'success',
          estimatedInputTokens,
          latencyMs: this.nowProvider() - start,
          usage: response.usage,
        });
        return {
          ...response,
          coachRouting: {
            decisionUsed: false,
            fallbackUsed: false,
            selectedGenerativeModel: response.model || active.customSelectedModel || 'custom',
            selectedComplexity: 'standard',
            contextIncluded: {
              historyTurnsCount: params.messages.length,
              goalsAndHabits: Boolean(params.coachContext?.privacy.includeGoals || params.coachContext?.privacy.includeHabits),
              meridianRecords: Boolean(params.coachContext?.privacy.includeTasks || params.coachContext?.privacy.includeReflections),
              additionalRetrieval: false,
            },
          },
        };
      } catch (err) {
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Custom provider stream failed.', true);
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId,
          selectedModel: active.customSelectedModel,
          outcome: 'error',
          estimatedInputTokens,
          latencyMs: this.nowProvider() - start,
          errorCode: aiErr.code,
        });
        throw aiErr;
      }
    }

    // Step 1-4: Build compact classification input & execute/deduplicate Decision 1.
    // Personal Calibration (`onboarding_calibration_chat`) manages its own deterministic topic
    // state machine and passes no `coachContext` to filter, so skipping Decision 1 avoids
    // unnecessary latency and prevents misrouting into scarce complex-only Flash quota.
    const skipDecision1 = capabilityId === 'onboarding_calibration_chat' && !params.coachContext;
    const latestTurn = params.messages[params.messages.length - 1];
    const classificationInput: AICoachClassificationRequest = params.coachContext
      ? buildDecisionClassificationInput({
          currentMessage: latestTurn.content,
          historyTurns: params.messages,
          privacy: params.coachContext.privacy,
          profile: params.coachContext.profile,
          goals: params.coachContext.goals,
          habits: params.coachContext.habits,
          tasks: params.coachContext.tasks,
          reflections: params.coachContext.reflections,
          workouts: params.coachContext.workouts,
          meals: params.coachContext.meals,
          hasAttachment: params.hasAttachment,
        })
      : {
          currentMessage: latestTurn.content.trim().slice(0, 1_200),
          compactHistory: params.messages.slice(-5, -1).map((t) => ({
            role: t.role,
            summary: t.content.replace(/\s+/g, ' ').trim().slice(0, 160),
          })),
          contextOverview: {
            hasGoals: false,
            hasHabits: false,
            hasTasks: false,
            hasReflections: false,
            hasWorkouts: false,
            hasNutrition: false,
            focusAreas: [],
          },
          hasAttachment: Boolean(params.hasAttachment),
        };

    const { result: classification, fallbackReason } = skipDecision1
      ? {
          result: null,
          fallbackReason: 'Decision 1 skipped for guided calibration turn.',
        }
      : await this.classifyCoachTurnWithCache(classificationInput, params.signal);

    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }

    // Step 5: Evaluate Decision 1 locally and prepare targeted context & conversation window
    const decisionConfig = this.localRouter.getDecisionConfig();
    const evaluation = evaluateDecision1Classification(
      classification,
      decisionConfig.confidenceThresholds,
    );

    const targetedContext = params.coachContext
      ? buildTargetedCoachingContext(params.coachContext, evaluation.contextPlan)
      : '';
    const systemInstruction = params.coachContext
      ? PROMPT_TEMPLATES.personalCoachSystem(params.coachingTone, targetedContext)
      : params.systemInstructionFallback ?? '';

    const targetedMessages = sliceConversationPreservingLatest(
      params.messages,
      evaluation.contextPlan.maxHistoryTurns,
    );

    const estimatedInputTokens = estimateInputTokens({
      systemInstruction,
      messages: targetedMessages,
    });

    // Step 6-9: Acquire generative model locally & stream with unified Flash Lite fallback recovery
    const maxAttempts = 1 + AI_GOVERNANCE_CONFIG.queuePolicy.maxFallbackAttempts;
    const triedModels = new Set<string>();
    let lastError: AIError | null = null;
    let preferFasterFallback = false;
    let lastFallbackReason: string | undefined;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (params.signal?.aborted) {
        throw new AIError('CANCELLED', 'Request was cancelled.', false, undefined, { errorOrigin: 'client' });
      }
      let acquired;
      try {
        acquired = await this.localRouter.acquireGeminiCoachRoute({
          capabilityId,
          classification,
          fallbackReason: lastFallbackReason ?? fallbackReason,
          estimatedInputTokens,
          preferStrongestVerifiedOverride: preferFasterFallback ? false : undefined,
          preferFasterFallbackTier: preferFasterFallback,
          excludeModelIds: triedModels,
          signal: params.signal,
        });
      } catch (routeErr) {
        const normRouteErr =
          routeErr instanceof AIError
            ? routeErr
            : new AIError('AI_ERROR', routeErr instanceof Error ? routeErr.message : 'Unable to route AI stream.', true);
        if (normRouteErr.code === 'CANCELLED' || params.signal?.aborted) {
          throw new AIError('CANCELLED', 'Request was cancelled.', false, undefined, { errorOrigin: 'client' });
        }
        if (lastError && attempt > 0) {
          throw new AIError(
            lastError.code,
            `${lastError.message} No other compatible fallback model was available to complete this request.`,
            lastError.retryable,
            normRouteErr.retryAfterMs ?? lastError.retryAfterMs,
            { upstreamStatus: lastError.upstreamStatus, errorOrigin: lastError.errorOrigin },
          );
        }
        throw normRouteErr;
      }
      const { lease, decisionMetadata } = acquired;

      triedModels.add(lease.modelId);
      const isFallbackAttempt = attempt > 0 || lease.routedViaFallback;
      const start = this.nowProvider();
      let emittedAnyDelta = false;
      let attemptActive = true;

      try {
        const response = await this.provider.streamChat({
          capabilityId,
          systemInstruction,
          messages: targetedMessages,
          signal: params.signal,
          selectedModel: lease.modelId,
          routedViaFallback: isFallbackAttempt,
          estimatedInputTokens,
          onDelta: (chunk) => {
            if (!attemptActive || params.signal?.aborted) return;
            if (chunk) emittedAnyDelta = true;
            params.onDelta(chunk);
          },
        });
        attemptActive = false;

        await this.localRouter.reconcileSuccess(lease, {
          capabilityId,
          usage: response.usage,
          latencyMs: this.nowProvider() - start,
          attemptNumber: attempt + 1,
          fallbackReason: lastFallbackReason,
          decisionMetadata,
        });

        return {
          ...response,
          routedViaFallback: Boolean(response.routedViaFallback || isFallbackAttempt),
          coachRouting: {
            decisionUsed: Boolean(classification),
            decisionModelId: classification?.modelId,
            decisionLatencyMs: classification?.latencyMs,
            decisionCached: classification?.cached,
            fallbackUsed: !classification || evaluation.lowConfidenceFallback || isFallbackAttempt,
            fallbackReason: lastFallbackReason ?? decisionMetadata.fallbackReason,
            intent: classification?.intent.category,
            classifiedComplexity: classification?.complexity.level,
            responseRequirement: classification?.responseRequirement.style,
            modelCapabilityTier: classification?.modelCapability.tier,
            decisionConfidence: classification ? evaluation.overallConfidence : undefined,
            selectedGenerativeModel: response.model || lease.modelId,
            selectedComplexity: lease.complexity,
            contextIncluded: {
              historyTurnsCount: targetedMessages.length,
              goalsAndHabits: evaluation.contextPlan.includeGoalsAndHabits,
              meridianRecords: evaluation.contextPlan.includeMeridianRecords,
              additionalRetrieval: evaluation.contextPlan.includeAdditionalRetrieval,
            },
          },
        };
      } catch (err) {
        attemptActive = false;
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          await this.localRouter.reconcileFailure(lease, {
            capabilityId,
            error: new AIError('CANCELLED', 'Stream blocked before dispatch.', false),
            latencyMs: this.nowProvider() - start,
            attemptNumber: attempt + 1,
            fallbackReason: lastFallbackReason,
            decisionMetadata,
          });
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Streaming connection failed.', true);

        await this.localRouter.reconcileFailure(lease, {
          capabilityId,
          error: aiErr,
          latencyMs: this.nowProvider() - start,
          attemptNumber: attempt + 1,
          fallbackReason: lastFallbackReason,
          decisionMetadata,
        });
        lastError = aiErr;

        const userCancelled = aiErr.code === 'CANCELLED' || Boolean(params.signal?.aborted);
        const canResetMidStream =
          emittedAnyDelta &&
          Boolean(params.onResetStream) &&
          (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE');
        const canRetry =
          !userCancelled &&
          isFallbackEligibleError(aiErr.code) &&
          (!emittedAnyDelta || canResetMidStream) &&
          attempt + 1 < maxAttempts;

        if (!canRetry) {
          throw userCancelled && aiErr.code !== 'CANCELLED'
            ? new AIError('CANCELLED', 'Request was cancelled.', false, undefined, { errorOrigin: 'client' })
            : aiErr;
        }

        const errCat = classifyAIErrorCategory(aiErr.code, aiErr.message);
        lastFallbackReason = `stream_${errCat}`;
        if (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE') {
          preferFasterFallback = true;
        }
        params.onResetStream?.({ failedModel: lease.modelId, reason: lastFallbackReason });
        params.onPhaseChange?.('switching_model');
      }
    }

    throw lastError ?? new AIError('AI_ERROR', 'Unable to start AI Coach stream.', true);
  }

  /**
   * Structured JSON AI Coach Turn Pipeline (Reuses Decision 1 + Local Generative Pool + jsonMode).
   *
   * Mirrors `streamCoachConversation` for Decision 1 classification and model routing,
   * and mirrors Calibration's `generateRawJson` for strict JSON-mode generation so
   * `CoachActionService` can perform strict Zod validation and controlled correction retries.
   */
  async generateCoachStructuredTurn(
    params: GenerateCoachStructuredTurnParams,
  ): Promise<CoachStructuredTurnResponse> {
    this.assertOnline();
    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }
    if (params.messages.length === 0) {
      throw new AIError('INVALID_INPUT', 'At least one message is required for AI Coach.', false);
    }

    const capabilityId = params.capabilityId ?? 'personal_coach_chat';
    const active = await this.resolveActiveProviderLocally();

    const defaultContextPlan = {
      includeHistory: true,
      maxHistoryTurns: 12,
      includeGoalsAndHabits: true,
      includeMeridianRecords: true,
      includeAdditionalRetrieval: false,
    };

    if (active.provider === 'custom') {
      const { systemInstruction, prompt } = params.buildSystemAndPrompt(defaultContextPlan);
      const estimatedInputTokens = estimateInputTokens({ systemInstruction, prompt });
      const start = this.nowProvider();
      params.onPhaseChange?.('generating');
      try {
        const response = params.onDelta
          ? await this.provider.streamChat({
              capabilityId,
              systemInstruction,
              messages: [{ role: 'user', content: prompt }],
              jsonMode: true,
              signal: params.signal,
              onDelta: params.onDelta,
              selectedModel: active.customSelectedModel || undefined,
              estimatedInputTokens,
            })
          : await this.provider.generate({
              capabilityId,
              systemInstruction,
              prompt,
              jsonMode: true,
              signal: params.signal,
              selectedModel: active.customSelectedModel || undefined,
              estimatedInputTokens,
            });
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId,
          selectedModel: response.model || active.customSelectedModel,
          outcome: 'success',
          estimatedInputTokens,
          latencyMs: this.nowProvider() - start,
          usage: response.usage,
        });
        return {
          ...response,
          coachRouting: {
            decisionUsed: false,
            fallbackUsed: false,
            selectedGenerativeModel: response.model || active.customSelectedModel || 'custom',
            selectedComplexity: 'standard',
            contextIncluded: {
              historyTurnsCount: params.messages.length,
              goalsAndHabits: true,
              meridianRecords: true,
              additionalRetrieval: false,
            },
          },
        };
      } catch (err) {
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Custom provider request failed.', true);
        await this.localRouter.recordCustomProviderOutcome({
          capabilityId,
          selectedModel: active.customSelectedModel,
          outcome: 'error',
          estimatedInputTokens,
          latencyMs: this.nowProvider() - start,
          errorCode: aiErr.code,
        });
        throw aiErr;
      }
    }

    params.onPhaseChange?.('classifying');
    const { result: classification, fallbackReason } = await this.classifyCoachTurnWithCache(
      params.classificationInput,
      params.signal,
    );

    if (params.signal?.aborted) {
      throw new AIError('CANCELLED', 'Request was cancelled.', false);
    }

    const decisionConfig = this.localRouter.getDecisionConfig();
    const evaluation = evaluateDecision1Classification(
      classification,
      decisionConfig.confidenceThresholds,
    );

    params.onPhaseChange?.('selecting_context');
    const { systemInstruction, prompt } = params.buildSystemAndPrompt(evaluation.contextPlan, {
      responseStyle: evaluation.responseStyle,
      intent: evaluation.intent,
    });
    const estimatedInputTokens = estimateInputTokens({ systemInstruction, prompt });

    const requestId = createGenerationRequestId();
    const maxAttempts = 1 + AI_GOVERNANCE_CONFIG.queuePolicy.maxFallbackAttempts;
    const triedModels = new Set<string>();
    let primaryModel: string | undefined;
    let lastError: AIError | null = null;
    let preferFasterFallback = false;
    let lastFallbackReason: string | undefined;

    params.onPhaseChange?.('generating');
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const attemptNumber = attempt + 1;
      if (params.signal?.aborted) {
        const cancelErr = new AIError('CANCELLED', 'Request was cancelled.', false, undefined, {
          errorOrigin: 'client',
          requestId,
        });
        this.emitGenerationDiagnostic({
          requestId,
          capabilityId,
          primaryModel,
          attemptNumber,
          errorCategory: 'cancelled',
          errorCode: 'CANCELLED',
          errorOrigin: 'client',
          attemptDurationMs: 0,
          fallbackReason: lastFallbackReason,
          completionStatus: 'cancelled',
        });
        throw cancelErr;
      }

      let acquired;
      const useStreaming = Boolean(params.onDelta);
      try {
        acquired = await this.localRouter.acquireGeminiCoachRoute({
          capabilityId,
          classification,
          fallbackReason: lastFallbackReason ?? fallbackReason,
          estimatedInputTokens,
          requiredCapabilities: { structuredJson: true, ...(useStreaming ? { streaming: true } : {}) },
          preferStrongestVerifiedOverride: preferFasterFallback ? false : params.preferStrongestVerified,
          preferFasterFallbackTier: preferFasterFallback,
          excludeModelIds: triedModels,
          signal: params.signal,
        });
      } catch (routeErr) {
        const normRouteErr =
          routeErr instanceof AIError
            ? routeErr
            : new AIError('AI_ERROR', routeErr instanceof Error ? routeErr.message : 'Unable to route AI Coach request.', true);
        if (normRouteErr.code === 'CANCELLED' || params.signal?.aborted) {
          throw new AIError('CANCELLED', 'Request was cancelled.', false, undefined, { errorOrigin: 'client', requestId });
        }
        if (lastError && attempt > 0) {
          throw new AIError(
            lastError.code,
            `${lastError.message} No other compatible fallback model was available to complete this request.`,
            lastError.retryable,
            normRouteErr.retryAfterMs ?? lastError.retryAfterMs,
            { upstreamStatus: lastError.upstreamStatus, errorOrigin: lastError.errorOrigin, requestId },
          );
        }
        throw normRouteErr;
      }
      const { lease, decisionMetadata } = acquired;
      if (!primaryModel) primaryModel = lease.modelId;

      triedModels.add(lease.modelId);
      const isFallbackAttempt = attempt > 0 || lease.routedViaFallback;
      const start = this.nowProvider();
      let emittedAnyDelta = false;
      let attemptActive = true;

      try {
        const response = useStreaming
          ? await this.provider.streamChat({
              capabilityId,
              systemInstruction,
              messages: [{ role: 'user', content: prompt }],
              jsonMode: true,
              signal: params.signal,
              selectedModel: lease.modelId,
              routedViaFallback: isFallbackAttempt,
              estimatedInputTokens,
              onDelta: (chunk) => {
                if (!attemptActive || params.signal?.aborted) return;
                if (chunk) emittedAnyDelta = true;
                params.onDelta!(chunk);
              },
            })
          : await this.provider.generate({
              capabilityId,
              systemInstruction,
              prompt,
              jsonMode: true,
              signal: params.signal,
              selectedModel: lease.modelId,
              routedViaFallback: isFallbackAttempt,
              estimatedInputTokens,
              requestId,
              attemptNumber,
              primaryModel,
              fallbackReason: lastFallbackReason,
            });
        attemptActive = false;

        const durationMs = Math.max(0, this.nowProvider() - start);
        await this.localRouter.reconcileSuccess(lease, {
          capabilityId,
          usage: response.usage,
          latencyMs: durationMs,
          requestId,
          attemptNumber,
          fallbackReason: lastFallbackReason,
          decisionMetadata,
        });

        this.emitGenerationDiagnostic({
          requestId,
          capabilityId,
          primaryModel,
          selectedModel: lease.modelId,
          ...(isFallbackAttempt ? { selectedFallbackModel: lease.modelId } : {}),
          attemptNumber,
          attemptDurationMs: durationMs,
          fallbackReason: lastFallbackReason,
          completionStatus: 'succeeded',
        });

        return {
          ...response,
          routedViaFallback: Boolean(response.routedViaFallback || isFallbackAttempt),
          coachRouting: {
            decisionUsed: Boolean(classification),
            decisionModelId: classification?.modelId,
            decisionLatencyMs: classification?.latencyMs,
            decisionCached: classification?.cached,
            fallbackUsed: !classification || evaluation.lowConfidenceFallback || isFallbackAttempt,
            fallbackReason: lastFallbackReason ?? decisionMetadata.fallbackReason,
            intent: classification?.intent.category,
            classifiedComplexity: classification?.complexity.level,
            responseRequirement: classification?.responseRequirement.style,
            modelCapabilityTier: classification?.modelCapability.tier,
            decisionConfidence: classification ? evaluation.overallConfidence : undefined,
            selectedGenerativeModel: response.model || lease.modelId,
            selectedComplexity: lease.complexity,
            contextIncluded: {
              historyTurnsCount: Math.min(params.messages.length, evaluation.contextPlan.maxHistoryTurns),
              goalsAndHabits: evaluation.contextPlan.includeGoalsAndHabits,
              meridianRecords: evaluation.contextPlan.includeMeridianRecords,
              additionalRetrieval: evaluation.contextPlan.includeAdditionalRetrieval,
            },
          },
        };
      } catch (err) {
        attemptActive = false;
        const durationMs = Math.max(0, this.nowProvider() - start);
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          await this.localRouter.reconcileFailure(lease, {
            capabilityId,
            error: new AIError('CANCELLED', 'Coach turn blocked before dispatch.', false),
            latencyMs: durationMs,
            requestId,
            attemptNumber,
            fallbackReason: lastFallbackReason,
            decisionMetadata,
          });
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'AI Coach request failed.', true, undefined, {
                requestId,
              });

        await this.localRouter.reconcileFailure(lease, {
          capabilityId,
          error: aiErr,
          latencyMs: durationMs,
          requestId,
          attemptNumber,
          fallbackReason: lastFallbackReason,
          decisionMetadata,
        });
        lastError = aiErr;

        const errorCategory = classifyAIErrorCategory(aiErr.code, aiErr.message);
        const userCancelled = aiErr.code === 'CANCELLED' || Boolean(params.signal?.aborted);
        const canResetMidStream =
          emittedAnyDelta &&
          (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE');
        const canAttemptFallback =
          !userCancelled &&
          isFallbackEligibleError(aiErr.code) &&
          (!emittedAnyDelta || canResetMidStream) &&
          attempt + 1 < maxAttempts;

        this.emitGenerationDiagnostic({
          requestId,
          capabilityId,
          primaryModel,
          selectedModel: lease.modelId,
          ...(isFallbackAttempt ? { selectedFallbackModel: lease.modelId } : {}),
          attemptNumber,
          errorCategory,
          errorCode: aiErr.code,
          errorOrigin: aiErr.errorOrigin,
          upstreamStatus: aiErr.upstreamStatus,
          attemptDurationMs: durationMs,
          fallbackReason: lastFallbackReason,
          completionStatus: userCancelled
            ? 'cancelled'
            : canAttemptFallback
              ? 'retrying_fallback'
              : 'failed',
        });

        if (userCancelled) {
          throw aiErr.code === 'CANCELLED'
            ? aiErr
            : new AIError('CANCELLED', 'Request was cancelled.', false, undefined, {
                errorOrigin: 'client',
                requestId,
              });
        }

        if (!canAttemptFallback) {
          throw aiErr;
        }

        lastFallbackReason = `primary_${errorCategory}`;
        if (aiErr.code === 'TIMEOUT' || aiErr.code === 'SERVICE_UNAVAILABLE') {
          preferFasterFallback = true;
        }
        params.onResetStream?.({ failedModel: lease.modelId, reason: lastFallbackReason });
        params.onPhaseChange?.('switching_model');
      }
    }

    throw lastError ?? new AIError('AI_ERROR', 'Unable to complete AI Coach turn.', true, undefined, { requestId });
  }

  private async classifyCoachTurnWithCache(
    request: AICoachClassificationRequest,
    signal?: AbortSignal,
  ): Promise<{ result: AICoachClassificationResult | null; fallbackReason?: string }> {
    if (!this.provider.classifyCoachTurn) {
      return {
        result: null,
        fallbackReason: 'Decision 1 adapter not configured; using local fallback.',
      };
    }

    const nowMs = this.nowProvider();
    const cacheKey = buildDecisionCacheKey(request);

    // Prune expired cache entries opportunistically and check hit
    const cached = this.decisionCache.get(cacheKey);
    if (cached) {
      if (cached.expiresAtMs > nowMs) {
        return {
          result: {
            ...cached.result,
            cached: true,
            latencyMs: 0,
          },
        };
      }
      this.decisionCache.delete(cacheKey);
    }

    // Deduplicate concurrent identical requests so duplicate Decision 1 calls never fire
    const existingInFlight = this.inFlightDecisions.get(cacheKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const work = (async (): Promise<{ result: AICoachClassificationResult | null; fallbackReason?: string }> => {
      const estimatedDecisionTokens = estimateInputTokens({
        prompt: JSON.stringify(request),
      });
      const acquired = await this.localRouter.acquireDecisionRoute({
        estimatedInputTokens: estimatedDecisionTokens,
      });

      if (!acquired.available || !acquired.lease) {
        return {
          result: null,
          fallbackReason: acquired.reason ?? 'Decision 1 local quota unavailable; using local fallback.',
        };
      }

      const { lease } = acquired;
      const start = this.nowProvider();
      try {
        const result = await this.provider.classifyCoachTurn!({
          ...request,
          estimatedInputTokens: estimatedDecisionTokens,
          signal,
        });
        const latencyMs = Math.max(0, this.nowProvider() - start);

        await this.localRouter.reconcileDecisionSuccess(lease, {
          actualInputTokens: result.usage.actualInputTokens,
          latencyMs: result.latencyMs || latencyMs,
        });

        const ttlMs = this.localRouter.getDecisionConfig().cacheTtlMs;
        if (ttlMs > 0) {
          if (this.decisionCache.size >= MAX_DECISION_CACHE_ENTRIES) {
            const oldestKey = this.decisionCache.keys().next().value;
            if (oldestKey !== undefined) {
              this.decisionCache.delete(oldestKey);
            }
          }
          this.decisionCache.set(cacheKey, {
            result: { ...result, cached: false },
            expiresAtMs: this.nowProvider() + ttlMs,
          });
        }

        return { result: { ...result, cached: false } };
      } catch (err) {
        if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
          await this.localRouter.reconcileDecisionFailure(lease, {
            error: new AIError('CANCELLED', 'Classification blocked before dispatch.', false),
            latencyMs: Math.max(0, this.nowProvider() - start),
          });
          throw err;
        }
        const aiErr =
          err instanceof AIError
            ? err
            : new AIError('AI_ERROR', err instanceof Error ? err.message : 'Decision 1 request failed.', true);

        await this.localRouter.reconcileDecisionFailure(lease, {
          error: aiErr,
          latencyMs: Math.max(0, this.nowProvider() - start),
        });

        if (
          aiErr.code === 'CANCELLED' ||
          aiErr.code === 'UNCONFIGURED' ||
          (aiErr.code === 'AUTH_ERROR' && aiErr.upstreamStatus !== 403)
        ) {
          throw aiErr;
        }

        return {
          result: null,
          fallbackReason: `Decision 1 fallback (${aiErr.code}): ${aiErr.message}`,
        };
      }
    })();

    this.inFlightDecisions.set(cacheKey, work);
    try {
      return await work;
    } finally {
      this.inFlightDecisions.delete(cacheKey);
    }
  }
}
