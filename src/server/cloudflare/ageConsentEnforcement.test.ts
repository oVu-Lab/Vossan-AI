import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import express from 'express';
import { APP_CONFIG } from '../../config/appConfig';
import {
  AGE_CONFIRMATION_CHECKBOX_TEXT,
  AGE_POLICY_VERSION,
  AgeConfirmationRequiredError,
  assertAgePolicyConsentValid,
  createAgePolicyConsentRecord,
  isValidAgePolicyConsent,
} from '../../domain/permissions';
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
import { UserSyncCoordinatorDO } from './userSyncCoordinatorDO';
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

function createTestEnv() {
  const db = new LocalSqliteD1Database();
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  const limiter: WorkersRateLimitBinding = { async limit() { return { success: true }; } };
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'https://vossan.test',
    SESSION_ENCRYPTION_KEY: 'age-test-encryption-key-32bytes-!!',
    CSRF_SIGNING_SECRET: 'age-test-csrf-secret-32bytes-!!!!!',
    GEMINI_API_KEY: 'AIzaSyFakeAgeTestKey1234567890',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    MERIDIAN_DB: db,
    EDGE_API_RATE_LIMITER: limiter,
    EDGE_AI_RATE_LIMITER: limiter,
    EDGE_AUTH_TEST_RATE_LIMITER: limiter,
  };
  env.SESSION_COORDINATOR = createMockDO((state) => new SessionCoordinatorDO(state, env));
  env.GLOBAL_QUOTA_COORDINATOR = createMockDO((state) => new GlobalQuotaCoordinatorDO(state, env));
  env.USER_SYNC_COORDINATOR = createInMemorySyncCoordinatorNamespace();
  const worker = createMeridianWorkerHandler({
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'ok' }] } }],
          usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3, totalTokenCount: 8 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
  });
  return { db, env, worker };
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

