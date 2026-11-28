/**
 * Centralized Multi-Generation Gemini Model Pool & AI Governance Configuration (L0 Config).
 *
 * Single source of truth for:
 * - Multi-generation Gemini candidate models (exact API IDs, generation, class,
 *   supplied reference limits, conservative operating caps, enabled/verified flags,
 *   capability classifications, and base routing weights).
 * - Model health & recovery policy.
 * - Custom provider concurrency defaults.
 * - Pacific Time quota reset timezone (`America/Los_Angeles`).
 *
 * Individual AI features MUST NOT duplicate model definitions or hardcode model IDs.
 *
 * Project-level quota note:
 * Reference RPM/TPM/RPD limits below are supplied defaults and conservative operating
 * caps target 80% of supplied limits (never 100%). Models sharing a Google Cloud project
 * or API key may still be subject to additional Google project-level or account-level
 * limits. Availability and caps can be tuned centrally via environment variables or runtime
 * config without touching any AI feature code.
 */

export type GeminiModelClass = 'flash' | 'flash_lite';

export type TaskComplexity = 'light' | 'standard' | 'complex';

export type GeminiModelAvailabilityStatus = 'verified' | 'unverified_preview' | 'disabled';

export interface GeminiModelPoolEntry {
  readonly id: string;
  readonly displayName: string;
  readonly generation: number;
  readonly modelClass: GeminiModelClass;
  readonly capabilityClasses: readonly TaskComplexity[];
  readonly suppliedLimits: {
    readonly rpm: number;
    readonly tpm: number;
    readonly rpd: number;
  };
  readonly defaultOperatingCaps: {
    readonly rpm: number;
    readonly tpm: number;
    readonly rpd: number;
  };
  readonly safetyMarginRatio: number;
  readonly enabled: boolean;
  readonly verified: boolean;
  readonly availabilityStatus: GeminiModelAvailabilityStatus;
  readonly verificationNote: string;
  readonly routingWeight: number;
  readonly supportsThinkingLevel: boolean;
  readonly supportsMinimalThinking: boolean;
  readonly supportsVision: boolean;
  readonly supportsAudio: boolean;
  readonly supportsStructuredJson: boolean;
  readonly supportsStreaming: boolean;
}

export const GOOGLE_AI_STUDIO_API_KEY_URL = 'https://aistudio.google.com/app/apikey' as const;

export const GEMINI_QUOTA_TIMEZONE = 'America/Los_Angeles' as const;

export const DEFAULT_SAFETY_MARGIN_RATIO = 0.8;

/**
 * Multi-generation Gemini Model Pool.
 *
 * Verified against official Google AI (`ai.google.dev`) docs and live Gemini API probes:
 * - `gemini-3.8-flash` (verified live model ID; Flash tier)
 * - `gemini-3.6-flash` (verified live & responding; Flash tier)
 * - `gemini-3.5-flash-lite` (verified live & responding; Flash Lite tier)
 * - `gemini-3.1-flash-lite` (verified live & responding; Flash Lite tier)
 * - `gemini-2.5-flash` (disabled by default: returned HTTP 404 MODEL_UNAVAILABLE on live probe; toggleable via env)
 * - `gemini-2.5-flash-lite` (disabled by default: returned HTTP 404 MODEL_UNAVAILABLE on live probe; toggleable via env)
 * - `gemini-3-flash-preview` (preview ID; disabled by default until verified for the active project)
 */
