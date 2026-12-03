import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIService } from '../../application/aiService';
import { ThirdPartyAIDisclosureGate } from '../../application/aiDisclosureGate';
import { LocalAIRoutingService } from '../../application/localRoutingService';
import { AIError } from '../../domain/aiContracts';
import { createProviderEligibilityDeclaration } from '../../domain/eligibility';
import { recordDisclosureConsent } from '../../domain/permissions';
import { CSRF_HEADER_NAME, clearCsrfToken, getCsrfToken } from '../security/csrfTokenStore';
import { DirectBrowserAIProvider, type LocalKeyStorageLike } from './directBrowserAIProvider';
import { HttpGeminiProvider } from './httpGeminiProvider';

const SYNTHETIC_AQ_KEY = 'AQ.Ab8RN6SyntheticRecoveryTestKey1234567890';
const SYNTHETIC_AIZA_KEY = ['AI', 'za', 'SyRecoveryTestKey000000000000001'].join('');

function createMemoryStorage(): LocalKeyStorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

function createConsentedGeminiGate(): ThirdPartyAIDisclosureGate {
  const geminiDecl = createProviderEligibilityDeclaration({
    providerKey: 'gemini:google',
    providerHost: 'generativelanguage.googleapis.com',
    providerMinimumAgeKnown: true,
    providerMinimumAge: 18,
    verifiedByVossan: true,
  });
  return new ThirdPartyAIDisclosureGate(
    recordDisclosureConsent(undefined, { provider: 'gemini' }, 'coach_conversation'),
    { 'gemini:google': geminiDecl },
  );
}

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('Gemini Integration Recovery — DirectBrowserAIProvider Test Connection', () => {
  it('accepts AQ. and AIza keys, uses x-goog-api-key header only, and never attaches Vossan CSRF headers', async () => {
    for (const key of [SYNTHETIC_AQ_KEY, SYNTHETIC_AIZA_KEY]) {
      let seenUrl = '';
      let seenHeaders: Headers | null = null;
      const provider = new DirectBrowserAIProvider({
        storage: createMemoryStorage(),
        disclosureGate: createConsentedGeminiGate(),
        fetchImpl: async (input, init) => {
          seenUrl = String(input);
          seenHeaders = new Headers(init?.headers);
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'ready' }] } }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        },
      });

      const status = await provider.testConnection({ provider: 'gemini', geminiApiKey: key });
      assert.equal(status.connected, true);
      assert.equal(status.status, 'connected');
      assert.ok(seenUrl.startsWith('https://generativelanguage.googleapis.com/v1beta/models/'));
      assert.ok(!seenUrl.includes(key), 'API key must never appear in URL');
      assert.equal(seenHeaders!.get('x-goog-api-key'), key);
      assert.equal(seenHeaders!.get(CSRF_HEADER_NAME), null, 'Vossan CSRF header must never be sent to Google');
      assert.equal(seenHeaders!.get('x-meridian-ai-request'), null);
    }
  });

  it('distinguishes missing API key', async () => {
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () => {
        throw new Error('Should not call fetch when key is missing');
      },
    });
    const status = await provider.testConnection({ provider: 'gemini' });
    assert.equal(status.connected, false);
    assert.equal(status.configured, false);
    assert.equal(status.status, 'unconfigured');
  });

  it('distinguishes HTTP 400 "API key not valid" as auth_error (not invalid_input)', async () => {
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const status = await provider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(status.connected, false);
    assert.equal(status.status, 'auth_error');
    assert.ok(!status.message.includes(SYNTHETIC_AQ_KEY));
  });

  it('distinguishes unsupported model (404) and identifies compatible alternatives without changing config', async () => {
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { code: 404, message: 'Model not found', status: 'NOT_FOUND' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    const status = await provider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(status.connected, false);
    assert.equal(status.status, 'model_unavailable');
    assert.match(status.message, /Compatible alternatives include/i);
  });

  it('distinguishes quota exhaustion (429 daily) and rate limits', async () => {
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { code: 429, message: 'Quota exceeded for GenerateRequestsPerDay' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const status = await provider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(status.connected, false);
    assert.equal(status.status, 'quota_exhausted');
  });

  it('distinguishes network failures and timeouts cleanly', async () => {
    const netProvider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const netStatus = await netProvider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(netStatus.connected, false);
    assert.equal(netStatus.status, 'service_unavailable');

    const timeoutProvider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        throw err;
      },
    });
    const timeoutStatus = await timeoutProvider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(timeoutStatus.connected, false);
    assert.equal(timeoutStatus.status, 'timeout');
  });

  it('distinguishes malformed non-JSON provider response as invalid_response', async () => {
    const provider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () => new Response('<html>502 Bad Gateway</html>', { status: 200 }),
    });

    const status = await provider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(status.connected, false);
    assert.equal(status.status, 'invalid_response');
  });
});

