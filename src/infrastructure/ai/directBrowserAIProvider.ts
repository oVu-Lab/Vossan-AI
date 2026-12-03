import {
  AI_GOVERNANCE_CONFIG,
  GEMINI_DECISION_MODEL_CONFIG,
  resolveGeminiModelPoolRuntime,
} from '../../config/aiGovernanceConfig';
import { APP_CONFIG } from '../../config/appConfig';
import {
  AIError,
  validateGeminiApiKeyFormat,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
  type AICapabilityId,
  type AIConfigSnapshot,
  type AIErrorCode,
  type AIHealthStatus,
  type AIProvider,
  type AIProviderType,
  type AIQuotaStatus,
  type AIRequest,
  type AIResponse,
  type AISaveConfigInput,
  type AIStreamRequest,
  type AIUsageMetadata,
  type CustomDiscoveredModel,
  type CustomModelDiscoveryResult,
} from '../../domain/aiContracts';
import { estimateInputTokens } from '../../domain/aiRouting';
import {
  COACH_DECISION_QUESTIONS,
  GEMINI_DECISIONS_PATH,
  buildCoachDecisionRequest,
  parseGeminiDecisionsResponse,
  validateAndNormalizeDecisionResponse,
  validateGeminiDecisionsRequest,
  type GeminiDecisionsApiRequest,
  type GeminiDecisionsApiResponse,
} from '../../domain/geminiDecisions';
import { EligibilityError } from '../../domain/eligibility';
import {
  ThirdPartyDisclosureRequiredError,
  resolveDisclosurePurposeForCapability,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';
import type { ThirdPartyAIDisclosureGatePort } from '../../application/ports';

/**
 * L2 Infrastructure Adapter: Direct Browser-to-Provider AI (Free Local-First BYOK Path).
 *
 * Local-First & Privacy Guarantees:
 * - Zero Meridian Worker (`/api/*`) requests for config, key management, connection tests,
 *   generation, streaming, or Decision 1 classification.
 * - API keys are persisted strictly on the user's current device (browser localStorage)
 *   and sent directly from the browser to Google Gemini (`generativelanguage.googleapis.com`)
 *   or the user's configured HTTPS OpenAI-compatible provider.
 * - Never silently falls back to Meridian Workers if a direct browser request or CORS fails.
 * - Never includes API keys in URLs, query strings, logs, or error messages (uses headers only).
 * - Preserves Gemini AQ-prefixed key compatibility via `validateGeminiApiKeyFormat`.
 *
 * Security Limitation Disclosure:
 * - Browser-local storage is accessible to the device owner and browser JS/extension context.
 *   It is NOT equivalent to a hardware-backed or server-side secret vault.
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const LOCAL_CONFIG_STORAGE_KEY = 'meridian.local.ai.config.v1';

export interface LocalKeyStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface PersistedLocalAIConfig {
  provider: AIProviderType;
  geminiApiKey?: string;
  customBaseUrl: string;
  customApiKey?: string;
  customModel: string;
  discoveredModels: CustomDiscoveredModel[];
}

function createMemoryStorageFallback(): LocalKeyStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function resolveDefaultStorage(): LocalKeyStorageLike {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return createMemoryStorageFallback();
}

function redactKeyFromText(text: string, secrets: Array<string | undefined | null>): string {
  let out = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join('[REDACTED_KEY]');
    }
  }
  return out.replace(/(?:AIza|AQ\.)[A-Za-z0-9_\-.]{8,}/g, '[REDACTED_KEY]');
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

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError')) ||
    (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'))
  );
}

function isDailyQuotaText(raw: string): boolean {
  return /per\s*day|daily|GenerateRequestsPerDay|RPD/i.test(raw);
}

const MAX_STREAM_MESSAGE_CHARS = 36_000;

function capStreamMessagePreservingTail(content: string, maxChars = MAX_STREAM_MESSAGE_CHARS): string {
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

function normalizeDirectProviderError(
  err: unknown,
  provider: AIProviderType,
  secrets: Array<string | undefined | null>,
  requestId?: string,
): AIError {
  if (err instanceof EligibilityError || err instanceof ThirdPartyDisclosureRequiredError) {
    throw err;
  }
  if (err instanceof AIError) {
    return new AIError(
      err.code,
      redactKeyFromText(err.message, secrets),
      err.retryable,
      err.retryAfterMs,
      {
        upstreamStatus: err.upstreamStatus,
        errorOrigin: err.errorOrigin,
        requestId: err.requestId ?? requestId,
      },
    );
  }

  const raw = redactKeyFromText(err instanceof Error ? err.message : String(err), secrets);
  const label = provider === 'gemini' ? 'Google Gemini' : 'your custom AI provider';
  const origin = provider === 'gemini' ? 'gemini_upstream' : 'custom_upstream';

  if (
    /401|403|API_KEY_INVALID|API_KEY_EXPIRED|API key not valid|API key expired|API key not found|invalid_api_key|Incorrect API key|UNAUTHENTICATED|PERMISSION_DENIED|Unauthorized/i.test(
      raw,
    )
  ) {
    const status = /403|PERMISSION_DENIED/i.test(raw) ? 403 : 401;
    return new AIError(
      'AUTH_ERROR',
      `Authentication failed with ${label}. Check your API key in AI Setup.`,
      false,
      undefined,
      { upstreamStatus: status, errorOrigin: origin, requestId },
    );
  }
  if (/429|RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(raw)) {
    const daily = isDailyQuotaText(raw);
    return new AIError(
      daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
      daily
        ? `${label} daily quota has been reached. Try again after the daily reset.`
        : `${label} rate limit reached. Please wait briefly before retrying.`,
      !daily,
      undefined,
      { upstreamStatus: 429, errorOrigin: origin, requestId },
    );
  }
  if (/404|NOT_FOUND|model_not_found/i.test(raw)) {
    const alternatives =
      provider === 'gemini'
        ? resolveGeminiModelPoolRuntime({})
            .filter((m) => m.enabled)
            .map((m) => m.id)
            .slice(0, 3)
        : [];
    const altHint =
      alternatives.length > 0
        ? ` Compatible alternatives include ${alternatives.join(', ')}.`
        : '';
    return new AIError(
      'MODEL_UNAVAILABLE',
      `The requested ${label} model is unavailable.${altHint}`,
      false,
      undefined,
      { upstreamStatus: 404, errorOrigin: origin, requestId },
    );
  }
  if (/HTTP 400|INVALID_ARGUMENT|invalid_request|prohibited_content|image_safety|content_blocked|\bsafety\b/i.test(raw)) {
    return new AIError(
      'INVALID_INPUT',
      `${label} rejected the request as invalid: ${raw.slice(0, 220)}`,
      false,
      undefined,
      { upstreamStatus: 400, errorOrigin: origin, requestId },
    );
  }
  if (/Failed to fetch|NetworkError|CORS|TypeError/i.test(raw)) {
    return new AIError(
      'SERVICE_UNAVAILABLE',
      provider === 'custom'
        ? 'Direct browser request to your custom provider was blocked or failed (check HTTPS connectivity and provider CORS headers). Vossan AI does not silently proxy Free requests.'
        : 'Unable to reach Google Gemini directly from your browser. Check your internet connection or browser network blockers.',
      true,
      undefined,
      { errorOrigin: 'client', requestId },
    );
  }

  const statusMatch = /\bHTTP\s+(\d{3})\b/i.exec(raw);
  const parsedStatus = statusMatch ? Number(statusMatch[1]) : undefined;

  return new AIError(
    'SERVICE_UNAVAILABLE',
    `Unable to complete direct request to ${label}: ${raw.slice(0, 220)}`,
    true,
    undefined,
    {
      ...(parsedStatus && Number.isFinite(parsedStatus) ? { upstreamStatus: parsedStatus } : {}),
      errorOrigin: origin,
      requestId,
    },
  );
}

function validateDirectCustomUrl(rawUrl: string): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, error: 'Enter a valid HTTPS Base URL.' };
  try {
    const parsed = new URL(trimmed);
    const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
      return { valid: false, error: 'Custom provider Base URL must use HTTPS (or http://localhost for local engines).' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: 'Base URL must not embed credentials.' };
    }
    return { valid: true, normalized: parsed.toString().replace(/\/+$/, '') };
  } catch {
    return { valid: false, error: 'Enter a valid URL (for example, https://api.provider.example/v1).' };
  }
}

function inferCustomModelCapabilities(raw: Record<string, unknown>, id: string): CustomDiscoveredModel {
  const lower = id.toLowerCase();
  const caps = (raw.capabilities ?? raw.architecture ?? {}) as Record<string, unknown>;
  const modalities = Array.isArray(caps.input_modalities)
    ? caps.input_modalities.map((m) => String(m).toLowerCase())
    : [];
  const supportsVision =
    caps.vision === true ||
    raw.vision === true ||
    modalities.includes('image') ||
    /(gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-4|gemini|pixtral|llava|qwen.*vl|vision|omni)/i.test(lower);
  const supportsAudio =
    caps.audio === true ||
    raw.audio === true ||
    modalities.includes('audio') ||
    /(audio|whisper|omni|gemini-3)/i.test(lower);
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id,
    supportsVision: Boolean(supportsVision),
    supportsAudio: Boolean(supportsAudio),
    supportsStreaming: true,
  };
}

export interface DirectBrowserAIProviderOptions {
  storage?: LocalKeyStorageLike;
  fetchImpl?: typeof fetch;
  generateTimeoutMs?: number;
  streamFirstEventTimeoutMs?: number;
  streamTotalTimeoutMs?: number;
  /** Optional transmission-boundary disclosure gate wired by the composition root. */
  disclosureGate?: ThirdPartyAIDisclosureGatePort;
}

