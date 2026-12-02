import {
  evaluateTermsAcceptance,
  LEGAL_POLICY_CATALOG,
  recordPolicyAcceptance,
  type AcceptanceType,
  type LegalConsentState,
  type LegalPolicyDefinition,
  type TermsAcceptanceEvaluation,
} from '../domain/legalConsent';
import type { LegalConsentServicePort, LegalConsentStorePort } from './ports';

/**
 * Application Service for Legal Policy & Consent State (L1 Application).
 *
 * Strictly local: never issues network, Worker, or D1 requests.
 */
export interface LegalConsentServiceOptions {
  store: LegalConsentStorePort;
  catalog?: readonly LegalPolicyDefinition[];
}

export class LegalConsentService implements LegalConsentServicePort {
  private readonly store: LegalConsentStorePort;
  private readonly catalog: readonly LegalPolicyDefinition[];

  constructor(options: LegalConsentServiceOptions) {
    this.store = options.store;
    this.catalog = options.catalog ?? LEGAL_POLICY_CATALOG;
  }

  getState(): LegalConsentState {
    return this.store.loadState();
  }

  getCatalog(): readonly LegalPolicyDefinition[] {
    return this.catalog;
  }

  evaluateTerms(): TermsAcceptanceEvaluation {
    return evaluateTermsAcceptance(this.store.loadState(), this.catalog);
  }

  acceptTerms(acceptanceType: AcceptanceType, acceptedAtIso?: string): LegalConsentState {
    const current = this.store.loadState();
    const next = recordPolicyAcceptance(current, {
      policyId: 'terms',
      acceptanceType,
      acceptedAtIso,
      catalog: this.catalog,
    });
    return this.store.saveState(next);
  }

  acknowledgePrivacy(acceptedAtIso?: string): LegalConsentState {
    const current = this.store.loadState();
    const next = recordPolicyAcceptance(current, {
      policyId: 'privacy',
      acceptanceType: 'privacy_acknowledgment',
      acceptedAtIso,
      catalog: this.catalog,
    });
    return this.store.saveState(next);
  }

  subscribe(listener: (state: LegalConsentState) => void): () => void {
    return this.store.subscribe(listener);
  }

  dispose(): void {
    this.store.dispose();
  }
}
