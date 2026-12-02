import {
  EligibilityError,
  evaluateCombinedEligibility,
  type CombinedEligibilityDecision,
  type EligibilityEvaluationOptions,
  type PlatformFeatureId,
  type ProviderEligibilityDeclaration,
} from '../domain/eligibility';
import {
  describeProviderForDisclosure,
  getThirdPartyProviderKey,
  hasValidDisclosureConsent,
  ThirdPartyDisclosureRequiredError,
  type ProviderIdentityInput,
  type ThirdPartyDisclosureMap,
  type ThirdPartyDisclosurePurpose,
} from '../domain/permissions';
import type { ThirdPartyAIDisclosureGatePort } from './ports';

/**
 * Authoritative client-side AI Provider Eligibility & Third-Party Disclosure Gate (L1 Application).
 *
 * Enforcement order before ANY external AI network I/O:
 * 1. Provider Eligibility Layer (independent provider policy for the specific provider).
 * 2. Independent Third-Party AI Transmission Disclosure Consent (providerKey + purpose + version).
 *
 * Fail-closed invariant:
 * - Missing provider declaration, restricted provider, or missing disclosure consent
 *   ALWAYS throws BEFORE any fetch() is issued.
 */
export class ThirdPartyAIDisclosureGate implements ThirdPartyAIDisclosureGatePort {
  private records: ThirdPartyDisclosureMap | undefined;
  private providerEligibility: Record<string, ProviderEligibilityDeclaration> = {};
  private readonly options: EligibilityEvaluationOptions;

  constructor(
    initialRecords?: ThirdPartyDisclosureMap,
    initialProviderEligibility?: Record<string, ProviderEligibilityDeclaration>,
    options?: EligibilityEvaluationOptions,
  ) {
    this.records = initialRecords ? { ...initialRecords } : undefined;
    this.providerEligibility = initialProviderEligibility ? { ...initialProviderEligibility } : {};
    this.options = options ?? {};
  }

  setConsentRecords(records: ThirdPartyDisclosureMap | undefined): void {
    this.records = records ? { ...records } : undefined;
  }

  setProviderEligibility(
    records: Record<string, ProviderEligibilityDeclaration> | undefined,
  ): void {
    this.providerEligibility = records ? { ...records } : {};
  }

  getProviderEligibility(providerKey: string): ProviderEligibilityDeclaration | null {
    return (
      this.providerEligibility[providerKey] ??
      (providerKey === 'gemini:google' ? this.providerEligibility.gemini ?? null : null)
    );
  }

  /** Backward-compatible aliases for custom-provider call sites. */
  setCustomProviderEligibility(
    records: Record<string, ProviderEligibilityDeclaration> | undefined,
  ): void {
    this.setProviderEligibility(records);
  }

  getCustomProviderEligibility(providerKey: string): ProviderEligibilityDeclaration | null {
    return this.getProviderEligibility(providerKey);
  }

  evaluateAIProviderEligibility(
    provider: ProviderIdentityInput,
    feature?: PlatformFeatureId,
  ): CombinedEligibilityDecision {
    const resolvedFeature: PlatformFeatureId =
      feature ?? (provider.provider === 'gemini' ? 'ai_byok_gemini' : 'ai_byok_custom');
    const providerKey = getThirdPartyProviderKey(provider);

    return evaluateCombinedEligibility({
      feature: resolvedFeature,
      provider: {
        providerId: provider.provider,
        providerKey,
        declaration: this.providerEligibility[providerKey] ?? null,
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
      const code = decision.primaryErrorCode ?? 'PROVIDER_POLICY_UNKNOWN';
      throw new EligibilityError(code, decision.message, decision.status, 'provider', decision);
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
    // 1. Authoritative independent provider eligibility check FIRST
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