export class DirectBrowserAIProvider implements AIProvider {
  private readonly storage: LocalKeyStorageLike;
  private readonly fetchImpl: typeof fetch;
  private readonly generateTimeoutMs: number;
  private readonly streamFirstEventTimeoutMs: number;
  private readonly streamTotalTimeoutMs: number;
  private readonly disclosureGate?: ThirdPartyAIDisclosureGatePort;

  constructor(options: DirectBrowserAIProviderOptions = {}) {
    this.storage = options.storage ?? resolveDefaultStorage();
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.generateTimeoutMs = options.generateTimeoutMs ?? APP_CONFIG.ai.requestTimeoutMs;
    this.streamFirstEventTimeoutMs =
      options.streamFirstEventTimeoutMs ?? AI_GOVERNANCE_CONFIG.geminiTimeouts.streamFirstEventTimeoutMs;
    this.streamTotalTimeoutMs =
      options.streamTotalTimeoutMs ?? AI_GOVERNANCE_CONFIG.geminiTimeouts.streamTotalTimeoutMs;
    this.disclosureGate = options.disclosureGate;
  }

  private assertDisclosureAllowed(
    capabilityId: AICapabilityId,
    purpose?: ThirdPartyDisclosurePurpose,
    providerIdentity?: { provider: AIProviderType; customBaseUrl?: string },
  ): void {
    if (!this.disclosureGate) return;
    const cfg = this.readLocalConfig();
    const identity =
      providerIdentity ??
      (cfg.provider === 'custom'
        ? { provider: 'custom' as const, customBaseUrl: cfg.customBaseUrl }
        : { provider: 'gemini' as const });
    const feature = identity.provider === 'gemini' ? 'ai_byok_gemini' : 'ai_byok_custom';
    this.disclosureGate.assertAllowed(
      identity,
      purpose ?? resolveDisclosurePurposeForCapability(capabilityId),
      feature,
    );
  }

