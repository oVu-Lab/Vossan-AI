import {
  validateGeminiApiKeyFormat,
  type AICapabilityId,
  type AIConfigSnapshot,
  type AIErrorCode,
  type AIProviderType,
  type CustomDiscoveredModel,
} from '../../domain/aiContracts';
import {
  evaluateCombinedEligibility,
  evaluatePlatformEligibility,
  isValidCustomProviderEligibilityDeclaration,
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  PROVIDER_ELIGIBILITY_POLICY_VERSION,
  sanitizePlatformEligibilityDeclaration,
  type CustomProviderEligibilityDeclaration,
  type PlatformEligibilityDeclaration,
} from '../../domain/eligibility';
import {
  AGE_POLICY_VERSION,
  getThirdPartyProviderKey,
  isValidAgePolicyConsent,
  type AgePolicyConsentRecord,
} from '../../domain/permissions';
import type { RequiredModelCapabilities } from '../../domain/aiRouting';
import {
  GeminiQuotaManager,
  type DurableQuotaState,
  type QuotaReservationLease,
} from '../ai/quotaManager';
import {
  createInitialAbuseState,
  decayAbuseScore,
  deriveSessionTrustTier,
  evaluateAbuseDefenseAction,
  recordAbuseSignal,
  recordTurnstileRecovery,
  type AbuseDefenseAction,
  type AbuseRecordState,
} from '../security/abuseDetector';
import {
  decryptSecretValue,
  encryptSecretValue,
  type EncryptedEnvelope,
} from '../security/cryptoUtils';
import {
  ENDPOINT_POLICY_REGISTRY,
  RESOURCE_COST_LIMITS,
  type AbuseSignalType,
  type EndpointCategory,
  type SessionTrustTier,
} from '../security/policyRegistry';
import type { DurableObjectStateLike, MeridianWorkerEnv } from './types';

/**
 * Minimal-Compute SQLite-Backed Durable Object: Per-Session Security & Credential Coordinator.
 *
 * State Classification & Restart Guarantees:
 * 1. Disposable Cache:
 *    - `cachedRecord`: In-memory mirror of SQLite `STORAGE_KEY_STATE` (0 SQLite reads on warm DO).
 *    - `byokQuotaHydrated`: Cold-start hydration flag for `byokQuotaManager`.
 * 2. Ephemeral Rate Windows (In-memory only, 0 SQLite writes; backed by Edge Rate Limiters + durable RPD):
 *    - `minuteWindows`: 60s sliding per-category request timestamps.
 *    - `weightedMinuteEvents`: 60s weighted budget events.
 *    - `fallbackRetryTimestamps`: 5m retry window (escalation persists to durable `abuse`).
 *    - `byokQuotaManager` 60s RPM/TPM sliding arrays.
 * 3. Concurrency Leases (In-memory only, auto-pruned at 90s TTL, cleared safely on eviction):
 *    - `activeLeases`, `byokModelLeases`.
 * 4. Strict Durable State (Persisted to SQLite on change; survives DO eviction/restart):
 *    - `encryptedGeminiKey`, `encryptedCustomKey` (AES-256-GCM + HKDF per-session).
 *    - `revoked` (stays revoked until 24h TTL wipe; keys immediately deleted).
 *    - `abuse` (score, cooldownUntilMs, violation history).
 *    - `dailyCounters` (strict 24h per-category session caps) & `calibrationTurnCount`.
 *    - `byokQuotaDurableState` (strict Pacific-time RPD & daily exhaustion for BYOK Gemini keys).
 *    - `redeemedTurnstileHashes` (Turnstile single-use replay protection).
 *    - `idempotencyCache` (deduplicates retried generation requests).
 * 5. Alarm Behavior:
 *    - `setAlarm()` is called on initial durable write, on revocation, and at most once per hour
 *      thereafter. `lastAlarmSetAtMs` is updated BEFORE `storage.put()` so throttling survives restart.
 *    - If `alarm()` fires early (because `expiresAtMs` extended during the throttle window), `alarm()`
 *      reschedules to exact `stored.expiresAtMs`, so expiration is NEVER delayed past `expiresAtMs`.
 */

const STORAGE_KEY_STATE = 'meridian_session_v2';
const CONCURRENCY_LEASE_TTL_MS = 90_000;
const ALARM_REFRESH_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

interface DailyCounterRecord {
  dayCount: number;
  dayWindowStartMs: number;
}

interface ActiveLeaseRecord {
  leaseId: string;
  category: EndpointCategory;
  acquiredAtMs: number;
}

interface TrackedByokLease {
  lease: QuotaReservationLease;
  acquiredAtMs: number;
}

interface IdempotencyEntry {
  state?: 'in_flight' | 'completed';
  operation?: EndpointCategory;
  payloadHash?: string;
  status: number;
  body: unknown;
  expiresAtMs: number;
}

