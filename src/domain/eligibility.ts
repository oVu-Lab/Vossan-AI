/**
 * AI Provider & Premium Purchase Eligibility Engine (L0 Domain — Pure TypeScript).
 *
 * Architectural separation:
 * 1. Provider Eligibility Layer: Independent third-party AI provider policy evaluation.
 *    Eligibility is evaluated only when a user connects to or uses a specific provider.
 * 2. Premium Purchase Layer: A versioned age-of-majority self-declaration requested only
 *    when the user initiates a Premium purchase.
 *
 * Security & Honesty Invariants:
 * - ZERO React, Dexie, network, IP geolocation, or browser storage dependencies.
 * - Never collects full dates of birth or a global country/age declaration.
 * - Never infers legal jurisdiction from IP geolocation.
 * - Never treats a self-declaration as verified age assurance.
 * - Never interprets unknown or unverified provider policies as permission.
 * - Never imposes one provider's age restriction on another provider or on Vossan itself.
 */

export const PROVIDER_ELIGIBILITY_POLICY_VERSION = 2 as const;
export const PREMIUM_PURCHASE_POLICY_VERSION = 1 as const;

export const CUSTOM_PROVIDER_CONFIRMATION_CHECKBOX_TEXT =
  "I confirm I meet this provider's minimum age and terms of use. Many AI providers require users to be 18 or older; if you are under 18, check the provider's rules and get a parent or guardian's permission where required." as const;

export const AI_NON_ADVICE_NOTICE =
  'AI outputs are informational only and are not medical, mental health, or dietary advice.' as const;

export type EligibilityStatus = 'eligible' | 'restricted' | 'unknown' | 'not_eligible';

export type PolicyVerificationStatus =
  | 'verified'
  | 'restricted'
  | 'unknown'
  | 'requires_operator_review';

/**
 * Feature identifiers retained for provider-evaluation call sites.
 * Only the AI feature identifiers are evaluated by this module.
 */
export type PlatformFeatureId =
  | 'local_workspace'
  | 'cloud_account'
  | 'cloud_sync'
  | 'community'
  | 'leaderboard'
  | 'ai_byok_custom'
  | 'ai_byok_gemini'
  | 'ai_server_proxy';

export type EligibilityErrorCode =
  | 'GEMINI_ELIGIBILITY_REQUIRED'
  | 'PROVIDER_AGE_RESTRICTED'
  | 'PROVIDER_REGION_RESTRICTED'
  | 'PROVIDER_POLICY_UNKNOWN'
  | 'PROVIDER_CLIENT_RESTRICTION'
  | 'PROVIDER_REVIEW_REQUIRED';

export interface OfficialLegalSourceReference {
  readonly title: string;
  readonly citation: string;
  readonly url: string;
}

export interface ProviderEligibilityRule {
  readonly providerId: 'gemini' | 'custom';
  readonly displayName: string;
  readonly minimumAge: number | null;
  readonly supportedRegions: readonly string[] | 'global_with_exclusions' | 'user_declared';
  readonly restrictedRegions: readonly string[];
  readonly requiresAdultAccount: boolean | null;
  readonly requiresGuardianConsent: boolean | null;
  readonly audienceRestrictions: readonly string[];
  readonly usagePurposeRestrictions: readonly string[];
  readonly accountRequirements: readonly string[];
  readonly clientApplicationRestrictions: readonly string[];
  readonly eligibilityStatus: PolicyVerificationStatus;
  readonly restrictionReason: string | null;
  readonly policyVersion: number;
  readonly officialTermsUrl: string | null;
  readonly lastReviewedAt: string;
  readonly reviewNotes: string;
}

/**
 * Provider-scoped self-declaration. Stored locally and optionally synchronized to the
 * active server session only when the user connects to or uses that provider.
 *
 * For Gemini the provider's verified 18+ rule is recorded in the declaration; for a
 * custom OpenAI-compatible provider the user records the provider's own terms.
 */
export interface ProviderEligibilityDeclaration {
  readonly providerKey: string;
  readonly providerHost: string;
  readonly providerLabel?: string;
  readonly providerTermsUrl?: string | null;
  readonly reviewedOfficialTerms: true;
  /** Whether the user knows the provider's minimum age requirement */
  readonly providerMinimumAgeKnown: boolean;
  /** Declared provider minimum age (e.g. 13, 16, 18) or null if none stated */
  readonly providerMinimumAge: number | null;
  readonly userRegionRestrictedByProvider: boolean;
  readonly declaredMeetsProviderRequirements: true;
  readonly policyVersion: number;
  readonly declaredAtIso: string;
  /** Honest marker: true only when Vossan has verified the provider's published rules */
  readonly verifiedByVossan: boolean;
}

