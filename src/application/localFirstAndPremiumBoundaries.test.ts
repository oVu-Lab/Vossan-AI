import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import { AIService } from './aiService';
import { LocalAIRoutingService } from './localRoutingService';
import {
  assertCloudCapabilityAllowed,
  CapabilityDeniedError,
  CURRENT_RELEASE_CLOUD_AVAILABILITY,
  DEFAULT_FREE_CAPABILITY_STATE,
  evaluateProductCapabilities,
  type CloudInfrastructureAvailability,
  type ProductCapabilityState,
} from '../domain/entitlements';
import { filterSyncableMutations } from '../domain/syncContracts';
import { DirectBrowserAIProvider, type LocalKeyStorageLike } from '../infrastructure/ai/directBrowserAIProvider';
import { LocalOnlyCapabilityBoundary, LocalOnlySyncEngine } from '../infrastructure/social/localSocialAdapter';

const SYNTHETIC_GEMINI_KEY = ['AI', 'za', 'SyFreeLocalByokKeyForTesting123456'].join('');
const SYNTHETIC_AQ_KEY = ['AQ', '.', 'Ab8RN6FreeLocalByokAQKeyTesting987654321'].join('');

function createMockLocalStorage(): LocalKeyStorageLike & { dump: () => string } {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
    dump: () => JSON.stringify(Array.from(store.entries())),
  };
}

