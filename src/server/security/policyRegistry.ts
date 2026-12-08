/**
 * Centralized Security, Rate-Limit, Cost-Budget & Abuse-Detection Policy Registry (L2 Server).
 *
 * Single source of truth for all endpoint categories, body size limits, rate-limit budgets,
 * concurrency caps, weighted operation costs, Turnstile triggers, and abuse-scoring thresholds.
 * Route handlers MUST consult this registry rather than hardcoding numeric limits.
 */

export type EndpointCategory =
  | 'ai_connection_test'
  | 'ai_chat'
  | 'ai_streaming'
  | 'plan_generation'
  | 'ai_decision'
  | 'ai_provider_fallback'
  | 'calibration'
  | 'configuration'
  | 'custom_models'
  | 'public_metadata'
  | 'sensitive_state_change'
  | 'auth_action'
  | 'sync_push'
  | 'sync_pull'
  | 'leaderboard_read'
  | 'community_read'
  | 'community_write'
  | 'community_report'
  | 'account_lifecycle'
  | 'billing_webhook'
  | 'cloud_backup'
  | 'unknown_api_route';

export type SessionTrustTier = 'anonymous' | 'verified' | 'suspicious';

export interface EndpointRatePolicy {
  readonly category: EndpointCategory;
  /** Max requests per 60s window per session (strict DO counter) */
  readonly sessionPerMinute: Record<SessionTrustTier, number>;
  /** Max requests per 24h window per session */
  readonly sessionPerDay: Record<SessionTrustTier, number>;
  /** Weighted cost units deducted from the session's weighted budget */
  readonly weight: number;
  /** Coarse per-IP edge rate limit per 60s window (Cloudflare Rate Limiting binding) */
  readonly ipPerMinute: number;
  /** Max concurrent in-flight operations per session */
  readonly maxConcurrentPerSession: number;
  /** Max request body size in bytes */
  readonly maxBodyBytes: number;
  /** Whether Turnstile verification is required by default (or adaptive on elevated risk) */
  readonly turnstilePolicy: 'required' | 'adaptive' | 'none';
  /** Expected Turnstile action name when Turnstile is verified */
  readonly turnstileAction?: string;
}