export interface ProviderEligibilityEvaluation {
  readonly layer: 'provider';
  readonly providerId: 'gemini' | 'custom';
  readonly providerKey: string;
  readonly status: EligibilityStatus;
  readonly allowed: boolean;
  readonly rule: ProviderEligibilityRule;
  readonly verificationStatus: PolicyVerificationStatus;
  readonly verifiedByVossan: boolean;
  readonly reasonCodes: readonly EligibilityErrorCode[];
  readonly primaryErrorCode: EligibilityErrorCode | null;
  readonly requiresRenewal: boolean;
  readonly applicablePolicyVersion: number;
  readonly message: string;
}

export interface CombinedEligibilityDecision {
  readonly status: EligibilityStatus;
  readonly allowed: boolean;
  readonly feature: PlatformFeatureId;
  readonly provider: ProviderEligibilityEvaluation | null;
  readonly reasonCodes: readonly EligibilityErrorCode[];
  readonly primaryErrorCode: EligibilityErrorCode | null;
  readonly applicablePolicyVersions: {
    readonly providerPolicyVersion: number;
  };
  readonly requiresRenewal: boolean;
  readonly message: string;
}

export interface EligibilityEvaluationOptions {
  /**
   * Explicitly disabled by default. Only used by controlled tests or future
   * operator-approved builds after documented contractual clearance.
   */
  readonly operatorApprovedProviders?: Readonly<Partial<Record<'gemini', boolean>>>;
  /**
   * Optional registry of verified third-party custom provider rules keyed by providerKey
   * (for example, `custom:api.example.com`). Unknown providers not present here remain
   * restricted / fail-closed unless explicitly reviewed and declared.
   */
  readonly verifiedProviderRules?: Readonly<Record<string, ProviderEligibilityRule>>;
  /** @deprecated Use verifiedProviderRules. */
  readonly verifiedCustomProviderRules?: Readonly<Record<string, ProviderEligibilityRule>>;
}

export class EligibilityError extends Error {
  readonly code: EligibilityErrorCode;
  readonly status: EligibilityStatus;
  readonly layer: 'provider';
  readonly decision: CombinedEligibilityDecision | ProviderEligibilityEvaluation;

  constructor(
    code: EligibilityErrorCode,
    message: string,
    status: EligibilityStatus,
    layer: 'provider',
    decision: CombinedEligibilityDecision | ProviderEligibilityEvaluation,
  ) {
    super(message);
    this.name = 'EligibilityError';
    this.code = code;
    this.status = status;
    this.layer = layer;
    this.decision = decision;
  }
}

/* -------------------------------------------------------------------------- */
/* Versioned Provider Policy Registry                                         */
/* -------------------------------------------------------------------------- */