describe('Meridian Phase 2 — Free Local-First & Direct Browser AI Provider Verification', () => {
  it('1. Free user operates without account, with 0 Worker /api/* calls for config, key storage, and local sync status', async () => {
    const observedUrls: string[] = [];
    const instrumentedFetch: typeof fetch = async (input) => {
      observedUrls.push(String(input));
      throw new Error(`Unexpected network call during local-only workflow: ${String(input)}`);
    };

    const storage = createMockLocalStorage();
    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: instrumentedFetch });
    const aiService = new AIService(provider, new LocalAIRoutingService());
    const syncEngine = new LocalOnlySyncEngine();
    const capabilities = new LocalOnlyCapabilityBoundary();

    // Local config read, save, clear, quota, and sync status -> ZERO network calls
    const initial = await aiService.getConfig();
    assert.equal(initial.gemini.configured, false);
    assert.equal(initial.gemini.hasServerDefaultKey, false);

    const saved = await aiService.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(saved.gemini.hasUserKey, true);
    assert.equal(saved.gemini.configured, true);

    const quota = await aiService.getQuotaStatus();
    assert.equal(quota.provider, 'gemini');

    const syncStatus = await syncEngine.syncNow();
    assert.equal(syncStatus.state, 'local-only');
    assert.equal(syncStatus.backendConfigured, false);

    // Free users NEVER create sync outboxes
    assert.equal(capabilities.getEvaluated().shouldCreateSyncOutbox, false);
    assert.equal(capabilities.getEvaluated().effectiveAiTransport, 'direct_browser');

    assert.equal(observedUrls.length, 0);
  });

  it('2. Free BYOK requests (including AQ-prefixed keys) go directly to Google Gemini via header, never to Meridian Workers, and never leak keys in URLs or errors', async () => {
    const requests: Array<{ url: string; apiKeyHeader: string | null }> = [];
    const instrumentedFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      requests.push({ url, apiKeyHeader: headers.get('x-goog-api-key') });

      // Ensure ZERO Meridian Worker /api/* calls ever occur
      assert.ok(!url.includes('/api/'), `Free BYOK must never call Worker API: ${url}`);
      // Ensure API key NEVER appears in URL
      assert.ok(!url.includes(SYNTHETIC_AQ_KEY), 'API key must never appear in request URL');
      assert.ok(!url.includes(SYNTHETIC_GEMINI_KEY), 'API key must never appear in request URL');

      if (url.includes(':streamGenerateContent')) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode('data: {"candidates":[{"content":{"parts":[{"text":"Direct "}]}}]}\n\n'),
            );
            controller.enqueue(
              encoder.encode(
                'data: {"candidates":[{"content":{"parts":[{"text":"stream!"}]}}],"usageMetadata":{"promptTokenCount":8,"candidatesTokenCount":3,"totalTokenCount":11}}\n\n',
              ),
            );
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }

      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"summary":"Direct OK"}' }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const storage = createMockLocalStorage();
    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: instrumentedFetch });
    const aiService = new AIService(provider, new LocalAIRoutingService());

    // Test connection with AQ-prefixed key -> direct to Google Gemini
    const health = await aiService.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_AQ_KEY });
    assert.equal(health.connected, true);
    assert.ok(requests[0].url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/'));
    assert.equal(requests[0].apiKeyHeader, SYNTHETIC_AQ_KEY);

    // Structured JSON generation -> direct to Google Gemini
    const { data } = await aiService.generateStructured({
      capabilityId: 'short_summary',
      systemInstruction: 'Return JSON.',
      prompt: 'Summarize today.',
      schema: z.object({ summary: z.string() }),
    });
    assert.equal(data.summary, 'Direct OK');

    // SSE Streaming -> direct to Google Gemini
    const deltas: string[] = [];
    const streamed = await aiService.streamConversation({
      capabilityId: 'personal_coach_chat',
      systemInstruction: 'Be helpful.',
      messages: [{ role: 'user', content: 'Hi' }],
      onDelta: (d) => deltas.push(d),
    });
    assert.equal(streamed.text, 'Direct stream!');
    assert.deepEqual(deltas, ['Direct ', 'stream!']);

    // Verify ALL requests went directly to Google Gemini, 0 to /api/*
    assert.ok(requests.length >= 3);
    assert.ok(requests.every((r) => r.url.startsWith('https://generativelanguage.googleapis.com/')));
    assert.ok(requests.every((r) => !r.url.includes('/api/')));
  });

  it('3. Direct browser provider never silently falls back to Meridian Workers on CORS/network error and preserves cancellation & key redaction', async () => {
    const calledUrls: string[] = [];
    const failingFetch: typeof fetch = async (input) => {
      calledUrls.push(String(input));
      throw new TypeError(`Failed to fetch with key ${SYNTHETIC_GEMINI_KEY}`);
    };

    const storage = createMockLocalStorage();
    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: failingFetch });
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });

    await assert.rejects(
      () =>
        provider.generate({
          capabilityId: 'short_summary',
          systemInstruction: '',
          prompt: 'Hello',
          selectedModel: 'gemini-3.5-flash-lite',
        }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(!err.message.includes(SYNTHETIC_GEMINI_KEY), 'Error message must redact API key');
        return true;
      },
    );

    // Must NOT fall back to /api/ai/*
    assert.equal(calledUrls.length, 1);
    assert.ok(calledUrls[0].startsWith('https://generativelanguage.googleapis.com/'));
    assert.ok(calledUrls.every((u) => !u.includes('/api/')));

    // Cancellation propagates immediately without calling fetch
    const abortController = new AbortController();
    abortController.abort();
    await assert.rejects(
      () =>
        provider.generate({
          capabilityId: 'short_summary',
          systemInstruction: '',
          prompt: 'Cancelled',
          signal: abortController.signal,
        }),
      (err: unknown) => err instanceof Error && err.message.toLowerCase().includes('stopped'),
    );
    assert.equal(calledUrls.length, 1);
  });

  it('4. DirectBrowserAIProvider.testConnection falls back across enabled Gemini models on 503/404 and stops immediately on 401 auth errors', async () => {
    const attemptedModels: string[] = [];
    const fallbackFetch: typeof fetch = async (input) => {
      const url = String(input);
      const match = /\/models\/([^:]+):generateContent/.exec(url);
      if (match) attemptedModels.push(decodeURIComponent(match[1]));
      if (attemptedModels.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'Service unavailable' } }), { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'ready' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const storage = createMockLocalStorage();
    const provider = new DirectBrowserAIProvider({ storage, fetchImpl: fallbackFetch });
    const res = await provider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
    assert.equal(res.connected, true);
    assert.equal(attemptedModels.length, 2);
    assert.notEqual(attemptedModels[0], attemptedModels[1]);

    // Auth failure (401) must NEVER retry secondary models
    const authAttempts: string[] = [];
    const authFailFetch: typeof fetch = async (input) => {
      authAttempts.push(String(input));
      return new Response(JSON.stringify({ error: { message: 'API_KEY_INVALID' } }), { status: 401 });
    };
    const authProvider = new DirectBrowserAIProvider({ storage: createMockLocalStorage(), fetchImpl: authFailFetch });
    const authRes = await authProvider.testConnection({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
    assert.equal(authRes.connected, false);
    assert.equal(authRes.status, 'auth_error');
    assert.equal(authAttempts.length, 1);
  });
});

