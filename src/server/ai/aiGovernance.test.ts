import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  GEMINI_MODEL_POOL,
  resolveGeminiModelPoolRuntime,
} from '../../config/aiGovernanceConfig';
import { validateGeminiApiKeyFormat } from '../../domain/aiContracts';
import { GeminiApiKeySchema } from '../../domain/schemas';
import {
  classifyTaskComplexity,
  estimateInputTokens,
  selectGeminiModelWeighted,
} from '../../domain/aiRouting';
import {
  buildProviderIdentityKey,
  getThirdPartyDisclosureCopy,
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  resolveDisclosurePurposeForCapability,
  revokeDisclosureConsent,
  ThirdPartyDisclosureRequiredError,
} from '../../domain/permissions';
import {
  createProviderEligibilityDeclaration,
  type ProviderEligibilityRule,
} from '../../domain/eligibility';
import { getBrowserPermissionExplainer } from '../../domain/permissions';
import { ThirdPartyAIDisclosureGate } from '../../application/aiDisclosureGate';
import { DirectBrowserAIProvider } from '../../infrastructure/ai/directBrowserAIProvider';
import { HttpGeminiProvider } from '../../infrastructure/ai/httpGeminiProvider';
import {
  CustomProviderLimiter,
  GeminiQuotaManager,
  computeBackoffWithJitter,
  getNextPacificMidnightMs,
  getPacificDateKey,
} from './quotaManager';
import {
  assertSafeCustomBaseUrl,
  buildCustomProviderEndpoint,
  validateCustomBaseUrlSyntax,
} from './urlValidator';
import {
  ServerCredentialVault,
  redactSecrets,
} from './credentialVault';

const TEST_GEMINI_DECLARATION = createProviderEligibilityDeclaration({
  providerKey: 'gemini:google',
  providerHost: 'generativelanguage.googleapis.com',
  providerMinimumAgeKnown: true,
  providerMinimumAge: 18,
  verifiedByVossan: true,
});

const TEST_CUSTOM_DECLARATION = createProviderEligibilityDeclaration({
  providerKey: 'custom:api.example.com',
  providerHost: 'api.example.com',
  providerMinimumAgeKnown: true,
  providerMinimumAge: 13,
});

const TEST_CUSTOM_RULE: ProviderEligibilityRule = {
  providerId: 'custom',
  displayName: 'api.example.com',
  minimumAge: 13,
  supportedRegions: 'user_declared',
  restrictedRegions: [],
  requiresAdultAccount: false,
  requiresGuardianConsent: false,
  audienceRestrictions: [],
  usagePurposeRestrictions: [],
  accountRequirements: [],
  clientApplicationRestrictions: [],
  eligibilityStatus: 'verified',
  restrictionReason: null,
  policyVersion: 2,
  officialTermsUrl: 'https://api.example.com/terms',
  lastReviewedAt: '2026-12-02',
  reviewNotes: 'Synthetic test provider.',
};

function testProviderEligibility() {
  return {
    'gemini:google': TEST_GEMINI_DECLARATION,
    'custom:api.example.com': TEST_CUSTOM_DECLARATION,
  };
}
import { createAIApiRouter } from '../../../server';
import { createInMemoryFetch } from './testHttpBoundary';

/* -------------------------------------------------------------------------- */
/* 1. Multi-Generation Task Classification & Domain Routing Tests             */
/* -------------------------------------------------------------------------- */

test('task complexity classification separates Light, Standard, and Complex capabilities cleanly', () => {
  assert.equal(classifyTaskComplexity('short_summary').complexity, 'light');
  assert.equal(classifyTaskComplexity('habit_feedback').complexity, 'light');
  assert.equal(classifyTaskComplexity('social_roleplay_turn').complexity, 'light');

  assert.equal(classifyTaskComplexity('daily_plan_generator').complexity, 'standard');
  assert.equal(classifyTaskComplexity('goal_breakdown').complexity, 'standard');
  assert.equal(classifyTaskComplexity('workout_recommendation').complexity, 'standard');
  assert.equal(classifyTaskComplexity('food_photo_analysis').complexity, 'standard');
  assert.equal(classifyTaskComplexity('personal_coach_chat').complexity, 'standard');

  const complex = classifyTaskComplexity('weekly_progress_review');
  assert.equal(complex.complexity, 'complex');
  assert.equal(complex.allowLiteFallback, false);
});

test('selectGeminiModelWeighted never downgrades Complex tasks to Flash Lite even when Lite has full capacity', () => {
  const now = Date.UTC(2026, 6, 15, 18, 0, 0);
  const pool = resolveGeminiModelPoolRuntime({});

  // Exhaust all Flash models
  const states: Record<string, ReturnType<typeof Object>> = {};
  for (const m of pool) {
    if (m.modelClass === 'flash') {
      states[m.id] = {
        modelId: m.id,
        requestTimestamps: [],
        tokenReservations: [],
        pacificDateKey: getPacificDateKey(now),
        dailyRequests: m.rpdCap,
        dailyEstimatedInputTokens: 0,
        dailyActualInputTokens: 0,
        dailyOutputTokens: 0,
        cooldownUntilMs: 0,
        dailyExhaustedDateKey: getPacificDateKey(now),
        rejectedRequests: 0,
        health: {
          successCount: 0,
          authErrors: 0,
          notFoundErrors: 0,
          rateLimitErrors: 0,
          serverErrors: 0,
          consecutiveFailures: 0,
          disabledUntilMs: 0,
          lastLatencyMs: 0,
          avgLatencyMs: 0,
          lastUsedAtMs: 0,
          recentOutcomes: [],
        },
        updatedAtMs: now,
      };
    }
  }

  const complexDecision = selectGeminiModelWeighted({
    capabilityId: 'weekly_progress_review',
    estimatedInputTokens: 500,
    pool,
    states: states as never,
    nowMs: now,
  });
  assert.equal(complexDecision.allowed, false);
  assert.equal(complexDecision.downgradeRefused, true);
  assert.equal(complexDecision.code, 'QUOTA_EXHAUSTED');

  // Standard task can still use capable 3.x Flash Lite models while Flash is exhausted
  const standardDecision = selectGeminiModelWeighted({
    capabilityId: 'daily_plan_generator',
    estimatedInputTokens: 500,
    pool,
    states: states as never,
    nowMs: now,
  });
  assert.equal(standardDecision.allowed, true);
  assert.ok(
    standardDecision.selectedModelId === 'gemini-3.5-flash-lite' ||
      standardDecision.selectedModelId === 'gemini-3.1-flash-lite',
  );
  assert.equal(standardDecision.routedViaFallback, true);
});

test('estimateInputTokens conservatively scales with text length and images', () => {
  const small = estimateInputTokens({ prompt: 'Hello' });
  const large = estimateInputTokens({
    systemInstruction: 'x'.repeat(4000),
    prompt: 'y'.repeat(4000),
    image: {
      mimeType: 'image/jpeg',
      base64Data: 'A'.repeat(160_000),
    },
  });
  assert.ok(small >= 48);
  assert.ok(large > small + 2000);
});

/* -------------------------------------------------------------------------- */
/* 2. Server Final Safety Boundary & Per-Model Quota Enforcement Tests        */
/* -------------------------------------------------------------------------- */

