import type { AICapabilityId, AIErrorCode } from '../../domain/aiContracts';
import {
  CustomProviderLimiter,
  GeminiQuotaManager,
  type DecisionQuotaReservationLease,
  type DurableQuotaState,
  type QuotaReservationLease,
} from '../ai/quotaManager';
import type { RequiredModelCapabilities } from '../../domain/aiRouting';
import type { DurableObjectStateLike, MeridianWorkerEnv } from './types';

/**
 * SQLite-Backed Durable Object: Strict Global AI Quota & Provider Coordinator.
 *
 * Sharded by provider credential fingerprint (`gemini:server-default` or `custom:global`)
 * so all Cloudflare edge locations enforce one strict atomic RPD (Pacific Time
 * `America/Los_Angeles`), upstream 429 daily lockout, and warm-incarnation RPM/TPM/concurrency
 * limit per shared API key without cross-PoP over-consumption.
 *
 * State Classification & Restart Guarantees:
 * - `hydrated` (Disposable cache flag): Triggers 1 SQLite `get()` on cold start.
 * - `quotaManager` durable slice (`dailyRequests`, `dailyExhaustedDateKey`, `pacificDateKey`,
 *   `cooldownUntilMs`, `disabledUntilMs`): Strict quota state persisted to SQLite (`STORAGE_KEY_QUOTA`)
 *   on RPD reserve/release/rate-limit/circuit-breaker mutations so RPD & daily lockouts survive DO eviction.
 * - `quotaManager` 60s sliding RPM/TPM windows: Ephemeral warm-incarnation burst window (0 extra writes
 *   on reconcile; backed by PoP-local Edge Rate Limiters + durable RPD).
 * - `activeModelLeases` / `activeDecisionLeases` / `activeCustomReleases`: Concurrency leases with
 *   90s TTL auto-recovery so interrupted Workers never leak slots; reset safely on DO restart.
 * - `customLimiter`: Ephemeral per-host concurrency & short 2-120s cooldown.
 */

const STORAGE_KEY_QUOTA = 'meridian_global_quota_v1';
const LEASE_TTL_MS = 90_000;

