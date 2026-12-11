import { checkJsonNestingDepth } from './requestSchemas';
import { createCsrfToken, verifyCsrfToken } from './cryptoUtils';
import { RESOURCE_COST_LIMITS } from './policyRegistry';

export const SESSION_COOKIE_NAME = 'meridian_ai_sid';
export const CSRF_HEADER_NAME = 'x-meridian-csrf-token';
export const AI_REQUEST_HEADER_NAME = 'x-meridian-ai-request';
export const TURNSTILE_HEADER_NAME = 'x-meridian-turnstile-token';
export const IDEMPOTENCY_HEADER_NAME = 'idempotency-key';
export const AUTH_SESSION_COOKIE_NAME = 'meridian_auth_sid';

const CSRF_TOKEN_TTL_MS = 15 * 60 * 1000;
const SINGLE_DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MULTI_LABEL_DOMAIN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export interface CorsConfig {
  allowedOrigins: readonly string[];
  allowCredentials: boolean;
  environment?: string;
}

/**
 * Validates whether a pattern is an explicit single-label HTTPS wildcard origin,
 * e.g. `https://*.vossan-ai.pages.dev`.
 */
export function isValidPreviewWildcardOrigin(pattern: string): boolean {
  const normalized = pattern.trim().replace(/\/+$/, '').toLowerCase();
  if (!normalized.startsWith('https://*.')) return false;
  const baseHost = normalized.slice('https://*.'.length);
  if (!baseHost || baseHost.includes('*') || baseHost.includes('/') || baseHost.includes(':')) {
    return false;
  }
  return MULTI_LABEL_DOMAIN_REGEX.test(baseHost);
}

/**
 * Matches a candidate origin against a single-label HTTPS wildcard pattern
 * (e.g. `https://*.vossan-ai.pages.dev`).
 *
 * Strictly requires:
 * - `https:` protocol, no custom port, no credentials, no path/query/hash
 * - Exactly one valid DNS label before `.<baseHost>` (rejects bare apex & multi-level subdomains)
 */
export function matchesSingleLabelHttpsWildcard(candidateOrigin: string, pattern: string): boolean {
  if (!isValidPreviewWildcardOrigin(pattern)) return false;
  const normalizedCandidate = candidateOrigin.trim().replace(/\/+$/, '').toLowerCase();
  let parsed: URL;
  try {
    parsed = new URL(normalizedCandidate);
  } catch {
    return false;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.origin.toLowerCase() !== normalizedCandidate
  ) {
    return false;
  }

  const baseHost = pattern.trim().replace(/\/+$/, '').toLowerCase().slice('https://*.'.length);
  const suffix = `.${baseHost}`;
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname.endsWith(suffix)) return false;
  const label = hostname.slice(0, -suffix.length);
  return SINGLE_DNS_LABEL_REGEX.test(label);
}

/**
 * Checks whether a candidate origin is permitted by `allowedOrigins`.
 * Single-label HTTPS wildcard entries (e.g. `https://*.vossan-ai.pages.dev`) are
 * evaluated ONLY when `environment === 'preview'` and fail closed otherwise.
 */
export function isOriginAllowed(
  candidateOrigin: string,
  allowedOrigins: readonly string[],
  environment?: string,
): boolean {
  const normalizedCandidate = candidateOrigin.trim().replace(/\/+$/, '').toLowerCase();
  if (!normalizedCandidate) return false;
  const isPreview = (environment ?? '').trim().toLowerCase() === 'preview';

  return allowedOrigins.some((entry) => {
    const normalizedEntry = entry.trim().replace(/\/+$/, '').toLowerCase();
    if (!normalizedEntry) return false;
    if (normalizedEntry.includes('*')) {
      if (!isPreview) return false;
      return matchesSingleLabelHttpsWildcard(normalizedCandidate, normalizedEntry);
    }
    return normalizedEntry === normalizedCandidate;
  });
}

