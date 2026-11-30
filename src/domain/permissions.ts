import type { AIProviderType } from './aiContracts';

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

export interface ThirdPartyDisclosureRecord {
  providerKey: string;
  purpose: ThirdPartyDisclosurePurpose;
  consentedAt: string;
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
  return Boolean(entry && entry.providerKey === providerKey && entry.purpose === purpose && entry.consentedAt);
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
    },
  };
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
          ? `Your AI Coach message content, relevant conversation context (plus any enabled goals, habits, or records, and any uploaded images or documents when applicable) are processed remotely by Google's AI services (including fast intent routing and response generation) under Google's privacy policies. Do not submit sensitive personal information. Continue?`
          : `Your AI Coach message content, relevant conversation context (plus any enabled goals, habits, or records, and any uploaded images or documents when applicable) will be sent to ${providerLabel} under its privacy policies. Do not submit sensitive personal information. Continue?`,
    };
  }
  if (purpose === 'audio_analysis') {
    return {
      title: 'Send audio to AI provider?',
      body: `This audio will be sent to ${providerLabel} for processing under its privacy policies. Do not submit sensitive personal information. Continue?`,
    };
  }
  return {
    title: 'Send image to AI provider?',
    body: `This image will be sent to ${providerLabel} for analysis. Your provider processes this data under its own privacy policies. Continue?`,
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
        body: 'Vossan AI uses your microphone only while you actively dictate a practice response. You can switch back to typing at any time.',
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
