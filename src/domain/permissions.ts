import type { AICapabilityId, AIProviderType } from './aiContracts';
import type { AgePolicyConsentRecord } from './types';

/**
 * Current third-party AI disclosure copy/document version.
 *
 * Consent records must carry this version. When the disclosure text materially changes,
 * bumping this value makes previously stored consents invalid until the user re-reads and
 * reconfirms the new disclosure.
 */
export const THIRD_PARTY_DISCLOSURE_VERSION = 1 as const;

/**
 * @deprecated Legacy v1 unconditional 18+ confirmation constants retained solely for
 * backward-compatible schema migration from pre-v2 local records.
 * Active platform eligibility is governed exclusively by `src/domain/eligibility.ts`.
 */
export const AGE_POLICY_VERSION = 1 as const;

/** @deprecated Legacy v1 migration constant; not displayed or enforced in active UI. */
export const AGE_CONFIRMATION_CHECKBOX_TEXT = 'I confirm that I am at least 18 years old.' as const;

export type { AgePolicyConsentRecord };

/** @deprecated Legacy v1 error retained only for backward-compatible type imports. */
export class AgeConfirmationRequiredError extends Error {
  readonly code = 'AGE_CONFIRMATION_REQUIRED' as const;

  constructor(
    message: string = 'Select your country or region and age eligibility band under the current policy version before proceeding.',
  ) {
    super(message);
    this.name = 'AgeConfirmationRequiredError';
  }
}

export function isValidAgePolicyConsent(
  record: unknown,
  requiredVersion: number = AGE_POLICY_VERSION,
): record is AgePolicyConsentRecord {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
  const candidate = record as Partial<AgePolicyConsentRecord>;
  if (candidate.confirmed18Plus !== true) return false;
  if (
    typeof candidate.policyVersion !== 'number' ||
    !Number.isInteger(candidate.policyVersion) ||
    candidate.policyVersion !== requiredVersion
  ) {
    return false;
  }
  if (typeof candidate.acceptedAt !== 'string' || !candidate.acceptedAt.trim()) return false;
  const parsedMs = Date.parse(candidate.acceptedAt);
  if (!Number.isFinite(parsedMs)) return false;
  return true;
}

export function createAgePolicyConsentRecord(
  nowIso: string = new Date().toISOString(),
  policyVersion: number = AGE_POLICY_VERSION,
): AgePolicyConsentRecord {
  const parsedMs = Date.parse(nowIso);
  const safeIso = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date().toISOString();
  return {
    confirmed18Plus: true,
    policyVersion,
    acceptedAt: safeIso,
  };
}

export function assertAgePolicyConsentValid(
  record: unknown,
  requiredVersion: number = AGE_POLICY_VERSION,
): asserts record is AgePolicyConsentRecord {
  if (!isValidAgePolicyConsent(record, requiredVersion)) {
    throw new AgeConfirmationRequiredError();
  }
}

/**
 * Just-In-Time Browser Permissions & Third-Party AI Disclosure Domain Logic (L0).
 *
 * Explicitly separates two distinct concepts:
 * 1. Native browser hardware/OS permissions (camera, microphone, notifications, file picker)
 *    — requested strictly at the moment of use, never during onboarding or AI Setup.
 * 2. Third-party AI data-sharing consent (e.g., sending an image or audio to an external
 *    AI provider) — remembered per (providerIdentity, purpose) and re-prompted if the
 *    provider or data-sharing purpose changes.
 */

export type BrowserPermissionKind = 'camera' | 'microphone' | 'notifications';

export type ThirdPartyDisclosurePurpose = 'image_analysis' | 'audio_analysis' | 'coach_conversation';

export class ThirdPartyDisclosureRequiredError extends Error {
  readonly code = 'THIRD_PARTY_AI_DISCLOSURE_REQUIRED' as const;

