import {
  validateGeminiApiKeyFormat,
  type AICapabilityId,
  type AIConfigSnapshot,
  type AIProviderType,
} from '../../domain/aiContracts';
import {
  evaluateCombinedEligibility,
  resolveProviderEligibilityDeclaration,
  PROVIDER_ELIGIBILITY_POLICY_VERSION,
  sanitizeProviderEligibilityDeclaration,
  type CombinedEligibilityDecision,
} from '../../domain/eligibility';
import { getThirdPartyProviderKey } from '../../domain/permissions';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  CSRF_HEADER_NAME,
  evaluateCors,
  extractAuthSessionIdFromCookie,
  extractSessionIdFromCookie,
  getTrustedClientIp,
  IDEMPOTENCY_HEADER_NAME,
  maybeIssueCsrfHeader,
  parseAllowedOrigins,
  parseCookieHeader,
  readBoundedJsonBody,
  TURNSTILE_HEADER_NAME,
  verifyCsrfAndOrigin,
} from '../security/corsAndCsrf';
import {
  generateCorrelationId,
  generateSessionId,
  sha256Hex,
} from '../security/cryptoUtils';
import {
  classifyEndpointCategory,
  ENDPOINT_POLICY_REGISTRY,
  type AbuseSignalType,
  type EndpointCategory,
} from '../security/policyRegistry';
import {
  ChatStreamRequestSchema,
  CustomModelsRequestSchema,
  DecisionRequestSchema,
  DeleteKeyRequestSchema,
  GenerateRequestSchema,
  SaveConfigRequestSchema,
  TestConnectionRequestSchema,
  validateCalibrationPlanServerSide,
  validateDailyPlanOutputServerSide,
} from '../security/requestSchemas';
import {
  buildApiSecurityHeaders,
  buildAppSecurityHeaders,
  emitSafeAuditLog,
  type StructuredAuditLog,
} from '../security/securityHeaders';
import { validateCustomProviderUrlSyntax } from '../security/ssrfGuard';
import {
  verifyTurnstileToken,
  type TurnstileFailMode,
} from '../security/turnstile';
import {
  normalizeWorkerProviderError,
  WorkerAIGateway,
} from './aiGateway';
import {
  pruneDeletedAccountTombstones,
  pruneExpiredAccountLifecycleEvents,
  pruneExpiredAuthRateLimits,
  type EmailDeliveryProviderPort,
} from './authService';
import { GlobalQuotaCoordinatorDO } from './globalQuotaCoordinatorDO';
import { handlePremiumApiRoute, isPremiumApiRoute } from './premiumRoutes';
import { normalizeCountryCode, TRUSTED_COUNTRY_HEADER } from '../../domain/regionPolicy';
import {
  buildDefaultAnonymousSnapshot,
  SessionCoordinatorDO,
  type BeginRequestResponse,
  type ResolvedSessionCredentials,
} from './sessionCoordinatorDO';
import { UserSyncCoordinatorDO } from './userSyncCoordinatorDO';
import type {
  DurableObjectStubLike,
  ExecutionContextLike,
  MeridianWorkerEnv,
  WorkersRateLimitBinding,
} from './types';
import { retryPendingCommunityScreening } from './communityService';

export { SessionCoordinatorDO, GlobalQuotaCoordinatorDO, UserSyncCoordinatorDO };

export type CloudflareRequestWithProperties = Request & {
  cf?: { country?: string };
};

/**
 * Direct Worker country resolution (PR 2 hardening).
 *
 * Prefer `request.cf?.country` BEFORE the `X-Vossan-Country` header whenever
 * `request.cf?.country` is present, so a direct hit to the Worker from a
 * blocked country can never spoof `X-Vossan-Country: US`. Fall back to the
 * header only when `request.cf?.country` is absent (Service Binding hop from
 * `functions/api/[[path]].ts`, which strips client headers and forwards the
 * edge-derived country, or local tests).
 */
export function resolveRequestCountry(
  request: Request,
  env?: Pick<MeridianWorkerEnv, 'ENVIRONMENT' | 'DEV_REGION_OVERRIDE'>,
): string {
  const cfCountry = (request as CloudflareRequestWithProperties).cf?.country;
  if (typeof cfCountry === 'string' && cfCountry.trim().length > 0) {
    return normalizeCountryCode(cfCountry);
  }
  const headerCountry = normalizeCountryCode(request.headers.get(TRUSTED_COUNTRY_HEADER));
  if (headerCountry !== 'XX') {
    return headerCountry;
  }
  // Preview/development-only override. Production MUST ignore DEV_REGION_OVERRIDE.
  if (
    env?.ENVIRONMENT !== 'production' &&
    typeof env?.DEV_REGION_OVERRIDE === 'string' &&
    env.DEV_REGION_OVERRIDE.trim().length > 0
  ) {
    return normalizeCountryCode(env.DEV_REGION_OVERRIDE);
  }
  return 'XX';
}

const WAITLIST_COOKIE_NAME = 'vossan_waitlist_sid';

/**
 * Meridian Minimal-Compute Cloudflare Workers Backend Entry Point (L2 Server).
 *
 * Compute & DO Optimization Invariants:
 * - Zero DO RPCs & zero DO creations for cookie-less `GET /api/ai/health`, `GET /api/ai/config`,
 *   and unauthenticated bot 404/403 rejections (eliminates DO-creation amplification).
 * - Single read-only DO RPC (0 SQLite writes) for authenticated `GET /api/ai/health` & `/config`.
 * - Single batched `begin-request` + `finish-request` DO lifecycle for AI endpoints.
 * - `GlobalQuotaCoordinatorDO` invoked ONLY when sharing the server-default Gemini key or
 *   custom-provider per-host concurrency; BYOK user keys run quota inside `SessionCoordinatorDO`
 *   (0 Global DO RPCs).
 */

export interface MeridianWorkerHandlerOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  onAuditLog?: (line: string, level: 'info' | 'warn') => void;
  emailProvider?: EmailDeliveryProviderPort;
  timeouts?: {
    generateTimeoutMs?: number;
    complexGenerateTimeoutMs?: number;
    streamFirstEventTimeoutMs?: number;
    streamTotalTimeoutMs?: number;
  };
}

function selectEdgeRateLimiter(
  env: MeridianWorkerEnv,
  category: EndpointCategory,
): WorkersRateLimitBinding | undefined {
  if (
    category === 'ai_connection_test' ||
    category === 'custom_models' ||
    category === 'unknown_api_route' ||
    category === 'auth_action' ||
    category === 'account_lifecycle'
  ) {
    return env.EDGE_AUTH_TEST_RATE_LIMITER ?? env.EDGE_API_RATE_LIMITER;
  }
  if (
    category === 'ai_chat' ||
    category === 'ai_streaming' ||
    category === 'plan_generation' ||
    category === 'calibration' ||
    category === 'ai_provider_fallback' ||
    category === 'ai_decision'
  ) {
    return env.EDGE_AI_RATE_LIMITER ?? env.EDGE_API_RATE_LIMITER;
  }
  return env.EDGE_API_RATE_LIMITER;
}

function normalizeWaitlistEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254) return null;
  const at = email.lastIndexOf('@');
  if (at < 1 || at > 64 || at === email.length - 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return null;
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) return null;
  return email;
}

async function sessionDoFetch<T>(
  stub: DurableObjectStubLike,
  sessionHash: string,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<{ status: number; data: T }> {
  const res = await stub.fetch(`https://session.internal${path}`, {
    method,
    headers: {
      'x-meridian-session-hash': sessionHash,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: (await res.json()) as T };
}

function formatHealthPayload(snap: AIConfigSnapshot) {
  const configured = snap.provider === 'gemini' ? snap.gemini.configured : snap.custom.configured;
  return {
    provider: snap.provider,
    configured,
    connected: configured,
    status: configured ? 'ready' : 'unconfigured',
    model: snap.provider === 'gemini' ? 'auto' : snap.custom.selectedModel,
    message: configured
      ? snap.provider === 'gemini'
        ? 'Google Gemini is ready with automatic model routing.'
        : `Custom provider (${snap.custom.selectedModel}) is ready.`
      : 'Open AI Setup to configure your AI provider.',
    providerEligibilityStatus: snap.providerEligibilityStatus,
    providerPolicyVersion: snap.providerPolicyVersion,
  };
}

export function createMeridianWorkerHandler(options: MeridianWorkerHandlerOptions = {}) {
  const nowProvider = options.now ?? (() => Date.now());

  return {
    async fetch(
      request: Request,
      env: MeridianWorkerEnv,
      ctx?: ExecutionContextLike,
    ): Promise<Response> {
      const startedAtMs = nowProvider();
      const url = new URL(request.url);
      const isHttps =
        url.protocol === 'https:' ||
        (request.headers.get('x-forwarded-proto') ?? '').toLowerCase().includes('https');
      const environment = (env.ENVIRONMENT ?? 'development').toLowerCase();
      const isLocalDev = environment === 'development' || environment === 'local' || environment === 'test';
      const requestId = generateCorrelationId('cfw');

      // 1. Non-API requests: serve static SPA assets with app security headers (0 DO calls)
      if (!url.pathname.startsWith('/api/')) {
        if (env.ASSETS) {
          const assetRes = await env.ASSETS.fetch(request);
          const nextHeaders = new Headers(assetRes.headers);
          for (const [k, v] of Object.entries(buildAppSecurityHeaders(isHttps))) {
            if (!nextHeaders.has(k)) nextHeaders.set(k, v);
          }
          return new Response(assetRes.body, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers: nextHeaders,
          });
        }
        return new Response('Not Found', {
          status: 404,
          headers: buildApiSecurityHeaders(isHttps),
        });
      }

      const apiHeaders = buildApiSecurityHeaders(isHttps);
      const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS, environment);
      const cors = evaluateCors(request, { allowedOrigins, allowCredentials: true, environment });
      const existingSid = extractSessionIdFromCookie(request);
      const existingAuthSid = extractAuthSessionIdFromCookie(request);
      const sid = existingSid ?? generateSessionId();
      const csrfSessionId = existingAuthSid ?? sid;
      const csrfToken = await maybeIssueCsrfHeader(csrfSessionId, env.CSRF_SIGNING_SECRET, nowProvider());

      const respondJson = (
        status: number,
        payload: unknown,
        extraHeaders?: Record<string, string>,
        auditMeta?: Partial<StructuredAuditLog>,
      ): Response => {
        const headers = new Headers({
          ...apiHeaders,
          ...cors.headers,
          'Content-Type': 'application/json; charset=utf-8',
          'X-Meridian-Request-Id': requestId,
          ...(csrfToken ? { [CSRF_HEADER_NAME]: csrfToken } : {}),
          ...(extraHeaders ?? {}),
        });
        emitSafeAuditLog(
          {
            scope: 'meridian_worker',
            requestId,
            route: url.pathname,
            method: request.method.toUpperCase(),
            status,
            durationMs: Math.max(0, nowProvider() - startedAtMs),
            ...auditMeta,
          },
          options.onAuditLog,
        );
        return new Response(JSON.stringify(payload), { status, headers });
      };

      const method = request.method.toUpperCase();
      const pathname = url.pathname;

      if (method === 'OPTIONS') {
        if (!cors.allowed) {
          return respondJson(403, { code: 'AUTH_ERROR', message: 'Origin not permitted.', retryable: false, requestId });
        }
        return new Response(null, {
          status: 204,
          headers: { ...apiHeaders, ...cors.headers, 'X-Meridian-Request-Id': requestId },
        });
      }

      if (!cors.allowed) {
        return respondJson(
          403,
          { code: 'AUTH_ERROR', message: 'Forbidden request origin.', retryable: false, requestId },
          undefined,
          { securityAction: 'rejected', errorCategory: 'cors_origin_rejected' },
        );
      }

      const initialCategory = classifyEndpointCategory(method, pathname);
      const clientIp = getTrustedClientIp(request, isLocalDev);

      // Edge PoP-local Cloudflare Rate Limiting binding (0 DO calls; sheds floods early)
      const edgeLimiter = selectEdgeRateLimiter(env, initialCategory);
      if (edgeLimiter) {
        const edgeRes = await edgeLimiter.limit({
          key: `${clientIp}:${initialCategory}`,
          delta: ENDPOINT_POLICY_REGISTRY[initialCategory].weight,
        });
        if (!edgeRes.success) {
          return respondJson(
            429,
            {
              code: 'RATE_LIMITED',
              message: 'Too many requests from this network. Please slow down briefly.',
              retryable: true,
              retryAfterMs: 15_000,
              requestId,
            },
            { 'Retry-After': '15' },
            { rateLimitDecision: 'edge_limited', securityAction: 'throttle', errorCategory: 'edge_rate_limit' },
          );
        }
      }

      // Verify CSRF & Origin BEFORE touching any Durable Object.
      // Signed payment provider webhooks (/api/billing/webhook) are server-to-server HMAC-SHA256 authenticated,
      // not browser cookie requests, so they bypass browser CSRF checks and verify Stripe-Signature instead.
      const isSignedWebhookRoute = pathname === '/api/billing/webhook' && method === 'POST';
      const isPublicRegionStatusRoute = pathname === '/api/region-status' && method === 'GET';
      if (!isSignedWebhookRoute && !isPublicRegionStatusRoute && pathname !== '/api/waitlist') {
        const csrfCheck = await verifyCsrfAndOrigin({
          request,
          sessionId: existingSid,
          authSessionId: existingAuthSid,
          allowedOrigins,
          environment,
          csrfSigningSecret: env.CSRF_SIGNING_SECRET,
          requireStrictCsrfToken: env.REQUIRE_STRICT_CSRF_TOKEN === 'true',
          nowMs: nowProvider(),
        });
        if (!csrfCheck.ok) {
          // Record abuse ONLY if caller already holds a session DO (never create a DO for cookie-less bots!)
          if (existingSid && env.SESSION_COORDINATOR) {
            const hash = await sha256Hex(existingSid);
            const stub = env.SESSION_COORDINATOR.get(env.SESSION_COORDINATOR.idFromName(hash));
            await sessionDoFetch(stub, hash, '/session/record-abuse', 'POST', { signal: 'csrf_or_origin_violation' }).catch(() => {});
          }
          return respondJson(
            403,
            { code: 'AUTH_ERROR', message: 'Forbidden request origin or missing security header.', retryable: false, requestId },
            undefined,
            { securityAction: 'rejected', errorCategory: csrfCheck.reason },
          );
        }
      }

      // Premium Backend Routes (D1 + UserSyncCoordinatorDO; zero SessionCoordinatorDO creation)
      if (isPremiumApiRoute(pathname)) {
        return handlePremiumApiRoute({
          request,
          url,
          method,
          pathname,
          env,
          category: initialCategory,
          requestId,
          nowMs: nowProvider(),
          clientIp,
          country: resolveRequestCountry(request, env),
          emailProvider: options.emailProvider,
          fetchImpl: options.fetchImpl,
          respondJson: (status, payload, extraHeaders) =>
            respondJson(status, payload, extraHeaders, { rateLimitDecision: 'allowed', securityAction: 'allow' }),
        });
      }

      if (pathname === '/api/waitlist') {
        const cookies = parseCookieHeader(request.headers.get('cookie'));
        const waitlistSid = cookies[WAITLIST_COOKIE_NAME];
        if (method === 'GET') {
          const sidForToken = waitlistSid && /^[a-f0-9]{64}$/.test(waitlistSid) ? waitlistSid : generateSessionId();
          const waitlistCsrfToken = await maybeIssueCsrfHeader(sidForToken, env.CSRF_SIGNING_SECRET, nowProvider());
          const extraHeaders: Record<string, string> = {};
          if (waitlistSid !== sidForToken) {
            extraHeaders['Set-Cookie'] =
              `${WAITLIST_COOKIE_NAME}=${sidForToken}; Path=/api/waitlist; HttpOnly; Max-Age=86400; SameSite=Lax${isHttps ? '; Secure' : ''}`;
          }
          if (waitlistCsrfToken) extraHeaders[CSRF_HEADER_NAME] = waitlistCsrfToken;
          return respondJson(
            200,
            { enabled: Boolean(env.MERIDIAN_DB && env.TURNSTILE_ENABLED === 'true' && env.TURNSTILE_SECRET_KEY) },
            extraHeaders,
          );
        }
        if (method !== 'POST') {
          return respondJson(405, { code: 'METHOD_NOT_ALLOWED', message: 'Use POST to join the waitlist.', retryable: false, requestId });
        }
        if (!waitlistSid || !/^[a-f0-9]{64}$/.test(waitlistSid)) {
          return respondJson(403, { code: 'AUTH_ERROR', message: 'Waitlist security token is missing.', retryable: false, requestId });
        }
        const csrfCheck = await verifyCsrfAndOrigin({
          request,
          sessionId: waitlistSid,
          allowedOrigins,
          environment,
          csrfSigningSecret: env.CSRF_SIGNING_SECRET,
          requireStrictCsrfToken: true,
          nowMs: nowProvider(),
        });
        if (!csrfCheck.ok) {
          return respondJson(403, { code: 'AUTH_ERROR', message: 'Forbidden request origin or missing security header.', retryable: false, requestId });
        }
        if (!env.MERIDIAN_DB || env.TURNSTILE_ENABLED !== 'true' || !env.TURNSTILE_SECRET_KEY) {
          return respondJson(503, { code: 'WAITLIST_UNAVAILABLE', message: 'Waitlist sign-up is temporarily unavailable.', retryable: true, requestId });
        }

        const bodyRes = await readBoundedJsonBody(request, 4 * 1024);
        if (!bodyRes.ok) {
          return respondJson(bodyRes.status, { code: bodyRes.code, message: bodyRes.message, retryable: false, requestId });
        }
        const waitlistBody =
          bodyRes.data && typeof bodyRes.data === 'object' && !Array.isArray(bodyRes.data)
            ? (bodyRes.data as Record<string, unknown>)
            : {};
        const email = normalizeWaitlistEmail(waitlistBody.email);
        if (!email) {
          return respondJson(400, { code: 'INVALID_INPUT', message: 'Enter a valid email address.', retryable: false, requestId });
        }

        const turnstileToken =
          request.headers.get(TURNSTILE_HEADER_NAME) ??
          (typeof waitlistBody.turnstileToken === 'string' ? waitlistBody.turnstileToken : undefined);
        const turnstile = await verifyTurnstileToken({
          token: turnstileToken,
          secretKey: env.TURNSTILE_SECRET_KEY,
          remoteIp: clientIp,
          expectedHostname: env.TURNSTILE_EXPECTED_HOSTNAME || url.hostname,
          expectedAction: 'waitlist',
          failMode: 'closed',
          nowMs: nowProvider(),
          fetchImpl: options.fetchImpl,
        });
        if (!turnstile.ok) {
          return respondJson(403, {
            code: 'TURNSTILE_REQUIRED',
            message: 'Verification challenge failed or expired. Please try again.',
            retryable: true,
            requestId,
          });
        }

        await env.MERIDIAN_DB.prepare(
          'INSERT OR IGNORE INTO waitlist (email, created_at) VALUES (?, ?)',
        )
          .bind(email, new Date(nowProvider()).toISOString())
          .run();
        return respondJson(200, { accepted: true });
      }

      const knownRoute =
        (pathname === '/api/ai/health' && method === 'GET') ||
        (pathname === '/api/ai/eligibility' && method === 'POST') ||
        (pathname === '/api/ai/config' && (method === 'GET' || method === 'POST')) ||
        (pathname === '/api/ai/config/key' && method === 'DELETE') ||
        (pathname === '/api/ai/session/revoke' && method === 'POST') ||
        (pathname === '/api/ai/custom/models' && method === 'POST') ||
        (pathname === '/api/ai/test' && method === 'POST') ||
        (pathname === '/api/ai/quota' && method === 'GET') ||
        (pathname === '/api/ai/decision' && method === 'POST') ||
        (pathname === '/api/ai/generate' && method === 'POST') ||
        (pathname === '/api/ai/chat/stream' && method === 'POST');

      if (!knownRoute) {
        // Zero-DO rejection for cookie-less bot scans (eliminates DO-creation amplification!)
        if (existingSid && env.SESSION_COORDINATOR) {
          const hash = await sha256Hex(existingSid);
          const stub = env.SESSION_COORDINATOR.get(env.SESSION_COORDINATOR.idFromName(hash));
          await sessionDoFetch(stub, hash, '/session/record-abuse', 'POST', { signal: 'unknown_route_enumeration' }).catch(() => {});
        }

        return respondJson(
          404,
          { code: 'INVALID_INPUT', message: 'API endpoint not found.', retryable: false, requestId },
          undefined,
          { securityAction: 'rejected', errorCategory: 'unknown_route' },
        );
      }

      const setCookieHeaders: Record<string, string> = !existingSid
        ? { 'Set-Cookie': buildSessionCookieHeader(sid, request) }
        : {};

      // ZERO-DO FAST PATH for cookie-less read-only GET /api/ai/health & GET /api/ai/config
      if (!existingSid && method === 'GET' && (pathname === '/api/ai/health' || pathname === '/api/ai/config')) {
        const snap = buildDefaultAnonymousSnapshot(env);
        return respondJson(
          200,
          pathname === '/api/ai/health' ? formatHealthPayload(snap) : snap,
          setCookieHeaders,
          { provider: snap.provider, rateLimitDecision: 'allowed', securityAction: 'allow' },
        );
      }

      if (!env.SESSION_COORDINATOR || !env.GLOBAL_QUOTA_COORDINATOR) {
        return respondJson(500, {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Server coordination bindings are not configured.',
          retryable: true,
          requestId,
        });
      }

      const sessionHash = await sha256Hex(sid);
      const sessionStub = env.SESSION_COORDINATOR.get(env.SESSION_COORDINATOR.idFromName(sessionHash));

      // SINGLE-RPC READ-ONLY PATH for authenticated GET /api/ai/health & GET /api/ai/config (0 SQLite writes!)
      if (method === 'GET' && (pathname === '/api/ai/health' || pathname === '/api/ai/config')) {
        const { data } = await sessionDoFetch<{ snapshot: AIConfigSnapshot; revoked: boolean }>(
          sessionStub,
          sessionHash,
          '/session/snapshot',
          'GET',
        );
        return respondJson(
          200,
          pathname === '/api/ai/health' ? formatHealthPayload(data.snapshot) : data.snapshot,
          setCookieHeaders,
          { provider: data.snapshot.provider, rateLimitDecision: 'allowed', securityAction: 'allow' },
        );
      }

      // Parse & bound JSON body for mutating endpoints BEFORE touching DOs
      let rawBody: unknown = {};
      if (method === 'POST' || (method === 'DELETE' && request.headers.get('content-type')?.includes('application/json'))) {
        const bodyRes = await readBoundedJsonBody(request, ENDPOINT_POLICY_REGISTRY[initialCategory].maxBodyBytes);
        if (!bodyRes.ok) {
          if (existingSid) {
            await sessionDoFetch(sessionStub, sessionHash, '/session/record-abuse', 'POST', {
              signal: bodyRes.code === 'PAYLOAD_TOO_LARGE' ? 'oversized_payload' : 'invalid_request',
            }).catch(() => {});
          }
          return respondJson(
            bodyRes.status,
            { code: bodyRes.code, message: bodyRes.message, retryable: false, requestId },
            setCookieHeaders,
            { securityAction: 'rejected', errorCategory: bodyRes.code.toLowerCase() },
          );
        }
        rawBody = bodyRes.data;
      }

      const bodyObj = (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const category = classifyEndpointCategory(
        method,
        pathname,
        typeof bodyObj.capabilityId === 'string' ? bodyObj.capabilityId : undefined,
        Boolean(bodyObj.routedViaFallback),
      );
      const policy = ENDPOINT_POLICY_REGISTRY[category];

      // Server-side Turnstile verification when required or token supplied
      let turnstilePassed = false;
      let degradedTurnstileMode = false;
      const suppliedTurnstileToken =
        request.headers.get(TURNSTILE_HEADER_NAME) ??
        (typeof bodyObj.turnstileToken === 'string' ? bodyObj.turnstileToken : undefined);

      if (env.TURNSTILE_ENABLED === 'true' && (policy.turnstilePolicy === 'required' || suppliedTurnstileToken)) {
        const tsResult = await verifyTurnstileToken({
          token: suppliedTurnstileToken,
          secretKey: env.TURNSTILE_SECRET_KEY,
          remoteIp: clientIp,
          expectedHostname: env.TURNSTILE_EXPECTED_HOSTNAME || url.hostname,
          expectedAction: policy.turnstileAction,
          failMode: (env.TURNSTILE_FAIL_MODE as TurnstileFailMode) || 'closed',
          nowMs: nowProvider(),
          fetchImpl: options.fetchImpl,
          checkAndMarkReplay: async (tokenHash) => {
            const { data } = await sessionDoFetch<{ replayed: boolean }>(
              sessionStub,
              sessionHash,
              '/session/turnstile-replay',
              'POST',
              { tokenHash },
            );
            return data;
          },
        });

        if (!tsResult.ok) {
          await sessionDoFetch(sessionStub, sessionHash, '/session/record-abuse', 'POST', {
            signal: tsResult.reason === 'replayed_token' ? 'turnstile_replay' : 'turnstile_failure',
          }).catch(() => {});
          return respondJson(
            403,
            {
              code: 'TURNSTILE_REQUIRED',
              message:
                tsResult.reason === 'missing_token'
                  ? 'Human verification is required before completing this action.'
                  : 'Verification challenge failed or expired. Please complete the challenge again.',
              retryable: true,
              requestId,
            },
            setCookieHeaders,
            { securityAction: 'require_turnstile', errorCategory: tsResult.reason },
          );
        }
        turnstilePassed = true;
        degradedTurnstileMode = Boolean(tsResult.degradedBypass);
      }

      const needsCredentials =
        pathname === '/api/ai/quota' ||
        pathname === '/api/ai/custom/models' ||
        pathname === '/api/ai/test' ||
        pathname === '/api/ai/decision' ||
        pathname === '/api/ai/generate' ||
        pathname === '/api/ai/chat/stream';

      const idempotencyKey =
        pathname === '/api/ai/generate'
          ? request.headers.get(IDEMPOTENCY_HEADER_NAME)?.trim() ||
            (typeof bodyObj.idempotencyKey === 'string' ? bodyObj.idempotencyKey.trim() : undefined)
          : undefined;
      const idempotencyPayloadHash = idempotencyKey
        ? await sha256Hex(
            JSON.stringify({
              sessionHash,
              category,
              capabilityId: bodyObj.capabilityId ?? 'short_summary',
              prompt: bodyObj.prompt ?? '',
              systemInstruction: bodyObj.systemInstruction ?? '',
              jsonMode: Boolean(bodyObj.jsonMode),
              selectedModel: bodyObj.selectedModel ?? null,
            }),
          )
        : undefined;

      // SINGLE BATCHED DO RPC: admission + idempotency lookup + credential decryption
      const beginRes = await sessionDoFetch<BeginRequestResponse>(
        sessionStub,
        sessionHash,
        '/session/begin-request',
        'POST',
        {
          category,
          isFallbackRetry: Boolean(bodyObj.routedViaFallback),
          isCalibrationTurn:
            pathname === '/api/ai/chat/stream' && bodyObj.capabilityId === 'onboarding_calibration_chat',
          isEligibilityExemptRoute:
            (pathname === '/api/ai/config/key' && method === 'DELETE') ||
            (pathname === '/api/ai/session/revoke' && method === 'POST'),
          turnstilePassed,
          degradedTurnstileMode,
          includeCredentials: needsCredentials,
          idempotencyKey,
          idempotencyPayloadHash,
        },
      );
      const begin = beginRes.data;

      if (!begin.allowed) {
        const extra: Record<string, string> = { ...setCookieHeaders };
        if (begin.retryAfterMs) {
          extra['Retry-After'] = String(Math.max(1, Math.ceil(begin.retryAfterMs / 1000)));
        }
        if (begin.securityAction === 'revoke') {
          extra['Set-Cookie'] = buildClearSessionCookieHeader(request);
        }
        const isRetryable =
          begin.securityAction !== 'revoke' && begin.code !== 'IDEMPOTENCY_PAYLOAD_MISMATCH';
        return respondJson(
          begin.status ?? 429,
          {
            code: begin.code ?? 'RATE_LIMITED',
            message: begin.message ?? 'Request blocked by security policy.',
            retryable: isRetryable,
            ...(begin.retryAfterMs ? { retryAfterMs: begin.retryAfterMs } : {}),
            requestId,
          },
          extra,
          {
            rateLimitDecision: begin.rateLimitDecision,
            securityAction: begin.securityAction,
            errorCategory: begin.code?.toLowerCase(),
          },
        );
      }

      // Immediate idempotency cache hit (1 DO RPC total, 0 upstream calls!)
      if (begin.idempotencyHit) {
        return respondJson(begin.idempotencyHit.status, begin.idempotencyHit.body, setCookieHeaders, {
          rateLimitDecision: 'allowed',
          securityAction: begin.securityAction,
        });
      }

      let pendingFinish: {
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
      } = {
        leaseId: begin.leaseId,
        ...(idempotencyKey ? { clearInFlightIdempotencyKey: idempotencyKey } : {}),
      };

      const flushFinish = async () => {
        if (
          !pendingFinish.leaseId &&
          !pendingFinish.idempotencyStore &&
          !pendingFinish.clearInFlightIdempotencyKey &&
          !pendingFinish.abuseSignal
        ) {
          return;
        }
        const payload = pendingFinish;
        pendingFinish = {};
        await sessionDoFetch(sessionStub, sessionHash, '/session/finish-request', 'POST', payload).catch(() => {});
      };

      // Route BYOK user-key Gemini quotas inside SessionCoordinatorDO (0 Global DO RPCs!),
      // and shared server-default key / custom host limits through GlobalQuotaCoordinatorDO.
      const resolveQuotaStub = (credentials: ResolvedSessionCredentials): DurableObjectStubLike => {
        if (credentials.provider === 'gemini' && credentials.hasUserGeminiKey) {
          return sessionStub;
        }
        const shardName = credentials.provider === 'custom' ? 'custom:global' : 'gemini:server-default';
        return env.GLOBAL_QUOTA_COORDINATOR!.get(env.GLOBAL_QUOTA_COORDINATOR!.idFromName(shardName));
      };

      const operatorApprovedProviders = (env.OPERATOR_APPROVED_PROVIDERS ?? '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .includes('gemini')
        ? { gemini: true }
        : {};

      const evaluateProviderGate = (
        creds: ResolvedSessionCredentials,
        provider: AIProviderType,
        customBaseUrl?: string,
      ): CombinedEligibilityDecision => {
        const effectiveBaseUrl = customBaseUrl?.trim() || creds.customBaseUrl;
        const providerKey = getThirdPartyProviderKey({
          provider,
          customBaseUrl: effectiveBaseUrl,
        });
        return evaluateCombinedEligibility({
          feature: 'ai_server_proxy',
          provider: {
            providerId: provider,
            providerKey,
            declaration: resolveProviderEligibilityDeclaration(
              creds.providerEligibilityDeclarations,
              providerKey,
            ),
          },
          options: { operatorApprovedProviders },
        });
      };

      const rejectIneligibleProvider = (decision: CombinedEligibilityDecision, provider: AIProviderType) =>
        respondJson(
          403,
          {
            code: decision.primaryErrorCode ?? 'PROVIDER_POLICY_UNKNOWN',
            status: decision.status,
            reasonCodes: decision.reasonCodes,
            applicablePolicyVersions: decision.applicablePolicyVersions,
            message: decision.message,
            retryable: false,
            requestId,
          },
          setCookieHeaders,
          {
            provider,
            securityAction: 'rejected',
            errorCategory: (decision.primaryErrorCode ?? 'eligibility_rejected').toLowerCase(),
          },
        );

      try {
        // POST /api/ai/eligibility — provider-scoped declaration only
        if (pathname === '/api/ai/eligibility' && method === 'POST') {
          const rawDeclaration =
            bodyObj.providerDeclaration !== undefined
              ? bodyObj.providerDeclaration
              : bodyObj.customProviderDeclaration;
          if (rawDeclaration === undefined) {
            return respondJson(
              400,
              {
                code: 'PROVIDER_POLICY_UNKNOWN',
                message: 'Provide a valid provider eligibility declaration.',
                requiredPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
                retryable: false,
                requestId,
              },
              setCookieHeaders,
              { securityAction: 'rejected', errorCategory: 'provider_policy_unknown' },
            );
          }

          const sanitizedDeclaration = sanitizeProviderEligibilityDeclaration(rawDeclaration);
          if (!sanitizedDeclaration) {
            return respondJson(
              400,
              {
                code: 'PROVIDER_POLICY_UNKNOWN',
                message: 'Provider eligibility declaration is incomplete or outdated.',
                requiredPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
                retryable: false,
                requestId,
              },
              setCookieHeaders,
              { securityAction: 'rejected', errorCategory: 'provider_policy_unknown' },
            );
          }

          const { data } = await sessionDoFetch<{
            snapshot: AIConfigSnapshot;
          }>(sessionStub, sessionHash, '/session/eligibility', 'POST', {
            providerDeclaration: sanitizedDeclaration,
          });

          return respondJson(
            200,
            {
              ok: true,
              providerEligibilityStatus: data.snapshot.providerEligibilityStatus,
              providerAllowed: data.snapshot.providerEligibilityStatus === 'eligible',
              providerPolicyVersion: PROVIDER_ELIGIBILITY_POLICY_VERSION,
              snapshot: data.snapshot,
            },
            setCookieHeaders,
            { rateLimitDecision: 'allowed', securityAction: begin.securityAction },
          );
        }

        // POST /api/ai/config
        if (pathname === '/api/ai/config' && method === 'POST') {
          const parsed = SaveConfigRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            pendingFinish.abuseSignal = 'invalid_request';
            return respondJson(
              400,
              { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid configuration payload.', retryable: false, requestId },
              setCookieHeaders,
              { securityAction: 'rejected', errorCategory: 'schema_validation' },
            );
          }
          const input = parsed.data;
          const patch: Record<string, unknown> = {};
          if (input.provider) patch.provider = input.provider;
          if (input.geminiApiKey !== undefined) {
            const check = validateGeminiApiKeyFormat(input.geminiApiKey);
            if (!check.valid) {
              return respondJson(400, { code: 'INVALID_INPUT', message: check.error, retryable: false, requestId }, setCookieHeaders);
            }
            patch.geminiApiKey = check.normalizedKey;
          }
          if (input.customBaseUrl !== undefined) {
            const trimmed = input.customBaseUrl.trim();
            if (trimmed.length > 0) {
              const allowedHosts = (env.CUSTOM_PROVIDER_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean);
              const syntax = validateCustomProviderUrlSyntax(trimmed, { allowedHosts });
              if (!syntax.valid || !syntax.normalizedBaseUrl) {
                pendingFinish.abuseSignal = 'ssrf_attempt';
                return respondJson(
                  400,
                  { code: 'INVALID_ENDPOINT', message: syntax.error ?? 'Invalid custom provider Base URL.', retryable: false, requestId },
                  setCookieHeaders,
                  { securityAction: 'rejected', errorCategory: 'ssrf_blocked' },
                );
              }
              patch.customBaseUrl = syntax.normalizedBaseUrl;
            } else {
              patch.customBaseUrl = '';
            }
          }
          if (input.customApiKey !== undefined && input.customApiKey.trim().length > 0) {
            patch.customApiKey = input.customApiKey.trim();
          }
          if (input.customModel !== undefined) patch.customModel = input.customModel.trim();

          const { data } = await sessionDoFetch<{ snapshot: AIConfigSnapshot }>(
            sessionStub,
            sessionHash,
            '/session/update',
            'POST',
            patch,
          );
          return respondJson(200, data.snapshot, setCookieHeaders, {
            provider: data.snapshot.provider,
            rateLimitDecision: 'allowed',
            securityAction: begin.securityAction,
          });
        }

        // DELETE /api/ai/config/key
        if (pathname === '/api/ai/config/key' && method === 'DELETE') {
          const providerInput = (bodyObj.provider as string | undefined) ?? url.searchParams.get('provider') ?? undefined;
          const parsed = DeleteKeyRequestSchema.safeParse({ provider: providerInput });
          if (!parsed.success) {
            return respondJson(400, { code: 'INVALID_INPUT', message: 'Provider must be "gemini" or "custom".', retryable: false, requestId }, setCookieHeaders);
          }
          const { data } = await sessionDoFetch<{ snapshot: AIConfigSnapshot }>(
            sessionStub,
            sessionHash,
            '/session/clear-key',
            'POST',
            { provider: parsed.data.provider },
          );
          return respondJson(200, data.snapshot, setCookieHeaders, { provider: parsed.data.provider });
        }

        // POST /api/ai/session/revoke
        if (pathname === '/api/ai/session/revoke' && method === 'POST') {
          pendingFinish = {};
          await sessionDoFetch(sessionStub, sessionHash, '/session/revoke', 'POST');
          return respondJson(
            200,
            { revoked: true, requestId },
            { ...setCookieHeaders, 'Set-Cookie': buildClearSessionCookieHeader(request) },
            { securityAction: 'revoke' },
          );
        }

        const credentials = begin.credentials!;
        const quotaStub = resolveQuotaStub(credentials);
        const gateway = new WorkerAIGateway({
          env,
          quotaStub,
          fetchImpl: options.fetchImpl,
          timeouts: options.timeouts,
        });

        // GET /api/ai/quota
        if (pathname === '/api/ai/quota' && method === 'GET') {
          const snapRes = await quotaStub.fetch(
            `https://quota.internal/quota/snapshot?provider=${credentials.provider}`,
            { method: 'GET' },
          );
          return respondJson(200, await snapRes.json(), setCookieHeaders, { provider: credentials.provider });
        }

        // POST /api/ai/custom/models
        if (pathname === '/api/ai/custom/models' && method === 'POST') {
          const parsed = CustomModelsRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            pendingFinish.abuseSignal = 'invalid_request';
            return respondJson(400, { code: 'INVALID_INPUT', message: 'Invalid request body.', retryable: false, requestId }, setCookieHeaders);
          }
          const baseUrl = parsed.data.baseUrl?.trim() || credentials.customBaseUrl;
          const apiKey = parsed.data.apiKey?.trim() || credentials.customApiKey;
          if (!baseUrl) {
            return respondJson(400, { code: 'INVALID_ENDPOINT', message: 'Enter a valid HTTPS Base URL before fetching models.', retryable: false, requestId }, setCookieHeaders);
          }
          const customEligibility = evaluateProviderGate(credentials, 'custom', baseUrl);
          if (!customEligibility.allowed) {
            return rejectIneligibleProvider(customEligibility, 'custom');
          }
          try {
            const discovery = await gateway.discoverCustomModels(baseUrl, apiKey);
            const syntax = validateCustomProviderUrlSyntax(baseUrl);
            await sessionDoFetch(sessionStub, sessionHash, '/session/update', 'POST', {
              customBaseUrl: syntax.normalizedBaseUrl ?? credentials.customBaseUrl,
              ...(parsed.data.apiKey?.trim() ? { customApiKey: parsed.data.apiKey.trim() } : {}),
              discoveredModels: discovery.models,
            });
            return respondJson(200, discovery, setCookieHeaders, { provider: 'custom' });
          } catch (err) {
            const norm = normalizeWorkerProviderError(err, 'custom', [apiKey, credentials.customApiKey]);
            if (norm.code === 'INVALID_ENDPOINT') pendingFinish.abuseSignal = 'ssrf_attempt';
            else if (norm.code === 'AUTH_ERROR') pendingFinish.abuseSignal = 'provider_auth_failure';
            return respondJson(norm.status, { ...norm, requestId }, setCookieHeaders, {
              provider: 'custom',
              errorCategory: norm.code.toLowerCase(),
              upstreamStatus: norm.upstreamStatus,
            });
          }
        }

        // POST /api/ai/test
        if (pathname === '/api/ai/test' && method === 'POST') {
          const parsed = TestConnectionRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            pendingFinish.abuseSignal = 'invalid_request';
            return respondJson(400, { code: 'INVALID_INPUT', message: 'Invalid connection test payload.', retryable: false, requestId }, setCookieHeaders);
          }
          const provider: AIProviderType = parsed.data.provider ?? credentials.provider;
          const testEligibility = evaluateProviderGate(
            credentials,
            provider,
            provider === 'custom' ? parsed.data.customBaseUrl : undefined,
          );
          if (!testEligibility.allowed) {
            return rejectIneligibleProvider(testEligibility, provider);
          }
          if (provider === 'custom') {
            const baseUrl = parsed.data.customBaseUrl?.trim() || credentials.customBaseUrl;
            const apiKey = parsed.data.customApiKey?.trim() || credentials.customApiKey;
            const model = parsed.data.customModel?.trim() || credentials.customModel;
            const result = await gateway.testCustomConnection(baseUrl, apiKey, model);
            if (!result.connected && result.status === 'auth_error') pendingFinish.abuseSignal = 'provider_auth_failure';
            return respondJson(200, result, setCookieHeaders, { provider: 'custom', model: result.model });
          }

          let effectiveKey = credentials.geminiApiKey;
          let submittedKey: string | null = null;
          if (parsed.data.geminiApiKey !== undefined) {
            const check = validateGeminiApiKeyFormat(parsed.data.geminiApiKey);
            if (!check.valid) {
              return respondJson(400, { code: 'INVALID_INPUT', message: check.error, retryable: false, requestId }, setCookieHeaders);
            }
            submittedKey = check.normalizedKey;
            effectiveKey = submittedKey;
          }
          const result = await gateway.testGeminiConnection(effectiveKey);
          if (result.connected) {
            if (submittedKey) {
              await sessionDoFetch(sessionStub, sessionHash, '/session/update', 'POST', { provider: 'gemini', geminiApiKey: submittedKey });
            } else if (credentials.provider !== 'gemini') {
              await sessionDoFetch(sessionStub, sessionHash, '/session/update', 'POST', { provider: 'gemini' });
            }
          } else if (result.status === 'auth_error') {
            pendingFinish.abuseSignal = 'provider_auth_failure';
          }
          return respondJson(200, result, setCookieHeaders, { provider: 'gemini', model: result.model });
        }

        // POST /api/ai/decision
        if (pathname === '/api/ai/decision' && method === 'POST') {
          const parsed = DecisionRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            pendingFinish.abuseSignal = 'invalid_request';
            return respondJson(400, { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid decision payload.', retryable: false, requestId }, setCookieHeaders);
          }
          const decisionEligibility = evaluateProviderGate(credentials, credentials.provider);
          if (!decisionEligibility.allowed) {
            return rejectIneligibleProvider(decisionEligibility, credentials.provider);
          }
          try {
            const result = await gateway.classifyCoachTurn({
              credentials,
              request: {
                currentMessage: parsed.data.currentMessage,
                compactHistory: parsed.data.compactHistory ?? [],
                contextOverview: {
                  hasGoals: Boolean(parsed.data.contextOverview?.hasGoals),
                  hasHabits: Boolean(parsed.data.contextOverview?.hasHabits),
                  hasTasks: Boolean(parsed.data.contextOverview?.hasTasks),
                  hasReflections: Boolean(parsed.data.contextOverview?.hasReflections),
                  hasWorkouts: Boolean(parsed.data.contextOverview?.hasWorkouts),
                  hasNutrition: Boolean(parsed.data.contextOverview?.hasNutrition),
                  focusAreas: parsed.data.contextOverview?.focusAreas ?? [],
                },
                hasAttachment: Boolean(parsed.data.hasAttachment),
              },
            });
            return respondJson(200, result, setCookieHeaders, { provider: credentials.provider, model: result.modelId });
          } catch (err) {
            const norm = normalizeWorkerProviderError(err, credentials.provider, [credentials.geminiApiKey, credentials.customApiKey]);
            return respondJson(norm.status, { ...norm, requestId }, setCookieHeaders, {
              provider: credentials.provider,
              errorCategory: norm.code.toLowerCase(),
              upstreamStatus: norm.upstreamStatus,
            });
          }
        }

        // POST /api/ai/generate
        if (pathname === '/api/ai/generate' && method === 'POST') {
          const parsed = GenerateRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            pendingFinish.abuseSignal = 'invalid_request';
            return respondJson(
              400,
              { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid generation request.', retryable: false, errorOrigin: 'meridian_server', requestId },
              setCookieHeaders,
              { securityAction: 'rejected', errorCategory: 'schema_validation' },
            );
          }

          const input = parsed.data;
          const capabilityId: AICapabilityId = input.capabilityId ?? 'short_summary';
          const generateEligibility = evaluateProviderGate(credentials, credentials.provider);
          if (!generateEligibility.allowed) {
            return rejectIneligibleProvider(generateEligibility, credentials.provider);
          }

          try {
            const response = await gateway.generate({
              credentials,
              capabilityId,
              systemInstruction: input.systemInstruction ?? '',
              prompt: input.prompt,
              jsonMode: Boolean(input.jsonMode),
              image: input.image,
              requestedModel: input.selectedModel ?? undefined,
              routedViaFallback: Boolean(input.routedViaFallback),
              signal: request.signal,
            });

            if (input.validateStructuredOutput && input.jsonMode) {
              if (capabilityId === 'onboarding_calibration_synthesis') {
                const check = validateCalibrationPlanServerSide(response.text);
                if (!check.valid) {
                  return respondJson(
                    502,
                    { code: 'INVALID_RESPONSE', message: `Generated calibration plan failed server validation: ${check.issues[0]}`, retryable: true, errorOrigin: 'meridian_server', requestId },
                    setCookieHeaders,
                    { provider: credentials.provider, model: response.model, capabilityId, errorCategory: 'invalid_plan_output' },
                  );
                }
              } else if (capabilityId === 'daily_plan_generator') {
                const check = validateDailyPlanOutputServerSide(response.text);
                if (!check.valid) {
                  return respondJson(
                    502,
                    { code: 'INVALID_RESPONSE', message: `Generated daily plan failed server validation: ${check.issues[0]}`, retryable: true, errorOrigin: 'meridian_server', requestId },
                    setCookieHeaders,
                    { provider: credentials.provider, model: response.model, capabilityId, errorCategory: 'invalid_plan_output' },
                  );
                }
              }
            }

            if (idempotencyKey) {
              pendingFinish.idempotencyStore = {
                key: idempotencyKey,
                status: 200,
                body: response,
                operation: category,
                payloadHash: idempotencyPayloadHash,
              };
              delete pendingFinish.clearInFlightIdempotencyKey;
            }

            return respondJson(200, response, setCookieHeaders, {
              provider: credentials.provider,
              model: response.model,
              capabilityId,
              rateLimitDecision: 'allowed',
              securityAction: begin.securityAction,
              retryCount: (input.attemptNumber ?? 1) - 1,
            });
          } catch (err) {
            const norm = normalizeWorkerProviderError(err, credentials.provider, [credentials.geminiApiKey, credentials.customApiKey]);
            if (norm.code === 'AUTH_ERROR') pendingFinish.abuseSignal = 'provider_auth_failure';
            const extra: Record<string, string> = { ...setCookieHeaders };
            if (norm.retryAfterMs) extra['Retry-After'] = String(Math.max(1, Math.ceil(norm.retryAfterMs / 1000)));
            return respondJson(norm.status, { ...norm, requestId }, extra, {
              provider: credentials.provider,
              model: input.selectedModel ?? undefined,
              capabilityId,
              errorCategory: norm.code.toLowerCase(),
              upstreamStatus: norm.upstreamStatus,
              cancelled: norm.code === 'CANCELLED',
            });
          }
        }

        // POST /api/ai/chat/stream
        if (pathname === '/api/ai/chat/stream' && method === 'POST') {
          const parsed = ChatStreamRequestSchema.safeParse(rawBody);
          if (!parsed.success) {
            pendingFinish.abuseSignal = 'invalid_request';
            return respondJson(
              400,
              { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid stream request.', retryable: false, requestId },
              setCookieHeaders,
              { securityAction: 'rejected', errorCategory: 'schema_validation' },
            );
          }

          const input = parsed.data;
          const capabilityId: AICapabilityId = input.capabilityId ?? 'personal_coach_chat';
          const streamEligibility = evaluateProviderGate(credentials, credentials.provider);
          if (!streamEligibility.allowed) {
            return rejectIneligibleProvider(streamEligibility, credentials.provider);
          }
          const streamAbortController = new AbortController();
          const onReqAbort = () => streamAbortController.abort();
          request.signal.addEventListener('abort', onReqAbort, { once: true });

          const encoder = new TextEncoder();
          const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
          const writer = writable.getWriter();

          const writeSse = async (payload: Record<string, unknown>) => {
            if (streamAbortController.signal.aborted) return;
            try {
              await writer.write(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
            } catch {
              streamAbortController.abort();
            }
          };

          const streamLeaseId = pendingFinish.leaseId;
          pendingFinish = {};

          const streamTask = (async () => {
            let finalStatus = 200;
            let finalModel = input.selectedModel ?? undefined;
            let errorCategory: string | undefined;
            try {
              const result = await gateway.streamChat({
                credentials,
                capabilityId,
                systemInstruction: input.systemInstruction ?? '',
                messages: input.messages,
                jsonMode: Boolean(input.jsonMode),
                requestedModel: input.selectedModel ?? undefined,
                routedViaFallback: Boolean(input.routedViaFallback),
                signal: streamAbortController.signal,
                onDelta: (delta) => {
                  void writeSse({ type: 'delta', text: delta });
                },
              });
              finalModel = result.model;
              await writeSse({
                type: 'done',
                model: result.model,
                provider: result.provider,
                routedViaFallback: result.routedViaFallback,
                usage: result.usage,
              });
            } catch (err) {
              const norm = normalizeWorkerProviderError(err, credentials.provider, [credentials.geminiApiKey, credentials.customApiKey]);
              finalStatus = norm.status;
              errorCategory = norm.code.toLowerCase();
              if (!streamAbortController.signal.aborted) {
                await writeSse({ type: 'error', requestId, ...norm });
              }
            } finally {
              request.signal.removeEventListener('abort', onReqAbort);
              await writer.close().catch(() => {});
              if (streamLeaseId) {
                await sessionDoFetch(sessionStub, sessionHash, '/session/finish-request', 'POST', {
                  leaseId: streamLeaseId,
                }).catch(() => {});
              }
              emitSafeAuditLog(
                {
                  scope: 'meridian_worker',
                  requestId,
                  route: pathname,
                  method: 'POST',
                  status: finalStatus,
                  durationMs: Math.max(0, nowProvider() - startedAtMs),
                  provider: credentials.provider,
                  model: finalModel,
                  capabilityId,
                  rateLimitDecision: 'allowed',
                  securityAction: begin.securityAction,
                  errorCategory,
                  cancelled: streamAbortController.signal.aborted,
                },
                options.onAuditLog,
              );
            }
          })();

          if (ctx?.waitUntil) ctx.waitUntil(streamTask);

          return new Response(readable, {
            status: 200,
            headers: {
              ...apiHeaders,
              ...cors.headers,
              ...setCookieHeaders,
              ...(csrfToken ? { [CSRF_HEADER_NAME]: csrfToken } : {}),
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache, no-store, no-transform, private',
              'X-Accel-Buffering': 'no',
              'X-Meridian-Request-Id': requestId,
            },
          });
        }

        return respondJson(404, { code: 'INVALID_INPUT', message: 'Not found.', retryable: false, requestId }, setCookieHeaders);
      } finally {
        await flushFinish();
      }
    },
    async scheduled(
      controller: { cron?: string; scheduledTime?: number },
      env: MeridianWorkerEnv,
      ctx?: ExecutionContextLike,
    ): Promise<void> {
      const startedAtMs = nowProvider();
      const runCleanup = async () => {
        if (!env.MERIDIAN_DB) return;
        const nowMs = controller?.scheduledTime ?? nowProvider();
        const [rateLimits, lifecycleEvents, deletedTombstones, screeningRetry] = await Promise.all([
          pruneExpiredAuthRateLimits({ db: env.MERIDIAN_DB, nowMs, force: true }),
          pruneExpiredAccountLifecycleEvents({ db: env.MERIDIAN_DB, nowMs, force: true }),
          pruneDeletedAccountTombstones({ db: env.MERIDIAN_DB, nowMs, force: true }),
          retryPendingCommunityScreening({ db: env.MERIDIAN_DB, env, nowMs }).catch(() => null),
        ]);
        void screeningRetry;
        emitSafeAuditLog(
          {
            scope: 'meridian_worker',
            requestId: generateCorrelationId('cron'),
            route: `/__scheduled/${controller?.cron ?? 'manual'}`,
            method: 'SCHEDULED',
            status: 200,
            durationMs: Math.max(0, nowProvider() - startedAtMs),
            securityAction: 'allow',
            errorCategory: `pruned_rl:${rateLimits.deletedCount}_evt:${lifecycleEvents.deletedCount}_acct:${deletedTombstones.deletedCount}`,
          },
          options.onAuditLog,
        );
      };

      if (ctx?.waitUntil) {
        ctx.waitUntil(runCleanup());
      } else {
        await runCleanup();
      }
    },
  };
}

const defaultWorkerHandler = createMeridianWorkerHandler();
export default defaultWorkerHandler;
