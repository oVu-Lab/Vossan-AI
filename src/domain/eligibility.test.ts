import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  JURISDICTION_ELIGIBILITY_REGISTRY,
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  PROVIDER_ELIGIBILITY_POLICY_VERSION,
  PROVIDER_ELIGIBILITY_REGISTRY,
  createCustomProviderEligibilityDeclaration,
  createPremiumAgeOfMajorityDeclaration,
  createPlatformEligibilityDeclaration,
  evaluateCombinedEligibility,
  evaluateLegacyAgeConsentMigration,
  evaluatePlatformEligibility,
  evaluatePremiumPurchaseEligibility,
  evaluateProviderEligibility,
  isValidPremiumAgeOfMajorityDeclaration,
  getAgeBandOptionsForJurisdiction,
  getJurisdictionRule,
  isValidCustomProviderEligibilityDeclaration,
  isValidPlatformEligibilityDeclaration,
  sanitizePlatformEligibilityDeclaration,
  type ProviderEligibilityRule,
} from './eligibility';

describe('Platform Eligibility Engine (L0 Domain)', () => {
  it('replaces universal 18+ with jurisdiction-aware rules and never stores full DOB', () => {
    const usTeen = createPlatformEligibilityDeclaration({
      jurisdictionCode: 'US',
      ageBand: '13_to_15',
      declaredAtIso: '2026-12-01T00:00:00.000Z',
    });

    assert.equal(usTeen.jurisdictionSource, 'user_declared');
    assert.equal(usTeen.assuranceLevel, 'self_declared');
    assert.equal(usTeen.verifiedGuardianConsent, false);
    assert.equal('dateOfBirth' in (usTeen as unknown as Record<string, unknown>), false);
    assert.equal('birthDate' in (usTeen as unknown as Record<string, unknown>), false);

    const cloudResult = evaluatePlatformEligibility({ declaration: usTeen, feature: 'cloud_account' });
    assert.equal(cloudResult.status, 'eligible');
    assert.equal(cloudResult.allowed, true);
    assert.equal(cloudResult.primaryErrorCode, null);
  });

  it('allows eligible minors across verified jurisdictions (DE 16+, NL 16+, FR 15+, ES 14+, IT 14+, SE 13+, KR 14+)', () => {
    const cases: Array<{
      code: string;
      eligibleBand: '13_to_15' | '14_to_15' | '15_to_17' | '16_to_17';
      belowBand: 'under_13' | '13_to_15' | '14_to_15';
    }> = [
      { code: 'DE', eligibleBand: '16_to_17', belowBand: '13_to_15' },
      { code: 'NL', eligibleBand: '16_to_17', belowBand: '13_to_15' },
      { code: 'FR', eligibleBand: '15_to_17', belowBand: '14_to_15' },
      { code: 'ES', eligibleBand: '14_to_15', belowBand: 'under_13' },
      { code: 'IT', eligibleBand: '14_to_15', belowBand: 'under_13' },
      { code: 'SE', eligibleBand: '13_to_15', belowBand: 'under_13' },
      { code: 'KR', eligibleBand: '14_to_15', belowBand: 'under_13' },
    ];

    for (const c of cases) {
      const okDecl = createPlatformEligibilityDeclaration({ jurisdictionCode: c.code, ageBand: c.eligibleBand });
      const okEval = evaluatePlatformEligibility({ declaration: okDecl, feature: 'cloud_account' });
      assert.equal(okEval.status, 'eligible', `${c.code} eligible minor`);
      assert.equal(okEval.allowed, true);

      const belowDecl = createPlatformEligibilityDeclaration({ jurisdictionCode: c.code, ageBand: c.belowBand });
      const belowCloud = evaluatePlatformEligibility({ declaration: belowDecl, feature: 'cloud_account' });
      assert.equal(belowCloud.status, 'guardian_consent_required', `${c.code} below threshold`);
      assert.equal(belowCloud.allowed, false);
      assert.equal(belowCloud.primaryErrorCode, 'GUARDIAN_CONSENT_REQUIRED');
      assert.equal(belowCloud.localOnlyFallbackPermitted, true);

      const belowLocal = evaluatePlatformEligibility({ declaration: belowDecl, feature: 'local_workspace' });
      assert.equal(belowLocal.allowed, true);
      assert.equal(belowLocal.status, 'restricted');
    }
  });

  it('never treats a checkbox as verifiable parental consent for US under-13 users', () => {
    const usChild = createPlatformEligibilityDeclaration({
      jurisdictionCode: 'US',
      ageBand: 'under_13',
    });

    const rule = getJurisdictionRule('US');
    assert.equal(rule?.verifiedGuardianConsentWorkflowAvailable, false);

    for (const feature of [
      'cloud_account',
      'cloud_sync',
      'community',
      'leaderboard',
      'ai_byok_custom',
      'ai_server_proxy',
    ] as const) {
      const res = evaluatePlatformEligibility({ declaration: usChild, feature });
      assert.equal(res.allowed, false);
      assert.equal(res.status, 'guardian_consent_required');
      assert.equal(res.primaryErrorCode, 'GUARDIAN_CONSENT_REQUIRED');
    }

    const localRes = evaluatePlatformEligibility({ declaration: usChild, feature: 'local_workspace' });
    assert.equal(localRes.allowed, true);
  });

  it('restricts cloud/AI for minors in heightened-safeguard jurisdictions (GB, US-CA, CA, AU, BR) while allowing adults', () => {
    for (const code of ['GB', 'US-CA', 'CA', 'AU', 'BR']) {
      const minorDecl = createPlatformEligibilityDeclaration({ jurisdictionCode: code, ageBand: '16_to_17' });
      const minorCloud = evaluatePlatformEligibility({ declaration: minorDecl, feature: 'cloud_account' });
      assert.equal(minorCloud.allowed, false, `${code} minor cloud blocked`);
      assert.equal(minorCloud.status, 'restricted');
      assert.equal(minorCloud.primaryErrorCode, 'PLATFORM_NOT_ELIGIBLE');

      const minorLocal = evaluatePlatformEligibility({ declaration: minorDecl, feature: 'local_workspace' });
      assert.equal(minorLocal.allowed, true);

      const adultDecl = createPlatformEligibilityDeclaration({ jurisdictionCode: code, ageBand: '18_plus' });
      const adultCloud = evaluatePlatformEligibility({ declaration: adultDecl, feature: 'cloud_account' });
      assert.equal(adultCloud.allowed, true, `${code} adult cloud allowed`);
      assert.equal(adultCloud.status, 'eligible');
    }
  });

  it('fails closed on unknown jurisdictions (OTHER) for cloud/AI while allowing local-only workspace', () => {
    const otherAdult = createPlatformEligibilityDeclaration({
      jurisdictionCode: 'OTHER',
      ageBand: '18_plus',
    });

    const cloudEval = evaluatePlatformEligibility({ declaration: otherAdult, feature: 'cloud_account' });
    assert.equal(cloudEval.allowed, false);
    assert.equal(cloudEval.status, 'unknown');
    assert.equal(cloudEval.primaryErrorCode, 'PLATFORM_NOT_ELIGIBLE');

    const aiEval = evaluatePlatformEligibility({ declaration: otherAdult, feature: 'ai_byok_custom' });
    assert.equal(aiEval.allowed, false);
    assert.equal(aiEval.primaryErrorCode, 'PLATFORM_NOT_ELIGIBLE');

    const localEval = evaluatePlatformEligibility({ declaration: otherAdult, feature: 'local_workspace' });
    assert.equal(localEval.allowed, true);
    assert.equal(localEval.status, 'unknown');
  });

  it('requires renewal when declaration is missing or outdated and rejects spoofed declarations', () => {
    const missing = evaluatePlatformEligibility({ declaration: null, feature: 'local_workspace' });
    assert.equal(missing.allowed, false);
    assert.equal(missing.primaryErrorCode, 'PLATFORM_ELIGIBILITY_REQUIRED');

    const stale = {
      ...createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' }),
      policyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION - 1,
    };
    const staleEval = evaluatePlatformEligibility({ declaration: stale, feature: 'cloud_account' });
    assert.equal(staleEval.allowed, false);
    assert.equal(staleEval.requiresRenewal, true);
    assert.equal(staleEval.primaryErrorCode, 'PLATFORM_ELIGIBILITY_REQUIRED');

    const spoofedVpc = {
      ...createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: 'under_13' }),
      verifiedGuardianConsent: true,
    };
    assert.equal(isValidPlatformEligibilityDeclaration(spoofedVpc), false);
    assert.equal(sanitizePlatformEligibilityDeclaration(spoofedVpc), null);

    const spoofedIp = {
      ...createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' }),
      jurisdictionSource: 'ip_inferred',
    };
    assert.equal(sanitizePlatformEligibilityDeclaration(spoofedIp), null);
  });

  it('supports safe migration from legacy 18+ self-declarations without treating them as jurisdiction or VPC', () => {
    const migration = evaluateLegacyAgeConsentMigration(null, {
      confirmed18Plus: true,
      policyVersion: 1,
      acceptedAt: '2026-01-01T00:00:00.000Z',
    });

    assert.equal(migration.hasLegacyAdultConsent, true);
    assert.equal(migration.needsJurisdictionConfirmation, true);

    const afterUpgrade = evaluateLegacyAgeConsentMigration(
      createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' }),
      { confirmed18Plus: true, policyVersion: 1, acceptedAt: '2026-01-01T00:00:00.000Z' },
    );
    assert.equal(afterUpgrade.needsJurisdictionConfirmation, false);
  });

  it('returns jurisdiction-appropriate age band options and registry metadata for all entries', () => {
    assert.ok(JURISDICTION_ELIGIBILITY_REGISTRY.length >= 14);
    const deBands = getAgeBandOptionsForJurisdiction('DE').map((o) => o.band);
    assert.ok(deBands.includes('16_to_17'));
    assert.ok(deBands.includes('18_plus'));
    const frBands = getAgeBandOptionsForJurisdiction('FR').map((o) => o.band);
    assert.ok(frBands.includes('15_to_17'));
  });

  it('requires a versioned age-of-majority declaration for Premium checkout', () => {
    const missing = evaluatePremiumPurchaseEligibility(null);
    assert.equal(missing.allowed, false);
    assert.equal(missing.status, 'declaration_required');
    assert.equal(missing.reasonCode, 'PREMIUM_AGE_DECLARATION_REQUIRED');
    assert.doesNotMatch(missing.notice, /parent or legal guardian/i);

    const declaration = createPremiumAgeOfMajorityDeclaration('2026-12-02T00:00:00.000Z');
    assert.equal(isValidPremiumAgeOfMajorityDeclaration(declaration), true);
    assert.equal(declaration.ageOfMajorityConfirmed, true);
    assert.equal(declaration.policyVersion, 1);
    assert.equal(declaration.declaredAtIso, '2026-12-02T00:00:00.000Z');
    assert.equal('verifiedAge' in (declaration as unknown as Record<string, unknown>), false);

    const accepted = evaluatePremiumPurchaseEligibility(declaration);
    assert.equal(accepted.allowed, true);
    assert.equal(accepted.reasonCode, null);
    assert.match(accepted.notice, /not proof of age/i);

    assert.equal(isValidPremiumAgeOfMajorityDeclaration({ ...declaration, ageOfMajorityConfirmed: false }), false);
    assert.equal(isValidPremiumAgeOfMajorityDeclaration({ ...declaration, policyVersion: 2 }), false);
    assert.equal(isValidPremiumAgeOfMajorityDeclaration({ ...declaration, declaredAtIso: 'not-a-date' }), false);
  });
});

