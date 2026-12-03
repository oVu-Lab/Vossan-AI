import {
  AIError,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type AICapabilityId,
  type AIConfigSnapshot,
  type AIErrorCode,
  type AIErrorOrigin,
  type AIHealthStatus,
  type AIProvider,
  type AIProviderType,
  type AIQuotaStatus,
  type AIRequest,
  type AIResponse,
  type AISaveConfigInput,
  type AIStreamRequest,
  type CustomModelDiscoveryResult,
} from '../../domain/aiContracts';
import { AI_GOVERNANCE_CONFIG, GEMINI_DECISION_MODEL_CONFIG } from '../../config/aiGovernanceConfig';
import { APP_CONFIG } from '../../config/appConfig';
import type { TurnstileTokenProvider } from '../security/turnstileClient';
import {
  getThirdPartyProviderKey,
  resolveDisclosurePurposeForCapability,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';
import type { ThirdPartyAIDisclosureGatePort } from '../../application/ports';
import {
  getCsrfToken,
  getCsrfTokenGeneration,
  rememberCsrfTokenFromResponse,
  withCsrfToken,
} from '../security/csrfTokenStore';

/**
 * L2 Infrastructure Adapter for Meridian's Server-Side AI Proxy (/api/ai/*).
 *
 * Security invariants:
 * - Client code never imports @google/genai and never calls external AI hosts directly.
 * - API keys are never persisted in localStorage, sessionStorage, IndexedDB, or URLs.
 * - Uses same-origin HttpOnly session cookies + X-Meridian-AI-Request CSRF header.
 * - Submits Cloudflare Turnstile tokens via `X-Meridian-Turnstile-Token` (and body field)
 *   for required (`/api/ai/test`) and adaptive-challenged endpoints, retrying at most once
 *   on `403 TURNSTILE_REQUIRED` with a freshly executed token.
 */

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'X-Meridian-AI-Request': '1',
} as const;

const TURNSTILE_HEADER = 'X-Meridian-Turnstile-Token';

function csrfHeaders(headers: HeadersInit = {}): HeadersInit {
  return withCsrfToken(headers);
}