export function parseAllowedOrigins(raw: string | undefined, environment: string): string[] {
  const normalizedEnv = environment.trim().toLowerCase();
  const isPreview = normalizedEnv === 'preview';

  const configured = (raw ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((entry) => {
      if (!entry) return false;
      if (entry.includes('*')) {
        return isPreview && isValidPreviewWildcardOrigin(entry);
      }
      return true;
    });

  if (configured.length > 0) return configured;
  if (normalizedEnv === 'development' || normalizedEnv === 'local') {
    return ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:8787'];
  }
  return [];
}

export function evaluateCors(
  request: Request,
  config: CorsConfig,
): { allowed: boolean; origin: string | null; headers: Record<string, string> } {
  const originHeader = request.headers.get('origin')?.trim() ?? null;
  const requestOrigin = new URL(request.url).origin;

  if (!originHeader) {
    return { allowed: true, origin: null, headers: {} };
  }

  const normalizedOrigin = originHeader.replace(/\/+$/, '');
  const isSameOrigin = normalizedOrigin.toLowerCase() === requestOrigin.toLowerCase();
  const isExplicitlyAllowed = isOriginAllowed(
    normalizedOrigin,
    config.allowedOrigins,
    config.environment,
  );

  if (!isSameOrigin && !isExplicitlyAllowed) {
    return { allowed: false, origin: normalizedOrigin, headers: { Vary: 'Origin' } };
  }

  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': normalizedOrigin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      `Content-Type, X-Meridian-AI-Request, X-Meridian-Requested-With, ${CSRF_HEADER_NAME}, X-Meridian-Turnstile-Token, X-Meridian-Turn-Id, Idempotency-Key`,
    'Access-Control-Expose-Headers': `X-Meridian-Request-Id, ${CSRF_HEADER_NAME}, Retry-After`,
    'Access-Control-Max-Age': '600',
  };
  if (config.allowCredentials) {
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return { allowed: true, origin: normalizedOrigin, headers };
}

export function getTrustedClientIp(request: Request, isLocalDev = false): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp && cfIp.length <= 64) return cfIp;
  return isLocalDev ? 'local-dev' : 'unknown';
}

export function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function extractSessionIdFromCookie(request: Request): string | null {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const sid = cookies[SESSION_COOKIE_NAME];
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return null;
  return sid;
}

export function extractAuthSessionIdFromCookie(request: Request): string | null {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const sid = cookies[AUTH_SESSION_COOKIE_NAME];
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return null;
  return sid;
}

