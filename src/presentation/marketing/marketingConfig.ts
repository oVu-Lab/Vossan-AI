/**
 * Marketing surface configuration (L3 presentation, zero runtime dependencies).
 * Everything here is static: no network calls, no cookies, no third-party scripts.
 */
export const SITE_ORIGIN = 'https://vossan-ai.pages.dev';
export const SITE_NAME = 'Vossan AI';
export const GITHUB_URL = 'https://github.com/oVu-Lab/Vossan-AI';
export const LICENSE_NAME = 'Apache-2.0';

export const POSITIONING = {
  oneLiner: 'Your life, on a heads-up display.',
  sub: 'Vossan AI is a free, local-first AI Personal OS for habits, goals, focus, fitness, and growth — stays on your device unless you opt into Cloud Sync or BYOK AI.',
  kicker: '// AI PERSONAL OS · v1.0',
  proofChips: ['LOCAL-FIRST · NO ACCOUNT', 'FREE FOREVER · APACHE-2.0', 'BRING YOUR OWN AI KEY'],
} as const;

/**
 * Legally reviewed disclaimers. Wording is kept identical to the pre-redesign hero copy;
 * they now live in a footnote under the fold and in the FAQ.
 */
export const LEGAL_DISCLAIMERS = {
  notProvider: 'Vossan AI is not an AI model provider and is not affiliated with Google or Gemini.',
  noAgeDeclaration:
    'No country or age declaration is required to use Vossan locally. Individual AI providers apply their own eligibility rules only when you choose to connect or use them.',
} as const;

function readEnvFlag(name: string): boolean {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    return env?.[name] === 'true';
  } catch {
    return false;
  }
}

/** Feature flags — all OFF by default. */
export const MARKETING_FLAGS = {
  /** "Get launch updates" form → POST /api/waitlist (Worker route must also be enabled server-side). */
  waitlist: readEnvFlag('VITE_FEATURE_WAITLIST'),
} as const;

/** localStorage key for the one-time boot sequence on /welcome. */
export const BOOT_SEQUENCE_STORAGE_KEY = 'vossan.welcome.boot.v1';
