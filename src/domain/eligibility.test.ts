import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PREMIUM_PURCHASE_POLICY_VERSION,
  PROVIDER_ELIGIBILITY_POLICY_VERSION,
  createPremiumAgeOfMajorityDeclaration,
  createProviderEligibilityDeclaration,
  evaluateCombinedEligibility,
  evaluatePremiumPurchaseEligibility,
  evaluateProviderEligibility,
  isValidPremiumAgeOfMajorityDeclaration,
  isValidProviderEligibilityDeclaration,
  resolveProviderEligibilityDeclaration,
  sanitizeProviderEligibilityDeclaration,
  type ProviderEligibilityRule,
} from './eligibility';

const GEMINI_DECLARATION = createProviderEligibilityDeclaration({
  providerKey: 'gemini:google',
  providerHost: 'generativelanguage.googleapis.com',
  providerMinimumAgeKnown: true,
  providerMinimumAge: 18,
  verifiedByVossan: true,
  declaredAtIso: '2026-12-02T12:00:00.000Z',
});

const CUSTOM_DECLARATION = createProviderEligibilityDeclaration({
  providerKey: 'custom:api.example.com',
  providerHost: 'api.example.com',
  providerMinimumAgeKnown: true,
  providerMinimumAge: 16,
  providerTermsUrl: 'https://api.example.com/terms',
  declaredAtIso: '2026-12-02T12:00:00.000Z',
});

function verifiedCustomRule(overrides: Partial<ProviderEligibilityRule> = {}): ProviderEligibilityRule {
  return {
    providerId: 'custom',
    displayName: 'Example Provider',
    minimumAge: 16,
    supportedRegions: 'user_declared',
    restrictedRegions: [],
    requiresAdultAccount: false,
    requiresGuardianConsent: false,
    audienceRestrictions: ['Provider terms require users to be 16 or older.'],
    usagePurposeRestrictions: [],
    accountRequirements: [],
    clientApplicationRestrictions: [],
    eligibilityStatus: 'verified',
    restrictionReason: null,
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    officialTermsUrl: 'https://api.example.com/terms',
    lastReviewedAt: '2026-12-02',
    reviewNotes: 'Verified test fixture.',
    ...overrides,
  };
}

test('non-AI features have no platform eligibility declaration requirement', () => {
  const local = evaluateCombinedEligibility({ feature: 'local_workspace' });
  const cloud = evaluateCombinedEligibility({ feature: 'cloud_sync' });
  assert.equal(local.allowed, true);
  assert.equal(cloud.allowed, true);
  assert.equal(local.provider, null);
  assert.equal(cloud.provider, null);
});

test('Gemini fails closed with GEMINI_ELIGIBILITY_REQUIRED without a provider declaration', () => {
  const result = evaluateProviderEligibility({ providerId: 'gemini' });
  assert.equal(result.allowed, false);
  assert.equal(result.status, 'not_eligible');
  assert.equal(result.primaryErrorCode, 'GEMINI_ELIGIBILITY_REQUIRED');
  assert.match(result.message, /18\+ eligibility confirmation has not been completed/i);
  assert.match(result.message, /Open AI Setup/i);
});

test('resolveProviderEligibilityDeclaration normalizes legacy gemini provider keys consistently', () => {
  const legacyKeyDecl = createProviderEligibilityDeclaration({
    providerKey: 'gemini',
    providerHost: 'generativelanguage.googleapis.com',
    providerMinimumAgeKnown: true,
    providerMinimumAge: 18,
    verifiedByVossan: true,
    declaredAtIso: '2026-12-02T12:00:00.000Z',
  });
  const resolved = resolveProviderEligibilityDeclaration({ gemini: legacyKeyDecl }, 'gemini:google');
  assert.ok(resolved);
  assert.equal(resolved.providerKey, 'gemini:google');
  assert.equal(
    evaluateProviderEligibility({ providerId: 'gemini', providerKey: 'gemini:google', declaration: resolved }).allowed,
    true,
  );
});

test('Gemini permits only an explicit 18+ provider-scoped declaration', () => {
  const result = evaluateCombinedEligibility({
    feature: 'ai_byok_gemini',
    provider: {
      providerId: 'gemini',
      providerKey: 'gemini:google',
      declaration: GEMINI_DECLARATION,
    },
  });
  assert.equal(result.allowed, true);
  assert.equal(result.status, 'eligible');
  assert.equal(result.provider?.verifiedByVossan, true);
});

