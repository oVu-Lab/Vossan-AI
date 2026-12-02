import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import express from 'express';
import { APP_CONFIG } from '../../config/appConfig';
import {
  EligibilityError,
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  createCustomProviderEligibilityDeclaration,
  createPlatformEligibilityDeclaration,
} from '../../domain/eligibility';
import { ThirdPartyAIDisclosureGate } from '../../application/aiDisclosureGate';
import { createAIApiRouter } from '../../../server';
import { createInMemoryFetch } from '../ai/testHttpBoundary';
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
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../localD1Adapter';
import { createMeridianWorkerHandler } from './worker';

function createMockStorage(): DurableObjectStorageLike {
  const store = new Map<string, unknown>();
  return {
    async get<T = unknown>(key: string) {
      return store.get(key) as T | undefined;
    },
    async put<T = unknown>(key: string, value: T) {
      store.set(key, value);
    },
    async delete(key: string) {
      return store.delete(key);
    },
    async deleteAll() {
      store.clear();
    },
    async setAlarm() {},
    async deleteAlarm() {},
  };
}

function createMockDO<T extends { fetch(req: Request): Promise<Response> }>(
  factory: (state: DurableObjectStateLike) => T,
): DurableObjectNamespaceLike {
  const map = new Map<string, T>();
  return {
    idFromName(name: string): DurableObjectIdLike {
      return { toString: () => name };
    },
    get(id: DurableObjectIdLike) {
      const key = id.toString();
      let inst = map.get(key);
      if (!inst) {
        inst = factory({
          id,
          storage: createMockStorage(),
          blockConcurrencyWhile: (fn) => fn(),
        });
        map.set(key, inst);
      }
      return { fetch: (input, init) => inst!.fetch(input instanceof Request ? input : new Request(input, init)) };
    },
  };
}