  constructor(providerLabel: string, purpose: ThirdPartyDisclosurePurpose) {
    super(
      `Explicit disclosure consent is required before sending ${purpose.replace('_', ' ')} content to ${providerLabel}.`,
    );
    this.name = 'ThirdPartyDisclosureRequiredError';
  }
}

export interface ThirdPartyDisclosureRecord {
  providerKey: string;
  purpose: ThirdPartyDisclosurePurpose;
  consentedAt: string;
  disclosureVersion: number;
}

export type ThirdPartyDisclosureMap = Record<string, ThirdPartyDisclosureRecord>;

export interface ProviderIdentityInput {
  provider: AIProviderType;
  customBaseUrl?: string;
}

/**
 * Produces a stable, secret-free identifier for the active AI provider so
 * third-party data-sharing consent is automatically re-checked if the user
 * switches between Google Gemini and a Custom Provider (or changes custom host).
 */
export function buildProviderIdentityKey(input: ProviderIdentityInput): string {
  if (input.provider === 'gemini') {
    return 'gemini:google';
  }
  const raw = (input.customBaseUrl ?? '').trim();
  if (!raw) {
    return 'custom:unconfigured';
  }
  try {
    const parsed = new URL(raw);
    return `custom:${parsed.host.toLowerCase()}`;
  } catch {
    return 'custom:invalid';
  }
}

export const getThirdPartyProviderKey = buildProviderIdentityKey;

export function buildDisclosureStorageKey(
  providerKey: string,
  purpose: ThirdPartyDisclosurePurpose,
): string {
  return `${providerKey}::${purpose}`;
}

export function hasValidDisclosureConsent(
  records: ThirdPartyDisclosureMap | undefined,
  providerInput: ProviderIdentityInput,
  purpose: ThirdPartyDisclosurePurpose,
): boolean {
  if (!records) return false;
  const providerKey = buildProviderIdentityKey(providerInput);
  const key = buildDisclosureStorageKey(providerKey, purpose);
  const entry = records[key];
  return Boolean(
    entry &&
      entry.providerKey === providerKey &&
      entry.purpose === purpose &&
      entry.consentedAt &&
      entry.disclosureVersion === THIRD_PARTY_DISCLOSURE_VERSION,
  );
}

export function recordDisclosureConsent(
  records: ThirdPartyDisclosureMap | undefined,
  providerInput: ProviderIdentityInput,
  purpose: ThirdPartyDisclosurePurpose,
  nowIso: string = new Date().toISOString(),
): ThirdPartyDisclosureMap {
  const providerKey = buildProviderIdentityKey(providerInput);
  const key = buildDisclosureStorageKey(providerKey, purpose);
  return {
    ...(records ?? {}),
    [key]: {
      providerKey,
      purpose,
      consentedAt: nowIso,
      disclosureVersion: THIRD_PARTY_DISCLOSURE_VERSION,
    },
  };
}

/**
 * Withdraws consent for one provider/purpose pair. Withdrawal is immediate for future
 * transmissions; it does not attempt to recall data already sent to the provider.
 */
export function revokeDisclosureConsent(
  records: ThirdPartyDisclosureMap | undefined,
  providerInput: ProviderIdentityInput,
  purpose: ThirdPartyDisclosurePurpose,
): ThirdPartyDisclosureMap {
  const providerKey = buildProviderIdentityKey(providerInput);
  const key = buildDisclosureStorageKey(providerKey, purpose);
  const next = { ...(records ?? {}) };
  delete next[key];
  return next;
}

/**
 * Maps every external AI capability to the disclosure purpose shown to the user.
 * Image/vision capabilities are image analysis; all other external capabilities use the
 * coach/workspace conversation copy. Audio-specific capabilities will use audio_analysis
 * when an audio transmission path is introduced.
 */
export function resolveDisclosurePurposeForCapability(
  capabilityId: AICapabilityId,
): ThirdPartyDisclosurePurpose {
  if (capabilityId === 'food_photo_analysis' || capabilityId === 'outfit_feedback') {
    return 'image_analysis';
  }
  return 'coach_conversation';
}