test('server GeminiQuotaManager enforces model allowlist, rejects disabled preview & unknown models, and never overrides valid client choice', () => {
  const now = Date.UTC(2026, 6, 15, 18, 0, 0);
  const qm = new GeminiQuotaManager({ env: {}, now: () => now });

  // Rejects unknown / deprecated model IDs
  const deprecated = qm.validateAndReserveModel({
    modelId: 'gemini-1.5-flash',
    estimatedInputTokens: 200,
  });
  assert.equal(deprecated.ok, false);
  assert.equal(deprecated.code, 'MODEL_UNAVAILABLE');

  // Rejects unverified preview model disabled by default
  const preview = qm.validateAndReserveModel({
    modelId: 'gemini-3-flash-preview',
    estimatedInputTokens: 200,
  });
  assert.equal(preview.ok, false);
  assert.equal(preview.code, 'MODEL_UNAVAILABLE');

  // Accepts a valid client-selected model and preserves exact model ID (zero silent override)
  const valid = qm.validateAndReserveModel({
    modelId: 'gemini-3.6-flash',
    estimatedInputTokens: 500,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.lease?.modelId, 'gemini-3.6-flash');

  // Preview model becomes allowlisted cleanly via env override
  const qmPreview = new GeminiQuotaManager({
    env: { MERIDIAN_GEMINI_ENABLE_MODELS: 'gemini-3-flash-preview' },
    now: () => now,
  });
  const allowedPreview = qmPreview.validateAndReserveModel({
    modelId: 'gemini-3-flash-preview',
    estimatedInputTokens: 200,
  });
  assert.equal(allowedPreview.ok, true);
  assert.equal(allowedPreview.lease?.modelId, 'gemini-3-flash-preview');
});

test('server GeminiQuotaManager enforces independent per-model RPM, TPM reconciliation, and Pacific Time RPD reset', () => {
  let now = Date.UTC(2026, 6, 16, 6, 55, 0); // 2026-07-15 23:55:00 PDT
  assert.equal(getPacificDateKey(now), '2026-07-15');

  const summerBeforeMidnight = Date.UTC(2026, 6, 16, 6, 59, 30);
  const untilReset = getNextPacificMidnightMs(summerBeforeMidnight) - summerBeforeMidnight;
  assert.ok(untilReset >= 20_000 && untilReset <= 40_000);

  // Winter PST (UTC-8) verification
  const winterTs = Date.UTC(2026, 11, 11, 7, 59, 30);
  assert.equal(getPacificDateKey(winterTs), '2026-12-10');
  assert.equal(getPacificDateKey(winterTs + 40_000), '2026-12-11');

  const qm = new GeminiQuotaManager({
    env: { MERIDIAN_GEMINI_3_8_FLASH_RPD_CAP: '5' },
    now: () => now,
  });

  // Exhaust 3.8 Flash RPM (cap 4) -> 5th fails for 3.8 Flash, while 3.6 Flash stays 100% available
  for (let i = 0; i < 4; i++) {
    const r = qm.validateAndReserveModel({ modelId: 'gemini-3.8-flash', estimatedInputTokens: 1_000 });
    assert.equal(r.ok, true);
  }
  const fifth38 = qm.validateAndReserveModel({ modelId: 'gemini-3.8-flash', estimatedInputTokens: 1_000 });
  assert.equal(fifth38.ok, false);
  assert.equal(fifth38.code, 'RATE_LIMITED');

  const sibling36 = qm.validateAndReserveModel({ modelId: 'gemini-3.6-flash', estimatedInputTokens: 1_000 });
  assert.equal(sibling36.ok, true);

  // TPM pre-dispatch reservation & reconciliation on 3.5 Flash Lite
  const tpm1 = qm.validateAndReserveModel({ modelId: 'gemini-3.5-flash-lite', estimatedInputTokens: 160_000 });
  assert.equal(tpm1.ok, true);
  const tpmBlocked = qm.validateAndReserveModel({ modelId: 'gemini-3.5-flash-lite', estimatedInputTokens: 60_000 });
  assert.equal(tpmBlocked.ok, false);
  assert.equal(tpmBlocked.code, 'RATE_LIMITED');

  tpm1.lease?.reconcile({ promptTokens: 15_000, completionTokens: 400 }, 350);
  const tpmAfterReconcile = qm.validateAndReserveModel({ modelId: 'gemini-3.5-flash-lite', estimatedInputTokens: 60_000 });
  assert.equal(tpmAfterReconcile.ok, true);

  // Advance 61s -> 3.8 Flash gets its 5th (last RPD) call, then hits RPD cap
  now += 61_000;
  assert.equal(qm.validateAndReserveModel({ modelId: 'gemini-3.8-flash', estimatedInputTokens: 500 }).ok, true);
  const rpdBlocked = qm.validateAndReserveModel({ modelId: 'gemini-3.8-flash', estimatedInputTokens: 500 });
  assert.equal(rpdBlocked.ok, false);
  assert.equal(rpdBlocked.code, 'QUOTA_EXHAUSTED');

  // Cross midnight Pacific Time -> RPD resets cleanly!
  now += 5 * 60_000;
  assert.equal(getPacificDateKey(now), '2026-07-16');
  const afterMidnight = qm.validateAndReserveModel({ modelId: 'gemini-3.8-flash', estimatedInputTokens: 500 });
  assert.equal(afterMidnight.ok, true);
});

test('server GeminiQuotaManager tracks per-model 429 cooldowns, backoff jitter, and full multi-model snapshot', () => {
  let now = Date.UTC(2026, 6, 15, 21, 0, 0);
  const qm = new GeminiQuotaManager({ env: {}, now: () => now });

  const b0 = computeBackoffWithJitter(0, undefined, () => 0.5);
  const b1 = computeBackoffWithJitter(1, undefined, () => 0.5);
  assert.ok(b1 > b0);
  const headerBackoff = computeBackoffWithJitter(0, 8_000, () => 0.5);
  assert.ok(headerBackoff >= 8_000 && headerBackoff <= 9_000);

  const rl = qm.recordUpstreamRateLimit('gemini-3.5-flash-lite', { retryAfterMs: 10_000 });
  assert.equal(rl.cooldownMs, 10_000);

  now += 5_000;
  assert.equal(
    qm.validateAndReserveModel({ modelId: 'gemini-3.5-flash-lite', estimatedInputTokens: 100 }).ok,
    false,
  );
  // Sibling 3.1 Flash Lite is completely unaffected
  assert.equal(
    qm.validateAndReserveModel({ modelId: 'gemini-3.1-flash-lite', estimatedInputTokens: 100 }).ok,
    true,
  );

  // Full snapshot exposes all 7 models in pool
  const snap = qm.getQuotaSnapshot('gemini');
  assert.equal(Object.keys(snap.models).length, GEMINI_MODEL_POOL.length);
  assert.equal(snap.models['gemini-3-flash-preview'].enabled, false);
  assert.equal(snap.models['gemini-3.5-flash-lite'].cooldownActive, true);
  assert.equal(snap.models['gemini-3.1-flash-lite'].rpmUsed, 1);
});

test('CustomProviderLimiter is independent from Gemini multi-model quota caps', () => {
  const now = Date.UTC(2026, 6, 15, 22, 0, 0);
  const customLimiter = new CustomProviderLimiter({ maxConcurrent: 2, now: () => now });
  const geminiQuota = new GeminiQuotaManager({ env: {}, now: () => now });

  const slot1 = customLimiter.tryAcquire('api.example-llm.com');
  const slot2 = customLimiter.tryAcquire('api.example-llm.com');
  const slot3 = customLimiter.tryAcquire('api.example-llm.com');
  assert.equal(slot1.ok, true);
  assert.equal(slot2.ok, true);
  assert.equal(slot3.ok, false);

  slot1.release?.();
  const slot4 = customLimiter.tryAcquire('api.example-llm.com');
  assert.equal(slot4.ok, true);
  slot2.release?.();
  slot4.release?.();

  const status = geminiQuota.getQuotaSnapshot('custom');
  for (const metrics of Object.values(status.models)) {
    assert.equal(metrics.rpmUsed, 0);
    assert.equal(metrics.rpdUsed, 0);
  }
});

/* -------------------------------------------------------------------------- */
/* 3. URL Safety, Credential Vault & Express API Route Security Tests         */
/* -------------------------------------------------------------------------- */

test('validateCustomBaseUrlSyntax and assertSafeCustomBaseUrl reject unsafe, non-HTTPS, and internal endpoints', async () => {
  const unsafeUrls = [
    'http://api.provider.example/v1',
    'https://localhost:8080/v1',
    'https://127.0.0.1/v1',
    'https://10.0.0.5/v1',
    'https://172.16.0.1/v1',
    'https://192.168.1.10/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/v1',
    'https://[::ffff:127.0.0.1]/v1',
    'https://user:pass@api.example.com/v1',
    'https://service.internal/v1',
    'javascript:alert(1)',
    'not-a-url',
  ];

  for (const bad of unsafeUrls) {
    const res = validateCustomBaseUrlSyntax(bad);
    assert.equal(res.valid, false, `Expected "${bad}" to be rejected`);
  }

  const good = validateCustomBaseUrlSyntax('https://openrouter.ai/api/v1/');
  assert.equal(good.valid, true);
  assert.equal(good.normalizedBaseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(
    buildCustomProviderEndpoint(good.normalizedBaseUrl!, '/models'),
    'https://openrouter.ai/api/v1/models',
  );

  await assert.rejects(
    () =>
      assertSafeCustomBaseUrl('https://rebind.example.com/v1', async () => [
        { address: '10.1.2.3', family: 4 },
      ]),
    /private or internal/i,
  );

  const dnsAllowed = await assertSafeCustomBaseUrl('https://public-llm.example.com/v1', async () => [
    { address: '93.184.216.34', family: 4 },
  ]);
  assert.equal(dnsAllowed.normalizedBaseUrl, 'https://public-llm.example.com/v1');
  assert.equal(dnsAllowed.hostname, 'public-llm.example.com');
});

test('ServerCredentialVault never exposes plaintext keys and redactSecrets strips AIza, AQ, and custom credentials', () => {
  const vault = new ServerCredentialVault();
  const fakeLegacyKey = 'AIzaSyTestSecretKey1234567890abcdef';
  const fakeAqKey = 'AQ.Ab8RN6TestSecretKey9876543210xyz';
  const fakeCustomKey = 'sk-proj-superSecretToken987654321';

  const state = vault.updateSession('a'.repeat(64), {
    provider: 'custom',
    geminiApiKey: fakeAqKey,
    customApiKey: fakeCustomKey,
    customBaseUrl: 'https://api.example.com/v1',
    customModel: 'llama-3.3',
  });

  const snap = vault.toSafeSnapshot(state, {});
  const serialized = JSON.stringify(snap);
  assert.equal(snap.gemini.hasUserKey, true);
  assert.equal(snap.custom.hasApiKey, true);
  assert.ok(!serialized.includes('AQ.'));
  assert.ok(!serialized.includes('AIza'));
  assert.ok(!serialized.includes('sk-proj'));

  const rawError = `Upstream auth failed for Bearer ${fakeCustomKey}, legacy=${fakeLegacyKey}, and new=${fakeAqKey}`;
  const scrubbed = redactSecrets(rawError);
  assert.ok(!scrubbed.includes(fakeLegacyKey));
  assert.ok(!scrubbed.includes(fakeAqKey));
  assert.ok(!scrubbed.includes(fakeCustomKey));
  assert.ok(scrubbed.includes('[REDACTED'));
});

test('Express /api/ai routes enforce CSRF, HttpOnly cookies, secret isolation, and server-side model allowlist rejection', async () => {
  const app = express();
  app.use(express.json());
  const { router } = createAIApiRouter({ operatorApprovedProviders: { gemini: true } });
  app.use('/api/ai', router);

  const { fetchImpl: rawFetch, address: addr, close: closeServer } = createInMemoryFetch(app);
  const base = `http://127.0.0.1:${addr.port}`;
  let consentedCookie = '';
  const localFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    const headers = new Headers(init?.headers);
    let createdConsentCookie = '';
    if (!consentedCookie && headers.get('X-Meridian-AI-Request') === '1' && !reqUrl.endsWith('/eligibility')) {
      const consentRes = await rawFetch(`${base}/api/ai/eligibility`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          ...(headers.get('Cookie') ? { Cookie: headers.get('Cookie')! } : {}),
        },
        body: JSON.stringify({
          providerDeclaration: TEST_GEMINI_DECLARATION,
        }),
      });
      createdConsentCookie = consentRes.headers.get('set-cookie') ?? '';
      consentedCookie = createdConsentCookie.split(';')[0] ?? '';
    }
    if (consentedCookie && !headers.get('Cookie')) {
      headers.set('Cookie', consentedCookie);
    }
    const res = await rawFetch(input, { ...init, headers });
    if (createdConsentCookie && !res.headers.has('set-cookie')) {
      const nextHeaders = new Headers(res.headers);
      nextHeaders.set('set-cookie', createdConsentCookie);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: nextHeaders,
      });
    }
    return res;
  };

  try {
    // 1. CSRF rejection
    const csrfRes = await localFetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: 'AIzaSyFakeKey1234567890' }),
    });
    assert.equal(csrfRes.status, 403);

    // 2. Saving key sets HttpOnly cookie & never echoes key
    const secretKey = 'AIzaSyVeryPrivateUserKey1234567890';
    const saveRes = await localFetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Meridian-AI-Request': '1',
      },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: secretKey }),
    });
    assert.equal(saveRes.status, 200);
    const setCookie = saveRes.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /meridian_ai_sid=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.equal(saveRes.headers.get('cache-control'), 'no-store');

    const saveText = await saveRes.text();
    assert.ok(!saveText.includes(secretKey));
    const cookieHeader = setCookie.split(';')[0];

    // 3. Unauthorized/disabled model ID sent to /api/ai/generate is rejected cleanly with 404 MODEL_UNAVAILABLE
    const badModelRes = await localFetch(`${base}/api/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Meridian-AI-Request': '1',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        capabilityId: 'short_summary',
        prompt: 'hello',
        selectedModel: 'gemini-3-flash-preview',
      }),
    });
    assert.equal(badModelRes.status, 404);
    const badModelJson = await badModelRes.json();
    assert.equal(badModelJson.code, 'MODEL_UNAVAILABLE');

    // 4. /api/ai/quota exposes all 7 configured models
    const quotaRes = await localFetch(`${base}/api/ai/quota`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(quotaRes.status, 200);
    const quotaJson = await quotaRes.json();
    assert.equal(Object.keys(quotaJson.models).length, GEMINI_MODEL_POOL.length);
    assert.equal(quotaJson.models['gemini-3-flash-preview'].enabled, false);

    // 5. Invalid custom provider URL rejected with 400 INVALID_ENDPOINT
    const badUrlRes = await localFetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Meridian-AI-Request': '1',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        provider: 'custom',
        customBaseUrl: 'http://127.0.0.1:11434/v1',
      }),
    });
    assert.equal(badUrlRes.status, 400);
    const badJson = await badUrlRes.json();
    assert.equal(badJson.code, 'INVALID_ENDPOINT');

    // 6. Clearing key succeeds
    const clearRes = await localFetch(`${base}/api/ai/config/key?provider=gemini`, {
      method: 'DELETE',
      headers: {
        'X-Meridian-AI-Request': '1',
        Cookie: cookieHeader,
      },
    });
    assert.equal(clearRes.status, 200);
    const clearJson = await clearRes.json();
    assert.equal(clearJson.gemini.hasUserKey, false);
  } finally {
    await closeServer();
  }
});

/* -------------------------------------------------------------------------- */
/* 4. Just-In-Time Permissions & Provider-Scoped Disclosure Tests             */
/* -------------------------------------------------------------------------- */

test('third-party AI disclosure consent is remembered per provider and purpose, and re-prompts on provider switch', () => {
  const gemini = { provider: 'gemini' as const };
  const customA = { provider: 'custom' as const, customBaseUrl: 'https://openrouter.ai/api/v1' };
  const customB = { provider: 'custom' as const, customBaseUrl: 'https://api.together.xyz/v1' };

  assert.equal(buildProviderIdentityKey(gemini), 'gemini:google');
  assert.equal(buildProviderIdentityKey(customA), 'custom:openrouter.ai');
  assert.equal(buildProviderIdentityKey(customB), 'custom:api.together.xyz');

  assert.equal(hasValidDisclosureConsent(undefined, gemini, 'image_analysis'), false);
  const afterGemini = recordDisclosureConsent(undefined, gemini, 'image_analysis', '2026-11-27T12:00:00Z');
  assert.equal(hasValidDisclosureConsent(afterGemini, gemini, 'image_analysis'), true);
  assert.equal(hasValidDisclosureConsent(afterGemini, gemini, 'audio_analysis'), false);
  assert.equal(hasValidDisclosureConsent(afterGemini, customA, 'image_analysis'), false);

  const afterCustomA = recordDisclosureConsent(afterGemini, customA, 'image_analysis', '2026-11-27T12:05:00Z');
  assert.equal(hasValidDisclosureConsent(afterCustomA, customA, 'image_analysis'), true);
  assert.equal(hasValidDisclosureConsent(afterCustomA, customB, 'image_analysis'), false);

  const geminiCopy = getThirdPartyDisclosureCopy(gemini, 'image_analysis');
  assert.match(geminiCopy.body, /Google Gemini/);
  const customCopy = getThirdPartyDisclosureCopy(customA, 'image_analysis');
  assert.match(customCopy.body, /openrouter\.ai/);

  // coach_conversation disclosure covers message content, context, uploads, and remote Google AI processing
  assert.equal(hasValidDisclosureConsent(afterGemini, gemini, 'coach_conversation'), false);
  const coachCopy = getThirdPartyDisclosureCopy(gemini, 'coach_conversation');
  assert.match(coachCopy.body, /message content/i);
  assert.match(coachCopy.body, /goals, habits, or records/i);
  assert.match(coachCopy.body, /Google's AI services/i);
  const audioCopy = getThirdPartyDisclosureCopy(gemini, 'audio_analysis');
  assert.match(audioCopy.body, /Microphone permission alone is not consent/i);
  const microphoneCopy = getBrowserPermissionExplainer('microphone');
  assert.match(microphoneCopy.body, /browser or operating system/i);
  assert.match(microphoneCopy.body, /not consent to send the resulting text/i);
  const afterCoach = recordDisclosureConsent(afterGemini, gemini, 'coach_conversation', '2026-11-27T12:10:00Z');
  assert.equal(hasValidDisclosureConsent(afterCoach, gemini, 'coach_conversation'), true);
  assert.equal(hasValidDisclosureConsent(afterCoach, customA, 'coach_conversation'), false);
});

test('transmission-boundary disclosure gate blocks missing/revoked consent before any provider network request', async () => {
  const gate = new ThirdPartyAIDisclosureGate(
    undefined,
    testProviderEligibility(),
    {
      operatorApprovedProviders: { gemini: true },
      verifiedProviderRules: { 'custom:api.example.com': TEST_CUSTOM_RULE },
    },
  );
  const storageMap = new Map<string, string>();
  const storage = {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storageMap.set(k, v);
    },
    removeItem: (k: string) => {
      storageMap.delete(k);
    },
  };
  let fetchCalls = 0;
  const provider = new DirectBrowserAIProvider({
    storage,
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
    disclosureGate: gate,
  });

  await provider.saveConfig({ provider: 'gemini', geminiApiKey: 'AIzaSyTestKey1234567890' });

  await assert.rejects(
    () =>
      provider.generate({
        capabilityId: 'daily_affirmation',
        systemInstruction: '',
        prompt: 'Summarize my day',
      }),
    (err: unknown) => err instanceof ThirdPartyDisclosureRequiredError,
  );
  assert.equal(fetchCalls, 0, 'no provider request may occur before disclosure consent');

  const records = recordDisclosureConsent(undefined, { provider: 'gemini' }, 'coach_conversation');
  gate.setConsentRecords(records);
  assert.equal(gate.isAllowed({ provider: 'gemini' }, 'coach_conversation'), true);

  // Revocation is immediate at the transmission boundary.
  gate.setConsentRecords(revokeDisclosureConsent(records, { provider: 'gemini' }, 'coach_conversation'));
  await assert.rejects(
    () =>
      provider.generate({
        capabilityId: 'daily_affirmation',
        systemInstruction: '',
        prompt: 'Summarize my day',
      }),
    (err: unknown) => err instanceof ThirdPartyDisclosureRequiredError,
  );
  assert.equal(fetchCalls, 0, 'revoked consent must block the next transmission');

  // Image capabilities map to image_analysis, not coach_conversation.
  assert.equal(resolveDisclosurePurposeForCapability('food_photo_analysis'), 'image_analysis');
  assert.equal(resolveDisclosurePurposeForCapability('outfit_feedback'), 'image_analysis');
  assert.equal(resolveDisclosurePurposeForCapability('daily_plan_generator'), 'coach_conversation');

  // Custom provider identity is separate: Gemini consent must not authorize a custom endpoint.
  await provider.saveConfig({
    provider: 'custom',
    customBaseUrl: 'https://api.example.com/v1',
    customApiKey: '{{SECRET_b6zq2m4n}}',
    customModel: 'example-model',
  });
  await assert.rejects(
    () =>
      provider.generate({
        capabilityId: 'daily_affirmation',
        systemInstruction: '',
        prompt: 'Summarize my day',
      }),
    (err: unknown) => err instanceof ThirdPartyDisclosureRequiredError,
  );
  assert.equal(fetchCalls, 0, 'custom provider requests also require provider-scoped disclosure consent');

  // Secondary/public Decision API helper must not bypass the gate.
  await assert.rejects(
    () => provider.evaluateDecisions({} as never),
    (err: unknown) => err instanceof ThirdPartyDisclosureRequiredError,
  );
  assert.equal(fetchCalls, 0, 'Decision API helper must also enforce disclosure before network I/O');
});

test('server-proxy disclosure identity is provider-scoped for custom providers', async () => {
  const gate = new ThirdPartyAIDisclosureGate(
    undefined,
    testProviderEligibility(),
    {
      operatorApprovedProviders: { gemini: true },
      verifiedProviderRules: { 'custom:api.example.com': TEST_CUSTOM_RULE },
    },
  );
  const calls: string[] = [];
  const provider = new HttpGeminiProvider({
    fetchImpl: async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/api/ai/config')) {
        return new Response(
          JSON.stringify({
            provider: 'custom',
            gemini: { hasUserKey: false, hasServerDefaultKey: false, configured: false },
            custom: {
              baseUrl: 'https://api.example.com/v1',
              hasApiKey: true,
              selectedModel: 'example-model',
              discoveredModels: [],
              configured: true,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ text: 'ok', model: 'example-model' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
    disclosureGate: gate,
  });

  await provider.getConfig();
  gate.setConsentRecords(
    recordDisclosureConsent(undefined, { provider: 'gemini' }, 'coach_conversation'),
  );
  await assert.rejects(
    () =>
      provider.generate({
        capabilityId: 'daily_affirmation',
        systemInstruction: '',
        prompt: 'Summarize my day',
      }),
    (err: unknown) => err instanceof ThirdPartyDisclosureRequiredError,
  );
  assert.equal(calls.some((url) => url.includes('/api/ai/generate')), false);
  assert.equal(
    gate.isAllowed(
      { provider: 'custom', customBaseUrl: 'https://api.example.com/v1' },
      'coach_conversation',
    ),
    false,
  );
});

/* -------------------------------------------------------------------------- */
/* 5. Official Gemini Decisions API (v1beta, gemini-decision-1) Tests         */
/* -------------------------------------------------------------------------- */

import {
  GEMINI_DECISION_API_VERSION,
  GEMINI_DECISION_MODEL_ID,
} from '../../config/aiGovernanceConfig';
import {
  COACH_DECISION_QUESTIONS,
  ServerAIProviderPipeline,
  validateAndNormalizeDecisionResponse,
  type DecisionsClientLike,
} from './providerPipeline';

function createValidMockDecisionsRawResult(overrides: Record<string, unknown> = {}) {
  return {
    answers: {
      intent: {
        type: 'choice',
        choice: 'goal_planning',
        confidence: 0.91,
        probabilities: { goal_planning: 0.91, habit_assistance: 0.06, other: 0.03 },
      },
      complexity: {
        type: 'score',
        score: 1.65,
        confidence: 0.87,
        legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' },
        probabilities: { '0': 0.03, '1': 0.29, '2': 0.68 },
      },
      response_style: {
        type: 'choice',
        choice: 'multi_step_plan',
        confidence: 0.88,
        probabilities: { multi_step_plan: 0.88, structured_explanation: 0.12 },
      },
      capability_tier: {
        type: 'choice',
        choice: 'strong_reasoning',
        confidence: 0.86,
        probabilities: { strong_reasoning: 0.86, flash_preferred: 0.12, lite_sufficient: 0.02 },
      },
      needs_history: { type: 'noul', noul: 0.82, confidence: 0.82 },
      needs_goals_habits: { type: 'noul', noul: 0.95, confidence: 0.95 },
      needs_records: { type: 'noul', noul: 0.71, confidence: 0.71 },
      needs_retrieval: { type: 'noul', noul: 0.24, confidence: 0.76 },
    },
    usageMetadata: { promptTokenCount: 184 },
    ...overrides,
  };
}

test('ServerAIProviderPipeline sends a single batched Decisions API request (choice, score, noul) using gemini-decision-1 and validates responses strictly', async () => {
  const capturedPayloads: Array<Record<string, unknown>> = [];
  const mockDecisionsClient: DecisionsClientLike = {
    decisions: {
      async create(payload) {
        capturedPayloads.push(payload);
        return createValidMockDecisionsRawResult();
      },
    },
  };

  const qm = new GeminiQuotaManager({ env: {} });
  const pipeline = new ServerAIProviderPipeline(qm, new CustomProviderLimiter(), {
    createDecisionsClient: () => mockDecisionsClient,
  });

  const startNs = process.hrtime.bigint();
  const res = await pipeline.classifyCoachMessage({
    session: {
      provider: 'gemini',
      customBaseUrl: '',
      customModel: '',
      discoveredModels: [],
      updatedAt: Date.now(),
    },
    geminiApiKey: 'AIzaSyFakeUnitTestKey123456',
    request: {
      currentMessage: 'Help me restructure my goals into a 3-week milestone plan.',
      compactHistory: [{ role: 'user', summary: 'Want to focus better' }],
      contextOverview: {
        hasGoals: true,
        hasHabits: true,
        hasTasks: true,
        hasReflections: false,
        hasWorkouts: false,
        hasNutrition: false,
        focusAreas: ['Deep Focus'],
      },
    },
  });
  const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;

  assert.equal(GEMINI_DECISION_API_VERSION, 'v1beta');
  assert.equal(capturedPayloads.length, 1, 'Must combine all classification dimensions into ONE Decisions API request');
  assert.equal(capturedPayloads[0].model, GEMINI_DECISION_MODEL_ID);
  assert.deepEqual(
    Object.keys(capturedPayloads[0].questions as Record<string, unknown>).sort(),
    Object.keys(COACH_DECISION_QUESTIONS).sort(),
  );

  assert.equal(res.modelId, 'gemini-decision-1');
  assert.equal(res.intent.category, 'goal_planning');
  assert.equal(res.complexity.level, 'complex');
  assert.equal(res.responseRequirement.style, 'multi_step_plan');
  assert.equal(res.modelCapability.tier, 'strong_reasoning');
  assert.equal(res.contextRequirements.needsGoalsAndHabits.value, true);
  assert.equal(res.contextRequirements.needsAdditionalRetrieval.value, false);
  assert.equal(res.usage.actualInputTokens, 184);
  assert.equal(res.usage.totalOutputTokens, 0);
  assert.ok(elapsedMs >= 0 && elapsedMs < 200);

  // Verify independent Decision 1 quota updated WITHOUT touching generative models
  const snap = qm.getQuotaSnapshot('gemini');
  assert.equal(snap.decisionModel?.rpdUsed, 1);
  assert.equal(snap.decisionModel?.dailyActualInputTokens, 184);
  for (const m of Object.values(snap.models)) {
    assert.equal(m.rpdUsed, 0);
  }

  // Strict validation rejects malformed probability sums, missing answers, and out-of-range scores
  assert.throws(
    () => validateAndNormalizeDecisionResponse({}, 100, 10),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'INVALID_RESPONSE',
  );
  assert.throws(
    () =>
      validateAndNormalizeDecisionResponse(
        createValidMockDecisionsRawResult({
          answers: {
            ...createValidMockDecisionsRawResult().answers,
            intent: {
              type: 'choice',
              choice: 'goal_planning',
              confidence: 0.9,
              probabilities: { goal_planning: 0.4, other: 0.1 }, // sums to 0.5, invalid
            },
          },
        }),
        100,
        10,
      ),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'INVALID_RESPONSE',
  );
});

test('Express POST /api/ai/decision enforces CSRF, validates payloads, handles Decision 1 timeouts (504) & malformed outputs (502), and returns mocked Decisions API results cleanly', async () => {
  let behavior: 'valid' | 'timeout' | 'malformed' = 'valid';

  const app = express();
  app.use(express.json());
  const { router } = createAIApiRouter({
    operatorApprovedProviders: { gemini: true },
    quotaManager: new GeminiQuotaManager({
      env: { MERIDIAN_DECISION_TIMEOUT_MS: '40' },
    }),
    createDecisionsClient: () => ({
      decisions: {
        async create() {
          if (behavior === 'timeout') {
            await new Promise((r) => setTimeout(r, 120));
            return createValidMockDecisionsRawResult();
          }
          if (behavior === 'malformed') {
            return { prompt_feedback: { blocked: true } }; // omitted answers
          }
          return createValidMockDecisionsRawResult();
        },
      },
    }),
  });
  app.use('/api/ai', router);

  const { fetchImpl: rawFetch, address: addr, close: closeServer } = createInMemoryFetch(app);
  const base = `http://127.0.0.1:${addr.port}`;
  let consentedCookie = '';
  const localFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    const headers = new Headers(init?.headers);
    let createdConsentCookie = '';
    if (!consentedCookie && headers.get('X-Meridian-AI-Request') === '1' && !reqUrl.endsWith('/eligibility')) {
      const consentRes = await rawFetch(`${base}/api/ai/eligibility`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          ...(headers.get('Cookie') ? { Cookie: headers.get('Cookie')! } : {}),
        },
        body: JSON.stringify({
          providerDeclaration: TEST_GEMINI_DECLARATION,
        }),
      });
      createdConsentCookie = consentRes.headers.get('set-cookie') ?? '';
      consentedCookie = createdConsentCookie.split(';')[0] ?? '';
    }
    if (consentedCookie && !headers.get('Cookie')) {
      headers.set('Cookie', consentedCookie);
    }
    const res = await rawFetch(input, { ...init, headers });
    if (createdConsentCookie && !res.headers.has('set-cookie')) {
      const nextHeaders = new Headers(res.headers);
      nextHeaders.set('set-cookie', createdConsentCookie);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: nextHeaders,
      });
    }
    return res;
  };

  try {
    // Save session key
    const cfgRes = await localFetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: 'AIzaSyDecisionRouteTest123456' }),
    });
    const cookie = (cfgRes.headers.get('set-cookie') ?? '').split(';')[0];

    // 1. Valid Decision 1 request
    const t0 = performance.now();
    const okRes = await localFetch(`${base}/api/ai/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookie },
      body: JSON.stringify({
        currentMessage: 'Plan my weekly milestones',
        compactHistory: [],
        contextOverview: {
          hasGoals: true,
          hasHabits: true,
          hasTasks: false,
          hasReflections: false,
          hasWorkouts: false,
          hasNutrition: false,
          focusAreas: ['Deep Focus'],
        },
      }),
    });
    const routeRoundtripMs = performance.now() - t0;
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.modelId, 'gemini-decision-1');
    assert.equal(okJson.intent.category, 'goal_planning');
    assert.ok(routeRoundtripMs >= 0);

    // 2. Malformed upstream Decisions API response -> 502 INVALID_RESPONSE (never fabricated!)
    behavior = 'malformed';
    const malRes = await localFetch(`${base}/api/ai/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookie },
      body: JSON.stringify({ currentMessage: 'Test malformed' }),
    });
    assert.equal(malRes.status, 502);
    const malJson = await malRes.json();
    assert.equal(malJson.code, 'INVALID_RESPONSE');

    // 3. Timeout -> 504 TIMEOUT
    behavior = 'timeout';
    const toRes = await localFetch(`${base}/api/ai/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookie },
      body: JSON.stringify({ currentMessage: 'Test timeout' }),
    });
    assert.equal(toRes.status, 504);
    const toJson = await toRes.json();
    assert.equal(toJson.code, 'TIMEOUT');

    // 4. Empty message -> 400 INVALID_INPUT
    const badInputRes = await localFetch(`${base}/api/ai/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookie },
      body: JSON.stringify({ currentMessage: '   ' }),
    });
    assert.equal(badInputRes.status, 400);

    // 5. /api/ai/quota includes independent decisionModel telemetry while keeping models strictly generative
    const quotaRes = await localFetch(`${base}/api/ai/quota`, { headers: { Cookie: cookie } });
    assert.equal(quotaRes.status, 200);
    const quotaJson = await quotaRes.json();
    assert.equal(Object.keys(quotaJson.models).length, GEMINI_MODEL_POOL.length);
    assert.equal(quotaJson.decisionModel.modelId, 'gemini-decision-1');
    assert.ok(quotaJson.decisionModel.rpdUsed >= 1);
  } finally {
    await closeServer();
  }
});

