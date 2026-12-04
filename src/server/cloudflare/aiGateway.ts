import {
  AI_GOVERNANCE_CONFIG,
  resolveGeminiModelPoolRuntime,
  type ResolvedGeminiModelRuntimeConfig,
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
  type CustomDiscoveredModel,
  type CustomModelDiscoveryResult,
} from '../../domain/aiContracts';
import { estimateInputTokens } from '../../domain/aiRouting';
import {
  COACH_DECISION_QUESTIONS,
  GEMINI_DECISIONS_PATH,
  buildCoachDecisionRequest,
  validateAndNormalizeDecisionResponse,
} from '../../domain/geminiDecisions';
import { redactSecretsWeb } from '../security/cryptoUtils';
import { RESOURCE_COST_LIMITS } from '../security/policyRegistry';
import {
  assertSafeCustomProviderUrl,
  buildSafeCustomEndpoint,
} from '../security/ssrfGuard';
import type { DurableObjectStubLike, MeridianWorkerEnv } from './types';
import type { ResolvedSessionCredentials } from './sessionCoordinatorDO';

/**
 * Pure Web-Standard Cloudflare Workers AI Provider Gateway (L2 Server).
 *
 * Zero Node.js dependencies (`fetch`, `AbortController`, `ReadableStream`, `TextDecoder` only).
 * Coordinates all Gemini & Custom OpenAI-compatible provider traffic through:
 * - `GlobalQuotaCoordinatorDO` for strict global atomic RPM/TPM/RPD & cooldown limits.
 * - Strict SSRF guard (`assertSafeCustomProviderUrl` + `redirect: 'error'`).
 * - Normalized secret-free error responses (never leaks upstream stack traces or keys).
 * - Full SSE streaming with first-visible-text timeout, total generation timeout,
 *   empty-stream detection, premature closure detection, and client disconnect abort propagation.
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface NormalizedWorkerError {
  status: number;
  code: AIErrorCode | 'TURNSTILE_REQUIRED' | 'PAYLOAD_TOO_LARGE';
  message: string;
  retryable: boolean;
  retryAfterMs?: number;
  errorOrigin: AIErrorOrigin;
  upstreamStatus?: number;
}

function parseRetryAfterMs(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  const secs = Number(trimmed);
  if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
  const dt = Date.parse(trimmed);
  if (Number.isFinite(dt) && dt > Date.now()) return dt - Date.now();
  return undefined;
}

function isDailyQuotaText(raw: string): boolean {
  return /per\s*day|daily|GenerateRequestsPerDay|RPD/i.test(raw);
}

function capChatTurnPreservingTail(content: string, maxChars = RESOURCE_COST_LIMITS.maxChatTurnChars): string {
  if (content.length <= maxChars) return content;
  return content.slice(-maxChars);
}

function extractGeminiVisibleText(parts?: Array<{ text?: unknown; thought?: unknown }>): string {
  if (!Array.isArray(parts)) return '';
  let out = '';
  for (const part of parts) {
    if (!part || part.thought === true) continue;
    if (typeof part.text === 'string') {
      out += part.text;
    }
  }
  return out;
}

function isThinkingConfigRejectedError(status: number, errText: string): boolean {
  return status === 400 && /thinking.?config|thinking.?level/i.test(errText);
}

function extractSseFrameData(rawFrame: string): string | null {
  const dataLines: string[] = [];
  for (const rawLine of rawFrame.split(/\r?\n/)) {
    const trimmed = rawLine.trimEnd();
    if (!trimmed || trimmed.startsWith(':')) continue;
    if (trimmed.startsWith('data:')) {
      const value = trimmed.slice(5);
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
    }
  }
  if (dataLines.length === 0) return null;
  const joined = dataLines.join('\n').trim();
  return joined.length > 0 ? joined : null;
}

function extractStringEnv(env: MeridianWorkerEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export function normalizeWorkerProviderError(
  err: unknown,
  provider: 'gemini' | 'custom',
  secrets: Array<string | undefined | null> = [],
): NormalizedWorkerError {
  const upstreamOrigin: AIErrorOrigin = provider === 'gemini' ? 'gemini_upstream' : 'custom_upstream';

  if (err instanceof AIError) {
    const statusMap: Record<AIErrorCode, number> = {
      OFFLINE: 503,
      UNCONFIGURED: 412,
      AUTH_ERROR: 401,
      GEMINI_ELIGIBILITY_REQUIRED: 403,
      PROVIDER_AGE_RESTRICTED: 403,
      PROVIDER_REGION_RESTRICTED: 403,
      PROVIDER_POLICY_UNKNOWN: 403,
      PROVIDER_CLIENT_RESTRICTION: 403,
      PROVIDER_REVIEW_REQUIRED: 403,
      TURNSTILE_REQUIRED: 403,
      RATE_LIMITED: 429,
      QUOTA_EXHAUSTED: 429,
      MODEL_UNAVAILABLE: 404,
      CAPABILITY_UNSUPPORTED: 400,
      INVALID_ENDPOINT: 400,
      SERVICE_UNAVAILABLE: 503,
      TIMEOUT: 504,
      CANCELLED: 499,
      EMPTY_RESPONSE: 502,
      INVALID_RESPONSE: 502,
      INVALID_INPUT: 400,
      PERSISTENCE_FAILED: 503,
      AI_ERROR: 500,
    };
    const isServerLocal =
      err.code === 'UNCONFIGURED' ||
      err.code === 'INVALID_INPUT' ||
      err.code === 'INVALID_ENDPOINT' ||
      err.code === 'CAPABILITY_UNSUPPORTED' ||
      err.code === 'OFFLINE';
    return {
      status: statusMap[err.code] ?? 500,
      code: err.code,
      message: redactSecretsWeb(err.message, secrets),
      retryable: err.retryable,
      retryAfterMs: err.retryAfterMs,
      errorOrigin:
        err.errorOrigin ??
        (err.code === 'CANCELLED' ? 'client' : isServerLocal ? 'meridian_server' : upstreamOrigin),
      ...(err.upstreamStatus !== undefined ? { upstreamStatus: err.upstreamStatus } : {}),
    };
  }

  const raw = redactSecretsWeb(err instanceof Error ? err.message : String(err), secrets);
  const providerLabel = provider === 'gemini' ? 'Gemini' : 'custom AI provider';

  if (
    /401|403|API_KEY_INVALID|API_KEY_EXPIRED|API key not valid|API key expired|API key not found|invalid_api_key|Incorrect API key|UNAUTHENTICATED|PERMISSION_DENIED|Unauthorized/i.test(
      raw,
    )
  ) {
    return {
      status: /403|PERMISSION_DENIED/i.test(raw) ? 403 : 401,
      code: 'AUTH_ERROR',
      message: `Authentication failed for ${providerLabel}. Verify your API key in AI Setup.`,
      retryable: false,
      errorOrigin: upstreamOrigin,
      upstreamStatus: /403|PERMISSION_DENIED/i.test(raw) ? 403 : 401,
    };
  }
  if (/429|RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(raw)) {
    const daily = isDailyQuotaText(raw);
    return {
      status: 429,
      code: daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
      message: daily
        ? `${providerLabel} daily quota has been reached. Try again after the daily reset.`
        : `${providerLabel} rate limit reached. Please wait briefly before retrying.`,
      retryable: !daily,
      errorOrigin: upstreamOrigin,
      upstreamStatus: 429,
    };
  }
  if (/404|NOT_FOUND|model_not_found/i.test(raw)) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      message: `The requested ${providerLabel} model is unavailable.`,
      retryable: false,
      errorOrigin: upstreamOrigin,
      upstreamStatus: 404,
    };
  }
  if (/HTTP 400|INVALID_ARGUMENT|invalid_request|prohibited_content|image_safety|content_blocked|\bsafety\b/i.test(raw)) {
    return {
      status: 400,
      code: 'INVALID_INPUT',
      message: `${providerLabel} rejected the request as invalid.`,
      retryable: false,
      errorOrigin: upstreamOrigin,
      upstreamStatus: 400,
    };
  }
  if (/timeout|timed out|AbortError|504|408/i.test(raw)) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: `${providerLabel} timed out before completing the request.`,
      retryable: true,
      errorOrigin: upstreamOrigin,
      upstreamStatus: 504,
    };
  }
  if (/redirect/i.test(raw)) {
    return {
      status: 400,
      code: 'INVALID_ENDPOINT',
      message: 'Upstream provider attempted an unauthorized redirect and was blocked.',
      retryable: false,
      errorOrigin: 'meridian_server',
    };
  }
  if (/500|502|503|UNAVAILABLE|overloaded|network|fetch failed/i.test(raw)) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: `${providerLabel} is temporarily unavailable. Please try again shortly.`,
      retryable: true,
      errorOrigin: upstreamOrigin,
      upstreamStatus: 503,
    };
  }

  return {
    status: 500,
    code: 'AI_ERROR',
    message: `Unable to complete the ${providerLabel} request right now.`,
    retryable: true,
    errorOrigin: upstreamOrigin,
  };
}

function inferCustomModelCapabilities(raw: Record<string, unknown>, id: string): CustomDiscoveredModel {
  const lowerId = id.toLowerCase();
  const caps = (raw.capabilities ?? raw.architecture ?? {}) as Record<string, unknown>;
  const modalities = Array.isArray(caps.input_modalities)
    ? caps.input_modalities.map((m) => String(m).toLowerCase())
    : [];
  const supportsVision =
    caps.vision === true ||
    raw.vision === true ||
    modalities.includes('image') ||
    /(gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-4|gemini|pixtral|llava|qwen.*vl|vision|omni)/i.test(lowerId);
  const supportsAudio =
    caps.audio === true ||
    raw.audio === true ||
    modalities.includes('audio') ||
    /(audio|whisper|omni|gemini-3)/i.test(lowerId);
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id,
    supportsVision: Boolean(supportsVision),
    supportsAudio: Boolean(supportsAudio),
    supportsStreaming: true,
  };
}

async function doJson<T>(stub: DurableObjectStubLike, path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const res = await stub.fetch(`https://quota.internal${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return (await res.json()) as T;
}

export interface WorkerAIGatewayOptions {
  env: MeridianWorkerEnv;
  quotaStub: DurableObjectStubLike;
  fetchImpl?: typeof fetch;
  timeouts?: {
    generateTimeoutMs?: number;
    complexGenerateTimeoutMs?: number;
    streamFirstEventTimeoutMs?: number;
    streamTotalTimeoutMs?: number;
  };
}

export class WorkerAIGateway {
  private readonly env: MeridianWorkerEnv;
  private readonly quotaStub: DurableObjectStubLike;
  private readonly fetchImpl: typeof fetch;
  private readonly generateTimeoutMs: number;
  private readonly complexGenerateTimeoutMs: number;
  private readonly streamFirstEventTimeoutMs: number;
  private readonly streamTotalTimeoutMs: number;
  private readonly allowedCustomHosts: string[];
  private readonly verifyCustomDnsViaDoh: boolean;

  constructor(options: WorkerAIGatewayOptions) {
    this.env = options.env;
    this.quotaStub = options.quotaStub;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.generateTimeoutMs =
      options.timeouts?.generateTimeoutMs ??
      (Number.parseInt(options.env.MERIDIAN_GEMINI_GENERATE_TIMEOUT_MS ?? '', 10) ||
        AI_GOVERNANCE_CONFIG.geminiTimeouts.generateTimeoutMs);
    this.complexGenerateTimeoutMs =
      options.timeouts?.complexGenerateTimeoutMs ??
      (Number.parseInt(options.env.MERIDIAN_GEMINI_COMPLEX_GENERATE_TIMEOUT_MS ?? '', 10) ||
        AI_GOVERNANCE_CONFIG.geminiTimeouts.complexGenerateTimeoutMs);
    this.streamFirstEventTimeoutMs =
      options.timeouts?.streamFirstEventTimeoutMs ??
      (Number.parseInt(options.env.MERIDIAN_GEMINI_STREAM_FIRST_EVENT_TIMEOUT_MS ?? '', 10) ||
        AI_GOVERNANCE_CONFIG.geminiTimeouts.streamFirstEventTimeoutMs);
    this.streamTotalTimeoutMs =
      options.timeouts?.streamTotalTimeoutMs ??
      (Number.parseInt(options.env.MERIDIAN_GEMINI_STREAM_TOTAL_TIMEOUT_MS ?? '', 10) ||
        AI_GOVERNANCE_CONFIG.geminiTimeouts.streamTotalTimeoutMs);
    this.allowedCustomHosts = (options.env.CUSTOM_PROVIDER_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    this.verifyCustomDnsViaDoh = options.env.VERIFY_CUSTOM_DNS_VIA_DOH === 'true';
  }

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

    const { modelId } = await doJson<{ modelId: string | null }>(this.quotaStub, '/quota/test-model', 'GET');
    const pool = resolveGeminiModelPoolRuntime(extractStringEnv(this.env)).filter((m) => m.enabled);
    const lite = pool.filter((m) => m.modelClass === 'flash_lite').map((m) => m.id);
    const flash = pool.filter((m) => m.modelClass !== 'flash_lite').map((m) => m.id);
    const candidateModels = Array.from(
      new Set([...(modelId ? [modelId] : []), ...lite, ...flash]),
    );
    if (candidateModels.length === 0) {
      return {
        provider: 'gemini',
        configured: true,
        connected: false,
        status: 'model_unavailable',
        message: 'No Gemini models are currently enabled in configuration.',
      };
    }

    const start = Date.now();
    let lastError: NormalizedWorkerError | null = null;
    let lastModelId = candidateModels[0];

    for (const candidateId of candidateModels) {
      lastModelId = candidateId;
      try {
        const response = await this.executeGeminiGenerate({
          apiKey: formatCheck.normalizedKey,
          capabilityId: 'short_summary',
          systemInstruction: '',
          prompt: 'Respond with the single word: ready',
          jsonMode: false,
          requestedModel: candidateId,
          routedViaFallback: candidateId !== candidateModels[0],
          timeoutMsOverride: AI_GOVERNANCE_CONFIG.geminiTimeouts.testConnectionTimeoutMs,
        });
        const hasText = Boolean(response.text.trim());
        if (hasText) {
          return {
            provider: 'gemini',
            configured: true,
            connected: true,
            status: 'connected',
            model: response.model,
            latencyMs: Date.now() - start,
            message: 'Connected to Google Gemini successfully.',
          };
        }
        lastError = {
          status: 502,
          code: 'INVALID_RESPONSE',
          message: 'Google Gemini returned an empty response. Please try testing again.',
          retryable: true,
          errorOrigin: 'gemini_upstream',
        };
      } catch (err) {
        const norm = normalizeWorkerProviderError(err, 'gemini', [formatCheck.normalizedKey]);
        lastError = norm;
        const fallbackEligible =
          norm.code === 'MODEL_UNAVAILABLE' ||
          norm.code === 'SERVICE_UNAVAILABLE' ||
          norm.code === 'TIMEOUT' ||
          norm.code === 'RATE_LIMITED';
        if (!fallbackEligible) {
          return {
            provider: 'gemini',
            configured: true,
            connected: false,
            status: norm.code.toLowerCase(),
            model: candidateId,
            message: norm.message,
          };
        }
      }
    }

    return {
      provider: 'gemini',
      configured: true,
      connected: false,
      status: lastError ? lastError.code.toLowerCase() : 'invalid_response',
      model: lastModelId,
      message:
        lastError?.message ?? 'Google Gemini returned an empty response. Please try testing again.',
    };
  }

  async discoverCustomModels(baseUrl: string, apiKey?: string): Promise<CustomModelDiscoveryResult> {
    let safe: { normalizedBaseUrl: string; hostname: string };
    try {
      safe = await assertSafeCustomProviderUrl(baseUrl, {
        allowedHosts: this.allowedCustomHosts,
        verifyDnsViaDoh: this.verifyCustomDnsViaDoh,
        fetchImpl: this.fetchImpl,
      });
    } catch (err) {
      throw new AIError('INVALID_ENDPOINT', err instanceof Error ? err.message : 'Invalid Base URL.', false);
    }

    const acq = await doJson<{ ok: boolean; leaseId?: string; retryAfterMs?: number; reason?: string }>(
      this.quotaStub,
      '/quota/custom-acquire',
      'POST',
      { host: safe.hostname },
    );
    if (!acq.ok || !acq.leaseId) {
      throw new AIError('RATE_LIMITED', acq.reason ?? 'Custom provider busy.', true, acq.retryAfterMs);
    }

    const endpoint = buildSafeCustomEndpoint(safe.normalizedBaseUrl, '/models');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

      const res = await this.fetchImpl(endpoint, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new AIError('AUTH_ERROR', 'Authentication failed while fetching models. Check your API key.', false);
      }
      if (res.status === 429) {
        const rl = await doJson<{ waitMs: number }>(this.quotaStub, '/quota/custom-rate-limit', 'POST', {
          host: safe.hostname,
          retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
        });
        throw new AIError('RATE_LIMITED', 'Custom provider rate limit reached.', true, rl.waitMs);
      }
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        return {
          supported: false,
          models: [],
          message: 'This provider does not expose a /models discovery endpoint. Enter a model ID manually.',
        };
      }
      if (!res.ok) {
        throw new AIError('SERVICE_UNAVAILABLE', `Model discovery failed with HTTP ${res.status}.`, false);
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
        return { supported: false, models: [], message: 'Unexpected model discovery response.' };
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
        message: `Discovered ${discovered.length} available model${discovered.length === 1 ? '' : 's'}.`,
      };
    } finally {
      clearTimeout(timer);
      await doJson(this.quotaStub, '/quota/custom-release', 'POST', { leaseId: acq.leaseId });
    }
  }

  async testCustomConnection(baseUrl: string, apiKey: string | undefined, model: string): Promise<AIHealthStatus> {
    if (!baseUrl.trim() || !model.trim()) {
      return {
        provider: 'custom',
        configured: false,
        connected: false,
        status: 'unconfigured',
        message: 'Enter a valid HTTPS Base URL and model ID before testing.',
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
        connected: Boolean(response.text.trim()),
        status: 'connected',
        model: response.model,
        latencyMs: Date.now() - start,
        message: `Connected to custom provider (${response.model}) successfully.`,
      };
    } catch (err) {
      const norm = normalizeWorkerProviderError(err, 'custom', [apiKey]);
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

  async classifyCoachTurn(params: {
    credentials: ResolvedSessionCredentials;
    request: AICoachClassificationRequest;
  }): Promise<AICoachClassificationResult> {
    if (params.credentials.provider === 'custom') {
      throw new AIError('CAPABILITY_UNSUPPORTED', 'Decision 1 classification applies only to Google Gemini.', false);
    }
    if (!params.credentials.geminiApiKey) {
      throw new AIError('UNCONFIGURED', 'Google Gemini is not configured yet.', false);
    }

    const { payload, serializedInput } = buildCoachDecisionRequest(params.request);
    const estimatedInputTokens = estimateInputTokens({
      systemInstruction: JSON.stringify(COACH_DECISION_QUESTIONS),
      prompt: serializedInput,
    });

    const resv = await doJson<{
      ok: boolean;
      reservationId?: string;
      timeoutMs?: number;
      code?: AIErrorCode;
      reason?: string;
      retryAfterMs?: number;
    }>(this.quotaStub, '/quota/reserve-decision', 'POST', { estimatedInputTokens });

    if (!resv.ok || !resv.reservationId) {
      throw new AIError(resv.code ?? 'RATE_LIMITED', resv.reason ?? 'Decision quota reached.', resv.code === 'RATE_LIMITED', resv.retryAfterMs);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), resv.timeoutMs ?? 4_000);
    const start = Date.now();
    try {
      const endpoint = `https://generativelanguage.googleapis.com${GEMINI_DECISIONS_PATH}`;
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': params.credentials.geminiApiKey,
        },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (res.status === 429) {
          const rl = await doJson<{ cooldownMs: number; isDailyExhausted: boolean }>(
            this.quotaStub,
            '/quota/record-decision-rate-limit',
            'POST',
            { retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')), isDailyExhausted: isDailyQuotaText(text) },
          );
          throw new AIError(
            rl.isDailyExhausted ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
            'Gemini Decision 1 rate limit reached.',
            !rl.isDailyExhausted,
            rl.cooldownMs,
            { upstreamStatus: 429, errorOrigin: 'gemini_upstream' },
          );
        }
        if (res.status === 404) {
          await doJson(this.quotaStub, '/quota/release-decision', 'POST', { reservationId: resv.reservationId });
        }
        const norm = normalizeWorkerProviderError(new Error(`HTTP ${res.status}: ${text}`), 'gemini', [
          params.credentials.geminiApiKey,
        ]);
        await doJson(this.quotaStub, '/quota/record-decision-error', 'POST', { code: norm.code });
        throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
          upstreamStatus: res.status,
          errorOrigin: 'gemini_upstream',
        });
      }

      const raw = await res.json();
      const latencyMs = Date.now() - start;
      const normalized = validateAndNormalizeDecisionResponse(raw, estimatedInputTokens, latencyMs);
      await doJson(this.quotaStub, '/quota/reconcile-decision', 'POST', {
        reservationId: resv.reservationId,
        actualInputTokens: normalized.usage.actualInputTokens,
        latencyMs,
      });
      return normalized;
    } catch (err) {
      if (err instanceof AIError) throw err;
      const norm = normalizeWorkerProviderError(err, 'gemini', [params.credentials.geminiApiKey]);
      await doJson(this.quotaStub, '/quota/record-decision-error', 'POST', { code: norm.code });
      throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
        errorOrigin: norm.errorOrigin,
        upstreamStatus: norm.upstreamStatus,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async generate(params: {
    credentials: ResolvedSessionCredentials;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    prompt: string;
    jsonMode: boolean;
    image?: AIImageAttachment;
    requestedModel?: string;
    routedViaFallback: boolean;
    signal?: AbortSignal;
  }): Promise<AIResponse> {
    if (params.credentials.provider === 'custom') {
      const targetModel = params.requestedModel?.trim() || params.credentials.customModel;
      if (!params.credentials.customBaseUrl || !targetModel) {
        throw new AIError('UNCONFIGURED', 'Custom AI provider is not configured.', false);
      }
      return this.executeCustomGenerate({
        baseUrl: params.credentials.customBaseUrl,
        apiKey: params.credentials.customApiKey,
        model: targetModel,
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        jsonMode: params.jsonMode,
        image: params.image,
        discoveredModels: params.credentials.discoveredModels,
        signal: params.signal,
      });
    }

    return this.executeGeminiGenerate({
      apiKey: params.credentials.geminiApiKey,
      capabilityId: params.capabilityId,
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      jsonMode: params.jsonMode,
      image: params.image,
      requestedModel: params.requestedModel,
      routedViaFallback: params.routedViaFallback,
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
    timeoutMsOverride?: number;
  }): Promise<AIResponse> {
    if (!params.apiKey) {
      throw new AIError('UNCONFIGURED', 'Google Gemini is not configured yet.', false);
    }

    const estimatedInputTokens = estimateInputTokens({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      image: params.image,
    });

    const resv = await doJson<{
      ok: boolean;
      reservationId?: string;
      modelId?: string;
      modelConfig?: ResolvedGeminiModelRuntimeConfig;
      routedViaFallback?: boolean;
      code?: AIErrorCode;
      reason?: string;
      retryAfterMs?: number;
    }>(this.quotaStub, '/quota/reserve-model', 'POST', {
      modelId: params.requestedModel,
      capabilityId: params.capabilityId,
      estimatedInputTokens,
      requiredCapabilities: { vision: Boolean(params.image), structuredJson: params.jsonMode },
      routedViaFallback: params.routedViaFallback,
    });

    if (!resv.ok || !resv.reservationId || !resv.modelId || !resv.modelConfig) {
      throw new AIError(
        resv.code ?? 'RATE_LIMITED',
        resv.reason ?? 'Gemini quota limit reached.',
        resv.code === 'RATE_LIMITED',
        resv.retryAfterMs,
        { errorOrigin: 'meridian_server' },
      );
    }

    const isComplex =
      params.capabilityId === 'onboarding_calibration_synthesis' ||
      params.capabilityId === 'weekly_progress_review';
    const timeoutMs =
      params.timeoutMsOverride ?? (isComplex ? this.complexGenerateTimeoutMs : this.generateTimeoutMs);

    const controller = new AbortController();
    let abortReason: 'client' | 'timeout' | null = null;
    const onExternalAbort = () => {
      if (!abortReason) abortReason = 'client';
      controller.abort();
    };
    if (params.signal?.aborted) {
      await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
      throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, { errorOrigin: 'client' });
    }
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      if (!abortReason) abortReason = 'timeout';
      controller.abort();
    }, timeoutMs);

    const start = Date.now();
    try {
      const parts: Array<Record<string, unknown>> = [];
      if (params.image) {
        parts.push({ inline_data: { mime_type: params.image.mimeType, data: params.image.base64Data } });
      }
      parts.push({ text: params.prompt.trim() });

      const generationConfig: Record<string, unknown> = {
        maxOutputTokens: RESOURCE_COST_LIMITS.maxOutputTokens,
      };
      if (params.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      const preferMinimalThinking =
        params.capabilityId === 'short_summary' ||
        params.capabilityId === 'onboarding_calibration_chat' ||
        params.capabilityId === 'social_roleplay_turn';
      if (preferMinimalThinking && resv.modelConfig.supportsMinimalThinking) {
        generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      } else if (resv.modelConfig.supportsThinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
      }

      const payload: Record<string, unknown> = {
        contents: [{ role: 'user', parts }],
        generationConfig,
      };
      if (params.systemInstruction.trim()) {
        payload.systemInstruction = { parts: [{ text: params.systemInstruction.trim() }] };
      }

      const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(resv.modelId)}:generateContent`;
      const sendGenerate = (bodyPayload: Record<string, unknown>) =>
        this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': params.apiKey!,
          },
          body: JSON.stringify(bodyPayload),
          redirect: 'error',
          signal: controller.signal,
        });

      let res = await sendGenerate(payload);
      if (!res.ok) {
        let errText = await res.text().catch(() => '');
        if (generationConfig.thinkingConfig && isThinkingConfigRejectedError(res.status, errText)) {
          const fallbackGenConfig = { ...generationConfig };
          delete fallbackGenConfig.thinkingConfig;
          res = await sendGenerate({
            ...payload,
            generationConfig: fallbackGenConfig,
          });
          if (!res.ok) {
            errText = await res.text().catch(() => '');
          }
        }
        if (!res.ok) {
          if (res.status === 429) {
            const rl = await doJson<{ cooldownMs: number; isDailyExhausted: boolean }>(
              this.quotaStub,
              '/quota/record-rate-limit',
              'POST',
              {
                modelId: resv.modelId,
                retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
                isDailyExhausted: isDailyQuotaText(errText),
              },
            );
            throw new AIError(
              rl.isDailyExhausted ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
              rl.isDailyExhausted
                ? 'Gemini daily quota has been reached.'
                : 'Gemini rate limit reached. Please wait briefly.',
              !rl.isDailyExhausted,
              rl.cooldownMs,
              { errorOrigin: 'gemini_upstream', upstreamStatus: 429 },
            );
          }
          const norm = normalizeWorkerProviderError(new Error(`HTTP ${res.status}: ${errText}`), 'gemini', [
            params.apiKey,
          ]);
          if (
            norm.code === 'MODEL_UNAVAILABLE' ||
            norm.code === 'AUTH_ERROR' ||
            norm.code === 'INVALID_INPUT' ||
            norm.code === 'CAPABILITY_UNSUPPORTED'
          ) {
            await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
          }
          await doJson(this.quotaStub, '/quota/record-error', 'POST', {
            modelId: resv.modelId,
            code: norm.code,
          });
          throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
            errorOrigin: 'gemini_upstream',
            upstreamStatus: res.status,
          });
        }
      }

      let json: {
        promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };
      try {
        const parsed = await res.json();
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Unexpected response shape');
        }
        json = parsed as typeof json;
      } catch {
        throw new AIError('INVALID_RESPONSE', 'Google Gemini returned a malformed response. Please try again.', true, undefined, {
          errorOrigin: 'gemini_upstream',
        });
      }

      const blockReason = json.promptFeedback?.blockReason;
      if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
        throw new AIError(
          'INVALID_INPUT',
          `Google Gemini blocked the request due to safety filters (${blockReason}).`,
          false,
          undefined,
          { upstreamStatus: 400, errorOrigin: 'gemini_upstream' },
        );
      }
      const finishReason = json.candidates?.[0]?.finishReason;
      if (
        finishReason === 'SAFETY' ||
        finishReason === 'PROHIBITED_CONTENT' ||
        finishReason === 'BLOCKLIST' ||
        finishReason === 'SPII' ||
        finishReason === 'IMAGE_SAFETY'
      ) {
        throw new AIError(
          'INVALID_INPUT',
          `Google Gemini blocked the response due to safety filters (${finishReason}).`,
          false,
          undefined,
          { upstreamStatus: 400, errorOrigin: 'gemini_upstream' },
        );
      }

      const text = extractGeminiVisibleText(json.candidates?.[0]?.content?.parts);

      const usage: AIUsageMetadata | undefined = json.usageMetadata
        ? {
            promptTokens: json.usageMetadata.promptTokenCount ?? 0,
            completionTokens: json.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: json.usageMetadata.totalTokenCount ?? 0,
          }
        : undefined;

      await doJson(this.quotaStub, '/quota/reconcile-model', 'POST', {
        reservationId: resv.reservationId,
        actualUsage: usage,
        latencyMs: Date.now() - start,
      });

      return {
        text,
        model: resv.modelId,
        provider: 'gemini',
        routedViaFallback: Boolean(resv.routedViaFallback),
        usage,
      };
    } catch (err) {
      if (abortReason === 'client' || params.signal?.aborted) {
        await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
        throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'timeout') {
        await doJson(this.quotaStub, '/quota/record-error', 'POST', {
          modelId: resv.modelId,
          code: 'TIMEOUT',
        });
        throw new AIError(
          'TIMEOUT',
          `Gemini (${resv.modelConfig.displayName}) timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s.`,
          true,
          undefined,
          { errorOrigin: 'gemini_upstream', upstreamStatus: 504 },
        );
      }
      if (err instanceof AIError) throw err;
      const norm = normalizeWorkerProviderError(err, 'gemini', [params.apiKey]);
      await doJson(this.quotaStub, '/quota/record-error', 'POST', {
        modelId: resv.modelId,
        code: norm.code,
      });
      throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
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
    if (params.image) {
      const matched = params.discoveredModels.find((m) => m.id === params.model);
      const inferred = matched ?? inferCustomModelCapabilities({}, params.model);
      if (!inferred.supportsVision) {
        throw new AIError('CAPABILITY_UNSUPPORTED', `Custom model (${params.model}) does not advertise vision support.`, false);
      }
    }

    let safe: { normalizedBaseUrl: string; hostname: string };
    try {
      safe = await assertSafeCustomProviderUrl(params.baseUrl, {
        allowedHosts: this.allowedCustomHosts,
        verifyDnsViaDoh: this.verifyCustomDnsViaDoh,
        fetchImpl: this.fetchImpl,
      });
    } catch (err) {
      throw new AIError('INVALID_ENDPOINT', err instanceof Error ? err.message : 'Invalid Base URL.', false);
    }

    const acq = await doJson<{ ok: boolean; leaseId?: string; retryAfterMs?: number; reason?: string }>(
      this.quotaStub,
      '/quota/custom-acquire',
      'POST',
      { host: safe.hostname },
    );
    if (!acq.ok || !acq.leaseId) {
      throw new AIError('RATE_LIMITED', acq.reason ?? 'Custom provider busy.', true, acq.retryAfterMs);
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
            { type: 'image_url', image_url: { url: `data:${params.image.mimeType};base64,${params.image.base64Data}` } },
          ],
        });
      } else {
        messages.push({ role: 'user', content: params.prompt.trim() });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (params.apiKey?.trim()) headers.Authorization = `Bearer ${params.apiKey.trim()}`;

      const endpoint = buildSafeCustomEndpoint(safe.normalizedBaseUrl, '/chat/completions');
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: params.model,
          messages,
          stream: false,
          max_tokens: RESOURCE_COST_LIMITS.maxOutputTokens,
          ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        redirect: 'error',
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new AIError('AUTH_ERROR', 'Custom provider rejected the API key.', false, undefined, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: res.status,
        });
      }
      if (res.status === 429) {
        const rl = await doJson<{ waitMs: number }>(this.quotaStub, '/quota/custom-rate-limit', 'POST', {
          host: safe.hostname,
          retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
        });
        throw new AIError('RATE_LIMITED', 'Custom provider rate limit reached.', true, rl.waitMs, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: 429,
        });
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${text}`);
      }

      const json = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      return {
        text: json.choices?.[0]?.message?.content ?? '',
        model: json.model ?? params.model,
        provider: 'custom',
        usage: json.usage
          ? {
              promptTokens: json.usage.prompt_tokens ?? 0,
              completionTokens: json.usage.completion_tokens ?? 0,
              totalTokens: json.usage.total_tokens ?? 0,
            }
          : undefined,
      };
    } catch (err) {
      if (abortReason === 'client' || params.signal?.aborted) {
        throw new AIError('CANCELLED', 'Generation cancelled by client.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'timeout') {
        throw new AIError('TIMEOUT', 'Custom provider timed out.', true, undefined, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: 504,
        });
      }
      if (err instanceof AIError) throw err;
      const norm = normalizeWorkerProviderError(err, 'custom', [params.apiKey]);
      throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
        errorOrigin: norm.errorOrigin,
        upstreamStatus: norm.upstreamStatus,
      });
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
      await doJson(this.quotaStub, '/quota/custom-release', 'POST', { leaseId: acq.leaseId });
    }
  }

  async streamChat(params: {
    credentials: ResolvedSessionCredentials;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    messages: AIChatTurn[];
    jsonMode?: boolean;
    requestedModel?: string;
    routedViaFallback: boolean;
    signal: AbortSignal;
    onDelta: (delta: string) => void;
  }): Promise<AIResponse> {
    if (params.credentials.provider === 'custom') {
      const targetModel = params.requestedModel?.trim() || params.credentials.customModel;
      if (!params.credentials.customBaseUrl || !targetModel) {
        throw new AIError('UNCONFIGURED', 'Custom AI provider is not configured.', false);
      }
      return this.executeCustomStream({
        baseUrl: params.credentials.customBaseUrl,
        apiKey: params.credentials.customApiKey,
        model: targetModel,
        systemInstruction: params.systemInstruction,
        messages: params.messages,
        jsonMode: Boolean(params.jsonMode),
        signal: params.signal,
        onDelta: params.onDelta,
      });
    }

    return this.executeGeminiStream({
      apiKey: params.credentials.geminiApiKey,
      capabilityId: params.capabilityId,
      systemInstruction: params.systemInstruction,
      messages: params.messages,
      jsonMode: Boolean(params.jsonMode),
      requestedModel: params.requestedModel,
      routedViaFallback: params.routedViaFallback,
      signal: params.signal,
      onDelta: params.onDelta,
    });
  }

  private async executeGeminiStream(params: {
    apiKey: string | null;
    capabilityId: AICapabilityId;
    systemInstruction: string;
    messages: AIChatTurn[];
    jsonMode?: boolean;
    requestedModel?: string;
    routedViaFallback: boolean;
    signal: AbortSignal;
    onDelta: (delta: string) => void;
  }): Promise<AIResponse> {
    if (!params.apiKey) {
      throw new AIError('UNCONFIGURED', 'Google Gemini is not configured yet.', false);
    }

    const estimatedInputTokens = estimateInputTokens({
      systemInstruction: params.systemInstruction,
      messages: params.messages,
    });

    const resv = await doJson<{
      ok: boolean;
      reservationId?: string;
      modelId?: string;
      modelConfig?: ResolvedGeminiModelRuntimeConfig;
      routedViaFallback?: boolean;
      code?: AIErrorCode;
      reason?: string;
      retryAfterMs?: number;
    }>(this.quotaStub, '/quota/reserve-model', 'POST', {
      modelId: params.requestedModel,
      capabilityId: params.capabilityId,
      estimatedInputTokens,
      requiredCapabilities: { streaming: true },
      routedViaFallback: params.routedViaFallback,
    });

    if (!resv.ok || !resv.reservationId || !resv.modelId || !resv.modelConfig) {
      throw new AIError(
        resv.code ?? 'RATE_LIMITED',
        resv.reason ?? 'Gemini quota limit reached.',
        resv.code === 'RATE_LIMITED',
        resv.retryAfterMs,
        { errorOrigin: 'meridian_server' },
      );
    }

    const controller = new AbortController();
    let abortReason: 'client' | 'first_event_timeout' | 'total_timeout' | null = null;
    let firstVisibleSeen = false;

    const triggerAbort = (reason: 'client' | 'first_event_timeout' | 'total_timeout') => {
      if (!abortReason) abortReason = reason;
      if (!controller.signal.aborted) controller.abort();
    };

    const onExternalAbort = () => triggerAbort('client');
    if (params.signal.aborted) {
      await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
      throw new AIError('CANCELLED', 'Stream cancelled by client.', false, undefined, { errorOrigin: 'client' });
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });

    const firstEventTimer = setTimeout(() => {
      if (!firstVisibleSeen) triggerAbort('first_event_timeout');
    }, this.streamFirstEventTimeoutMs);
    const totalTimer = setTimeout(() => triggerAbort('total_timeout'), this.streamTotalTimeoutMs);

    const start = Date.now();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
      const contents = params.messages.slice(-16).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: capChatTurnPreservingTail(m.content) }],
      }));
      const generationConfig: Record<string, unknown> = {
        maxOutputTokens: RESOURCE_COST_LIMITS.maxOutputTokens,
      };
      if (params.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      const isDialogue =
        params.capabilityId === 'onboarding_calibration_chat' ||
        params.capabilityId === 'social_roleplay_turn';
      if (isDialogue && resv.modelConfig.supportsMinimalThinking) {
        generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      } else if (resv.modelConfig.supportsThinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
      }

      const body: Record<string, unknown> = { contents, generationConfig };
      if (params.systemInstruction.trim()) {
        body.systemInstruction = { parts: [{ text: params.systemInstruction.trim() }] };
      }

      const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(resv.modelId)}:streamGenerateContent?alt=sse`;
      const sendStream = (streamBody: Record<string, unknown>) =>
        this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': params.apiKey!,
          },
          body: JSON.stringify(streamBody),
          redirect: 'error',
          signal: controller.signal,
        });

      let res = await sendStream(body);
      if (!res.ok) {
        let errText = await res.text().catch(() => '');
        if (generationConfig.thinkingConfig && isThinkingConfigRejectedError(res.status, errText)) {
          const fallbackGenConfig = { ...generationConfig };
          delete fallbackGenConfig.thinkingConfig;
          res = await sendStream({
            ...body,
            generationConfig: fallbackGenConfig,
          });
          if (!res.ok) {
            errText = await res.text().catch(() => '');
          }
        }
        if (!res.ok) {
          if (res.status === 429) {
            const rl = await doJson<{ cooldownMs: number; isDailyExhausted: boolean }>(
              this.quotaStub,
              '/quota/record-rate-limit',
              'POST',
              {
                modelId: resv.modelId,
                retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
                isDailyExhausted: isDailyQuotaText(errText),
              },
            );
            throw new AIError(
              rl.isDailyExhausted ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
              'Gemini rate limit reached.',
              !rl.isDailyExhausted,
              rl.cooldownMs,
              { errorOrigin: 'gemini_upstream', upstreamStatus: 429 },
            );
          }
          const norm = normalizeWorkerProviderError(new Error(`HTTP ${res.status}: ${errText}`), 'gemini', [
            params.apiKey,
          ]);
          if (norm.code === 'MODEL_UNAVAILABLE' || norm.code === 'AUTH_ERROR') {
            await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
          }
          await doJson(this.quotaStub, '/quota/record-error', 'POST', {
            modelId: resv.modelId,
            code: norm.code,
          });
          throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
            errorOrigin: 'gemini_upstream',
            upstreamStatus: res.status,
          });
        }
      }

      if (!res.body) {
        throw new AIError('INVALID_RESPONSE', 'Gemini returned an empty stream body.', true, undefined, {
          errorOrigin: 'gemini_upstream',
        });
      }

      reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let usage: AIUsageMetadata | undefined;

      const processFrame = (rawFrame: string) => {
        if (controller.signal.aborted) return;
        const jsonText = extractSseFrameData(rawFrame);
        if (!jsonText || jsonText === '[DONE]') return;
        let parsed: {
          promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        };
        try {
          const decoded = JSON.parse(jsonText);
          if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
            throw new Error('Unexpected SSE chunk shape');
          }
          parsed = decoded as typeof parsed;
        } catch {
          throw new AIError(
            'INVALID_RESPONSE',
            'Google Gemini returned malformed streaming data. Please try again.',
            true,
            undefined,
            { errorOrigin: 'gemini_upstream' },
          );
        }
        const blockReason = parsed.promptFeedback?.blockReason;
        if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
          throw new AIError(
            'INVALID_INPUT',
            `Google Gemini blocked the request due to safety filters (${blockReason}).`,
            false,
            undefined,
            { upstreamStatus: 400, errorOrigin: 'gemini_upstream' },
          );
        }
        const finishReason = parsed.candidates?.[0]?.finishReason;
        if (
          finishReason === 'SAFETY' ||
          finishReason === 'PROHIBITED_CONTENT' ||
          finishReason === 'BLOCKLIST' ||
          finishReason === 'SPII' ||
          finishReason === 'IMAGE_SAFETY'
        ) {
          throw new AIError(
            'INVALID_INPUT',
            `Google Gemini blocked the response due to safety filters (${finishReason}).`,
            false,
            undefined,
            { upstreamStatus: 400, errorOrigin: 'gemini_upstream' },
          );
        }
        const delta = extractGeminiVisibleText(parsed.candidates?.[0]?.content?.parts);
        if (delta) {
          if (!firstVisibleSeen) {
            firstVisibleSeen = true;
            clearTimeout(firstEventTimer);
          }
          fullText += delta;
          params.onDelta(delta);
        }
        if (parsed.usageMetadata) {
          usage = {
            promptTokens: parsed.usageMetadata.promptTokenCount ?? 0,
            completionTokens: parsed.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: parsed.usageMetadata.totalTokenCount ?? 0,
          };
        }
      };

      while (true) {
        if (controller.signal.aborted) break;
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

      if (abortReason === 'client' || params.signal.aborted) {
        if (!firstVisibleSeen) {
          await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
        }
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'first_event_timeout') {
        await doJson(this.quotaStub, '/quota/record-error', 'POST', { modelId: resv.modelId, code: 'TIMEOUT' });
        throw new AIError('TIMEOUT', 'Gemini did not emit visible text before first-token timeout.', true, undefined, {
          errorOrigin: 'gemini_upstream',
          upstreamStatus: 504,
        });
      }
      if (abortReason === 'total_timeout') {
        await doJson(this.quotaStub, '/quota/record-error', 'POST', { modelId: resv.modelId, code: 'TIMEOUT' });
        throw new AIError('TIMEOUT', 'Gemini stream exceeded maximum duration.', true, undefined, {
          errorOrigin: 'gemini_upstream',
          upstreamStatus: 504,
        });
      }
      if (!fullText.trim()) {
        throw new AIError('INVALID_RESPONSE', 'Gemini closed the stream without generating text.', true, undefined, {
          errorOrigin: 'gemini_upstream',
        });
      }

      await doJson(this.quotaStub, '/quota/reconcile-model', 'POST', {
        reservationId: resv.reservationId,
        actualUsage: usage,
        latencyMs: Date.now() - start,
      });

      return {
        text: fullText,
        model: resv.modelId,
        provider: 'gemini',
        routedViaFallback: Boolean(resv.routedViaFallback),
        usage,
      };
    } catch (err) {
      if (abortReason === 'client' || params.signal.aborted) {
        if (!firstVisibleSeen) {
          await doJson(this.quotaStub, '/quota/release-model', 'POST', { reservationId: resv.reservationId });
        }
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        await doJson(this.quotaStub, '/quota/record-error', 'POST', { modelId: resv.modelId, code: 'TIMEOUT' });
        throw new AIError('TIMEOUT', 'Gemini stream timed out.', true, undefined, {
          errorOrigin: 'gemini_upstream',
          upstreamStatus: 504,
        });
      }
      if (err instanceof AIError) throw err;
      const norm = normalizeWorkerProviderError(err, 'gemini', [params.apiKey]);
      await doJson(this.quotaStub, '/quota/record-error', 'POST', { modelId: resv.modelId, code: norm.code });
      throw new AIError(norm.code as AIErrorCode, norm.message, norm.retryable, norm.retryAfterMs, {
        errorOrigin: norm.errorOrigin,
        upstreamStatus: norm.upstreamStatus,
      });
    } finally {
      clearTimeout(firstEventTimer);
      clearTimeout(totalTimer);
      params.signal.removeEventListener('abort', onExternalAbort);
      if (reader) {
        reader.cancel().catch(() => {});
      }
    }
  }

  private async executeCustomStream(params: {
    baseUrl: string;
    apiKey?: string;
    model: string;
    systemInstruction: string;
    messages: AIChatTurn[];
    jsonMode?: boolean;
    signal: AbortSignal;
    onDelta: (delta: string) => void;
  }): Promise<AIResponse> {
    let safe: { normalizedBaseUrl: string; hostname: string };
    try {
      safe = await assertSafeCustomProviderUrl(params.baseUrl, {
        allowedHosts: this.allowedCustomHosts,
        verifyDnsViaDoh: this.verifyCustomDnsViaDoh,
        fetchImpl: this.fetchImpl,
      });
    } catch (err) {
      throw new AIError('INVALID_ENDPOINT', err instanceof Error ? err.message : 'Invalid Base URL.', false);
    }

    const acq = await doJson<{ ok: boolean; leaseId?: string; retryAfterMs?: number; reason?: string }>(
      this.quotaStub,
      '/quota/custom-acquire',
      'POST',
      { host: safe.hostname },
    );
    if (!acq.ok || !acq.leaseId) {
      throw new AIError('RATE_LIMITED', acq.reason ?? 'Custom provider busy.', true, acq.retryAfterMs);
    }

    const controller = new AbortController();
    let abortReason: 'client' | 'first_event_timeout' | 'total_timeout' | null = null;
    let firstVisibleSeen = false;
    const triggerAbort = (reason: 'client' | 'first_event_timeout' | 'total_timeout') => {
      if (!abortReason) abortReason = reason;
      if (!controller.signal.aborted) controller.abort();
    };
    const onExternalAbort = () => triggerAbort('client');
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
    const firstEventTimer = setTimeout(() => {
      if (!firstVisibleSeen) triggerAbort('first_event_timeout');
    }, this.streamFirstEventTimeoutMs);
    const totalTimer = setTimeout(() => triggerAbort('total_timeout'), this.streamTotalTimeoutMs);

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const messages: Array<{ role: string; content: string }> = [];
      if (params.systemInstruction.trim()) {
        messages.push({ role: 'system', content: params.systemInstruction.trim() });
      }
      for (const m of params.messages.slice(-16)) {
        messages.push({ role: m.role, content: capChatTurnPreservingTail(m.content) });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      };
      if (params.apiKey?.trim()) headers.Authorization = `Bearer ${params.apiKey.trim()}`;

      const endpoint = buildSafeCustomEndpoint(safe.normalizedBaseUrl, '/chat/completions');
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: params.model,
          messages,
          stream: true,
          max_tokens: RESOURCE_COST_LIMITS.maxOutputTokens,
          ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        redirect: 'error',
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new AIError('AUTH_ERROR', 'Custom provider rejected the API key.', false);
      }
      if (res.status === 429) {
        const rl = await doJson<{ waitMs: number }>(this.quotaStub, '/quota/custom-rate-limit', 'POST', {
          host: safe.hostname,
          retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after')),
        });
        throw new AIError('RATE_LIMITED', 'Custom provider rate limit reached.', true, rl.waitMs);
      }
      if (!res.ok || !res.body) {
        throw new AIError('SERVICE_UNAVAILABLE', `Custom provider stream failed with HTTP ${res.status}.`, true);
      }

      reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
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
              if (!firstVisibleSeen) {
                firstVisibleSeen = true;
                clearTimeout(firstEventTimer);
              }
              fullText += delta;
              params.onDelta(delta);
            }
          } catch {
            // Ignore heartbeat frames
          }
        }
      }

      if (abortReason === 'client' || params.signal.aborted) {
        throw new AIError('CANCELLED', 'Stream cancelled by client.', false);
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'Custom provider stream timed out.', true);
      }
      if (!fullText.trim()) {
        throw new AIError('INVALID_RESPONSE', 'Custom provider closed stream without generating text.', true);
      }
      return { text: fullText, model: params.model, provider: 'custom' };
    } finally {
      clearTimeout(firstEventTimer);
      clearTimeout(totalTimer);
      params.signal.removeEventListener('abort', onExternalAbort);
      if (reader) reader.cancel().catch(() => {});
      await doJson(this.quotaStub, '/quota/custom-release', 'POST', { leaseId: acq.leaseId });
    }
  }
}
