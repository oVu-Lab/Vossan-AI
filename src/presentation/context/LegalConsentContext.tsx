import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createInitialLegalConsentState,
  evaluateTermsAcceptance,
  LEGAL_POLICY_CATALOG,
  recordPolicyAcceptance,
  type AcceptanceType,
  type LegalConsentState,
  type LegalPolicyDefinition,
  type TermsAcceptanceEvaluation,
} from '../../domain/legalConsent';
import { useApp } from './AppContext';

export interface LegalConsentContextValue {
  state: LegalConsentState;
  catalog: readonly LegalPolicyDefinition[];
  termsEvaluation: TermsAcceptanceEvaluation;
  acceptTerms: (acceptanceType?: AcceptanceType) => LegalConsentState;
  acknowledgePrivacy: () => LegalConsentState;
}

const LegalConsentContext = createContext<LegalConsentContextValue | null>(null);

export const LegalConsentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { services } = useApp();
  const legalConsentService = services.legalConsentService;

  const catalog = useMemo<readonly LegalPolicyDefinition[]>(
    () => (legalConsentService ? legalConsentService.getCatalog() : LEGAL_POLICY_CATALOG),
    [legalConsentService],
  );

  const [state, setState] = useState<LegalConsentState>(() =>
    legalConsentService ? legalConsentService.getState() : createInitialLegalConsentState(),
  );

  useEffect(() => {
    if (!legalConsentService) return;
    setState(legalConsentService.getState());
    const unsubscribe = legalConsentService.subscribe((nextState) => {
      setState(nextState);
    });
    return () => {
      unsubscribe();
    };
  }, [legalConsentService]);

  const termsEvaluation = useMemo<TermsAcceptanceEvaluation>(
    () => evaluateTermsAcceptance(state, catalog),
    [state, catalog],
  );

  const acceptTerms = useCallback(
    (acceptanceType?: AcceptanceType): LegalConsentState => {
      const resolvedType: AcceptanceType =
        acceptanceType ??
        (termsEvaluation.status === 'renewal_required' ? 'terms_renewal' : 'first_use_terms');

      if (legalConsentService) {
        const next = legalConsentService.acceptTerms(resolvedType);
        setState(next);
        return next;
      }

      const next = recordPolicyAcceptance(state, {
        policyId: 'terms',
        acceptanceType: resolvedType,
        catalog,
      });
      setState(next);
      return next;
    },
    [catalog, legalConsentService, state, termsEvaluation.status],
  );

  const acknowledgePrivacy = useCallback((): LegalConsentState => {
    if (legalConsentService) {
      const next = legalConsentService.acknowledgePrivacy();
      setState(next);
      return next;
    }

    const next = recordPolicyAcceptance(state, {
      policyId: 'privacy',
      acceptanceType: 'privacy_acknowledgment',
      catalog,
    });
    setState(next);
    return next;
  }, [catalog, legalConsentService, state]);

  const value = useMemo<LegalConsentContextValue>(
    () => ({
      state,
      catalog,
      termsEvaluation,
      acceptTerms,
      acknowledgePrivacy,
    }),
    [state, catalog, termsEvaluation, acceptTerms, acknowledgePrivacy],
  );

  return <LegalConsentContext.Provider value={value}>{children}</LegalConsentContext.Provider>;
};

const FALLBACK_LEGAL_CONSENT_VALUE: LegalConsentContextValue = (() => {
  const initialState = createInitialLegalConsentState();
  return {
    state: initialState,
    catalog: LEGAL_POLICY_CATALOG,
    termsEvaluation: evaluateTermsAcceptance(initialState, LEGAL_POLICY_CATALOG),
    acceptTerms: (acceptanceType: AcceptanceType = 'first_use_terms') =>
      recordPolicyAcceptance(initialState, {
        policyId: 'terms',
        acceptanceType,
        catalog: LEGAL_POLICY_CATALOG,
      }),
    acknowledgePrivacy: () =>
      recordPolicyAcceptance(initialState, {
        policyId: 'privacy',
        acceptanceType: 'privacy_acknowledgment',
        catalog: LEGAL_POLICY_CATALOG,
      }),
  };
})();

export function useLegalConsent(): LegalConsentContextValue {
  const ctx = useContext(LegalConsentContext);
  return ctx ?? FALLBACK_LEGAL_CONSENT_VALUE;
}
