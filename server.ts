import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AI_CAPABILITY_REGISTRY,
  AIError,
  validateGeminiApiKeyFormat,
  type AICapabilityId,
  type AIErrorCategory,
  type AIProviderType,
} from './src/domain/aiContracts';
import { classifyAIErrorCategory } from './src/domain/aiRouting';
import {
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  PROVIDER_ELIGIBILITY_POLICY_VERSION,
  evaluateCombinedEligibility,
  evaluatePlatformEligibility,
  isValidCustomProviderEligibilityDeclaration,
  sanitizePlatformEligibilityDeclaration,
  type CombinedEligibilityDecision,
  type CustomProviderEligibilityDeclaration,
} from './src/domain/eligibility';
import { getThirdPartyProviderKey } from './src/domain/permissions';
import {
  ServerCredentialVault,
  verifyMutationOrigin,
} from './src/server/ai/credentialVault';
import {
  CustomProviderLimiter,
  GeminiQuotaManager,
} from './src/server/ai/quotaManager';
import {
  classifyUpstreamErrorCategory,
  normalizeProviderError,
  ServerAIProviderPipeline,
  validateImageAttachment,
  type AIErrorOrigin,
  type DecisionsClientLike,
  type GeminiClientLike,
  type StreamErrorCategory,
  type StreamTimeoutsConfig,
} from './src/server/ai/providerPipeline';
import { validateCustomBaseUrlSyntax } from './src/server/ai/urlValidator';
import { handlePremiumApiRoute, isPremiumApiRoute } from './src/server/cloudflare/premiumRoutes';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from './src/server/localD1Adapter';
import { classifyEndpointCategory } from './src/server/security/policyRegistry';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_CAPABILITIES = new Set<string>(Object.keys(AI_CAPABILITY_REGISTRY));

export type AIStreamDiagnosticStage =
  | 'route_entry'
  | 'sse_headers_sent'
  | 'upstream_ping_started'
  | 'upstream_ping_succeeded'
  | 'upstream_ping_failed'
  | 'upstream_request_started'
  | 'upstream_first_event'
  | 'sse_event_forwarded'
  | 'upstream_stream_completed'
  | 'client_stream_closed'
  | 'stream_error'
  | 'stream_timeout';

export interface AIStreamDiagnosticEvent {
  requestId: string;
  streamId: string;
  route: string;
  calibrationTurnId?: string;
  stage: AIStreamDiagnosticStage;
  timestamp: string;
  elapsedMs: number;
  provider: AIProviderType;
  capabilityId: AICapabilityId;
  phase?: 'ping' | 'stream';
  model?: string;
  routedViaFallback?: boolean;
  pingModel?: string;
  pingLatencyMs?: number;
  timeToFirstUpstreamEventMs?: number;
  timeToFirstSseEventMs?: number;
  eventsForwarded?: number;
  totalDurationMs?: number;
  eventType?: 'delta' | 'done' | 'error';
  eventIndex?: number;
  chunkChars?: number;
  totalChars?: number;
  reason?: string;
  completionStatus?: 'completed' | 'error' | 'timeout' | 'cancelled';
  errorCode?: string;
  errorOrigin?: AIErrorOrigin;
  errorCategory?: StreamErrorCategory;
  status?: number;
  upstreamStatus?: number;
}

function defaultStreamDiagnosticLogger(event: AIStreamDiagnosticEvent): void {
  const line = JSON.stringify({ scope: 'ai_stream', ...event });
  if (
    event.stage === 'stream_error' ||
    event.stage === 'stream_timeout' ||
    event.stage === 'upstream_ping_failed'
  ) {
    console.warn(line);
  } else {
    console.info(line);
  }
}

