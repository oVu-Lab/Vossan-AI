import { GEMINI_MODEL_POOL } from './aiGovernanceConfig';

export const APP_CONFIG = {
  name: 'Meridian',
  shortName: 'Meridian',
  tagline: 'Calm, structured personal development.',
  version: '1.0.0',
  dbName: 'MeridianLocalDB',
  dbVersion: 3,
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
  },
  ads: {
    enabled: false, // ADS_ENABLED = false by default — zero requests, zero SDKs
  },
  uploads: {
    maxImageBytes: 5 * 1024 * 1024, // 5 MB
    allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  },
} as const;

export type SupportedModelId = string;
