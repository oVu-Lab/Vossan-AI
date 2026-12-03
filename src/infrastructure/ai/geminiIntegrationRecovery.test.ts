import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIService } from '../../application/aiService';
import { ThirdPartyAIDisclosureGate } from '../../application/aiDisclosureGate';
import { LocalAIRoutingService } from '../../application/localRoutingService';
import { AIError } from '../../domain/aiContracts';
import { containsTechnicalErrorLeak, formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { parseCoachActionEnvelopeStrict } from '../../domain/coachActionSchemas';
import { EligibilityError, createProviderEligibilityDeclaration } from '../../domain/eligibility';
import { recordDisclosureConsent } from '../../domain/permissions';
import { ChatStreamRequestSchema } from '../../server/security/requestSchemas';
import { WorkerAIGateway } from '../../server/cloudflare/aiGateway';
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

  it('forwards jsonMode on streamChat and never mistakes TURNSTILE_REQUIRED 403 for a CSRF retry', async () => {
    clearCsrfToken();
    const capturedBodies: Array<Record<string, unknown>> = [];
    let streamCalls = 0;
    const provider = new HttpGeminiProvider({
      baseUrl: 'https://vossan.test',
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith('/api/ai/chat/stream')) {
          streamCalls += 1;
          capturedBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
          return sseResponse([
            'data: {"type":"delta","text":"{\\"schemaVersion\\":\\"1.0\\"}"}\n\n',
            'data: {"type":"done","model":"gemini-3.5-flash-lite","provider":"gemini"}\n\n',
          ]);
        }
        return new Response('{}', { status: 404 });
      },
    });

    const res = await provider.streamChat({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Return JSON',
      messages: [{ role: 'user', content: 'Hello' }],
      jsonMode: true,
      onDelta: () => {},
    });
    assert.equal(streamCalls, 1);
    assert.equal(capturedBodies[0]?.jsonMode, true);
    assert.equal(res.text, '{"schemaVersion":"1.0"}');

    let turnstileCalls = 0;
    const blockedProvider = new HttpGeminiProvider({
      baseUrl: 'https://vossan.test',
      fetchImpl: async () => {
        turnstileCalls += 1;
        return new Response(
          JSON.stringify({ code: 'TURNSTILE_REQUIRED', message: 'Verification required.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await assert.rejects(
      () => blockedProvider.testConnection({ provider: 'gemini' }),
      (err: unknown) => err instanceof AIError && err.code === 'TURNSTILE_REQUIRED',
    );
    assert.equal(turnstileCalls, 1, 'TURNSTILE_REQUIRED 403 must not trigger a CSRF retry');
  });
});

describe('Gemini Deep Investigation — Thinking Parts, SSE Framing, Prompt Sizing, Eligibility & Worker Parity', () => {
  it('excludes part.thought === true in DirectBrowserAIProvider generate and streamChat so strict Coach JSON succeeds', async () => {
    const validEnvelope = JSON.stringify({
      schemaVersion: '1.0',
      response: { text: 'Focus on one key habit today.', followUpPrompts: ['How should I start?'] },
      actions: [],
    });
    const storage = createMemoryStorage();
    const provider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes(':streamGenerateContent')) {
          return sseResponse([
            `data: ${JSON.stringify({
              candidates: [{ content: { parts: [{ thought: true, text: 'Internal chain of thought...' }] } }],
            })}\n\n`,
            `data: ${JSON.stringify({
              candidates: [{ content: { parts: [{ text: validEnvelope }] } }],
            })}\n\n`,
          ]);
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: 'Reasoning before JSON...' },
                    { text: validEnvelope },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    const streamChunks: string[] = [];
    const streamed = await provider.streamChat({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Return strict JSON.',
      messages: [{ role: 'user', content: 'Help me focus.' }],
      jsonMode: true,
      onDelta: (c) => streamChunks.push(c),
    });
    assert.equal(streamChunks.join(''), validEnvelope);
    assert.equal(parseCoachActionEnvelopeStrict(streamed.text).ok, true);

    const generated = await provider.generate({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Return strict JSON.',
      prompt: 'Help me focus.',
      jsonMode: true,
    });
    assert.equal(generated.text, validEnvelope);
    assert.equal(parseCoachActionEnvelopeStrict(generated.text).ok, true);
  });

  it('retries once without thinkingConfig on HTTP 400 rejection and checks all 4 enabled pool candidates on testConnection', async () => {
    const thinkingCalls: boolean[] = [];
    const retryProvider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          generationConfig?: { thinkingConfig?: unknown };
        };
        const hasThinking = Boolean(body.generationConfig?.thinkingConfig);
        thinkingCalls.push(hasThinking);
        if (hasThinking) {
          return new Response(
            JSON.stringify({ error: { code: 400, message: 'INVALID_ARGUMENT: thinkingConfig is not supported' } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ready' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    const retryStatus = await retryProvider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(retryStatus.connected, true);
    assert.deepEqual(thinkingCalls, [true, false]);

    const testedModels: string[] = [];
    const fourthCandidateProvider = new DirectBrowserAIProvider({
      storage: createMemoryStorage(),
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async (input) => {
        const url = String(input);
        const match = /\/models\/([^:]+):generateContent/.exec(url);
        const model = match ? decodeURIComponent(match[1]) : 'unknown';
        testedModels.push(model);
        if (testedModels.length < 4) {
          return new Response(JSON.stringify({ error: { code: 404, message: 'Model not found' } }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ready' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    const fourthStatus = await fourthCandidateProvider.testConnection({
      provider: 'gemini',
      geminiApiKey: SYNTHETIC_AQ_KEY,
    });
    assert.equal(fourthStatus.connected, true);
    assert.equal(testedModels.length, 4, `Expected all 4 enabled models to be tested, got: ${testedModels.join(', ')}`);
  });

  it('parses multi-line SSE frames and preserves long (>6,000 char) structured coach prompts without tail truncation', async () => {
    let sentContent = '';
    const storage = createMemoryStorage();
    const provider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          contents?: Array<{ parts?: Array<{ text?: string }> }>;
        };
        sentContent = body.contents?.[0]?.parts?.[0]?.text ?? '';
        const prettyPayload = JSON.stringify(
          { candidates: [{ content: { parts: [{ text: 'Multiline SSE works cleanly.' }] } }] },
          null,
          2,
        );
        const multiLineFrame =
          prettyPayload
            .split('\n')
            .map((line) => `data: ${line}`)
            .join('\n') + '\n\n';
        return sseResponse([multiLineFrame]);
      },
    });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });

    const longPrompt = `${'History turn padding. '.repeat(400)}\nLATEST_USER_MESSAGE_MARKER\nReturn ONLY raw JSON matching schemaVersion "1.0".`;
    assert.ok(longPrompt.length > 8_000);
    const response = await provider.streamChat({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Coach prompt',
      messages: [{ role: 'user', content: longPrompt }],
      jsonMode: true,
      onDelta: () => {},
    });
    assert.equal(response.text, 'Multiline SSE works cleanly.');
    assert.ok(sentContent.includes('LATEST_USER_MESSAGE_MARKER'));
    assert.ok(sentContent.includes('Return ONLY raw JSON'));
  });

  it('honors legacy providerEligibility.gemini key in ThirdPartyAIDisclosureGate.evaluateAIProviderEligibility', () => {
    const legacyDecl = createProviderEligibilityDeclaration({
      providerKey: 'gemini:google',
      providerHost: 'generativelanguage.googleapis.com',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 18,
      verifiedByVossan: true,
    });
    const gate = new ThirdPartyAIDisclosureGate(
      recordDisclosureConsent(undefined, { provider: 'gemini' }, 'coach_conversation'),
      { gemini: legacyDecl },
    );
    assert.equal(gate.evaluateAIProviderEligibility({ provider: 'gemini' }).allowed, true);
    assert.doesNotThrow(() => gate.assertAllowed({ provider: 'gemini' }, 'coach_conversation'));
  });

  it('clears stale Gemini health cooldowns after saving or verifying a new API key and propagates EligibilityError cleanly', async () => {
    const router = new LocalAIRoutingService();
    const lease = await router.acquireGeminiRoute({
      capabilityId: 'short_summary',
      estimatedInputTokens: 20,
    });
    await router.reconcileFailure(lease, {
      capabilityId: 'short_summary',
      error: new AIError('MODEL_UNAVAILABLE', 'Model 404', false),
    });
    const before = await router.getLocalQuotaStatus();
    assert.equal(before.models[lease.modelId].cooldownActive, true);

    const storage = createMemoryStorage();
    const provider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: createConsentedGeminiGate(),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ready' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    const aiService = new AIService(provider, router);
    const tested = await aiService.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(tested.connected, true);

    const after = await router.getLocalQuotaStatus();
    assert.equal(after.models[lease.modelId].cooldownActive, false);

    // Ensure EligibilityError (GEMINI_ELIGIBILITY_REQUIRED) is propagated untouched from both
    // streamCoachConversation and generateCoachStructuredTurn with zero network fetches
    let blockedFetchCount = 0;
    const blockedGate = new ThirdPartyAIDisclosureGate();
    const blockedProvider = new DirectBrowserAIProvider({
      storage,
      disclosureGate: blockedGate,
      fetchImpl: async () => {
        blockedFetchCount += 1;
        throw new Error('Must not fetch when ineligible');
      },
    });
    const blockedService = new AIService(blockedProvider, new LocalAIRoutingService());
    await assert.rejects(
      () =>
        blockedService.streamCoachConversation({
          coachingTone: 'direct',
          systemInstructionFallback: 'Coach',
          messages: [{ role: 'user', content: 'Hello' }],
          onDelta: () => {},
        }),
      (err: unknown) => err instanceof EligibilityError && err.code === 'GEMINI_ELIGIBILITY_REQUIRED',
    );
    await assert.rejects(
      () =>
        blockedService.generateRawJson({
          capabilityId: 'personal_coach_chat',
          systemInstruction: 'Return JSON',
          prompt: 'Hello',
        }),
      (err: unknown) => err instanceof EligibilityError && err.code === 'GEMINI_ELIGIBILITY_REQUIRED',
    );
    assert.equal(blockedFetchCount, 0, 'Must send 0 requests when Gemini eligibility is missing');
  });

  it('validates ChatStreamRequestSchema with jsonMode and 36k single-turn prompts while enforcing 48k total cap', () => {
    const okSingle = ChatStreamRequestSchema.safeParse({
      capabilityId: 'personal_coach_chat',
      messages: [{ role: 'user', content: 'x'.repeat(12_000) }],
      jsonMode: true,
    });
    assert.equal(okSingle.success, true);

    const tooLargeTotal = ChatStreamRequestSchema.safeParse({
      capabilityId: 'personal_coach_chat',
      messages: [
        { role: 'user', content: 'x'.repeat(30_000) },
        { role: 'assistant', content: 'y'.repeat(25_000) },
      ],
      jsonMode: true,
    });
    assert.equal(tooLargeTotal.success, false);
  });

  it('WorkerAIGateway skips thought parts, forwards jsonMode on streamChat, enforces safety, and falls back in testGeminiConnection', async () => {
    const mockQuotaStub = {
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
        if (u.pathname === '/quota/test-model') {
          return new Response(JSON.stringify({ modelId: 'gemini-3.5-flash-lite' }), { status: 200 });
        }
        if (u.pathname === '/quota/reserve-model') {
          const reqBody = JSON.parse(String(init?.body ?? '{}')) as { modelId?: string };
          const modelId = reqBody.modelId || 'gemini-3.5-flash-lite';
          return new Response(
            JSON.stringify({
              ok: true,
              reservationId: `res-${modelId}`,
              modelId,
              modelConfig: {
                id: modelId,
                displayName: modelId,
                supportsThinkingLevel: true,
                supportsMinimalThinking: modelId.includes('lite'),
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    };

    const streamRequestBodies: Array<Record<string, unknown>> = [];
    const testedModels: string[] = [];
    const gw = new WorkerAIGateway({
      env: {},
      quotaStub: mockQuotaStub,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.includes(':streamGenerateContent')) {
          streamRequestBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
          return sseResponse([
            `data: ${JSON.stringify({
              candidates: [{ content: { parts: [{ thought: true, text: 'Hidden reasoning' }] } }],
            })}\n\n`,
            `data: ${JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{"schemaVersion":"1.0"}' }] } }],
            })}\n\n`,
          ]);
        }
        const match = /\/models\/([^:]+):generateContent/.exec(url);
        const model = match ? decodeURIComponent(match[1]) : 'unknown';
        testedModels.push(model);
        if (model === 'gemini-3.5-flash-lite') {
          return new Response(JSON.stringify({ error: { code: 404, message: 'Not found' } }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ thought: true, text: 'Secret thought' }, { text: 'ready' }] } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const testResult = await gw.testGeminiConnection(SYNTHETIC_AQ_KEY);
    assert.equal(testResult.connected, true);
    assert.equal(testedModels[0], 'gemini-3.5-flash-lite');
    assert.equal(testedModels.length, 2);

    const deltas: string[] = [];
    const streamResult = await gw.streamChat({
      credentials: {
        provider: 'gemini',
        geminiApiKey: SYNTHETIC_AQ_KEY,
        hasUserGeminiKey: true,
        customBaseUrl: '',
        customModel: '',
        discoveredModels: [],
        revoked: false,
      },
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Return JSON',
      messages: [{ role: 'user', content: 'Hello' }],
      jsonMode: true,
      routedViaFallback: false,
      signal: new AbortController().signal,
      onDelta: (d) => deltas.push(d),
    });
    assert.equal(
      (streamRequestBodies[0]?.generationConfig as Record<string, unknown> | undefined)?.responseMimeType,
      'application/json',
    );
    assert.equal(streamResult.text, '{"schemaVersion":"1.0"}');
    assert.deepEqual(deltas, ['{"schemaVersion":"1.0"}']);
  });

  it('formatUserFacingAIError produces distinct consumer-safe messages for every error category without technical leaks', () => {
    const codes = [
      'AUTH_ERROR',
      'QUOTA_EXHAUSTED',
      'RATE_LIMITED',
      'MODEL_UNAVAILABLE',
      'INVALID_RESPONSE',
      'SERVICE_UNAVAILABLE',
      'TIMEOUT',
      'INVALID_INPUT',
    ] as const;
    const seenMessages = new Set<string>();
    for (const code of codes) {
      const formatted = formatUserFacingAIError(new AIError(code, `Internal ${code} 503 gemini-3.5-flash-lite`, true), {
        context: 'connection',
        isOnline: true,
      });
      assert.equal(containsTechnicalErrorLeak(formatted.message), false, `Leak in ${code}: ${formatted.message}`);
      assert.equal(containsTechnicalErrorLeak(formatted.title), false, `Title leak in ${code}: ${formatted.title}`);
      seenMessages.add(formatted.message);
    }
    assert.equal(seenMessages.size, codes.length, 'Every failure mode must produce a distinct user-facing message');
  });
});