test('Gemini rejects a declaration below its independent minimum age', () => {
  const underage = createProviderEligibilityDeclaration({
    providerKey: 'gemini:google',
    providerHost: 'generativelanguage.googleapis.com',
    providerMinimumAgeKnown: true,
    providerMinimumAge: 17,
  });
  const result = evaluateProviderEligibility({
    providerId: 'gemini',
    declaration: underage,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');
});

test('Gemini rejects a declaration that reports a provider-restricted region', () => {
  const restricted = createProviderEligibilityDeclaration({
    providerKey: 'gemini:google',
    providerHost: 'generativelanguage.googleapis.com',
    providerMinimumAgeKnown: true,
    providerMinimumAge: 18,
    userRegionRestrictedByProvider: true,
  });
  const result = evaluateProviderEligibility({
    providerId: 'gemini',
    declaration: restricted,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.primaryErrorCode, 'PROVIDER_REGION_RESTRICTED');
});

test('custom providers remain fail-closed when Vossan has not verified their terms', () => {
  const missing = evaluateProviderEligibility({
    providerId: 'custom',
    providerKey: 'custom:api.example.com',
  });
  assert.equal(missing.allowed, false);
  assert.equal(missing.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');

  const declared = evaluateProviderEligibility({
    providerId: 'custom',
    providerKey: 'custom:api.example.com',
    declaration: CUSTOM_DECLARATION,
  });
  assert.equal(declared.allowed, false);
  assert.equal(declared.primaryErrorCode, 'PROVIDER_REVIEW_REQUIRED');
  assert.equal(declared.verifiedByVossan, false);
});

test('custom providers use their own verified minimum age, not Gemini 18+', () => {
  const result = evaluateProviderEligibility({
    providerId: 'custom',
    providerKey: 'custom:api.example.com',
    declaration: CUSTOM_DECLARATION,
    options: {
      verifiedProviderRules: {
        'custom:api.example.com': verifiedCustomRule(),
      },
    },
  });
  assert.equal(result.allowed, true);
  assert.equal(result.rule.minimumAge, 16);
});

test('custom provider declarations that do not meet verified terms are rejected', () => {
  const adultOnly = verifiedCustomRule({
    minimumAge: 18,
    requiresAdultAccount: true,
  });
  const result = evaluateProviderEligibility({
    providerId: 'custom',
    providerKey: 'custom:api.example.com',
    declaration: CUSTOM_DECLARATION,
    options: {
      verifiedProviderRules: {
        'custom:api.example.com': adultOnly,
      },
    },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');
});

test('unknown custom provider age policy blocks external transmission', () => {
  const unknownAge = createProviderEligibilityDeclaration({
    providerKey: 'custom:api.example.com',
    providerHost: 'api.example.com',
    providerMinimumAgeKnown: false,
    providerMinimumAge: null,
  });
  const result = evaluateProviderEligibility({
    providerId: 'custom',
    providerKey: 'custom:api.example.com',
    declaration: unknownAge,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');
});

test('provider declarations are versioned, sanitized, and provider-key bound', () => {
  assert.equal(isValidProviderEligibilityDeclaration(GEMINI_DECLARATION, 'gemini:google'), true);
  assert.equal(isValidProviderEligibilityDeclaration(GEMINI_DECLARATION, 'custom:api.example.com'), false);
  assert.equal(
    isValidProviderEligibilityDeclaration({
      ...GEMINI_DECLARATION,
      policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION - 1,
    }),
    false,
  );
  const sanitized = sanitizeProviderEligibilityDeclaration({
    ...GEMINI_DECLARATION,
    providerHost: '  GENERATIVELANGUAGE.GOOGLEAPIS.COM ',
  });
  assert.equal(sanitized?.providerHost, 'generativelanguage.googleapis.com');
});

test('Premium purchase requires only the checkout-time age-of-majority declaration', () => {
  const missing = evaluatePremiumPurchaseEligibility(null);
  assert.equal(missing.allowed, false);
  assert.equal(missing.reasonCode, 'PREMIUM_AGE_DECLARATION_REQUIRED');

  const declaration = createPremiumAgeOfMajorityDeclaration('2026-12-02T12:00:00.000Z');
  assert.equal(isValidPremiumAgeOfMajorityDeclaration(declaration), true);
  const valid = evaluatePremiumPurchaseEligibility(declaration);
  assert.equal(valid.allowed, true);
  assert.equal(valid.status, 'eligible');
  assert.equal(declaration.policyVersion, PREMIUM_PURCHASE_POLICY_VERSION);
});
