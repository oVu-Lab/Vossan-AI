import {
  EligibilityError,
  evaluateCombinedEligibility,
  evaluatePlatformEligibility,
  type CombinedEligibilityDecision,
  type CustomProviderEligibilityDeclaration,
  type EligibilityEvaluationOptions,
  type PlatformEligibilityDeclaration,
  type PlatformFeatureId,
} from '../domain/eligibility';
import {
  AGE_POLICY_VERSION,
  AgeConfirmationRequiredError,
  describeProviderForDisclosure,
  getThirdPartyProviderKey,
  hasValidDisclosureConsent,
  isValidAgePolicyConsent,
  ThirdPartyDisclosureRequiredError,
  type AgePolicyConsentRecord,
  type ProviderIdentityInput,
  type ThirdPartyDisclosureMap,
  type ThirdPartyDisclosurePurpose,
} from '../domain/permissions';
import type { ThirdPartyAIDisclosureGatePort } from './ports';

/**
 * Authoritative client-side AI Eligibility & Third-Party Disclosure Gate (L1 Application).
 *
 * Enforcement order before ANY external AI network I/O:
 * 1. Platform Eligibility Layer (jurisdiction-aware, data-minimizing declaration).
 * 2. Provider Eligibility Layer (independent provider policy: Gemini client/age restrictions
 *    or local custom provider terms declaration).
 * 3. Independent Third-Party AI Transmission Disclosure Consent (providerKey + purpose + version).
 *
 * Fail-closed invariant:
 * - Unknown jurisdiction, missing declaration, unfulfilled guardian consent, restricted provider,
 *   or missing disclosure consent ALWAYS throw BEFORE any fetch() is issued.
 */
export class ThirdPartyAIDisclosureGate implements ThirdPartyAIDisclosureGatePort {
  private records: ThirdPartyDisclosureMap | undefined;
  private platformEligibility: PlatformEligibilityDeclaration | null = null;
  private customProviderEligibility: Record<string, CustomProviderEligibilityDeclaration> = {};
  private ageConsent: AgePolicyConsentRecord | null = null;
  private readonly options: EligibilityEvaluationOptions;

  constructor(
    initialRecords?: ThirdPartyDisclosureMap,
    initialPlatformEligibility?: PlatformEligibilityDeclaration | null,
    initialCustomProviderEligibility?: Record<string, CustomProviderEligibilityDeclaration>,
    options?: EligibilityEvaluationOptions,
  ) {
    this.records = initialRecords ? { ...initialRecords } : undefined;
    this.platformEligibility = initialPlatformEligibility ?? null;
    this.customProviderEligibility = initialCustomProviderEligibility
      ? { ...initialCustomProviderEligibility }
      : {};
    this.options = options ?? {};
  }

  setConsentRecords(records: ThirdPartyDisclosureMap | undefined): void {
    this.records = records ? { ...records } : undefined;
  }

  setPlatformEligibility(declaration: PlatformEligibilityDeclaration | null | undefined): void {
    this.platformEligibility = declaration ?? null;
  }

  getPlatformEligibility(): PlatformEligibilityDeclaration | null {
    return this.platformEligibility;
  }

  setCustomProviderEligibility(
    records: Record<string, CustomProviderEligibilityDeclaration> | undefined,
  ): void {
    this.customProviderEligibility = records ? { ...records } : {};
  }

  getCustomProviderEligibility(providerKey: string): CustomProviderEligibilityDeclaration | null {
    return this.customProviderEligibility[providerKey] ?? null;
  }

  /** Legacy compatibility setter (retained solely for migration helpers). */
  setAgeConsent(record: AgePolicyConsentRecord | null | undefined): void {
    this.ageConsent = record ?? null;
  }

  getAgeConsent(): AgePolicyConsentRecord | null {
    return this.ageConsent;
  }

  isAgeConfirmed(): boolean {
    if (this.platformEligibility) {
      return evaluatePlatformEligibility({
        declaration: this.platformEligibility,
        feature: 'local_workspace',
      }).allowed;
    }
    return isValidAgePolicyConsent(this.ageConsent, AGE_POLICY_VERSION);
  }

  assertAgeConfirmed(): void {
    if (this.platformEligibility) {
      const evalResult = evaluatePlatformEligibility({
        declaration: this.platformEligibility,
        feature: 'local_workspace',
      });
      if (!evalResult.allowed) {
        throw new EligibilityError(
          evalResult.primaryErrorCode ?? 'PLATFORM_ELIGIBILITY_REQUIRED',
          evalResult.message,
          evalResult.status,
          'platform',
          evalResult,
        );
      }
      return;
    }
    if (!this.isAgeConfirmed()) {
      throw new AgeConfirmationRequiredError(
        'Select your country or region and age eligibility band before using this feature.',
      );
    }
  }

  evaluateAIProviderEligibility(
    provider: ProviderIdentityInput,
    feature?: PlatformFeatureId,
  ): CombinedEligibilityDecision {
    const resolvedFeature: PlatformFeatureId =
      feature ?? (provider.provider === 'gemini' ? 'ai_byok_gemini' : 'ai_byok_custom');
    const providerKey = getThirdPartyProviderKey(provider);
    const customDecl =
      provider.provider === 'custom' ? this.customProviderEligibility[providerKey] ?? null : null;

    return evaluateCombinedEligibility({
      platformDeclaration: this.platformEligibility,
      feature: resolvedFeature,
      provider: {
        providerId: provider.provider,
        providerKey,
        customProviderDeclaration: customDecl,
      },
      options: this.options,
    });
  }

  assertAIProviderEligible(
    provider: ProviderIdentityInput,
    feature?: PlatformFeatureId,
  ): void {
    const decision = this.evaluateAIProviderEligibility(provider, feature);
    if (!decision.allowed) {
      const code = decision.primaryErrorCode ?? 'PLATFORM_ELIGIBILITY_REQUIRED';
      const layer = decision.provider && !decision.provider.allowed ? 'provider' : 'platform';
      throw new EligibilityError(code, decision.message, decision.status, layer, decision);
    }
  }

  isAllowed(
    provider: ProviderIdentityInput,
    purpose: ThirdPartyDisclosurePurpose,
    feature?: PlatformFeatureId,
  ): boolean {
    const decision = this.evaluateAIProviderEligibility(provider, feature);
    if (!decision.allowed) return false;
    return hasValidDisclosureConsent(this.records, provider, purpose);
  }

  assertAllowed(
    provider: ProviderIdentityInput,
    purpose: ThirdPartyDisclosurePurpose,
    feature?: PlatformFeatureId,
  ): void {
    // 1. Authoritative platform + independent provider eligibility check FIRST
    this.assertAIProviderEligible(provider, feature);

    // 2. Separate, independent third-party AI disclosure consent check
    if (!hasValidDisclosureConsent(this.records, provider, purpose)) {
      const win = (globalThis as { window?: { dispatchEvent?: (event: Event) => boolean } }).window;
      if (win && typeof win.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        win.dispatchEvent(
          new CustomEvent('vossan:ai-disclosure-required', {
            detail: { provider, purpose },
          }),
        );
      }
      throw new ThirdPartyDisclosureRequiredError(describeProviderForDisclosure(provider), purpose);
    }
  }
}
