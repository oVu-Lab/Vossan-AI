/**
 * Platform & Provider Eligibility Engine (L0 Domain — Pure TypeScript).
 *
 * Architectural separation:
 * 1. Platform Eligibility Layer: Jurisdiction-aware, data-minimizing eligibility
 *    evaluation based on user-declared country/region, age eligibility band,
 *    applicable statutory thresholds, guardian-consent availability, and target feature.
 * 2. Provider Eligibility Layer: Independent AI provider policy evaluation covering
 *    provider minimum age, region rules, client-application restrictions, verification
 *    status, and user-declared custom provider terms.
 *
 * Security & Honesty Invariants:
 * - ZERO React, Dexie, network, IP geolocation, or browser storage dependencies.
 * - Never collects full dates of birth.
 * - Never treats an unverified checkbox as Verifiable Parental Consent (VPC).
 * - Never interprets unknown jurisdictions or unknown provider policies as permission.
 * - Never claims Vossan verifies a user's age, Google account age, or custom provider terms.
 */

export const PLATFORM_ELIGIBILITY_POLICY_VERSION = 2 as const;
export const PROVIDER_ELIGIBILITY_POLICY_VERSION = 2 as const;

export type EligibilityStatus =
  | 'eligible'
  | 'guardian_consent_required'
  | 'restricted'
  | 'unknown'
  | 'not_eligible';

export type PolicyVerificationStatus =
  | 'verified'
  | 'restricted'
  | 'unknown'
  | 'requires_operator_review';

/**
 * Data-minimizing age eligibility bands (no date of birth collected).
 * Bands map cleanly to statutory digital consent ages (13, 14, 15, 16, 18)
 * without asking for birthdates.
 */
export type AgeEligibilityBand =
  | 'under_13'
  | '13_to_15'
  | '14_to_15'
  | '15_to_17'
  | '16_to_17'
  | '18_plus';

export const AGE_ELIGIBILITY_BANDS: readonly AgeEligibilityBand[] = [
  'under_13',
  '13_to_15',
  '14_to_15',
  '15_to_17',
  '16_to_17',
  '18_plus',
];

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
  | 'PLATFORM_ELIGIBILITY_REQUIRED'
  | 'PLATFORM_NOT_ELIGIBLE'
  | 'GUARDIAN_CONSENT_REQUIRED'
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

export interface JurisdictionEligibilityRule {
  readonly jurisdictionCode: string;
  readonly countryCode: string;
  readonly regionCode: string | null;
  readonly displayName: string;
  /** Applicable digital consent age threshold in years, or null if unestablished/unknown */
  readonly minimumAge: number | null;
  readonly eligibilityRuleSummary: string;
  readonly guardianConsentRequiredBelowMinimumAge: boolean;
  /** Honest status: Vossan currently has NO verifiable parental consent workflow */
  readonly verifiedGuardianConsentWorkflowAvailable: false;
  /** True when additional minor protections apply between minimumAge and 18 */
  readonly heightenedMinorSafeguardsBelow18: boolean;
  /** Feature restrictions applied when user is below minimumAge (without VPC) or under review */
  readonly restrictedFeaturesBelowMinimumAge: readonly PlatformFeatureId[];
  /** Feature restrictions applied to minors aged >= minimumAge and < 18 when heightened rules apply */
  readonly restrictedFeaturesForEligibleMinors: readonly PlatformFeatureId[];
  readonly officialLegalSources: readonly OfficialLegalSourceReference[];
  readonly ruleVersion: number;
  readonly lastReviewedAt: string;
  readonly verificationStatus: PolicyVerificationStatus;
  readonly reviewNotes: string;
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
 * Data-minimizing declaration stored locally (and optionally synced for cloud accounts).
 * Strictly distinguishes user-declared jurisdiction from any inferred/technical location.
 */
export interface PlatformEligibilityDeclaration {
  readonly declaredJurisdictionCode: string;
  readonly declaredCountryCode: string;
  readonly declaredRegionCode: string | null;
  /** Always 'user_declared' — never silently inferred from IP geolocation */
  readonly jurisdictionSource: 'user_declared';
  readonly ageBand: AgeEligibilityBand;
  readonly declarationConfirmed: true;
  readonly policyVersion: number;
  readonly jurisdictionRuleVersion: number;
  readonly declaredAtIso: string;
  /** Honest marker: self-declaration is not verified age assurance */
  readonly assuranceLevel: 'self_declared';
  /** Honest marker: never true unless a verified VPC workflow exists */
  readonly verifiedGuardianConsent: false;
}

/**
 * Local provider eligibility declaration for user-configured custom OpenAI-compatible providers.
 * Stored locally and scoped by normalized provider key (`custom:<host>`).
 */
export interface CustomProviderEligibilityDeclaration {
  readonly providerKey: string;
  readonly providerHost: string;
  readonly providerLabel?: string;
  readonly providerTermsUrl?: string | null;
  readonly reviewedOfficialTerms: true;
  /** Whether the user knows the provider's minimum age requirement */
  readonly providerMinimumAgeKnown: boolean;
  /** Declared minimum age (e.g. 13, 16, 18) or null if provider specifies no age floor / unknown */
  readonly providerMinimumAge: number | null;
  readonly userRegionRestrictedByProvider: boolean;
  readonly declaredMeetsProviderRequirements: true;
  readonly policyVersion: number;
  readonly declaredAtIso: string;
  /** Honest invariant: Vossan does not independently verify custom provider policies */
  readonly verifiedByVossan: false;
}

export interface LegacyAgeConsentInput {
  readonly confirmed18Plus?: unknown;
  readonly policyVersion?: unknown;
  readonly acceptedAt?: unknown;
}

export interface LegacyAgeMigrationStatus {
  readonly hasLegacyAdultConsent: boolean;
  readonly needsJurisdictionConfirmation: boolean;
  readonly legacyAcceptedAtIso: string | null;
  readonly legacyPolicyVersion: number | null;
}

export interface PlatformEligibilityEvaluation {
  readonly layer: 'platform';
  readonly status: EligibilityStatus;
  readonly allowed: boolean;
  readonly feature: PlatformFeatureId;
  readonly jurisdictionRule: JurisdictionEligibilityRule | null;
  readonly declaredJurisdictionCode: string | null;
  readonly declaredAgeBand: AgeEligibilityBand | null;
  readonly reasonCodes: readonly EligibilityErrorCode[];
  readonly primaryErrorCode: EligibilityErrorCode | null;
  readonly restrictedCapabilities: readonly PlatformFeatureId[];
  readonly localOnlyFallbackPermitted: boolean;
  readonly requiresRenewal: boolean;
  readonly applicablePolicyVersion: number;
  readonly message: string;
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
  readonly platform: PlatformEligibilityEvaluation;
  readonly provider: ProviderEligibilityEvaluation | null;
  readonly reasonCodes: readonly EligibilityErrorCode[];
  readonly primaryErrorCode: EligibilityErrorCode | null;
  readonly restrictedCapabilities: readonly PlatformFeatureId[];
  readonly applicablePolicyVersions: {
    readonly platformPolicyVersion: number;
    readonly providerPolicyVersion: number;
    readonly jurisdictionRuleVersion: number | null;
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
  readonly verifiedCustomProviderRules?: Readonly<Record<string, ProviderEligibilityRule>>;
}

export class EligibilityError extends Error {
  readonly code: EligibilityErrorCode;
  readonly status: EligibilityStatus;
  readonly layer: 'platform' | 'provider';
  readonly decision: CombinedEligibilityDecision | PlatformEligibilityEvaluation | ProviderEligibilityEvaluation;