interface PersistedSessionRecord {
  sessionHash: string;
  provider: AIProviderType;
  encryptedGeminiKey?: EncryptedEnvelope;
  customBaseUrl: string;
  encryptedCustomKey?: EncryptedEnvelope;
  customModel: string;
  discoveredModels: CustomDiscoveredModel[];
  abuse: AbuseRecordState;
  dailyCounters: Partial<Record<EndpointCategory, DailyCounterRecord>>;
  byokQuotaDurableState?: DurableQuotaState;
  redeemedTurnstileHashes: Record<string, number>;
  idempotencyCache: Record<string, IdempotencyEntry>;
  calibrationTurnCount: number;
  ageConsent?: AgePolicyConsentRecord | null;
  platformEligibility?: PlatformEligibilityDeclaration | null;
  customProviderDeclarations?: Record<string, CustomProviderEligibilityDeclaration>;
  revoked: boolean;
  createdAtMs: number;
  updatedAtMs: number;
  expiresAtMs: number;
  lastAlarmSetAtMs: number;
}

export interface SessionAdmissionDecision {
  allowed: boolean;
  status?: number;
  code?: string;
  message?: string;
  retryAfterMs?: number;
  trustTier: SessionTrustTier;
  securityAction: AbuseDefenseAction;
  requireTurnstile: boolean;
  leaseId?: string;
  rateLimitDecision: 'allowed' | 'session_limited' | 'concurrency_limited';
}

export interface ResolvedSessionCredentials {
  provider: AIProviderType;
  geminiApiKey: string | null;
  hasUserGeminiKey: boolean;
  customBaseUrl: string;
  customApiKey?: string;
  customModel: string;
  discoveredModels: CustomDiscoveredModel[];
  platformEligibility?: PlatformEligibilityDeclaration | null;
  customProviderDeclarations?: Record<string, CustomProviderEligibilityDeclaration>;
  revoked: boolean;
}

export interface BeginRequestResponse extends SessionAdmissionDecision {
  credentials?: ResolvedSessionCredentials;
  idempotencyHit?: { status: number; body: unknown };
}

export function getServerDefaultGeminiKey(env: MeridianWorkerEnv): string | null {
  const raw = env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') return null;
  const check = validateGeminiApiKeyFormat(raw);
  return check.valid ? check.normalizedKey : null;
}

export function buildDefaultAnonymousSnapshot(env: MeridianWorkerEnv): AIConfigSnapshot {
  const hasServerDefaultKey = Boolean(getServerDefaultGeminiKey(env));
  return {
    provider: 'gemini',
    gemini: {
      hasUserKey: false,
      hasServerDefaultKey,
      configured: hasServerDefaultKey,
    },
    custom: {
      baseUrl: '',
      hasApiKey: false,
      selectedModel: '',
      discoveredModels: [],
      configured: false,
    },
    ageConsentValid: false,
    requiredPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
    platformEligibilityStatus: 'unknown',
    platformPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
    providerEligibilityStatus: 'restricted',
    providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
  };
}

