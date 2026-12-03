import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CSRF_HEADER_NAME,
  clearCsrfToken,
  getCsrfToken,
  getCsrfTokenGeneration,
  rememberCsrfTokenFromResponse,
  refreshCsrfToken,
  withCsrfToken,
} from './csrfTokenStore';

function responseWithToken(token?: string): Response {
  const headers = new Headers();
  if (token) headers.set(CSRF_HEADER_NAME, token);
  return new Response('{}', { status: 200, headers });
}

describe('client CSRF token store', () => {
  it('captures tokens from responses and attaches them to requests', () => {
    clearCsrfToken();
    rememberCsrfTokenFromResponse(responseWithToken('token-a'));
    const headers = new Headers(withCsrfToken({ 'Content-Type': 'application/json' }));
    assert.equal(headers.get(CSRF_HEADER_NAME), 'token-a');
    assert.equal(headers.get('content-type'), 'application/json');
  });

  it('refreshes tokens and invalidates cached state on clear', () => {
    clearCsrfToken();
    const firstGeneration = getCsrfTokenGeneration();
    rememberCsrfTokenFromResponse(responseWithToken('token-a'));
    rememberCsrfTokenFromResponse(responseWithToken('token-b'));
    assert.equal(getCsrfToken(), 'token-b');
    assert.ok(getCsrfTokenGeneration() > firstGeneration);
    clearCsrfToken();
    assert.equal(getCsrfToken(), null);
  });

  it('ignores responses without a token header', () => {
    clearCsrfToken();
    rememberCsrfTokenFromResponse(responseWithToken('token-a'));
    rememberCsrfTokenFromResponse(responseWithToken());
    assert.equal(getCsrfToken(), 'token-a');
  });

  it('shares a single in-flight refresh and preserves the latest token', async () => {
    clearCsrfToken();
    let resolveFetch: (response: Response) => void = () => {};
    const fetchImpl: typeof fetch = () =>
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    const first = refreshCsrfToken(fetchImpl, 'https://meridian.example/api/ai/config');
    const second = refreshCsrfToken(fetchImpl, 'https://meridian.example/api/ai/config');
    resolveFetch(responseWithToken('refreshed-token'));
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a, 'refreshed-token');
    assert.equal(b, 'refreshed-token');
    assert.equal(getCsrfToken(), 'refreshed-token');
  });
});
