import {
  assertThirdPartyDisclosureAllowed,
  hasValidDisclosureConsent,
  type ProviderIdentityInput,
  type ThirdPartyDisclosureMap,
  type ThirdPartyDisclosurePurpose,
} from '../domain/permissions';
import type { ThirdPartyAIDisclosureGatePort } from './ports';

/**
 * Holds the user's current provider-scoped disclosure records for transmission-boundary
 * enforcement. The UI updates records from IndexedDB preferences; the provider consults
 * the same gate immediately before network I/O.
 */
export class ThirdPartyAIDisclosureGate implements ThirdPartyAIDisclosureGatePort {
  private records: ThirdPartyDisclosureMap | undefined;

  setConsentRecords(records: ThirdPartyDisclosureMap | undefined): void {
    this.records = records;
  }

  isAllowed(provider: ProviderIdentityInput, purpose: ThirdPartyDisclosurePurpose): boolean {
    return hasValidDisclosureConsent(this.records, provider, purpose);
  }

  assertAllowed(provider: ProviderIdentityInput, purpose: ThirdPartyDisclosurePurpose): void {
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
