import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CSRF_HEADER_NAME, maybeIssueCsrfHeader } from '../security/corsAndCsrf';
import type { D1DatabaseLike, D1PreparedStatementLike, MeridianWorkerEnv } from './types';
import { createMeridianWorkerHandler } from './worker';

const NOW = Date.now();
const ORIGIN = 'https://vossan.test';
const SESSION_ID = 'a'.repeat(64);
const WAITLIST_COOKIE = 'vossan_waitlist_sid';
const CSRF_SECRET = 'waitlist-test-csrf-signing-secret';

function createDb() {
  const emails = new Set<string>();
  const db: D1DatabaseLike = {
    prepare() {
      let email = '';
      return {
        bind(value: unknown) {
          email = String(value);
          return this as D1PreparedStatementLike;
        },
        async first<T = Record<string, unknown>>() {
          return null as T | null;
        },
        async all<T = Record<string, unknown>>() {
          return { success: true, results: [] as T[] };
        },
        async run<T = Record<string, unknown>>() {
          const inserted = !emails.has(email);
          emails.add(email);
          return { success: true, results: [] as T[], meta: { changes: inserted ? 1 : 0 } };
        },
      };
    },
    async batch() {
      return [];
    },
    async exec() {
      return { count: 0, duration: 0 };
    },
  };
  return { db, emails };
}

async function createRequest(
  body: unknown,
  options: { csrf?: boolean; origin?: string } = {},
): Promise<Request> {
  const csrf = await maybeIssueCsrfHeader(SESSION_ID, CSRF_SECRET, NOW);
  return new Request(`${ORIGIN}/api/waitlist`, {
    method: 'POST',
    headers: {
      Origin: options.origin ?? ORIGIN,
      Cookie: `${WAITLIST_COOKIE}=${SESSION_ID}`,
      'Content-Type': 'application/json',
      ...(options.csrf === false ? {} : { [CSRF_HEADER_NAME]: csrf! }),
    },
    body: JSON.stringify(body),
  });
}

function createEnv(db: D1DatabaseLike): MeridianWorkerEnv {
  return {
    ENVIRONMENT: 'test',
    REQUIRE_STRICT_CSRF_TOKEN: 'true',
    CSRF_SIGNING_SECRET: CSRF_SECRET,
    TURNSTILE_ENABLED: 'true',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    TURNSTILE_EXPECTED_HOSTNAME: 'vossan.test',
    MERIDIAN_DB: db,
  };
}

const validTurnstileFetch: typeof fetch = async () =>
  new Response(JSON.stringify({ success: true, hostname: 'vossan.test', action: 'waitlist' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

describe('POST /api/waitlist', () => {
  it('accepts and normalizes a valid email without revealing insert status', async () => {
    const { db, emails } = createDb();
    const handler = createMeridianWorkerHandler({ now: () => NOW, fetchImpl: validTurnstileFetch });
    const request = await createRequest({ email: '  Person@Example.com ', turnstileToken: 'valid-token' });
    const response = await handler.fetch(request, createEnv(db));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { accepted: true });
    assert.deepEqual([...emails], ['person@example.com']);
  });

  it('rejects invalid email addresses before verification or database writes', async () => {
    const { db, emails } = createDb();
    const handler = createMeridianWorkerHandler({ now: () => NOW, fetchImpl: validTurnstileFetch });
    const request = await createRequest({ email: 'not-an-email', turnstileToken: 'valid-token' });
    const response = await handler.fetch(request, createEnv(db));
    assert.equal(response.status, 400);
    assert.equal(emails.size, 0);
  });

  it('handles duplicate email submissions idempotently', async () => {
    const { db, emails } = createDb();
    const handler = createMeridianWorkerHandler({ now: () => NOW, fetchImpl: validTurnstileFetch });
    const request1 = await createRequest({ email: 'person@example.com', turnstileToken: 'first-token' });
    const request2 = await createRequest({ email: 'PERSON@example.com', turnstileToken: 'second-token' });
    const first = await handler.fetch(request1, createEnv(db));
    const second = await handler.fetch(request2, createEnv(db));
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.deepEqual(await first.json(), await second.json());
    assert.equal(emails.size, 1);
  });

  it('requires valid Turnstile verification and strict same-origin CSRF protection', async () => {
    const { db, emails } = createDb();
    let verificationCalls = 0;
    const fetchImpl: typeof fetch = async () => {
      verificationCalls += 1;
      return new Response(JSON.stringify({ success: false, hostname: 'vossan.test', action: 'waitlist' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    const handler = createMeridianWorkerHandler({ now: () => NOW, fetchImpl });
    const invalidTurnstile = await handler.fetch(
      await createRequest({ email: 'person@example.com', turnstileToken: 'bad-token' }),
      createEnv(db),
    );
    assert.equal(invalidTurnstile.status, 403);
    assert.equal(verificationCalls, 1);

    const missingCsrf = await handler.fetch(
      await createRequest({ email: 'person@example.com', turnstileToken: 'valid-token' }, { csrf: false }),
      createEnv(db),
    );
    assert.equal(missingCsrf.status, 403);
    assert.equal(verificationCalls, 1);

    const foreignOrigin = await handler.fetch(
      await createRequest({ email: 'person@example.com', turnstileToken: 'valid-token' }, { origin: 'https://evil.test' }),
      createEnv(db),
    );
    assert.equal(foreignOrigin.status, 403);
    assert.equal(verificationCalls, 1);
    assert.equal(emails.size, 0);
  });
});
