import {
  AGE_POLICY_VERSION,
  assertAgePolicyConsentValid,
  assertThirdPartyDisclosureAllowed,
  hasValidDisclosureConsent,
  isValidAgePolicyConsent,
  type AgePolicyConsentRecord,
  type ProviderIdentityInput,
  type ThirdPartyDisclosureMap,
  type ThirdPartyDisclosurePurpose,
} from '../domain/permissions';
import type { ThirdPartyAIDisclosureGatePort } from './ports';

/**
 * Holds the user's current provider-scoped disclosure records and versioned 18+
 * age-confirmation record for transmission-boundary enforcement. The UI updates records
 * from IndexedDB preferences; the provider consults the same gate immediately before network I/O.
 */
export class ThirdPartyAIDisclosureGate implements ThirdPartyAIDisclosureGatePort {
  private records: ThirdPartyDisclosureMap | undefined;
  private ageConsent: AgePolicyConsentRecord | null | undefined = null;

  setConsentRecords(records: ThirdPartyDisclosureMap | undefined): void {
    this.records = records;
  }

  setAgeConsent(record: AgePolicyConsentRecord | null | undefined): void {
    this.ageConsent = record ?? null;
  }

  getAgeConsent(): AgePolicyConsentRecord | null | undefined {
    return this.ageConsent;
  }

  isAgeConfirmed(): boolean {
    return isValidAgePolicyConsent(this.ageConsent, AGE_POLICY_VERSION);
  }

  assertAgeConfirmed(): void {
    assertAgePolicyConsentValid(this.ageConsent, AGE_POLICY_VERSION);
  }

  isAllowed(provider: ProviderIdentityInput, purpose: ThirdPartyDisclosurePurpose): boolean {
    return this.isAgeConfirmed() && hasValidDisclosureConsent(this.records, provider, purpose);
  }

  assertAllowed(provider: ProviderIdentityInput, purpose: ThirdPartyDisclosurePurpose): void {
    this.assertAgeConfirmed();
    try {
      assertThirdPartyDisclosureAllowed(this.records, provider, purpose);
    } catch (err) {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('vossan:ai-disclosure-required', {
            detail: { provider, purpose },
          }),
        );
      }
      throw err;
    }
  }
}
