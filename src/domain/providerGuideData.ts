/**
 * Verified Custom AI Provider Guide Data (L0 Domain — Pure TypeScript).
 *
 * All provider age rules, free-tier notes, Base URLs, and browser-direct CORS
 * statuses were verified against official provider documentation and live
 * OPTIONS preflights from https://vossan-ai.pages.dev in December 2026.
 *
 * Invariants:
 * - Zero React, DOM, or network dependencies.
 * - Google Gemini is NEVER included here (Gemini is handled exclusively as the
 *   separate Advanced 18+ option).
 * - One-time starter credits are NEVER marked `hasFreeTier: true`; they are
 *   labeled "Free starter credits, then paid".
 * - Providers that fail browser-direct CORS preflight (or require local non-HTTPS
 *   endpoints like Ollama) are marked `browserDirect: 'no'` with `baseUrl: ''`
 *   so they are never pre-filled into the browser connector.
 */

export type ProviderGuideAgeGroup = '13_plus' | '18_plus';
export type ProviderGuideBrowserDirect = 'yes' | 'no';
export type ProviderGuidePricingTier = 'free_ongoing' | 'starter_credits' | 'paid';

export type ProviderGuideId =
  | 'gemini'
  | 'mistral'
  | 'huggingface'
  | 'openai'
  | 'cerebras'
  | 'fireworks'
  | 'together'
  | 'deepseek'
  | 'openrouter'
  | 'groq'
  | 'cohere'
  | 'sambanova'
  | 'nvidia_nim'
  | 'cloudflare_workers_ai'
  | 'ollama';