function parseRetryAfterHeaderMs(headerVal: string | null): number | undefined {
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

function inferCodeFromHttpStatus(status: number): { code: AIErrorCode; retryable: boolean } {
  if (status === 401 || status === 403) return { code: 'AUTH_ERROR', retryable: false };
  if (status === 404) return { code: 'MODEL_UNAVAILABLE', retryable: false };
  if (status === 400) return { code: 'INVALID_INPUT', retryable: false };
  if (status === 412) return { code: 'UNCONFIGURED', retryable: false };
  if (status === 429) return { code: 'RATE_LIMITED', retryable: true };
  if (status === 408 || status === 504) return { code: 'TIMEOUT', retryable: true };
  if (status === 500 || status === 502 || status === 503) return { code: 'SERVICE_UNAVAILABLE', retryable: true };
  if (status === 499) return { code: 'CANCELLED', retryable: false };
  return { code: 'AI_ERROR', retryable: status >= 500 };
}

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<AIError> {
  const body = (await res.json().catch(() => ({}))) as {
    code?: AIErrorCode;
    message?: string;
    retryable?: boolean;
    retryAfterMs?: number;
    upstreamStatus?: number;
    errorOrigin?: AIErrorOrigin;
    requestId?: string;
  };
  const inferred = inferCodeFromHttpStatus(res.status);
  const code = body.code ?? inferred.code;
  const retryable =
    typeof body.retryable === 'boolean'
      ? body.retryable
      : code === 'TURNSTILE_REQUIRED'
        ? true
        : inferred.retryable;
  const retryAfterMs =
    typeof body.retryAfterMs === 'number'
      ? body.retryAfterMs
      : parseRetryAfterHeaderMs(res.headers.get('retry-after'));
  const upstreamStatus =
    typeof body.upstreamStatus === 'number'
      ? body.upstreamStatus
      : res.status >= 400
        ? res.status
        : undefined;
  const requestId =
    typeof body.requestId === 'string'
      ? body.requestId
      : res.headers.get('x-meridian-request-id') ?? undefined;

  return new AIError(
    code,
    body.message || fallbackMessage,
    retryable,
    retryAfterMs,
    {
      upstreamStatus,
      errorOrigin: body.errorOrigin ?? 'meridian_server',
      requestId,
    },
  );
}

export interface HttpGeminiProviderOptions {
  baseUrl?: string;
  generateTimeoutMs?: number;
  streamTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  turnstileTokenProvider?: TurnstileTokenProvider;
  disclosureGate?: ThirdPartyAIDisclosureGatePort;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError')) ||
    (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'))
  );
}

export class HttpGeminiProvider implements AIProvider {
  private readonly baseUrl: string;
  private readonly generateTimeoutMs: number;
  private readonly streamTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly turnstileTokenProvider?: TurnstileTokenProvider;
  private readonly disclosureGate?: ThirdPartyAIDisclosureGatePort;
  private lastConfigSnapshot?: AIConfigSnapshot;

  constructor(options: HttpGeminiProviderOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.generateTimeoutMs = options.generateTimeoutMs ?? APP_CONFIG.ai.requestTimeoutMs;
    this.streamTimeoutMs = options.streamTimeoutMs ?? 70_000;
    const baseFetch = options.fetchImpl ?? ((...args) => fetch(...args));
    this.fetchImpl = async (...args) => {
      const response = await baseFetch(...args);
      rememberCsrfTokenFromResponse(response);
      return response;
    };
    this.turnstileTokenProvider = options.turnstileTokenProvider;
    this.disclosureGate = options.disclosureGate;
  }

  private async assertDisclosureAllowed(
    capabilityId: AICapabilityId,
    purpose?: ThirdPartyDisclosurePurpose,
    providerIdentity?: { provider: AIProviderType; customBaseUrl?: string; customSelectedModel?: string },
  ): Promise<void> {
    if (!this.disclosureGate) return;
    // In HTTP proxy mode, the browser transmits to Meridian's Gemini proxy. The proxy may
    // forward to Google or to a user-configured custom endpoint; we gate on that known
    // provider identity. The local provider instance exposes full config; for HTTP mode
    // we conservatively treat Gemini as the default when not configured locally.
    const identity =
      providerIdentity ??
      (this.lastConfigSnapshot?.provider === 'custom'
        ? {
            provider: 'custom' as const,
            customBaseUrl: this.lastConfigSnapshot.custom?.baseUrl,
            customSelectedModel: this.lastConfigSnapshot.custom?.selectedModel,
          }
        : { provider: 'gemini' as const });
    this.disclosureGate.assertAllowed(
      identity,
      purpose ?? resolveDisclosurePurposeForCapability(capabilityId),
      'ai_server_proxy',
    );
    await this.ensureServerEligibilitySynced(identity);
  }

  private async ensureServerEligibilitySynced(providerIdentity?: {
    provider: AIProviderType;
    customBaseUrl?: string;
  }): Promise<void> {
    const identity = providerIdentity ?? this.lastConfigSnapshot?.provider ?? 'gemini';
    const providerKey = getThirdPartyProviderKey(
      typeof identity === 'string'
        ? { provider: identity }
        : {
            provider: identity.provider,
            customBaseUrl: identity.customBaseUrl,
          },
    );
    const providerDeclaration = this.disclosureGate?.getProviderEligibility?.(providerKey);
    if (!providerDeclaration) return;

    try {
      const res = await this.fetchMutatingWithCsrfRetry('/api/ai/eligibility', () => ({
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfHeaders(JSON_HEADERS),
        body: JSON.stringify({
          providerDeclaration,
        }),
      }));
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { snapshot?: AIConfigSnapshot } | null;
        if (data?.snapshot) {
          this.lastConfigSnapshot = data.snapshot;
        }
      }
    } catch {
      // Server route will enforce independently if sync fails
    }
  }

  private async fetchMutatingWithCsrfRetry(
    path: string,
    buildInit: () => RequestInit,
  ): Promise<Response> {
    const generationBefore = getCsrfTokenGeneration();
    const res = await this.fetchImpl(this.url(path), buildInit());
    if (res.status !== 403) {
      return res;
    }

    const cloned = res.clone();
    const errBody = (await cloned.json().catch(() => ({}))) as { code?: string };
    // Never retry non-CSRF 403 responses (Turnstile challenges or eligibility rejections).
    if (errBody.code && errBody.code !== 'AUTH_ERROR') {
      return res;
    }

    if (getCsrfTokenGeneration() !== generationBefore && getCsrfToken()) {
      return this.fetchImpl(this.url(path), buildInit());
    }

    if (!getCsrfToken()) {
      try {
        await this.fetchImpl(this.url('/api/ai/config'), {
          method: 'GET',
          credentials: 'same-origin',
        });
      } catch {
        return res;
      }
      if (getCsrfToken()) {
        return this.fetchImpl(this.url(path), buildInit());
      }
    }

    return res;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private async resolveTurnstileToken(
    action: string,
    explicitToken?: string,
    forceRefresh = false,
  ): Promise<string | undefined> {
    if (!forceRefresh && explicitToken && explicitToken.trim().length > 0) {
      return explicitToken.trim();
    }
    if (!this.turnstileTokenProvider) {
      return undefined;
    }
    try {
      const token = await this.turnstileTokenProvider({ action, forceRefresh });
      return token && token.trim().length > 0 ? token.trim() : undefined;
    } catch (err) {
      throw new AIError(
        'TURNSTILE_REQUIRED',
        err instanceof Error
          ? err.message
          : 'Human verification failed. Please retry.',
        true,
        undefined,
        { errorOrigin: 'client' },
      );
    }
  }

  private buildJsonHeaders(turnstileToken?: string): Record<string, string> {
    return turnstileToken
      ? { ...JSON_HEADERS, [TURNSTILE_HEADER]: turnstileToken }
      : { ...JSON_HEADERS };
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    const res = await this.fetchImpl(this.url('/api/ai/config'), {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to load AI provider status.');
    }
    const snapshot = (await res.json()) as AIConfigSnapshot;
    this.lastConfigSnapshot = snapshot;
    return snapshot;
  }

  async saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot> {
    const identity =
      input.provider === 'custom'
        ? { provider: 'custom' as const, customBaseUrl: input.customBaseUrl }
        : { provider: 'gemini' as const };
    this.disclosureGate?.assertAIProviderEligible?.(identity, 'ai_server_proxy');
    await this.ensureServerEligibilitySynced(identity);
    const res = await this.fetchMutatingWithCsrfRetry('/api/ai/config', () => ({
      method: 'POST',
      credentials: 'same-origin',
      headers: csrfHeaders(JSON_HEADERS),
      body: JSON.stringify(input),
    }));
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to save AI provider configuration.');
    }
    const snapshot = (await res.json()) as AIConfigSnapshot;
    this.lastConfigSnapshot = snapshot;
    return snapshot;
  }

  async clearUserKey(provider: AIProviderType): Promise<AIConfigSnapshot> {
    await this.ensureServerEligibilitySynced();
    const res = await this.fetchMutatingWithCsrfRetry('/api/ai/config/key', () => ({
      method: 'DELETE',
      credentials: 'same-origin',
      headers: csrfHeaders(JSON_HEADERS),
      body: JSON.stringify({ provider }),
    }));
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to clear saved API key.');
    }
    const snapshot = (await res.json()) as AIConfigSnapshot;
    this.lastConfigSnapshot = snapshot;
    return snapshot;
  }

  async fetchCustomModels(input?: {
    baseUrl?: string;
    apiKey?: string;
    turnstileToken?: string;
  }): Promise<CustomModelDiscoveryResult> {
    await this.assertDisclosureAllowed('short_summary', 'coach_conversation', {
      provider: 'custom',
      customBaseUrl: input?.baseUrl ?? this.lastConfigSnapshot?.custom?.baseUrl,
      customSelectedModel: this.lastConfigSnapshot?.custom?.selectedModel,
    });
    const run = async (token?: string) =>
      this.fetchMutatingWithCsrfRetry('/api/ai/custom/models', () => ({
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfHeaders(this.buildJsonHeaders(token)),
        body: JSON.stringify({
          baseUrl: input?.baseUrl,
          apiKey: input?.apiKey,
          ...(token ? { turnstileToken: token } : {}),
        }),
      }));

    let token = input?.turnstileToken?.trim() || undefined;
    let res = await run(token);
    if (!res.ok && res.status === 403 && this.turnstileTokenProvider) {
      const cloned = res.clone();
      const errBody = (await cloned.json().catch(() => ({}))) as { code?: string };
      if (errBody.code === 'TURNSTILE_REQUIRED') {
        token = await this.resolveTurnstileToken('custom_models', undefined, true);
        if (token) {
          res = await run(token);
        }
      }
    }
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to fetch models from custom provider.');
    }
    return (await res.json()) as CustomModelDiscoveryResult;
  }

  async testConnection(input?: {
    provider?: AIProviderType;
    geminiApiKey?: string;
    customBaseUrl?: string;
    customApiKey?: string;
    customModel?: string;
    turnstileToken?: string;
  }): Promise<AIHealthStatus> {
    const targetProvider = input?.provider ?? this.lastConfigSnapshot?.provider ?? 'gemini';
    await this.assertDisclosureAllowed('short_summary', 'coach_conversation', {
      provider: targetProvider,
      customBaseUrl: input?.customBaseUrl ?? this.lastConfigSnapshot?.custom?.baseUrl,
      customSelectedModel: input?.customModel ?? this.lastConfigSnapshot?.custom?.selectedModel,
    });
    const payloadBase = {
      ...(input?.provider ? { provider: input.provider } : {}),
      ...(input?.geminiApiKey !== undefined ? { geminiApiKey: input.geminiApiKey } : {}),
      ...(input?.customBaseUrl !== undefined ? { customBaseUrl: input.customBaseUrl } : {}),
      ...(input?.customApiKey !== undefined ? { customApiKey: input.customApiKey } : {}),
      ...(input?.customModel !== undefined ? { customModel: input.customModel } : {}),
    };

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, AI_GOVERNANCE_CONFIG.geminiTimeouts.testConnectionTimeoutMs);

    const run = async (token?: string) =>
      this.fetchMutatingWithCsrfRetry('/api/ai/test', () => ({
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfHeaders(this.buildJsonHeaders(token)),
        signal: controller.signal,
        body: JSON.stringify({
          ...payloadBase,
          ...(token ? { turnstileToken: token } : {}),
        }),
      }));

    try {
      let token = await this.resolveTurnstileToken('ai_connection_test', input?.turnstileToken, false);
      let res = await run(token);

      if (!res.ok && res.status === 403 && this.turnstileTokenProvider) {
        const cloned = res.clone();
        const errBody = (await cloned.json().catch(() => ({}))) as { code?: string };
        if (errBody.code === 'TURNSTILE_REQUIRED') {
          token = await this.resolveTurnstileToken('ai_connection_test', undefined, true);
          if (token) {
            res = await run(token);
          }
        }
      }

      let rawBody: unknown;
      let parseFailed = false;
      try {
        rawBody = await res.json();
      } catch {
        parseFailed = true;
        rawBody = {};
      }
      if (res.ok && (parseFailed || !rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody))) {
        throw new AIError(
          'INVALID_RESPONSE',
          'Received a malformed connection test response from the AI service.',
          true,
          undefined,
          { errorOrigin: 'meridian_server', upstreamStatus: res.status },
        );
      }

      const body = rawBody as Partial<AIHealthStatus> & {
        code?: AIErrorCode;
        message?: string;
        retryable?: boolean;
        requestId?: string;
      };
      if (!res.ok && !('connected' in body)) {
        const inferred = inferCodeFromHttpStatus(res.status);
        const code = body.code ?? inferred.code;
        const retryable =
          typeof body.retryable === 'boolean'
            ? body.retryable
            : code === 'TURNSTILE_REQUIRED'
              ? true
              : inferred.retryable;
        throw new AIError(
          code,
          body.message || 'Unable to test AI connection.',
          retryable,
          undefined,
          {
            upstreamStatus: res.status,
            errorOrigin: 'meridian_server',
            requestId: body.requestId,
          },
        );
      }
      return {
        provider: body.provider ?? input?.provider ?? 'gemini',
        configured: Boolean(body.configured),
        connected: Boolean(body.connected),
        status: String(body.status ?? (res.ok ? 'ready' : 'error')),
        model: typeof body.model === 'string' ? body.model : undefined,
        latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : undefined,
        message: String(body.message ?? 'Unable to reach AI health endpoint.'),
      };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (timedOut || isAbortError(err)) {
        throw new AIError(
          'TIMEOUT',
          'The connection test timed out before completing. Please try again.',
          true,
          undefined,
          { errorOrigin: 'client', upstreamStatus: 504 },
        );
      }
      throw new AIError(
        'SERVICE_UNAVAILABLE',
        err instanceof Error ? err.message : 'Network error testing AI connection.',
        true,
        undefined,
        { errorOrigin: 'client' },
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async getQuotaStatus(): Promise<AIQuotaStatus> {
    const res = await this.fetchImpl(this.url('/api/ai/quota'), {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to read AI quota status.');
    }
    return (await res.json()) as AIQuotaStatus;
  }

  async classifyCoachTurn(request: AICoachClassificationRequest): Promise<AICoachClassificationResult> {
    await this.assertDisclosureAllowed('personal_coach_chat', 'coach_conversation');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_DECISION_MODEL_CONFIG.timeoutMs + 500);
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort);

    try {
      const res = await this.fetchMutatingWithCsrfRetry('/api/ai/decision', () => ({
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfHeaders(JSON_HEADERS),
        signal: controller.signal,
        body: JSON.stringify({
          currentMessage: request.currentMessage,
          compactHistory: request.compactHistory,
          contextOverview: request.contextOverview,
          hasAttachment: Boolean(request.hasAttachment),
        }),
      }));

      if (!res.ok) {
        throw await parseErrorResponse(res, 'Decision classification request failed.');
      }

      return (await res.json()) as AICoachClassificationResult;
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (isAbortError(err)) {
        if (request.signal?.aborted) {
          throw new AIError('CANCELLED', 'Classification cancelled.', false);
        }
        throw new AIError('TIMEOUT', 'Decision classification timed out.', true);
      }
      throw new AIError(
        'AI_ERROR',
        err instanceof Error ? err.message : 'Network error calling Decision API.',
        true,
      );
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    await this.assertDisclosureAllowed(request.capabilityId);
    if (request.signal?.aborted) {
      throw new AIError('CANCELLED', 'Generation stopped by user.', false, undefined, {
        errorOrigin: 'client',
        requestId: request.requestId,
      });
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.generateTimeoutMs);

    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const action =
      request.capabilityId === 'onboarding_calibration_synthesis' ||
      request.capabilityId === 'daily_plan_generator' ||
      request.capabilityId === 'goal_breakdown'
        ? 'plan_generation'
        : 'ai_generate';

    const dispatchGenerate = (token?: string) =>
      this.fetchMutatingWithCsrfRetry('/api/ai/generate', () => ({
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfHeaders(this.buildJsonHeaders(token)),
        signal: controller.signal,
        body: JSON.stringify({
          capabilityId: request.capabilityId,
          systemInstruction: request.systemInstruction,
          prompt: request.prompt,
          jsonMode: Boolean(request.jsonMode),
          image: request.image,
          selectedModel: request.selectedModel,
          routedViaFallback: Boolean(request.routedViaFallback),
          estimatedInputTokens: request.estimatedInputTokens,
          requestId: request.requestId,
          attemptNumber: request.attemptNumber,
          primaryModel: request.primaryModel,
          fallbackReason: request.fallbackReason,
          ...(token ? { turnstileToken: token } : {}),
        }),
      }));

    try {
      let token = request.turnstileToken?.trim() || undefined;
      let res = await dispatchGenerate(token);

      if (!res.ok && res.status === 403 && this.turnstileTokenProvider) {
        const cloned = res.clone();
        const errBody = (await cloned.json().catch(() => ({}))) as { code?: string };
        if (errBody.code === 'TURNSTILE_REQUIRED') {
          token = await this.resolveTurnstileToken(action, undefined, true);
          if (token) {
            res = await dispatchGenerate(token);
          }
        }
      }

      if (!res.ok) {
        throw await parseErrorResponse(res, 'AI request failed.');
      }

      let rawBody: unknown;
      try {
        rawBody = await res.json();
      } catch {
        throw new AIError(
          'INVALID_RESPONSE',
          'Received a malformed response from the AI service.',
          true,
          undefined,
          { errorOrigin: 'meridian_server', requestId: request.requestId },
        );
      }
      if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
        throw new AIError(
          'INVALID_RESPONSE',
          'Received an unexpected response format from the AI service.',
          true,
          undefined,
          { errorOrigin: 'meridian_server', requestId: request.requestId },
        );
      }
      const body = rawBody as Partial<AIResponse>;
      return {
        text: String(body.text ?? ''),
        model: String(body.model ?? request.selectedModel ?? 'auto'),
        provider: body.provider,
        routedViaFallback: Boolean(body.routedViaFallback ?? request.routedViaFallback),
        usage: body.usage,
      };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Generation stopped by user.', false, undefined, {
          errorOrigin: 'client',
          requestId: request.requestId,
        });
      }
      if (timedOut || isAbortError(err)) {
        throw new AIError(
          'TIMEOUT',
          'The AI request timed out before completing. Trying another available model if possible.',
          true,
          undefined,
          { errorOrigin: 'client', upstreamStatus: 504, requestId: request.requestId },
        );
      }
      throw new AIError(
        'SERVICE_UNAVAILABLE',
        err instanceof Error ? err.message : 'Network error calling AI service.',
        true,
        undefined,
        { errorOrigin: 'client', requestId: request.requestId },
      );
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async streamChat(request: AIStreamRequest): Promise<AIResponse> {
    await this.assertDisclosureAllowed(request.capabilityId);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.streamTimeoutMs);
    const onExternalAbort = () => controller.abort();

    if (request.signal?.aborted) {
      clearTimeout(timer);
      throw new AIError('CANCELLED', 'Response generation stopped.', false);
    }
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    const action =
      request.capabilityId === 'onboarding_calibration_chat' ? 'calibration' : 'ai_stream';

    const dispatchStream = (token?: string) =>
      this.fetchMutatingWithCsrfRetry('/api/ai/chat/stream', () => ({
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfHeaders(this.buildJsonHeaders(token)),
        signal: controller.signal,
        body: JSON.stringify({
          capabilityId: request.capabilityId,
          systemInstruction: request.systemInstruction,
          messages: request.messages,
          ...(request.jsonMode !== undefined ? { jsonMode: Boolean(request.jsonMode) } : {}),
          selectedModel: request.selectedModel,
          routedViaFallback: Boolean(request.routedViaFallback),
          estimatedInputTokens: request.estimatedInputTokens,
          ...(token ? { turnstileToken: token } : {}),
        }),
      }));

    try {
      let token = request.turnstileToken?.trim() || undefined;
      let res = await dispatchStream(token);

      if (!res.ok && res.status === 403 && this.turnstileTokenProvider) {
        const cloned = res.clone();
        const errBody = (await cloned.json().catch(() => ({}))) as { code?: string };
        if (errBody.code === 'TURNSTILE_REQUIRED') {
          token = await this.resolveTurnstileToken(action, undefined, true);
          if (token) {
            res = await dispatchStream(token);
          }
        }
      }

      if (!res.ok) {
        throw await parseErrorResponse(res, 'Unable to start AI coaching stream.');
      }

      if (!res.body) {
        throw new AIError('SERVICE_UNAVAILABLE', 'Streaming response body unavailable.', true);
      }

      reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let finalModel = request.selectedModel ?? 'auto';
      let provider: AIProviderType | undefined;
      let routedViaFallback = Boolean(request.routedViaFallback);
      let usage: AIResponse['usage'];
      let receivedDone = false;

      const processFrame = (rawFrame: string) => {
        const dataLines = rawFrame
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && !line.startsWith(':'))
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .filter(Boolean);

        if (dataLines.length === 0) return;

        const jsonStr = dataLines.join('\n');
        let payload: {
          type?: 'delta' | 'done' | 'error';
          text?: string;
          model?: string;
          provider?: AIProviderType;
          routedViaFallback?: boolean;
          usage?: AIResponse['usage'];
          code?: AIErrorCode;
          message?: string;
          retryable?: boolean;
          retryAfterMs?: number;
        };

        try {
          payload = JSON.parse(jsonStr);
        } catch {
          throw new AIError('INVALID_RESPONSE', 'Received malformed streaming data from the AI service.', true);
        }

        if (payload.type === 'delta' && payload.text) {
          fullText += payload.text;
          request.onDelta(payload.text);
        } else if (payload.type === 'done') {
          receivedDone = true;
          if (payload.model) finalModel = payload.model;
          if (payload.provider) provider = payload.provider;
          if (typeof payload.routedViaFallback === 'boolean') {
            routedViaFallback = payload.routedViaFallback;
          }
          if (payload.usage) usage = payload.usage;
        } else if (payload.type === 'error') {
          throw new AIError(
            payload.code ?? 'AI_ERROR',
            payload.message ?? 'Stream interrupted.',
            Boolean(payload.retryable),
            payload.retryAfterMs,
          );
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          if (buffer.trim()) {
            processFrame(buffer);
          }
          break;
        }
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          processFrame(frame);
        }
      }

      if (!receivedDone) {
        if (request.signal?.aborted) {
          throw new AIError('CANCELLED', 'Response generation stopped.', false);
        }
        throw new AIError(
          'SERVICE_UNAVAILABLE',
          'The AI streaming connection closed before finishing the response. Please try again.',
          true,
        );
      }

      return { text: fullText, model: finalModel, provider, routedViaFallback, usage };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (isAbortError(err)) {
        if (request.signal?.aborted) {
          throw new AIError('CANCELLED', 'Response generation stopped.', false);
        }
        throw new AIError('TIMEOUT', 'The AI response timed out before completing. Please try again.', true);
      }
      throw new AIError(
        'SERVICE_UNAVAILABLE',
        err instanceof Error ? err.message : 'Streaming connection failed.',
        true,
      );
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
      if (reader) {
        reader.cancel().catch(() => {});
      }
    }
  }
}