  constructor(
    code: EligibilityErrorCode,
    message: string,
    status: EligibilityStatus,
    layer: 'platform' | 'provider',
    decision: CombinedEligibilityDecision | PlatformEligibilityEvaluation | ProviderEligibilityEvaluation,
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
/* Age Band Helpers                                                           */
/* -------------------------------------------------------------------------- */

const AGE_BAND_BOUNDS: Record<AgeEligibilityBand, { minAge: number; maxAge: number | null; label: string }> = {
  under_13: { minAge: 0, maxAge: 12, label: 'Under 13' },
  '13_to_15': { minAge: 13, maxAge: 15, label: '13–15' },
  '14_to_15': { minAge: 14, maxAge: 15, label: '14–15' },
  '15_to_17': { minAge: 15, maxAge: 17, label: '15–17' },
  '16_to_17': { minAge: 16, maxAge: 17, label: '16–17' },
  '18_plus': { minAge: 18, maxAge: null, label: '18 or older' },
};

export function isAgeEligibilityBand(value: unknown): value is AgeEligibilityBand {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(AGE_BAND_BOUNDS, value);
}

export function getAgeBandMinimumAge(band: AgeEligibilityBand): number {
  return AGE_BAND_BOUNDS[band].minAge;
}

export function getAgeBandLabel(band: AgeEligibilityBand): string {
  return AGE_BAND_BOUNDS[band].label;
}

export function isAdultAgeBand(band: AgeEligibilityBand | null | undefined): boolean {
  return band === '18_plus';
}

export interface AgeBandOption {
  readonly value: AgeEligibilityBand;
  readonly band: AgeEligibilityBand;
  readonly label: string;
  readonly description: string;
}

export function getAgeBandOptionsForJurisdiction(
  jurisdictionCode: string | null | undefined,
): AgeBandOption[] {
  const rule = getJurisdictionRule(jurisdictionCode);
  const threshold = rule?.minimumAge ?? null;

  if (threshold === 14) {
    return [
      { value: 'under_13', band: 'under_13', label: 'Under 13', description: 'Local-only mode; guardian consent required for cloud & AI' },
      { value: '13_to_15', band: '13_to_15', label: '13 (below 14 threshold)', description: 'Local-only mode; guardian consent required under 14' },
      { value: '14_to_15', band: '14_to_15', label: '14–15', description: 'Meets regional digital consent threshold (14+)' },
      { value: '16_to_17', band: '16_to_17', label: '16–17', description: 'Meets regional digital consent threshold (14+)' },
      { value: '18_plus', band: '18_plus', label: '18 or older', description: 'Adult platform eligibility' },
    ];
  }

  if (threshold === 15) {
    return [
      { value: 'under_13', band: 'under_13', label: 'Under 13', description: 'Local-only mode; guardian consent required for cloud & AI' },
      { value: '13_to_15', band: '13_to_15', label: '13–14 (below 15 threshold)', description: 'Local-only mode; guardian consent required under 15' },
      { value: '15_to_17', band: '15_to_17', label: '15–17', description: 'Meets regional digital consent threshold (15+)' },
      { value: '18_plus', band: '18_plus', label: '18 or older', description: 'Adult platform eligibility' },
    ];
  }

  return [
    { value: 'under_13', band: 'under_13', label: 'Under 13', description: 'Local-only mode; guardian consent required for cloud & AI' },
    { value: '13_to_15', band: '13_to_15', label: '13–15', description: threshold === 16 ? 'Local-only mode; guardian consent required under 16' : 'Teen eligibility band' },
    { value: '16_to_17', band: '16_to_17', label: '16–17', description: 'Older teen eligibility band' },
    { value: '18_plus', band: '18_plus', label: '18 or older', description: 'Adult platform eligibility' },
  ];
}

/* -------------------------------------------------------------------------- */
/* Versioned Jurisdiction Eligibility Registry                                */
/* -------------------------------------------------------------------------- */

const CLOUD_AND_AI_FEATURES: readonly PlatformFeatureId[] = [
  'cloud_account',
  'cloud_sync',
  'community',
  'leaderboard',
  'ai_byok_custom',
  'ai_byok_gemini',
  'ai_server_proxy',
];

const REVIEW_RESTRICTED_MINOR_FEATURES: readonly PlatformFeatureId[] = [
  'cloud_account',
  'cloud_sync',
  'community',
  'leaderboard',
  'ai_byok_gemini',
  'ai_server_proxy',
];

export const JURISDICTION_ELIGIBILITY_REGISTRY: readonly JurisdictionEligibilityRule[] = [
  {
    jurisdictionCode: 'US',
    countryCode: 'US',
    regionCode: null,
    displayName: 'United States (Federal / Other States)',
    minimumAge: 13,
    eligibilityRuleSummary:
      'Under the US Children’s Online Privacy Protection Act (COPPA), collecting personal information from children under 13 requires Verifiable Parental Consent.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'FTC COPPA Rule (16 CFR Part 312)',
        citation: '15 U.S.C. §§ 6501–6506; 16 CFR Part 312',
        url: 'https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes:
      'COPPA federal floor is 13 with Verifiable Parental Consent below 13. State-specific teen privacy laws may impose additional obligations for ages 13–17 and should be reviewed as Vossan expands.',
  },
  {
    jurisdictionCode: 'US-CA',
    countryCode: 'US',
    regionCode: 'CA',
    displayName: 'United States — California',
    minimumAge: 13,
    eligibilityRuleSummary:
      'Subject to federal COPPA (<13 Verifiable Parental Consent) and California CCPA/CPRA youth protections (opt-in requirements for sale/sharing under 16 and California minor privacy obligations).',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: true,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: REVIEW_RESTRICTED_MINOR_FEATURES,
    officialLegalSources: [
      {
        title: 'FTC COPPA Rule (16 CFR Part 312)',
        citation: '16 CFR Part 312',
        url: 'https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa',
      },
      {
        title: 'California Privacy Protection Agency (CCPA/CPRA)',
        citation: 'Cal. Civ. Code § 1798.120(c)',
        url: 'https://cppa.ca.gov/regulations/',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'requires_operator_review',
    reviewNotes:
      'Adults (18+) are eligible. Minors aged 13–17 are restricted from cloud accounts, community, and server-side processing until operator counsel reviews California teen privacy applicability; local-only workspace remains permitted without server upload.',
  },
  {
    jurisdictionCode: 'GB',
    countryCode: 'GB',
    regionCode: null,
    displayName: 'United Kingdom',
    minimumAge: 13,
    eligibilityRuleSummary:
      'UK GDPR Article 8 and Data Protection Act 2018 s. 9 set the digital consent age at 13. The UK ICO Age-Appropriate Design Code applies to online services likely to be accessed by users under 18.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: true,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: REVIEW_RESTRICTED_MINOR_FEATURES,
    officialLegalSources: [
      {
        title: 'UK ICO — Children and the UK GDPR',
        citation: 'UK GDPR Art. 8; Data Protection Act 2018 s. 9',
        url: 'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr/',
      },
      {
        title: 'UK ICO — Age Appropriate Design Code (Children’s Code)',
        citation: 'Data Protection Act 2018 s. 123',
        url: 'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes:
      'Consent age is 13, while Children’s Code imposes high-privacy defaults and DPIA requirements for under-18 services. Cloud accounts and community remain restricted for ages 13–17 until a Children’s Code DPIA is completed; local-only workspace is permitted.',
  },
  {
    jurisdictionCode: 'DE',
    countryCode: 'DE',
    regionCode: null,
    displayName: 'Germany (EU)',
    minimumAge: 16,
    eligibilityRuleSummary:
      'Under EU GDPR Article 8 as applied in Germany, independent consent for information society services starts at age 16; parental authorization is required under 16.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'EU GDPR Article 8 (Official Journal of the EU)',
        citation: 'Regulation (EU) 2016/679, Article 8',
        url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes:
      'Germany maintains the GDPR default digital consent age of 16. National contract law for minors (GDPR Art. 8(3)) remains applicable for paid services when billing is eventually enabled.',
  },
  {
    jurisdictionCode: 'NL',
    countryCode: 'NL',
    regionCode: null,
    displayName: 'Netherlands (EU)',
    minimumAge: 16,
    eligibilityRuleSummary:
      'Under EU GDPR Article 8 and the Dutch GDPR Implementation Act (UAVG Article 5), independent digital consent starts at age 16.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'EU GDPR Article 8 (Official Journal of the EU)',
        citation: 'Regulation (EU) 2016/679, Article 8; UAVG Art. 5',
        url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes: 'Netherlands retains the 16-year GDPR digital consent threshold.',
  },
  {
    jurisdictionCode: 'FR',
    countryCode: 'FR',
    regionCode: null,
    displayName: 'France (EU)',
    minimumAge: 15,
    eligibilityRuleSummary:
      'Under EU GDPR Article 8 and French Data Protection Act (Loi Informatique et Libertés Art. 45), independent digital consent starts at age 15.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'EU GDPR Article 8 (Official Journal of the EU)',
        citation: 'Regulation (EU) 2016/679, Article 8',
        url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      },
      {
        title: 'CNIL — Digital Rights of Minors',
        citation: 'Loi Informatique et Libertés, Article 45',
        url: 'https://www.cnil.fr/en/cnil-publishes-8-recommendations-enhance-protection-children-online',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes: 'France sets the GDPR Art. 8 digital consent age at 15.',
  },
  {
    jurisdictionCode: 'ES',
    countryCode: 'ES',
    regionCode: null,
    displayName: 'Spain (EU)',
    minimumAge: 14,
    eligibilityRuleSummary:
      'Under EU GDPR Article 8 and Spanish Organic Law 3/2018 (LOPDGDD Article 7), independent digital consent starts at age 14.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'EU GDPR Article 8 (Official Journal of the EU)',
        citation: 'Regulation (EU) 2016/679, Article 8; LOPDGDD Art. 7',
        url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes: 'Spain sets the GDPR Art. 8 digital consent age at 14 (monitor legislative updates).',
  },
  {
    jurisdictionCode: 'IT',
    countryCode: 'IT',
    regionCode: null,
    displayName: 'Italy (EU)',
    minimumAge: 14,
    eligibilityRuleSummary:
      'Under EU GDPR Article 8 and Italian Legislative Decree 196/2003 (as amended, Art. 2-quinquies), independent digital consent starts at age 14.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'EU GDPR Article 8 (Official Journal of the EU)',
        citation: 'Regulation (EU) 2016/679, Article 8; D.Lgs. 196/2003 Art. 2-quinquies',
        url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes: 'Italy sets the GDPR Art. 8 digital consent age at 14.',
  },
  {
    jurisdictionCode: 'SE',
    countryCode: 'SE',
    regionCode: null,
    displayName: 'Sweden (EU)',
    minimumAge: 13,
    eligibilityRuleSummary:
      'Under EU GDPR Article 8 and the Swedish Data Protection Act (2018:218 Ch. 2 s. 4), independent digital consent starts at age 13.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'EU GDPR Article 8 (Official Journal of the EU)',
        citation: 'Regulation (EU) 2016/679, Article 8; Lag (2018:218) 2 kap. 4 §',
        url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes: 'Sweden sets the GDPR Art. 8 digital consent age at 13.',
  },
  {
    jurisdictionCode: 'KR',
    countryCode: 'KR',
    regionCode: null,
    displayName: 'South Korea',
    minimumAge: 14,
    eligibilityRuleSummary:
      'Under South Korea’s Personal Information Protection Act (PIPA Article 22-2), collecting personal information from children under 14 requires verified consent from a legal guardian.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: false,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: [],
    officialLegalSources: [
      {
        title: 'Personal Information Protection Commission (PIPC) — PIPA',
        citation: 'Personal Information Protection Act (PIPA), Article 22-2',
        url: 'https://www.pipc.go.kr/eng/',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'verified',
    reviewNotes: 'PIPA mandates legal guardian consent and statutory verification for children under 14.',
  },
  {
    jurisdictionCode: 'CA',
    countryCode: 'CA',
    regionCode: null,
    displayName: 'Canada',
    minimumAge: 13,
    eligibilityRuleSummary:
      'Federal OPC guidance under PIPEDA treats children under 13 as unable to give meaningful consent without parental consent, while provincial laws (such as Quebec Law 25 at age 14) impose stricter thresholds.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: true,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: REVIEW_RESTRICTED_MINOR_FEATURES,
    officialLegalSources: [
      {
        title: 'Office of the Privacy Commissioner of Canada (OPC) — Guidelines for Obtaining Meaningful Consent',
        citation: 'PIPEDA Meaningful Consent Guidelines',
        url: 'https://www.priv.gc.ca/en/privacy-topics/collecting-personal-information/consent/gl_omc_201805/',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'requires_operator_review',
    reviewNotes:
      'Provincial variation (notably Quebec Law 25 age 14) requires province-level breakdown before opening cloud accounts to minors; adults (18+) are eligible and minors 13–17 remain restricted to local-only mode pending provincial review.',
  },
  {
    jurisdictionCode: 'AU',
    countryCode: 'AU',
    regionCode: null,
    displayName: 'Australia',
    minimumAge: 15,
    eligibilityRuleSummary:
      'Under the Australian Privacy Act 1988 and OAIC guidance, capacity to consent is assessed individually with 15 as a general benchmark; OAIC Children’s Online Privacy Code adds protections for under-18 users.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: true,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: REVIEW_RESTRICTED_MINOR_FEATURES,
    officialLegalSources: [
      {
        title: 'OAIC — Australian Privacy Principles Guidelines (Children and Young People)',
        citation: 'Privacy Act 1988 (Cth); APP Guidelines Chapter B',
        url: 'https://www.oaic.gov.au/privacy/australian-privacy-principles/australian-privacy-principles-guidelines',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'requires_operator_review',
    reviewNotes:
      'Australia’s evolving Children’s Online Privacy Code requires operator review before opening cloud accounts or community features to under-18 users; adults (18+) are eligible.',
  },
  {
    jurisdictionCode: 'BR',
    countryCode: 'BR',
    regionCode: null,
    displayName: 'Brazil',
    minimumAge: 13,
    eligibilityRuleSummary:
      'Under Brazil’s LGPD Article 14, processing personal data of children (under 12) requires specific, prominent parental consent with reasonable verification, and processing for adolescents (12–17) must serve their best interest.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: true,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: REVIEW_RESTRICTED_MINOR_FEATURES,
    officialLegalSources: [
      {
        title: 'Lei Geral de Proteção de Dados Pessoais (LGPD — Law No. 13.709/2018)',
        citation: 'LGPD Article 14',
        url: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm',
      },
    ],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'requires_operator_review',
    reviewNotes:
      'LGPD Art. 14 distinguishes children (<12) and adolescents (12–17) with best-interest obligations; adults (18+) are eligible and minors remain restricted from cloud accounts pending Brazilian counsel review.',
  },
  {
    jurisdictionCode: 'OTHER',
    countryCode: 'OTHER',
    regionCode: null,
    displayName: 'Other / Jurisdiction Not Listed',
    minimumAge: null,
    eligibilityRuleSummary:
      'Applicable local age and minor data-protection requirements for this jurisdiction have not yet been verified in Vossan’s registry.',
    guardianConsentRequiredBelowMinimumAge: true,
    verifiedGuardianConsentWorkflowAvailable: false,
    heightenedMinorSafeguardsBelow18: true,
    restrictedFeaturesBelowMinimumAge: CLOUD_AND_AI_FEATURES,
    restrictedFeaturesForEligibleMinors: CLOUD_AND_AI_FEATURES,
    officialLegalSources: [],
    ruleVersion: 1,
    lastReviewedAt: '2026-12-01',
    verificationStatus: 'unknown',
    reviewNotes:
      'Fail-closed rule: unknown jurisdictions are never silently treated as permission to process personal data in cloud accounts or third-party AI integrations.',
  },
];

const JURISDICTION_RULE_BY_CODE = new Map<string, JurisdictionEligibilityRule>(
  JURISDICTION_ELIGIBILITY_REGISTRY.map((rule) => [rule.jurisdictionCode.toUpperCase(), rule]),
);

export function normalizeJurisdictionCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase();
  if (!normalized || !/^[A-Z]{2,8}(?:-[A-Z0-9]{1,8})?$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function getJurisdictionRule(code: string | null | undefined): JurisdictionEligibilityRule | null {
  const normalized = normalizeJurisdictionCode(code);
  if (!normalized) return null;
  return JURISDICTION_RULE_BY_CODE.get(normalized) ?? null;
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
      'Enabled for eligible 18+ users in non-sanctioned regions across both BYOK and Server Proxy paths.',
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
    restrictionReason:
      'Custom provider eligibility terms are unverified by Vossan and remain restricted until reviewed and declared.',
    policyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    officialTermsUrl: null,
    lastReviewedAt: '2026-12-01',
    reviewNotes:
      'Requires a local user declaration confirming review of the provider’s official terms, age requirement, and regional eligibility. Fails closed when requirements are unknown.',
  },
};

export function getProviderEligibilityRule(providerId: 'gemini' | 'custom'): ProviderEligibilityRule {
  return PROVIDER_ELIGIBILITY_REGISTRY[providerId];
}

/* -------------------------------------------------------------------------- */
/* Declaration Builders, Validators & Migration Helpers                       */
/* -------------------------------------------------------------------------- */

export function createPlatformEligibilityDeclaration(params: {
  jurisdictionCode: string;
  ageBand: AgeEligibilityBand;
  declaredAtIso?: string;
}): PlatformEligibilityDeclaration {
  const normalizedCode = normalizeJurisdictionCode(params.jurisdictionCode) ?? 'OTHER';
  const rule = getJurisdictionRule(normalizedCode) ?? JURISDICTION_RULE_BY_CODE.get('OTHER')!;
  const declaredAtIso = params.declaredAtIso ?? new Date().toISOString();

  return {
    declaredJurisdictionCode: rule.jurisdictionCode,
    declaredCountryCode: rule.countryCode,
    declaredRegionCode: rule.regionCode,
    jurisdictionSource: 'user_declared',
    ageBand: params.ageBand,
    declarationConfirmed: true,
    policyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
    jurisdictionRuleVersion: rule.ruleVersion,
    declaredAtIso,
    assuranceLevel: 'self_declared',
    verifiedGuardianConsent: false,
  };
}

export function isValidPlatformEligibilityDeclaration(
  value: unknown,
  requiredPolicyVersion: number = PLATFORM_ELIGIBILITY_POLICY_VERSION,
): value is PlatformEligibilityDeclaration {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  if (rec.declarationConfirmed !== true) return false;
  if (rec.jurisdictionSource !== 'user_declared') return false;
  if (rec.assuranceLevel !== 'self_declared') return false;
  if (rec.verifiedGuardianConsent !== false) return false;
  if (rec.policyVersion !== requiredPolicyVersion) return false;
  if (!isAgeEligibilityBand(rec.ageBand)) return false;
  if (typeof rec.declaredJurisdictionCode !== 'string') return false;
  const rule = getJurisdictionRule(rec.declaredJurisdictionCode);
  if (!rule) return false;
  if (rec.jurisdictionRuleVersion !== rule.ruleVersion) return false;
  if (typeof rec.declaredAtIso !== 'string' || Number.isNaN(Date.parse(rec.declaredAtIso))) {
    return false;
  }
  return true;
}

export function sanitizePlatformEligibilityDeclaration(
  value: unknown,
): PlatformEligibilityDeclaration | null {
  if (!isValidPlatformEligibilityDeclaration(value, PLATFORM_ELIGIBILITY_POLICY_VERSION)) {
    return null;
  }
  const rule = getJurisdictionRule(value.declaredJurisdictionCode)!;
  return {
    declaredJurisdictionCode: rule.jurisdictionCode,
    declaredCountryCode: rule.countryCode,
    declaredRegionCode: rule.regionCode,
    jurisdictionSource: 'user_declared',
    ageBand: value.ageBand,
    declarationConfirmed: true,
    policyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
    jurisdictionRuleVersion: rule.ruleVersion,
    declaredAtIso: value.declaredAtIso,
    assuranceLevel: 'self_declared',
    verifiedGuardianConsent: false,
  };
}

export function createCustomProviderEligibilityDeclaration(params: {
  providerKey: string;
  providerHost: string;
  providerLabel?: string;
  providerTermsUrl?: string | null;
  providerMinimumAgeKnown: boolean;
  providerMinimumAge: number | null;
  userRegionRestrictedByProvider?: boolean;
  declaredAtIso?: string;
}): CustomProviderEligibilityDeclaration {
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
    verifiedByVossan: false,
  };
}

export function isValidCustomProviderEligibilityDeclaration(
  value: unknown,
  expectedProviderKey?: string,
  requiredPolicyVersion: number = PROVIDER_ELIGIBILITY_POLICY_VERSION,
): value is CustomProviderEligibilityDeclaration {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  if (rec.reviewedOfficialTerms !== true) return false;
  if (rec.declaredMeetsProviderRequirements !== true) return false;
  if (rec.verifiedByVossan !== false) return false;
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

/**
 * Evaluates legacy 18+ self-declarations for safe migration.
 * A legacy 18+ confirmation proves a prior adult self-declaration, but does NOT
 * establish declared jurisdiction or verified guardian consent.
 */
export function evaluateLegacyAgeConsentMigration(
  currentDeclaration: PlatformEligibilityDeclaration | null | undefined,
  legacyAgeConsent: LegacyAgeConsentInput | null | undefined,
): LegacyAgeMigrationStatus {
  const hasCurrent = isValidPlatformEligibilityDeclaration(currentDeclaration);
  const legacyValid =
    Boolean(legacyAgeConsent) &&
    legacyAgeConsent?.confirmed18Plus === true &&
    typeof legacyAgeConsent?.policyVersion === 'number' &&
    typeof legacyAgeConsent?.acceptedAt === 'string' &&
    !Number.isNaN(Date.parse(legacyAgeConsent.acceptedAt));

  return {
    hasLegacyAdultConsent: legacyValid,
    needsJurisdictionConfirmation: !hasCurrent && legacyValid,
    legacyAcceptedAtIso: legacyValid ? String(legacyAgeConsent?.acceptedAt) : null,
    legacyPolicyVersion: legacyValid ? Number(legacyAgeConsent?.policyVersion) : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Authoritative Evaluation Engine                                            */
/* -------------------------------------------------------------------------- */

export function evaluatePlatformEligibility(params: {
  declaration: PlatformEligibilityDeclaration | null | undefined;
  feature: PlatformFeatureId;
}): PlatformEligibilityEvaluation {
  const { declaration, feature } = params;

  if (!declaration || typeof declaration !== 'object') {
    return {
      layer: 'platform',
      status: 'unknown',
      allowed: false,
      feature,
      jurisdictionRule: null,
      declaredJurisdictionCode: null,
      declaredAgeBand: null,
      reasonCodes: ['PLATFORM_ELIGIBILITY_REQUIRED'],
      primaryErrorCode: 'PLATFORM_ELIGIBILITY_REQUIRED',
      restrictedCapabilities: CLOUD_AND_AI_FEATURES,
      localOnlyFallbackPermitted: false,
      requiresRenewal: false,
      applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      message: 'Select your country or region and age eligibility band before using Vossan.',
    };
  }

  const rule = getJurisdictionRule(declaration.declaredJurisdictionCode);
  const versionOutdated =
    declaration.policyVersion !== PLATFORM_ELIGIBILITY_POLICY_VERSION ||
    !rule ||
    declaration.jurisdictionRuleVersion !== rule.ruleVersion;

  if (versionOutdated || !isValidPlatformEligibilityDeclaration(declaration)) {
    return {
      layer: 'platform',
      status: 'unknown',
      allowed: false,
      feature,
      jurisdictionRule: rule,
      declaredJurisdictionCode: declaration.declaredJurisdictionCode ?? null,
      declaredAgeBand: isAgeEligibilityBand(declaration.ageBand) ? declaration.ageBand : null,
      reasonCodes: ['PLATFORM_ELIGIBILITY_REQUIRED'],
      primaryErrorCode: 'PLATFORM_ELIGIBILITY_REQUIRED',
      restrictedCapabilities: CLOUD_AND_AI_FEATURES,
      localOnlyFallbackPermitted: false,
      requiresRenewal: true,
      applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      message: 'Eligibility rules were updated. Please reconfirm your country or region and age eligibility band.',
    };
  }

  // Unknown jurisdiction: never silently interpret as permission to process personal data.
  if (rule.verificationStatus === 'unknown' || rule.minimumAge === null) {
    const isLocalOnly = feature === 'local_workspace';
    return {
      layer: 'platform',
      status: 'unknown',
      allowed: isLocalOnly,
      feature,
      jurisdictionRule: rule,
      declaredJurisdictionCode: rule.jurisdictionCode,
      declaredAgeBand: declaration.ageBand,
      reasonCodes: isLocalOnly ? [] : ['PLATFORM_NOT_ELIGIBLE'],
      primaryErrorCode: isLocalOnly ? null : 'PLATFORM_NOT_ELIGIBLE',
      restrictedCapabilities: CLOUD_AND_AI_FEATURES,
      localOnlyFallbackPermitted: true,
      requiresRenewal: false,
      applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      message: isLocalOnly
        ? 'Your declared jurisdiction is not yet mapped in Vossan’s eligibility registry. Local-only browser storage remains available, while cloud accounts, sync, community, and external AI features are restricted.'
        : 'Vossan has not yet verified eligibility requirements for your declared jurisdiction, so cloud accounts, cloud sync, community, and external AI features are unavailable.',
    };
  }

  const userMinAge = getAgeBandMinimumAge(declaration.ageBand);

  // Below applicable statutory minimum age: guardian consent required.
  // A checkbox NEVER satisfies verifiable parental consent.
  if (userMinAge < rule.minimumAge) {
    const isRestrictedFeature = rule.restrictedFeaturesBelowMinimumAge.includes(feature);
    if (isRestrictedFeature) {
      return {
        layer: 'platform',
        status: 'guardian_consent_required',
        allowed: false,
        feature,
        jurisdictionRule: rule,
        declaredJurisdictionCode: rule.jurisdictionCode,
        declaredAgeBand: declaration.ageBand,
        reasonCodes: ['GUARDIAN_CONSENT_REQUIRED'],
        primaryErrorCode: 'GUARDIAN_CONSENT_REQUIRED',
        restrictedCapabilities: rule.restrictedFeaturesBelowMinimumAge,
        localOnlyFallbackPermitted: true,
        requiresRenewal: false,
        applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
        message: `In ${rule.displayName}, users under ${rule.minimumAge} require verified parent or guardian consent before using cloud accounts, sync, community, or external AI services. Vossan does not currently offer a verified guardian-consent workflow, so those features are unavailable.`,
      };
    }

    // Purely local-only browser workspace (no server collection, no cloud sync, no ads, no AI)
    return {
      layer: 'platform',
      status: 'restricted',
      allowed: true,
      feature,
      jurisdictionRule: rule,
      declaredJurisdictionCode: rule.jurisdictionCode,
      declaredAgeBand: declaration.ageBand,
      reasonCodes: ['GUARDIAN_CONSENT_REQUIRED'],
      primaryErrorCode: null,
      restrictedCapabilities: rule.restrictedFeaturesBelowMinimumAge,
      localOnlyFallbackPermitted: true,
      requiresRenewal: false,
      applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      message: `Local-only browser mode is active for ${rule.displayName}. Cloud accounts, sync, community, and external AI features require verified parent or guardian consent under ${rule.minimumAge} and remain disabled.`,
    };
  }

  // Eligible minor (>= minimumAge and < 18)
  if (!isAdultAgeBand(declaration.ageBand)) {
    const restrictedForMinor = rule.restrictedFeaturesForEligibleMinors;
    if (restrictedForMinor.includes(feature)) {
      return {
        layer: 'platform',
        status: 'restricted',
        allowed: false,
        feature,
        jurisdictionRule: rule,
        declaredJurisdictionCode: rule.jurisdictionCode,
        declaredAgeBand: declaration.ageBand,
        reasonCodes: ['PLATFORM_NOT_ELIGIBLE'],
        primaryErrorCode: 'PLATFORM_NOT_ELIGIBLE',
        restrictedCapabilities: restrictedForMinor,
        localOnlyFallbackPermitted: true,
        requiresRenewal: false,
        applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
        message:
          rule.heightenedMinorSafeguardsBelow18
            ? `Additional youth privacy safeguards apply for users under 18 in ${rule.displayName}. Local-only workspace tools remain available, while cloud accounts, sync, community, and server-hosted AI features are restricted.`
            : `This feature is currently restricted for users under 18 in ${rule.displayName}.`,
      };
    }

    return {
      layer: 'platform',
      status: 'eligible',
      allowed: true,
      feature,
      jurisdictionRule: rule,
      declaredJurisdictionCode: rule.jurisdictionCode,
      declaredAgeBand: declaration.ageBand,
      reasonCodes: [],
      primaryErrorCode: null,
      restrictedCapabilities: restrictedForMinor,
      localOnlyFallbackPermitted: true,
      requiresRenewal: false,
      applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      message: `Eligible under ${rule.displayName} platform rules (minimum age ${rule.minimumAge}). Individual AI providers are evaluated separately.`,
    };
  }

  // Adult (18+) in a mapped jurisdiction (verified or operator-reviewed for minors)
  return {
    layer: 'platform',
    status: 'eligible',
    allowed: true,
    feature,
    jurisdictionRule: rule,
    declaredJurisdictionCode: rule.jurisdictionCode,
    declaredAgeBand: declaration.ageBand,
    reasonCodes: [],
    primaryErrorCode: null,
    restrictedCapabilities: [],
    localOnlyFallbackPermitted: true,
    requiresRenewal: false,
    applicablePolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
    message: `Eligible under ${rule.displayName} platform rules. Individual AI providers are evaluated separately.`,
  };
}

export function evaluateProviderEligibility(params: {
  providerId: 'gemini' | 'custom';
  providerKey?: string;
  platformDeclaration: PlatformEligibilityDeclaration | null | undefined;
  customProviderDeclaration?: CustomProviderEligibilityDeclaration | null;
  options?: EligibilityEvaluationOptions;
}): ProviderEligibilityEvaluation {
  const { providerId, platformDeclaration, customProviderDeclaration, options } = params;
  const rule = getProviderEligibilityRule(providerId);
  const providerKey = params.providerKey?.trim() || providerId;

  if (!platformDeclaration || !isValidPlatformEligibilityDeclaration(platformDeclaration)) {
    return {
      layer: 'provider',
      providerId,
      providerKey,
      status: 'unknown',
      allowed: false,
      rule,
      verificationStatus: rule.eligibilityStatus,
      verifiedByVossan: providerId === 'gemini',
      reasonCodes: ['PLATFORM_ELIGIBILITY_REQUIRED'],
      primaryErrorCode: 'PLATFORM_ELIGIBILITY_REQUIRED',
      requiresRenewal: Boolean(platformDeclaration),
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message: 'Complete your platform jurisdiction and age eligibility declaration before evaluating AI provider eligibility.',
    };
  }

  const userMinAge = getAgeBandMinimumAge(platformDeclaration.ageBand);
  const countryCode = platformDeclaration.declaredCountryCode.toUpperCase();

  if (providerId === 'gemini') {
    const reasonCodes: EligibilityErrorCode[] = [];

    if (rule.minimumAge !== null && userMinAge < rule.minimumAge) {
      reasonCodes.push('PROVIDER_AGE_RESTRICTED');
    }

    if (rule.restrictedRegions.includes(countryCode)) {
      reasonCodes.push('PROVIDER_REGION_RESTRICTED');
    }

    const operatorApproved = options?.operatorApprovedProviders?.gemini === true;
    if (!operatorApproved && rule.eligibilityStatus === 'requires_operator_review') {
      reasonCodes.push('PROVIDER_CLIENT_RESTRICTION', 'PROVIDER_REVIEW_REQUIRED');
    }

    if (reasonCodes.length > 0) {
      const primary = reasonCodes[0]!;
      let message: string;
      if (primary === 'PROVIDER_AGE_RESTRICTED') {
        message =
          'Google Gemini API requires API users to be 18 or older and prohibits API clients accessible to users under 18. You can continue using Vossan locally or connect a compatible custom AI provider.';
      } else if (primary === 'PROVIDER_REGION_RESTRICTED') {
        message =
          'Google Gemini API is not available in your declared region under Google’s service restrictions. You can continue using Vossan locally or connect an eligible custom AI provider.';
      } else {
        message =
          'Google Gemini API is currently unavailable in Vossan because Google’s Gemini API Additional Terms prohibit API clients that may be accessed by users under 18. You can use Vossan locally or connect a compatible custom OpenAI-compatible provider.';
      }

      return {
        layer: 'provider',
        providerId: 'gemini',
        providerKey,
        status: primary === 'PROVIDER_AGE_RESTRICTED' ? 'not_eligible' : 'restricted',
        allowed: false,
        rule,
        verificationStatus: rule.eligibilityStatus,
        verifiedByVossan: false,
        reasonCodes,
        primaryErrorCode: primary,
        requiresRenewal: false,
        applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
        message,
      };
    }

    return {
      layer: 'provider',
      providerId: 'gemini',
      providerKey,
      status: 'eligible',
      allowed: true,
      rule,
      verificationStatus: 'verified',
      verifiedByVossan: false,
      reasonCodes: [],
      primaryErrorCode: null,
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message:
        'Google’s service terms impose additional eligibility requirements (18+ API user and applicable regional terms). Vossan does not verify your Google account age.',
    };
  }

  // Independent Custom OpenAI-Compatible Provider evaluation
  const verifiedCustomRule = options?.verifiedCustomProviderRules?.[providerKey] ?? null;
  if (verifiedCustomRule) {
    if (verifiedCustomRule.eligibilityStatus === 'unknown') {
      return {
        layer: 'provider',
        providerId: 'custom',
        providerKey,
        status: 'unknown',
        allowed: false,
        rule: verifiedCustomRule,
        verificationStatus: 'unknown',
        verifiedByVossan: false,
        reasonCodes: ['PROVIDER_POLICY_UNKNOWN'],
        primaryErrorCode: 'PROVIDER_POLICY_UNKNOWN',
        requiresRenewal: false,
        applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
        message:
          verifiedCustomRule.restrictionReason ??
          'This custom AI provider has not yet been verified and remains restricted until its eligibility requirements are reviewed.',
      };
    }

    if (verifiedCustomRule.eligibilityStatus === 'requires_operator_review') {
      return {
        layer: 'provider',
        providerId: 'custom',
        providerKey,
        status: 'restricted',
        allowed: false,
        rule: verifiedCustomRule,
        verificationStatus: 'requires_operator_review',
        verifiedByVossan: false,
        reasonCodes: ['PROVIDER_REVIEW_REQUIRED'],
        primaryErrorCode: 'PROVIDER_REVIEW_REQUIRED',
        requiresRenewal: false,
        applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
        message:
          verifiedCustomRule.restrictionReason ??
          'This custom AI provider requires operator eligibility review before connecting.',
      };
    }

    const customReasonCodes: EligibilityErrorCode[] = [];
    if (
      verifiedCustomRule.restrictedRegions.includes(countryCode) ||
      (Array.isArray(verifiedCustomRule.supportedRegions) &&
        !verifiedCustomRule.supportedRegions.includes(countryCode))
    ) {
      customReasonCodes.push('PROVIDER_REGION_RESTRICTED');
    }

    if (
      (verifiedCustomRule.requiresAdultAccount === true && !isAdultAgeBand(platformDeclaration.ageBand)) ||
      (verifiedCustomRule.minimumAge !== null && userMinAge < verifiedCustomRule.minimumAge)
    ) {
      customReasonCodes.push('PROVIDER_AGE_RESTRICTED');
    } else if (
      verifiedCustomRule.requiresGuardianConsent === true &&
      !isAdultAgeBand(platformDeclaration.ageBand)
    ) {
      customReasonCodes.push('PROVIDER_AGE_RESTRICTED');
    }

    if (customReasonCodes.length > 0) {
      const primary = customReasonCodes[0]!;
      const isGuardianMismatch =
        verifiedCustomRule.requiresGuardianConsent === true &&
        !isAdultAgeBand(platformDeclaration.ageBand) &&
        (verifiedCustomRule.minimumAge === null || userMinAge >= verifiedCustomRule.minimumAge);
      const message =
        primary === 'PROVIDER_REGION_RESTRICTED'
          ? verifiedCustomRule.restrictionReason ??
            `${verifiedCustomRule.displayName} is not available in your declared region under the provider’s terms.`
          : isGuardianMismatch
            ? `${verifiedCustomRule.displayName} requires separate parent or guardian consent under the provider’s terms. Guardian consent for Vossan does not satisfy a third-party provider’s requirements.`
            : verifiedCustomRule.restrictionReason ??
              `${verifiedCustomRule.displayName} requires users to meet its independent minimum age requirement (${verifiedCustomRule.minimumAge ?? 18}+).`;

      return {
        layer: 'provider',
        providerId: 'custom',
        providerKey,
        status: primary === 'PROVIDER_AGE_RESTRICTED' ? 'not_eligible' : 'restricted',
        allowed: false,
        rule: verifiedCustomRule,
        verificationStatus: verifiedCustomRule.eligibilityStatus,
        verifiedByVossan: true,
        reasonCodes: customReasonCodes,
        primaryErrorCode: primary,
        requiresRenewal: false,
        applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
        message,
      };
    }

    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'eligible',
      allowed: true,
      rule: verifiedCustomRule,
      verificationStatus: 'verified',
      verifiedByVossan: true,
      reasonCodes: [],
      primaryErrorCode: null,
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message: `Verified provider rules for ${verifiedCustomRule.displayName} are satisfied for your declared eligibility. Vossan does not verify your external provider account.`,
    };
  }

  if (!customProviderDeclaration) {
    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'unknown',
      allowed: false,
      rule,
      verificationStatus: 'unknown',
      verifiedByVossan: false,
      reasonCodes: ['PROVIDER_POLICY_UNKNOWN'],
      primaryErrorCode: 'PROVIDER_POLICY_UNKNOWN',
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message:
        'Review your custom AI provider’s official terms and submit a local eligibility declaration before connecting.',
    };
  }

  const declarationValid = isValidCustomProviderEligibilityDeclaration(
    customProviderDeclaration,
    providerKey,
    PROVIDER_ELIGIBILITY_POLICY_VERSION,
  );
  if (!declarationValid) {
    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'unknown',
      allowed: false,
      rule,
      verificationStatus: 'unknown',
      verifiedByVossan: false,
      reasonCodes: ['PROVIDER_POLICY_UNKNOWN'],
      primaryErrorCode: 'PROVIDER_POLICY_UNKNOWN',
      requiresRenewal:
        (customProviderDeclaration as { policyVersion?: unknown }).policyVersion !==
        PROVIDER_ELIGIBILITY_POLICY_VERSION,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message:
        'Your custom provider eligibility declaration is incomplete or outdated. Confirm your provider’s official terms before sending requests.',
    };
  }

  if (!customProviderDeclaration.providerMinimumAgeKnown) {
    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'unknown',
      allowed: false,
      rule,
      verificationStatus: 'unknown',
      verifiedByVossan: false,
      reasonCodes: ['PROVIDER_POLICY_UNKNOWN'],
      primaryErrorCode: 'PROVIDER_POLICY_UNKNOWN',
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message:
        'Your custom provider’s age requirements are marked as unknown. Vossan blocks external AI transmission until you confirm the provider’s applicable age policy.',
    };
  }

  if (customProviderDeclaration.userRegionRestrictedByProvider) {
    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'restricted',
      allowed: false,
      rule,
      verificationStatus: 'restricted',
      verifiedByVossan: false,
      reasonCodes: ['PROVIDER_REGION_RESTRICTED'],
      primaryErrorCode: 'PROVIDER_REGION_RESTRICTED',
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message:
        'You indicated that this custom AI provider is restricted in your region. Choose an eligible provider or continue using Vossan locally.',
    };
  }

  if (
    customProviderDeclaration.providerMinimumAge !== null &&
    userMinAge < customProviderDeclaration.providerMinimumAge
  ) {
    return {
      layer: 'provider',
      providerId: 'custom',
      providerKey,
      status: 'not_eligible',
      allowed: false,
      rule,
      verificationStatus: 'restricted',
      verifiedByVossan: false,
      reasonCodes: ['PROVIDER_AGE_RESTRICTED'],
      primaryErrorCode: 'PROVIDER_AGE_RESTRICTED',
      requiresRenewal: false,
      applicablePolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      message: `This custom AI provider requires users to be at least ${customProviderDeclaration.providerMinimumAge} years old, which does not match your declared age band.`,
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
      'Local custom provider eligibility declaration recorded. Vossan does not independently verify third-party provider terms or account eligibility.',
  };
}

/**
 * Deterministic combined evaluation order:
 * 1. Platform eligibility is evaluated first (never bypassed by provider choice).
 * 2. Provider eligibility is evaluated independently when an AI feature is requested.
 */
export function evaluateCombinedEligibility(params: {
  platformDeclaration: PlatformEligibilityDeclaration | null | undefined;
  feature: PlatformFeatureId;
  provider?: {
    providerId: 'gemini' | 'custom';
    providerKey?: string;
    customProviderDeclaration?: CustomProviderEligibilityDeclaration | null;
  };
  options?: EligibilityEvaluationOptions;
}): CombinedEligibilityDecision {
  const platform = evaluatePlatformEligibility({
    declaration: params.platformDeclaration,
    feature: params.feature,
  });

  if (!platform.allowed) {
    return {
      status: platform.status,
      allowed: false,
      feature: params.feature,
      platform,
      provider: null,
      reasonCodes: platform.reasonCodes,
      primaryErrorCode: platform.primaryErrorCode,
      restrictedCapabilities: platform.restrictedCapabilities,
      applicablePolicyVersions: {
        platformPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
        providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
        jurisdictionRuleVersion: platform.jurisdictionRule?.ruleVersion ?? null,
      },
      requiresRenewal: platform.requiresRenewal,
      message: platform.message,
    };
  }

  if (!params.provider) {
    return {
      status: platform.status,
      allowed: true,
      feature: params.feature,
      platform,
      provider: null,
      reasonCodes: platform.reasonCodes,
      primaryErrorCode: null,
      restrictedCapabilities: platform.restrictedCapabilities,
      applicablePolicyVersions: {
        platformPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
        providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
        jurisdictionRuleVersion: platform.jurisdictionRule?.ruleVersion ?? null,
      },
      requiresRenewal: false,
      message: platform.message,
    };
  }

  const provider = evaluateProviderEligibility({
    providerId: params.provider.providerId,
    providerKey: params.provider.providerKey,
    platformDeclaration: params.platformDeclaration,
    customProviderDeclaration: params.provider.customProviderDeclaration,
    options: params.options,
  });

  const combinedReasonCodes = Array.from(
    new Set<EligibilityErrorCode>([...platform.reasonCodes, ...provider.reasonCodes]),
  );

  return {
    status: provider.allowed ? platform.status : provider.status,
    allowed: provider.allowed,
    feature: params.feature,
    platform,
    provider,
    reasonCodes: combinedReasonCodes,
    primaryErrorCode: provider.allowed ? null : provider.primaryErrorCode,
    restrictedCapabilities: platform.restrictedCapabilities,
    applicablePolicyVersions: {
      platformPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
      jurisdictionRuleVersion: platform.jurisdictionRule?.ruleVersion ?? null,
    },
    requiresRenewal: platform.requiresRenewal || provider.requiresRenewal,
    message: provider.allowed ? provider.message : provider.message,
  };
}

export interface PremiumPurchaseEligibilityEvaluation {
  readonly layer: 'premium_purchase';
  readonly allowed: boolean;
  readonly isMinorOrUnknown: boolean;
  readonly requiresGuardianForPurchases: boolean;
  readonly status: 'eligible' | 'guardian_consent_required' | 'unknown';
  readonly reasonCode: 'GUARDIAN_PAYMENT_REQUIRED' | null;
  readonly notice: string;
}

export interface PaidPlanMinorGuidance {
  isMinorOrUnknown: boolean;
  requiresGuardianForPurchases: boolean;
  notice: string;
}

/**
 * Layer 3: Independent Premium Purchase Eligibility.
 * Strictly separate from Vossan Platform Eligibility and AI Provider Eligibility.
 * Does not claim contract validity or verify payment-holder identity.
 */
export function evaluatePremiumPurchaseEligibility(
  declaration: PlatformEligibilityDeclaration | null | undefined,
): PremiumPurchaseEligibilityEvaluation {
  if (!declaration || !isValidPlatformEligibilityDeclaration(declaration)) {
    return {
      layer: 'premium_purchase',
      allowed: false,
      isMinorOrUnknown: true,
      requiresGuardianForPurchases: true,
      status: 'unknown',
      reasonCode: 'GUARDIAN_PAYMENT_REQUIRED',
      notice:
        'Confirm your region and age band before subscribing. Where required by applicable law, a parent or legal guardian must handle paid Premium subscription purchases for users under 18.',
    };
  }

  if (declaration.ageBand !== '18_plus') {
    return {
      layer: 'premium_purchase',
      allowed: false,
      isMinorOrUnknown: true,
      requiresGuardianForPurchases: true,
      status: 'guardian_consent_required',
      reasonCode: 'GUARDIAN_PAYMENT_REQUIRED',
      notice:
        'Because your declared age band is under 18, a parent or legal guardian must handle paid Premium subscription purchases and billing agreements where applicable. Vossan Premium eligibility is separate from AI provider eligibility.',
    };
  }

  return {
    layer: 'premium_purchase',
    allowed: true,
    isMinorOrUnknown: false,
    requiresGuardianForPurchases: false,
    status: 'eligible',
    reasonCode: null,
    notice:
      'Eligible for adult Premium subscription checkout. Vossan Premium covers Vossan features only and is completely separate from third-party AI provider eligibility or billing.',
  };
}

/**
 * Compatibility helper delegating to the independent Layer 3 Premium Purchase Eligibility evaluator.
 */
export function evaluatePaidPlanMinorGuidance(
  declaration: PlatformEligibilityDeclaration | null | undefined,
): PaidPlanMinorGuidance {
  const res = evaluatePremiumPurchaseEligibility(declaration);
  return {
    isMinorOrUnknown: res.isMinorOrUnknown,
    requiresGuardianForPurchases: res.requiresGuardianForPurchases,
    notice: res.notice,
  };
}

