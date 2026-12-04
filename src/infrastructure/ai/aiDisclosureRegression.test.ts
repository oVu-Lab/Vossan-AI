import assert from 'node:assert/strict';
import test from 'node:test';

import { ThirdPartyAIDisclosureGate } from '../../application/aiDisclosureGate';
import {
  EligibilityError,
  createProviderEligibilityDeclaration,
  type ProviderEligibilityRule,
} from '../../domain/eligibility';
import {
  buildDisclosureStorageKey,
  buildProviderIdentityKey,
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  revokeDisclosureConsent,
  THIRD_PARTY_DISCLOSURE_VERSION,
  ThirdPartyDisclosureRequiredError,
  type ProviderIdentityInput,
  type ThirdPartyDisclosureMap,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';
import { DirectBrowserAIProvider } from './directBrowserAIProvider';
import { HttpGeminiProvider } from './httpGeminiProvider';

const SYNTHETIC_GEMINI_KEY = ['AI', 'za', 'SyDisclosureRegression000000001'].join('');
const GEMINI: ProviderIdentityInput = { provider: 'gemini' };
const CUSTOM_A: ProviderIdentityInput = { provider: 'custom', customBaseUrl: 'https://api.provider-a.example/v1' };
const CUSTOM_B: ProviderIdentityInput = { provider: 'custom', customBaseUrl: 'https://api.provider-b.example/v1' };

function createApprovedTestGate(): ThirdPartyAIDisclosureGate {
  const gemini = createProviderEligibilityDeclaration({
    providerKey: 'gemini:google',
    providerHost: 'generativelanguage.googleapis.com',
    providerMinimumAgeKnown: true,
    providerMinimumAge: 18,
    verifiedByVossan: true,
  });
  const customAKey = buildProviderIdentityKey(CUSTOM_A);
  const customBKey = buildProviderIdentityKey(CUSTOM_B);
  const providerEligibility = {
    'gemini:google': gemini,
    [customAKey]: createProviderEligibilityDeclaration({
      providerKey: customAKey,
      providerHost: 'api.provider-a.example',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 13,
      userRegionRestrictedByProvider: false,
    }),
    [customBKey]: createProviderEligibilityDeclaration({
      providerKey: customBKey,
      providerHost: 'api.provider-b.example',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 13,
      userRegionRestrictedByProvider: false,
    }),
  };
  const rule = (host: string): ProviderEligibilityRule => ({
    providerId: 'custom',
    displayName: host,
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
    officialTermsUrl: `https://${host}/terms`,
    lastReviewedAt: '2026-12-02',
    reviewNotes: 'Synthetic test provider.',
  });
  return new ThirdPartyAIDisclosureGate(undefined, providerEligibility, {
    operatorApprovedProviders: { gemini: true },
    verifiedProviderRules: {
      [customAKey]: rule('api.provider-a.example'),
      [customBKey]: rule('api.provider-b.example'),
    },
  });
}

function memoryStorage(): {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
} {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function okGenerateResponse(): Response {
  return jsonResponse({
    candidates: [{ content: { parts: [{ text: 'ok' }] } }],
    choices: [{ message: { content: 'ok' } }],
    text: 'ok',
    model: 'test-model',
  });
}

function recordFor(
  provider: ProviderIdentityInput,
  purpose: ThirdPartyDisclosurePurpose,
  version: number | undefined,
): ThirdPartyDisclosureMap {
  const providerKey = buildProviderIdentityKey(provider);
  const key = buildDisclosureStorageKey(providerKey, purpose);
  const record: { providerKey: string; purpose: ThirdPartyDisclosurePurpose; consentedAt: string; disclosureVersion?: number } = {
    providerKey,
    purpose,
    consentedAt: '2026-12-01T00:00:00.000Z',
  };
  if (version !== undefined) record.disclosureVersion = version;
  return { [key]: record as ThirdPartyDisclosureMap[string] };
}

test('disclosure version validation rejects missing and outdated records and accepts the current version', () => {
  const purpose = 'coach_conversation';
  const missing = recordFor(GEMINI, purpose, undefined);
  const outdated = recordFor(GEMINI, purpose, THIRD_PARTY_DISCLOSURE_VERSION - 1);
  const current = recordFor(GEMINI, purpose, THIRD_PARTY_DISCLOSURE_VERSION);

  assert.equal(hasValidDisclosureConsent(missing, GEMINI, purpose), false);
  assert.equal(hasValidDisclosureConsent(outdated, GEMINI, purpose), false);
  assert.equal(hasValidDisclosureConsent(current, GEMINI, purpose), true);

  const granted = recordDisclosureConsent(undefined, GEMINI, purpose, '2026-12-01T01:00:00.000Z');
  const key = buildDisclosureStorageKey(buildProviderIdentityKey(GEMINI), purpose);
  assert.equal(granted[key].disclosureVersion, THIRD_PARTY_DISCLOSURE_VERSION);
  assert.equal(hasValidDisclosureConsent(granted, GEMINI, purpose), true);
});

test('consent is provider- and endpoint-scoped, and revocation blocks subsequent requests', () => {
  const gate = createApprovedTestGate();
  const geminiOnly = recordDisclosureConsent(undefined, GEMINI, 'coach_conversation');
  gate.setConsentRecords(geminiOnly);

  assert.equal(gate.isAllowed(GEMINI, 'coach_conversation'), true);
  assert.equal(gate.isAllowed(CUSTOM_A, 'coach_conversation'), false);
  assert.equal(gate.isAllowed(GEMINI, 'image_analysis'), false);

  const customAOnly = recordDisclosureConsent(undefined, CUSTOM_A, 'coach_conversation');
  const bothGate = createApprovedTestGate();
  bothGate.setConsentRecords(customAOnly);
  assert.equal(bothGate.isAllowed(CUSTOM_A, 'coach_conversation'), true);
  assert.equal(bothGate.isAllowed(CUSTOM_B, 'coach_conversation'), false);

  const revoked = revokeDisclosureConsent(customAOnly, CUSTOM_A, 'coach_conversation');
  bothGate.setConsentRecords(revoked);
  assert.equal(bothGate.isAllowed(CUSTOM_A, 'coach_conversation'), false);
  assert.throws(
    () => bothGate.assertAllowed(CUSTOM_A, 'coach_conversation'),
    ThirdPartyDisclosureRequiredError,
  );
});

test('default gate allows consented 18+ Gemini BYOK and blocks undeclared custom provider with PROVIDER_POLICY_UNKNOWN before network I/O', async () => {
  let outbound = 0;
  const gemini = createProviderEligibilityDeclaration({
    providerKey: 'gemini:google',
    providerHost: 'generativelanguage.googleapis.com',
    providerMinimumAgeKnown: true,
    providerMinimumAge: 18,
    verifiedByVossan: true,
  });
  const defaultGate = new ThirdPartyAIDisclosureGate(
    recordDisclosureConsent(recordDisclosureConsent(undefined, GEMINI, 'coach_conversation'), CUSTOM_A, 'coach_conversation'),
    { 'gemini:google': gemini },
  );
  const provider = new DirectBrowserAIProvider({
    storage: memoryStorage(),
    disclosureGate: defaultGate,
    fetchImpl: async () => {
      outbound += 1;
      return okGenerateResponse();
    },
  });
  await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });

  const health = await provider.testConnection({ provider: 'gemini' });
  assert.equal(health.connected, true);
  assert.equal(outbound, 1, 'consented eligible 18+ Gemini BYOK must reach provider');

  await assert.rejects(
    () => provider.fetchCustomModels({ baseUrl: CUSTOM_A.customBaseUrl }),
    (err: unknown) => err instanceof EligibilityError && err.code === 'PROVIDER_POLICY_UNKNOWN',
  );
  assert.equal(outbound, 1, 'blocked custom provider eligibility must produce zero additional outbound requests');
});