interface TrackedLease<T> {
  lease: T;
  acquiredAtMs: number;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export class GlobalQuotaCoordinatorDO {
  private readonly ctx: DurableObjectStateLike;
  private readonly nowProvider: () => number;
  private readonly quotaManager: GeminiQuotaManager;
  private readonly customLimiter: CustomProviderLimiter;

  // Disposable cold-start hydration flag
  private hydrated = false;

  // Ephemeral concurrency leases (auto-pruned after 90s TTL; dead on DO eviction)
  private readonly activeModelLeases = new Map<string, TrackedLease<QuotaReservationLease>>();
  private readonly activeDecisionLeases = new Map<string, TrackedLease<DecisionQuotaReservationLease>>();
  private readonly activeCustomReleases = new Map<string, TrackedLease<() => void>>();
  private leaseSeq = 0;

  constructor(
    ctx: DurableObjectStateLike,
    env: MeridianWorkerEnv,
    nowProvider: () => number = () => Date.now(),
  ) {
    this.ctx = ctx;
    this.nowProvider = nowProvider;
    this.quotaManager = new GeminiQuotaManager({
      env: {
        MERIDIAN_GEMINI_ENABLE_MODELS: env.MERIDIAN_GEMINI_ENABLE_MODELS,
        MERIDIAN_GEMINI_DISABLE_MODELS: env.MERIDIAN_GEMINI_DISABLE_MODELS,
        MERIDIAN_GEMINI_SAFETY_MARGIN: env.MERIDIAN_GEMINI_SAFETY_MARGIN,
        MERIDIAN_GEMINI_DECISION_1_ENABLED: env.MERIDIAN_GEMINI_DECISION_1_ENABLED,
      },
      now: nowProvider,
    });
    this.customLimiter = new CustomProviderLimiter({ now: nowProvider });
  }

  private async ensureHydrated(): Promise<void> {
    if (this.hydrated) return;
    const saved = await this.ctx.storage.get<DurableQuotaState>(STORAGE_KEY_QUOTA);
    if (saved) {
      this.quotaManager.hydrateDurableState(saved);
    }
    this.hydrated = true;
  }

  private async persistDurableQuota(): Promise<void> {
    await this.ctx.storage.put(STORAGE_KEY_QUOTA, this.quotaManager.exportDurableState());
  }

  private pruneExpiredLeases(nowMs: number): void {
    for (const [id, entry] of this.activeModelLeases.entries()) {
      if (nowMs - entry.acquiredAtMs >= LEASE_TTL_MS) {
        this.activeModelLeases.delete(id);
      }
    }
    for (const [id, entry] of this.activeDecisionLeases.entries()) {
      if (nowMs - entry.acquiredAtMs >= LEASE_TTL_MS) {
        this.activeDecisionLeases.delete(id);
      }
    }
    for (const [id, entry] of this.activeCustomReleases.entries()) {
      if (nowMs - entry.acquiredAtMs >= LEASE_TTL_MS) {
        entry.lease();
        this.activeCustomReleases.delete(id);
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    return this.ctx.blockConcurrencyWhile(async () => {
      await this.ensureHydrated();
      const nowMs = this.nowProvider();
      this.pruneExpiredLeases(nowMs);

      if (url.pathname === '/quota/snapshot' && request.method === 'GET') {
        const provider = url.searchParams.get('provider') === 'custom' ? 'custom' : 'gemini';
        return jsonResponse(this.quotaManager.getQuotaSnapshot(provider));
      }

      if (url.pathname === '/quota/test-model' && request.method === 'GET') {
        return jsonResponse({ modelId: this.quotaManager.getTestConnectionModelId() });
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
          ? this.quotaManager.validateAndReserveModel({
              modelId: body.modelId.trim(),
              estimatedInputTokens: body.estimatedInputTokens,
              requiredCapabilities: body.requiredCapabilities,
              routedViaFallback: body.routedViaFallback,
            })
          : this.quotaManager.acquireForLegacyCaller({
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

        const { lease } = acquired;
        this.activeModelLeases.set(lease.reservationId, { lease, acquiredAtMs: nowMs });
        // Persist strict RPD increment so DO eviction cannot reset daily quota
        await this.persistDurableQuota();
        return jsonResponse({
          ok: true,
          reservationId: lease.reservationId,
          modelId: lease.modelId,
          modelConfig: lease.modelConfig,
          routedViaFallback: lease.routedViaFallback,
        });
      }

      if (url.pathname === '/quota/reconcile-model' && request.method === 'POST') {
        const body = (await request.json()) as {
          reservationId: string;
          actualUsage?: { promptTokens?: number; completionTokens?: number };
          latencyMs?: number;
        };
        const entry = this.activeModelLeases.get(body.reservationId);
        if (entry) {
          entry.lease.reconcile(body.actualUsage, body.latencyMs);
          this.activeModelLeases.delete(body.reservationId);
        }
        // 0 SQLite writes on reconcile: strict RPD was already persisted on reserve
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/release-model' && request.method === 'POST') {
        const body = (await request.json()) as { reservationId: string };
        const entry = this.activeModelLeases.get(body.reservationId);
        if (entry) {
          entry.lease.releaseOnAbortedDispatch();
          this.activeModelLeases.delete(body.reservationId);
          await this.persistDurableQuota();
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/record-rate-limit' && request.method === 'POST') {
        const body = (await request.json()) as {
          modelId: string;
          retryAfterMs?: number;
          isDailyExhausted?: boolean;
        };
        const res = this.quotaManager.recordUpstreamRateLimit(body.modelId, {
          retryAfterMs: body.retryAfterMs,
          isDailyExhausted: body.isDailyExhausted,
        });
        await this.persistDurableQuota();
        return jsonResponse(res);
      }

      if (url.pathname === '/quota/record-error' && request.method === 'POST') {
        const body = (await request.json()) as { modelId: string; code: AIErrorCode };
        this.quotaManager.recordUpstreamError(body.modelId, body.code);
        if (body.code === 'MODEL_UNAVAILABLE' || body.code === 'SERVICE_UNAVAILABLE') {
          await this.persistDurableQuota();
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/reserve-decision' && request.method === 'POST') {
        const body = (await request.json()) as { estimatedInputTokens: number };
        const acquired = this.quotaManager.validateAndReserveDecision(body.estimatedInputTokens);
        if (!acquired.ok || !acquired.lease) {
          return jsonResponse({
            ok: false,
            code: acquired.code,
            reason: acquired.reason,
            retryAfterMs: acquired.retryAfterMs,
          });
        }
        const { lease } = acquired;
        this.activeDecisionLeases.set(lease.reservationId, { lease, acquiredAtMs: nowMs });
        await this.persistDurableQuota();
        return jsonResponse({
          ok: true,
          reservationId: lease.reservationId,
          modelId: lease.modelId,
          timeoutMs: lease.modelConfig.timeoutMs,
        });
      }

      if (url.pathname === '/quota/reconcile-decision' && request.method === 'POST') {
        const body = (await request.json()) as {
          reservationId: string;
          actualInputTokens?: number;
          latencyMs?: number;
        };
        const entry = this.activeDecisionLeases.get(body.reservationId);
        if (entry) {
          entry.lease.reconcile(body.actualInputTokens, body.latencyMs);
          this.activeDecisionLeases.delete(body.reservationId);
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/release-decision' && request.method === 'POST') {
        const body = (await request.json()) as { reservationId: string };
        const entry = this.activeDecisionLeases.get(body.reservationId);
        if (entry) {
          entry.lease.releaseOnAbortedDispatch();
          this.activeDecisionLeases.delete(body.reservationId);
          await this.persistDurableQuota();
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/record-decision-rate-limit' && request.method === 'POST') {
        const body = (await request.json()) as { retryAfterMs?: number; isDailyExhausted?: boolean };
        const res = this.quotaManager.recordDecisionUpstreamRateLimit(body);
        await this.persistDurableQuota();
        return jsonResponse(res);
      }

      if (url.pathname === '/quota/record-decision-error' && request.method === 'POST') {
        const body = (await request.json()) as { code: AIErrorCode };
        this.quotaManager.recordDecisionUpstreamError(body.code);
        if (body.code === 'MODEL_UNAVAILABLE' || body.code === 'SERVICE_UNAVAILABLE') {
          await this.persistDurableQuota();
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/custom-acquire' && request.method === 'POST') {
        const body = (await request.json()) as { host: string };
        const acq = this.customLimiter.tryAcquire(body.host);
        if (!acq.ok || !acq.release) {
          return jsonResponse({ ok: false, retryAfterMs: acq.retryAfterMs, reason: acq.reason });
        }
        const leaseId = `cust-${++this.leaseSeq}`;
        this.activeCustomReleases.set(leaseId, { lease: acq.release, acquiredAtMs: nowMs });
        return jsonResponse({ ok: true, leaseId });
      }

      if (url.pathname === '/quota/custom-release' && request.method === 'POST') {
        const body = (await request.json()) as { leaseId: string };
        const entry = this.activeCustomReleases.get(body.leaseId);
        if (entry) {
          entry.lease();
          this.activeCustomReleases.delete(body.leaseId);
        }
        return jsonResponse({ ok: true });
      }

      if (url.pathname === '/quota/custom-rate-limit' && request.method === 'POST') {
        const body = (await request.json()) as { host: string; retryAfterMs?: number };
        const waitMs = this.customLimiter.recordRateLimit(body.host, body.retryAfterMs);
        return jsonResponse({ waitMs });
      }

      return jsonResponse({ error: 'not_found' }, 404);
    });
  }
}
