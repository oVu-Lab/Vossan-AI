import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpGeminiProvider } from './httpGeminiProvider';
import { CSRF_HEADER_NAME, clearCsrfToken } from '../security/csrfTokenStore';

describe('HttpGeminiProvider CSRF integration', () => {
  it('captures a token from safe responses and attaches it to state-changing requests', async () => {
    clearCsrfToken();
    let tokenHeaderOnPost: string | null = null;
    const fetchImpl: typeof fetch = async (_input, init) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return new Response(JSON.stringify({ provider: 'gemini', configured: true }), {
          status: 200,
          headers: { [CSRF_HEADER_NAME]: 'issued-token' },
        });
      }
      const headers = new Headers(init?.headers);
      tokenHeaderOnPost = headers.get(CSRF_HEADER_NAME);
      return new Response(JSON.stringify({ provider: 'gemini', configured: true }), { status: 200 });
    };
    const provider = new HttpGeminiProvider({ baseUrl: 'https://meridian.example', fetchImpl });
    await provider.getConfig();
    await provider.saveConfig({ provider: 'gemini', geminiApiKey: 'test-key' });
    assert.equal(tokenHeaderOnPost, 'issued-token');
  });
});
