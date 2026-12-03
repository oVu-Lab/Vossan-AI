import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCsrfToken } from './cryptoUtils';
import {
  AUTH_SESSION_COOKIE_NAME,
  CSRF_HEADER_NAME,
  maybeIssueCsrfHeader,
  SESSION_COOKIE_NAME,
  verifyCsrfAndOrigin,
} from './corsAndCsrf';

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