export function buildSessionCookieHeader(
  sessionId: string,
  request: Request,
  ttlSeconds = Math.floor(RESOURCE_COST_LIMITS.sessionTtlMs / 1000),
): string {
  const url = new URL(request.url);
  const isHttps =
    url.protocol === 'https:' ||
    (request.headers.get('x-forwarded-proto') ?? '').toLowerCase().includes('https');
  const directives = [
    `${SESSION_COOKIE_NAME}=${sessionId}`,
    'Path=/api/ai',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(ttlSeconds))}`,
    'SameSite=Lax',
  ];
  if (isHttps) directives.push('Secure');
  return directives.join('; ');
}

export function buildClearSessionCookieHeader(request: Request): string {
  const url = new URL(request.url);
  const isHttps =
    url.protocol === 'https:' ||
    (request.headers.get('x-forwarded-proto') ?? '').toLowerCase().includes('https');
  const directives = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/api/ai',
    'HttpOnly',
    'Max-Age=0',
    'SameSite=Lax',
  ];
  if (isHttps) directives.push('Secure');
  return directives.join('; ');
}

export async function verifyCsrfAndOrigin(params: {
  request: Request;
  sessionId: string | null;
  allowedOrigins: readonly string[];
  environment?: string;
  csrfSigningSecret?: string;
  requireStrictCsrfToken?: boolean;
  authSessionId?: string | null;
  nowMs?: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const {
    request,
    sessionId,
    allowedOrigins,
    environment,
    csrfSigningSecret,
    requireStrictCsrfToken,
    authSessionId,
    nowMs = Date.now(),
  } = params;
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const originHeader = request.headers.get('origin')?.trim();
  const requestOrigin = new URL(request.url).origin;

  if (originHeader) {
    const normalized = originHeader.replace(/\/+$/, '').toLowerCase();
    const sameOrigin = normalized === requestOrigin.toLowerCase();
    const inAllowlist = isOriginAllowed(normalized, allowedOrigins, environment);
    if (!sameOrigin && !inAllowlist) {
      return { ok: false, reason: 'origin_not_allowed' };
    }
  }

  const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (fetchSite === 'cross-site' && !originHeader) {
    return { ok: false, reason: 'cross_site_without_allowed_origin' };
  }

  const refererHeader = request.headers.get('referer')?.trim();
  if (refererHeader) {
    let refererOrigin: string;
    try {
      refererOrigin = new URL(refererHeader).origin.toLowerCase();
    } catch {
      return { ok: false, reason: 'invalid_referer' };
    }
    const isSameReferer = refererOrigin === requestOrigin.toLowerCase();
    const isAllowedReferer = isOriginAllowed(refererOrigin, allowedOrigins, environment);
    if (!isSameReferer && !isAllowedReferer) {
      return { ok: false, reason: 'referer_not_allowed' };
    }
  }

  const csrfToken = request.headers.get(CSRF_HEADER_NAME);
  const bearerToken =
    request.headers.get('authorization')?.toLowerCase().startsWith('bearer ') ?? false;
  if (bearerToken) {
    return { ok: true };
  }
  const sessionToken = authSessionId ?? sessionId;
  if (csrfToken && sessionToken && csrfSigningSecret) {
    const valid = await verifyCsrfToken(
      csrfToken,
      `${sessionToken}:${Math.floor(nowMs / CSRF_TOKEN_TTL_MS)}`,
      csrfSigningSecret,
    );
    if (!valid) return { ok: false, reason: 'invalid_csrf_token' };
    return { ok: true };
  }

  if (requireStrictCsrfToken) {
    return { ok: false, reason: 'missing_csrf_token' };
  }

  if (request.headers.get(AI_REQUEST_HEADER_NAME) === '1' || originHeader) {
    return { ok: true };
  }

  return { ok: false, reason: 'missing_origin_and_csrf_header' };
}

export async function maybeIssueCsrfHeader(
  sessionId: string,
  csrfSigningSecret?: string,
  nowMs: number = Date.now(),
): Promise<string | null> {
  if (!csrfSigningSecret) return null;
  return createCsrfToken(`${sessionId}:${Math.floor(nowMs / CSRF_TOKEN_TTL_MS)}`, csrfSigningSecret);
}

export async function readBoundedJsonBody(
  request: Request,
  maxBytes: number,
  maxDepth = RESOURCE_COST_LIMITS.maxJsonDepth,
): Promise<
  | { ok: true; data: unknown; byteLength: number }
  | { ok: false; status: number; code: 'INVALID_INPUT' | 'PAYLOAD_TOO_LARGE'; message: string }
> {
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: 415,
      code: 'INVALID_INPUT',
      message: 'Content-Type must be application/json.',
    };
  }

  const declaredLength = Number.parseInt(request.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: `Request body exceeds maximum allowed size (${maxBytes} bytes).`,
    };
  }

  if (!request.body) {
    return { ok: true, data: {}, byteLength: 0 };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return {
            ok: false,
            status: 413,
            code: 'PAYLOAD_TOO_LARGE',
            message: `Request body exceeds maximum allowed size (${maxBytes} bytes).`,
          };
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return { ok: true, data: {}, byteLength: 0 };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const rawText = new TextDecoder().decode(merged);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: 'Malformed JSON request body.',
    };
  }

  if (!checkJsonNestingDepth(parsed, maxDepth)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: 'JSON payload exceeds maximum allowed nesting depth.',
    };
  }

  return { ok: true, data: parsed, byteLength: totalBytes };
}