export const PROVIDER_ELIGIBILITY_REGISTRY: Readonly<Record<'gemini' | 'custom', ProviderEligibilityRule>> = {
  gemini: {
    providerId: 'gemini',
    displayName: 'Google Gemini API',
    minimumAge: 18,
    supportedRegions: 'global_with_exclusions',
    restrictedRegions: ['CU', 'IR', 'KP', 'SY'],
    requiresAdultAccount: true,
    requiresGuardianConsent: false,
    audienceRestrictions: [
      'API users must be at least 18 years of age under Google Gemini API Additional Terms.',
      'API Clients must not be directed toward or likely to be accessed by individuals under 18.',
    ],
    usagePurposeRestrictions: [
      'Intended for developer and professional/business use rather than general consumer minors.',
      'Subject to Google Generative AI Prohibited Use Policy and restrictions against developing competing models.',
    ],
    accountRequirements: [
      'Requires an eligible Google account and Gemini API key governed by Google’s terms.',
      'Vossan does not verify Google account age or satisfy Google AI Studio’s age requirements.',
    ],
    clientApplicationRestrictions: [
      'Google Gemini API Additional Terms prohibit using the Gemini API as part of an API Client directed toward or likely to be accessed by individuals under the age of 18.',
      'Direct browser Bring-Your-Own-Key (BYOK) calls do not exempt Vossan from API Client eligibility restrictions.',
    ],
    eligibilityStatus: 'verified',
    restrictionReason:
      'Google Gemini API independently requires API users to be 18 or older and restricts sanctioned regions under Google’s terms.',
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    officialTermsUrl: 'https://ai.google.dev/gemini-api/terms',
    lastReviewedAt: '2026-12-02',
    reviewNotes:
      'Enabled only for users who explicitly confirm Google’s 18+ API-user rule and applicable regional terms when connecting Gemini.',
  },
  custom: {
    providerId: 'custom',
    displayName: 'Custom OpenAI-Compatible Provider',
    minimumAge: null,
    supportedRegions: 'user_declared',
    restrictedRegions: [],
    requiresAdultAccount: null,
    requiresGuardianConsent: null,
    audienceRestrictions: [
      'Governed solely by the third-party provider’s own terms of service and acceptable use policy.',
    ],
    usagePurposeRestrictions: [
      'Users must review and comply with their chosen provider’s official terms before connecting.',
    ],
    accountRequirements: [
      'Requires an active endpoint URL and credentials (if required by the chosen provider).',
      'Vossan does not independently verify custom provider policies or user declarations.',
    ],
    clientApplicationRestrictions: [
      'Vossan does not apply Google Gemini’s 18+ or API Client restrictions to independent custom providers.',
    ],
    eligibilityStatus: 'unknown',
    restrictionReason: null,
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    officialTermsUrl: null,
    lastReviewedAt: '2026-12-09',
    reviewNotes:
      'Any custom OpenAI-compatible HTTPS provider is allowed after the user confirms they meet that provider’s minimum age and terms of use. HTTPS-only, SSRF guard, and third-party transmission disclosure remain enforced.',
  },
};

export function getProviderEligibilityRule(providerId: 'gemini' | 'custom'): ProviderEligibilityRule {
  return PROVIDER_ELIGIBILITY_REGISTRY[providerId];
}

/* -------------------------------------------------------------------------- */
/* Declaration Builders & Validators                                          */
/* -------------------------------------------------------------------------- */

export function createProviderEligibilityDeclaration(params: {
  providerKey: string;
  providerHost: string;
  providerLabel?: string;
  providerTermsUrl?: string | null;
  providerMinimumAgeKnown: boolean;
  providerMinimumAge: number | null;
  userRegionRestrictedByProvider?: boolean;
  verifiedByVossan?: boolean;
  declaredAtIso?: string;
}): ProviderEligibilityDeclaration {
  const cleanHost = params.providerHost.trim().toLowerCase();
  const cleanKey = params.providerKey.trim() || `custom:${cleanHost}`;
  const cleanAge =
    params.providerMinimumAgeKnown &&
    typeof params.providerMinimumAge === 'number' &&
    Number.isInteger(params.providerMinimumAge) &&
    params.providerMinimumAge >= 0 &&
    params.providerMinimumAge <= 25
      ? params.providerMinimumAge
      : null;

  return {
    providerKey: cleanKey,
    providerHost: cleanHost,
    ...(params.providerLabel?.trim() ? { providerLabel: params.providerLabel.trim().slice(0, 80) } : {}),
    providerTermsUrl: params.providerTermsUrl?.trim() ? params.providerTermsUrl.trim().slice(0, 500) : null,
    reviewedOfficialTerms: true,
    providerMinimumAgeKnown: Boolean(params.providerMinimumAgeKnown),
    providerMinimumAge: cleanAge,
    userRegionRestrictedByProvider: Boolean(params.userRegionRestrictedByProvider),
    declaredMeetsProviderRequirements: true,
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    declaredAtIso: params.declaredAtIso ?? new Date().toISOString(),
    verifiedByVossan: Boolean(params.verifiedByVossan),
  };
}

