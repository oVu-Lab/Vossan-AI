import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpPremiumBackendAdapter } from './httpPremiumBackend';
import { CSRF_HEADER_NAME, clearCsrfToken } from '../security/csrfTokenStore';

describe('HttpPremiumBackendAdapter CSRF integration', () => {
  it('captures tokens and attaches them to premium state-changing requests', async () => {
    clearCsrfToken();
    const seen: string[] = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      const headers = new Headers(init?.headers);
      seen.push(headers.get(CSRF_HEADER_NAME) ?? '');
      return new Response(JSON.stringify({ authenticated: false, previewModeFreeForAll: true }), {
        status: 200,
        headers: { [CSRF_HEADER_NAME]: 'premium-token' },
      });
    };
    const backend = new HttpPremiumBackendAdapter({
      baseUrl: 'https://meridian.example',
      fetchImpl,
    });
    await backend.getSession();
    await backend.updateAccountProfile({ displayName: 'Test' });
    assert.equal(seen[0], '');
    assert.equal(seen[1], 'premium-token');
  });
});
