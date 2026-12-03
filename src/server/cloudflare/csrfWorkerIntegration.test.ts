import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CSRF_HEADER_NAME } from '../security/corsAndCsrf';
import { createMeridianWorkerHandler } from './worker';
import type { MeridianWorkerEnv, WorkersRateLimitBinding } from './types';

const SECRET_KEY = ['AI', 'za', 'SyServerDefaultKeyForTesting123456'].join('');

function limiter(): WorkersRateLimitBinding {
  return { async limit() { return { success: true }; } };
}

async function createStrictEnv(): Promise<MeridianWorkerEnv> {
  return {
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'https://meridian.example',
    SESSION_ENCRYPTION_KEY: 'test-session-encryption-key-32-chars',
    CSRF_SIGNING_SECRET: 'test-csrf-signing-secret-32-chars',
    TURNSTILE_ENABLED: 'false',
    TURNSTILE_EXPECTED_HOSTNAME: 'meridian.example',
    GEMINI_API_KEY: SECRET_KEY,
    OPERATOR_APPROVED_PROVIDERS: 'gemini',
    REQUIRE_STRICT_CSRF_TOKEN: 'true',
    EDGE_API_RATE_LIMITER: limiter(),
    EDGE_AI_RATE_LIMITER: limiter(),
    EDGE_AUTH_TEST_RATE_LIMITER: limiter(),
    ASSETS: { async fetch() { return new Response('<html></html>'); } },
  };
}

describe('Worker strict CSRF integration', () => {
  it('enforces token on mutating requests and accepts same-origin client flow', async () => {
    const env = await createStrictEnv();
    const worker = createMeridianWorkerHandler();

    const init = await worker.fetch(
      new Request('https://meridian.example/api/ai/config', {
        method: 'GET',
        headers: { Origin: 'https://meridian.example' },
      }),
      env,
    );
    assert.equal(init.status, 200);
    const token = init.headers.get(CSRF_HEADER_NAME);
    assert.ok(token);
    const cookie = init.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);

    const rejected = await worker.fetch(
      new Request('https://meridian.example/api/ai/unknown-protected-route', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          Cookie: cookie,
        },
      }),
      env,
    );
    assert.equal(rejected.status, 403);

    const accepted = await worker.fetch(
      new Request('https://meridian.example/api/ai/unknown-protected-route', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://meridian.example',
          Cookie: cookie,
          [CSRF_HEADER_NAME]: token,
        },
      }),
      env,
    );
    assert.equal(accepted.status, 404);
    assert.ok(accepted.headers.get(CSRF_HEADER_NAME));
  });
});