/**
 * Transmission-boundary guard. Callers MUST invoke this immediately before a network
 * request that sends user content to a third-party provider.
 */
export function assertThirdPartyDisclosureAllowed(
  records: ThirdPartyDisclosureMap | undefined,
  providerInput: ProviderIdentityInput,
  purpose: ThirdPartyDisclosurePurpose,
): void {
  if (!hasValidDisclosureConsent(records, providerInput, purpose)) {
    throw new ThirdPartyDisclosureRequiredError(describeProviderForDisclosure(providerInput), purpose);
  }
}

export function describeProviderForDisclosure(input: ProviderIdentityInput): string {
  if (input.provider === 'gemini') {
    return 'Google Gemini';
  }
  const raw = (input.customBaseUrl ?? '').trim();
  if (raw) {
    try {
      const host = new URL(raw).host;
      return `your custom AI provider (${host})`;
    } catch {
      // fall through
    }
  }
  return 'your selected AI provider';
}

export function getThirdPartyDisclosureCopy(
  input: ProviderIdentityInput,
  purpose: ThirdPartyDisclosurePurpose,
): { title: string; body: string } {
  const providerLabel = describeProviderForDisclosure(input);
  if (purpose === 'coach_conversation') {
    return {
      title: `Send AI Coach messages to ${providerLabel}?`,
      body:
        input.provider === 'gemini'
          ? `Your AI message content, relevant conversation history, and any enabled workspace context (goals, habits, or records, plus any other enabled tasks, reflections, workouts, nutrition, or planning notes) are processed remotely by Google's AI services (including intent routing and response generation) under Google's privacy policies. Context toggles limit which categories are included, but they do not guarantee complete removal of personal information. Do not submit sensitive personal information you do not want processed by Google. Continue?`
          : `Your AI message content, relevant conversation history, and any enabled workspace context (goals, habits, or records, plus any other enabled tasks, reflections, workouts, nutrition, or planning notes) will be sent to ${providerLabel} under its privacy policies. Context toggles limit which categories are included, but they do not guarantee complete removal of personal information. Continue?`,
    };
  }
  if (purpose === 'audio_analysis') {
    return {
      title: 'Send audio to AI provider?',
      body: `This audio recording will be sent to ${providerLabel} for processing under its privacy policies. Microphone permission alone is not consent to share audio with a third party. Context toggles do not guarantee complete removal of personal information. Continue?`,
    };
  }
  return {
    title: 'Send image to AI provider?',
    body: `This image and any accompanying prompt will be sent to ${providerLabel} for analysis. Your provider processes this data under its own privacy policies. Context toggles do not guarantee complete removal of personal information. Continue?`,
  };
}

export function getBrowserPermissionExplainer(kind: BrowserPermissionKind): {
  title: string;
  body: string;
  deniedFallback: string;
} {
  switch (kind) {
    case 'camera':
      return {
        title: 'Allow camera access for posture mirror?',
        body: 'Vossan AI uses your camera strictly on-device as a live alignment mirror. Video frames stay in your browser and are never stored or uploaded.',
        deniedFallback:
          'Camera access was not granted. You can continue using the manual ergonomic checklist anytime.',
      };
    case 'microphone':
      return {
        title: 'Allow microphone access for voice input?',
        body: 'Vossan AI uses your microphone only while you actively dictate a practice response. Your browser or operating system may use its own speech-recognition service to convert audio to text; that processing is outside Vossan AI’s control. Microphone permission is not consent to send the resulting text to an AI provider — the separate AI disclosure is required before transmission. You can switch back to typing at any time.',
        deniedFallback:
          'Microphone access was not granted. You can continue typing your responses normally.',
      };
    case 'notifications':
      return {
        title: 'Allow browser reminders?',
        body: 'Vossan AI uses browser notifications to deliver local habit, focus, and reflection reminders while the app is open.',
        deniedFallback:
          'Notification permission was not granted. Your habits, planner, and focus timers continue working normally without alerts.',
      };
  }
}
