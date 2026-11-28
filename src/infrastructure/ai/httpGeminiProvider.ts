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

export interface HttpGeminiProviderOptions {
  baseUrl?: string;
  streamTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

export class HttpGeminiProvider implements AIProvider {
  private readonly baseUrl: string;
  private readonly streamTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpGeminiProviderOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.streamTimeoutMs = options.streamTimeoutMs ?? 70_000;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  async getConfig(): Promise<AIConfigSnapshot> {
    const res = await this.fetchImpl(this.url('/api/ai/config'), {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Unable to load AI provider status.');
    }
    return (await res.json()) as AIConfigSnapshot;
  }

  async saveConfig(input: AISaveConfigInput): Promise<AIConfigSnapshot> {
    const res = await this.fetchImpl(this.url('/api/ai/config'), {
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
    const res = await this.fetchImpl(this.url('/api/ai/config/key'), {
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
    const res = await this.fetchImpl(this.url('/api/ai/custom/models'), {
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
    const res = await this.fetchImpl(this.url('/api/ai/test'), {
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_DECISION_MODEL_CONFIG.timeoutMs + 500);
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort);

    try {
      const res = await this.fetchImpl(this.url('/api/ai/decision'), {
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), APP_CONFIG.ai.requestTimeoutMs);

    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort);

    try {
      const res = await this.fetchImpl(this.url('/api/ai/generate'), {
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
      if (isAbortError(err)) {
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
    const timer = setTimeout(() => controller.abort(), this.streamTimeoutMs);
    const onExternalAbort = () => controller.abort();

    if (request.signal?.aborted) {
      clearTimeout(timer);
      throw new AIError('CANCELLED', 'Response generation stopped.', false);
    }
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
      const res = await this.fetchImpl(this.url('/api/ai/chat/stream'), {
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
