import { GEMINI_MODEL_POOL } from './aiGovernanceConfig';

export const APP_CONFIG = {
  name: 'Vossan AI',
  shortName: 'Vossan',
  tagline: 'An independent AI-powered interface and local-first productivity workspace.',
  contactEmail: 'vossan.contact@gmail.com',
  version: '1.0.0',
  dbName: 'MeridianLocalDB',
  // Must stay in sync with the latest Dexie schema version (v7 E2EE device keys).
  dbVersion: 7,
  ai: {
    defaultModel: 'auto',
    availableModels: GEMINI_MODEL_POOL.filter((m) => m.enabled).map((m) => ({
      id: m.id,
      name: m.displayName,
      description:
        m.modelClass === 'flash'
          ? 'Automatic Flash-class reasoning, planning, and deep coaching.'
          : 'Automatic Flash Lite fast extraction, summaries, and lightweight assistance.',
      supportsStreaming: m.supportsStreaming,
      supportsVision: m.supportsVision,
      supportsStructuredJson: m.supportsStructuredJson,
    })),
    requestTimeoutMs: 45_000,
    maxRetries: 1,
    maxContextChars: 6_000,
    contextEngine: {
      defaultMaxContextTokens: 1_800,
      minContextTokens: 350,
      maxContextTokens: 4_000,
      maxCoachHistoryTurns: 10,
      maxPriorConversations: 3,
    },
  },
  ads: {
    // Owner-authorized AdSense integration. Google detects the site through the
    // build-time verification artifacts (ads.txt + google-adsense-account meta tag).
    // Ad serving itself stays fail-closed until the guardian publishes real slot IDs
    // (VITE_ADSENSE_SLOT_*) and the account's own advertising toggle is switched on.
    // Ad requests require all of: this flag, Free Premium Preview, explicit consent,
    // and a valid publisher plus at least one valid slot ID.
    enabled: true,
  },
  uploads: {
    maxImageBytes: 5 * 1024 * 1024, // 5 MB
    allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  },
} as const;

export type SupportedModelId = string;