describe('Independent Provider Eligibility Engine (L0 Domain)', () => {
  const usAdult = createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '18_plus' });
  const deTeen16 = createPlatformEligibilityDeclaration({ jurisdictionCode: 'DE', ageBand: '16_to_17' });
  const usTeen13 = createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: '13_to_15' });
  const usChild = createPlatformEligibilityDeclaration({ jurisdictionCode: 'US', ageBand: 'under_13' });

  it('allows Google Gemini for eligible 18+ users across BYOK and server proxy by default', () => {
    assert.equal(PROVIDER_ELIGIBILITY_REGISTRY.gemini.eligibilityStatus, 'verified');

    const byokDecision = evaluateCombinedEligibility({
      platformDeclaration: usAdult,
      feature: 'ai_byok_gemini',
      provider: { providerId: 'gemini', providerKey: 'gemini' },
    });
    assert.equal(byokDecision.allowed, true);
    assert.equal(byokDecision.platform.allowed, true);
    assert.equal(byokDecision.provider?.allowed, true);

    const proxyDecision = evaluateCombinedEligibility({
      platformDeclaration: usAdult,
      feature: 'ai_server_proxy',
      provider: { providerId: 'gemini', providerKey: 'gemini' },
    });
    assert.equal(proxyDecision.allowed, true);
    assert.equal(proxyDecision.provider?.allowed, true);
  });

  it('blocks under-18 users from Google Gemini with PROVIDER_AGE_RESTRICTED', () => {
    const decision = evaluateProviderEligibility({
      providerId: 'gemini',
      platformDeclaration: deTeen16,
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.status, 'not_eligible');
    assert.equal(decision.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');
  });

  it('allows Google Gemini for an 18+ user and never claims Google account age verification', () => {
    const decision = evaluateProviderEligibility({
      providerId: 'gemini',
      platformDeclaration: usAdult,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.status, 'eligible');
    assert.match(decision.message, /Vossan does not verify your Google account age/);
  });

  it('evaluates custom providers independently without inheriting Gemini 18+ restrictions', () => {
    const customDecl = createCustomProviderEligibilityDeclaration({
      providerKey: 'custom:api.example.com',
      providerHost: 'api.example.com',
      providerTermsUrl: 'https://api.example.com/terms',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 16,
      userRegionRestrictedByProvider: false,
    });

    assert.equal(isValidCustomProviderEligibilityDeclaration(customDecl, 'custom:api.example.com'), true);
    assert.equal(customDecl.verifiedByVossan, false);

    // Eligible 16-year-old in Germany can use custom provider with min age 16
    const allowedDecision = evaluateCombinedEligibility({
      platformDeclaration: deTeen16,
      feature: 'ai_byok_custom',
      provider: {
        providerId: 'custom',
        providerKey: 'custom:api.example.com',
        customProviderDeclaration: customDecl,
      },
    });
    assert.equal(allowedDecision.allowed, true);
    assert.equal(allowedDecision.platform.allowed, true);
    assert.equal(allowedDecision.provider?.allowed, true);
    assert.equal(allowedDecision.provider?.verifiedByVossan, false);
  });

  it('fails closed for custom providers when declaration is missing, outdated, unknown age, age-restricted, or region-restricted', () => {
    const missing = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.example.com',
      platformDeclaration: usAdult,
      customProviderDeclaration: null,
    });
    assert.equal(missing.allowed, false);
    assert.equal(missing.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');

    const unknownAge = createCustomProviderEligibilityDeclaration({
      providerKey: 'custom:api.example.com',
      providerHost: 'api.example.com',
      providerMinimumAgeKnown: false,
      providerMinimumAge: null,
    });
    const unknownAgeRes = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.example.com',
      platformDeclaration: usAdult,
      customProviderDeclaration: unknownAge,
    });
    assert.equal(unknownAgeRes.allowed, false);
    assert.equal(unknownAgeRes.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');

    const staleCustom = {
      ...createCustomProviderEligibilityDeclaration({
        providerKey: 'custom:api.example.com',
        providerHost: 'api.example.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 13,
      }),
      policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION - 1,
    };
    const staleRes = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.example.com',
      platformDeclaration: usAdult,
      customProviderDeclaration: staleCustom,
    });
    assert.equal(staleRes.allowed, false);
    assert.equal(staleRes.requiresRenewal, true);
    assert.equal(staleRes.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');

    const regionBlocked = createCustomProviderEligibilityDeclaration({
      providerKey: 'custom:api.example.com',
      providerHost: 'api.example.com',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 13,
      userRegionRestrictedByProvider: true,
    });
    const regionRes = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.example.com',
      platformDeclaration: usAdult,
      customProviderDeclaration: regionBlocked,
    });
    assert.equal(regionRes.allowed, false);
    assert.equal(regionRes.primaryErrorCode, 'PROVIDER_REGION_RESTRICTED');

    const adultCustom = createCustomProviderEligibilityDeclaration({
      providerKey: 'custom:api.example.com',
      providerHost: 'api.example.com',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 18,
    });
    const ageRes = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.example.com',
      platformDeclaration: usTeen13,
      customProviderDeclaration: adultCustom,
    });
    assert.equal(ageRes.allowed, false);
    assert.equal(ageRes.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');
  });

  it('never allows switching AI providers to bypass a platform-level restriction', () => {
    const permissiveCustom = createCustomProviderEligibilityDeclaration({
      providerKey: 'custom:open.example.com',
      providerHost: 'open.example.com',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 0,
      userRegionRestrictedByProvider: false,
    });

    const decision = evaluateCombinedEligibility({
      platformDeclaration: usChild,
      feature: 'ai_byok_custom',
      provider: {
        providerId: 'custom',
        providerKey: 'custom:open.example.com',
        customProviderDeclaration: permissiveCustom,
      },
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.platform.allowed, false);
    assert.equal(decision.provider, null);
    assert.equal(decision.primaryErrorCode, 'GUARDIAN_CONSENT_REQUIRED');
  });

  it('evaluates verified custom provider rules independently and enforces guardian-consent and region boundaries', () => {
    const verified16Provider: ProviderEligibilityRule = {
      providerId: 'custom',
      displayName: 'Verified 16+ Provider',
      minimumAge: 16,
      supportedRegions: ['DE', 'US', 'FR'],
      restrictedRegions: ['KP'],
      requiresAdultAccount: false,
      requiresGuardianConsent: false,
      audienceRestrictions: ['Users must be 16 or older.'],
      usagePurposeRestrictions: [],
      accountRequirements: ['Requires external provider account.'],
      clientApplicationRestrictions: [],
      eligibilityStatus: 'verified',
      restrictionReason: 'Verified 16+ Provider requires users to be 16 or older in supported regions.',
      policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      officialTermsUrl: 'https://verified16.example/terms',
      lastReviewedAt: '2026-12-02',
      reviewNotes: 'Test verified provider rule.',
    };

    const verifiedGuardianProvider: ProviderEligibilityRule = {
      ...verified16Provider,
      displayName: 'Verified Guardian-Consent Provider',
      minimumAge: 13,
      requiresGuardianConsent: true,
    };

    const unknownRegistryProvider: ProviderEligibilityRule = {
      ...verified16Provider,
      displayName: 'Unverified Provider',
      minimumAge: null,
      eligibilityStatus: 'unknown',
      restrictionReason: 'Provider policy has not been reviewed.',
    };

    const options = {
      verifiedCustomProviderRules: {
        'custom:verified16.example': verified16Provider,
        'custom:guardian.example': verifiedGuardianProvider,
        'custom:unknown.example': unknownRegistryProvider,
      },
    };

    // Eligible 16-17 German minor allowed on verified 16+ provider
    const deOk = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:verified16.example',
      platformDeclaration: deTeen16,
      options,
    });
    assert.equal(deOk.allowed, true);
    assert.equal(deOk.verificationStatus, 'verified');

    // 13-15 US minor blocked on verified 16+ provider
    const usTooYoung = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:verified16.example',
      platformDeclaration: usTeen13,
      options,
    });
    assert.equal(usTooYoung.allowed, false);
    assert.equal(usTooYoung.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');

    // Minor blocked on provider requiring separate guardian consent (Vossan does not satisfy provider guardian consent)
    const guardianBlocked = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:guardian.example',
      platformDeclaration: deTeen16,
      options,
    });
    assert.equal(guardianBlocked.allowed, false);
    assert.equal(guardianBlocked.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');
    assert.match(guardianBlocked.message, /Guardian consent for Vossan does not satisfy/i);

    // Unknown provider in registry fails closed
    const unknownBlocked = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:unknown.example',
      platformDeclaration: usAdult,
      options,
    });
    assert.equal(unknownBlocked.allowed, false);
    assert.equal(unknownBlocked.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');

    // Built-in registry entries expose explicit restrictionReason
    assert.ok(PROVIDER_ELIGIBILITY_REGISTRY.gemini.restrictionReason);
    assert.ok(PROVIDER_ELIGIBILITY_REGISTRY.custom.restrictionReason);
  });

  it('keeps platform, provider, and Premium purchase eligibility strictly separate', () => {
    // 16-17 in Germany: eligible for Vossan platform & cloud, blocked from Gemini (18+);
    // Premium depends on its own age-of-majority declaration, not the platform age band.
    const platformCloud = evaluatePlatformEligibility({ declaration: deTeen16, feature: 'cloud_account' });
    const geminiEval = evaluateProviderEligibility({ providerId: 'gemini', platformDeclaration: deTeen16 });
    const purchaseEval = evaluatePremiumPurchaseEligibility(createPremiumAgeOfMajorityDeclaration());

    assert.equal(platformCloud.allowed, true);
    assert.equal(geminiEval.allowed, false);
    assert.equal(geminiEval.primaryErrorCode, 'PROVIDER_AGE_RESTRICTED');
    assert.equal(purchaseEval.layer, 'premium_purchase');
    assert.equal(purchaseEval.allowed, true);
    assert.equal(purchaseEval.reasonCode, null);

    assert.equal(
      evaluatePremiumPurchaseEligibility({ ageOfMajorityConfirmed: true, policyVersion: 1 }).allowed,
      false,
    );
  });
});