describe('Meridian Phase 2 — Independent Premium Cloud Capability Boundaries', () => {
  const futureInfraAvailable: CloudInfrastructureAvailability = {
    cloudKeyVaultServiceAvailable: true,
    multiDeviceSyncServiceAvailable: true,
    explicitServerProxyAvailable: true,
  };

  it('1. Free user cannot invoke any Premium cloud capability and never creates a sync outbox', () => {
    const evaluated = evaluateProductCapabilities(DEFAULT_FREE_CAPABILITY_STATE, futureInfraAvailable);
    assert.equal(evaluated.planTier, 'free');
    assert.equal(evaluated.canUseCloudKeyVault, false);
    assert.equal(evaluated.canUseMultiDeviceSync, false);
    assert.equal(evaluated.canSyncReflections, false);
    assert.equal(evaluated.canSyncCoachHistory, false);
    assert.equal(evaluated.shouldCreateSyncOutbox, false);
    assert.equal(evaluated.effectiveAiTransport, 'direct_browser');
    assert.equal(evaluated.syncTier, 'free_local_only');

    assert.throws(
      () => assertCloudCapabilityAllowed('cloud_api_key_vault', DEFAULT_FREE_CAPABILITY_STATE, futureInfraAvailable),
      (err: unknown) => err instanceof CapabilityDeniedError && err.reason === 'requires_premium',
    );
    assert.throws(
      () => assertCloudCapabilityAllowed('multi_device_sync', DEFAULT_FREE_CAPABILITY_STATE, futureInfraAvailable),
      (err: unknown) => err instanceof CapabilityDeniedError && err.reason === 'requires_premium',
    );
  });

  it('2. Premium entitlement alone does NOT auto-enable Cloud API Key Vault or Multi-Device Sync', () => {
    const premiumCloudOff: ProductCapabilityState = {
      planTier: 'premium',
      hasPremiumEntitlement: true,
      cloudKeyVaultEnabled: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      requestedAiTransport: 'direct_browser',
    };
    const evalOff = evaluateProductCapabilities(premiumCloudOff, futureInfraAvailable);
    assert.equal(evalOff.hasPremiumEntitlement, true);
    assert.equal(evalOff.canUseCloudKeyVault, false);
    assert.equal(evalOff.canUseMultiDeviceSync, false);
    assert.equal(evalOff.shouldCreateSyncOutbox, false);
    assert.equal(evalOff.effectiveAiTransport, 'direct_browser');

    assert.throws(
      () => assertCloudCapabilityAllowed('cloud_api_key_vault', premiumCloudOff, futureInfraAvailable),
      (err: unknown) => err instanceof CapabilityDeniedError && err.reason === 'consent_not_enabled',
    );
    assert.throws(
      () => assertCloudCapabilityAllowed('multi_device_sync', premiumCloudOff, futureInfraAvailable),
      (err: unknown) => err instanceof CapabilityDeniedError && err.reason === 'consent_not_enabled',
    );
  });

  it('3. Cloud API Key Vault and Multi-Device Sync are strictly independent; sensitive data requires explicit consent', () => {
    // Vault only (Sync off)
    const vaultOnly: ProductCapabilityState = {
      planTier: 'premium',
      hasPremiumEntitlement: true,
      cloudKeyVaultEnabled: true,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      requestedAiTransport: 'direct_browser',
    };
    const evalVaultOnly = evaluateProductCapabilities(vaultOnly, futureInfraAvailable);
    assert.equal(evalVaultOnly.canUseCloudKeyVault, true);
    assert.equal(evalVaultOnly.canUseMultiDeviceSync, false);
    assert.equal(evalVaultOnly.shouldCreateSyncOutbox, false);

    // Sync only (Vault off, sensitive opt-ins off)
    const syncOnly: ProductCapabilityState = {
      planTier: 'premium',
      hasPremiumEntitlement: true,
      cloudKeyVaultEnabled: false,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      requestedAiTransport: 'direct_browser',
    };
    const evalSyncOnly = evaluateProductCapabilities(syncOnly, futureInfraAvailable);
    assert.equal(evalSyncOnly.canUseCloudKeyVault, false);
    assert.equal(evalSyncOnly.canUseMultiDeviceSync, true);
    assert.equal(evalSyncOnly.canSyncReflections, false);
    assert.equal(evalSyncOnly.canSyncCoachHistory, false);
    assert.equal(evalSyncOnly.shouldCreateSyncOutbox, true);

    // Sensitive entities remain blocked without explicit consent
    assert.throws(
      () => assertCloudCapabilityAllowed('reflection_sync', syncOnly, futureInfraAvailable),
      (err: unknown) => err instanceof CapabilityDeniedError && err.reason === 'consent_not_enabled',
    );
    const filtered = filterSyncableMutations(
      [
        {
          mutationId: 'm1',
          deviceId: 'dev-1',
          entityType: 'habit',
          entityId: 'h1',
          op: 'upsert',
          baseVersion: 0,
          clientUpdatedAtMs: 1_000,
        },
        {
          mutationId: 'm2',
          deviceId: 'dev-1',
          entityType: 'reflection',
          entityId: 'r1',
          op: 'upsert',
          baseVersion: 0,
          clientUpdatedAtMs: 1_001,
        },
      ],
      evalSyncOnly.syncTier,
      evalSyncOnly.syncPrivacyOptIn,
    );
    assert.deepEqual(
      filtered.map((m) => m.entityType),
      ['habit'],
    );
  });

  it('4. Current source/configuration boundary exposes implemented Sync/E2EE and server-proxy paths while keeping Cloud Vault unavailable', () => {
    const fullyConsentedPremium: ProductCapabilityState = {
      planTier: 'premium',
      hasPremiumEntitlement: true,
      cloudKeyVaultEnabled: true,
      multiDeviceSyncEnabled: true,
      reflectionSyncConsent: true,
      coachHistorySyncConsent: true,
      requestedAiTransport: 'explicit_server_proxy',
    };
    const currentEval = evaluateProductCapabilities(fullyConsentedPremium, CURRENT_RELEASE_CLOUD_AVAILABILITY);
    assert.equal(currentEval.canUseCloudKeyVault, false);
    assert.equal(currentEval.canUseMultiDeviceSync, true);
    assert.equal(currentEval.shouldCreateSyncOutbox, true);
    assert.equal(currentEval.effectiveAiTransport, 'explicit_server_proxy');

    assert.throws(
      () => assertCloudCapabilityAllowed('cloud_api_key_vault', fullyConsentedPremium, CURRENT_RELEASE_CLOUD_AVAILABILITY),
      (err: unknown) => err instanceof CapabilityDeniedError && err.reason === 'infrastructure_not_implemented',
    );
    // Sync is implemented/configured and fully consented; the guard must allow it.
    assert.doesNotThrow(() =>
      assertCloudCapabilityAllowed('multi_device_sync', fullyConsentedPremium, CURRENT_RELEASE_CLOUD_AVAILABILITY),
    );
    assert.doesNotThrow(() =>
      assertCloudCapabilityAllowed('reflection_sync', fullyConsentedPremium, CURRENT_RELEASE_CLOUD_AVAILABILITY),
    );
  });

  it('5. Free Local-First remains zero-cloud even when cloud infrastructure is source-available', () => {
    const free = evaluateProductCapabilities(DEFAULT_FREE_CAPABILITY_STATE, CURRENT_RELEASE_CLOUD_AVAILABILITY);
    assert.equal(free.canUseMultiDeviceSync, false);
    assert.equal(free.shouldCreateSyncOutbox, false);
    assert.equal(free.effectiveAiTransport, 'direct_browser');

    const premiumNoConsent: ProductCapabilityState = {
      planTier: 'premium',
      hasPremiumEntitlement: true,
      cloudKeyVaultEnabled: false,
      multiDeviceSyncEnabled: false,
      reflectionSyncConsent: false,
      coachHistorySyncConsent: false,
      requestedAiTransport: 'direct_browser',
    };
    const evaluated = evaluateProductCapabilities(premiumNoConsent, CURRENT_RELEASE_CLOUD_AVAILABILITY);
    assert.equal(evaluated.canUseMultiDeviceSync, false);
    assert.equal(evaluated.shouldCreateSyncOutbox, false);
  });
});