/* -------------------------------------------------------------------------- */
/* 6. SSE Streaming Lifecycle, Timeout, Cancellation & HttpGeminiProvider     */
/* -------------------------------------------------------------------------- */

import { type AIStreamDiagnosticEvent } from '../../../server';
import { AIError } from '../../domain/aiContracts';

function parseSseFrames(raw: string): Array<Record<string, unknown>> {
  return raw
    .split(/\r?\n\r?\n/)
    .map((frame) => frame.trim())
    .filter(Boolean)
    .map((frame) => {
      const dataLine = frame
        .split(/\r?\n/)
        .find((line) => line.startsWith('data:'));
      if (!dataLine) return null;
      return JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>;
    })
    .filter((item): item is Record<string, unknown> => item !== null);
}

test('Express POST /api/ai/chat/stream forwards multi-chunk SSE events cleanly after express.json() consumes POST body, logs secret-free lifecycle diagnostics, and handles upstream errors, timeouts, and client disconnects', async () => {
  type StreamMode =
    | 'success'
    | 'error_before_first'
    | 'error_mid_stream'
    | 'hang_before_first'
    | 'hang_mid_stream'
    | 'wait_for_abort';

  let mode: StreamMode = 'success';
  let upstreamAbortObserved = false;
  let releaseAbortWaiter: () => void = () => {};
  const diagnostics: AIStreamDiagnosticEvent[] = [];
  const fakeApiKey = 'AIzaSyStreamRegressionSecretKey999999';
  const sensitivePrompt = 'SUPER_SECRET_USER_JOURNAL_LINE_XYZ';

  const app = express();
  app.use(express.json());
  const { router } = createAIApiRouter({
    operatorApprovedProviders: { gemini: true },
    quotaManager: new GeminiQuotaManager({ env: {} }),
    streamTimeouts: {
      firstEventTimeoutMs: 120,
      totalTimeoutMs: 260,
    },
    onStreamDiagnostic: (event) => {
      diagnostics.push(event);
    },
    createGeminiClient: () => ({
      models: {
        async generateContent() {
          return { text: 'ready' };
        },
        async generateContentStream(params) {
          const cfg = (params.config ?? {}) as { abortSignal?: AbortSignal };
          const abortSignal = cfg.abortSignal;

          if (mode === 'error_before_first') {
            throw new Error(`503 UNAVAILABLE upstream boom with key ${fakeApiKey}`);
          }

          if (mode === 'hang_before_first') {
            return await new Promise<AsyncIterable<{ text?: string }>>(() => {
              // Intentionally never resolves; server first-event timeout must terminate cleanly
            });
          }

          if (mode === 'success') {
            return {
              async *[Symbol.asyncIterator]() {
                await new Promise((r) => setTimeout(r, 15));
                yield { text: 'Hello ' };
                await new Promise((r) => setTimeout(r, 15));
                yield {
                  text: 'Maya! What is your top priority?',
                  usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 12, totalTokenCount: 52 },
                };
              },
            };
          }

          if (mode === 'error_mid_stream') {
            return {
              async *[Symbol.asyncIterator]() {
                yield { text: 'Partial opening...' };
                await new Promise((r) => setTimeout(r, 10));
                throw new Error('503 UNAVAILABLE mid-stream failure');
              },
            };
          }

          if (mode === 'hang_mid_stream') {
            return {
              async *[Symbol.asyncIterator]() {
                yield { text: 'First chunk arrived...' };
                await new Promise<void>(() => {
                  // Never resolves; server total timeout must terminate cleanly
                });
              },
            };
          }

          // wait_for_abort
          return {
            async *[Symbol.asyncIterator]() {
              yield { text: 'Streaming chunk 1...' };
              await new Promise<void>((resolve) => {
                releaseAbortWaiter = resolve;
                if (abortSignal?.aborted) {
                  upstreamAbortObserved = true;
                  resolve();
                  return;
                }
                abortSignal?.addEventListener(
                  'abort',
                  () => {
                    upstreamAbortObserved = true;
                    resolve();
                  },
                  { once: true },
                );
              });
            },
          };
        },
      },
    }),
  });
  app.use('/api/ai', router);

  const { fetchImpl: rawFetch, address: addr, close: closeServer } = createInMemoryFetch(app);
  const base = `http://127.0.0.1:${addr.port}`;
  let consentedCookie = '';
  const localFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    const headers = new Headers(init?.headers);
    let createdConsentCookie = '';
    if (!consentedCookie && headers.get('X-Meridian-AI-Request') === '1' && !reqUrl.endsWith('/eligibility')) {
      const consentRes = await rawFetch(`${base}/api/ai/eligibility`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          ...(headers.get('Cookie') ? { Cookie: headers.get('Cookie')! } : {}),
        },
        body: JSON.stringify({
          providerDeclaration: TEST_GEMINI_DECLARATION,
        }),
      });
      createdConsentCookie = consentRes.headers.get('set-cookie') ?? '';
      consentedCookie = createdConsentCookie.split(';')[0] ?? '';
    }
    if (consentedCookie && !headers.get('Cookie')) {
      headers.set('Cookie', consentedCookie);
    }
    const res = await rawFetch(input, { ...init, headers });
    if (createdConsentCookie && !res.headers.has('set-cookie')) {
      const nextHeaders = new Headers(res.headers);
      nextHeaders.set('set-cookie', createdConsentCookie);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: nextHeaders,
      });
    }
    return res;
  };

  try {
    // Save session key so cookie is set
    const cfgRes = await localFetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: fakeApiKey }),
    });
    assert.equal(cfgRes.status, 200);
    const cookie = (cfgRes.headers.get('set-cookie') ?? '').split(';')[0];
    assert.ok(cookie);

    const postStream = (extraBody: Record<string, unknown> = {}, signal?: AbortSignal) =>
      localFetch(`${base}/api/ai/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        signal,
        body: JSON.stringify({
          capabilityId: 'onboarding_calibration_chat',
          systemInstruction: 'Calibration coach prompt',
          messages: [{ role: 'user', content: sensitivePrompt }],
          selectedModel: GEMINI_MODEL_POOL[0].id,
          ...extraBody,
        }),
      });

    // 1. Successful multi-chunk streaming (regression test for Node.js POST req 'close' bug)
    diagnostics.length = 0;
    mode = 'success';
    const okRes = await postStream();
    assert.equal(okRes.status, 200);
    assert.match(okRes.headers.get('content-type') ?? '', /text\/event-stream/i);
    assert.equal(okRes.headers.get('x-accel-buffering'), 'no');
    const okRaw = await okRes.text();
    const okFrames = parseSseFrames(okRaw);

    const deltas = okFrames.filter((f) => f.type === 'delta').map((f) => String(f.text ?? ''));
    const doneFrame = okFrames.find((f) => f.type === 'done');
    assert.equal(deltas.join(''), 'Hello Maya! What is your top priority?');
    assert.ok(doneFrame, 'Must emit done SSE event');
    assert.equal(doneFrame?.model, GEMINI_MODEL_POOL[0].id);

    // Verify full structured diagnostic lifecycle, correlation IDs, zero redundant ping, and ZERO secret/content leakage
    const stages = diagnostics.map((d) => d.stage);
    assert.ok(stages.includes('route_entry'));
    assert.ok(stages.includes('sse_headers_sent'));
    assert.equal(stages.includes('upstream_ping_started'), false, 'Default stream must not fire a redundant pre-stream ping');
    assert.ok(stages.includes('upstream_request_started'));
    assert.ok(stages.includes('upstream_first_event'));
    assert.ok(stages.includes('sse_event_forwarded'));
    assert.ok(stages.includes('upstream_stream_completed'));
    assert.ok(stages.includes('client_stream_closed'));
    assert.ok(okRes.headers.get('x-meridian-request-id'));
    const closedEvent = diagnostics.find((d) => d.stage === 'client_stream_closed');
    assert.equal(closedEvent?.route, '/api/ai/chat/stream');
    assert.equal(closedEvent?.completionStatus, 'completed');
    assert.ok(typeof closedEvent?.timeToFirstUpstreamEventMs === 'number');
    assert.ok(typeof closedEvent?.timeToFirstSseEventMs === 'number');
    assert.ok((closedEvent?.eventsForwarded ?? 0) >= 3);
    const serializedLogs = JSON.stringify(diagnostics);
    assert.equal(serializedLogs.includes(fakeApiKey), false, 'Diagnostics must never log API keys');
    assert.equal(serializedLogs.includes(cookie), false, 'Diagnostics must never log session cookies');
    assert.equal(serializedLogs.includes(sensitivePrompt), false, 'Diagnostics must never log user message text');

    // 2. Upstream error before first chunk -> emits redacted SSE error frame and closes cleanly
    diagnostics.length = 0;
    mode = 'error_before_first';
    const err1Res = await postStream();
    assert.equal(err1Res.status, 200);
    const err1Frames = parseSseFrames(await err1Res.text());
    const err1Event = err1Frames.find((f) => f.type === 'error');
    assert.ok(err1Event, 'Must emit SSE error frame on upstream failure');
    assert.equal(err1Event?.code, 'SERVICE_UNAVAILABLE');
    assert.equal(String(err1Event?.message ?? '').includes(fakeApiKey), false);
    assert.ok(diagnostics.some((d) => d.stage === 'stream_error'));
    assert.ok(diagnostics.some((d) => d.stage === 'client_stream_closed'));

    // 3. Upstream error mid-stream -> forwards initial delta then emits SSE error and closes
    diagnostics.length = 0;
    mode = 'error_mid_stream';
    const err2Res = await postStream();
    const err2Frames = parseSseFrames(await err2Res.text());
    assert.equal(err2Frames[0]?.type, 'delta');
    assert.equal(err2Frames[1]?.type, 'error');
    assert.equal(err2Frames[1]?.code, 'SERVICE_UNAVAILABLE');

    // 4. First-event timeout -> terminates within bounded time with TIMEOUT SSE event
    diagnostics.length = 0;
    mode = 'hang_before_first';
    const tFirst0 = Date.now();
    const firstToRes = await postStream();
    const firstToFrames = parseSseFrames(await firstToRes.text());
    const firstToElapsed = Date.now() - tFirst0;
    assert.ok(firstToElapsed < 1500, `First-event timeout should terminate quickly, took ${firstToElapsed}ms`);
    assert.equal(firstToFrames[0]?.type, 'error');
    assert.equal(firstToFrames[0]?.code, 'TIMEOUT');
    assert.ok(diagnostics.some((d) => d.stage === 'stream_timeout'));
    assert.ok(diagnostics.some((d) => d.stage === 'client_stream_closed'));

    // 5. Total stream timeout after first chunk stalls -> emits TIMEOUT SSE event and closes
    diagnostics.length = 0;
    mode = 'hang_mid_stream';
    const tTotal0 = Date.now();
    const totalToRes = await postStream({ selectedModel: GEMINI_MODEL_POOL[1].id });
    const totalToFrames = parseSseFrames(await totalToRes.text());
    const totalToElapsed = Date.now() - tTotal0;
    assert.ok(totalToElapsed < 2000, `Total timeout should terminate quickly, took ${totalToElapsed}ms`);
    assert.equal(totalToFrames[0]?.type, 'delta');
    assert.equal(totalToFrames[1]?.type, 'error');
    assert.equal(totalToFrames[1]?.code, 'TIMEOUT');
    assert.ok(diagnostics.some((d) => d.stage === 'stream_timeout'));

    // 6. Client cancellation mid-stream -> server detects disconnect and aborts upstream signal
    const enabledModels = GEMINI_MODEL_POOL.filter((m) => m.enabled);
    diagnostics.length = 0;
    mode = 'wait_for_abort';
    upstreamAbortObserved = false;
    const cancelCtrl = new AbortController();
    const cancelRes = await postStream({ selectedModel: enabledModels[2].id }, cancelCtrl.signal);
    assert.equal(cancelRes.status, 200);
    const reader = cancelRes.body!.getReader();
    const firstChunk = await reader.read();
    assert.equal(firstChunk.done, false);
    const firstText = new TextDecoder().decode(firstChunk.value);
    assert.match(firstText, /"type":"delta"/);
    cancelCtrl.abort();
    await reader.cancel().catch(() => {});

    // Wait briefly for server socket close to propagate to upstream abortSignal
    const waitStart = Date.now();
    while (!upstreamAbortObserved && Date.now() - waitStart < 1000) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(upstreamAbortObserved, true, 'Server must propagate client disconnect to upstream abortSignal');
    assert.ok(diagnostics.some((d) => d.stage === 'client_stream_closed'));
  } finally {
    releaseAbortWaiter();
    await closeServer();
  }
});

test('HttpGeminiProvider.streamChat handles success, upstream SSE errors, premature connection closure, timeout, and AbortSignal cancellation', async () => {
  const encoder = new TextEncoder();

  // 1. Successful multi-chunk SSE stream (with CRLF + comment heartbeat + done)
  const okProvider = new HttpGeminiProvider({
    fetchImpl: async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(': heartbeat\r\n\r\n'));
            controller.enqueue(encoder.encode('data: {"type":"delta","text":"Welcome "}\r\n\r\n'));
            controller.enqueue(encoder.encode('data: {"type":"delta","text":"aboard!"}\n\n'));
            controller.enqueue(
              encoder.encode('data: {"type":"done","model":"gemini-3.5-flash-lite","provider":"gemini"}\n\n'),
            );
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } },
      ),
  });

  const deltas: string[] = [];
  const okResult = await okProvider.streamChat({
    capabilityId: 'onboarding_calibration_chat',
    systemInstruction: 'sys',
    messages: [{ role: 'user', content: 'Hi' }],
    onDelta: (d) => deltas.push(d),
  });
  assert.equal(deltas.join(''), 'Welcome aboard!');
  assert.equal(okResult.text, 'Welcome aboard!');
  assert.equal(okResult.model, 'gemini-3.5-flash-lite');

  // 2. Upstream SSE error frame -> throws matching AIError
  const errProvider = new HttpGeminiProvider({
    fetchImpl: async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode('data: {"type":"error","code":"TIMEOUT","message":"Upstream timed out","retryable":true}\n\n'),
            );
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      ),
  });
  await assert.rejects(
    () =>
      errProvider.streamChat({
        capabilityId: 'onboarding_calibration_chat',
        systemInstruction: 'sys',
        messages: [{ role: 'user', content: 'Hi' }],
        onDelta: () => {},
      }),
    (err: unknown) => err instanceof AIError && err.code === 'TIMEOUT',
  );

  // 3. Premature connection closure (0 bytes / missing done event) -> throws SERVICE_UNAVAILABLE (never silent empty success!)
  const closedProvider = new HttpGeminiProvider({
    fetchImpl: async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      ),
  });
  await assert.rejects(
    () =>
      closedProvider.streamChat({
        capabilityId: 'onboarding_calibration_chat',
        systemInstruction: 'sys',
        messages: [{ role: 'user', content: 'Hi' }],
        onDelta: () => {},
      }),
    (err: unknown) => err instanceof AIError && err.code === 'SERVICE_UNAVAILABLE',
  );

  // 4. Client timeout -> throws TIMEOUT
  const timeoutProvider = new HttpGeminiProvider({
    streamTimeoutMs: 50,
    fetchImpl: async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      }),
  });
  await assert.rejects(
    () =>
      timeoutProvider.streamChat({
        capabilityId: 'onboarding_calibration_chat',
        systemInstruction: 'sys',
        messages: [{ role: 'user', content: 'Hi' }],
        onDelta: () => {},
      }),
    (err: unknown) => err instanceof AIError && err.code === 'TIMEOUT',
  );

  // 5. External AbortSignal cancellation -> throws CANCELLED
  const cancelProvider = new HttpGeminiProvider({
    streamTimeoutMs: 5_000,
    fetchImpl: async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      }),
  });
  const externalCtrl = new AbortController();
  setTimeout(() => externalCtrl.abort(), 30);
  await assert.rejects(
    () =>
      cancelProvider.streamChat({
        capabilityId: 'onboarding_calibration_chat',
        systemInstruction: 'sys',
        messages: [{ role: 'user', content: 'Hi' }],
        signal: externalCtrl.signal,
        onDelta: () => {},
      }),
    (err: unknown) => err instanceof AIError && err.code === 'CANCELLED',
  );
});

test('POST /api/ai/chat/stream executes pre-stream Gemini connection ping and differentiates auth, network, timeout, and streaming errors in logs', async () => {
  type PingScenario = 'auth_fail' | 'network_fail' | 'hang_ping' | 'ping_ok_stream_fail';

  let scenario: PingScenario = 'auth_fail';
  const callLog: string[] = [];
  const diagnostics: AIStreamDiagnosticEvent[] = [];
  const fakeApiKey = 'AIzaSyPingDifferentiationKey777';
  const quotaManager = new GeminiQuotaManager({ env: {} });

  const app = express();
  app.use(express.json());
  const { router } = createAIApiRouter({
    operatorApprovedProviders: { gemini: true },
    quotaManager,
    enablePreStreamPing: true,
    streamTimeouts: {
      pingTimeoutMs: 100,
      firstEventTimeoutMs: 250,
      totalTimeoutMs: 500,
    },
    onStreamDiagnostic: (event) => {
      diagnostics.push(event);
    },
    createGeminiClient: () => ({
      models: {
        async generateContent() {
          callLog.push('ping');
          if (scenario === 'auth_fail') {
            throw new Error(`401 API_KEY_INVALID rejected key ${fakeApiKey}`);
          }
          if (scenario === 'network_fail') {
            throw new TypeError('fetch failed: getaddrinfo ENOTFOUND generativelanguage.googleapis.com');
          }
          if (scenario === 'hang_ping') {
            return await new Promise<{ text?: string }>(() => {
              // Never resolves; bounded ping timeout must abort cleanly
            });
          }
          return { text: 'ok' };
        },
        async generateContentStream() {
          callLog.push('stream');
          if (scenario === 'ping_ok_stream_fail') {
            throw new Error('503 UNAVAILABLE upstream stream error after ping passed');
          }
          return {
            async *[Symbol.asyncIterator]() {
              yield { text: 'ok' };
            },
          };
        },
      },
    }),
  });
  app.use('/api/ai', router);

  const { fetchImpl: rawFetch, address: addr, close: closeServer } = createInMemoryFetch(app);
  const base = `http://127.0.0.1:${addr.port}`;
  let consentedCookie = '';
  const localFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    const headers = new Headers(init?.headers);
    let createdConsentCookie = '';
    if (!consentedCookie && headers.get('X-Meridian-AI-Request') === '1' && !reqUrl.endsWith('/eligibility')) {
      const consentRes = await rawFetch(`${base}/api/ai/eligibility`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          ...(headers.get('Cookie') ? { Cookie: headers.get('Cookie')! } : {}),
        },
        body: JSON.stringify({
          providerDeclaration: TEST_GEMINI_DECLARATION,
        }),
      });
      createdConsentCookie = consentRes.headers.get('set-cookie') ?? '';
      consentedCookie = createdConsentCookie.split(';')[0] ?? '';
    }
    if (consentedCookie && !headers.get('Cookie')) {
      headers.set('Cookie', consentedCookie);
    }
    const res = await rawFetch(input, { ...init, headers });
    if (createdConsentCookie && !res.headers.has('set-cookie')) {
      const nextHeaders = new Headers(res.headers);
      nextHeaders.set('set-cookie', createdConsentCookie);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: nextHeaders,
      });
    }
    return res;
  };

  try {
    const cfgRes = await localFetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: fakeApiKey }),
    });
    assert.equal(cfgRes.status, 200);
    const cookie = (cfgRes.headers.get('set-cookie') ?? '').split(';')[0];
    assert.ok(cookie);

    const targetModelId = GEMINI_MODEL_POOL[0].id;
    const postStream = () =>
      localFetch(`${base}/api/ai/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          Cookie: cookie,
        },
        body: JSON.stringify({
          capabilityId: 'onboarding_calibration_chat',
          systemInstruction: 'Calibration prompt',
          messages: [{ role: 'user', content: 'Hello coach' }],
          selectedModel: targetModelId,
        }),
      });

    // 1. Auth failure during pre-stream ping
    callLog.length = 0;
    diagnostics.length = 0;
    scenario = 'auth_fail';
    const authRes = await postStream();
    const authFrames = parseSseFrames(await authRes.text());
    assert.deepEqual(callLog, ['ping'], 'Main stream must not start if auth ping fails');
    assert.equal(authFrames[0]?.type, 'error');
    assert.equal(authFrames[0]?.code, 'AUTH_ERROR');
    assert.equal(JSON.stringify(diagnostics).includes(fakeApiKey), false);
    const pingAuthFail = diagnostics.find((d) => d.stage === 'upstream_ping_failed');
    assert.equal(pingAuthFail?.phase, 'ping');
    assert.equal(pingAuthFail?.errorCategory, 'auth');
    assert.equal(pingAuthFail?.errorCode, 'AUTH_ERROR');
    assert.equal(
      diagnostics.find((d) => d.stage === 'stream_error')?.phase,
      'ping',
    );
    assert.equal(
      diagnostics.find((d) => d.stage === 'stream_error')?.errorCategory,
      'auth',
    );
    assert.equal(quotaManager.getQuotaSnapshot().models[targetModelId]?.rpdUsed, 0, 'Pre-stream ping failure must release streaming model quota lease');

    // 2. Network connectivity failure during pre-stream ping
    callLog.length = 0;
    diagnostics.length = 0;
    scenario = 'network_fail';
    const netRes = await postStream();
    const netFrames = parseSseFrames(await netRes.text());
    assert.deepEqual(callLog, ['ping'], 'Main stream must not start if network ping fails');
    assert.equal(netFrames[0]?.type, 'error');
    assert.equal(netFrames[0]?.code, 'SERVICE_UNAVAILABLE');
    const pingNetFail = diagnostics.find((d) => d.stage === 'upstream_ping_failed');
    assert.equal(pingNetFail?.phase, 'ping');
    assert.equal(pingNetFail?.errorCategory, 'network');
    assert.equal(pingNetFail?.errorCode, 'SERVICE_UNAVAILABLE');
    assert.equal(diagnostics.find((d) => d.stage === 'stream_error')?.phase, 'ping');
    assert.equal(diagnostics.find((d) => d.stage === 'stream_error')?.errorCategory, 'network');
    assert.equal(quotaManager.getQuotaSnapshot().models[targetModelId]?.rpdUsed, 0);

    // 3. Ping hangs -> bounded pingTimeoutMs aborts before starting stream
    callLog.length = 0;
    diagnostics.length = 0;
    scenario = 'hang_ping';
    const t0 = Date.now();
    const hangRes = await postStream();
    const hangFrames = parseSseFrames(await hangRes.text());
    assert.ok(Date.now() - t0 < 1000, 'Ping timeout must fail quickly');
    assert.deepEqual(callLog, ['ping']);
    assert.equal(hangFrames[0]?.type, 'error');
    assert.equal(hangFrames[0]?.code, 'TIMEOUT');
    const pingTimeoutFail = diagnostics.find((d) => d.stage === 'upstream_ping_failed');
    assert.equal(pingTimeoutFail?.phase, 'ping');
    assert.equal(pingTimeoutFail?.errorCategory, 'timeout');
    assert.equal(diagnostics.find((d) => d.stage === 'stream_timeout')?.phase, 'ping');
    assert.equal(quotaManager.getQuotaSnapshot().models[targetModelId]?.rpdUsed, 0);

    // 4. Ping passes, then streaming fails -> clearly logged under stream phase (not ping)
    callLog.length = 0;
    diagnostics.length = 0;
    scenario = 'ping_ok_stream_fail';
    const streamFailRes = await postStream();
    const streamFailFrames = parseSseFrames(await streamFailRes.text());
    assert.deepEqual(callLog, ['ping', 'stream']);
    assert.equal(streamFailFrames[0]?.type, 'error');
    assert.equal(streamFailFrames[0]?.code, 'SERVICE_UNAVAILABLE');
    assert.ok(diagnostics.some((d) => d.stage === 'upstream_ping_succeeded' && d.phase === 'ping'));
    assert.ok(diagnostics.some((d) => d.stage === 'upstream_request_started' && d.phase === 'stream'));
    const streamErrDiag = diagnostics.find((d) => d.stage === 'stream_error');
    assert.equal(streamErrDiag?.phase, 'stream');
    assert.equal(streamErrDiag?.errorCategory, 'provider_error');
  } finally {
    await closeServer();
  }
});

test('ServerAIProviderPipeline separates UNCONFIGURED (412) from upstream 503/429/401/403/404, sets model-safe thinkingConfig on streams, ignores empty thought chunks for first-event timeout, and rejects empty streams', async () => {
  const { normalizeProviderError } = await import('./providerPipeline');

  // 1. UNCONFIGURED is meridian_server 412 (never masquerading as upstream 503)
  const uncfg = normalizeProviderError(new AIError('UNCONFIGURED', 'No key', false), 'gemini');
  assert.equal(uncfg.status, 412);
  assert.equal(uncfg.errorOrigin, 'meridian_server');

  // 2. Upstream errors preserve exact status & gemini_upstream origin
  const up503 = normalizeProviderError(new Error('503 UNAVAILABLE overloaded'), 'gemini');
  assert.equal(up503.status, 503);
  assert.equal(up503.upstreamStatus, 503);
  assert.equal(up503.errorOrigin, 'gemini_upstream');

  const up429 = normalizeProviderError(new Error('429 RESOURCE_EXHAUSTED rate limit'), 'gemini');
  assert.equal(up429.status, 429);
  assert.equal(up429.upstreamStatus, 429);
  assert.equal(up429.errorOrigin, 'gemini_upstream');

  const up403 = normalizeProviderError(new Error('403 PERMISSION_DENIED'), 'gemini');
  assert.equal(up403.status, 403);
  assert.equal(up403.code, 'AUTH_ERROR');
  assert.equal(up403.upstreamStatus, 403);

  const up404 = normalizeProviderError(new Error('404 NOT_FOUND model does not exist'), 'gemini');
  assert.equal(up404.status, 404);
  assert.equal(up404.code, 'MODEL_UNAVAILABLE');
  assert.equal(up404.upstreamStatus, 404);

  // 3. Direct stream tests (no port binding required): thinkingConfig, zero duplicate generateContent calls, empty-thought-chunk timeout, empty stream error
  const capturedConfigs: Array<{ model: unknown; config: Record<string, unknown> }> = [];
  let generateContentCalls = 0;
  let streamBehavior: 'ok' | 'empty_chunks_then_hang' | 'empty_done' = 'ok';

  const qm = new GeminiQuotaManager({ env: {} });
  const pipeline = new ServerAIProviderPipeline(qm, new CustomProviderLimiter(), {
    streamTimeouts: { firstEventTimeoutMs: 80, totalTimeoutMs: 300 },
    createGeminiClient: () => ({
      models: {
        async generateContent() {
          generateContentCalls += 1;
          return { text: 'ok' };
        },
        async generateContentStream(params) {
          capturedConfigs.push({
            model: params.model,
            config: (params.config ?? {}) as Record<string, unknown>,
          });
          if (streamBehavior === 'empty_chunks_then_hang') {
            return {
              async *[Symbol.asyncIterator]() {
                yield { text: '' };
                yield { text: undefined };
                await new Promise<void>(() => {});
              },
            };
          }
          if (streamBehavior === 'empty_done') {
            return {
              async *[Symbol.asyncIterator]() {
                yield { text: '' };
              },
            };
          }
          return {
            async *[Symbol.asyncIterator]() {
              yield { text: 'Welcome! What is one focus area?' };
            },
          };
        },
      },
    }),
  });

  const session = {
    provider: 'gemini' as const,
    customBaseUrl: '',
    customModel: '',
    discoveredModels: [],
    updatedAt: Date.now(),
  };

  // Flash model (gemini-3.8-flash) gets LOW thinkingLevel on calibration chat, 0 duplicate ping calls
  await pipeline.streamChat({
    session,
    geminiApiKey: 'AIzaSyTestKey1234567890',
    capabilityId: 'onboarding_calibration_chat',
    systemInstruction: 'Calibration prompt',
    messages: [{ role: 'user', content: 'Hi' }],
    requestedModel: 'gemini-3.8-flash',
    isAborted: () => false,
    onDelta: () => {},
  });
  assert.equal(generateContentCalls, 0, 'Default stream must not call generateContent for pre-stream ping');
  assert.equal(
    (capturedConfigs[0]?.config.thinkingConfig as { thinkingLevel?: string } | undefined)?.thinkingLevel,
    'LOW',
  );

  // Flash Lite model (gemini-3.5-flash-lite) gets MINIMAL thinkingLevel on calibration chat
  await pipeline.streamChat({
    session,
    geminiApiKey: 'AIzaSyTestKey1234567890',
    capabilityId: 'onboarding_calibration_chat',
    systemInstruction: 'Calibration prompt',
    messages: [{ role: 'user', content: 'Hi' }],
    requestedModel: 'gemini-3.5-flash-lite',
    isAborted: () => false,
    onDelta: () => {},
  });
  assert.equal(
    (capturedConfigs[1]?.config.thinkingConfig as { thinkingLevel?: string } | undefined)?.thinkingLevel,
    'MINIMAL',
  );

  // Empty/thought-only chunks followed by stall must still trigger first-event TIMEOUT (never hang until total timeout)
  streamBehavior = 'empty_chunks_then_hang';
  const t0 = Date.now();
  await assert.rejects(
    () =>
      pipeline.streamChat({
        session,
        geminiApiKey: 'AIzaSyTestKey1234567890',
        capabilityId: 'onboarding_calibration_chat',
        systemInstruction: 'Calibration prompt',
        messages: [{ role: 'user', content: 'Hi' }],
        requestedModel: 'gemini-3.6-flash',
        isAborted: () => false,
        onDelta: () => {},
      }),
    (err: unknown) => err instanceof AIError && err.code === 'TIMEOUT',
  );
  assert.ok(Date.now() - t0 < 250, 'Empty thought chunks must not disable firstEventTimeoutMs');

  // Upstream stream closing with 0 visible text throws INVALID_RESPONSE (never silent empty done)
  streamBehavior = 'empty_done';
  await assert.rejects(
    () =>
      pipeline.streamChat({
        session,
        geminiApiKey: 'AIzaSyTestKey1234567890',
        capabilityId: 'onboarding_calibration_chat',
        systemInstruction: 'Calibration prompt',
        messages: [{ role: 'user', content: 'Hi' }],
        requestedModel: 'gemini-3.1-flash-lite',
        isAborted: () => false,
        onDelta: () => {},
      }),
    (err: unknown) => err instanceof AIError && err.code === 'INVALID_RESPONSE',
  );
});

/* -------------------------------------------------------------------------- */
/* Gemini API Key Format & Provider Verification Regression Tests (AQ + AIza) */
/* -------------------------------------------------------------------------- */

test('validateGeminiApiKeyFormat and GeminiApiKeySchema support AQ, AIza, and future formats while rejecting malformed input', () => {
  const validKeys = [
    'AQ.Ab8RN6ExampleKeyToken_1234567890-abcdef',
    '  AQ.Ab8RN6TrimmedWhitespaceKey12345  ',
    'AQ_FutureFormatVariantWithoutDot_9876543210',
    'AIzaSyLegacyFormatKey1234567890abcdef',
    'GGL-FuturePrefix-2027-ValidOpaqueToken_XYZ99',
  ];

  for (const candidate of validKeys) {
    const res = validateGeminiApiKeyFormat(candidate);
    assert.equal(res.valid, true, `Expected key format to be accepted: ${candidate}`);
    if (res.valid) {
      assert.equal(res.normalizedKey, candidate.trim());
    }
    const parsed = GeminiApiKeySchema.safeParse(candidate);
    assert.equal(parsed.success, true, `Expected Zod schema to accept: ${candidate}`);
  }

  const invalidKeys = [
    '',
    '   ',
    '\n\t  ',
    'AQ.short',
    'AQ.key with internal spaces 123456',
    'AQ.key\nwith\nnewlines123456',
    'AQ.nonAscii🔒Key123456789',
    'https://aistudio.google.com/apikey',
    'MY_GEMINI_API_KEY',
    'YOUR_API_KEY',
    `AQ.${'x'.repeat(550)}`,
  ];

  for (const candidate of invalidKeys) {
    const res = validateGeminiApiKeyFormat(candidate);
    assert.equal(res.valid, false, `Expected malformed key to be rejected: ${JSON.stringify(candidate)}`);
    const parsed = GeminiApiKeySchema.safeParse(candidate);
    assert.equal(parsed.success, false, `Expected Zod schema to reject: ${JSON.stringify(candidate)}`);
  }
});

test('Express /api/ai/config and /api/ai/test accept AQ and AIza keys, reject malformed input, and require real provider verification before saving', async () => {
  const receivedKeys: string[] = [];
  let providerMode: 'reject_invalid_key' | 'empty_response' | 'network_failure' | 'succeed' = 'reject_invalid_key';

  const app = express();
  app.use(express.json());
  const { router } = createAIApiRouter({
    operatorApprovedProviders: { gemini: true },
    createGeminiClient: (apiKey) => {
      receivedKeys.push(apiKey);
      return {
        models: {
          async generateContent() {
            if (providerMode === 'reject_invalid_key') {
              throw new Error(
                `400 INVALID_ARGUMENT: API key not valid. Please pass a valid API key. (API_KEY_INVALID) key=${apiKey}`,
              );
            }
            if (providerMode === 'empty_response') {
              return { text: '   ' };
            }
            if (providerMode === 'network_failure') {
              throw new Error('fetch failed: ENOTFOUND generativelanguage.googleapis.com');
            }
            return {
              text: 'ready',
              usageMetadata: { promptTokenCount: 6, candidatesTokenCount: 2 },
            };
          },
          async generateContentStream() {
            throw new Error('not used in this test');
          },
        },
      };
    },
  });
  app.use('/api/ai', router);

  const { fetchImpl: rawFetch, address: addr, close: closeServer } = createInMemoryFetch(app);
  const base = `http://127.0.0.1:${addr.port}`;
  let consentedCookie = '';
  const localFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    const headers = new Headers(init?.headers);
    let createdConsentCookie = '';
    if (!consentedCookie && headers.get('X-Meridian-AI-Request') === '1' && !reqUrl.endsWith('/eligibility')) {
      const consentRes = await rawFetch(`${base}/api/ai/eligibility`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Meridian-AI-Request': '1',
          ...(headers.get('Cookie') ? { Cookie: headers.get('Cookie')! } : {}),
        },
        body: JSON.stringify({
          providerDeclaration: TEST_GEMINI_DECLARATION,
        }),
      });
      createdConsentCookie = consentRes.headers.get('set-cookie') ?? '';
      consentedCookie = createdConsentCookie.split(';')[0] ?? '';
    }
    if (consentedCookie && !headers.get('Cookie')) {
      headers.set('Cookie', consentedCookie);
    }
    const res = await rawFetch(input, { ...init, headers });
    if (createdConsentCookie && !res.headers.has('set-cookie')) {
      const nextHeaders = new Headers(res.headers);
      nextHeaders.set('set-cookie', createdConsentCookie);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: nextHeaders,
      });
    }
    return res;
  };

  try {
    // 1. Empty / whitespace / malformed keys rejected with 400 INVALID_INPUT before contacting provider
    for (const badKey of ['', '   ', 'AQ.has spaces inside', 'https://aistudio.google.com/apikey', 'short']) {
      const cfgRes = await localFetch(`${base}/api/ai/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
        body: JSON.stringify({ provider: 'gemini', geminiApiKey: badKey }),
      });
      assert.equal(cfgRes.status, 400, `/config should reject ${JSON.stringify(badKey)}`);
      const cfgBody = (await cfgRes.json()) as { code?: string };
      assert.equal(cfgBody.code, 'INVALID_INPUT');

      const testRes = await localFetch(`${base}/api/ai/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
        body: JSON.stringify({ provider: 'gemini', geminiApiKey: badKey }),
      });
      assert.equal(testRes.status, 400, `/test should reject ${JSON.stringify(badKey)}`);
      const testBody = (await testRes.json()) as { code?: string };
      assert.equal(testBody.code, 'INVALID_INPUT');
    }
    assert.equal(receivedKeys.length, 0, 'Malformed keys must never trigger provider requests');

    // 2. Invalid AQ-prefixed key passes format check, hits provider verification, fails with connected=false, never leaks key, and is NOT stored
    const aqInvalidKey = 'AQ.Ab8RN6InvalidKeyForVerificationTest12345';
    providerMode = 'reject_invalid_key';
    const invalidAqRes = await localFetch(`${base}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1' },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: aqInvalidKey }),
    });
    assert.equal(invalidAqRes.status, 200);
    const cookieHeader = (invalidAqRes.headers.get('set-cookie') ?? '').split(';')[0];
    const invalidAqBody = (await invalidAqRes.json()) as { connected: boolean; status: string; message: string };
    assert.equal(invalidAqBody.connected, false);
    assert.equal(invalidAqBody.status, 'auth_error');
    assert.ok(!invalidAqBody.message.includes(aqInvalidKey), 'Error message must never echo the AQ key');
    assert.ok(!invalidAqBody.message.includes('AIza'), 'Error message must not imply AIza-only requirement');
    assert.equal(receivedKeys[0], aqInvalidKey);

    // Verify invalid key was NOT saved into server session RAM
    const configAfterInvalid = (await (
      await localFetch(`${base}/api/ai/config`, { headers: { Cookie: cookieHeader } })
    ).json()) as { gemini: { hasUserKey: boolean } };
    assert.equal(configAfterInvalid.gemini.hasUserKey, false, 'Failed key must not be persisted in session');

    // 3. Empty response from provider must not report connected=true
    providerMode = 'empty_response';
    const emptyRes = await localFetch(`${base}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookieHeader },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: aqInvalidKey }),
    });
    const emptyBody = (await emptyRes.json()) as { connected: boolean; status: string };
    assert.equal(emptyBody.connected, false);
    assert.equal(emptyBody.status, 'invalid_response');

    // 4. Network failure produces clear actionable error and keeps connected=false
    providerMode = 'network_failure';
    const netRes = await localFetch(`${base}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookieHeader },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: aqInvalidKey }),
    });
    const netBody = (await netRes.json()) as { connected: boolean; status: string; message: string };
    assert.equal(netBody.connected, false);
    assert.equal(netBody.status, 'service_unavailable');
    assert.match(netBody.message, /network/i);

    // 5. Verified AQ-prefixed key succeeds, stores in server RAM, and never echoes raw key
    const aqValidKey = 'AQ.Ab8RN6VerifiedWorkingKey9876543210';
    providerMode = 'succeed';
    const okAqRes = await localFetch(`${base}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookieHeader },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: aqValidKey }),
    });
    assert.equal(okAqRes.status, 200);
    const okAqText = await okAqRes.text();
    assert.ok(!okAqText.includes(aqValidKey), 'Success response must never echo the AQ key');
    const okAqBody = JSON.parse(okAqText) as { connected: boolean; status: string };
    assert.equal(okAqBody.connected, true);
    assert.equal(okAqBody.status, 'connected');
    assert.equal(receivedKeys[receivedKeys.length - 1], aqValidKey);

    const configAfterValid = (await (
      await localFetch(`${base}/api/ai/config`, { headers: { Cookie: cookieHeader } })
    ).json()) as { gemini: { hasUserKey: boolean; configured: boolean } };
    assert.equal(configAfterValid.gemini.hasUserKey, true);
    assert.equal(configAfterValid.gemini.configured, true);

    // 6. Legacy AIza-prefixed key remains fully supported
    const legacyValidKey = 'AIzaSyVerifiedLegacyKey1234567890abcd';
    const okLegacyRes = await localFetch(`${base}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-AI-Request': '1', Cookie: cookieHeader },
      body: JSON.stringify({ provider: 'gemini', geminiApiKey: legacyValidKey }),
    });
    assert.equal(okLegacyRes.status, 200);
    const okLegacyBody = (await okLegacyRes.json()) as { connected: boolean; status: string };
    assert.equal(okLegacyBody.connected, true);
    assert.equal(okLegacyBody.status, 'connected');
    assert.equal(receivedKeys[receivedKeys.length - 1], legacyValidKey);
  } finally {
    await closeServer();
  }
});