test('blocked gate dispatch reports the provider and purpose to the disclosure UI boundary', () => {
  const globalRecord = globalThis as Record<string, unknown>;
  const previousWindow = globalRecord.window;
  const events: Event[] = [];
  globalRecord.window = {
    dispatchEvent(event: Event) {
      events.push(event);
      return true;
    },
  };

  try {
    const gate = createApprovedTestGate();
    assert.throws(
      () => gate.assertAllowed(GEMINI, 'image_analysis'),
      ThirdPartyDisclosureRequiredError,
    );
    assert.equal(events.length, 1);
    assert.equal((events[0] as CustomEvent).type, 'vossan:ai-disclosure-required');
    assert.deepEqual((events[0] as CustomEvent).detail, {
      provider: GEMINI,
      purpose: 'image_analysis',
    });
  } finally {
    globalRecord.window = previousWindow;
  }
});

test('disclosure records contain provider identity metadata only and no credential-like fields', () => {
  const syntheticKey = 'AQ.disclosure-regression-secret-1234567890';
  const records = recordDisclosureConsent(
    undefined,
    { provider: 'custom', customBaseUrl: 'https://api.provider-a.example/v1' },
    'coach_conversation',
  );
  const serialized = JSON.stringify(records);

  assert.ok(!serialized.includes(syntheticKey));
  assert.ok(!/api[-_]?key|secret|token|password|passphrase|authorization|cookie/i.test(serialized));
  assert.deepEqual(Object.keys(Object.values(records)[0] ?? {}).sort(), [
    'consentedAt',
    'disclosureVersion',
    'providerKey',
    'purpose',
  ]);
});