export function isValidProviderEligibilityDeclaration(
  value: unknown,
  expectedProviderKey?: string,
  requiredPolicyVersion: number = PROVIDER_ELIGIBILITY_POLICY_VERSION,
): value is ProviderEligibilityDeclaration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  if (rec.reviewedOfficialTerms !== true) return false;
  if (rec.declaredMeetsProviderRequirements !== true) return false;
  if (typeof rec.verifiedByVossan !== 'boolean') return false;
  if (rec.policyVersion !== requiredPolicyVersion) return false;
  if (typeof rec.providerKey !== 'string' || rec.providerKey.trim().length === 0) return false;
  if (expectedProviderKey && rec.providerKey !== expectedProviderKey) return false;
  if (typeof rec.providerHost !== 'string' || rec.providerHost.trim().length === 0) return false;
  if (typeof rec.providerMinimumAgeKnown !== 'boolean') return false;
  if (
    rec.providerMinimumAge !== null &&
    (typeof rec.providerMinimumAge !== 'number' ||
      !Number.isInteger(rec.providerMinimumAge) ||
      rec.providerMinimumAge < 0 ||
      rec.providerMinimumAge > 25)
  ) {
    return false;
  }
  if (typeof rec.userRegionRestrictedByProvider !== 'boolean') return false;
  if (typeof rec.declaredAtIso !== 'string' || Number.isNaN(Date.parse(rec.declaredAtIso))) {
    return false;
  }
  return true;
}

export function sanitizeProviderEligibilityDeclaration(
  value: unknown,
  expectedProviderKey?: string,
): ProviderEligibilityDeclaration | null {
  if (!isValidProviderEligibilityDeclaration(value, expectedProviderKey)) return null;
  const declaration = value;
  return {
    providerKey: declaration.providerKey.trim(),
    providerHost: declaration.providerHost.trim().toLowerCase(),
    ...(declaration.providerLabel?.trim()
      ? { providerLabel: declaration.providerLabel.trim().slice(0, 80) }
      : {}),
    providerTermsUrl: declaration.providerTermsUrl?.trim()
      ? declaration.providerTermsUrl.trim().slice(0, 500)
      : null,
    reviewedOfficialTerms: true,
    providerMinimumAgeKnown: declaration.providerMinimumAgeKnown,
    providerMinimumAge: declaration.providerMinimumAge,
    userRegionRestrictedByProvider: declaration.userRegionRestrictedByProvider,
    declaredMeetsProviderRequirements: true,
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    declaredAtIso: declaration.declaredAtIso,
    verifiedByVossan: declaration.verifiedByVossan,
  };
}

/**
 * Resolves a provider eligibility declaration from a map, honoring canonical keys
 * (`gemini:google`) as well as legacy `gemini` identifiers consistently across
 * browser UI, disclosure gate, cross-tab sync, and server/Worker handlers.
 */
const LEGACY_GEMINI_PROVIDER_KEYS = new Set(['gemini:google', 'gemini', 'google-gemini']);

/**
 * Migrates an older valid Gemini confirmation saved by a previous version (e.g.
 * policyVersion 1 or legacy key 'gemini' / 'google-gemini') into the canonical
 * current declaration shape. Returns null if the record is unreadable, under 18,
 * or marked region-restricted so the UI cleanly prompts re-confirmation.
 */
export function migrateLegacyGeminiDeclaration(
  value: unknown,
): ProviderEligibilityDeclaration | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  if (isValidProviderEligibilityDeclaration(rec)) {
    if (!LEGACY_GEMINI_PROVIDER_KEYS.has(rec.providerKey)) return null;
    return rec.providerKey === 'gemini:google'
      ? rec
      : { ...rec, providerKey: 'gemini:google' };
  }
  const rawKey = typeof rec.providerKey === 'string' ? rec.providerKey.trim() : '';
  if (rawKey && !LEGACY_GEMINI_PROVIDER_KEYS.has(rawKey)) return null;
  if (rec.reviewedOfficialTerms !== true) return null;
  if (rec.declaredMeetsProviderRequirements !== true) return null;
  if (rec.userRegionRestrictedByProvider === true) return null;
  const minAge = rec.providerMinimumAge;
  if (typeof minAge === 'number' && minAge < 18) return null;
  if (minAge !== 18 && minAge !== null && minAge !== undefined) return null;
  const rawPolicyVersion = rec.policyVersion;
  if (
    rawPolicyVersion !== undefined &&
    (typeof rawPolicyVersion !== 'number' ||
      !Number.isInteger(rawPolicyVersion) ||
      rawPolicyVersion < 1 ||
      rawPolicyVersion > PROVIDER_ELIGIBILITY_POLICY_VERSION)
  ) {
    return null;
  }
  const declaredAtIso =
    typeof rec.declaredAtIso === 'string' && !Number.isNaN(Date.parse(rec.declaredAtIso))
      ? rec.declaredAtIso
      : null;
  if (!declaredAtIso) return null;
  return {
    providerKey: 'gemini:google',
    providerHost: 'generativelanguage.googleapis.com',
    providerLabel:
      typeof rec.providerLabel === 'string' && rec.providerLabel.trim()
        ? rec.providerLabel.trim().slice(0, 80)
        : 'Google Gemini API',
    providerTermsUrl:
      typeof rec.providerTermsUrl === 'string' && rec.providerTermsUrl.trim()
        ? rec.providerTermsUrl.trim().slice(0, 500)
        : PROVIDER_ELIGIBILITY_REGISTRY.gemini.officialTermsUrl,
    reviewedOfficialTerms: true,
    providerMinimumAgeKnown: true,
    providerMinimumAge: 18,
    userRegionRestrictedByProvider: false,
    declaredMeetsProviderRequirements: true,
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    declaredAtIso,
    verifiedByVossan: true,
  };
}

