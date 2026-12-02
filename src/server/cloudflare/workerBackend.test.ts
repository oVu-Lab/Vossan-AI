import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createProviderEligibilityDeclaration } from '../../domain/eligibility';
import { GlobalQuotaCoordinatorDO } from './globalQuotaCoordinatorDO';
import { SessionCoordinatorDO } from './sessionCoordinatorDO';
import type {
  DurableObjectIdLike,
  DurableObjectNamespaceLike,
  DurableObjectStateLike,
  DurableObjectStorageLike,
  MeridianWorkerEnv,
  WorkersRateLimitBinding,
} from './types';
import { createMeridianWorkerHandler } from './worker';

const SYNTHETIC_DEFAULT_KEY = ['AI', 'za', 'SyServerDefaultKeyForTesting123456'].join('');
const SYNTHETIC_USER_KEY = ['AI', 'za', 'SyUserPrivateSessionKey9876543210'].join('');
const METADATA_IP = ['169', '254', '169', '254'].join('.');

class MockDurableObjectStorage implements DurableObjectStorageLike {
  readonly store = new Map<string, unknown>();
  alarmAtMs: number | null = null;
  reads = 0;
  writes = 0;
  alarmWrites = 0;

  async get<T = unknown>(key: string): Promise<T | undefined> {
    this.reads += 1;
    const val = this.store.get(key);
    return val === undefined ? undefined : (structuredClone(val) as T);
  }
  async put<T = unknown>(key: string, value: T): Promise<void> {
    this.writes += 1;
    this.store.set(key, structuredClone(value));
  }
  async delete(key: string): Promise<boolean> {
    this.writes += 1;
    return this.store.delete(key);
  }
  async deleteAll(): Promise<void> {
    this.writes += 1;
    this.store.clear();
    this.alarmAtMs = null;
  }
  async setAlarm(scheduledTime: number | Date): Promise<void> {
    this.alarmWrites += 1;
    this.alarmAtMs = typeof scheduledTime === 'number' ? scheduledTime : scheduledTime.getTime();
  }
  async deleteAlarm(): Promise<void> {
    this.alarmWrites += 1;
    this.alarmAtMs = null;
  }
}

function createMockDONamespace<T extends { fetch(req: Request): Promise<Response>; alarm?: () => Promise<void> }>(
  factory: (state: DurableObjectStateLike) => T,
): {
  namespace: DurableObjectNamespaceLike;
  instances: Map<string, { instance: T; storage: MockDurableObjectStorage; rpcCount: number }>;
  simulateEviction: () => void;
} {
  const instances = new Map<string, { instance: T; storage: MockDurableObjectStorage; rpcCount: number }>();

  const buildState = (id: DurableObjectIdLike, storage: MockDurableObjectStorage): DurableObjectStateLike => {
    let chain: Promise<unknown> = Promise.resolve();
    return {
      id,
      storage,
      blockConcurrencyWhile<R>(cb: () => Promise<R>): Promise<R> {
        const next = chain.then(cb, cb);
        chain = next.then(
          () => undefined,
          () => undefined,
        );
        return next;
      },
    };
  };

  const namespace: DurableObjectNamespaceLike = {
    idFromName(name: string): DurableObjectIdLike {
      return { toString: () => name };
    },
    get(id: DurableObjectIdLike) {
      const key = id.toString();
      let entry = instances.get(key);
      if (!entry) {
        const storage = new MockDurableObjectStorage();
        entry = { instance: factory(buildState(id, storage)), storage, rpcCount: 0 };
        instances.set(key, entry);
      }
      return {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          entry!.rpcCount += 1;
          return entry!.instance.fetch(input instanceof Request ? input : new Request(input, init));
        },
      };
    },
  };

  /**
   * Simulates Cloudflare Durable Object eviction & cold restart:
   * discards all in-memory instance state while preserving persisted SQLite storage.
   */
  const simulateEviction = () => {
    for (const [key, entry] of instances.entries()) {
      entry.instance = factory(buildState({ toString: () => key }, entry.storage));
    }
  };

  return { namespace, instances, simulateEviction };
}

