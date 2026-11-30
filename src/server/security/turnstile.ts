import { sha256Hex } from './cryptoUtils';

/**
 * Cloudflare Turnstile Server-Side Verification Service (L2 Server).
 *
 * Security invariants:
 * - Always calls `https://challenges.cloudflare.com/turnstile/v0/siteverify` server-side.
 * - Never trusts frontend-only widget success callbacks.
 * - Verifies: `success`, expected `hostname`, expected `action`, optional `cdata`,
 *   token freshness (< 300s), and single-use replay protection via session DO store.
 * - Handles temporary Turnstile infrastructure outages with an explicit fail mode:
 *   - `closed` (default, safest): rejects verification when Siteverify is unreachable.
 *   - `degraded_strict_limit`: allows controlled degraded operation only under strict
 *     reduced rate limits during verified Turnstile upstream outages.
 */

export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_TOKEN_LENGTH = 2_048;
const MAX_TOKEN_AGE_MS = 300_000; // 5 minutes per Cloudflare Turnstile specification
const SITEVERIFY_TIMEOUT_MS = 5_000;

export type TurnstileFailMode = 'closed' | 'degraded_strict_limit';

export interface TurnstileSiteverifyResponse {
  success: boolean;
  challenge_ts?: string;
  hostname?: string;
  'error-codes'?: string[];
  action?: string;
  cdata?: string;
}

export interface TurnstileVerifyParams {
  token: string | null | undefined;
  secretKey: string | undefined;
  remoteIp?: string | null;
  expectedHostname?: string;
  expectedAction?: string;
  expectedCdata?: string;
  failMode?: TurnstileFailMode;
  nowMs?: number;
  /** Checks & marks token hash as redeemed in Durable Object to close 5s global convergence window */
  checkAndMarkReplay?: (tokenHash: string) => Promise<{ replayed: boolean }>;
  fetchImpl?: typeof fetch;
}

export interface TurnstileVerifyResult {
  ok: boolean;
  reason?:
    | 'missing_token'
    | 'invalid_token_format'
    | 'replayed_token'
    | 'siteverify_rejected'
    | 'hostname_mismatch'
    | 'action_mismatch'
    | 'cdata_mismatch'
    | 'token_expired'
    | 'provider_unavailable'
    | 'not_configured';
  errorCodes?: string[];
  degradedBypass?: boolean;
  challengeTs?: string;
  hostname?: string;
}

export async function verifyTurnstileToken(
  params: TurnstileVerifyParams,
): Promise<TurnstileVerifyResult> {
  const nowMs = params.nowMs ?? Date.now();
  const failMode: TurnstileFailMode = params.failMode ?? 'closed';

  if (!params.secretKey || !params.secretKey.trim()) {
    return { ok: false, reason: 'not_configured' };
  }

  const rawToken = typeof params.token === 'string' ? params.token.trim() : '';
  if (!rawToken) {
    return { ok: false, reason: 'missing_token' };
  }
  if (rawToken.length > MAX_TOKEN_LENGTH || /[\s\u0000-\u001F]/.test(rawToken)) {
    return { ok: false, reason: 'invalid_token_format' };
  }

  // Instant single-use replay protection before hitting upstream Siteverify
  const tokenHash = await sha256Hex(rawToken);
  if (params.checkAndMarkReplay) {
    const replayCheck = await params.checkAndMarkReplay(tokenHash);
    if (replayCheck.replayed) {
      return {
        ok: false,
        reason: 'replayed_token',
        errorCodes: ['timeout-or-duplicate'],
      };
    }
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SITEVERIFY_TIMEOUT_MS);

  try {
    const body: Record<string, string> = {
      secret: params.secretKey.trim(),
      response: rawToken,
      idempotency_key: crypto.randomUUID(),
    };
    if (params.remoteIp && params.remoteIp !== 'unknown') {
      body.remoteip = params.remoteIp;
    }

    const res = await fetchImpl(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal,
    });

    if (!res.ok) {
      if (failMode === 'degraded_strict_limit') {
        return { ok: true, degradedBypass: true, reason: 'provider_unavailable' };
      }
      return { ok: false, reason: 'provider_unavailable', errorCodes: [`http-${res.status}`] };
    }

    const data = (await res.json().catch(() => null)) as TurnstileSiteverifyResponse | null;
    if (!data || typeof data.success !== 'boolean') {
      if (failMode === 'degraded_strict_limit') {
        return { ok: true, degradedBypass: true, reason: 'provider_unavailable' };
      }
      return { ok: false, reason: 'provider_unavailable', errorCodes: ['malformed-response'] };
    }

    if (!data.success) {
      const codes = Array.isArray(data['error-codes']) ? data['error-codes'] : [];
      if (codes.includes('timeout-or-duplicate')) {
        return { ok: false, reason: 'replayed_token', errorCodes: codes };
      }
      return { ok: false, reason: 'siteverify_rejected', errorCodes: codes };
    }

    if (params.expectedHostname) {
      if (!data.hostname || data.hostname.toLowerCase() !== params.expectedHostname.toLowerCase()) {
        return {
          ok: false,
          reason: 'hostname_mismatch',
          hostname: data.hostname,
        };
      }
    }

    if (params.expectedAction && data.action !== params.expectedAction) {
      return { ok: false, reason: 'action_mismatch' };
    }

    if (params.expectedCdata && data.cdata !== params.expectedCdata) {
      return { ok: false, reason: 'cdata_mismatch' };
    }

    if (data.challenge_ts) {
      const solvedAt = Date.parse(data.challenge_ts);
      if (Number.isFinite(solvedAt) && nowMs - solvedAt > MAX_TOKEN_AGE_MS) {
        return {
          ok: false,
          reason: 'token_expired',
          challengeTs: data.challenge_ts,
        };
      }
    }

    return {
      ok: true,
      challengeTs: data.challenge_ts,
      hostname: data.hostname,
    };
  } catch {
    if (failMode === 'degraded_strict_limit') {
      return { ok: true, degradedBypass: true, reason: 'provider_unavailable' };
    }
    return { ok: false, reason: 'provider_unavailable', errorCodes: ['network-or-timeout'] };
  } finally {
    clearTimeout(timer);
  }
}