export function resolveProviderEligibilityDeclaration(
  records: Readonly<Record<string, ProviderEligibilityDeclaration>> | null | undefined,
  providerKey: string,
): ProviderEligibilityDeclaration | null {
  if (!records) return null;
  const direct = records[providerKey];
  if (direct && isValidProviderEligibilityDeclaration(direct)) {
    return direct;
  }
  if (LEGACY_GEMINI_PROVIDER_KEYS.has(providerKey)) {
    const candidates = [
      records['gemini:google'],
      records.gemini,
      records['google-gemini'],
    ];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const migrated = migrateLegacyGeminiDeclaration(candidate);
      if (migrated) return migrated;
    }
  }
  return null;
}

/** Backward-compatible aliases for existing custom-provider call sites. */
export type CustomProviderEligibilityDeclaration = ProviderEligibilityDeclaration;
export const createCustomProviderEligibilityDeclaration = createProviderEligibilityDeclaration;
export const isValidCustomProviderEligibilityDeclaration = isValidProviderEligibilityDeclaration;

/* -------------------------------------------------------------------------- */
/* Authoritative Provider Evaluation Engine                                   */
/* -------------------------------------------------------------------------- */

export function evaluateProviderEligibility(params: {
  providerId: 'gemini' | 'custom';
  providerKey?: string;
  declaration?: ProviderEligibilityDeclaration | null;
  options?: EligibilityEvaluationOptions;
}): ProviderEligibilityEvaluation {
  const { providerId, options } = params;
  const rule = getProviderEligibilityRule(providerId);
  const providerKey = params.providerKey?.trim() || providerId;
  const declaration = params.declaration ?? null;

  const deny = (
    code: EligibilityErrorCode,
    status: EligibilityStatus,
    message: string,
    verificationStatus: PolicyVerificationStatus = rule.eligibilityStatus,
    effectiveRule: ProviderEligibilityRule = rule,
  ): ProviderEligibilityEvaluation => ({
    layer: 'provider',
    providerId,
    providerKey,
    status,
    allowed: false,
    rule: effectiveRule,
    verificationStatus,
    verifiedByVossan: effectiveRule.eligibilityStatus === 'verified',
    reasonCodes: [code],
    primaryErrorCode: code,
    requiresRenewal: false,
    applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    message,
  });

  if (!declaration || !isValidProviderEligibilityDeclaration(declaration)) {
    if (providerId === 'gemini') {
      return deny(
        'GEMINI_ELIGIBILITY_REQUIRED',
        'not_eligible',
        'Gemini is unavailable because the required 18+ eligibility confirmation has not been completed. Open AI Setup to review the eligibility requirements.',
      );
    }
    return deny(
      'PROVIDER_POLICY_UNKNOWN',
      'unknown',
      'Review your custom AI provider’s official terms and submit a local eligibility declaration before connecting.',
      'unknown',
    );
  }

  if (!declaration.providerMinimumAgeKnown) {
    return deny(
      'PROVIDER_POLICY_UNKNOWN',
      'unknown',
      'Your provider’s age requirements are marked as unknown. Vossan blocks external AI transmission until you confirm the provider’s applicable age policy.',
      'unknown',
    );
  }

  if (declaration.userRegionRestrictedByProvider) {
    return deny(
      'PROVIDER_REGION_RESTRICTED',
      'restricted',
      providerId === 'gemini'
        ? 'Google Gemini API is not available in your declared region under Google’s service restrictions. You can continue using Vossan locally or connect an eligible custom AI provider.'
        : 'You indicated that this custom AI provider is restricted in your region. Choose an eligible provider or continue using Vossan locally.',
      'restricted',
    );
  }

  if (providerId === 'gemini') {
    const operatorApproved = options?.operatorApprovedProviders?.gemini === true;
    if (!operatorApproved && rule.eligibilityStatus === 'requires_operator_review') {
      return deny(
        'PROVIDER_CLIENT_RESTRICTION',
        'restricted',
        'Google Gemini API is currently unavailable in Vossan because Google’s Gemini API Additional Terms prohibit API clients that may be accessed by users under 18. You can use Vossan locally or connect a compatible custom OpenAI-compatible provider.',
        'requires_operator_review',
      );
    }

    if (
      rule.minimumAge !== null &&
      declaration.providerMinimumAge !== null &&
      declaration.providerMinimumAge < rule.minimumAge
    ) {
      return deny(
        'PROVIDER_AGE_RESTRICTED',
        'not_eligible',
        'Google Gemini API requires API users to be 18 or older. Your Gemini eligibility declaration does not meet that requirement.',
      );
    }

    return {
      layer: 'provider',
      providerId: 'gemini',
      providerKey,
      status: 'eligible',
      allowed: true,
      rule,
      verificationStatus: 'verified',
      verifiedByVossan: true,
      reasonCodes: [],
      primaryErrorCode: null,
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message:
        'Google’s service terms impose additional eligibility requirements (18+ API user and applicable regional terms). Vossan does not verify your Google account age.',
    };
  }

  // Independent custom OpenAI-compatible provider evaluation.
  const verifiedRule =
    options?.verifiedProviderRules?.[providerKey] ??
    options?.verifiedCustomProviderRules?.[providerKey] ??
    null;

  if (verifiedRule) {
    if (verifiedRule.eligibilityStatus === 'unknown') {
      return deny(
        'PROVIDER_POLICY_UNKNOWN',
        'unknown',
        verifiedRule.restrictionReason ??
          'This custom AI provider has not yet been verified and remains restricted until its eligibility requirements are reviewed.',
        'unknown',
        verifiedRule,
      );
    }

    if (verifiedRule.eligibilityStatus === 'requires_operator_review') {
      return deny(
        'PROVIDER_REVIEW_REQUIRED',
        'restricted',
        verifiedRule.restrictionReason ??
          'This custom AI provider requires operator eligibility review before connecting.',
        'requires_operator_review',
        verifiedRule,
      );
    }

    if (
      verifiedRule.minimumAge !== null &&
      declaration.providerMinimumAge !== null &&
      declaration.providerMinimumAge < verifiedRule.minimumAge
    ) {
      return deny(
        'PROVIDER_AGE_RESTRICTED',
        'not_eligible',
        verifiedRule.restrictionReason ??
          `${verifiedRule.displayName} requires users to meet its independent minimum age requirement (${verifiedRule.minimumAge}+).`,
        verifiedRule.eligibilityStatus,
        verifiedRule,
      );
    }

    if (
      verifiedRule.requiresAdultAccount === true &&
      (declaration.providerMinimumAge === null || declaration.providerMinimumAge < 18)
    ) {
      return deny(
        'PROVIDER_AGE_RESTRICTED',
        'not_eligible',
        verifiedRule.restrictionReason ??
          `${verifiedRule.displayName} requires an adult account under its terms.`,
        verifiedRule.eligibilityStatus,
        verifiedRule,
      );
    }

    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'eligible',
      allowed: true,
      rule: verifiedRule,
      verificationStatus: 'verified',
      verifiedByVossan: true,
      reasonCodes: [],
      primaryErrorCode: null,
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message: `Verified provider rules for ${verifiedRule.displayName} are satisfied for your declaration. Vossan does not verify your external provider account.`,
    };
  }

  return {
    layer: 'provider',
    providerId: 'custom',
    providerKey,
    status: 'eligible',
    allowed: true,
    rule,
    verificationStatus: 'unknown',
    verifiedByVossan: false,
    reasonCodes: [],
    primaryErrorCode: null,
    requiresRenewal: false,
    applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    message:
      'You confirmed you meet your chosen provider’s terms. Vossan AI does not independently verify your external provider account.',
  };
}