export const GEMINI_MODEL_POOL: readonly GeminiModelPoolEntry[] = [
  {
    id: 'gemini-3.8-flash',
    displayName: 'Gemini 3.8 Flash',
    generation: 3.8,
    modelClass: 'flash',
    capabilityClasses: ['complex', 'standard', 'light'],
    suppliedLimits: { rpm: 5, tpm: 250_000, rpd: 20 },
    defaultOperatingCaps: { rpm: 4, tpm: 200_000, rpd: 16 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: true,
    verified: true,
    availabilityStatus: 'verified',
    verificationNote: 'Verified official Gemini 3.8 Flash API model ID.',
    routingWeight: 100,
    supportsThinkingLevel: true,
    supportsMinimalThinking: false,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
  {
    id: 'gemini-3.6-flash',
    displayName: 'Gemini 3.6 Flash',
    generation: 3.6,
    modelClass: 'flash',
    capabilityClasses: ['complex', 'standard', 'light'],
    suppliedLimits: { rpm: 5, tpm: 250_000, rpd: 20 },
    defaultOperatingCaps: { rpm: 4, tpm: 200_000, rpd: 16 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: true,
    verified: true,
    availabilityStatus: 'verified',
    verificationNote: 'Verified official Gemini 3.6 Flash API model ID.',
    routingWeight: 95,
    supportsThinkingLevel: true,
    supportsMinimalThinking: false,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
  {
    id: 'gemini-3-flash-preview',
    displayName: 'Gemini 3 Flash (Preview)',
    generation: 3.0,
    modelClass: 'flash',
    capabilityClasses: ['complex', 'standard', 'light'],
    suppliedLimits: { rpm: 5, tpm: 250_000, rpd: 20 },
    defaultOperatingCaps: { rpm: 4, tpm: 200_000, rpd: 16 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: false,
    verified: false,
    availabilityStatus: 'unverified_preview',
    verificationNote:
      'Preview model ID (gemini-3-flash-preview). Disabled by default until enabled via config or confirmed on the user project.',
    routingWeight: 85,
    supportsThinkingLevel: true,
    supportsMinimalThinking: false,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    generation: 2.5,
    modelClass: 'flash',
    capabilityClasses: ['complex', 'standard', 'light'],
    suppliedLimits: { rpm: 5, tpm: 250_000, rpd: 20 },
    defaultOperatingCaps: { rpm: 4, tpm: 200_000, rpd: 16 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: false,
    verified: false,
    availabilityStatus: 'disabled',
    verificationNote:
      'Disabled by default: returned HTTP 404 MODEL_UNAVAILABLE on live Gemini API verification. Enable via MERIDIAN_GEMINI_ENABLE_MODELS if supported on your project.',
    routingWeight: 85,
    supportsThinkingLevel: false,
    supportsMinimalThinking: false,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash Lite',
    generation: 3.5,
    modelClass: 'flash_lite',
    capabilityClasses: ['light', 'standard'],
    suppliedLimits: { rpm: 15, tpm: 250_000, rpd: 500 },
    defaultOperatingCaps: { rpm: 12, tpm: 200_000, rpd: 400 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: true,
    verified: true,
    availabilityStatus: 'verified',
    verificationNote: 'Verified live official Gemini 3.5 Flash Lite API model ID.',
    routingWeight: 100,
    supportsThinkingLevel: true,
    supportsMinimalThinking: true,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    displayName: 'Gemini 3.1 Flash Lite',
    generation: 3.1,
    modelClass: 'flash_lite',
    capabilityClasses: ['light', 'standard'],
    suppliedLimits: { rpm: 15, tpm: 250_000, rpd: 500 },
    defaultOperatingCaps: { rpm: 12, tpm: 200_000, rpd: 400 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: true,
    verified: true,
    availabilityStatus: 'verified',
    verificationNote: 'Verified live official Gemini 3.1 Flash Lite API model ID.',
    routingWeight: 95,
    supportsThinkingLevel: true,
    supportsMinimalThinking: true,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
  {
    id: 'gemini-2.5-flash-lite',
    displayName: 'Gemini 2.5 Flash Lite',
    generation: 2.5,
    modelClass: 'flash_lite',
    capabilityClasses: ['light'],
    suppliedLimits: { rpm: 10, tpm: 250_000, rpd: 20 },
    defaultOperatingCaps: { rpm: 8, tpm: 200_000, rpd: 16 },
    safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
    enabled: false,
    verified: false,
    availabilityStatus: 'disabled',
    verificationNote:
      'Disabled by default: returned HTTP 404 MODEL_UNAVAILABLE on live Gemini API verification. Enable via MERIDIAN_GEMINI_ENABLE_MODELS if supported on your project.',
    routingWeight: 65,
    supportsThinkingLevel: false,
    supportsMinimalThinking: false,
    supportsVision: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    supportsStreaming: true,
  },
] as const;

export const GEMINI_MODEL_MAP: Readonly<Record<string, GeminiModelPoolEntry>> = Object.fromEntries(
  GEMINI_MODEL_POOL.map((m) => [m.id, m]),
);

export const AI_GOVERNANCE_CONFIG = {
  geminiPool: GEMINI_MODEL_POOL,

  // Backward-compatible primary aliases referencing pool entries
  gemini: {
    flash: GEMINI_MODEL_POOL[0],
    flash_lite: GEMINI_MODEL_POOL[4],
  },

  healthPolicy: {
    /** Temporary disable after this many consecutive transient/5xx failures */
    consecutiveFailuresToDisable: 3,
    /** Base temporary disable window for repeated 5xx/network failures */
    transientDisableMs: 60_000,
    /** Cooldown after a 404 model-not-found error before re-checking */
    notFoundDisableMs: 30 * 60_000,
    /** Maximum exponential recovery backoff window */
    maxRecoveryCooldownMs: 60 * 60_000,
    /** Rolling sample window for recent failure rate */
    recentOutcomesWindow: 12,
  },

  queuePolicy: {
    /** Maximum brief wait when all eligible models are only in a short RPM/cooldown window */
    maxQueueWaitMs: 6_000,
    /** Max fallback model attempts within one user request */
    maxFallbackAttempts: 2,
  },

  geminiTimeouts: {
    generateTimeoutMs: 25_000,
    complexGenerateTimeoutMs: 30_000,
    testConnectionTimeoutMs: 15_000,
    streamPingTimeoutMs: 10_000,
    streamFirstEventTimeoutMs: 25_000,
    streamTotalTimeoutMs: 60_000,
  },

  customProvider: {
    maxConcurrentRequestsPerHost: 4,
    defaultCooldownMsOn429: 15_000,
    maxRetriesOnTransient: 1,
    requestTimeoutMs: 45_000,
  },

  retry: {
    baseBackoffMs: 600,
    maxBackoffMs: 12_000,
    jitterRatio: 0.25,
    maxRateLimitRetries: 1,
  },
} as const;

export interface ResolvedGeminiModelRuntimeConfig {
  id: string;
  displayName: string;
  generation: number;
  modelClass: GeminiModelClass;
  capabilityClasses: readonly TaskComplexity[];
  rpmLimit: number;
  tpmLimit: number;
  rpdLimit: number;
  rpmCap: number;
  tpmCap: number;
  rpdCap: number;
  safetyMarginRatio: number;
  enabled: boolean;
  verified: boolean;
  routingWeight: number;
  supportsThinkingLevel: boolean;
  supportsMinimalThinking: boolean;
  supportsVision: boolean;
  supportsAudio: boolean;
  supportsStructuredJson: boolean;
  supportsStreaming: boolean;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseRatio(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0.1 || parsed > 0.95) return fallback;
  return parsed;
}

function parseCsvSet(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function toEnvPrefix(modelId: string): string {
  return modelId.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

/**
 * Resolves the full multi-generation Gemini model pool with optional environment overrides
 * for enabling/disabling specific models, adjusting safety margins, or overriding caps.
 * Never consumes 100% of supplied limits unless explicitly overridden.
 */
export function resolveGeminiModelPoolRuntime(
  env: Record<string, string | undefined> = {},
): ResolvedGeminiModelRuntimeConfig[] {
  const forceEnable = parseCsvSet(env.MERIDIAN_GEMINI_ENABLE_MODELS);
  const forceDisable = parseCsvSet(env.MERIDIAN_GEMINI_DISABLE_MODELS);
  const globalMargin = parseRatio(env.MERIDIAN_GEMINI_SAFETY_MARGIN, DEFAULT_SAFETY_MARGIN_RATIO);

  return GEMINI_MODEL_POOL.map((entry) => {
    const keyPrefix = `MERIDIAN_${toEnvPrefix(entry.id)}`;
    const margin = parseRatio(env[`${keyPrefix}_MARGIN`], globalMargin);
    const rpmCapDefault = Math.max(1, Math.floor(entry.suppliedLimits.rpm * margin));
    const tpmCapDefault = Math.max(1_000, Math.floor(entry.suppliedLimits.tpm * margin));
    const rpdCapDefault = Math.max(1, Math.floor(entry.suppliedLimits.rpd * margin));

    let enabled = entry.enabled;
    if (forceEnable.has(entry.id)) enabled = true;
    if (forceDisable.has(entry.id)) enabled = false;

    return {
      id: entry.id,
      displayName: entry.displayName,
      generation: entry.generation,
      modelClass: entry.modelClass,
      capabilityClasses: entry.capabilityClasses,
      rpmLimit: entry.suppliedLimits.rpm,
      tpmLimit: entry.suppliedLimits.tpm,
      rpdLimit: entry.suppliedLimits.rpd,
      rpmCap: parsePositiveInt(env[`${keyPrefix}_RPM_CAP`], rpmCapDefault),
      tpmCap: parsePositiveInt(env[`${keyPrefix}_TPM_CAP`], tpmCapDefault),
      rpdCap: parsePositiveInt(env[`${keyPrefix}_RPD_CAP`], rpdCapDefault),
      safetyMarginRatio: margin,
      enabled,
      verified: entry.verified || forceEnable.has(entry.id),
      routingWeight: entry.routingWeight,
      supportsThinkingLevel: entry.supportsThinkingLevel,
      supportsMinimalThinking: entry.supportsMinimalThinking,
      supportsVision: entry.supportsVision,
      supportsAudio: entry.supportsAudio,
      supportsStructuredJson: entry.supportsStructuredJson,
      supportsStreaming: entry.supportsStreaming,
    };
  });
}

export function getEnabledGeminiPoolModels(
  env: Record<string, string | undefined> = {},
): ResolvedGeminiModelRuntimeConfig[] {
  return resolveGeminiModelPoolRuntime(env).filter((m) => m.enabled);
}

/* -------------------------------------------------------------------------- */
/* Gemini Decision 1 Configuration (Independent from Generative Model Pool)   */
/* -------------------------------------------------------------------------- */

export const GEMINI_DECISION_MODEL_ID = 'gemini-decision-1' as const;
export const GEMINI_DECISION_API_VERSION = 'v1beta' as const;

export const GEMINI_DECISION_MODEL_CONFIG = {
  id: GEMINI_DECISION_MODEL_ID,
  displayName: 'Gemini Decision 1',
  apiVersion: GEMINI_DECISION_API_VERSION,
  suppliedLimits: {
    rpm: 30,
    tpm: 250_000,
    rpd: 500,
  },
  defaultOperatingCaps: {
    rpm: 24,
    tpm: 200_000,
    rpd: 400,
  },
  safetyMarginRatio: DEFAULT_SAFETY_MARGIN_RATIO,
  enabled: true,
  /** Short classification timeout so AI Coach never blocks waiting on routing */
  timeoutMs: 4_000,
  /** Safe reusable metadata cache TTL for identical message + context fingerprint */
  cacheTtlMs: 120_000,
  confidenceThresholds: {
    minIntentConfidence: 0.55,
    minComplexityConfidence: 0.55,
    minCapabilityConfidence: 0.6,
    contextInclusionThreshold: 0.45,
  },
} as const;

export interface ResolvedDecisionModelRuntimeConfig {
  id: string;
  displayName: string;
  apiVersion: string;
  enabled: boolean;
  rpmLimit: number;
  tpmLimit: number;
  rpdLimit: number;
  rpmCap: number;
  tpmCap: number;
  rpdCap: number;
  safetyMarginRatio: number;
  timeoutMs: number;
  cacheTtlMs: number;
  confidenceThresholds: {
    minIntentConfidence: number;
    minComplexityConfidence: number;
    minCapabilityConfidence: number;
    contextInclusionThreshold: number;
  };
}

export function resolveGeminiDecisionRuntimeConfig(
  env: Record<string, string | undefined> = {},
): ResolvedDecisionModelRuntimeConfig {
  const forceDisable = parseCsvSet(env.MERIDIAN_GEMINI_DISABLE_MODELS);
  const margin = parseRatio(
    env.MERIDIAN_GEMINI_DECISION_1_MARGIN ?? env.MERIDIAN_GEMINI_SAFETY_MARGIN,
    GEMINI_DECISION_MODEL_CONFIG.safetyMarginRatio,
  );

  const rpmCapDefault = Math.max(1, Math.floor(GEMINI_DECISION_MODEL_CONFIG.suppliedLimits.rpm * margin));
  const tpmCapDefault = Math.max(1_000, Math.floor(GEMINI_DECISION_MODEL_CONFIG.suppliedLimits.tpm * margin));
  const rpdCapDefault = Math.max(1, Math.floor(GEMINI_DECISION_MODEL_CONFIG.suppliedLimits.rpd * margin));

  const envEnabled = env.MERIDIAN_GEMINI_DECISION_1_ENABLED;
  let enabled: boolean = GEMINI_DECISION_MODEL_CONFIG.enabled;
  if (envEnabled === 'false' || envEnabled === '0') enabled = false;
  if (envEnabled === 'true' || envEnabled === '1') enabled = true;
  if (forceDisable.has(GEMINI_DECISION_MODEL_ID)) enabled = false;

  return {
    id: GEMINI_DECISION_MODEL_ID,
    displayName: GEMINI_DECISION_MODEL_CONFIG.displayName,
    apiVersion: GEMINI_DECISION_API_VERSION,
    enabled,
    rpmLimit: GEMINI_DECISION_MODEL_CONFIG.suppliedLimits.rpm,
    tpmLimit: GEMINI_DECISION_MODEL_CONFIG.suppliedLimits.tpm,
    rpdLimit: GEMINI_DECISION_MODEL_CONFIG.suppliedLimits.rpd,
    rpmCap: parsePositiveInt(env.MERIDIAN_GEMINI_DECISION_1_RPM_CAP, rpmCapDefault),
    tpmCap: parsePositiveInt(env.MERIDIAN_GEMINI_DECISION_1_TPM_CAP, tpmCapDefault),
    rpdCap: parsePositiveInt(env.MERIDIAN_GEMINI_DECISION_1_RPD_CAP, rpdCapDefault),
    safetyMarginRatio: margin,
    timeoutMs: parsePositiveInt(env.MERIDIAN_DECISION_TIMEOUT_MS, GEMINI_DECISION_MODEL_CONFIG.timeoutMs),
    cacheTtlMs: GEMINI_DECISION_MODEL_CONFIG.cacheTtlMs,
    confidenceThresholds: { ...GEMINI_DECISION_MODEL_CONFIG.confidenceThresholds },
  };
}