test('stale cached consent cannot authorize a provider after a withdrawal sync replaces the gate records', async () => {
  let outbound = 0;
  const gate = createApprovedTestGate();
  const direct = new DirectBrowserAIProvider({
    storage: memoryStorage(),
    disclosureGate: gate,
    fetchImpl: async () => {
      outbound += 1;
      return okGenerateResponse();
    },
  });
  await direct.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });
  const staleRecords = recordDisclosureConsent(undefined, GEMINI, 'coach_conversation');
  gate.setConsentRecords(staleRecords);

  const withdrawn = revokeDisclosureConsent(staleRecords, GEMINI, 'coach_conversation');
  assert.equal(Object.keys(withdrawn).length, 0);
  gate.setConsentRecords(withdrawn);

  await assert.rejects(
    () =>
      direct.generate({
        capabilityId: 'short_summary',
        systemInstruction: '',
        prompt: 'stale authorized request',
      }),
    ThirdPartyDisclosureRequiredError,
  );
  assert.equal(outbound, 0, 'stale in-memory consent must not authorize a direct provider request');

  const proxy = new HttpGeminiProvider({
    disclosureGate: gate,
    fetchImpl: async () => {
      outbound += 1;
      return jsonResponse({ text: 'ok' });
    },
  });
  await assert.rejects(
    () =>
      proxy.classifyCoachTurn({
        currentMessage: 'stale authorized classification',
        compactHistory: [],
        contextOverview: {
          hasGoals: false,
          hasHabits: false,
          hasTasks: false,
          hasReflections: false,
          hasWorkouts: false,
          hasNutrition: false,
          focusAreas: [],
        },
      }),
    ThirdPartyDisclosureRequiredError,
  );
  assert.equal(outbound, 0, 'stale in-memory consent must not authorize a proxy provider request');
});

test('direct provider blocks testConnection before network I/O without valid consent', async () => {
  let outbound = 0;
  const gate = createApprovedTestGate();
  const provider = new DirectBrowserAIProvider({
    storage: memoryStorage(),
    disclosureGate: gate,
    fetchImpl: async () => {
      outbound += 1;
      return okGenerateResponse();
    },
  });
  await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });

  await assert.rejects(() => provider.testConnection({ provider: 'gemini' }), ThirdPartyDisclosureRequiredError);
  assert.equal(outbound, 0, 'denied connection test must produce zero outbound requests');

  gate.setConsentRecords(recordDisclosureConsent(undefined, GEMINI, 'coach_conversation'));
  const health = await provider.testConnection({ provider: 'gemini' });
  assert.equal(health.connected, true);
  assert.equal(outbound, 1, 'consented connection test must reach the mocked provider boundary');
});

test('direct provider blocks fetchCustomModels before network I/O without valid consent and keeps custom endpoints isolated', async () => {
  let outbound = 0;
  const gate = createApprovedTestGate();
  const provider = new DirectBrowserAIProvider({
    storage: memoryStorage(),
    disclosureGate: gate,
    fetchImpl: async () => {
      outbound += 1;
      return jsonResponse({ data: [{ id: 'model-a', name: 'Model A' }] });
    },
  });

  await assert.rejects(
    () => provider.fetchCustomModels({ baseUrl: CUSTOM_A.customBaseUrl }),
    ThirdPartyDisclosureRequiredError,
  );
  assert.equal(outbound, 0, 'denied model discovery must produce zero outbound requests');

  gate.setConsentRecords(recordDisclosureConsent(undefined, GEMINI, 'coach_conversation'));
  await assert.rejects(
    () => provider.fetchCustomModels({ baseUrl: CUSTOM_A.customBaseUrl }),
    ThirdPartyDisclosureRequiredError,
  );
  assert.equal(outbound, 0, 'Gemini consent must not authorize a custom endpoint');

  gate.setConsentRecords(recordDisclosureConsent(undefined, CUSTOM_A, 'coach_conversation'));
  const result = await provider.fetchCustomModels({ baseUrl: CUSTOM_A.customBaseUrl });
  assert.equal(result.models[0]?.id, 'model-a');
  assert.equal(outbound, 1);

  await assert.rejects(
    () => provider.fetchCustomModels({ baseUrl: CUSTOM_B.customBaseUrl }),
    ThirdPartyDisclosureRequiredError,
  );
  assert.equal(outbound, 1, 'consent for one custom endpoint must not authorize another endpoint');
});

