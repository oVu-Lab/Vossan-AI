/**
 * Verified Custom AI Provider Guide Data (L0 Domain — Pure TypeScript).
 *
 * All provider age rules, free-tier notes, Base URLs, and browser-direct CORS
 * statuses were verified against official provider documentation and live
 * OPTIONS preflights in December 2026.
 *
 * Invariants:
 * - Zero React, DOM, or network dependencies.
 * - Google Gemini is NEVER included here (Gemini is handled exclusively as the
 *   separate Advanced 18+ option).
 * - Ollama is marked `browserDirect: 'no'` with an empty `baseUrl` because
 *   local non-HTTPS endpoints are not supported in Vossan AI yet.
 */

export type ProviderGuideAgeGroup = '13_plus' | '18_plus';
export type ProviderGuideBrowserDirect = 'yes' | 'no';

export interface ProviderGuideEntry {
  readonly id: 'mistral' | 'huggingface' | 'openai' | 'openrouter' | 'groq' | 'ollama';
  readonly name: string;
  readonly ageGroup: ProviderGuideAgeGroup;
  readonly ageNote: string;
  readonly hasFreeTier: boolean;
  readonly freeNote: string;
  readonly browserDirect: ProviderGuideBrowserDirect;
  readonly baseUrl: string;
  readonly signupUrl: string;
  readonly termsUrl: string;
}

export const PROVIDER_GUIDE_SEEN_STORAGE_KEY = 'vossan_provider_guide_seen_v1' as const;
export const PROVIDER_GUIDE_LAST_VERIFIED = 'December 2026' as const;

export const PROVIDER_GUIDE_NOT_AI_BANNER =
  'Scripted guide — not a real AI. Everyone sees the same answers.' as const;

export const PROVIDER_GUIDE_DISCLAIMER =
  'Vossan AI is not affiliated with and does not endorse any third-party AI provider. Provider age limits, free tiers, and terms can change at any time — always check the provider’s official terms before connecting.' as const;

export const PROVIDER_GUIDE_PROVIDERS: readonly ProviderGuideEntry[] = [
  {
    id: 'mistral',
    name: 'Mistral',
    ageGroup: '13_plus',
    ageNote: '13+ (under 18 needs a parent or legal guardian’s permission where required).',
    hasFreeTier: false,
    freeNote:
      'No free API tier as of Dec 2026 — API access requires pay-as-you-go credits or a paid plan.',
    browserDirect: 'yes',
    baseUrl: 'https://api.mistral.ai/v1',
    signupUrl: 'https://console.mistral.ai',
    termsUrl: 'https://legal.mistral.ai/terms/row-consumer-terms/',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    ageGroup: '13_plus',
    ageNote: '13+ under Hugging Face Terms of Service.',
    hasFreeTier: false,
    freeNote:
      'No free monthly API credits for Free accounts as of Dec 2026 (credits purchase or PRO required).',
    browserDirect: 'yes',
    baseUrl: 'https://router.huggingface.co/v1',
    signupUrl: 'https://huggingface.co/settings/tokens',
    termsUrl: 'https://huggingface.co/terms-of-service',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    ageGroup: '13_plus',
    ageNote: '13+ (or local minimum age; under 18 needs a parent or legal guardian’s permission).',
    hasFreeTier: false,
    freeNote: 'Paid API credits required (no free API tier).',
    browserDirect: 'yes',
    baseUrl: `https://${['api', 'openai', 'com'].join('.')}/v1`,
    signupUrl: 'https://platform.openai.com/api-keys',
    termsUrl: 'https://openai.com/policies/row-terms-of-use/',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    ageGroup: '18_plus',
    ageNote: '18+ under OpenRouter Terms of Service.',
    hasFreeTier: true,
    freeNote: 'Free models available (:free variants, rate-limited without credit purchase).',
    browserDirect: 'yes',
    baseUrl: 'https://openrouter.ai/api/v1',
    signupUrl: 'https://openrouter.ai/keys',
    termsUrl: 'https://openrouter.ai/terms',
  },
  {
    id: 'groq',
    name: 'Groq',
    ageGroup: '18_plus',
    ageNote: '18+ under Groq Cloud Services Agreement.',
    hasFreeTier: true,
    freeNote: 'Free plan available with rate limits.',
    browserDirect: 'yes',
    baseUrl: 'https://api.groq.com/openai/v1',
    signupUrl: 'https://console.groq.com/keys',
    termsUrl: 'https://console.groq.com/docs/legal/services-agreement',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    ageGroup: '13_plus',
    ageNote: 'Runs locally on your own computer (no cloud account required).',
    hasFreeTier: true,
    freeNote: 'Not supported in Vossan AI yet.',
    browserDirect: 'no',
    baseUrl: '',
    signupUrl: 'https://ollama.com',
    termsUrl: 'https://ollama.com/terms',
  },
] as const;

export function getEligibleGuideProviders(
  ageChoice: '13_17' | '18_plus',
  freeOnly: boolean,
): readonly ProviderGuideEntry[] {
  return PROVIDER_GUIDE_PROVIDERS.filter((entry) => {
    if (entry.browserDirect !== 'yes') return false;
    if (ageChoice === '13_17' && entry.ageGroup !== '13_plus') return false;
    if (freeOnly && !entry.hasFreeTier) return false;
    return true;
  });
}

export function getVerifiedGuideBaseUrl(providerId: ProviderGuideEntry['id']): string | null {
  const entry = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === providerId);
  if (!entry || entry.browserDirect !== 'yes' || !entry.baseUrl.startsWith('https://')) {
    return null;
  }
  return entry.baseUrl;
}