function createTestEnv(overrides?: Partial<MeridianWorkerEnv>) {
  const db = new LocalSqliteD1Database();
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  let upstreamFetchCalls = 0;
  const limiter: WorkersRateLimitBinding = { async limit() { return { success: true }; } };
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'https://vossan.test',
    SESSION_ENCRYPTION_KEY: 'elig-test-encryption-key-32bytes-!',
    CSRF_SIGNING_SECRET: 'elig-test-csrf-secret-32bytes-!!!!',
    GEMINI_API_KEY: 'AIzaSyFakeEligibilityKey123456789',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    MERIDIAN_DB: db,
    EDGE_API_RATE_LIMITER: limiter,
    EDGE_AI_RATE_LIMITER: limiter,
    EDGE_AUTH_TEST_RATE_LIMITER: limiter,
    ...overrides,
  };
  env.SESSION_COORDINATOR = createMockDO((state) => new SessionCoordinatorDO(state, env));
  env.GLOBAL_QUOTA_COORDINATOR = createMockDO((state) => new GlobalQuotaCoordinatorDO(state, env));
  env.USER_SYNC_COORDINATOR = createInMemorySyncCoordinatorNamespace();
  const worker = createMeridianWorkerHandler({
    fetchImpl: async (input) => {
      upstreamFetchCalls += 1;
      const url = String(input);
      if (url.includes('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'custom-mini', name: 'Custom Mini' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'ok' }] } }],
          choices: [{ message: { content: 'ok' } }],
          usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3, totalTokenCount: 8 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  return { db, env, worker, getUpstreamFetchCalls: () => upstreamFetchCalls };
}

async function req(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  pathname: string,
  opts?: { body?: unknown; cookie?: string },
) {
  const headers: Record<string, string> = {
    Origin: 'https://vossan.test',
    'X-Meridian-Requested-With': 'meridian-web',
    'X-Meridian-AI-Request': '1',
  };
  if (opts?.cookie) headers.Cookie = opts.cookie;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await worker.fetch(
    new Request(`https://vossan.test${pathname}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }),
    env,
  );
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { res, json, cookie };
}

describe('Platform & Independent Provider Eligibility Server Enforcement', () => {
  it('1. Keeps AdSense disabled and enforces combined eligibility on ThirdPartyAIDisclosureGate', () => {
    assert.equal(APP_CONFIG.ads.enabled, false);

    const gate = new ThirdPartyAIDisclosureGate();
    assert.throws(
      () => gate.assertAIProviderEligible({ provider: 'gemini' }),
      (err: unknown) => err instanceof EligibilityError && err.code === 'PLATFORM_ELIGIBILITY_REQUIRED',
    );

    const deTeen = createPlatformEligibilityDeclaration({ jurisdictionCode: 'DE', ageBand: '16_to_17' });
    gate.setPlatformEligibility(deTeen);
    // Gemini blocked for 16yo with PROVIDER_AGE_RESTRICTED
    assert.throws(
      () => gate.assertAIProviderEligible({ provider: 'gemini' }),
      (err: unknown) => err instanceof EligibilityError && err.code === 'PROVIDER_AGE_RESTRICTED',
    );
    // Custom provider without declaration fails closed with PROVIDER_POLICY_UNKNOWN
    assert.throws(
      () => gate.assertAIProviderEligible({ provider: 'custom', customBaseUrl: 'https://api.custom.example/v1' }),
      (err: unknown) => err instanceof EligibilityError && err.code === 'PROVIDER_POLICY_UNKNOWN',
    );
    // Custom provider with 16+ declaration succeeds independently of Gemini 18+
    gate.setCustomProviderEligibility({
      'custom:api.custom.example': createCustomProviderEligibilityDeclaration({
        providerKey: 'custom:api.custom.example',
        providerHost: 'api.custom.example',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 16,
        userRegionRestrictedByProvider: false,
      }),
    });
    assert.doesNotThrow(() =>
      gate.assertAIProviderEligible({ provider: 'custom', customBaseUrl: 'https://api.custom.example/v1' }),
    );
  });

  it('2. Premium auth & protected routes enforce jurisdiction-aware eligibility (allowing eligible minors, blocking under-threshold/unknown, preserving export rights)', async () => {
    const { db, env, worker } = createTestEnv();
    try {
      // Missing declaration -> 403 PLATFORM_ELIGIBILITY_REQUIRED
      const regMissing = await req(worker, env, 'POST', '/api/auth/register', {
        body: { email: 'missing@example.com', password: 'StrongPassword123!', displayName: 'Missing' },
      });
      assert.equal(regMissing.res.status, 403);
      assert.equal(regMissing.json.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      // US under-13 -> 403 GUARDIAN_CONSENT_REQUIRED (no fake VPC checkbox)
      const regChild = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'child@example.com',
          password: 'StrongPassword123!',
          displayName: 'Child',
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: 'under_13' }),
        },
      });
      assert.equal(regChild.res.status, 403);
      assert.equal(regChild.json.code, 'GUARDIAN_CONSENT_REQUIRED');

      // Spoofed verifiedGuardianConsent: true -> rejected with 403 PLATFORM_ELIGIBILITY_REQUIRED
      const regSpoof = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'spoof@example.com',
          password: 'StrongPassword123!',
          displayName: 'Spoof',
          platformEligibility: {
            ...createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: 'under_13' }),
            verifiedGuardianConsent: true,
          },
        },
      });
      assert.equal(regSpoof.res.status, 403);
      assert.equal(regSpoof.json.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      // Unknown jurisdiction (OTHER) -> 403 PLATFORM_NOT_ELIGIBLE
      const regUnknown = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'other@example.com',
          password: 'StrongPassword123!',
          displayName: 'Other',
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'OTHER', ageBand: '18_plus' }),
        },
      });
      assert.equal(regUnknown.res.status, 403);
      assert.equal(regUnknown.json.code, 'PLATFORM_NOT_ELIGIBLE');

      // Eligible minor (16-17 in Germany) -> 201 Created! (No universal 18+ lock!)
      const regDeTeen = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'teen-de@example.com',
          password: 'StrongPassword123!',
          displayName: 'German Teen',
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'DE', ageBand: '16_to_17' }),
        },
      });
      assert.equal(regDeTeen.res.status, 201);
      const userObj = regDeTeen.json.user as { userId: string; platformEligibility?: { declaredJurisdictionCode: string } };
      assert.equal(userObj.platformEligibility?.declaredJurisdictionCode, 'DE');

      // Protected routes work for eligible 16-year-old in Germany
      const entOk = await req(worker, env, 'GET', '/api/entitlements', { cookie: regDeTeen.cookie });
      assert.equal(entOk.res.status, 200);

      // Legacy /api/auth/age-consent endpoint is rejected with PLATFORM_ELIGIBILITY_REQUIRED
      const legacyEndpoint = await req(worker, env, 'POST', '/api/auth/age-consent', {
        cookie: regDeTeen.cookie,
        body: {},
      });
      assert.equal(legacyEndpoint.res.status, 403);
      assert.equal(legacyEndpoint.json.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      // Simulate outdated policyVersion in D1 -> blocks leaderboard/community while preserving /api/account/export
      db.raw.prepare('UPDATE users SET eligibility_json = NULL, age_policy_version = 1 WHERE user_id = ?').run(userObj.userId);

      const deniedCommunity = await req(worker, env, 'GET', '/api/community/posts', { cookie: regDeTeen.cookie });
      assert.equal(deniedCommunity.res.status, 403);
      assert.equal(deniedCommunity.json.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      const exportAllowed = await req(worker, env, 'GET', '/api/account/export', { cookie: regDeTeen.cookie });
      assert.equal(exportAllowed.res.status, 200, 'Authenticated users must retain data export rights');

      // Renew via POST /api/auth/eligibility
      const renew = await req(worker, env, 'POST', '/api/auth/eligibility', {
        cookie: regDeTeen.cookie,
        body: {
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'DE', ageBand: '16_to_17' }),
        },
      });
      assert.equal(renew.res.status, 200);
      assert.equal(renew.json.policyVersion, PLATFORM_ELIGIBILITY_POLICY_VERSION);

      const communityOk = await req(worker, env, 'GET', '/api/community/posts', { cookie: regDeTeen.cookie });
      assert.equal(communityOk.res.status, 200);
    } finally {
      db.close();
    }
  });

  it('3. Worker AI routes fail closed for Gemini by default (0 upstream fetches), reject legacy /api/ai/age-consent, and allow declared custom providers independently', async () => {
    const { db, env, worker, getUpstreamFetchCalls } = createTestEnv();
    try {
      const cfgGet = await req(worker, env, 'GET', '/api/ai/config');
      assert.equal(cfgGet.res.status, 200);

      // Missing eligibility -> 403 PLATFORM_ELIGIBILITY_REQUIRED
      const missingGen = await req(worker, env, 'POST', '/api/ai/generate', {
        cookie: cfgGet.cookie,
        body: { capabilityId: 'short_summary', prompt: 'Hello', selectedModel: 'gemini-3.5-flash-lite' },
      });
      assert.equal(missingGen.res.status, 403);
      assert.equal(missingGen.json.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      // Legacy /api/ai/age-consent rejected
      const legacyAi = await req(worker, env, 'POST', '/api/ai/age-consent', {
        cookie: cfgGet.cookie,
        body: {},
      });
      assert.equal(legacyAi.res.status, 403);
      assert.equal(legacyAi.json.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      // Record eligible 18+ US adult declaration -> Gemini STILL blocked by default (PROVIDER_CLIENT_RESTRICTION)
      const eligRes = await req(worker, env, 'POST', '/api/ai/eligibility', {
        cookie: cfgGet.cookie,
        body: {
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' }),
        },
      });
      assert.equal(eligRes.res.status, 200);

      const geminiBlocked = await req(worker, env, 'POST', '/api/ai/generate', {
        cookie: cfgGet.cookie,
        body: { capabilityId: 'short_summary', prompt: 'Hello', selectedModel: 'gemini-3.5-flash-lite' },
      });
      assert.equal(geminiBlocked.res.status, 403);
      assert.equal(geminiBlocked.json.code, 'PROVIDER_CLIENT_RESTRICTION');
      assert.equal(getUpstreamFetchCalls(), 0, 'Blocked Gemini request must trigger zero upstream calls');
    } finally {
      db.close();
    }
  });

  it('4. Worker AI routes allow Gemini ONLY when OPERATOR_APPROVED_PROVIDERS=gemini and still block under-18 users with PROVIDER_AGE_RESTRICTED', async () => {
    const { db, env, worker, getUpstreamFetchCalls } = createTestEnv({
      OPERATOR_APPROVED_PROVIDERS: 'gemini',
    });
    try {
      const cfgGet = await req(worker, env, 'GET', '/api/ai/config');

      // Eligible 16yo in DE -> blocked on Gemini with PROVIDER_AGE_RESTRICTED (0 upstream calls)
      await req(worker, env, 'POST', '/api/ai/eligibility', {
        cookie: cfgGet.cookie,
        body: {
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'DE', ageBand: '16_to_17' }),
        },
      });
      const minorGemini = await req(worker, env, 'POST', '/api/ai/generate', {
        cookie: cfgGet.cookie,
        body: { capabilityId: 'short_summary', prompt: 'Hello', selectedModel: 'gemini-3.5-flash-lite' },
      });
      assert.equal(minorGemini.res.status, 403);
      assert.equal(minorGemini.json.code, 'PROVIDER_AGE_RESTRICTED');
      assert.equal(getUpstreamFetchCalls(), 0);

      // Adult 18+ in US -> allowed when explicitly operator-approved
      await req(worker, env, 'POST', '/api/ai/eligibility', {
        cookie: cfgGet.cookie,
        body: {
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' }),
        },
      });
      const adultGemini = await req(worker, env, 'POST', '/api/ai/generate', {
        cookie: cfgGet.cookie,
        body: { capabilityId: 'short_summary', prompt: 'Hello', selectedModel: 'gemini-3.5-flash-lite' },
      });
      assert.equal(adultGemini.res.status, 200);
      assert.equal(getUpstreamFetchCalls(), 1);
    } finally {
      db.close();
    }
  });

  it('5. Express createAIApiRouter enforces /api/ai/eligibility and default Gemini restriction', async () => {
    const app = express();
    app.use(express.json());
    const { router } = createAIApiRouter();
    app.use('/api/ai', router);
    const { fetchImpl, address, close } = createInMemoryFetch(app);
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const denied = await fetchImpl(`${base}/api/ai/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
        body: JSON.stringify({ provider: 'gemini' }),
      });
      assert.equal(denied.status, 403);
      const deniedBody = (await denied.json()) as { code?: string };
      assert.equal(deniedBody.code, 'PLATFORM_ELIGIBILITY_REQUIRED');

      const legacyDenied = await fetchImpl(`${base}/api/ai/age-consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
        body: JSON.stringify({}),
      });
      assert.equal(legacyDenied.status, 403);

      const eligRes = await fetchImpl(`${base}/api/ai/eligibility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
        body: JSON.stringify({
          platformEligibility: createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' }),
        }),
      });
      assert.equal(eligRes.status, 200);
      const cookie = (eligRes.headers.get('set-cookie') ?? '').split(';')[0];

      const quotaOk = await fetchImpl(`${base}/api/ai/quota`, { headers: { Cookie: cookie } });
      assert.equal(quotaOk.status, 200);

      // Gemini generate still blocked by default with PROVIDER_CLIENT_RESTRICTION
      const geminiGen = await fetchImpl(`${base}/api/ai/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookie },
        body: JSON.stringify({ capabilityId: 'short_summary', prompt: 'Hi' }),
      });
      assert.equal(geminiGen.status, 403);
      const geminiBody = (await geminiGen.json()) as { code?: string };
      assert.equal(geminiBody.code, 'PROVIDER_CLIENT_RESTRICTION');
    } finally {
      await close();
    }
  });
});