function createMockEdgeRateLimiter(limit: number): WorkersRateLimitBinding {
  const counts = new Map<string, number>();
  return {
    async limit({ key, delta = 1 }) {
      const curr = counts.get(key) ?? 0;
      if (curr >= limit) return { success: false };
      counts.set(key, curr + delta);
      return { success: true };
    },
  };
}

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? '';
  return raw.split(';')[0] ?? '';
}

async function grantWorkerAgeConsent(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  cookie?: string,
): Promise<string> {
  const res = await worker.fetch(
    new Request('https://meridian.example/api/ai/eligibility', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://meridian.example',
        'X-Meridian-AI-Request': '1',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify({
        providerDeclaration: createProviderEligibilityDeclaration({
          providerKey: 'gemini:google',
          providerHost: 'generativelanguage.googleapis.com',
          providerMinimumAgeKnown: true,
          providerMinimumAge: 18,
          verifiedByVossan: true,
        }),
      }),
    }),
    env,
  );
  assert.equal(res.status, 200);
  return extractCookie(res) || cookie || '';
}

function createHarness(options?: {
  envOverrides?: Partial<MeridianWorkerEnv>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeouts?: {
    generateTimeoutMs?: number;
    streamFirstEventTimeoutMs?: number;
    streamTotalTimeoutMs?: number;
  };
}) {
  let currentNow = options?.now ? options.now() : Date.parse('2026-11-28T20:00:00.000Z');
  const nowFn = options?.now ?? (() => currentNow);
  const auditLogs: string[] = [];

  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'production',
    ALLOWED_ORIGINS: 'https://meridian.example',
    SESSION_ENCRYPTION_KEY: 'test-cloudflare-secret-encryption-key-32bytes',
    CSRF_SIGNING_SECRET: 'test-csrf-hmac-signing-secret-32bytes',
    TURNSTILE_ENABLED: 'false',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret-key',
    TURNSTILE_EXPECTED_HOSTNAME: 'meridian.example',
    GEMINI_API_KEY: SYNTHETIC_DEFAULT_KEY,
    OPERATOR_APPROVED_PROVIDERS: 'gemini',
    EDGE_API_RATE_LIMITER: createMockEdgeRateLimiter(500),
    EDGE_AI_RATE_LIMITER: createMockEdgeRateLimiter(500),
    EDGE_AUTH_TEST_RATE_LIMITER: createMockEdgeRateLimiter(500),
    ASSETS: {
      async fetch() {
        return new Response('<html><body>Meridian SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    },
    ...options?.envOverrides,
  };

  const sessionDOs = createMockDONamespace((state) => new SessionCoordinatorDO(state, env, nowFn));
  const quotaDOs = createMockDONamespace((state) => new GlobalQuotaCoordinatorDO(state, env, nowFn));
  env.SESSION_COORDINATOR = sessionDOs.namespace;
  env.GLOBAL_QUOTA_COORDINATOR = quotaDOs.namespace;

  const worker = createMeridianWorkerHandler({
    fetchImpl: options?.fetchImpl,
    now: nowFn,
    timeouts: options?.timeouts,
    onAuditLog: (line) => auditLogs.push(line),
  });

  return {
    worker,
    env,
    sessionDOs,
    quotaDOs,
    auditLogs,
    advanceTime: (ms: number) => {
      currentNow += ms;
    },
  };
}

describe('Meridian Cloudflare Worker Backend — Runtime, Integration, Security & Load Tests', () => {
  it('1. Serves SPA static assets with security headers and enforces private no-store + noindex on API routes', async () => {
    const { worker, env } = createHarness();

    const spaRes = await worker.fetch(new Request('https://meridian.example/dashboard'), env);
    assert.equal(spaRes.status, 200);
    assert.ok(spaRes.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.equal(spaRes.headers.get('x-frame-options'), 'DENY');
    assert.ok(spaRes.headers.get('strict-transport-security')?.includes('max-age=31536000'));

    const apiRes = await worker.fetch(new Request('https://meridian.example/api/ai/health'), env);
    assert.equal(apiRes.status, 200);
    assert.equal(apiRes.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
    assert.equal(apiRes.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.ok(apiRes.headers.get('x-meridian-request-id'));
  });

  it('2. Encrypts user credentials per session, isolates cross-session access, wipes on revocation & 24h Alarm expiry', async () => {
    let observedApiKey = '';
    const { worker, env, sessionDOs, auditLogs, advanceTime } = createHarness({
      fetchImpl: async (_url, init) => {
        const headers = new Headers(init?.headers);
        observedApiKey = headers.get('x-goog-api-key') ?? '';
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'hello from gemini' }] } }],
            usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, totalTokenCount: 18 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const cookieAInit = await grantWorkerAgeConsent(worker, env);
    const saveRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookieAInit,
        },
        body: JSON.stringify({ provider: 'gemini', geminiApiKey: SYNTHETIC_USER_KEY }),
      }),
      env,
    );
    assert.equal(saveRes.status, 200);
    const cookieA = extractCookie(saveRes) || cookieAInit;
    const snapA = (await saveRes.json()) as { gemini: { hasUserKey: boolean } };
    assert.equal(snapA.gemini.hasUserKey, true);
    assert.ok(!JSON.stringify(snapA).includes(SYNTHETIC_USER_KEY));

    for (const { storage } of sessionDOs.instances.values()) {
      const serialized = JSON.stringify(Array.from(storage.store.entries()));
      assert.ok(!serialized.includes(SYNTHETIC_USER_KEY));
    }

    const genA = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookieA,
        },
        body: JSON.stringify({
          capabilityId: 'short_summary',
          prompt: 'Summarize my day.',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    assert.equal(genA.status, 200);
    assert.equal(observedApiKey, SYNTHETIC_USER_KEY);

    const cfgB = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    const snapB = (await cfgB.json()) as { gemini: { hasUserKey: boolean } };
    assert.equal(snapB.gemini.hasUserKey, false);

    const revokeRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/session/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookieA,
        },
        body: JSON.stringify({}),
      }),
      env,
    );
    assert.equal(revokeRes.status, 200);
    assert.ok((revokeRes.headers.get('set-cookie') ?? '').includes('Max-Age=0'));

    const afterRevoke = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookieA,
        },
        body: JSON.stringify({ prompt: 'Still works?' }),
      }),
      env,
    );
    assert.equal(afterRevoke.status, 403);

    advanceTime(25 * 60 * 60 * 1000);
    for (const { instance, storage } of sessionDOs.instances.values()) {
      await instance.alarm?.();
      assert.equal(storage.store.size, 0);
    }

    for (const line of auditLogs) {
      assert.ok(!line.includes(SYNTHETIC_USER_KEY));
      assert.ok(!line.includes(SYNTHETIC_DEFAULT_KEY));
    }
  });

  it('3. Enforces Gemini model allowlist, idempotency deduplication, and server-side plan validation', async () => {
    let upstreamCalls = 0;
    const { worker, env } = createHarness({
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: '{"summary":"Calm day","conflictsOrNotes":[],"suggestedTasks":[{"title":"Deep work","block":"morning","priority":"high","estimatedMinutes":45}]}',
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 30, totalTokenCount: 50 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const initRes = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    const cookie = await grantWorkerAgeConsent(worker, env, extractCookie(initRes));

    const badModel = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'daily_plan_generator',
          prompt: 'Plan my day',
          selectedModel: 'gemini-unverified-rogue-model',
        }),
      }),
      env,
    );
    assert.equal(badModel.status, 404);
    assert.equal(upstreamCalls, 0);

    const reqInit = () =>
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          'Idempotency-Key': 'plan-idem-001',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'daily_plan_generator',
          prompt: 'Plan my day',
          jsonMode: true,
          validateStructuredOutput: true,
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      });

    const first = await worker.fetch(reqInit(), env);
    assert.equal(first.status, 200);
    const second = await worker.fetch(reqInit(), env);
    assert.equal(second.status, 200);
    assert.equal(upstreamCalls, 1);
  });

  it('4. Streams SSE chunks cleanly, detects empty streams, and enforces first-token timeout', async () => {
    const encoder = new TextEncoder();
    const { worker, env } = createHarness({
      fetchImpl: async () => {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode('data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n'),
            );
            controller.enqueue(
              encoder.encode(
                'data: {"candidates":[{"content":{"parts":[{"text":"Meridian!"}]}}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":4,"totalTokenCount":14}}\n\n',
              ),
            );
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      },
    });

    const streamCookie = await grantWorkerAgeConsent(worker, env);
    const streamRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: streamCookie,
        },
        body: JSON.stringify({
          capabilityId: 'personal_coach_chat',
          messages: [{ role: 'user', content: 'Hi coach' }],
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    assert.equal(streamRes.status, 200);
    assert.ok(streamRes.headers.get('content-type')?.includes('text/event-stream'));
    const bodyText = await streamRes.text();
    assert.ok(bodyText.includes('"type":"delta","text":"Hello "'));
    assert.ok(bodyText.includes('"type":"delta","text":"Meridian!"'));
    assert.ok(bodyText.includes('"type":"done"'));

    const emptyHarness = createHarness({
      fetchImpl: async () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(encoder.encode('data: {"candidates":[]}\n\n'));
              c.close();
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
    });
    const emptyCookie = await grantWorkerAgeConsent(emptyHarness.worker, emptyHarness.env);
    const emptyRes = await emptyHarness.worker.fetch(
      new Request('https://meridian.example/api/ai/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: emptyCookie,
        },
        body: JSON.stringify({
          messages: [{ role: 'user', content: 'Hello' }],
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      emptyHarness.env,
    );
    const emptyText = await emptyRes.text();
    assert.ok(emptyText.includes('"type":"error"'));
    assert.ok(emptyText.includes('"code":"INVALID_RESPONSE"'));

    const slowHarness = createHarness({
      timeouts: { streamFirstEventTimeoutMs: 40, streamTotalTimeoutMs: 200 },
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    });
    const slowCookie = await grantWorkerAgeConsent(slowHarness.worker, slowHarness.env);
    const slowRes = await slowHarness.worker.fetch(
      new Request('https://meridian.example/api/ai/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: slowCookie,
        },
        body: JSON.stringify({
          messages: [{ role: 'user', content: 'Slow test' }],
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      slowHarness.env,
    );
    const slowText = await slowRes.text();
    assert.ok(slowText.includes('"type":"error"'));
    assert.ok(slowText.includes('"code":"TIMEOUT"'));
  });

  it('5. Enforces Turnstile on /api/ai/test when enabled and rejects replayed tokens', async () => {
    const { worker, env } = createHarness({
      envOverrides: { TURNSTILE_ENABLED: 'true' },
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes('siteverify')) {
          return new Response(
            JSON.stringify({
              success: true,
              challenge_ts: '2026-11-28T19:59:00.000Z',
              hostname: 'meridian.example',
              action: 'ai_connection_test',
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ready' }] } }] }),
          { status: 200 },
        );
      },
    });

    const init = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    const cookie = await grantWorkerAgeConsent(worker, env, extractCookie(init));

    const noToken = await worker.fetch(
      new Request('https://meridian.example/api/ai/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({ provider: 'gemini' }),
      }),
      env,
    );
    assert.equal(noToken.status, 403);
    const noTokenBody = (await noToken.json()) as { code: string };
    assert.equal(noTokenBody.code, 'TURNSTILE_REQUIRED');

    const okRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          'X-Meridian-Turnstile-Token': 'unique-ts-token-001',
          Cookie: cookie,
        },
        body: JSON.stringify({ provider: 'gemini' }),
      }),
      env,
    );
    assert.equal(okRes.status, 200);

    const replayRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          'X-Meridian-Turnstile-Token': 'unique-ts-token-001',
          Cookie: cookie,
        },
        body: JSON.stringify({ provider: 'gemini' }),
      }),
      env,
    );
    assert.equal(replayRes.status, 403);
  });

  it('6. Controlled Load & Abuse Simulation: burst rate limiting, unknown route enumeration, and SSRF rejection', async () => {
    let upstreamCalls = 0;
    const { worker, env } = createHarness({
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200 },
        );
      },
    });

    const init = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    const cookie = await grantWorkerAgeConsent(worker, env, extractCookie(init));

    let okCount = 0;
    let rateLimitedCount = 0;
    for (let i = 0; i < 8; i += 1) {
      const res = await worker.fetch(
        new Request('https://meridian.example/api/ai/test', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://meridian.example',
            'X-Meridian-AI-Request': '1',
            Cookie: cookie,
          },
          body: JSON.stringify({ provider: 'gemini' }),
        }),
        env,
      );
      if (res.status === 200) okCount += 1;
      if (res.status === 429) rateLimitedCount += 1;
    }
    assert.equal(okCount, 4);
    assert.equal(rateLimitedCount, 4);
    assert.equal(upstreamCalls, 4);

    const ssrfCookie = await grantWorkerAgeConsent(worker, env);
    const ssrfRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: ssrfCookie,
        },
        body: JSON.stringify({ provider: 'custom', customBaseUrl: `https://${METADATA_IP}/latest` }),
      }),
      env,
    );
    assert.equal(ssrfRes.status, 400);

    const enumInit = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    const enumCookie = extractCookie(enumInit);
    let saw404 = 0;
    for (let i = 0; i < 5; i += 1) {
      const r = await worker.fetch(
        new Request(`https://meridian.example/api/internal/secret-${i}`, {
          method: 'GET',
          headers: { Cookie: enumCookie },
        }),
        env,
      );
      if (r.status === 404) saw404 += 1;
    }
    assert.equal(saw404, 5);
  });

  it('7. DO Eviction & Restart Audit (Simulated): RPD, revocation, idempotency, and Alarm throttling', async () => {
    let upstreamCalls = 0;
    const { worker, env, sessionDOs, quotaDOs, advanceTime } = createHarness({
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'ok-after-restart' }] } }],
            usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 5, totalTokenCount: 20 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const initRes = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    const cookie = await grantWorkerAgeConsent(worker, env, extractCookie(initRes));

    // 1. Server-key generation increments strict RPD in GlobalQuotaCoordinatorDO
    const gen1 = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          'Idempotency-Key': 'restart-idem-001',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'short_summary',
          prompt: 'Test RPD durability',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    assert.equal(gen1.status, 200);
    assert.equal(upstreamCalls, 1);

    // Simulate full DO eviction & cold restart of BOTH DOs
    sessionDOs.simulateEviction();
    quotaDOs.simulateEviction();

    // 2. Strict RPD in GlobalQuotaCoordinatorDO MUST survive restart (rpdUsed === 1)
    const quotaAfterRestartRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/quota', {
        method: 'GET',
        headers: { Cookie: cookie },
      }),
      env,
    );
    assert.equal(quotaAfterRestartRes.status, 200);
    const quotaSnap = (await quotaAfterRestartRes.json()) as {
      models: Record<string, { rpdUsed: number; rpmUsed: number }>;
    };
    assert.equal(quotaSnap.models['gemini-3.5-flash-lite'].rpdUsed, 1);
    assert.equal(quotaSnap.models['gemini-3.5-flash-lite'].rpmUsed, 0);

    // 3. Durable idempotency cache MUST survive SessionCoordinatorDO restart (0 extra upstream calls)
    const idemReplay = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          'Idempotency-Key': 'restart-idem-001',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'short_summary',
          prompt: 'Test RPD durability',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    assert.equal(idemReplay.status, 200);
    assert.equal(upstreamCalls, 1);

    // 4. BYOK session RPD survives SessionCoordinatorDO restart
    const saveByok = await worker.fetch(
      new Request('https://meridian.example/api/ai/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({ provider: 'gemini', geminiApiKey: SYNTHETIC_USER_KEY }),
      }),
      env,
    );
    assert.equal(saveByok.status, 200);

    const byokGen = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'short_summary',
          prompt: 'BYOK RPD check',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    assert.equal(byokGen.status, 200);
    sessionDOs.simulateEviction();

    const byokQuotaRes = await worker.fetch(
      new Request('https://meridian.example/api/ai/quota', {
        method: 'GET',
        headers: { Cookie: cookie },
      }),
      env,
    );
    const byokQuotaSnap = (await byokQuotaRes.json()) as {
      models: Record<string, { rpdUsed: number }>;
    };
    assert.equal(byokQuotaSnap.models['gemini-3.5-flash-lite'].rpdUsed, 1);

    // 5. Alarm throttling & non-delayed expiration
    const sessionEntry = Array.from(sessionDOs.instances.values())[0];
    const alarmsBefore = sessionEntry.storage.alarmWrites;
    advanceTime(15 * 60 * 1000); // +15m (< 1h throttle)
    await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'short_summary',
          prompt: 'Within 1h throttle window',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    assert.equal(sessionEntry.storage.alarmWrites, alarmsBefore);
    const scheduledAlarm = sessionEntry.storage.alarmAtMs!;
    const currentNowAfter15m = Date.parse('2026-11-28T20:00:00.000Z') + 15 * 60 * 1000;
    advanceTime(scheduledAlarm - currentNowAfter15m);
    await sessionEntry.instance.alarm?.();
    assert.ok(sessionEntry.storage.store.size > 0);
    assert.ok(sessionEntry.storage.alarmAtMs! > scheduledAlarm);

    // 6. Revocation survives DO eviction & restart
    await worker.fetch(
      new Request('https://meridian.example/api/ai/session/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({}),
      }),
      env,
    );
    sessionDOs.simulateEviction();
    const afterEvictRevoke = await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({ prompt: 'Blocked after eviction' }),
      }),
      env,
    );
    assert.equal(afterEvictRevoke.status, 403);
  });

  it('8. Active concurrency leases recover safely after Worker interruption (90s TTL)', async () => {
    const { quotaDOs, advanceTime } = createHarness();
    const stub = quotaDOs.namespace.get(quotaDOs.namespace.idFromName('custom:global'));

    // Acquire leases until per-host concurrency cap is reached without releasing (simulating crashed Workers)
    let acquiredCount = 0;
    let blocked = false;
    for (let i = 0; i < 10; i += 1) {
      const res = (await (await stub.fetch('https://quota.internal/quota/custom-acquire', {
        method: 'POST',
        body: JSON.stringify({ host: 'api.example.com' }),
      })).json()) as { ok: boolean };
      if (res.ok) {
        acquiredCount += 1;
      } else {
        blocked = true;
        break;
      }
    }
    assert.ok(acquiredCount >= 1);
    assert.equal(blocked, true);

    // After 91s TTL, abandoned leases auto-prune and capacity recovers
    advanceTime(91_000);
    const recovered = (await (await stub.fetch('https://quota.internal/quota/custom-acquire', {
      method: 'POST',
      body: JSON.stringify({ host: 'api.example.com' }),
    })).json()) as { ok: boolean };
    assert.equal(recovered.ok, true);
  });

  it('9. Reproduces exact DO RPCs, SQLite reads/writes, and zero-DO fast paths for Cost Model', async () => {
    const { worker, env, sessionDOs, quotaDOs } = createHarness({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'cost-check' }] } }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    // Cookie-less GET /api/ai/health, GET /api/ai/config, and bot 404 -> 0 DOs created, 0 RPCs
    await worker.fetch(new Request('https://meridian.example/api/ai/health'), env);
    const cfgRes = await worker.fetch(new Request('https://meridian.example/api/ai/config'), env);
    await worker.fetch(new Request('https://meridian.example/api/unknown-bot-probe'), env);
    assert.equal(sessionDOs.instances.size, 0);
    assert.equal(quotaDOs.instances.size, 0);

    // Warm authenticated GET /api/ai/config -> 1 Session DO RPC, 0 SQLite writes
    const cookie = extractCookie(cfgRes);
    await worker.fetch(new Request('https://meridian.example/api/ai/config', { headers: { Cookie: cookie } }), env);
    const sEntry = Array.from(sessionDOs.instances.values())[0];
    assert.equal(sEntry.rpcCount, 1);
    assert.equal(sEntry.storage.writes, 0);
    assert.equal(sEntry.storage.alarmWrites, 0);

    // Server-key POST /api/ai/generate -> 2 Session DO RPCs + 2 Global DO RPCs; 1 Session write (dailyCounters) + 1 Global write (strict RPD)
    await grantWorkerAgeConsent(worker, env, cookie);
    const sRpcBefore = sEntry.rpcCount;
    const sWritesBefore = sEntry.storage.writes;
    await worker.fetch(
      new Request('https://meridian.example/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'short_summary',
          prompt: 'Measure RPCs and writes',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      }),
      env,
    );
    const gEntry = Array.from(quotaDOs.instances.values())[0];
    assert.equal(sEntry.rpcCount - sRpcBefore, 2);
    assert.equal(gEntry.rpcCount, 2);
    assert.equal(sEntry.storage.writes - sWritesBefore, 1);
    assert.equal(gEntry.storage.writes, 1);
  });
});