/**
 * Combined provider decision. There is no global platform-eligibility layer:
 * eligibility is evaluated only for the specific provider being connected or used.
 */
export function evaluateCombinedEligibility(params: {
  feature: PlatformFeatureId;
  provider?: {
    providerId: 'gemini' | 'custom';
    providerKey?: string;
    declaration?: ProviderEligibilityDeclaration | null;
    customProviderDeclaration?: ProviderEligibilityDeclaration | null;
  };
  options?: EligibilityEvaluationOptions;
}): CombinedEligibilityDecision {
  if (!params.provider) {
    return {
      status: 'eligible',
      allowed: true,
      feature: params.feature,
      provider: null,
      reasonCodes: [],
      primaryErrorCode: null,
      applicablePolicyVersions: {
        providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      },
      requiresRenewal: false,
      message: 'No third-party AI provider is involved in this feature.',
    };
  }

  const provider = evaluateProviderEligibility({
    providerId: params.provider.providerId,
    providerKey: params.provider.providerKey,
    declaration:
      params.provider.declaration ?? params.provider.customProviderDeclaration ?? null,
    options: params.options,
  });

  return {
    status: provider.status,
    allowed: provider.allowed,
    feature: params.feature,
    provider,
    reasonCodes: provider.reasonCodes,
    primaryErrorCode: provider.primaryErrorCode,
    applicablePolicyVersions: {
      providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    },
    requiresRenewal: provider.requiresRenewal,
    message: provider.message,
  };
}

