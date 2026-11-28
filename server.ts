import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AI_CAPABILITY_REGISTRY,
  AIError,
  type AICapabilityId,
  type AIProviderType,
} from './src/domain/aiContracts';
import {
  ServerCredentialVault,
  verifyMutationOrigin,
} from './src/server/ai/credentialVault';
import {
  CustomProviderLimiter,
  GeminiQuotaManager,
} from './src/server/ai/quotaManager';
import {
  normalizeProviderError,
  ServerAIProviderPipeline,
  validateImageAttachment,
  type DecisionsClientLike,
} from './src/server/ai/providerPipeline';
import { validateCustomBaseUrlSyntax } from './src/server/ai/urlValidator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_CAPABILITIES = new Set<string>(Object.keys(AI_CAPABILITY_REGISTRY));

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

export function createAIApiRouter(deps?: {
  vault?: ServerCredentialVault;
  quotaManager?: GeminiQuotaManager;
  customLimiter?: CustomProviderLimiter;
  createDecisionsClient?: (apiKey: string) => DecisionsClientLike;
}) {
  const router = express.Router();
  const vault = deps?.vault ?? new ServerCredentialVault();
  const quotaManager = deps?.quotaManager ?? new GeminiQuotaManager();
  const customLimiter = deps?.customLimiter ?? new CustomProviderLimiter();
  const pipeline = new ServerAIProviderPipeline(quotaManager, customLimiter, {
    createDecisionsClient: deps?.createDecisionsClient,
  });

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
    res.status(200).json(vault.toSafeSnapshot(state));
  });

  // Update active provider, credentials (stored strictly in server RAM), and custom model
  router.post('/config', (req: Request, res: Response) => {
    const { sid, state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const provider = parseProvider(body.provider) ?? state.provider;
    const patch: Partial<typeof state> = { provider };

    if (typeof body.geminiApiKey === 'string') {
      const trimmed = body.geminiApiKey.trim();
      if (trimmed.length > 0) {
        if (trimmed.length > 512) {
          res.status(400).json({ code: 'INVALID_INPUT', message: 'API key is too long.', retryable: false });
          return;
        }
        patch.geminiApiKey = trimmed;
      }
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
    res.status(200).json(vault.toSafeSnapshot(updated));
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
    res.status(200).json(vault.toSafeSnapshot(updated));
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

      const result = await pipeline.testCustomConnection(baseUrl, apiKey, model);
      res.status(200).json(result);
      return;
    }

    // Gemini connection test (uses user input key if provided, else session key, else server env key)
    let effectiveKey = vault.resolveEffectiveGeminiKey(state);
    if (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) {
      effectiveKey = body.geminiApiKey.trim();
      vault.updateSession(sid, { provider: 'gemini', geminiApiKey: effectiveKey });
    }

    const result = await pipeline.testGeminiConnection(effectiveKey);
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
    const snap = vault.toSafeSnapshot(state);
    const configured = snap.provider === 'gemini' ? snap.gemini.configured : snap.custom.configured;
    res.status(200).json({
      provider: snap.provider,
      configured,
      connected: configured,
      status: configured ? 'ready' : 'unconfigured',
      model: snap.provider === 'gemini' ? 'auto' : snap.custom.selectedModel,
      message: configured
        ? snap.provider === 'gemini'
          ? 'Google Gemini is ready with automatic model routing.'
          : `Custom provider (${snap.custom.selectedModel}) is ready.`
        : 'Open AI Setup to configure your AI provider.',
    });
  });

  // Fast Gemini Decision 1 classification for AI Coach dual-model routing
  router.post('/decision', async (req: Request, res: Response) => {
    const { state } = vault.ensureSession(req, res);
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
    const { state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const capabilityId = resolveCapabilityId(body.capabilityId);

    if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
      res.status(400).json({ code: 'INVALID_INPUT', message: 'Prompt is required.', retryable: false });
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

    let image;
    try {
      image = validateImageAttachment(body.image);
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider);
      res.status(norm.status).json(norm);
      return;
    }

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
        routedViaFallback: Boolean(body.routedViaFallback),
      });
      res.status(200).json(response);
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider, [geminiKey, state.customApiKey]);
      res.status(norm.status).json(norm);
    }
  });

  // Unified streaming SSE endpoint (AI Coach & Social Practice)
  router.post('/chat/stream', async (req: Request, res: Response) => {
    const { state } = vault.ensureSession(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const capabilityId = resolveCapabilityId(body.capabilityId);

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

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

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
        isAborted: () => closed,
        onDelta: (delta) => {
          if (!closed) {
            res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
          }
        },
      });

      if (!closed) {
        res.write(
          `data: ${JSON.stringify({
            type: 'done',
            model: result.model,
            provider: result.provider,
            routedViaFallback: result.routedViaFallback,
            usage: result.usage,
          })}\n\n`,
        );
        res.end();
      }
    } catch (err) {
      const norm = normalizeProviderError(err, state.provider, [geminiKey, state.customApiKey]);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ type: 'error', ...norm })}\n\n`);
        res.end();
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
