import {
  AIError,
  type AICoachClassificationRequest,
  type AICoachClassificationResult,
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
  type CustomModelDiscoveryResult,
} from '../../domain/aiContracts';
import { GEMINI_DECISION_MODEL_CONFIG } from '../../config/aiGovernanceConfig';
import { APP_CONFIG } from '../../config/appConfig';

/**
 * L2 Infrastructure Adapter for Meridian's Server-Side AI Proxy (/api/ai/*).
 *
 * Security invariants:
 * - Client code never imports @google/genai and never calls external AI hosts directly.
 * - API keys are never persisted in localStorage, sessionStorage, IndexedDB, or URLs.
 * - Uses same-origin HttpOnly session cookies + X-Meridian-AI-Request CSRF header.
 */

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'X-Meridian-AI-Request': '1',
} as const;

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<AIError> {
  const body = (await res.json().catch(() => ({}))) as {
    code?: AIErrorCode;
    message?: string;
    retryable?: boolean;
    retryAfterMs?: number;
  };
  return new AIError(
    body.code ?? 'AI_ERROR',
    body.message || fallbackMessage,
    Boolean(body.retryable),
    typeof body.retryAfterMs === 'number' ? body.retryAfterMs : undefined,
  );
}

export class HttpGeminiProvider implements AIProvider {
  async getConfig(): Promise<AIConfigSnapshot> {
    const res = await fetch('/api/ai/config', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to load AI provider status.');
    }
    return (await res.json()) as AIConfigSnapshot;
  }

  async saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot> {
    const res = await fetch('/api/ai/config', {
      method: 'POST',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to save AI provider configuration.');
    }
    return (await res.json()) as AIConfigSnapshot;
  }

  async clearUserKey(provider: AIProviderType): Promise<AIConfigSnapshot> {
    const res = await fetch('/api/ai/config/key', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify({ provider }),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to clear saved API key.');
    }
    return (await res.json()) as AIConfigSnapshot;
  }

  async fetchCustomModels(input?: { baseUrl?: string; apiKey?: string }): Promise<CustomModelDiscoveryResult> {
    const res = await fetch('/api/ai/custom/models', {
      method: 'POST',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify(input ?? {}),
    });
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
  }): Promise<AIHealthStatus> {
    const res = await fetch('/api/ai/test', {
      method: 'POST',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify(input ?? {}),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<AIHealthStatus> & {
      code?: AIErrorCode;
      message?: string;
    };
    if (!res.ok && !('connected' in body)) {
      throw new AIError(body.code ?? 'AI_ERROR', body.message || 'Unable to test AI connection.', false);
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
  }

  async getQuotaStatus(): Promise<AIQuotaStatus> {
    const res = await fetch('/api/ai/quota', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to read AI quota status.');
    }
    return (await res.json()) as AIQuotaStatus;
  }

  async classifyCoachTurn(request: AICoachClassificationRequest): Promise<AICoachClassificationResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_DECISION_MODEL_CONFIG.timeoutMs + 500);
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort);

    try {
      const res = await fetch('/api/ai/decision', {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        signal: controller.signal,
        body: JSON.stringify({
          currentMessage: request.currentMessage,
          compactHistory: request.compactHistory,
          contextOverview: request.contextOverview,
          hasAttachment: Boolean(request.hasAttachment),
        }),
      });

      if (!res.ok) {
        throw await parseErrorResponse(res, 'Decision classification request failed.');
      }

      return (await res.json()) as AICoachClassificationResult;
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), APP_CONFIG.ai.requestTimeoutMs);

    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort);

    try {
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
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
        }),
      });

      if (!res.ok) {
        throw await parseErrorResponse(res, 'AI request failed.');
      }

      const body = (await res.json().catch(() => ({}))) as Partial<AIResponse>;
      return {
        text: String(body.text ?? ''),
        model: String(body.model ?? request.selectedModel ?? 'auto'),
        provider: body.provider,
        routedViaFallback: Boolean(body.routedViaFallback ?? request.routedViaFallback),
        usage: body.usage,
      };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (request.signal?.aborted) {
          throw new AIError('CANCELLED', 'Generation stopped by user.', false);
        }
        throw new AIError('TIMEOUT', 'The AI request timed out. Please try again.', true);
      }
      throw new AIError('AI_ERROR', err instanceof Error ? err.message : 'Network error calling AI service.', true);
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async streamChat(request: AIStreamRequest): Promise<AIResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), APP_CONFIG.ai.requestTimeoutMs * 2);
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort);

    try {
      const res = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        signal: controller.signal,
        body: JSON.stringify({
          capabilityId: request.capabilityId,
          systemInstruction: request.systemInstruction,
          messages: request.messages,
          selectedModel: request.selectedModel,
          routedViaFallback: Boolean(request.routedViaFallback),
          estimatedInputTokens: request.estimatedInputTokens,
        }),
      });

      if (!res.ok) {
        throw await parseErrorResponse(res, 'Unable to start AI coaching stream.');
      }

      if (!res.body) {
        throw new AIError('AI_ERROR', 'Streaming response body unavailable.', true);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let finalModel = 'auto';
      let provider: AIProviderType | undefined;
      let routedViaFallback = false;
      let usage: AIResponse['usage'];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const payload = JSON.parse(jsonStr) as {
            type: 'delta' | 'done' | 'error';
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

          if (payload.type === 'delta' && payload.text) {
            fullText += payload.text;
            request.onDelta(payload.text);
          } else if (payload.type === 'done') {
            if (payload.model) finalModel = payload.model;
            if (payload.provider) provider = payload.provider;
            if (payload.routedViaFallback) routedViaFallback = true;
            if (payload.usage) usage = payload.usage;
          } else if (payload.type === 'error') {
            throw new AIError(
              payload.code ?? 'AI_ERROR',
              payload.message ?? 'Stream interrupted.',
              Boolean(payload.retryable),
              payload.retryAfterMs,
            );
          }
        }
      }

      return { text: fullText, model: finalModel, provider, routedViaFallback, usage };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (request.signal?.aborted) {
          throw new AIError('CANCELLED', 'Response generation stopped.', false);
        }
        throw new AIError('TIMEOUT', 'The coaching response timed out.', true);
      }
      throw new AIError('AI_ERROR', err instanceof Error ? err.message : 'Streaming connection failed.', true);
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