/* -------------------------------------------------------------------------- */
/* Premium Purchase Declaration                                               */
/* -------------------------------------------------------------------------- */

export const PREMIUM_PURCHASE_CHECKBOX_TEXT =
  'I confirm that I have reached the age of majority applicable in my jurisdiction.' as const;

export const PREMIUM_PURCHASE_NOTICE =
  'Before checkout, confirm that you have reached the age of majority applicable in your jurisdiction. This is a self-declaration, not proof of age, and does not replace verification required by Stripe or applicable law. Stripe handles payment and any payment-related verification it requires.' as const;

/**
 * Versioned self-declaration required immediately before Premium checkout.
 * It is separate from AI-provider eligibility and is not legal proof of age.
 */
export interface PremiumAgeOfMajorityDeclaration {
  readonly ageOfMajorityConfirmed: true;
  readonly policyVersion: typeof PREMIUM_PURCHASE_POLICY_VERSION;
  readonly declaredAtIso: string;
}

export interface PremiumPurchaseEligibilityEvaluation {
  readonly layer: 'premium_purchase';
  readonly allowed: boolean;
  readonly status: 'eligible' | 'declaration_required';
  readonly reasonCode: 'PREMIUM_AGE_DECLARATION_REQUIRED' | null;
  readonly notice: string;
}

export function createPremiumAgeOfMajorityDeclaration(
  nowIso: string = new Date().toISOString(),
): PremiumAgeOfMajorityDeclaration {
  const parsedMs = Date.parse(nowIso);
  const safeIso = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date().toISOString();
  return {
    ageOfMajorityConfirmed: true,
    policyVersion: PREMIUM_PURCHASE_POLICY_VERSION,
    declaredAtIso: safeIso,
  };
}

export function isValidPremiumAgeOfMajorityDeclaration(
  value: unknown,
  requiredPolicyVersion: number = PREMIUM_PURCHASE_POLICY_VERSION,
): value is PremiumAgeOfMajorityDeclaration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.ageOfMajorityConfirmed !== true) return false;
  if (record.policyVersion !== requiredPolicyVersion) return false;
  if (typeof record.declaredAtIso !== 'string' || record.declaredAtIso.trim().length === 0) return false;
  return Number.isFinite(Date.parse(record.declaredAtIso));
}

export function evaluatePremiumPurchaseEligibility(
  declaration: unknown,
): PremiumPurchaseEligibilityEvaluation {
  if (!isValidPremiumAgeOfMajorityDeclaration(declaration)) {
    return {
      layer: 'premium_purchase',
      allowed: false,
      status: 'declaration_required',
      reasonCode: 'PREMIUM_AGE_DECLARATION_REQUIRED',
      notice: PREMIUM_PURCHASE_NOTICE,
    };
  }

  return {
    layer: 'premium_purchase',
    allowed: true,
    status: 'eligible',
    reasonCode: null,
    notice: PREMIUM_PURCHASE_NOTICE,
  };
}
