/**
 * Google Gemini Availability & Rejection Reason Classifier (L0 Domain — Pure TypeScript).
 *
 * Architectural invariants:
 * - ZERO React, Dexie, network, or browser storage dependencies.
 * - Every rejection reason has its own distinct code, user-facing message, and action.
 * - NEVER falls back to the region-blocked message for loading, network errors,
 *   unknown/VPN regions, age-band blocks, missing confirmations, or unmapped codes.
 * - Only '13_15' and '16_17' block Gemini on age band; null/local-only and '18_plus'
 *   are allowed once the 18+ & Google Terms confirmation is completed.
 * - Only BLOCKED_LAUNCH_COUNTRIES (EU27 + IS, LI, NO, GB, CH) trigger REGION_BLOCKED.
 */

import {
  BLOCKED_LAUNCH_COUNTRIES,
  normalizeCountryCode,
  type RegionStatus,
} from './regionPolicy';

export type GeminiAgeBand = '13_15' | '16_17' | '18_plus' | null | undefined;

export type GeminiRegionCheckState =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly region: RegionStatus }
  | { readonly status: 'error'; readonly httpStatus?: number; readonly errorMessage?: string };

export type GeminiRejectionCode =
  | 'REGION_BLOCKED'
  | 'REGION_UNKNOWN'
  | 'REGION_CHECK_FAILED'
  | 'AGE_BAND_UNDER_18'
  | 'CONFIRMATION_MISSING'
  | 'DISCLOSURE_CONSENT_MISSING';

export type GeminiRejectionAction =
  | 'none'
  | 'retry_region'
  | 'open_confirmation'
  | 'open_disclosure';

export interface GeminiRejectionPresentation {
  readonly code: string;
  readonly message: string;
  readonly action: GeminiRejectionAction;
  readonly actionLabel: string | null;
}

export interface GeminiAvailabilityInput {
  readonly ageBand: GeminiAgeBand;
  readonly regionState: GeminiRegionCheckState;
  readonly hasValidConfirmation?: boolean;
  readonly requireConfirmation?: boolean;
  readonly hasDisclosureConsent?: boolean;
  readonly requireDisclosure?: boolean;
}

export interface GeminiAvailabilityDecision {
  readonly allowed: boolean;
  readonly loading: boolean;
  readonly code: GeminiRejectionCode | null;
  readonly message: string | null;
  readonly action: GeminiRejectionAction;
  readonly actionLabel: string | null;
}

export const GEMINI_REJECTION_MESSAGES: Readonly<Record<GeminiRejectionCode, string>> = {
  REGION_BLOCKED: "Google Gemini isn't available in your region yet.",
  REGION_UNKNOWN:
    "We couldn't check your region. Turn off VPN or private relay and try again.",
  REGION_CHECK_FAILED: "Couldn't reach Vossan AI to check availability.",
  AGE_BAND_UNDER_18: 'Google Gemini is for users 18 and older.',
  CONFIRMATION_MISSING: "Confirm you're 18+ and accept Google's terms to continue.",
  DISCLOSURE_CONSENT_MISSING:
    'Review and accept the third-party AI disclosure to continue.',
};

export function getGeminiRejectionPresentation(code: string): GeminiRejectionPresentation {
  switch (code) {
    case 'REGION_BLOCKED':
      return {
        code,
        message: GEMINI_REJECTION_MESSAGES.REGION_BLOCKED,
        action: 'none',
        actionLabel: null,
      };
    case 'REGION_UNKNOWN':
      return {
        code,
        message: GEMINI_REJECTION_MESSAGES.REGION_UNKNOWN,
        action: 'retry_region',
        actionLabel: 'Retry',
      };
    case 'REGION_CHECK_FAILED':
      return {
        code,
        message: GEMINI_REJECTION_MESSAGES.REGION_CHECK_FAILED,
        action: 'retry_region',
        actionLabel: 'Retry',
      };
    case 'AGE_BAND_UNDER_18':
      return {
        code,
        message: GEMINI_REJECTION_MESSAGES.AGE_BAND_UNDER_18,
        action: 'none',
        actionLabel: null,
      };
    case 'CONFIRMATION_MISSING':
      return {
        code,
        message: GEMINI_REJECTION_MESSAGES.CONFIRMATION_MISSING,
        action: 'open_confirmation',
        actionLabel: 'Open 18+ confirmation',
      };
    case 'DISCLOSURE_CONSENT_MISSING':
      return {
        code,
        message: GEMINI_REJECTION_MESSAGES.DISCLOSURE_CONSENT_MISSING,
        action: 'open_disclosure',
        actionLabel: 'Review disclosure',
      };
    default: {
      const safeCode = code.trim() || 'UNKNOWN_ERROR';
      return {
        code: safeCode,
        message: `Google Gemini couldn't be enabled right now (${safeCode}).`,
        action: 'none',
        actionLabel: null,
      };
    }
  }
}

function rejectWith(code: GeminiRejectionCode): GeminiAvailabilityDecision {
  const presentation = getGeminiRejectionPresentation(code);
  return {
    allowed: false,
    loading: false,
    code,
    message: presentation.message,
    action: presentation.action,
    actionLabel: presentation.actionLabel,
  };
}

export function isMinorAgeBandForGemini(ageBand: GeminiAgeBand): boolean {
  return ageBand === '13_15' || ageBand === '16_17';
}

export function evaluateGeminiAvailability(
  input: GeminiAvailabilityInput,
): GeminiAvailabilityDecision {
  // Gate 1: Account age band (ONLY 13_15 and 16_17 block Gemini; null/local-only & 18_plus pass)
  if (isMinorAgeBandForGemini(input.ageBand)) {
    return rejectWith('AGE_BAND_UNDER_18');
  }

  // Gate 2: Region status check (loading / error / blocked / unknown)
  if (input.regionState.status === 'loading') {
    return {
      allowed: false,
      loading: true,
      code: null,
      message: 'Checking regional availability…',
      action: 'none',
      actionLabel: null,
    };
  }

  if (input.regionState.status === 'error') {
    return rejectWith('REGION_CHECK_FAILED');
  }

  const normalizedCountry = normalizeCountryCode(input.regionState.region?.country);
  if (BLOCKED_LAUNCH_COUNTRIES.has(normalizedCountry)) {
    return rejectWith('REGION_BLOCKED');
  }
  if (
    normalizedCountry === 'XX' ||
    normalizedCountry === 'T1' ||
    input.regionState.region?.geminiAllowed !== true
  ) {
    return rejectWith('REGION_UNKNOWN');
  }

  // Gate 3: 18+ & Google Terms confirmation
  if (input.requireConfirmation && !input.hasValidConfirmation) {
    return rejectWith('CONFIRMATION_MISSING');
  }

  // Gate 4: Third-party AI disclosure consent
  if (input.requireDisclosure && !input.hasDisclosureConsent) {
    return rejectWith('DISCLOSURE_CONSENT_MISSING');
  }

  return {
    allowed: true,
    loading: false,
    code: null,
    message: null,
    action: 'none',
    actionLabel: null,
  };
}