export const ENDPOINT_POLICY_REGISTRY: Readonly<Record<EndpointCategory, EndpointRatePolicy>> = {
  ai_connection_test: {
    category: 'ai_connection_test',
    sessionPerMinute: { anonymous: 4, verified: 8, suspicious: 2 },
    sessionPerDay: { anonymous: 25, verified: 60, suspicious: 10 },
    weight: 3,
    ipPerMinute: 12,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 16 * 1024,
    turnstilePolicy: 'required',
    turnstileAction: 'ai_connection_test',
  },
  ai_chat: {
    category: 'ai_chat',
    sessionPerMinute: { anonymous: 10, verified: 20, suspicious: 4 },
    sessionPerDay: { anonymous: 120, verified: 300, suspicious: 40 },
    weight: 2,
    ipPerMinute: 45,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 7.8 * 1024 * 1024, // Supports up to 5 MB image (base64 ~6.7 MB) + prompt
    turnstilePolicy: 'adaptive',
    turnstileAction: 'ai_generate',
  },
  ai_streaming: {
    category: 'ai_streaming',
    sessionPerMinute: { anonymous: 8, verified: 16, suspicious: 3 },
    sessionPerDay: { anonymous: 100, verified: 250, suspicious: 30 },
    weight: 3,
    ipPerMinute: 35,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 256 * 1024,
    turnstilePolicy: 'adaptive',
    turnstileAction: 'ai_stream',
  },
  plan_generation: {
    category: 'plan_generation',
    sessionPerMinute: { anonymous: 3, verified: 6, suspicious: 1 },
    sessionPerDay: { anonymous: 20, verified: 50, suspicious: 8 },
    weight: 5,
    ipPerMinute: 15,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 256 * 1024,
    turnstilePolicy: 'adaptive',
    turnstileAction: 'plan_generation',
  },
  ai_decision: {
    category: 'ai_decision',
    sessionPerMinute: { anonymous: 12, verified: 24, suspicious: 4 },
    sessionPerDay: { anonymous: 160, verified: 400, suspicious: 50 },
    weight: 1,
    ipPerMinute: 50,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 32 * 1024,
    turnstilePolicy: 'none',
  },
  ai_provider_fallback: {
    category: 'ai_provider_fallback',
    sessionPerMinute: { anonymous: 6, verified: 12, suspicious: 2 },
    sessionPerDay: { anonymous: 40, verified: 100, suspicious: 15 },
    weight: 2,
    ipPerMinute: 25,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 7.8 * 1024 * 1024,
    turnstilePolicy: 'adaptive',
    turnstileAction: 'ai_generate',
  },
  calibration: {
    category: 'calibration',
    sessionPerMinute: { anonymous: 6, verified: 12, suspicious: 2 },
    sessionPerDay: { anonymous: 60, verified: 150, suspicious: 20 },
    weight: 3,
    ipPerMinute: 25,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 256 * 1024,
    turnstilePolicy: 'adaptive',
    turnstileAction: 'calibration',
  },
  configuration: {
    category: 'configuration',
    sessionPerMinute: { anonymous: 12, verified: 20, suspicious: 5 },
    sessionPerDay: { anonymous: 100, verified: 200, suspicious: 30 },
    weight: 1,
    ipPerMinute: 30,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 16 * 1024,
    turnstilePolicy: 'none',
  },
  custom_models: {
    category: 'custom_models',
    sessionPerMinute: { anonymous: 4, verified: 8, suspicious: 2 },
    sessionPerDay: { anonymous: 30, verified: 80, suspicious: 10 },
    weight: 2,
    ipPerMinute: 15,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 16 * 1024,
    turnstilePolicy: 'adaptive',
    turnstileAction: 'custom_models',
  },
  public_metadata: {
    category: 'public_metadata',
    sessionPerMinute: { anonymous: 30, verified: 60, suspicious: 10 },
    sessionPerDay: { anonymous: 500, verified: 1_000, suspicious: 150 },
    weight: 1,
    ipPerMinute: 90,
    maxConcurrentPerSession: 4,
    maxBodyBytes: 4 * 1024,
    turnstilePolicy: 'none',
  },
  sensitive_state_change: {
    category: 'sensitive_state_change',
    sessionPerMinute: { anonymous: 6, verified: 12, suspicious: 2 },
    sessionPerDay: { anonymous: 40, verified: 100, suspicious: 15 },
    weight: 2,
    ipPerMinute: 20,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 8 * 1024,
    turnstilePolicy: 'none',
  },
  auth_action: {
    category: 'auth_action',
    sessionPerMinute: { anonymous: 8, verified: 15, suspicious: 3 },
    sessionPerDay: { anonymous: 60, verified: 120, suspicious: 20 },
    weight: 2,
    ipPerMinute: 20,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 8 * 1024,
    turnstilePolicy: 'none',
  },
  sync_push: {
    category: 'sync_push',
    sessionPerMinute: { anonymous: 10, verified: 30, suspicious: 4 },
    sessionPerDay: { anonymous: 400, verified: 1_500, suspicious: 100 },
    weight: 2,
    ipPerMinute: 60,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 512 * 1024,
    turnstilePolicy: 'none',
  },
  sync_pull: {
    category: 'sync_pull',
    sessionPerMinute: { anonymous: 15, verified: 45, suspicious: 6 },
    sessionPerDay: { anonymous: 600, verified: 2_000, suspicious: 150 },
    weight: 1,
    ipPerMinute: 90,
    maxConcurrentPerSession: 3,
    maxBodyBytes: 8 * 1024,
    turnstilePolicy: 'none',
  },
  leaderboard_read: {
    category: 'leaderboard_read',
    sessionPerMinute: { anonymous: 15, verified: 40, suspicious: 6 },
    sessionPerDay: { anonymous: 300, verified: 800, suspicious: 80 },
    weight: 1,
    ipPerMinute: 60,
    maxConcurrentPerSession: 3,
    maxBodyBytes: 4 * 1024,
    turnstilePolicy: 'none',
  },
  community_read: {
    category: 'community_read',
    sessionPerMinute: { anonymous: 20, verified: 60, suspicious: 8 },
    sessionPerDay: { anonymous: 500, verified: 1_500, suspicious: 100 },
    weight: 1,
    ipPerMinute: 90,
    maxConcurrentPerSession: 4,
    maxBodyBytes: 4 * 1024,
    turnstilePolicy: 'none',
  },
  community_write: {
    category: 'community_write',
    sessionPerMinute: { anonymous: 6, verified: 15, suspicious: 2 },
    sessionPerDay: { anonymous: 60, verified: 200, suspicious: 20 },
    weight: 2,
    ipPerMinute: 25,
    maxConcurrentPerSession: 2,
    maxBodyBytes: 32 * 1024,
    turnstilePolicy: 'none',
  },
  community_report: {
    category: 'community_report',
    sessionPerMinute: { anonymous: 4, verified: 10, suspicious: 1 },
    sessionPerDay: { anonymous: 30, verified: 80, suspicious: 10 },
    weight: 2,
    ipPerMinute: 15,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 8 * 1024,
    turnstilePolicy: 'none',
  },
  account_lifecycle: {
    category: 'account_lifecycle',
    sessionPerMinute: { anonymous: 4, verified: 8, suspicious: 1 },
    sessionPerDay: { anonymous: 20, verified: 40, suspicious: 5 },
    weight: 3,
    ipPerMinute: 12,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 16 * 1024,
    turnstilePolicy: 'none',
  },
  billing_webhook: {
    category: 'billing_webhook',
    sessionPerMinute: { anonymous: 30, verified: 30, suspicious: 10 },
    sessionPerDay: { anonymous: 1_000, verified: 1_000, suspicious: 200 },
    weight: 1,
    ipPerMinute: 60,
    maxConcurrentPerSession: 4,
    maxBodyBytes: 256 * 1024,
    turnstilePolicy: 'none',
  },
  cloud_backup: {
    category: 'cloud_backup',
    sessionPerMinute: { anonymous: 4, verified: 10, suspicious: 2 },
    sessionPerDay: { anonymous: 50, verified: 100, suspicious: 10 },
    weight: 3,
    ipPerMinute: 20,
    maxConcurrentPerSession: 1,
    maxBodyBytes: Math.round(2.2 * 1024 * 1024),
    turnstilePolicy: 'none',
  },
  unknown_api_route: {
    category: 'unknown_api_route',
    sessionPerMinute: { anonymous: 6, verified: 10, suspicious: 2 },
    sessionPerDay: { anonymous: 25, verified: 50, suspicious: 10 },
    weight: 3,
    ipPerMinute: 15,
    maxConcurrentPerSession: 1,
    maxBodyBytes: 4 * 1024,
    turnstilePolicy: 'none',
  },
};