test('direct provider generation, streaming, classification, and decision evaluation all enforce the gate', async () => {
  const outbound: string[] = [];
  const gate = createApprovedTestGate();
  const provider = new DirectBrowserAIProvider({
    storage: memoryStorage(),
    disclosureGate: gate,
    fetchImpl: async (input) => {
      outbound.push(String(input));
      return okGenerateResponse();
    },
  });
  await provider.saveConfig({ provider: 'gemini', geminiApiKey: SYNTHETIC_GEMINI_KEY });

  await assert.rejects(
    () =>
      provider.generate({
        capabilityId: 'daily_plan_generator',
        systemInstruction: '',
        prompt: 'private prompt',
      }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () =>
      provider.streamChat({
        capabilityId: 'personal_coach_chat',
        systemInstruction: '',
        messages: [{ role: 'user', content: 'private message' }],
        onDelta: () => {},
      }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () =>
      provider.classifyCoachTurn({
        currentMessage: 'private classification',
        compactHistory: [],
        contextOverview: {
          hasGoals: false,
          hasHabits: false,
          hasTasks: false,
          hasReflections: false,
          hasWorkouts: false,
          hasNutrition: false,
          focusAreas: [],
        },
      }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () => provider.evaluateDecisions({} as never),
    ThirdPartyDisclosureRequiredError,
  );
  assert.equal(outbound.length, 0, 'no generation, streaming, classification, or decision request may leave the device');

  gate.setConsentRecords(recordDisclosureConsent(undefined, GEMINI, 'coach_conversation'));
  const generated = await provider.generate({
    capabilityId: 'short_summary',
    systemInstruction: '',
    prompt: 'public test prompt',
    selectedModel: 'test-model',
  });
  assert.equal(generated.text, 'ok');
  assert.equal(outbound.length, 1, 'consented generation uses the mocked network boundary');
});

test('HTTP proxy blocks testConnection, model discovery, generation, streaming, and classification before network I/O', async () => {
  const outbound: string[] = [];
  const gate = createApprovedTestGate();
  const provider = new HttpGeminiProvider({
    disclosureGate: gate,
    fetchImpl: async (input) => {
      outbound.push(String(input));
      if (String(input).endsWith('/api/ai/config')) {
        return jsonResponse({
          provider: 'custom',
          gemini: { hasUserKey: false, hasServerDefaultKey: false, configured: false },
          custom: {
            baseUrl: CUSTOM_A.customBaseUrl,
            hasApiKey: true,
            selectedModel: 'model-a',
            discoveredModels: [],
            configured: true,
          },
        });
      }
      return jsonResponse({ text: 'ok', model: 'model-a', connected: true, data: [{ id: 'model-a' }] });
    },
  });
  await provider.getConfig();

  await assert.rejects(
    () => provider.testConnection({ provider: 'custom' }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () => provider.fetchCustomModels({ baseUrl: CUSTOM_A.customBaseUrl }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () =>
      provider.generate({
        capabilityId: 'short_summary',
        systemInstruction: '',
        prompt: 'private prompt',
      }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () =>
      provider.streamChat({
        capabilityId: 'personal_coach_chat',
        systemInstruction: '',
        messages: [{ role: 'user', content: 'private message' }],
        onDelta: () => {},
      }),
    ThirdPartyDisclosureRequiredError,
  );
  await assert.rejects(
    () =>
      provider.classifyCoachTurn({
        currentMessage: 'private classification',
        compactHistory: [],
        contextOverview: {
          hasGoals: false,
          hasHabits: false,
          hasTasks: false,
          hasReflections: false,
          hasWorkouts: false,
          hasNutrition: false,
          focusAreas: [],
        },
      }),
    ThirdPartyDisclosureRequiredError,
  );
  assert.deepEqual(outbound, ['/api/ai/config'], 'only config setup may occur before consent');

  gate.setConsentRecords(recordDisclosureConsent(undefined, CUSTOM_A, 'coach_conversation'));
  const health = await provider.testConnection({ provider: 'custom' });
  assert.equal(health.connected, true);
  assert.ok(outbound.some((url) => url.includes('/api/ai/test')));
});