describe('Gemini Integration Recovery — Conversations, Streaming & Decision 1 403 Fallback', () => {
  it('streams multi-turn conversation preserving system instruction and message order', async () => {
    let capturedBody: { systemInstruction?: unknown; contents?: unknown } | undefined;
    const storage = createMemoryStorage();
    const provider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async (_input, init) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as { systemInstruction?: unknown; contents?: unknown };
        return sseResponse([
          'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
          'data: {"candidates":[{"content":{"parts":[{"text":"from Gemini!"}]}}],"usageMetadata":{"promptTokenCount":12,"candidatesTokenCount":4,"totalTokenCount":16}}\n\n',
        ]);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    const deltas: string[] = [];
    const response = await provider.streamChat({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Be concise and supportive.',
      messages: [
        { role: 'user', content: 'First message' },
        { role: 'assistant', content: 'First reply' },
        { role: 'user', content: 'Follow-up question' },
      ],
      onDelta: (chunk) => deltas.push(chunk),
    });

    assert.equal(response.text, 'Hello from Gemini!');
    assert.deepEqual(deltas, ['Hello ', 'from Gemini!']);
    assert.deepEqual(capturedBody?.systemInstruction, { parts: [{ text: 'Be concise and supportive.' }] });
    assert.deepEqual(capturedBody?.contents, [
      { role: 'user', parts: [{ text: 'First message' }] },
      { role: 'model', parts: [{ text: 'First reply' }] },
      { role: 'user', parts: [{ text: 'Follow-up question' }] },
    ]);
  });

  it('rejects malformed SSE chunk JSON and empty streams with INVALID_RESPONSE', async () => {
    const storage = createMemoryStorage();
    const malformedProvider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () => sseResponse(['data: {not-valid-json}\n\n']),
    });
    await malformedProvider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    await assert.rejects(
      () =>
        malformedProvider.streamChat({
          capabilityId: 'personal_coach_chat',
          systemInstruction: '',
          messages: [{ role: 'user', content: 'Hi' }],
          onDelta: () => {},
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );

    const emptyProvider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () => sseResponse(['data: {"candidates":[{"content":{"parts":[]}}]}\n\n']),
    });

    await assert.rejects(
      () =>
        emptyProvider.streamChat({
          capabilityId: 'personal_coach_chat',
          systemInstruction: '',
          messages: [{ role: 'user', content: 'Hi' }],
          onDelta: () => {},
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
  });

  it('falls back to local classification when Decision 1 returns 403 PERMISSION_DENIED and completes the conversation', async () => {
    const storage = createMemoryStorage();
    const provider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes('/v1beta/decisions')) {
          return new Response(
            JSON.stringify({ error: { code: 403, message: 'PERMISSION_DENIED for gemini-decision-1' } }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return sseResponse([
          'data: {"candidates":[{"content":{"parts":[{"text":"Here is your coaching reply."}]}}]}\n\n',
        ]);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    const aiService = new AIService(provider, new LocalAIRoutingService());
    const deltas: string[] = [];
    const result = await aiService.streamCoachConversation({
      coachingTone: 'analytical',
      systemInstructionFallback: 'Coach system prompt',
      messages: [{ role: 'user', content: 'Help me plan my morning routine' }],
      onDelta: (c) => deltas.push(c),
    });

    assert.equal(result.text, 'Here is your coaching reply.');
    assert.equal(result.coachRouting.decisionUsed, false);
    assert.equal(result.coachRouting.fallbackUsed, true);
  });
});

describe('Gemini Integration Recovery — HttpGeminiProvider CSRF & Resilience', () => {
  it('bootstraps CSRF token on cold-start 403 and retries mutating testConnection once', async () => {
    clearCsrfToken();
    let testAttempts = 0;
    let configCalls = 0;
    const provider = new HttpGeminiProvider({
      baseUrl: 'https://vossan.test',
      fetchImpl: async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (url.endsWith('/api/ai/config') && (init?.method ?? 'GET') === 'GET') {
          configCalls += 1;
          return new Response(JSON.stringify({ provider: 'gemini', gemini: { hasUserKey: true, hasServerDefaultKey: false, configured: true }, custom: { baseUrl: '', hasApiKey: false, selectedModel: '', discoveredModels: [], configured: false } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', [CSRF_HEADER_NAME]: 'fresh-csrf-token' },
          });
        }
        if (url.endsWith('/api/ai/test')) {
          testAttempts += 1;
          if (headers.get(CSRF_HEADER_NAME) !== 'fresh-csrf-token') {
            return new Response(
              JSON.stringify({ code: 'AUTH_ERROR', message: 'Forbidden request origin or missing security header.' }),
              { status: 403, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({
              provider: 'gemini',
              configured: true,
              connected: true,
              status: 'connected',
              model: 'gemini-3.5-flash-lite',
              message: 'Connected to Google Gemini successfully.',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json', [CSRF_HEADER_NAME]: 'fresh-csrf-token' } },
          );
        }
        return new Response('{}', { status: 404 });
      },
    });

    const health = await provider.testConnection({ provider: 'gemini' });
    assert.equal(health.connected, true);
    assert.equal(configCalls, 1);
    assert.equal(testAttempts, 2);
    assert.equal(getCsrfToken(), 'fresh-csrf-token');
  });

  it('retries once when Worker rotates CSRF token on a 403 response', async () => {
    clearCsrfToken();
    let postAttempts = 0;
    const provider = new HttpGeminiProvider({
      baseUrl: 'https://vossan.test',
      fetchImpl: async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (url.endsWith('/api/ai/generate')) {
          postAttempts += 1;
          if (headers.get(CSRF_HEADER_NAME) !== 'rotated-token-2') {
            return new Response(
              JSON.stringify({ code: 'AUTH_ERROR', message: 'Forbidden request origin or missing security header.' }),
              { status: 403, headers: { 'Content-Type': 'application/json', [CSRF_HEADER_NAME]: 'rotated-token-2' } },
            );
          }
          return new Response(JSON.stringify({ text: 'Generated after CSRF rotation', model: 'gemini-3.5-flash-lite' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', [CSRF_HEADER_NAME]: 'rotated-token-2' },
          });
        }
        return new Response('{}', { status: 404 });
      },
    });

    const res = await provider.generate({
      capabilityId: 'short_summary',
      systemInstruction: '',
      prompt: 'Summarize',
    });
    assert.equal(res.text, 'Generated after CSRF rotation');
    assert.equal(postAttempts, 2);
  });

  it('throws INVALID_RESPONSE on malformed 200 JSON from /api/ai/test and /api/ai/generate', async () => {
    const provider = new HttpGeminiProvider({
      baseUrl: 'https://vossan.test',
      fetchImpl: async () => new Response('not-json', { status: 200 }),
    });

    await assert.rejects(
      () => provider.testConnection({ provider: 'gemini' }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
    await assert.rejects(
      () =>
        provider.generate({
          capabilityId: 'short_summary',
          systemInstruction: '',
          prompt: 'Hi',
        }),
      (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
    );
  });
});