export const RESOURCE_COST_LIMITS = {
  /** Weighted cost units allowed per session per minute */
  weightedUnitsPerMinute: {
    anonymous: 30,
    verified: 60,
    suspicious: 12,
  },
  /** Max prompt characters accepted on /api/ai/generate */
  maxPromptChars: 36_000,
  /** Max systemInstruction characters accepted on /api/ai/generate and /chat/stream */
  maxSystemInstructionChars: 40_000,
  /** Max messages in /api/ai/chat/stream */
  maxChatMessages: 16,
  /** Max characters per chat turn (aligned with maxPromptChars; total conversation still capped by maxTotalChatChars) */
  maxChatTurnChars: 36_000,
  /** Max total conversation characters across all turns */
  maxTotalChatChars: 48_000,
  /** Max JSON nesting depth for request bodies */
  maxJsonDepth: 12,
  /** Max image base64 payload size (~5 MB raw binary) */
  maxImageBase64Chars: 7_500_000,
  /** Max calibration turns per session */
  maxCalibrationTurnsPerSession: 40,
  /** Max fallback attempts allowed per logical request */
  maxFallbackAttemptsPerRequest: 3,
  /** Max retry attempts per session per 5-minute window */
  maxFallbackRetriesPer5Min: 12,
  /** Max output token budget per generation request */
  maxOutputTokens: 8_192,
  /** Session inactivity TTL (24 hours) */
  sessionTtlMs: 24 * 60 * 60 * 1000,
  /** Idempotency cache TTL (10 minutes) */
  idempotencyTtlMs: 10 * 60 * 1000,
  /** Redeemed Turnstile token replay guard TTL (5 minutes = Turnstile token validity) */
  turnstileReplayTtlMs: 5 * 60 * 1000,
} as const;

export type AbuseSignalType =
  | 'invalid_request'
  | 'oversized_payload'
  | 'rate_limit_hit'
  | 'provider_auth_failure'
  | 'unknown_route_enumeration'
  | 'turnstile_failure'
  | 'turnstile_replay'
  | 'concurrency_abuse'
  | 'fallback_amplification'
  | 'csrf_or_origin_violation'
  | 'ssrf_attempt';