let streamCounter = 0;
function createStreamId(prefix = 'stream'): string {
  streamCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${streamCounter}`;
}

function resolveCapabilityId(raw: unknown): AICapabilityId {
  if (typeof raw === 'string' && VALID_CAPABILITIES.has(raw)) {
    return raw as AICapabilityId;
  }
  return 'short_summary';
}

function parseProvider(raw: unknown): AIProviderType | null {
  if (raw === 'gemini' || raw === 'custom') return raw;
  return null;
}

function sanitizeTurnId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 64);
  return /^[a-zA-Z0-9_-]+$/.test(trimmed) ? trimmed : undefined;
}

export interface AIGenerateDiagnosticEvent {
  scope: 'ai_generate';
  requestId: string;
  route: '/api/ai/generate';
  provider: AIProviderType;
  capabilityId: AICapabilityId;
  primaryModel?: string;
  selectedModel?: string;
  selectedFallbackModel?: string;
  attemptNumber: number;
  routedViaFallback: boolean;
  status: number;
  upstreamStatus?: number;
  errorCode?: string;
  errorCategory?: AIErrorCategory;
  errorOrigin?: AIErrorOrigin;
  fallbackReason?: string;
  attemptDurationMs: number;
  completionStatus: 'succeeded' | 'failed' | 'cancelled';
}

function defaultGenerateDiagnosticLogger(event: AIGenerateDiagnosticEvent): void {
  const line = JSON.stringify(event);
  if (event.completionStatus === 'succeeded') {
    console.info(line);
  } else {
    console.warn(line);
  }
}

function sanitizeShortToken(raw: unknown, maxLen = 80): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return /^[a-zA-Z0-9._:-]+$/.test(trimmed) ? trimmed : undefined;
}

export function createAIApiRouter(deps?: {
  vault?: ServerCredentialVault;
  quotaManager?: GeminiQuotaManager;
  customLimiter?: CustomProviderLimiter;
  createDecisionsClient?: (apiKey: string) => DecisionsClientLike;
  createGeminiClient?: (apiKey: string) => GeminiClientLike;
  streamTimeouts?: Partial<StreamTimeoutsConfig>;
  generateTimeoutMs?: number;
  complexGenerateTimeoutMs?: number;
  enablePreStreamPing?: boolean;
  operatorApprovedProviders?: { gemini?: boolean };
  onStreamDiagnostic?: (event: AIStreamDiagnosticEvent) => void;
  onGenerateDiagnostic?: (event: AIGenerateDiagnosticEvent) => void;
}) {
  const router = express.Router();
  const vault = deps?.vault ?? new ServerCredentialVault();
  const quotaManager = deps?.quotaManager ?? new GeminiQuotaManager();
  const customLimiter = deps?.customLimiter ?? new CustomProviderLimiter();
  const logStreamDiagnostic = deps?.onStreamDiagnostic ?? defaultStreamDiagnosticLogger;
  const logGenerateDiagnostic = deps?.onGenerateDiagnostic ?? defaultGenerateDiagnosticLogger;
  const envApprovedGemini = (process.env.OPERATOR_APPROVED_PROVIDERS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .includes('gemini');
  const operatorApprovedProviders = deps?.operatorApprovedProviders ?? (envApprovedGemini ? { gemini: true } : {});
  const pipeline = new ServerAIProviderPipeline(quotaManager, customLimiter, {
    createDecisionsClient: deps?.createDecisionsClient,
    createGeminiClient: deps?.createGeminiClient,
    streamTimeouts: deps?.streamTimeouts,
    generateTimeoutMs: deps?.generateTimeoutMs,
    complexGenerateTimeoutMs: deps?.complexGenerateTimeoutMs,
    enablePreStreamPing: deps?.enablePreStreamPing,
  });

  const evaluateProviderGate = (
    state: ReturnType<ServerCredentialVault['getSession']>,
    provider: AIProviderType,
    customBaseUrl?: string,
  ): CombinedEligibilityDecision => {
    const effectiveBaseUrl = customBaseUrl?.trim() || state.customBaseUrl;
    const providerKey = getThirdPartyProviderKey({
      provider,
      customBaseUrl: effectiveBaseUrl,
    });
    return evaluateCombinedEligibility({
      platformDeclaration: state.platformEligibility ?? null,
      feature: 'ai_server_proxy',
      provider: {
        providerId: provider,
        providerKey,
        customProviderDeclaration: state.customProviderDeclarations?.[providerKey] ?? null,
      },
      options: { operatorApprovedProviders },
    });
  };

  const rejectIneligibleProvider = (res: Response, decision: CombinedEligibilityDecision, provider: AIProviderType) => {
    res.status(403).json({
      code: decision.primaryErrorCode ?? 'PLATFORM_ELIGIBILITY_REQUIRED',
      status: decision.status,
      reasonCodes: decision.reasonCodes,
      applicablePolicyVersions: decision.applicablePolicyVersions,
      provider,
      message: decision.message,
      retryable: false,
    });
  };

  // Never cache AI responses or config endpoints
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Enforce CSRF protection on all mutating AI endpoints
  router.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({
        code: 'AUTH_ERROR',
        message: 'Forbidden request origin.',
        retryable: false,
      });
      return;
    }
    next();
  });

  // Secret-free configuration status
  router.get('/config', (req: Request, res: Response) => {
    const { state } = vault.ensureSession(req, res);
    res.status(200).json(vault.toSafeSnapshot(state, process.env, { operatorApprovedProviders }));
  });

  // Record jurisdiction-aware platform eligibility and optional custom provider declaration
  router.post('/eligibility', (req: Request, res: Response) => {
    const { sid, state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const rawPlatform =
      body.platformEligibility !== undefined
        ? body.platformEligibility
        : body.declaredJurisdictionCode !== undefined
          ? body
          : undefined;

    let nextPlatform = state.platformEligibility ?? null;
    if (rawPlatform !== undefined) {
      const sanitized = sanitizePlatformEligibilityDeclaration(rawPlatform);
      if (!sanitized) {
        res.status(403).json({
          code: 'PLATFORM_ELIGIBILITY_REQUIRED',
          message: 'A valid jurisdiction and age eligibility declaration for the current policy version is required.',
          requiredPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
          retryable: false,
        });
        return;
      }
      nextPlatform = sanitized;
    }

    const nextCustomDeclarations: Record<string, CustomProviderEligibilityDeclaration> = {
      ...(state.customProviderDeclarations ?? {}),
    };
    if (body.customProviderDeclaration !== undefined && body.customProviderDeclaration !== null) {
      if (!isValidCustomProviderEligibilityDeclaration(body.customProviderDeclaration)) {
        res.status(400).json({
          code: 'PROVIDER_POLICY_UNKNOWN',
          message: 'Custom provider eligibility declaration is incomplete or invalid.',
          requiredPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
          retryable: false,
        });
        return;
      }
      const decl = body.customProviderDeclaration;
      nextCustomDeclarations[decl.providerKey] = decl;
    }

    const updated = vault.updateSession(sid, {
      platformEligibility: nextPlatform,
      customProviderDeclarations: nextCustomDeclarations,
    });
    const platformEval = evaluatePlatformEligibility({
      declaration: updated.platformEligibility ?? null,
      feature: 'ai_server_proxy',
    });

    res.status(200).json({
      ok: true,
      platformEligibilityStatus: platformEval.status,
      platformAllowedForProxy: platformEval.allowed,
      reasonCodes: platformEval.reasonCodes,
      policyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      snapshot: vault.toSafeSnapshot(updated, process.env, { operatorApprovedProviders }),
    });
  });

  // Legacy 18+ endpoint superseded by /api/ai/eligibility
  router.post('/age-consent', (_req: Request, res: Response) => {
    res.status(403).json({
      code: 'PLATFORM_ELIGIBILITY_REQUIRED',
      message:
        'A jurisdiction and age eligibility declaration under the current platform policy is required. Submit it via /api/ai/eligibility.',
      requiredPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      retryable: false,
    });
  });

  // Default-deny platform eligibility enforcement on all protected AI API endpoints
  router.use((req: Request, res: Response, next) => {
    if (
      req.path === '/health' ||
      (req.path === '/config' && req.method === 'GET') ||
      (req.path === '/config/key' && req.method === 'DELETE') ||
      req.path === '/eligibility' ||
      req.path === '/age-consent'
    ) {
      next();
      return;
    }
    const { state } = vault.ensureSession(req, res);
    const platformEval = evaluatePlatformEligibility({
      declaration: state.platformEligibility ?? null,
      feature: 'ai_server_proxy',
    });
    if (!platformEval.allowed) {
      res.status(403).json({
        code: platformEval.primaryErrorCode ?? 'PLATFORM_ELIGIBILITY_REQUIRED',
        status: platformEval.status,
        reasonCodes: platformEval.reasonCodes,
        message: platformEval.message,
        requiredPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
        retryable: false,
      });
      return;
    }
    next();
  });

  // Update active provider, credentials (stored strictly in server RAM), and custom model
  router.post('/config', (req: Request, res: Response) => {
    const { sid, state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const provider = parseProvider(body.provider) ?? state.provider;
    const patch: Partial<typeof state> = { provider };

    if (body.geminiApiKey !== undefined) {
      const validation = validateGeminiApiKeyFormat(body.geminiApiKey);
      if (!validation.valid) {
        res.status(400).json({ code: 'INVALID_INPUT', message: validation.error, retryable: false });
        return;
      }
      patch.geminiApiKey = validation.normalizedKey;
    }

    if (typeof body.customBaseUrl === 'string') {
      const trimmedUrl = body.customBaseUrl.trim();
      if (trimmedUrl.length > 0) {
        const syntax = validateCustomBaseUrlSyntax(trimmedUrl);
        if (!syntax.valid || !syntax.normalizedBaseUrl) {
          res.status(400).json({
            code: 'INVALID_ENDPOINT',
            message: syntax.error ?? 'Invalid custom provider Base URL.',
            retryable: false,
          });
          return;
        }
        // If base URL host changed, clear stale discovered models
        if (syntax.normalizedBaseUrl !== state.customBaseUrl) {
          patch.discoveredModels = [];
        }
        patch.customBaseUrl = syntax.normalizedBaseUrl;
      } else {
        patch.customBaseUrl = '';
        patch.discoveredModels = [];
      }
    }

    if (typeof body.customApiKey === 'string') {
      const trimmed = body.customApiKey.trim();
      if (trimmed.length > 0) {
        if (trimmed.length > 512) {
          res.status(400).json({ code: 'INVALID_INPUT', message: 'API key is too long.', retryable: false });
          return;
        }
        patch.customApiKey = trimmed;
      }
    }

    if (typeof body.customModel === 'string') {
      const trimmedModel = body.customModel.trim();
      if (trimmedModel.length > 200) {
        res.status(400).json({ code: 'INVALID_INPUT', message: 'Model ID is too long.', retryable: false });
        return;
      }
      patch.customModel = trimmedModel;
    }

    const updated = vault.updateSession(sid, patch);
    res.status(200).json(vault.toSafeSnapshot(updated, process.env, { operatorApprovedProviders }));
  });

  // Clear saved user API key from server session memory
  router.delete('/config/key', (req: Request, res: Response) => {
    const { sid } = vault.ensureSession(req, res);
    const provider = parseProvider((req.body as { provider?: unknown } | undefined)?.provider ?? req.query.provider);
    if (!provider) {
      res.status(400).json({ code: 'INVALID_INPUT', message: 'Provider must be "gemini" or "custom".', retryable: false });
      return;
    }
    const updated = vault.clearKey(sid, provider);
    res.status(200).json(vault.toSafeSnapshot(updated, process.env, { operatorApprovedProviders }));
  });

  // Discover models for a Custom OpenAI-compatible provider
  router.post('/custom/models', async (req: Request, res: Response) => {
    const { sid, state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const baseUrl =
      typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl.trim() : state.customBaseUrl;
    const apiKey =
      typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : state.customApiKey;

    if (!baseUrl) {
      res.status(400).json({
        code: 'INVALID_ENDPOINT',
        message: 'Enter a valid HTTPS Base URL before fetching models.',
        retryable: false,
      });
      return;
    }

    const providerDecision = evaluateProviderGate(state, 'custom', baseUrl);
    if (!providerDecision.allowed) {
      rejectIneligibleProvider(res, providerDecision, 'custom');
      return;
    }

    try {
      const discovery = await pipeline.discoverCustomModels(baseUrl, apiKey);
      const syntax = validateCustomBaseUrlSyntax(baseUrl);
      vault.updateSession(sid, {
        customBaseUrl: syntax.normalizedBaseUrl ?? state.customBaseUrl,
        ...(typeof body.apiKey === 'string' && body.apiKey.trim() ? { customApiKey: body.apiKey.trim() } : {}),
        discoveredModels: discovery.models,
      });
      res.status(200).json(discovery);
    } catch (err) {
      const norm = normalizeProviderError(err, 'custom', [apiKey, state.customApiKey]);
      res.status(norm.status).json(norm);
    }
  });

  // Test connection for Gemini or Custom Provider
  router.post('/test', async (req: Request, res: Response) => {
    const { sid, state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const provider = parseProvider(body.provider) ?? state.provider;

    if (provider === 'custom') {
      const baseUrl =
        typeof body.customBaseUrl === 'string' && body.customBaseUrl.trim()
          ? body.customBaseUrl.trim()
          : state.customBaseUrl;
      const apiKey =
        typeof body.customApiKey === 'string' && body.customApiKey.trim()
          ? body.customApiKey.trim()
          : state.customApiKey;
      const model =
        typeof body.customModel === 'string' && body.customModel.trim()
          ? body.customModel.trim()
          : state.customModel;

      const customDecision = evaluateProviderGate(state, 'custom', baseUrl);
      if (!customDecision.allowed) {
        rejectIneligibleProvider(res, customDecision, 'custom');
        return;
      }

      const result = await pipeline.testCustomConnection(baseUrl, apiKey, model);
      res.status(200).json(result);
      return;
    }

    const geminiDecision = evaluateProviderGate(state, 'gemini');
    if (!geminiDecision.allowed) {
      rejectIneligibleProvider(res, geminiDecision, 'gemini');
      return;
    }

    // Gemini connection test (uses user input key if provided, else session key, else server env key)
    let effectiveKey = vault.resolveEffectiveGeminiKey(state);
    let submittedKey: string | null = null;
    if (body.geminiApiKey !== undefined) {
      const validation = validateGeminiApiKeyFormat(body.geminiApiKey);
      if (!validation.valid) {
        res.status(400).json({ code: 'INVALID_INPUT', message: validation.error, retryable: false });
        return;
      }
      submittedKey = validation.normalizedKey;
      effectiveKey = submittedKey;
    }

    const result = await pipeline.testGeminiConnection(effectiveKey);
    if (result.connected) {
      if (submittedKey) {
        vault.updateSession(sid, { provider: 'gemini', geminiApiKey: submittedKey });
      } else if (state.provider !== 'gemini') {
        vault.updateSession(sid, { provider: 'gemini' });
      }
    }
    res.status(200).json(result);
  });

  // Lightweight status / quota telemetry (zero secrets)
  router.get('/quota', (req: Request, res: Response) => {
    const { state } = vault.ensureSession(req, res);
    res.status(200).json(quotaManager.getQuotaSnapshot(state.provider));
  });

  // Backward-compatible health endpoint
  router.get('/health', (req: Request, res: Response) => {
    const { state } = vault.ensureSession(req, res);
    const snap = vault.toSafeSnapshot(state, process.env, { operatorApprovedProviders });
    const configured = snap.provider === 'gemini' ? snap.gemini.configured : snap.custom.configured;
    res.status(200).json({
      provider: snap.provider,
      configured,
      connected: configured,
      status: configured ? 'ready' : 'unconfigured',
      model: snap.provider === 'gemini' ? 'auto' : snap.custom.selectedModel,
      message: configured
        ? snap.provider === 'gemini'
          ? 'Google Gemini is configured with automatic model routing.'
          : `Custom provider (${snap.custom.selectedModel}) is ready.`
        : 'Open AI Setup to configure your AI provider.',
      platformEligibilityStatus: snap.platformEligibilityStatus,
      platformPolicyVersion: snap.platformPolicyVersion,
      providerEligibilityStatus: snap.providerEligibilityStatus,
      providerPolicyVersion: snap.providerPolicyVersion,
      ageConsentValid: snap.ageConsentValid,
      requiredPolicyVersion: snap.requiredPolicyVersion ?? PLATFORM_ELIGIBILITY_POLICY_VERSION,
    });
  });

  // Fast Gemini Decision 1 classification for AI Coach dual-model routing
  router.post('/decision', async (req: Request, res: Response) => {
    const { state } = vault.ensureSession(req, res);
    const decisionGate = evaluateProviderGate(state, state.provider);
    if (!decisionGate.allowed) {
      rejectIneligibleProvider(res, decisionGate, state.provider);
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (typeof body.currentMessage !== 'string' || !body.currentMessage.trim()) {
      res.status(400).json({ code: 'INVALID_INPUT', message: 'Current message is required.', retryable: false });
      return;
    }

    const rawHistory = Array.isArray(body.compactHistory) ? body.compactHistory : [];
    const compactHistory = rawHistory
      .slice(-6)
      .filter(
        (t: unknown): t is { role: 'user' | 'assistant'; summary: string } =>
          typeof t === 'object' &&
          t !== null &&
          ((t as { role?: unknown }).role === 'user' || (t as { role?: unknown }).role === 'assistant') &&
          typeof (t as { summary?: unknown }).summary === 'string',
      )
      .map((t) => ({
        role: t.role,
        summary: t.summary.slice(0, 240),
      }));

    const rawOverview =
      body.contextOverview && typeof body.contextOverview === 'object' && !Array.isArray(body.contextOverview)
        ? (body.contextOverview as Record<string, unknown>)
        : {};

    const contextOverview = {
      hasGoals: Boolean(rawOverview.hasGoals),
      hasHabits: Boolean(rawOverview.hasHabits),
      hasTasks: Boolean(rawOverview.hasTasks),
      hasReflections: Boolean(rawOverview.hasReflections),
      hasWorkouts: Boolean(rawOverview.hasWorkouts),
      hasNutrition: Boolean(rawOverview.hasNutrition),
      focusAreas: Array.isArray(rawOverview.focusAreas)
        ? rawOverview.focusAreas
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 8)
            .map((s) => s.trim().slice(0, 64))
        : [],
    };

    const geminiKey = vault.resolveEffectiveGeminiKey(state);
    try {
      const result = await pipeline.classifyCoachMessage({
        session: state,
        geminiApiKey: geminiKey,
        request: {
          currentMessage: body.currentMessage.trim().slice(0, 4_000),
          compactHistory,
          contextOverview,
          hasAttachment: Boolean(body.hasAttachment),
        },
      });
      res.status(200).json(result);
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider, [geminiKey, state.customApiKey]);
      res.status(norm.status).json(norm);
    }
  });

  // Unified non-streaming generation (text, structured JSON, multimodal vision)
  router.post('/generate', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestId = sanitizeShortToken(body.requestId, 64) ?? createStreamId('gen');
    const startedAtMs = Date.now();
    res.setHeader('X-Meridian-Request-Id', requestId);
    const { state } = vault.ensureSession(req, res);
    const generateGate = evaluateProviderGate(state, state.provider);
    if (!generateGate.allowed) {
      rejectIneligibleProvider(res, generateGate, state.provider);
      return;
    }
    const capabilityId = resolveCapabilityId(body.capabilityId);
    const routedViaFallback = Boolean(body.routedViaFallback);
    const attemptNumber =
      typeof body.attemptNumber === 'number' &&
      Number.isInteger(body.attemptNumber) &&
      body.attemptNumber >= 1 &&
      body.attemptNumber <= 10
        ? body.attemptNumber
        : 1;
    const primaryModel = sanitizeShortToken(body.primaryModel, 120);
    const fallbackReason = sanitizeShortToken(body.fallbackReason, 64);

    if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
      res.status(400).json({
        code: 'INVALID_INPUT',
        message: 'Prompt is required.',
        retryable: false,
        errorOrigin: 'meridian_server',
        requestId,
      });
      return;
    }

    let requestedModel: string | undefined;
    if (body.selectedModel !== undefined && body.selectedModel !== null && body.selectedModel !== '') {
      if (typeof body.selectedModel !== 'string' || body.selectedModel.trim().length > 200) {
        res.status(400).json({
          code: 'INVALID_INPUT',
          message: 'Invalid model identifier.',
          retryable: false,
          errorOrigin: 'meridian_server',
          requestId,
        });
        return;
      }
      requestedModel = body.selectedModel.trim();
    }

    let image;
    try {
      image = validateImageAttachment(body.image);
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider);
      res.status(norm.status).json({ ...norm, requestId });
      return;
    }

    const clientAbortController = new AbortController();
    const markClientDisconnected = () => {
      if (!clientAbortController.signal.aborted) {
        clientAbortController.abort();
      }
    };
    const onReqAborted = () => markClientDisconnected();
    const onResClose = () => {
      // In Node 16+, req 'close' fires as soon as request body is read; res 'close' with !writableEnded means real client disconnect
      if (!res.writableEnded) {
        markClientDisconnected();
      }
    };
    req.on('aborted', onReqAborted);
    res.on('close', onResClose);

    const geminiKey = vault.resolveEffectiveGeminiKey(state);
    try {
      const response = await pipeline.generate({
        session: state,
        geminiApiKey: geminiKey,
        capabilityId,
        systemInstruction: typeof body.systemInstruction === 'string' ? body.systemInstruction : '',
        prompt: body.prompt,
        jsonMode: Boolean(body.jsonMode),
        image,
        requestedModel,
        routedViaFallback,
        signal: clientAbortController.signal,
      });
      logGenerateDiagnostic({
        scope: 'ai_generate',
        requestId,
        route: '/api/ai/generate',
        provider: state.provider,
        capabilityId,
        primaryModel: primaryModel ?? response.model,
        selectedModel: response.model,
        ...(routedViaFallback ? { selectedFallbackModel: response.model } : {}),
        attemptNumber,
        routedViaFallback,
        status: 200,
        ...(fallbackReason ? { fallbackReason } : {}),
        attemptDurationMs: Date.now() - startedAtMs,
        completionStatus: 'succeeded',
      });
      if (!res.writableEnded) {
        res.status(200).json(response);
      }
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider, [geminiKey, state.customApiKey]);
      const completionStatus =
        norm.code === 'CANCELLED' || clientAbortController.signal.aborted ? 'cancelled' : 'failed';
      logGenerateDiagnostic({
        scope: 'ai_generate',
        requestId,
        route: '/api/ai/generate',
        provider: state.provider,
        capabilityId,
        primaryModel: primaryModel ?? requestedModel,
        selectedModel: requestedModel,
        ...(routedViaFallback && requestedModel ? { selectedFallbackModel: requestedModel } : {}),
        attemptNumber,
        routedViaFallback,
        status: norm.status,
        ...(norm.upstreamStatus !== undefined ? { upstreamStatus: norm.upstreamStatus } : {}),
        errorCode: norm.code,
        errorCategory: classifyAIErrorCategory(norm.code, norm.message),
        errorOrigin: norm.errorOrigin,
        ...(fallbackReason ? { fallbackReason } : {}),
        attemptDurationMs: Date.now() - startedAtMs,
        completionStatus,
      });
      if (!res.writableEnded && !clientAbortController.signal.aborted) {
        res.status(norm.status).json({ ...norm, requestId });
      }
    } finally {
      req.off('aborted', onReqAborted);
      res.off('close', onResClose);
    }
  });

  // Unified streaming SSE endpoint (AI Coach, Calibration & Social Practice)
  router.post('/chat/stream', async (req: Request, res: Response) => {
    const streamId = createStreamId('stream');
    const startedAtMs = Date.now();
    res.setHeader('X-Meridian-Request-Id', streamId);
    const { state } = vault.ensureSession(req, res);
    const streamGate = evaluateProviderGate(state, state.provider);
    if (!streamGate.allowed) {
      rejectIneligibleProvider(res, streamGate, state.provider);
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const capabilityId = resolveCapabilityId(body.capabilityId);
    const calibrationTurnId = sanitizeTurnId(req.header('x-meridian-turn-id') ?? body.turnId);
    const routedViaFallback = Boolean(body.routedViaFallback);

    const emitDiagnostic = (
      stage: AIStreamDiagnosticStage,
      extra?: Partial<
        Omit<
          AIStreamDiagnosticEvent,
          'requestId' | 'streamId' | 'route' | 'stage' | 'timestamp' | 'elapsedMs' | 'provider' | 'capabilityId'
        >
      >,
    ) => {
      logStreamDiagnostic({
        requestId: streamId,
        streamId,
        route: '/api/ai/chat/stream',
        ...(calibrationTurnId ? { calibrationTurnId } : {}),
        stage,
        timestamp: new Date().toISOString(),
        elapsedMs: Date.now() - startedAtMs,
        provider: state.provider,
        capabilityId,
        routedViaFallback,
        ...extra,
      });
    };

    emitDiagnostic('route_entry', {
      model: typeof body.selectedModel === 'string' ? body.selectedModel.trim() || undefined : undefined,
    });

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ code: 'INVALID_INPUT', message: 'At least one message is required.', retryable: false });
      return;
    }

    let requestedModel: string | undefined;
    if (body.selectedModel !== undefined && body.selectedModel !== null && body.selectedModel !== '') {
      if (typeof body.selectedModel !== 'string' || body.selectedModel.trim().length > 200) {
        res.status(400).json({ code: 'INVALID_INPUT', message: 'Invalid model identifier.', retryable: false });
        return;
      }
      requestedModel = body.selectedModel.trim();
    }

    const messages = body.messages
      .slice(-16)
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
          typeof m === 'object' &&
          m !== null &&
          typeof (m as { content?: unknown }).content === 'string' &&
          ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'assistant'),
      );

    if (messages.length === 0) {
      res.status(400).json({ code: 'INVALID_INPUT', message: 'Valid conversation turns are required.', retryable: false });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.socket?.setNoDelay?.(true);
    res.flushHeaders?.();
    emitDiagnostic('sse_headers_sent', { model: requestedModel });

    // IMPORTANT (Node.js 16+): Do NOT use `req.on('close')` to detect client disconnect on POST
    // requests — `IncomingMessage` emits 'close' as soon as express.json() finishes consuming the
    // request body, while the HTTP response socket is still open. Use `req.on('aborted')` and
    // `res.on('close')` (only when `!res.writableEnded`) instead.
    const clientAbortController = new AbortController();
    let clientDisconnected = false;
    let closeLogged = false;
    let terminationReason = 'completed';
    let forwardedEventIndex = 0;
    let activeModel = requestedModel;
    let activePhase: 'ping' | 'stream' =
      deps?.enablePreStreamPing || process.env.MERIDIAN_GEMINI_STREAM_PRE_PING === 'true' ? 'ping' : 'stream';
    let timeToFirstUpstreamEventMs: number | undefined;
    let timeToFirstSseEventMs: number | undefined;
    let completionStatus: 'completed' | 'error' | 'timeout' | 'cancelled' = 'completed';

    const markClientDisconnected = (reason: string) => {
      if (clientDisconnected) return;
      clientDisconnected = true;
      terminationReason = reason;
      completionStatus = 'cancelled';
      if (!clientAbortController.signal.aborted) {
        clientAbortController.abort();
      }
      if (!closeLogged) {
        closeLogged = true;
        emitDiagnostic('client_stream_closed', {
          model: activeModel,
          phase: activePhase,
          reason,
          completionStatus,
          eventsForwarded: forwardedEventIndex,
          timeToFirstUpstreamEventMs,
          timeToFirstSseEventMs,
          totalDurationMs: Date.now() - startedAtMs,
        });
      }
    };

    const onRequestAborted = () => {
      markClientDisconnected('request_aborted');
    };

    const onResponseClose = () => {
      if (!res.writableEnded) {
        markClientDisconnected('client_disconnected');
      } else if (!closeLogged) {
        closeLogged = true;
        emitDiagnostic('client_stream_closed', {
          model: activeModel,
          phase: activePhase,
          reason: terminationReason,
          completionStatus,
          eventsForwarded: forwardedEventIndex,
          timeToFirstUpstreamEventMs,
          timeToFirstSseEventMs,
          totalDurationMs: Date.now() - startedAtMs,
        });
      }
    };

    req.on('aborted', onRequestAborted);
    res.on('close', onResponseClose);

    const safeWriteSse = (
      payload: Record<string, unknown>,
      eventType: 'delta' | 'done' | 'error',
      extra?: {
        model?: string;
        chunkChars?: number;
        errorCode?: string;
        errorOrigin?: AIErrorOrigin;
        errorCategory?: StreamErrorCategory;
        upstreamStatus?: number;
      },
    ): boolean => {
      if (clientDisconnected || res.writableEnded || res.destroyed) {
        return false;
      }
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
      (res as Response & { flush?: () => void }).flush?.();
      forwardedEventIndex += 1;
      if (timeToFirstSseEventMs === undefined) {
        timeToFirstSseEventMs = Date.now() - startedAtMs;
      }
      emitDiagnostic('sse_event_forwarded', {
        eventType,
        eventIndex: forwardedEventIndex,
        eventsForwarded: forwardedEventIndex,
        timeToFirstSseEventMs,
        phase: activePhase,
        model: extra?.model ?? activeModel,
        chunkChars: extra?.chunkChars,
        errorCode: extra?.errorCode,
        errorOrigin: extra?.errorOrigin,
        errorCategory: extra?.errorCategory,
        upstreamStatus: extra?.upstreamStatus,
      });
      return true;
    };

    const geminiKey = vault.resolveEffectiveGeminiKey(state);
    try {
      const result = await pipeline.streamChat({
        session: state,
        geminiApiKey: geminiKey,
        capabilityId,
        systemInstruction: typeof body.systemInstruction === 'string' ? body.systemInstruction : '',
        messages,
        requestedModel,
        routedViaFallback: Boolean(body.routedViaFallback),
        signal: clientAbortController.signal,
        isAborted: () => clientDisconnected || res.destroyed,
        callbacks: {
          onUpstreamPingStart: ({ pingModel, targetModel }) => {
            activePhase = 'ping';
            activeModel = targetModel;
            emitDiagnostic('upstream_ping_started', {
              phase: 'ping',
              model: targetModel,
              pingModel,
            });
          },
          onUpstreamPingSuccess: ({ pingModel, targetModel, pingLatencyMs }) => {
            activeModel = targetModel;
            emitDiagnostic('upstream_ping_succeeded', {
              phase: 'ping',
              model: targetModel,
              pingModel,
              pingLatencyMs,
            });
          },
          onUpstreamPingFailure: ({ pingModel, targetModel, pingLatencyMs, errorCode, errorCategory, status }) => {
            activePhase = 'ping';
            activeModel = targetModel;
            emitDiagnostic('upstream_ping_failed', {
              phase: 'ping',
              model: targetModel,
              pingModel,
              pingLatencyMs,
              errorCode,
              errorCategory,
              status,
            });
          },
          onUpstreamStart: ({ model }) => {
            activePhase = 'stream';
            activeModel = model;
            emitDiagnostic('upstream_request_started', { phase: 'stream', model });
          },
          onUpstreamFirstEvent: ({ model, elapsedMs }) => {
            activeModel = model;
            timeToFirstUpstreamEventMs = elapsedMs;
            emitDiagnostic('upstream_first_event', {
              phase: 'stream',
              model,
              timeToFirstUpstreamEventMs: elapsedMs,
            });
          },
          onUpstreamComplete: ({ model, totalChars }) => {
            activeModel = model;
            emitDiagnostic('upstream_stream_completed', {
              phase: 'stream',
              model,
              totalChars,
              totalDurationMs: Date.now() - startedAtMs,
            });
          },
        },
        onDelta: (delta) => {
          safeWriteSse({ type: 'delta', text: delta }, 'delta', { chunkChars: delta.length });
        },
      });

      activeModel = result.model;
      terminationReason = 'completed';
      completionStatus = 'completed';
      safeWriteSse(
        {
          type: 'done',
          model: result.model,
          provider: result.provider,
          routedViaFallback: result.routedViaFallback,
          usage: result.usage,
        },
        'done',
        { model: result.model },
      );
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider, [geminiKey, state.customApiKey]);
      const errorCategory = classifyUpstreamErrorCategory(
        norm.code,
        err instanceof Error ? err.message : norm.message,
      );
      if (norm.code === 'TIMEOUT') {
        terminationReason = activePhase === 'ping' ? 'ping_timeout' : 'timeout';
        completionStatus = 'timeout';
        emitDiagnostic('stream_timeout', {
          phase: activePhase,
          model: activeModel,
          errorCode: norm.code,
          errorOrigin: norm.errorOrigin,
          errorCategory,
          status: norm.status,
          upstreamStatus: norm.upstreamStatus,
          completionStatus,
          totalDurationMs: Date.now() - startedAtMs,
        });
      } else if (norm.code === 'CANCELLED' && clientDisconnected) {
        terminationReason = 'client_disconnected';
        completionStatus = 'cancelled';
      } else {
        terminationReason = `${activePhase}_error:${norm.code}`;
        completionStatus = 'error';
        emitDiagnostic('stream_error', {
          phase: activePhase,
          model: activeModel,
          errorCode: norm.code,
          errorOrigin: norm.errorOrigin,
          errorCategory,
          status: norm.status,
          upstreamStatus: norm.upstreamStatus,
          completionStatus,
          totalDurationMs: Date.now() - startedAtMs,
        });
      }

      if (!clientDisconnected && !res.writableEnded && !res.destroyed) {
        safeWriteSse({ type: 'error', requestId: streamId, ...norm }, 'error', {
          errorCode: norm.code,
          errorOrigin: norm.errorOrigin,
          errorCategory,
          upstreamStatus: norm.upstreamStatus,
        });
      }
    } finally {
      req.off('aborted', onRequestAborted);
      res.off('close', onResponseClose);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
      if (!closeLogged) {
        closeLogged = true;
        emitDiagnostic('client_stream_closed', {
          model: activeModel,
          phase: activePhase,
          reason: terminationReason,
          completionStatus,
          eventsForwarded: forwardedEventIndex,
          timeToFirstUpstreamEventMs,
          timeToFirstSseEventMs,
          totalDurationMs: Date.now() - startedAtMs,
        });
      }
    }
  });

  return { router, vault, quotaManager, customLimiter, pipeline };
}

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // Basic security headers compatible with iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const aiApi = createAIApiRouter();
  app.use('/api/ai', aiApi.router);

  // Local SQLite D1 + UserSyncCoordinatorDO bridge for Premium Mode development
  const localDbPath = process.env.MERIDIAN_LOCAL_D1_PATH || path.resolve(__dirname, '.meridian-premium-dev.sqlite');
  const localD1 = new LocalSqliteD1Database(localDbPath);
  localD1.applyMigrationsDir(path.resolve(__dirname, 'migrations'));
  const localSyncDo = createInMemorySyncCoordinatorNamespace();

  app.use('/api', async (req: Request, res: Response, next) => {
    const fullPath = `/api${req.path}`;
    if (!isPremiumApiRoute(fullPath)) {
      next();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      if (!verifyMutationOrigin(req)) {
        res.status(403).json({
          code: 'AUTH_ERROR',
          message: 'Forbidden request origin.',
          retryable: false,
        });
        return;
      }
    }
    try {
      const protocol = req.protocol || 'http';
      const host = req.get('host') || `localhost:${PORT}`;
      const url = new URL(`${protocol}://${host}${req.originalUrl}`);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }
      const method = req.method.toUpperCase();
      const hasBody = method !== 'GET' && method !== 'HEAD' && req.body !== undefined;
      const webReq = new globalThis.Request(url.toString(), {
        method,
        headers,
        body: hasBody ? JSON.stringify(req.body) : undefined,
      });
      const requestId = `dev-${Date.now().toString(36)}`;
      const webRes = await handlePremiumApiRoute({
        request: webReq,
        url,
        method,
        pathname: fullPath,
        env: {
          ENVIRONMENT: 'development',
          PREVIEW_PREMIUM_FREE_FOR_ALL: process.env.PREVIEW_PREMIUM_FREE_FOR_ALL ?? 'true',
          MERIDIAN_DB: localD1,
          USER_SYNC_COORDINATOR: localSyncDo,
        },
        category: classifyEndpointCategory(method, fullPath),
        requestId,
        nowMs: Date.now(),
        respondJson: (status, payload, extraHeaders) =>
          new globalThis.Response(JSON.stringify(payload), {
            status,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              'X-Meridian-Request-Id': requestId,
              ...(extraHeaders ?? {}),
            },
          }),
      });
      res.status(webRes.status);
      webRes.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const text = await webRes.text();
      res.send(text);
    } catch (err) {
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected Premium API error.',
        retryable: false,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        ws: disableHmr ? false : { server: httpServer },
        hmr: !disableHmr,
      },
      appType: 'spa',
    });
    if (disableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) {
            next();
            return;
          }
          const patched = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            'transport.connect = async () => {}; transport.send = async () => {}; /* HMR disabled: WebSocket connection skipped */',
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.status(200).send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian server listening on http://0.0.0.0:${PORT}`);
  });
}

// Allow importing createAIApiRouter in automated tests without binding a listening port
const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMainModule) {
  createServer().catch((err) => {
    console.error('Failed to start Meridian server:', err);
    process.exit(1);
  });
}

export { AIError };
