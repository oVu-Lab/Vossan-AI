import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIError } from '../../domain/aiContracts';
import { HttpGeminiProvider } from '../ai/httpGeminiProvider';
import {
  createTurnstileTokenProvider,
  type TurnstileGlobalApi,
  type TurnstileRenderOptions,
} from './turnstileClient';

describe('Cloudflare Turnstile Client Integration', () => {
  it('1. Returns undefined without loading external scripts when VITE_TURNSTILE_SITE_KEY is unset (local dev / free mode)', async () => {
    let loaded = false;
    const provider = createTurnstileTokenProvider({
      siteKey: '',
      loadScript: async () => {
        loaded = true;
      },
    });
    const token = await provider({ action: 'ai_connection_test' });
    assert.equal(token, undefined);
    assert.equal(loaded, false);
  });

  it('2. Executes Turnstile widget for action, resets after consumption, and handles expired/error callbacks', async () => {
    let renderedOpts: TurnstileRenderOptions | null = null;
    let resetCalls = 0;
    let mode: 'ok' | 'expired' | 'error' = 'ok';

    const fakeApi: TurnstileGlobalApi = {
      render(_container, opts) {
        renderedOpts = opts;
        return 'widget-1';
      },
      execute(_widgetId, opts) {
        if (mode === 'ok') {
          renderedOpts?.callback?.(`tok-${opts?.action ?? 'default'}`);
        } else if (mode === 'expired') {
          renderedOpts?.['expired-callback']?.();
        } else {
          renderedOpts?.['error-callback']?.('600010');
        }
      },
      reset() {
        resetCalls += 1;
      },
    };

    const tokenProvider = createTurnstileTokenProvider({
      siteKey: '0x4AAAAAAATESTSITEKEY',
      getTurnstileApi: () => fakeApi,
      loadScript: async () => {},
      ensureContainer: () => ({} as HTMLElement),
    });

    const okToken = await tokenProvider({ action: 'ai_connection_test' });
    assert.equal(okToken, 'tok-ai_connection_test');
    assert.equal(resetCalls, 1);

    mode = 'expired';
    await assert.rejects(
      () => tokenProvider({ action: 'ai_connection_test', forceRefresh: true }),
      /expired/i,
    );

    mode = 'error';
    await assert.rejects(
      () => tokenProvider({ action: 'ai_connection_test', forceRefresh: true }),
      /600010/,
    );
  });

  it('3. HttpGeminiProvider.testConnection submits Turnstile token in header and body and succeeds', async () => {
    const requests: Array<{ headerToken: string | null; bodyToken: unknown }> = [];
    const provider = new HttpGeminiProvider({
      fetchImpl: async (_input, init) => {
        const headers = new Headers(init?.headers);
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        requests.push({
          headerToken: headers.get('X-Meridian-Turnstile-Token'),
          bodyToken: body.turnstileToken,
        });
        return new Response(
          JSON.stringify({
            provider: 'gemini',
            configured: true,
            connected: true,
            status: 'ready',
            model: 'auto',
            latencyMs: 12,
            message: 'Connected',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      turnstileTokenProvider: async ({ action }) => {
        assert.equal(action, 'ai_connection_test');
        return 'valid-turnstile-token-1';
      },
    });

    const health = await provider.testConnection({ provider: 'gemini' });
    assert.equal(health.connected, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].headerToken, 'valid-turnstile-token-1');
    assert.equal(requests[0].bodyToken, 'valid-turnstile-token-1');
  });

  it('4. Refreshes expired/invalid token once on 403 TURNSTILE_REQUIRED and fails closed if still rejected', async () => {
    const issued = ['expired-token-1', 'fresh-token-2'];
    let attempt = 0;
    const retryProvider = new HttpGeminiProvider({
      fetchImpl: async (_input, init) => {
        attempt += 1;
        const headers = new Headers(init?.headers);
        const token = headers.get('X-Meridian-Turnstile-Token');
        if (token === 'expired-token-1') {
          return new Response(
            JSON.stringify({
              code: 'TURNSTILE_REQUIRED',
              message: 'Verification challenge failed or expired.',
              retryable: true,
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            provider: 'gemini',
            configured: true,
            connected: true,
            status: 'ready',
            message: 'Connected',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
      turnstileTokenProvider: async () => issued.shift() ?? 'invalid-token',
    });

    const recovered = await retryProvider.testConnection({ provider: 'gemini' });
    assert.equal(recovered.connected, true);
    assert.equal(attempt, 2);

    const failClosedProvider = new HttpGeminiProvider({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            code: 'TURNSTILE_REQUIRED',
            message: 'Human verification is required before completing this action.',
            retryable: true,
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    await assert.rejects(
      () => failClosedProvider.testConnection({ provider: 'gemini' }),
      (err: unknown) => err instanceof AIError && err.code === 'TURNSTILE_REQUIRED' && err.retryable === true,
    );
  });

  it('5. Handles adaptive Turnstile challenge on /api/ai/generate and /api/ai/chat/stream', async () => {
    let genCalls = 0;
    const provider = new HttpGeminiProvider({
      fetchImpl: async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        const token = headers.get('X-Meridian-Turnstile-Token');
        if (url.endsWith('/api/ai/generate')) {
          genCalls += 1;
          if (!token) {
            return new Response(
              JSON.stringify({
                code: 'TURNSTILE_REQUIRED',
                message: 'Human verification is required.',
                retryable: true,
              }),
              { status: 403, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({ text: 'Generated ok', model: 'gemini-3.5-flash-lite' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        if (!token) {
          return new Response(
            JSON.stringify({
              code: 'TURNSTILE_REQUIRED',
              message: 'Human verification is required.',
              retryable: true,
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        const sse = 'data: {"type":"delta","text":"Hello"}\n\ndata: {"type":"done","model":"gemini-3.5-flash-lite"}\n\n';
        return new Response(sse, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        });
      },
      turnstileTokenProvider: async ({ action }) => `adaptive-${action}-token`,
    });

    const genRes = await provider.generate({
      capabilityId: 'short_summary',
      systemInstruction: 'sys',
      prompt: 'hi',
    });
    assert.equal(genRes.text, 'Generated ok');
    assert.equal(genCalls, 2);

    let streamed = '';
    const streamRes = await provider.streamChat({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      onDelta: (d) => {
        streamed += d;
      },
    });
    assert.equal(streamed, 'Hello');
    assert.equal(streamRes.model, 'gemini-3.5-flash-lite');
  });
});