describe('Age Requirement (18+) & Versioned Consent Enforcement', () => {
  it('1. Domain contracts enforce exact checkbox text, versioned records, and default-deny validation', () => {
    assert.equal(AGE_CONFIRMATION_CHECKBOX_TEXT, 'I confirm that I am at least 18 years old.');
    assert.equal(APP_CONFIG.ads.enabled, false);

    assert.equal(isValidAgePolicyConsent(undefined), false);
    assert.equal(isValidAgePolicyConsent(null), false);
    assert.equal(
      isValidAgePolicyConsent({ confirmed18Plus: false, policyVersion: AGE_POLICY_VERSION, acceptedAt: new Date().toISOString() }),
      false,
    );
    assert.equal(
      isValidAgePolicyConsent({ confirmed18Plus: true, policyVersion: AGE_POLICY_VERSION - 1, acceptedAt: new Date().toISOString() }),
      false,
    );
    assert.equal(
      isValidAgePolicyConsent({ confirmed18Plus: true, policyVersion: AGE_POLICY_VERSION, acceptedAt: 'not-a-date' }),
      false,
    );
    assert.throws(() => assertAgePolicyConsentValid(null), AgeConfirmationRequiredError);

    const valid = createAgePolicyConsentRecord('2026-12-01T12:00:00.000Z');
    assert.equal(valid.confirmed18Plus, true);
    assert.equal(valid.policyVersion, AGE_POLICY_VERSION);
    assert.equal(valid.acceptedAt, '2026-12-01T12:00:00.000Z');
    assert.equal(isValidAgePolicyConsent(valid), true);
    assert.equal(isValidAgePolicyConsent(valid, AGE_POLICY_VERSION + 1), false);

    const gate = new ThirdPartyAIDisclosureGate();
    assert.equal(gate.isAgeConfirmed(), false);
    assert.throws(() => gate.assertAgeConfirmed(), AgeConfirmationRequiredError);
    gate.setAgeConsent(valid);
    assert.equal(gate.isAgeConfirmed(), true);
  });

  it('2. Account registration, login, and protected Premium routes enforce 18+ consent and policy version renewal', async () => {
    const { db, env, worker } = createTestEnv();
    try {
      // Missing ageConsent -> 403 AGE_CONFIRMATION_REQUIRED
      const regMissing = await req(worker, env, 'POST', '/api/auth/register', {
        body: { email: 'under18@example.com', password: 'StrongPassword123!', displayName: 'Test' },
      });
      assert.equal(regMissing.res.status, 403);
      assert.equal(regMissing.json.code, 'AGE_CONFIRMATION_REQUIRED');

      // Unchecked ageConsent -> 403 AGE_CONFIRMATION_REQUIRED
      const regUnchecked = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'under18@example.com',
          password: 'StrongPassword123!',
          displayName: 'Test',
          ageConsent: { confirmed18Plus: false, policyVersion: AGE_POLICY_VERSION, acceptedAt: new Date().toISOString() },
        },
      });
      assert.equal(regUnchecked.res.status, 403);
      assert.equal(regUnchecked.json.code, 'AGE_CONFIRMATION_REQUIRED');

      // Outdated policyVersion -> 403 AGE_CONFIRMATION_REQUIRED
      const regStale = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'under18@example.com',
          password: 'StrongPassword123!',
          displayName: 'Test',
          ageConsent: { confirmed18Plus: true, policyVersion: AGE_POLICY_VERSION - 1, acceptedAt: new Date().toISOString() },
        },
      });
      assert.equal(regStale.res.status, 403);
      assert.equal(regStale.json.code, 'AGE_CONFIRMATION_REQUIRED');

      // Valid ageConsent -> 201 and stored in D1
      const consent = createAgePolicyConsentRecord('2026-12-01T10:00:00.000Z');
      const regOk = await req(worker, env, 'POST', '/api/auth/register', {
        body: {
          email: 'adult@example.com',
          password: 'StrongPassword123!',
          displayName: 'Adult User',
          ageConsent: consent,
        },
      });
      assert.equal(regOk.res.status, 201);
      const userObj = regOk.json.user as { userId: string; ageConfirmed18Plus?: boolean; agePolicyVersion?: number };
      assert.equal(userObj.ageConfirmed18Plus, true);
      assert.equal(userObj.agePolicyVersion, AGE_POLICY_VERSION);

      // Simulate policy version bump / outdated consent on existing user in D1
      db.raw.prepare('UPDATE users SET age_policy_version = 0 WHERE user_id = ?').run(userObj.userId);

      // Existing session is denied on protected routes until re-confirmed
      for (const [method, path] of [
        ['GET', '/api/entitlements'],
        ['GET', '/api/leaderboard'],
        ['GET', '/api/community/posts'],
      ] as const) {
        const denied = await req(worker, env, method, path, { cookie: regOk.cookie });
        assert.equal(denied.res.status, 403, `${method} ${path} must deny outdated policyVersion`);
        assert.equal(denied.json.code, 'AGE_CONFIRMATION_REQUIRED');
      }

      // Login without renewed ageConsent is denied when stored policyVersion is outdated
      const loginDenied = await req(worker, env, 'POST', '/api/auth/login', {
        body: { email: 'adult@example.com', password: 'StrongPassword123!' },
      });
      assert.equal(loginDenied.res.status, 403);
      assert.equal(loginDenied.json.code, 'AGE_CONFIRMATION_REQUIRED');

      // Renew consent via POST /api/auth/age-consent
      const renew = await req(worker, env, 'POST', '/api/auth/age-consent', {
        cookie: regOk.cookie,
        body: { ageConsent: createAgePolicyConsentRecord() },
      });
      assert.equal(renew.res.status, 200);
      assert.equal(renew.json.agePolicyVersion, AGE_POLICY_VERSION);

      // Protected route now succeeds
      const entOk = await req(worker, env, 'GET', '/api/entitlements', { cookie: regOk.cookie });
      assert.equal(entOk.res.status, 200);
    } finally {
      db.close();
    }
  });

  it('3. Worker AI routes default-deny without 18+ consent and allow after /api/ai/age-consent', async () => {
    const { db, env, worker } = createTestEnv();
    try {
      const cfgGet = await req(worker, env, 'GET', '/api/ai/config');
      assert.equal(cfgGet.res.status, 200);
      assert.equal(cfgGet.json.ageConsentValid, false);

      const deniedGen = await req(worker, env, 'POST', '/api/ai/generate', {
        cookie: cfgGet.cookie,
        body: { capabilityId: 'short_summary', prompt: 'Hello', selectedModel: 'gemini-3.5-flash-lite' },
      });
      assert.equal(deniedGen.res.status, 403);
      assert.equal(deniedGen.json.code, 'AGE_CONFIRMATION_REQUIRED');

      const deniedCfg = await req(worker, env, 'POST', '/api/ai/config', {
        cookie: cfgGet.cookie,
        body: { provider: 'gemini' },
      });
      assert.equal(deniedCfg.res.status, 403);
      assert.equal(deniedCfg.json.code, 'AGE_CONFIRMATION_REQUIRED');

      const consentRes = await req(worker, env, 'POST', '/api/ai/age-consent', {
        cookie: cfgGet.cookie,
        body: { ageConsent: createAgePolicyConsentRecord() },
      });
      assert.equal(consentRes.res.status, 200);
      assert.equal(consentRes.json.ageConsentValid, true);

      const allowedGen = await req(worker, env, 'POST', '/api/ai/generate', {
        cookie: cfgGet.cookie,
        body: { capabilityId: 'short_summary', prompt: 'Hello', selectedModel: 'gemini-3.5-flash-lite' },
      });
      assert.equal(allowedGen.res.status, 200);
    } finally {
      db.close();
    }
  });

  it('4. Express AI router default-denies protected endpoints without 18+ consent', async () => {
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
      assert.equal(deniedBody.code, 'AGE_CONFIRMATION_REQUIRED');

      const quotaDenied = await fetchImpl(`${base}/api/ai/quota`);
      assert.equal(quotaDenied.status, 403);

      const consentRes = await fetchImpl(`${base}/api/ai/age-consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
        body: JSON.stringify({ ageConsent: createAgePolicyConsentRecord() }),
      });
      assert.equal(consentRes.status, 200);
      const cookie = (consentRes.headers.get('set-cookie') ?? '').split(';')[0];

      const quotaOk = await fetchImpl(`${base}/api/ai/quota`, { headers: { Cookie: cookie } });
      assert.equal(quotaOk.status, 200);
    } finally {
      await close();
    }
  });
});