  private readLocalConfig(): PersistedLocalAIConfig {
    try {
      const raw = this.storage.getItem(LOCAL_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedLocalAIConfig>;
        return {
          provider: parsed.provider === 'custom' ? 'custom' : 'gemini',
          geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : undefined,
          customBaseUrl: typeof parsed.customBaseUrl === 'string' ? parsed.customBaseUrl : '',
          customApiKey: typeof parsed.customApiKey === 'string' ? parsed.customApiKey : undefined,
          customModel: typeof parsed.customModel === 'string' ? parsed.customModel : '',
          discoveredModels: Array.isArray(parsed.discoveredModels) ? parsed.discoveredModels : [],
        };
      }
    } catch {
      // Fall back cleanly if localStorage is unavailable or malformed
    }
    return {
      provider: 'gemini',
      customBaseUrl: '',
      customModel: '',
      discoveredModels: [],
    };
  }

  private writeLocalConfig(cfg: PersistedLocalAIConfig): void {
    try {
      this.storage.setItem(LOCAL_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Storage quota or restricted mode; keep going safely
    }
  }

  private toSnapshot(cfg: PersistedLocalAIConfig): AIConfigSnapshot {
    const hasUserKey = Boolean(cfg.geminiApiKey?.trim());
    const identity =
      cfg.provider === 'custom'
        ? { provider: 'custom' as const, customBaseUrl: cfg.customBaseUrl }
        : { provider: 'gemini' as const };
    const evalDecision = this.disclosureGate?.evaluateAIProviderEligibility?.(
      identity,
      cfg.provider === 'gemini' ? 'ai_byok_gemini' : 'ai_byok_custom',
    );
    return {
      provider: cfg.provider,
      gemini: {
        hasUserKey,
        hasServerDefaultKey: false,
        configured: hasUserKey,
      },
      custom: {
        baseUrl: cfg.customBaseUrl,
        hasApiKey: Boolean(cfg.customApiKey?.trim()),
        selectedModel: cfg.customModel,
        discoveredModels: cfg.discoveredModels,
        configured: Boolean(cfg.customBaseUrl && cfg.customModel),
      },
      ...(evalDecision
        ? {
            providerEligibilityStatus: evalDecision.provider?.status,
            providerPolicyVersion: evalDecision.applicablePolicyVersions.providerPolicyVersion,
          }
        : {}),
    };
  }

  private pickTestGeminiModelCandidates(): string[] {
    const pool = resolveGeminiModelPoolRuntime({});
    const enabled = pool.filter((m) => m.enabled);
    const lite = enabled.filter((m) => m.modelClass === 'flash_lite').map((m) => m.id);
    const flash = enabled.filter((m) => m.modelClass !== 'flash_lite').map((m) => m.id);
    const ordered = Array.from(new Set([...lite, ...flash]));
    return ordered.length > 0 ? ordered : ['gemini-3.5-flash-lite'];
  }

  private pickTestGeminiModelId(): string {
    return this.pickTestGeminiModelCandidates()[0];
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    return this.toSnapshot(this.readLocalConfig());
  }

  async saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot> {
    const cfg = this.readLocalConfig();
    if (input.provider) cfg.provider = input.provider;
    if (input.geminiApiKey !== undefined) {
      const check = validateGeminiApiKeyFormat(input.geminiApiKey);
      if (!check.valid) {
        throw new AIError('INVALID_INPUT', check.error, false, undefined, { errorOrigin: 'client' });
      }
      cfg.geminiApiKey = check.normalizedKey;
    }
    if (input.customBaseUrl !== undefined) {
      const trimmed = input.customBaseUrl.trim();
      if (trimmed) {
        const check = validateDirectCustomUrl(trimmed);
        if (!check.valid || !check.normalized) {
          throw new AIError('INVALID_ENDPOINT', check.error ?? 'Invalid custom provider Base URL.', false, undefined, {
            errorOrigin: 'client',
          });
        }
        if (check.normalized !== cfg.customBaseUrl) {
          cfg.discoveredModels = [];
        }
        cfg.customBaseUrl = check.normalized;
      } else {
        cfg.customBaseUrl = '';
        cfg.discoveredModels = [];
      }
    }
    if (input.customApiKey !== undefined && input.customApiKey.trim().length > 0) {
      cfg.customApiKey = input.customApiKey.trim();
    }
    if (input.customModel !== undefined) {
      cfg.customModel = input.customModel.trim();
    }
    this.writeLocalConfig(cfg);
    return this.toSnapshot(cfg);
  }

  async clearUserKey(provider: AIProviderType): Promise<AIConfigSnapshot> {
    const cfg = this.readLocalConfig();
    if (provider === 'gemini') {
      delete cfg.geminiApiKey;
    } else {
      delete cfg.customApiKey;
    }
    this.writeLocalConfig(cfg);
    return this.toSnapshot(cfg);
  }

  async fetchCustomModels(input?: { baseUrl?: string; apiKey?: string }): Promise<CustomModelDiscoveryResult> {
    const cfg = this.readLocalConfig();
    this.assertDisclosureAllowed('short_summary', 'coach_conversation', {
      provider: 'custom',
      customBaseUrl: input?.baseUrl?.trim() || cfg.customBaseUrl,
    });
    const rawUrl = input?.baseUrl?.trim() || cfg.customBaseUrl;
    const apiKey = input?.apiKey?.trim() || cfg.customApiKey;
    const urlCheck = validateDirectCustomUrl(rawUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      throw new AIError('INVALID_ENDPOINT', urlCheck.error ?? 'Enter a valid HTTPS Base URL.', false, undefined, {
        errorOrigin: 'client',
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const res = await this.fetchImpl(`${urlCheck.normalized}/models`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new AIError('AUTH_ERROR', 'Authentication failed while fetching models. Check your API key.', false, undefined, {
          upstreamStatus: res.status,
          errorOrigin: 'custom_upstream',
        });
      }
      if (res.status === 429) {
        throw new AIError('RATE_LIMITED', 'Custom provider rate limit reached.', true, parseRetryAfterMs(res.headers.get('retry-after')), {
          upstreamStatus: 429,
          errorOrigin: 'custom_upstream',
        });
      }
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        return {
          supported: false,
          models: [],
          message: 'This provider does not expose a /models discovery endpoint. Enter a model ID manually.',
        };
      }
      if (!res.ok) {
        throw new AIError('SERVICE_UNAVAILABLE', `Model discovery failed with HTTP ${res.status}.`, false, undefined, {
          upstreamStatus: res.status,
          errorOrigin: 'custom_upstream',
        });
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
        const id = typeof rec.id === 'string' ? rec.id.trim() : typeof rec.name === 'string' ? rec.name.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        discovered.push(inferCustomModelCapabilities(rec, id));
      }
      discovered.sort((a, b) => a.id.localeCompare(b.id));

      cfg.customBaseUrl = urlCheck.normalized;
      if (input?.apiKey?.trim()) cfg.customApiKey = input.apiKey.trim();
      cfg.discoveredModels = discovered;
      this.writeLocalConfig(cfg);

      return {
        supported: true,
        models: discovered,
        message: `Discovered ${discovered.length} available model${discovered.length === 1 ? '' : 's'}.`,
      };
    } catch (err) {
      throw normalizeDirectProviderError(err, 'custom', [apiKey, cfg.customApiKey]);
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnection(input?: {
    provider?: AIProviderType;
    geminiApiKey?: string;
    customBaseUrl?: string;
    customApiKey?: string;
    customModel?: string;
  }): Promise<AIHealthStatus> {
    const cfg = this.readLocalConfig();
    const provider: AIProviderType = input?.provider ?? cfg.provider;
    this.assertDisclosureAllowed('short_summary', 'coach_conversation', {
      provider,
      customBaseUrl: input?.customBaseUrl?.trim() || cfg.customBaseUrl,
    });

    if (provider === 'custom') {
      const baseUrl = input?.customBaseUrl?.trim() || cfg.customBaseUrl;
      const apiKey = input?.customApiKey?.trim() || cfg.customApiKey;
      const model = input?.customModel?.trim() || cfg.customModel;
      if (!baseUrl || !model) {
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
        const res = await this.executeCustomGenerate(
          {
            capabilityId: 'short_summary',
            systemInstruction: 'Respond concisely.',
            prompt: 'Respond with the single word: ready',
            selectedModel: model,
          },
          baseUrl,
          apiKey,
        );
        return {
          provider: 'custom',
          configured: true,
          connected: Boolean(res.text.trim()),
          status: res.text.trim() ? 'connected' : 'invalid_response',
          model: res.model,
          latencyMs: Date.now() - start,
          message: `Connected directly to custom provider (${res.model}).`,
        };
      } catch (err) {
        const norm = normalizeDirectProviderError(err, 'custom', [apiKey]);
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

    let apiKey = cfg.geminiApiKey;
    if (input?.geminiApiKey !== undefined) {
      const check = validateGeminiApiKeyFormat(input.geminiApiKey);
      if (!check.valid) {
        return {
          provider: 'gemini',
          configured: false,
          connected: false,
          status: 'invalid_input',
          message: check.error,
        };
      }
      apiKey = check.normalizedKey;
    }

    if (!apiKey) {
      return {
        provider: 'gemini',
        configured: false,
        connected: false,
        status: 'unconfigured',
        message: 'Paste your Google AI Studio Gemini API key to connect directly from your browser.',
      };
    }

    const candidateModels = this.pickTestGeminiModelCandidates();
    const start = Date.now();
    let lastError: AIError | null = null;
    let lastModelId = candidateModels[0];

    for (const modelId of candidateModels) {
      lastModelId = modelId;
      try {
        const response = await this.executeGeminiGenerate(
          {
            capabilityId: 'short_summary',
            systemInstruction: '',
            prompt: 'Respond with the single word: ready',
            selectedModel: modelId,
          },
          apiKey,
          AI_GOVERNANCE_CONFIG.geminiTimeouts.testConnectionTimeoutMs,
        );
        const hasText = Boolean(response.text.trim());
        if (hasText) {
          cfg.provider = 'gemini';
          cfg.geminiApiKey = apiKey;
          this.writeLocalConfig(cfg);
          return {
            provider: 'gemini',
            configured: true,
            connected: true,
            status: 'connected',
            model: response.model,
            latencyMs: Date.now() - start,
            message: 'Connected directly to Google Gemini from your browser.',
          };
        }
        lastError = new AIError(
          'INVALID_RESPONSE',
          'Google Gemini returned an empty response. Please try testing again.',
          true,
          undefined,
          { errorOrigin: 'gemini_upstream' },
        );
      } catch (err) {
        const norm = normalizeDirectProviderError(err, 'gemini', [apiKey]);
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
            model: modelId,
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

  async getQuotaStatus(): Promise<AIQuotaStatus> {
    return {
      provider: this.readLocalConfig().provider,
      pacificDateKey: new Date().toISOString().slice(0, 10),
      nextResetPacificIso: new Date(Date.now() + 86_400_000).toISOString(),
      models: {},
    };
  }

  /**
   * Direct browser-to-Google Gemini Decisions API (`POST /v1beta/decisions`).
   * Validates `model`, `input`, and non-empty `questions` locally before network transmission,
   * authenticates via `x-goog-api-key` header only, and parses typed `answers`,
   * `probabilities`, `confidence`, `legend`, and `usage`.
   */
  async evaluateDecisions(
    request: GeminiDecisionsApiRequest,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<GeminiDecisionsApiResponse> {
    this.assertDisclosureAllowed('personal_coach_chat', 'coach_conversation');
    // Validate locally BEFORE checking credentials or making any network request
    const validated = validateGeminiDecisionsRequest(request);

    const cfg = this.readLocalConfig();
    if (cfg.provider === 'custom') {
      throw new AIError('CAPABILITY_UNSUPPORTED', 'Decision 1 classification applies only to Google Gemini.', false);
    }
    if (!cfg.geminiApiKey) {
      throw new AIError('UNCONFIGURED', 'Google Gemini API key is not configured locally.', false);
    }
    if (options?.signal?.aborted) {
      throw new AIError('CANCELLED', 'Decision evaluation cancelled.', false, undefined, { errorOrigin: 'client' });
    }

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? GEMINI_DECISION_MODEL_CONFIG.timeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const endpoint = `https://generativelanguage.googleapis.com${GEMINI_DECISIONS_PATH}`;
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.geminiApiKey,
        },
        body: JSON.stringify(validated),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (res.status === 429) {
          const daily = isDailyQuotaText(text);
          throw new AIError(
            daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
            daily ? 'Gemini Decision 1 daily quota has been reached.' : 'Gemini Decision 1 rate limit reached.',
            !daily,
            parseRetryAfterMs(res.headers.get('retry-after')),
            { upstreamStatus: 429, errorOrigin: 'gemini_upstream' },
          );
        }
        throw normalizeDirectProviderError(new Error(`HTTP ${res.status}: ${text}`), 'gemini', [cfg.geminiApiKey]);
      }

      const rawJson = await res.json().catch(() => {
        throw new AIError('INVALID_RESPONSE', 'Decisions API returned non-JSON response.', true, undefined, {
          errorOrigin: 'gemini_upstream',
        });
      });
      return parseGeminiDecisionsResponse(rawJson, validated.questions);
    } catch (err) {
      if (isAbortError(err)) {
        if (options?.signal?.aborted) {
          throw new AIError('CANCELLED', 'Classification cancelled.', false, undefined, { errorOrigin: 'client' });
        }
        throw new AIError('TIMEOUT', 'Decision classification timed out.', true, undefined, {
          errorOrigin: 'gemini_upstream',
          upstreamStatus: 504,
        });
      }
      throw normalizeDirectProviderError(err, 'gemini', [cfg.geminiApiKey]);
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener('abort', onAbort);
    }
  }

  async classifyCoachTurn(request: AICoachClassificationRequest): Promise<AICoachClassificationResult> {
    this.assertDisclosureAllowed('personal_coach_chat', 'coach_conversation');
    const { payload, serializedInput } = buildCoachDecisionRequest(request);
    const estimatedTokens =
      request.estimatedInputTokens ??
      estimateInputTokens({
        systemInstruction: JSON.stringify(COACH_DECISION_QUESTIONS),
        prompt: serializedInput,
      });

    const start = Date.now();
    const rawResponse = await this.evaluateDecisions(payload, {
      signal: request.signal,
      timeoutMs: GEMINI_DECISION_MODEL_CONFIG.timeoutMs,
    });
    return validateAndNormalizeDecisionResponse(rawResponse, estimatedTokens, Date.now() - start);
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    if (request.signal?.aborted) {
      throw new AIError('CANCELLED', 'Generation stopped by user.', false, undefined, {
        errorOrigin: 'client',
        requestId: request.requestId,
      });
    }
    this.assertDisclosureAllowed(request.capabilityId);

    const cfg = this.readLocalConfig();
    if (cfg.provider === 'custom') {
      const targetModel = request.selectedModel?.trim() || cfg.customModel;
      if (!cfg.customBaseUrl || !targetModel) {
        throw new AIError('UNCONFIGURED', 'Custom AI provider is not configured.', false, undefined, {
          errorOrigin: 'client',
          requestId: request.requestId,
        });
      }
      return this.executeCustomGenerate(request, cfg.customBaseUrl, cfg.customApiKey, targetModel);
    }

    if (!cfg.geminiApiKey) {
      throw new AIError(
        'UNCONFIGURED',
        'Add your Google AI Studio Gemini API key in AI Setup to use AI features.',
        false,
        undefined,
        { errorOrigin: 'client', requestId: request.requestId },
      );
    }

    return this.executeGeminiGenerate(request, cfg.geminiApiKey);
  }

  private async executeGeminiGenerate(
    request: AIRequest,
    apiKey: string,
    timeoutOverrideMs?: number,
  ): Promise<AIResponse> {
    this.assertDisclosureAllowed(request.capabilityId);
    const modelId = request.selectedModel?.trim() || this.pickTestGeminiModelId();
    const pool = resolveGeminiModelPoolRuntime({});
    const modelCfg = pool.find((m) => m.id === modelId);

    const isComplex =
      request.capabilityId === 'onboarding_calibration_synthesis' ||
      request.capabilityId === 'weekly_progress_review';
    const timeoutMs =
      timeoutOverrideMs ??
      (isComplex
        ? AI_GOVERNANCE_CONFIG.geminiTimeouts.complexGenerateTimeoutMs
        : this.generateTimeoutMs);

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const parts: Array<Record<string, unknown>> = [];
      if (request.image) {
        parts.push({ inline_data: { mime_type: request.image.mimeType, data: request.image.base64Data } });
      }
      parts.push({ text: request.prompt.trim() });

      const generationConfig: Record<string, unknown> = {};
      if (request.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      const preferMinimalThinking =
        request.capabilityId === 'short_summary' ||
        request.capabilityId === 'onboarding_calibration_chat' ||
        request.capabilityId === 'social_roleplay_turn';
      if (preferMinimalThinking && modelCfg?.supportsMinimalThinking) {
        generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      } else if (modelCfg?.supportsThinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
      }

      const payload: Record<string, unknown> = {
        contents: [{ role: 'user', parts }],
        generationConfig,
      };
      if (request.systemInstruction?.trim()) {
        payload.systemInstruction = { parts: [{ text: request.systemInstruction.trim() }] };
      }

      const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`;
      const sendGenerateRequest = (bodyPayload: Record<string, unknown>) =>
        this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(bodyPayload),
          signal: controller.signal,
        });

      let res = await sendGenerateRequest(payload);
      if (!res.ok) {
        let errText = await res.text().catch(() => '');
        if (generationConfig.thinkingConfig && isThinkingConfigRejectedError(res.status, errText)) {
          const fallbackGenerationConfig = { ...generationConfig };
          delete fallbackGenerationConfig.thinkingConfig;
          res = await sendGenerateRequest({
            ...payload,
            generationConfig: fallbackGenerationConfig,
          });
          if (!res.ok) {
            errText = await res.text().catch(() => '');
          }
        }
        if (!res.ok) {
          if (res.status === 429) {
            const daily = isDailyQuotaText(errText);
            throw new AIError(
              daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
              daily ? 'Gemini daily quota has been reached.' : 'Gemini rate limit reached. Please wait briefly.',
              !daily,
              parseRetryAfterMs(res.headers.get('retry-after')),
              { upstreamStatus: 429, errorOrigin: 'gemini_upstream', requestId: request.requestId },
            );
          }
          throw normalizeDirectProviderError(new Error(`HTTP ${res.status}: ${errText}`), 'gemini', [apiKey], request.requestId);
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
        throw new AIError(
          'INVALID_RESPONSE',
          'Google Gemini returned a malformed response. Please try again.',
          true,
          undefined,
          { errorOrigin: 'gemini_upstream', requestId: request.requestId },
        );
      }

      const blockReason = json.promptFeedback?.blockReason;
      if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
        throw new AIError(
          'INVALID_INPUT',
          `Google Gemini blocked the request due to safety filters (${blockReason}).`,
          false,
          undefined,
          { upstreamStatus: 400, errorOrigin: 'gemini_upstream', requestId: request.requestId },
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
          { upstreamStatus: 400, errorOrigin: 'gemini_upstream', requestId: request.requestId },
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

      return {
        text,
        model: modelId,
        provider: 'gemini',
        routedViaFallback: Boolean(request.routedViaFallback),
        usage,
      };
    } catch (err) {
      if (request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Generation stopped by user.', false, undefined, {
          errorOrigin: 'client',
          requestId: request.requestId,
        });
      }
      if (timedOut || isAbortError(err)) {
        throw new AIError(
          'TIMEOUT',
          'The direct Gemini request timed out before completing. Trying another available model if possible.',
          true,
          undefined,
          { errorOrigin: 'gemini_upstream', upstreamStatus: 504, requestId: request.requestId },
        );
      }
      throw normalizeDirectProviderError(err, 'gemini', [apiKey], request.requestId);
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private async executeCustomGenerate(
    request: AIRequest,
    baseUrl: string,
    apiKey: string | undefined,
    modelOverride?: string,
  ): Promise<AIResponse> {
    this.assertDisclosureAllowed(request.capabilityId);
    const urlCheck = validateDirectCustomUrl(baseUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      throw new AIError('INVALID_ENDPOINT', urlCheck.error ?? 'Invalid custom provider Base URL.', false);
    }
    const targetModel = modelOverride || request.selectedModel || '';
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, AI_GOVERNANCE_CONFIG.customProvider.requestTimeoutMs);

    try {
      const messages: Array<Record<string, unknown>> = [];
      if (request.systemInstruction?.trim()) {
        messages.push({ role: 'system', content: request.systemInstruction.trim() });
      }
      if (request.image) {
        messages.push({
          role: 'user',
          content: [
            { type: 'text', text: request.prompt.trim() },
            { type: 'image_url', image_url: { url: `data:${request.image.mimeType};base64,${request.image.base64Data}` } },
          ],
        });
      } else {
        messages.push({ role: 'user', content: request.prompt.trim() });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

      const res = await this.fetchImpl(`${urlCheck.normalized}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: targetModel,
          messages,
          stream: false,
          ...(request.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw normalizeDirectProviderError(new Error(`HTTP ${res.status}: ${text}`), 'custom', [apiKey], request.requestId);
      }

      const json = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      return {
        text: json.choices?.[0]?.message?.content ?? '',
        model: json.model ?? targetModel,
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
      if (request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Generation stopped by user.', false, undefined, {
          errorOrigin: 'client',
          requestId: request.requestId,
        });
      }
      if (timedOut || isAbortError(err)) {
        throw new AIError('TIMEOUT', 'Custom provider timed out.', true, undefined, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: 504,
          requestId: request.requestId,
        });
      }
      throw normalizeDirectProviderError(err, 'custom', [apiKey], request.requestId);
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async streamChat(request: AIStreamRequest): Promise<AIResponse> {
    if (request.signal?.aborted) {
      throw new AIError('CANCELLED', 'Response generation stopped.', false, undefined, { errorOrigin: 'client' });
    }
    this.assertDisclosureAllowed(request.capabilityId);

    const cfg = this.readLocalConfig();
    if (cfg.provider === 'custom') {
      const targetModel = request.selectedModel?.trim() || cfg.customModel;
      if (!cfg.customBaseUrl || !targetModel) {
        throw new AIError('UNCONFIGURED', 'Custom AI provider is not configured.', false);
      }
      return this.executeCustomStream(request, cfg.customBaseUrl, cfg.customApiKey, targetModel);
    }

    if (!cfg.geminiApiKey) {
      throw new AIError(
        'UNCONFIGURED',
        'Add your Google AI Studio Gemini API key in AI Setup to use AI Coach.',
        false,
        undefined,
        { errorOrigin: 'client' },
      );
    }

    return this.executeGeminiStream(request, cfg.geminiApiKey);
  }

  private async executeGeminiStream(request: AIStreamRequest, apiKey: string): Promise<AIResponse> {
    this.assertDisclosureAllowed(request.capabilityId);
    const modelId = request.selectedModel?.trim() || this.pickTestGeminiModelId();
    const pool = resolveGeminiModelPoolRuntime({});
    const modelCfg = pool.find((m) => m.id === modelId);

    const controller = new AbortController();
    let abortReason: 'client' | 'first_event_timeout' | 'total_timeout' | null = null;
    let firstVisibleSeen = false;

    const triggerAbort = (reason: 'client' | 'first_event_timeout' | 'total_timeout') => {
      if (!abortReason) abortReason = reason;
      if (!controller.signal.aborted) controller.abort();
    };
    const onExternalAbort = () => triggerAbort('client');
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const firstEventTimer = setTimeout(() => {
      if (!firstVisibleSeen) triggerAbort('first_event_timeout');
    }, this.streamFirstEventTimeoutMs);
    const totalTimer = setTimeout(() => triggerAbort('total_timeout'), this.streamTotalTimeoutMs);

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const contents = request.messages.slice(-16).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: capStreamMessagePreservingTail(m.content) }],
      }));

      const generationConfig: Record<string, unknown> = {};
      if (request.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      const isDialogue =
        request.capabilityId === 'onboarding_calibration_chat' ||
        request.capabilityId === 'social_roleplay_turn';
      if (isDialogue && modelCfg?.supportsMinimalThinking) {
        generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      } else if (modelCfg?.supportsThinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
      }

      const body: Record<string, unknown> = { contents, generationConfig };
      if (request.systemInstruction?.trim()) {
        body.systemInstruction = { parts: [{ text: request.systemInstruction.trim() }] };
      }

      const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
      const sendStreamRequest = (streamBody: Record<string, unknown>) =>
        this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(streamBody),
          signal: controller.signal,
        });

      let res = await sendStreamRequest(body);
      if (!res.ok) {
        let errText = await res.text().catch(() => '');
        if (generationConfig.thinkingConfig && isThinkingConfigRejectedError(res.status, errText)) {
          const fallbackGenerationConfig = { ...generationConfig };
          delete fallbackGenerationConfig.thinkingConfig;
          res = await sendStreamRequest({
            ...body,
            generationConfig: fallbackGenerationConfig,
          });
          if (!res.ok) {
            errText = await res.text().catch(() => '');
          }
        }
        if (!res.ok) {
          if (res.status === 429) {
            const daily = isDailyQuotaText(errText);
            throw new AIError(
              daily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
              daily ? 'Gemini daily quota has been reached.' : 'Gemini rate limit reached.',
              !daily,
              parseRetryAfterMs(res.headers.get('retry-after')),
              { upstreamStatus: 429, errorOrigin: 'gemini_upstream' },
            );
          }
          throw normalizeDirectProviderError(new Error(`HTTP ${res.status}: ${errText}`), 'gemini', [apiKey]);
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
        if (delta && !controller.signal.aborted) {
          if (!firstVisibleSeen) {
            firstVisibleSeen = true;
            clearTimeout(firstEventTimer);
          }
          fullText += delta;
          request.onDelta(delta);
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

      if (abortReason === 'client' || request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Response generation stopped.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'The direct Gemini stream timed out before completing.', true, undefined, {
          errorOrigin: 'gemini_upstream',
          upstreamStatus: 504,
        });
      }
      if (!fullText.trim()) {
        throw new AIError('INVALID_RESPONSE', 'Gemini closed the stream without generating text.', true, undefined, {
          errorOrigin: 'gemini_upstream',
        });
      }

      return {
        text: fullText,
        model: modelId,
        provider: 'gemini',
        routedViaFallback: Boolean(request.routedViaFallback),
        usage,
      };
    } catch (err) {
      if (abortReason === 'client' || request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Response generation stopped.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'The direct Gemini stream timed out before completing.', true, undefined, {
          errorOrigin: 'gemini_upstream',
          upstreamStatus: 504,
        });
      }
      throw normalizeDirectProviderError(err, 'gemini', [apiKey]);
    } finally {
      clearTimeout(firstEventTimer);
      clearTimeout(totalTimer);
      request.signal?.removeEventListener('abort', onExternalAbort);
      if (reader) reader.cancel().catch(() => {});
    }
  }

  private async executeCustomStream(
    request: AIStreamRequest,
    baseUrl: string,
    apiKey: string | undefined,
    model: string,
  ): Promise<AIResponse> {
    this.assertDisclosureAllowed(request.capabilityId);
    const urlCheck = validateDirectCustomUrl(baseUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      throw new AIError('INVALID_ENDPOINT', urlCheck.error ?? 'Invalid custom provider Base URL.', false);
    }

    const controller = new AbortController();
    let abortReason: 'client' | 'first_event_timeout' | 'total_timeout' | null = null;
    let firstVisibleSeen = false;
    const triggerAbort = (reason: 'client' | 'first_event_timeout' | 'total_timeout') => {
      if (!abortReason) abortReason = reason;
      if (!controller.signal.aborted) controller.abort();
    };
    const onExternalAbort = () => triggerAbort('client');
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const firstEventTimer = setTimeout(() => {
      if (!firstVisibleSeen) triggerAbort('first_event_timeout');
    }, this.streamFirstEventTimeoutMs);
    const totalTimer = setTimeout(() => triggerAbort('total_timeout'), this.streamTotalTimeoutMs);

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const messages: Array<{ role: string; content: string }> = [];
      if (request.systemInstruction?.trim()) {
        messages.push({ role: 'system', content: request.systemInstruction.trim() });
      }
      for (const m of request.messages.slice(-16)) {
        messages.push({ role: m.role, content: capStreamMessagePreservingTail(m.content) });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      };
      if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

      const res = await this.fetchImpl(`${urlCheck.normalized}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          ...(request.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => '');
        throw normalizeDirectProviderError(new Error(`HTTP ${res.status}: ${text}`), 'custom', [apiKey]);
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
          if (controller.signal.aborted) break;
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const delta = parsed.choices?.[0]?.delta?.content ?? '';
            if (delta && !controller.signal.aborted) {
              if (!firstVisibleSeen) {
                firstVisibleSeen = true;
                clearTimeout(firstEventTimer);
              }
              fullText += delta;
              request.onDelta(delta);
            }
          } catch {
            // Ignore non-JSON heartbeat frames
          }
        }
      }

      if (abortReason === 'client' || request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Response generation stopped.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'Custom provider stream timed out.', true, undefined, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: 504,
        });
      }
      if (!fullText.trim()) {
        throw new AIError('INVALID_RESPONSE', 'Custom provider closed stream without generating text.', true);
      }

      return { text: fullText, model, provider: 'custom' };
    } catch (err) {
      if (abortReason === 'client' || request.signal?.aborted) {
        throw new AIError('CANCELLED', 'Response generation stopped.', false, undefined, { errorOrigin: 'client' });
      }
      if (abortReason === 'first_event_timeout' || abortReason === 'total_timeout') {
        throw new AIError('TIMEOUT', 'Custom provider stream timed out.', true, undefined, {
          errorOrigin: 'custom_upstream',
          upstreamStatus: 504,
        });
      }
      throw normalizeDirectProviderError(err, 'custom', [apiKey]);
    } finally {
      clearTimeout(firstEventTimer);
      clearTimeout(totalTimer);
      request.signal?.removeEventListener('abort', onExternalAbort);
      if (reader) reader.cancel().catch(() => {});
    }
  }
}
