import { redactSecretsWeb } from './cryptoUtils';

export function buildApiSecurityHeaders(isHttps: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Cross-Origin-Resource-Policy': 'same-site',
  };
  if (isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

export function buildAppSecurityHeaders(isHttps: boolean): Record<string, string> {
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://challenges.cloudflare.com https://pagead2.googlesyndication.com",
    "style-src 'self' https://fonts.googleapis.com",
    "style-src-elem 'self' https://fonts.googleapis.com",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://generativelanguage.googleapis.com https://challenges.cloudflare.com https://fonts.googleapis.com https://fonts.gstatic.com https://pagead2.googlesyndication.com",
    "frame-src https://challenges.cloudflare.com https://pagead2.googlesyndication.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  const headers: Record<string, string> = {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
  };
  if (isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

export interface StructuredAuditLog {
  scope: 'meridian_worker';
  requestId: string;
  route: string;
  method: string;
  status: number;
  durationMs: number;
  provider?: 'gemini' | 'custom';
  model?: string;
  capabilityId?: string;
  rateLimitDecision?: 'allowed' | 'edge_limited' | 'session_limited' | 'concurrency_limited';
  securityAction?: 'allow' | 'throttle' | 'require_turnstile' | 'cooldown' | 'revoke' | 'rejected';
  errorCategory?: string;
  upstreamStatus?: number;
  retryCount?: number;
  cancelled?: boolean;
}

export function emitSafeAuditLog(
  event: StructuredAuditLog,
  logger: (line: string, level: 'info' | 'warn') => void = (line, level) =>
    level === 'warn' ? console.warn(line) : console.info(line),
): void {
  const safeLine = redactSecretsWeb(JSON.stringify(event));
  logger(safeLine, event.status >= 400 ? 'warn' : 'info');
}