export const ABUSE_SCORING_POLICY = {
  weights: {
    invalid_request: 4,
    oversized_payload: 8,
    rate_limit_hit: 10,
    provider_auth_failure: 12,
    unknown_route_enumeration: 10,
    turnstile_failure: 15,
    turnstile_replay: 25,
    concurrency_abuse: 12,
    fallback_amplification: 10,
    csrf_or_origin_violation: 18,
    ssrf_attempt: 30,
  } satisfies Record<AbuseSignalType, number>,
  /** Exponential score decay half-life (15 minutes) so benign transient mistakes recover cleanly */
  decayHalfLifeMs: 15 * 60 * 1000,
  thresholds: {
    /** Mildly suspicious: reduce resource budget & switch session tier to 'suspicious' */
    throttled: 20,
    /** Higher risk: require Turnstile challenge before expensive operations */
    challengeRequired: 40,
    /** Repeated abuse: enforce temporary cooldown window */
    cooldown: 70,
    /** Confirmed abuse: revoke session immediately */
    revokeSession: 100,
  },
  cooldownDurationMs: 5 * 60 * 1000,
  maxScore: 150,
} as const;

export function classifyEndpointCategory(
  method: string,
  pathname: string,
  capabilityId?: string,
  routedViaFallback?: boolean,
): EndpointCategory {
  const m = method.toUpperCase();
  if (pathname === '/api/waitlist') {
    return 'public_metadata';
  }
  if (pathname === '/api/ai/health' || pathname === '/api/ai/quota') {
    return 'public_metadata';
  }
  if (pathname === '/api/ai/config') {
    return m === 'GET' ? 'public_metadata' : 'configuration';
  }
  if (pathname === '/api/ai/eligibility') {
    return 'configuration';
  }
  if (pathname === '/api/ai/config/key' || pathname === '/api/ai/session/revoke') {
    return 'sensitive_state_change';
  }
  if (pathname === '/api/ai/custom/models') {
    return 'custom_models';
  }
  if (pathname === '/api/ai/test') {
    return 'ai_connection_test';
  }
  if (pathname === '/api/ai/decision') {
    return 'ai_decision';
  }
  if (pathname === '/api/ai/chat/stream') {
    if (capabilityId === 'onboarding_calibration_chat') return 'calibration';
    return 'ai_streaming';
  }
  if (pathname === '/api/ai/generate') {
    if (routedViaFallback) return 'ai_provider_fallback';
    if (
      capabilityId === 'onboarding_calibration_synthesis' ||
      capabilityId === 'daily_plan_generator' ||
      capabilityId === 'goal_breakdown'
    ) {
      return 'plan_generation';
    }
    return 'ai_chat';
  }
  if (pathname.startsWith('/api/auth/') || pathname.startsWith('/api/e2ee/')) {
    return m === 'GET' ? 'public_metadata' : 'auth_action';
  }
  if (pathname === '/api/entitlements') {
    return 'public_metadata';
  }
  if (pathname === '/api/account/export' || pathname === '/api/account') {
    return 'account_lifecycle';
  }
  if (pathname === '/api/billing/config') {
    return 'public_metadata';
  }
  if (pathname === '/api/billing/webhook') {
    return 'billing_webhook';
  }
  if (pathname.startsWith('/api/billing/')) {
    return 'account_lifecycle';
  }
  if (pathname === '/api/backups' || pathname.startsWith('/api/backups/')) {
    return m === 'POST' ? 'cloud_backup' : 'sync_pull';
  }
  if (pathname === '/api/sync/devices' || pathname.startsWith('/api/sync/devices/')) {
    return m === 'GET' ? 'sync_pull' : 'auth_action';
  }
  if (pathname === '/api/sync/push') {
    return 'sync_push';
  }
  if (pathname === '/api/sync/pull' || pathname === '/api/sync/status') {
    return 'sync_pull';
  }
  if (pathname === '/api/leaderboard') {
    return 'leaderboard_read';
  }
  if (pathname.startsWith('/api/admin/')) {
    return 'sensitive_state_change';
  }
  if (pathname === '/api/community/reports') {
    return 'community_report';
  }
  if (pathname.startsWith('/api/community/')) {
    return m === 'GET' ? 'community_read' : 'community_write';
  }
  return 'unknown_api_route';
}