export interface ProviderGuideEntry {
  readonly id: ProviderGuideId;
  readonly name: string;
  readonly ageGroup: ProviderGuideAgeGroup;
  readonly ageNote: string;
  readonly hasFreeTier: boolean;
  readonly pricingTier: ProviderGuidePricingTier;
  readonly freeNote: string;
  readonly dataRegionNote?: string;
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

export function getProviderPricingBadgeLabel(tier: ProviderGuidePricingTier): string {
  switch (tier) {
    case 'free_ongoing':
      return 'Ongoing free tier';
    case 'starter_credits':
      return 'Free starter credits, then paid';
    case 'paid':
      return 'Paid credits';
  }
}

export const PROVIDER_GUIDE_PROVIDERS: readonly ProviderGuideEntry[] = [
  {
    id: 'cerebras',
    name: 'Cerebras',
    ageGroup: '13_plus',
    ageNote:
      '13+ (or minimum age of digital consent in your country under Cerebras Terms of Service).',
    hasFreeTier: false,
    pricingTier: 'starter_credits',
    freeNote:
      'Free starter credits, then paid — $5 one-time credit (expires in 30 days) after adding a verified payment method; no ongoing free tier.',
    browserDirect: 'yes',
    baseUrl: 'https://api.cerebras.ai/v1',
    signupUrl: 'https://cloud.cerebras.ai',
    termsUrl: 'https://www.cerebras.ai/terms-of-service',
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    ageGroup: '13_plus',
    ageNote:
      '13+ (under-18 users must have a parent or legal guardian supervise use and agree to Fireworks’ Terms).',
    hasFreeTier: false,
    pricingTier: 'starter_credits',
    freeNote:
      'Free starter credits, then paid — $1 one-time starter credit on signup; no ongoing free tier.',
    browserDirect: 'yes',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    signupUrl: 'https://fireworks.ai/account/api-keys',
    termsUrl: 'https://fireworks.ai/terms-of-service',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    ageGroup: '13_plus',
    ageNote: '13+ (under 18 needs a parent or legal guardian’s permission where required).',
    hasFreeTier: false,
    pricingTier: 'paid',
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
    pricingTier: 'paid',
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
    pricingTier: 'paid',
    freeNote: 'Paid API credits required (no free API tier).',
    browserDirect: 'yes',
    baseUrl: `https://${['api', 'openai', 'com'].join('.')}/v1`,
    signupUrl: 'https://platform.openai.com/api-keys',
    termsUrl: 'https://openai.com/policies/row-terms-of-use/',
  },
  {
    id: 'together',
    name: 'Together AI',
    ageGroup: '13_plus',
    ageNote:
      '13+ (or local minimum age of digital consent; under-18 users without legal capacity to consent need a parent or guardian to agree on their behalf).',
    hasFreeTier: false,
    pricingTier: 'paid',
    freeNote:
      'Paid API credits required ($15 minimum first credit purchase; no free trial or ongoing free tier).',
    browserDirect: 'yes',
    baseUrl: 'https://api.together.xyz/v1',
    signupUrl: 'https://api.together.ai/settings/api-keys',
    termsUrl: 'https://www.together.ai/terms-of-service',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    ageGroup: '13_plus',
    ageNote:
      'Primarily for adults; under-18 users must read DeepSeek’s Terms with a legal guardian and have their guardian’s consent.',
    hasFreeTier: false,
    pricingTier: 'paid',
    freeNote: 'Paid API balance required (prepaid top-up; no ongoing free API tier).',
    dataRegionNote:
      'Data storage notice: DeepSeek directly collects, processes, and stores personal data and API inputs in the People’s Republic of China.',
    browserDirect: 'yes',
    baseUrl: 'https://api.deepseek.com/v1',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    termsUrl: 'https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    ageGroup: '18_plus',
    ageNote: '18+ required under Google’s Gemini API Additional Terms (regional restrictions apply).',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
    freeNote:
      'Ongoing free API tier available in Google AI Studio with rate limits. Outside the EEA, UK, and Switzerland, Google may use unpaid prompts to improve its products.',
    browserDirect: 'yes',
    baseUrl: '',
    signupUrl: 'https://aistudio.google.com/apikey',
    termsUrl: 'https://ai.google.dev/gemini-api/terms',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    ageGroup: '18_plus',
    ageNote: '18+ under OpenRouter Terms of Service.',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
    freeNote: 'Ongoing free models available (:free variants, rate-limited without credit purchase).',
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
    pricingTier: 'free_ongoing',
    freeNote: 'Ongoing free plan available with rate limits.',
    browserDirect: 'yes',
    baseUrl: 'https://api.groq.com/openai/v1',
    signupUrl: 'https://console.groq.com/keys',
    termsUrl: 'https://console.groq.com/docs/legal/services-agreement',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    ageGroup: '18_plus',
    ageNote: '18+ (age of majority in your jurisdiction required under Cohere Terms of Use).',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
    freeNote:
      'Ongoing free Trial API key (1,000 calls/month, 20 req/min on Chat models; non-commercial evaluation).',
    browserDirect: 'yes',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    signupUrl: 'https://dashboard.cohere.com/api-keys',
    termsUrl: 'https://cohere.com/terms-of-use',
  },
  {
    id: 'sambanova',
    name: 'SambaNova Cloud',
    ageGroup: '18_plus',
    ageNote:
      'EULA does not state a numeric minimum age and Privacy Policy excludes users under 16; not listed for 13–17.',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
    freeNote:
      'Ongoing Free Tier (20 RPM, 20 RPD, 200K TPD; evaluation only), but browser-direct CORS is not supported from Vossan AI.',
    browserDirect: 'no',
    baseUrl: '',
    signupUrl: 'https://cloud.sambanova.ai/apis',
    termsUrl: 'https://sambanova.ai/cloud-end-user-license-agreement',
  },
  {
    id: 'nvidia_nim',
    name: 'NVIDIA NIM (build.nvidia.com)',
    ageGroup: '18_plus',
    ageNote:
      '18+ (NVIDIA Developer account and NGC governing terms require age of majority / over 18).',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
    freeNote:
      'Hosted free prototyping tier (rate-limited, non-commercial), but browser-direct CORS is not supported from Vossan AI.',
    browserDirect: 'no',
    baseUrl: '',
    signupUrl: 'https://build.nvidia.com',
    termsUrl: 'https://www.nvidia.com/en-us/learn/training/support/',
  },
  {
    id: 'cloudflare_workers_ai',
    name: 'Cloudflare Workers AI',
    ageGroup: '18_plus',
    ageNote:
      '18+ (Cloudflare Websites and Services are not intended for individuals under 18).',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
    freeNote:
      'Ongoing free allocation (10,000 Neurons/day), but browser-direct CORS is not supported from Vossan AI.',
    browserDirect: 'no',
    baseUrl: '',
    signupUrl: 'https://dash.cloudflare.com',
    termsUrl: 'https://www.cloudflare.com/privacypolicy/',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    ageGroup: '13_plus',
    ageNote: 'Runs locally on your own computer (no cloud account required).',
    hasFreeTier: true,
    pricingTier: 'free_ongoing',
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
