import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCsrfToken } from './cryptoUtils';
import {
  AUTH_SESSION_COOKIE_NAME,
  CSRF_HEADER_NAME,
  evaluateCors,
  maybeIssueCsrfHeader,
  parseAllowedOrigins,
  SESSION_COOKIE_NAME,
  verifyCsrfAndOrigin,
} from './corsAndCsrf';
import { resolveSafeReturnUrl } from '../cloudflare/billingService';

const SECRET = 'unit-test-csrf-signing-secret-key-32-chars';
const SESSION_A = 'a'.repeat(64);
const SESSION_B = 'b'.repeat(64);
const NOW = 1_800_000_000_000;

function request(headers: Record<string, string | undefined> = {}): Request {
  return new Request('https://meridian.example/api/ai/config', {
    method: 'POST',
    headers: {
      Origin: 'https://meridian.example',
      ...Object.fromEntries(
        Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== undefined),
      ),
    },
    body: JSON.stringify({}),
  });
}

async function token(sessionId: string, nowMs = NOW): Promise<string> {
  return createCsrfToken(`${sessionId}:${Math.floor(nowMs / 900_000)}`, SECRET);
}

describe('CSRF strict token lifecycle', () => {
  it('accepts a valid strict token issued for the current session', async () => {
    const csrf = await token(SESSION_A);
    const result = await verifyCsrfAndOrigin({
      request: request({ [CSRF_HEADER_NAME]: csrf }),
      sessionId: SESSION_A,
      allowedOrigins: ['https://meridian.example'],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(result.ok, true);
  });

  it('rejects missing, malformed, invalid, cross-session, and stale-epoch tokens', async () => {
    for (const headers of [{}, { [CSRF_HEADER_NAME]: 'not-hex' }]) {
      const result = await verifyCsrfAndOrigin({
        request: request(headers),
        sessionId: SESSION_A,
        allowedOrigins: [],
        csrfSigningSecret: SECRET,
        requireStrictCsrfToken: true,
        nowMs: NOW,
      });
      assert.equal(result.ok, false);
    }

    const crossSession = await verifyCsrfAndOrigin({
      request: request({ [CSRF_HEADER_NAME]: await token(SESSION_B) }),
      sessionId: SESSION_A,
      allowedOrigins: [],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(crossSession.reason, 'invalid_csrf_token');

    const staleEpoch = await verifyCsrfAndOrigin({
      request: request({ [CSRF_HEADER_NAME]: await token(SESSION_A, NOW - 900_000) }),
      sessionId: SESSION_A,
      allowedOrigins: [],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(staleEpoch.reason, 'invalid_csrf_token');
  });

  it('binds tokens to the authenticated session cookie', async () => {
    const authRequest = new Request('https://meridian.example/api/auth/logout', {
      method: 'POST',
      headers: {
        Origin: 'https://meridian.example',
        Cookie: `${AUTH_SESSION_COOKIE_NAME}=${SESSION_A}; ${SESSION_COOKIE_NAME}=${SESSION_B}`,
        [CSRF_HEADER_NAME]: await token(SESSION_A),
      },
      body: '{}',
    });
    const result = await verifyCsrfAndOrigin({
      request: authRequest,
      sessionId: SESSION_B,
      authSessionId: SESSION_A,
      allowedOrigins: [],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(result.ok, true);
  });

  it('rejects cross-origin and malformed Referer state-changing requests', async () => {
    const crossOrigin = await verifyCsrfAndOrigin({
      request: request({ Origin: 'https://evil.example' }),
      sessionId: SESSION_A,
      allowedOrigins: ['https://meridian.example'],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(crossOrigin.reason, 'origin_not_allowed');

    const badReferer = await verifyCsrfAndOrigin({
      request: request({ Referer: 'not a url', [CSRF_HEADER_NAME]: await token(SESSION_A) }),
      sessionId: SESSION_A,
      allowedOrigins: ['https://meridian.example'],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(badReferer.reason, 'invalid_referer');
  });

  it('keeps read-only requests unaffected and issues epoch-bound response tokens', async () => {
    const readOnly = await verifyCsrfAndOrigin({
      request: new Request('https://meridian.example/api/ai/config', { method: 'GET' }),
      sessionId: null,
      allowedOrigins: [],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(readOnly.ok, true);

    const issued = await maybeIssueCsrfHeader(SESSION_A, SECRET, NOW);
    assert.equal(issued, await token(SESSION_A, NOW));
  });

  it('allows bearer-authenticated server clients without a browser CSRF token', async () => {
    const result = await verifyCsrfAndOrigin({
      request: request({ Authorization: 'Bearer abcdef' }),
      sessionId: null,
      allowedOrigins: [],
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(result.ok, true);
  });
});

describe('Preview wildcard ALLOWED_ORIGINS enforcement (CORS, CSRF & billing return URLs)', () => {
  const PREVIEW_PATTERN = 'https://*.vossan-ai.pages.dev';
  const VALID_PREVIEW_ORIGINS = [
    'https://d9751b77.vossan-ai.pages.dev',
    'https://feat-mecha-vfx-debloat-wave3.vossan-ai.pages.dev',
  ];
  const REJECTED_ORIGINS = [
    'http://d9751b77.vossan-ai.pages.dev',
    'https://a.b.vossan-ai.pages.dev',
    'https://evil-vossan-ai.pages.dev',
    'https://d9751b77.vossan-ai.pages.dev.evil.com',
    'https://vossan-ai.pages.dev',
  ];

  it('allows single-label HTTPS preview origins in preview mode and echoes exact Origin', async () => {
    const allowedOrigins = parseAllowedOrigins(PREVIEW_PATTERN, 'preview');
    assert.deepEqual(allowedOrigins, [PREVIEW_PATTERN]);

    for (const origin of VALID_PREVIEW_ORIGINS) {
      const req = new Request('https://vossan-ai-preview.internal/api/auth/me', {
        method: 'POST',
        headers: {
          Origin: origin,
          Referer: `${origin}/profile`,
          [CSRF_HEADER_NAME]: await token(SESSION_A),
        },
        body: '{}',
      });

      const cors = evaluateCors(req, { allowedOrigins, allowCredentials: true, environment: 'preview' });
      assert.equal(cors.allowed, true, `Expected CORS allow for ${origin}`);
      assert.equal(cors.headers['Access-Control-Allow-Origin'], origin);
      assert.equal(cors.headers['Access-Control-Allow-Credentials'], 'true');

      const csrf = await verifyCsrfAndOrigin({
        request: req,
        sessionId: SESSION_A,
        allowedOrigins,
        environment: 'preview',
        csrfSigningSecret: SECRET,
        requireStrictCsrfToken: true,
        nowMs: NOW,
      });
      assert.equal(csrf.ok, true, `Expected CSRF allow for ${origin}, got ${csrf.reason}`);
    }
  });

  it('rejects HTTP, multi-level, suffix-spoofed, and bare production apex origins against preview wildcard', async () => {
    const allowedOrigins = parseAllowedOrigins(PREVIEW_PATTERN, 'preview');

    for (const badOrigin of REJECTED_ORIGINS) {
      const req = new Request('https://vossan-ai-preview.internal/api/auth/logout', {
        method: 'POST',
        headers: {
          Origin: badOrigin,
          [CSRF_HEADER_NAME]: await token(SESSION_A),
        },
        body: '{}',
      });

      const cors = evaluateCors(req, { allowedOrigins, allowCredentials: true, environment: 'preview' });
      assert.equal(cors.allowed, false, `Expected CORS reject for ${badOrigin}`);
      assert.equal(cors.headers['Access-Control-Allow-Origin'], undefined);

      const csrf = await verifyCsrfAndOrigin({
        request: req,
        sessionId: SESSION_A,
        allowedOrigins,
        environment: 'preview',
        csrfSigningSecret: SECRET,
        requireStrictCsrfToken: true,
        nowMs: NOW,
      });
      assert.equal(csrf.ok, false, `Expected CSRF reject for ${badOrigin}`);
      assert.equal(csrf.reason, 'origin_not_allowed');
    }
  });

  it('strictly rejects wildcard patterns in production mode at both parse and evaluation time', async () => {
    assert.deepEqual(parseAllowedOrigins(PREVIEW_PATTERN, 'production'), []);
    assert.deepEqual(parseAllowedOrigins('https://vossan-ai.pages.dev,https://*.vossan-ai.pages.dev', 'production'), [
      'https://vossan-ai.pages.dev',
    ]);

    const req = new Request('https://vossan-ai-production.internal/api/auth/logout', {
      method: 'POST',
      headers: {
        Origin: 'https://d9751b77.vossan-ai.pages.dev',
        [CSRF_HEADER_NAME]: await token(SESSION_A),
      },
      body: '{}',
    });

    const cors = evaluateCors(req, {
      allowedOrigins: [PREVIEW_PATTERN],
      allowCredentials: true,
      environment: 'production',
    });
    assert.equal(cors.allowed, false);

    const csrf = await verifyCsrfAndOrigin({
      request: req,
      sessionId: SESSION_A,
      allowedOrigins: [PREVIEW_PATTERN],
      environment: 'production',
      csrfSigningSecret: SECRET,
      requireStrictCsrfToken: true,
      nowMs: NOW,
    });
    assert.equal(csrf.ok, false);
    assert.equal(csrf.reason, 'origin_not_allowed');
  });

  it('handles wildcard ALLOWED_ORIGINS cleanly in billingService.resolveSafeReturnUrl without throwing', () => {
    const previewEnv = { ENVIRONMENT: 'preview', ALLOWED_ORIGINS: PREVIEW_PATTERN };
    const prodEnv = { ENVIRONMENT: 'production', ALLOWED_ORIGINS: PREVIEW_PATTERN };

    const okRes = resolveSafeReturnUrl(
      'https://d9751b77.vossan-ai.pages.dev/profile?checkout=success',
      'https://feat-mecha-vfx-debloat-wave3.vossan-ai.pages.dev',
      previewEnv,
      '/profile',
    );
    assert.equal(okRes.ok, true);

    for (const badOrigin of REJECTED_ORIGINS) {
      const badRes = resolveSafeReturnUrl(
        `${badOrigin}/profile`,
        'https://feat-mecha-vfx-debloat-wave3.vossan-ai.pages.dev',
        previewEnv,
        '/profile',
      );
      assert.equal(badRes.ok, false, `Expected billingService to reject ${badOrigin}`);
    }

    const prodRes = resolveSafeReturnUrl(
      'https://d9751b77.vossan-ai.pages.dev/profile',
      'https://vossan-ai.pages.dev',
      prodEnv,
      '/profile',
    );
    assert.equal(prodRes.ok, false, 'Expected billingService to fail closed on wildcard in production');
  });
});