function resolveEncryptionMasterSecret(env: MeridianWorkerEnv): string {
  const secret = env.SESSION_ENCRYPTION_KEY?.trim();
  if (secret && secret.length >= 16) return secret;
  const envName = (env.ENVIRONMENT ?? 'development').toLowerCase();
  if (envName === 'development' || envName === 'local' || envName === 'test') {
    return 'meridian-local-dev-ephemeral-encryption-key-not-for-prod';
  }
  throw new Error('SESSION_ENCRYPTION_KEY secret is required in preview/production environments.');
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export class SessionCoordinatorDO {
  private readonly ctx: DurableObjectStateLike;
  private readonly env: MeridianWorkerEnv;
  private readonly nowProvider: () => number;

  // Disposable cache (backed by SQLite STORAGE_KEY_STATE)
  private cachedRecord: PersistedSessionRecord | null = null;
  private byokQuotaHydrated = false;

  // Ephemeral rate windows (in-memory only; 0 SQLite writes)
  private minuteWindows = new Map<EndpointCategory, number[]>();
  private weightedMinuteEvents: Array<{ ts: number; weight: number }> = [];
  private fallbackRetryTimestamps: number[] = [];

  // Concurrency leases (in-memory only; 90s TTL auto-recovery)
  private activeLeases: ActiveLeaseRecord[] = [];
  private readonly byokModelLeases = new Map<string, TrackedByokLease>();

  // Embedded per-user Gemini quota manager for server-proxied BYOK
  private readonly byokQuotaManager: GeminiQuotaManager;

  constructor(
    ctx: DurableObjectStateLike,
    env: MeridianWorkerEnv,
    nowProvider: () => number = () => Date.now(),
  ) {
    this.ctx = ctx;
    this.env = env;
    this.nowProvider = nowProvider;
    this.byokQuotaManager = new GeminiQuotaManager({
      env: {
        MERIDIAN_GEMINI_ENABLE_MODELS: env.MERIDIAN_GEMINI_ENABLE_MODELS,
        MERIDIAN_GEMINI_DISABLE_MODELS: env.MERIDIAN_GEMINI_DISABLE_MODELS,
        MERIDIAN_GEMINI_SAFETY_MARGIN: env.MERIDIAN_GEMINI_SAFETY_MARGIN,
        MERIDIAN_GEMINI_DECISION_1_ENABLED: env.MERIDIAN_GEMINI_DECISION_1_ENABLED,
      },
      now: nowProvider,
    });
  }

  private createFreshRecord(sessionHash: string, nowMs: number): PersistedSessionRecord {
    return {
      sessionHash,
      provider: 'gemini',
      customBaseUrl: '',
      customModel: '',
      discoveredModels: [],
      abuse: createInitialAbuseState(nowMs),
      dailyCounters: {},
      redeemedTurnstileHashes: {},
      idempotencyCache: {},
      calibrationTurnCount: 0,
      ageConsent: null,
      revoked: false,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      expiresAtMs: nowMs + RESOURCE_COST_LIMITS.sessionTtlMs,
      lastAlarmSetAtMs: 0,
    };
  }

  private async loadRecord(sessionHash: string): Promise<PersistedSessionRecord> {
    const nowMs = this.nowProvider();
    let record = this.cachedRecord;
    if (!record) {
      const stored = await this.ctx.storage.get<PersistedSessionRecord>(STORAGE_KEY_STATE);
      if (stored && stored.expiresAtMs > nowMs) {
        record = stored;
      } else {
        if (stored && stored.expiresAtMs <= nowMs) {
          await this.ctx.storage.deleteAll();
        }
        record = this.createFreshRecord(sessionHash, nowMs);
      }
      this.cachedRecord = record;
    } else if (record.expiresAtMs <= nowMs) {
      await this.ctx.storage.deleteAll();
      record = this.createFreshRecord(sessionHash, nowMs);
      this.cachedRecord = record;
      this.byokQuotaHydrated = false;
    }

    if (!this.byokQuotaHydrated) {
      if (record.byokQuotaDurableState) {
        this.byokQuotaManager.hydrateDurableState(record.byokQuotaDurableState);
      }
      this.byokQuotaHydrated = true;
    }

    // Prune expired concurrency leases (90s TTL recovery)
    this.activeLeases = this.activeLeases.filter((l) => nowMs - l.acquiredAtMs < CONCURRENCY_LEASE_TTL_MS);
    for (const [id, entry] of this.byokModelLeases.entries()) {
      if (nowMs - entry.acquiredAtMs >= CONCURRENCY_LEASE_TTL_MS) {
        this.byokModelLeases.delete(id);
      }
    }
    for (const [hash, exp] of Object.entries(record.redeemedTurnstileHashes)) {
      if (exp <= nowMs) delete record.redeemedTurnstileHashes[hash];
    }
    for (const [key, entry] of Object.entries(record.idempotencyCache)) {
      if (entry.expiresAtMs <= nowMs) delete record.idempotencyCache[key];
    }
    record.abuse = decayAbuseScore(record.abuse, nowMs);
    return record;
  }

  private async persistRecord(record: PersistedSessionRecord, forceAlarm = false): Promise<void> {
    const nowMs = this.nowProvider();
    record.updatedAtMs = nowMs;
    record.expiresAtMs = nowMs + RESOURCE_COST_LIMITS.sessionTtlMs;
    const shouldRefreshAlarm =
      forceAlarm || record.lastAlarmSetAtMs === 0 || nowMs - record.lastAlarmSetAtMs >= ALARM_REFRESH_INTERVAL_MS;
    if (shouldRefreshAlarm) {
      record.lastAlarmSetAtMs = nowMs;
    }
    this.cachedRecord = record;
    await this.ctx.storage.put(STORAGE_KEY_STATE, record);
    if (shouldRefreshAlarm) {
      await this.ctx.storage.setAlarm(record.expiresAtMs);
    }
  }

  private toSafeSnapshot(record: PersistedSessionRecord): AIConfigSnapshot {
    const hasServerDefaultKey = Boolean(getServerDefaultGeminiKey(this.env));
    const hasUserKey = Boolean(record.encryptedGeminiKey);
    const hasCustomKey = Boolean(record.encryptedCustomKey);
    const providerKey = getThirdPartyProviderKey({
      provider: record.provider,
      customBaseUrl: record.customBaseUrl,
    });
    const operatorApprovedProviders = (this.env.OPERATOR_APPROVED_PROVIDERS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .includes('gemini')
      ? { gemini: true }
      : {};
    const decision = evaluateCombinedEligibility({
      platformDeclaration: record.platformEligibility ?? null,
      feature: 'ai_server_proxy',
      provider: {
        providerId: record.provider,
        providerKey,
        customProviderDeclaration: record.customProviderDeclarations?.[providerKey] ?? null,
      },
      options: { operatorApprovedProviders },
    });

    return {
      provider: record.provider,
      gemini: {
        hasUserKey,
        hasServerDefaultKey,
        configured: hasUserKey || hasServerDefaultKey,
      },
      custom: {
        baseUrl: record.customBaseUrl,
        hasApiKey: hasCustomKey,
        selectedModel: record.customModel,
        discoveredModels: record.discoveredModels,
        configured: Boolean(record.customBaseUrl && record.customModel),
      },
      ageConsentValid: decision.platform.allowed,
      requiredPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      platformEligibilityStatus: decision.platform.status,
      platformPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION,
      providerEligibilityStatus: decision.provider?.status ?? 'unknown',
      providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
    };
  }

  private async resolveCredentials(record: PersistedSessionRecord): Promise<ResolvedSessionCredentials> {
    let userGeminiKey: string | undefined;
    let customApiKey: string | undefined;
    if (record.encryptedGeminiKey || record.encryptedCustomKey) {
      const masterSecret = resolveEncryptionMasterSecret(this.env);
      if (record.encryptedGeminiKey) {
        userGeminiKey = await decryptSecretValue(record.encryptedGeminiKey, masterSecret, record.sessionHash);
      }
      if (record.encryptedCustomKey) {
        customApiKey = await decryptSecretValue(record.encryptedCustomKey, masterSecret, record.sessionHash);
      }
    }
    const effectiveGeminiKey = userGeminiKey?.trim() || getServerDefaultGeminiKey(this.env);
    return {
      provider: record.provider,
      geminiApiKey: effectiveGeminiKey,
      hasUserGeminiKey: Boolean(userGeminiKey),
      customBaseUrl: record.customBaseUrl,
      customApiKey,
      customModel: record.customModel,
      discoveredModels: record.discoveredModels,
      platformEligibility: record.platformEligibility ?? null,
      customProviderDeclarations: record.customProviderDeclarations ?? {},
      revoked: record.revoked,
    };
  }

  private async evaluateAdmission(
    record: PersistedSessionRecord,
    body: {
      category: EndpointCategory;
      isFallbackRetry?: boolean;
      isCalibrationTurn?: boolean;
      isAgeConsentRoute?: boolean;
      isEligibilityExemptRoute?: boolean;
      turnstilePassed?: boolean;
      degradedTurnstileMode?: boolean;
    },
    nowMs: number,
  ): Promise<{ decision: SessionAdmissionDecision; durableChanged: boolean }> {
    const policy = ENDPOINT_POLICY_REGISTRY[body.category];
    let durableChanged = false;

    if (body.turnstilePassed) {
      record.abuse = recordTurnstileRecovery(record.abuse, nowMs);
      durableChanged = true;
    }

    const securityAction = evaluateAbuseDefenseAction(record.abuse, nowMs);
    const trustTier = deriveSessionTrustTier(
      record.abuse,
      Boolean(record.encryptedGeminiKey || record.encryptedCustomKey),
      nowMs,
    );

    if (record.revoked || securityAction === 'revoke') {
      if (!record.revoked) {
        record.revoked = true;
        delete record.encryptedGeminiKey;
        delete record.encryptedCustomKey;
        durableChanged = true;
      }
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 403,
          code: 'AUTH_ERROR',
          message: 'Your session has been revoked due to repeated security violations. Reload to start a new session.',
          trustTier: 'suspicious',
          securityAction: 'revoke',
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    if (securityAction === 'cooldown') {
      const retryAfterMs = Math.max(1_000, record.abuse.cooldownUntilMs - nowMs);
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Too many suspicious or rejected requests. Please wait before trying again.',
          retryAfterMs,
          trustTier,
          securityAction: 'cooldown',
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    if (!body.isAgeConsentRoute && !body.isEligibilityExemptRoute) {
      const platformEval = evaluatePlatformEligibility({
        declaration: record.platformEligibility ?? null,
        feature: 'ai_server_proxy',
      });
      if (!platformEval.allowed) {
        return {
          durableChanged,
          decision: {
            allowed: false,
            status: 403,
            code: platformEval.primaryErrorCode ?? 'PLATFORM_ELIGIBILITY_REQUIRED',
            message: platformEval.message,
            trustTier,
            securityAction,
            requireTurnstile: false,
            rateLimitDecision: 'allowed',
          },
        };
      }
    }

    const needsTurnstile =
      !body.turnstilePassed &&
      (policy.turnstilePolicy === 'required' ||
        (policy.turnstilePolicy === 'adaptive' && securityAction === 'require_turnstile'));

    if (needsTurnstile && this.env.TURNSTILE_ENABLED === 'true') {
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 403,
          code: 'TURNSTILE_REQUIRED',
          message: 'Human verification is required before completing this action.',
          trustTier,
          securityAction: 'require_turnstile',
          requireTurnstile: true,
          rateLimitDecision: 'allowed',
        },
      };
    }

    if (body.isCalibrationTurn && record.calibrationTurnCount >= RESOURCE_COST_LIMITS.maxCalibrationTurnsPerSession) {
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Maximum calibration turns for this session reached.',
          retryAfterMs: 60_000,
          trustTier,
          securityAction,
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    this.fallbackRetryTimestamps = this.fallbackRetryTimestamps.filter((ts) => nowMs - ts < 5 * 60_000);
    if (body.isFallbackRetry && this.fallbackRetryTimestamps.length >= RESOURCE_COST_LIMITS.maxFallbackRetriesPer5Min) {
      record.abuse = recordAbuseSignal(record.abuse, 'fallback_amplification', nowMs).state;
      durableChanged = true;
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Retry budget reached. Please wait a moment before retrying.',
          retryAfterMs: 30_000,
          trustTier,
          securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    // Ephemeral 60s sliding window in DO memory
    const minTs = (this.minuteWindows.get(body.category) ?? []).filter((ts) => nowMs - ts < 60_000);
    const daily = record.dailyCounters[body.category] ?? { dayCount: 0, dayWindowStartMs: nowMs };
    if (nowMs - daily.dayWindowStartMs >= 24 * 60 * 60 * 1000) {
      daily.dayCount = 0;
      daily.dayWindowStartMs = nowMs;
    }

    const effectiveTier: SessionTrustTier = body.degradedTurnstileMode ? 'suspicious' : trustTier;
    const maxPerMin = policy.sessionPerMinute[effectiveTier];
    const maxPerDay = policy.sessionPerDay[effectiveTier];

    if (minTs.length >= maxPerMin) {
      const oldest = minTs[0] ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldest + 60_000 - nowMs);
      record.abuse = recordAbuseSignal(record.abuse, 'rate_limit_hit', nowMs).state;
      durableChanged = true;
      this.minuteWindows.set(body.category, minTs);
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Rate limit exceeded for this endpoint. Please wait briefly before trying again.',
          retryAfterMs,
          trustTier: effectiveTier,
          securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    if (daily.dayCount >= maxPerDay) {
      const retryAfterMs = Math.max(1_000, daily.dayWindowStartMs + 24 * 60 * 60 * 1000 - nowMs);
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'QUOTA_EXHAUSTED',
          message: 'Daily request limit reached for this session.',
          retryAfterMs,
          trustTier: effectiveTier,
          securityAction,
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    this.weightedMinuteEvents = this.weightedMinuteEvents.filter((e) => nowMs - e.ts < 60_000);
    const usedWeight = this.weightedMinuteEvents.reduce((sum, e) => sum + e.weight, 0);
    const maxWeight = RESOURCE_COST_LIMITS.weightedUnitsPerMinute[effectiveTier];
    if (usedWeight + policy.weight > maxWeight) {
      const oldestWeightTs = this.weightedMinuteEvents[0]?.ts ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldestWeightTs + 60_000 - nowMs);
      record.abuse = recordAbuseSignal(record.abuse, 'rate_limit_hit', nowMs).state;
      durableChanged = true;
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Session request budget temporarily reached. Please pause briefly.',
          retryAfterMs,
          trustTier: effectiveTier,
          securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
          requireTurnstile: false,
          rateLimitDecision: 'session_limited',
        },
      };
    }

    const activeForCategory = this.activeLeases.filter((l) => l.category === body.category).length;
    if (activeForCategory >= policy.maxConcurrentPerSession) {
      record.abuse = recordAbuseSignal(record.abuse, 'concurrency_abuse', nowMs).state;
      durableChanged = true;
      return {
        durableChanged,
        decision: {
          allowed: false,
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Too many simultaneous requests in progress. Wait for the current response to finish.',
          retryAfterMs: 2_000,
          trustTier: effectiveTier,
          securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
          requireTurnstile: false,
          rateLimitDecision: 'concurrency_limited',
        },
      };
    }

    // Commit ephemeral 60s windows in memory + strict 24h daily counter durably
    minTs.push(nowMs);
    this.minuteWindows.set(body.category, minTs);
    daily.dayCount += 1;
    record.dailyCounters[body.category] = daily;
    durableChanged = true;
    this.weightedMinuteEvents.push({ ts: nowMs, weight: policy.weight });
    if (body.isFallbackRetry) this.fallbackRetryTimestamps.push(nowMs);
    if (body.isCalibrationTurn) record.calibrationTurnCount += 1;

    const leaseId = `lease-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.activeLeases.push({ leaseId, category: body.category, acquiredAtMs: nowMs });

    return {
      durableChanged,
      decision: {
        allowed: true,
        trustTier: effectiveTier,
        securityAction,
        requireTurnstile: false,
        leaseId,
        rateLimitDecision: 'allowed',
      },
    };
  }

  async alarm(): Promise<void> {
    const nowMs = this.nowProvider();
    const stored = await this.ctx.storage.get<PersistedSessionRecord>(STORAGE_KEY_STATE);
    if (!stored || stored.expiresAtMs <= nowMs) {
      this.cachedRecord = null;
      this.byokQuotaHydrated = false;
      this.minuteWindows.clear();
      this.weightedMinuteEvents = [];
      this.activeLeases = [];
      this.byokModelLeases.clear();
      await this.ctx.storage.deleteAll();
    } else {
      await this.ctx.storage.setAlarm(stored.expiresAtMs);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const sessionHash = request.headers.get('x-meridian-session-hash') ?? this.ctx.id.toString();

    return this.ctx.blockConcurrencyWhile(async () => {
      const nowMs = this.nowProvider();

      // Read-only snapshot (0 SQLite writes, 0 alarms!)
      if (url.pathname === '/session/snapshot' && request.method === 'GET') {
        const record = await this.loadRecord(sessionHash);
        return jsonResponse({
          revoked: record.revoked,
          snapshot: this.toSafeSnapshot(record),
          trustTier: deriveSessionTrustTier(
            record.abuse,
            Boolean(record.encryptedGeminiKey || record.encryptedCustomKey),
            nowMs,
          ),
          securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
        });
      }

      // Batched admission + idempotency lookup + credential resolution (1 single DO RPC!)
      if (url.pathname === '/session/begin-request' && request.method === 'POST') {
        const body = (await request.json()) as {
          category: EndpointCategory;
          isFallbackRetry?: boolean;
          isCalibrationTurn?: boolean;
          isAgeConsentRoute?: boolean;
          turnstilePassed?: boolean;
          degradedTurnstileMode?: boolean;
          includeCredentials?: boolean;
          idempotencyKey?: string;
          idempotencyPayloadHash?: string;
        };
        const record = await this.loadRecord(sessionHash);

        // Check idempotency cache BEFORE admission/concurrency leases so replays & payload mismatches
        // return deterministic results without burning rate limits or triggering concurrency_abuse.
        if (body.idempotencyKey) {
          const hit = record.idempotencyCache[body.idempotencyKey];
          if (hit && hit.expiresAtMs > nowMs && !record.revoked) {
            const opMismatch = Boolean(hit.operation && hit.operation !== body.category);
            const hashMismatch = Boolean(
              hit.payloadHash && body.idempotencyPayloadHash && hit.payloadHash !== body.idempotencyPayloadHash,
            );
            if (opMismatch || hashMismatch) {
              return jsonResponse({
                allowed: false,
                status: 409,
                code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
                message: 'Idempotency-Key was already used with a different operation or request payload.',
                trustTier: deriveSessionTrustTier(
                  record.abuse,
                  Boolean(record.encryptedGeminiKey || record.encryptedCustomKey),
                  nowMs,
                ),
                securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
                requireTurnstile: false,
                rateLimitDecision: 'allowed',
              } satisfies BeginRequestResponse);
            }
            if (hit.state === 'in_flight') {
              return jsonResponse({
                allowed: false,
                status: 409,
                code: 'IDEMPOTENCY_IN_FLIGHT',
                message: 'An identical request with this Idempotency-Key is currently in progress. Retry briefly.',
                retryAfterMs: 1_500,
                trustTier: deriveSessionTrustTier(
                  record.abuse,
                  Boolean(record.encryptedGeminiKey || record.encryptedCustomKey),
                  nowMs,
                ),
                securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
                requireTurnstile: false,
                rateLimitDecision: 'allowed',
              } satisfies BeginRequestResponse);
            }
            return jsonResponse({
              allowed: true,
              trustTier: deriveSessionTrustTier(
                record.abuse,
                Boolean(record.encryptedGeminiKey || record.encryptedCustomKey),
                nowMs,
              ),
              securityAction: evaluateAbuseDefenseAction(record.abuse, nowMs),
              requireTurnstile: false,
              rateLimitDecision: 'allowed',
              idempotencyHit: { status: hit.status, body: hit.body },
            } satisfies BeginRequestResponse);
          }
        }

        const { decision, durableChanged } = await this.evaluateAdmission(record, body, nowMs);

        if (!decision.allowed) {
          if (durableChanged) {
            await this.persistRecord(record, decision.securityAction === 'revoke');
          }
          return jsonResponse(decision satisfies BeginRequestResponse);
        }

        // Mark idempotency key as in-flight (90s lease TTL) so concurrent duplicate requests cannot double-execute
        if (body.idempotencyKey) {
          const keys = Object.keys(record.idempotencyCache);
          if (keys.length >= 25) delete record.idempotencyCache[keys[0]];
          record.idempotencyCache[body.idempotencyKey] = {
            state: 'in_flight',
            operation: body.category,
            payloadHash: body.idempotencyPayloadHash,
            status: 0,
            body: null,
            expiresAtMs: nowMs + CONCURRENCY_LEASE_TTL_MS,
          };
        }

        if (durableChanged) {
          await this.persistRecord(record);
        }

        const credentials = body.includeCredentials ? await this.resolveCredentials(record) : undefined;
        return jsonResponse({ ...decision, credentials } satisfies BeginRequestResponse);
      }

      // Batched concurrency release + optional idempotency store (1 DO RPC; 0 SQLite writes if no idempotency/abuse!)
      if (url.pathname === '/session/finish-request' && request.method === 'POST') {
        const body = (await request.json()) as {
          leaseId?: string;
          idempotencyStore?: {
            key: string;
            status: number;
            body: unknown;
            operation?: EndpointCategory;
            payloadHash?: string;
          };
          clearInFlightIdempotencyKey?: string;
          abuseSignal?: AbuseSignalType;
        };
        if (body.leaseId) {
          this.activeLeases = this.activeLeases.filter((l) => l.leaseId !== body.leaseId);
        }
        let needPersist = false;
        let forceAlarm = false;
        const record =
          body.idempotencyStore || body.clearInFlightIdempotencyKey || body.abuseSignal
            ? await this.loadRecord(sessionHash)
            : null;
        if (record && body.idempotencyStore) {
          const keys = Object.keys(record.idempotencyCache);
          if (keys.length >= 25 && !record.idempotencyCache[body.idempotencyStore.key]) {
            delete record.idempotencyCache[keys[0]];
          }
          record.idempotencyCache[body.idempotencyStore.key] = {
            state: 'completed',
            operation: body.idempotencyStore.operation,
            payloadHash: body.idempotencyStore.payloadHash,
            status: body.idempotencyStore.status,
            body: body.idempotencyStore.body,
            expiresAtMs: nowMs + RESOURCE_COST_LIMITS.idempotencyTtlMs,
          };
          needPersist = true;
        } else if (record && body.clearInFlightIdempotencyKey) {
          const existing = record.idempotencyCache[body.clearInFlightIdempotencyKey];
          if (existing && existing.state === 'in_flight') {
            delete record.idempotencyCache[body.clearInFlightIdempotencyKey];
            needPersist = true;
          }
        }
        if (record && body.abuseSignal) {
          const { state: nextAbuse, action } = recordAbuseSignal(record.abuse, body.abuseSignal, nowMs);
          record.abuse = nextAbuse;
          if (action === 'revoke') {
            record.revoked = true;
            delete record.encryptedGeminiKey;
            delete record.encryptedCustomKey;
            forceAlarm = true;
          }
          needPersist = true;
        }
        if (record && needPersist) {
          await this.persistRecord(record, forceAlarm);
        }
        return jsonResponse({ ok: true });
      }

      // Embedded BYOK Gemini quota routes (eliminates GlobalQuotaCoordinatorDO RPCs for server-proxied BYOK!)
      if (url.pathname.startsWith('/quota/')) {
        return this.handleByokQuotaRoute(url, request, sessionHash);
      }

      if (url.pathname === '/session/eligibility' && request.method === 'POST') {
        const body = (await request.json()) as {
          platformEligibility?: unknown;
          customProviderDeclaration?: unknown;
        };
        const record = await this.loadRecord(sessionHash);
        if (record.revoked) return jsonResponse({ error: 'session_revoked' }, 403);

        if (body.platformEligibility !== undefined) {
          const sanitized = sanitizePlatformEligibilityDeclaration(body.platformEligibility);
          if (!sanitized) {
            return jsonResponse({ error: 'invalid_platform_eligibility' }, 400);
          }
          record.platformEligibility = sanitized;
        }

        if (body.customProviderDeclaration !== undefined) {
          if (!isValidCustomProviderEligibilityDeclaration(body.customProviderDeclaration)) {
            return jsonResponse({ error: 'invalid_custom_provider_declaration' }, 400);
          }
          record.customProviderDeclarations = {
            ...(record.customProviderDeclarations ?? {}),
            [body.customProviderDeclaration.providerKey]: body.customProviderDeclaration,
          };
        }

        await this.persistRecord(record, true);
        const platformEval = evaluatePlatformEligibility({
          declaration: record.platformEligibility ?? null,
          feature: 'ai_server_proxy',
        });
        return jsonResponse({
          snapshot: this.toSafeSnapshot(record),
          platformEligibility: record.platformEligibility ?? null,
          platformStatus: platformEval.status,
          platformAllowed: platformEval.allowed,
        });
      }

      if (url.pathname === '/session/age-consent' && request.method === 'POST') {
        const body = (await request.json()) as { ageConsent?: unknown };
        const record = await this.loadRecord(sessionHash);
        if (record.revoked) return jsonResponse({ error: 'session_revoked' }, 403);
        if (!isValidAgePolicyConsent(body.ageConsent, AGE_POLICY_VERSION)) {
          return jsonResponse({ error: 'invalid_age_consent' }, 403);
        }
        record.ageConsent = body.ageConsent;
        await this.persistRecord(record, true);
        return jsonResponse({ snapshot: this.toSafeSnapshot(record), ageConsentValid: false });
      }

      if (url.pathname === '/session/update' && request.method === 'POST') {
        const body = (await request.json()) as {
          provider?: AIProviderType;
          geminiApiKey?: string;
          customBaseUrl?: string;
          customApiKey?: string;
          customModel?: string;
          discoveredModels?: CustomDiscoveredModel[];
        };
        const record = await this.loadRecord(sessionHash);
        if (record.revoked) return jsonResponse({ error: 'session_revoked' }, 403);

        const masterSecret = resolveEncryptionMasterSecret(this.env);
        if (body.provider) record.provider = body.provider;
        if (body.geminiApiKey !== undefined) {
          record.encryptedGeminiKey = await encryptSecretValue(body.geminiApiKey, masterSecret, record.sessionHash);
        }
        if (body.customBaseUrl !== undefined) {
          if (body.customBaseUrl !== record.customBaseUrl) record.discoveredModels = [];
          record.customBaseUrl = body.customBaseUrl;
        }
        if (body.customApiKey !== undefined) {
          record.encryptedCustomKey = await encryptSecretValue(body.customApiKey, masterSecret, record.sessionHash);
        }
        if (body.customModel !== undefined) record.customModel = body.customModel;
        if (body.discoveredModels !== undefined) record.discoveredModels = body.discoveredModels;

        await this.persistRecord(record, true);
        return jsonResponse({ snapshot: this.toSafeSnapshot(record) });
      }

      if (url.pathname === '/session/clear-key' && request.method === 'POST') {
        const body = (await request.json()) as { provider: AIProviderType };
        const record = await this.loadRecord(sessionHash);
        if (body.provider === 'gemini') delete record.encryptedGeminiKey;
        else delete record.encryptedCustomKey;
        await this.persistRecord(record);
        return jsonResponse({ snapshot: this.toSafeSnapshot(record) });
      }

      if (url.pathname === '/session/revoke' && request.method === 'POST') {
        const record = await this.loadRecord(sessionHash);
        record.revoked = true;
        delete record.encryptedGeminiKey;
        delete record.encryptedCustomKey;
        this.activeLeases = [];
        this.byokModelLeases.clear();
        await this.persistRecord(record, true);
        return jsonResponse({ revoked: true });
      }

      if (url.pathname === '/session/record-abuse' && request.method === 'POST') {
        const body = (await request.json()) as { signal: AbuseSignalType };
        const record = await this.loadRecord(sessionHash);
        const { state: nextAbuse, action } = recordAbuseSignal(record.abuse, body.signal, nowMs);
        record.abuse = nextAbuse;
        let forceAlarm = false;
        if (action === 'revoke') {
          record.revoked = true;
          delete record.encryptedGeminiKey;
          delete record.encryptedCustomKey;
          forceAlarm = true;
        }
        await this.persistRecord(record, forceAlarm);
        return jsonResponse({ score: record.abuse.score, action, revoked: record.revoked });
      }

      if (url.pathname === '/session/turnstile-replay' && request.method === 'POST') {
        const body = (await request.json()) as { tokenHash: string };
        const record = await this.loadRecord(sessionHash);
        const existingExp = record.redeemedTurnstileHashes[body.tokenHash];
        if (existingExp && existingExp > nowMs) {
          record.abuse = recordAbuseSignal(record.abuse, 'turnstile_replay', nowMs).state;
          await this.persistRecord(record);
          return jsonResponse({ replayed: true });
        }
        record.redeemedTurnstileHashes[body.tokenHash] = nowMs + RESOURCE_COST_LIMITS.turnstileReplayTtlMs;
        await this.persistRecord(record);
        return jsonResponse({ replayed: false });
      }

      return jsonResponse({ error: 'not_found' }, 404);
    });
  }

  private async handleByokQuotaRoute(url: URL, request: Request, sessionHash: string): Promise<Response> {
    const record = await this.loadRecord(sessionHash);
    const nowMs = this.nowProvider();

    if (url.pathname === '/quota/snapshot' && request.method === 'GET') {
      const provider = url.searchParams.get('provider') === 'custom' ? 'custom' : 'gemini';
      return jsonResponse(this.byokQuotaManager.getQuotaSnapshot(provider));
    }
    if (url.pathname === '/quota/test-model' && request.method === 'GET') {
      return jsonResponse({ modelId: this.byokQuotaManager.getTestConnectionModelId() });
    }
    if (url.pathname === '/quota/reserve-model' && request.method === 'POST') {
      const body = (await request.json()) as {
        modelId?: string;
        capabilityId: AICapabilityId;
        estimatedInputTokens: number;
        requiredCapabilities?: RequiredModelCapabilities;
        routedViaFallback?: boolean;
      };
      const acquired = body.modelId?.trim()
        ? this.byokQuotaManager.validateAndReserveModel({
            modelId: body.modelId.trim(),
            estimatedInputTokens: body.estimatedInputTokens,
            requiredCapabilities: body.requiredCapabilities,
            routedViaFallback: body.routedViaFallback,
          })
        : this.byokQuotaManager.acquireForLegacyCaller({
            capabilityId: body.capabilityId,
            estimatedInputTokens: body.estimatedInputTokens,
            requiredCapabilities: body.requiredCapabilities,
          });
      if (!acquired.ok || !acquired.lease) {
        return jsonResponse({
          ok: false,
          code: acquired.code,
          reason: acquired.reason,
          retryAfterMs: acquired.retryAfterMs,
        });
      }
      this.byokModelLeases.set(acquired.lease.reservationId, {
        lease: acquired.lease,
        acquiredAtMs: nowMs,
      });
      // Persist strict BYOK RPD state so DO eviction cannot reset daily quota
      record.byokQuotaDurableState = this.byokQuotaManager.exportDurableState();
      await this.persistRecord(record);
      return jsonResponse({
        ok: true,
        reservationId: acquired.lease.reservationId,
        modelId: acquired.lease.modelId,
        modelConfig: acquired.lease.modelConfig,
        routedViaFallback: acquired.lease.routedViaFallback,
      });
    }
    if (url.pathname === '/quota/reconcile-model' && request.method === 'POST') {
      const body = (await request.json()) as {
        reservationId: string;
        actualUsage?: { promptTokens?: number; completionTokens?: number };
        latencyMs?: number;
      };
      const entry = this.byokModelLeases.get(body.reservationId);
      if (entry) {
        entry.lease.reconcile(body.actualUsage, body.latencyMs);
        this.byokModelLeases.delete(body.reservationId);
      }
      // 0 SQLite writes on reconcile: strict RPD was already persisted on reserve
      return jsonResponse({ ok: true });
    }
    if (url.pathname === '/quota/release-model' && request.method === 'POST') {
      const body = (await request.json()) as { reservationId: string };
      const entry = this.byokModelLeases.get(body.reservationId);
      if (entry) {
        entry.lease.releaseOnAbortedDispatch();
        this.byokModelLeases.delete(body.reservationId);
        record.byokQuotaDurableState = this.byokQuotaManager.exportDurableState();
        await this.persistRecord(record);
      }
      return jsonResponse({ ok: true });
    }
    if (url.pathname === '/quota/record-rate-limit' && request.method === 'POST') {
      const body = (await request.json()) as { modelId: string; retryAfterMs?: number; isDailyExhausted?: boolean };
      const res = this.byokQuotaManager.recordUpstreamRateLimit(body.modelId, body);
      record.byokQuotaDurableState = this.byokQuotaManager.exportDurableState();
      await this.persistRecord(record);
      return jsonResponse(res);
    }
    if (url.pathname === '/quota/record-error' && request.method === 'POST') {
      const body = (await request.json()) as { modelId: string; code: AIErrorCode };
      this.byokQuotaManager.recordUpstreamError(body.modelId, body.code);
      if (body.code === 'MODEL_UNAVAILABLE' || body.code === 'SERVICE_UNAVAILABLE') {
        record.byokQuotaDurableState = this.byokQuotaManager.exportDurableState();
        await this.persistRecord(record);
      }
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: 'not_found' }, 404);
  }
}
