import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  createPremiumAgeOfMajorityDeclaration,
} from '../../domain/eligibility';
import { getLegalPolicyById } from '../../domain/legalConsent';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../localD1Adapter';
import { computeStripeWebhookSignatureHeader } from './billingService';
import type { MeridianWorkerEnv } from './types';
import { createMeridianWorkerHandler } from './worker';

const ORIGIN = 'http://localhost:5173';
const TERMS_POLICY = getLegalPolicyById('terms')!;
const TERMS_ACCEPTANCE = {
  policyId: 'terms',
  policyVersion: TERMS_POLICY.version,
  materialRevision: TERMS_POLICY.materialRevision,
  accepted: true,
};

function createTestWorker(overrides?: {
  env?: Partial<MeridianWorkerEnv>;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
}) {
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(path.resolve(process.cwd(), 'migrations'));
  const syncCoordinator = createInMemorySyncCoordinatorNamespace();
  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'production',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'false',
    ALLOWED_ORIGINS: ORIGIN,
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: syncCoordinator,
    // Billing tests exercise the Stripe checkout/portal paths, which are
    // behind the paid-premium launch flag (PR 2: paid_premium_unavailable).
    ENABLE_PAID_PREMIUM: 'true',
    ...overrides?.env,
  };
  const worker = createMeridianWorkerHandler({
    fetchImpl: overrides?.fetchImpl,
    now: overrides?.nowMs,
  });
  return { db, env, worker };
}

async function apiReq(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  path: string,
  options?: {
    cookie?: string;
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
  },
) {
  const headers: Record<string, string> = {
    Origin: ORIGIN,
    // Production-env worker enforces the US-first region gate (PR 2); tests
    // present an explicit edge country so registration is not fail-closed.
    'X-Vossan-Country': 'US',
    ...(method !== 'GET' ? { 'X-Meridian-AI-Request': '1' } : {}),
    ...(options?.cookie ? { Cookie: options.cookie } : {}),
    ...(options?.headers ?? {}),
  };
  let body: string | undefined;
  if (options?.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, { method, headers, body }),
    env,
  );
  const setCookie = res.headers.get('set-cookie') ?? '';
  const cookie = setCookie ? setCookie.split(';')[0] : options?.cookie ?? '';
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json, cookie };
}

async function registerUser(
  worker: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  params: {
    email: string;
    password?: string;
    deviceId: string;
  },
) {
  const reg = await apiReq(worker, env, 'POST', '/api/auth/register', {
    body: {
      email: params.email,
      password: params.password ?? 'StrongPass123!',
      displayName: 'Test User',
      deviceId: params.deviceId,
      deviceLabel: `Device ${params.deviceId}`,
      platform: 'web',
      termsAcceptance: TERMS_ACCEPTANCE,
      birthYear: 1995,
      birthMonth: 6,
    },
  });
  assert.equal(reg.res.status, 201, `Expected 201 on register, got ${reg.res.status}: ${JSON.stringify(reg.json)}`);
  return {
    user: reg.json.user as { userId: string; accountIdHash: string; hasPremiumEntitlement: boolean },
    cookie: reg.cookie,
  };
}

describe('Paid Monthly Billing, Webhooks, Entitlement Gating, Cloud Backups & Two-Device Sync', () => {
  it('1. Reports unavailable billing config when unconfigured and configured monthly config without leaking secrets', async () => {
    const unconfigured = createTestWorker();
    try {
      const res1 = await apiReq(unconfigured.worker, unconfigured.env, 'GET', '/api/billing/config');
      assert.equal(res1.res.status, 200);
      const b1 = res1.json.billing as Record<string, unknown>;
      assert.equal(b1.available, false);
      assert.equal(b1.billingInterval, 'month');
      assert.equal(b1.displayPrice, null);
      assert.equal(typeof b1.unavailableReason, 'string');
    } finally {
      unconfigured.db.close();
    }

    const configured = createTestWorker({
      env: {
        BILLING_PROVIDER: 'stripe',
        BILLING_PRODUCT_ID: 'prod_vossan_monthly',
        BILLING_MONTHLY_PRICE_ID: 'price_vossan_monthly_1',
        BILLING_CURRENCY: 'usd',
        BILLING_DISPLAY_PRICE: '$4.99',
        STRIPE_SECRET_KEY: 'sk_test_super_secret_do_not_leak',
        STRIPE_WEBHOOK_SECRET: 'whsec_test_super_secret_do_not_leak',
      },
    });
    try {
      const res2 = await apiReq(configured.worker, configured.env, 'GET', '/api/billing/config');
      assert.equal(res2.res.status, 200);
      const serialized = JSON.stringify(res2.json);
      assert.ok(!serialized.includes('sk_test_super_secret_do_not_leak'));
      assert.ok(!serialized.includes('whsec_test_super_secret_do_not_leak'));
      const b2 = res2.json.billing as Record<string, unknown>;
      assert.equal(b2.available, true);
      assert.equal(b2.provider, 'stripe');
      assert.equal(b2.billingInterval, 'month');
      assert.equal(b2.displayPrice, '$4.99');
      assert.equal(b2.currency, 'usd');
      assert.equal(b2.portalSupported, true);
    } finally {
      configured.db.close();
    }
  });

  it('2. Enforces free-tier rejection, declaration validation, server-controlled price, and open-redirect protection', async () => {
    const capturedStripeBodies: string[] = [];
    const { db, env, worker } = createTestWorker({
      env: {
        BILLING_PROVIDER: 'stripe',
        BILLING_PRODUCT_ID: 'prod_vossan_monthly',
        BILLING_MONTHLY_PRICE_ID: 'price_server_controlled_monthly',
        BILLING_CURRENCY: 'usd',
        BILLING_DISPLAY_PRICE: '$4.99',
        STRIPE_SECRET_KEY: 'sk_test_123456',
        STRIPE_WEBHOOK_SECRET: 'whsec_test_123456',
      },
      fetchImpl: async (input, init) => {
        const url = String(input);
        capturedStripeBodies.push(String(init?.body ?? ''));
        if (url.endsWith('/v1/checkout/sessions')) {
          return new Response(
            JSON.stringify({ id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith('/v1/billing_portal/sessions')) {
          return new Response(
            JSON.stringify({ url: 'https://billing.stripe.com/p/session/test_portal_1' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 400 });
      },
    });

    try {
      const freeAdult = await registerUser(worker, env, { email: 'free-adult@example.com', deviceId: 'dev-free-01' });

      // Free user blocked from Premium sync & backup endpoints
      const deniedReg = await apiReq(worker, env, 'POST', '/api/sync/devices/register', {
        cookie: freeAdult.cookie,
        body: { deviceId: 'dev-free-01', label: 'Laptop', platform: 'web' },
      });
      assert.equal(deniedReg.res.status, 403);
      assert.equal(deniedReg.json.code, 'PREMIUM_ENTITLEMENT_REQUIRED');

      const deniedBackup = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: freeAdult.cookie,
        body: { deviceId: 'dev-free-01', backupType: 'initial', payload: { goals: [] } },
      });
      assert.equal(deniedBackup.res.status, 403);
      assert.equal(deniedBackup.json.code, 'PREMIUM_ENTITLEMENT_REQUIRED');

      // Open redirect rejected on returnUrl
      const badRedirect = await apiReq(worker, env, 'POST', '/api/billing/checkout', {
        cookie: freeAdult.cookie,
        body: {
          returnUrl: 'https://evil.example/steal',
          premiumAgeDeclaration: createPremiumAgeOfMajorityDeclaration(),
        },
      });
      assert.equal(badRedirect.res.status, 400);

      // Valid checkout session uses server-controlled price ID and does NOT grant Premium yet
      const checkout = await apiReq(worker, env, 'POST', '/api/billing/checkout', {
        cookie: freeAdult.cookie,
        body: {
          returnUrl: `${ORIGIN}/profile`,
          priceId: 'price_forged_client_0',
          hasPremiumEntitlement: true,
          subscriptionStatus: 'active',
          premiumAgeDeclaration: createPremiumAgeOfMajorityDeclaration(),
        },
      });
      assert.equal(checkout.res.status, 200);
      assert.equal(checkout.json.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_test_123');
      assert.ok(capturedStripeBodies[0].includes('line_items%5B0%5D%5Bprice%5D=price_server_controlled_monthly'));
      assert.ok(!capturedStripeBodies[0].includes('price_forged_client_0'));

      // Entitlement is STILL false until verified webhook arrives
      const entBefore = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie: freeAdult.cookie });
      assert.equal((entBefore.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, false);

      // Premium checkout requires only its own age-of-majority declaration.
      const minorUser = await registerUser(worker, env, {
        email: 'teen-de@example.com',
        deviceId: 'dev-minor-01',
      });
      const minorCheckout = await apiReq(worker, env, 'POST', '/api/billing/checkout', {
        cookie: minorUser.cookie,
        body: {
          returnUrl: `${ORIGIN}/profile`,
          premiumAgeDeclaration: createPremiumAgeOfMajorityDeclaration(),
        },
      });
      assert.equal(minorCheckout.res.status, 200);

      const missingDeclaration = await apiReq(worker, env, 'POST', '/api/billing/checkout', {
        cookie: freeAdult.cookie,
        body: { returnUrl: `${ORIGIN}/profile` },
      });
      assert.equal(missingDeclaration.res.status, 403);
      assert.equal(missingDeclaration.json.code, 'PREMIUM_AGE_DECLARATION_REQUIRED');

      const invalidDeclaration = await apiReq(worker, env, 'POST', '/api/billing/checkout', {
        cookie: freeAdult.cookie,
        body: {
          returnUrl: `${ORIGIN}/profile`,
          premiumAgeDeclaration: {
            ageOfMajorityConfirmed: true,
            policyVersion: 1,
            declaredAtIso: 'not-a-date',
          },
        },
      });
      assert.equal(invalidDeclaration.res.status, 403);
      assert.equal(invalidDeclaration.json.code, 'PREMIUM_AGE_DECLARATION_REQUIRED');

      const declarationLog = await db
        .prepare("SELECT event_type, metadata_json FROM account_lifecycle_events WHERE user_id = ? AND event_type = 'premium_age_of_majority_declared'")
        .bind(freeAdult.user.userId)
        .all<{ event_type: string; metadata_json: string }>();
      assert.equal(declarationLog.results.length, 2);
      const metadata = JSON.parse(declarationLog.results[0]!.metadata_json) as Record<string, unknown>;
      assert.equal(metadata.ageOfMajorityConfirmed, true);
      assert.equal(metadata.policyVersion, 1);
      assert.equal(metadata.isLegalProofOfAge, false);

      const noPortalCustomer = await apiReq(worker, env, 'POST', '/api/billing/portal', {
        cookie: freeAdult.cookie,
        body: { returnUrl: `${ORIGIN}/profile` },
      });
      assert.equal(noPortalCustomer.res.status, 404);
      assert.equal(noPortalCustomer.json.code, 'BILLING_CUSTOMER_NOT_FOUND');
    } finally {
      db.close();
    }
  });

  it('2b. Fails closed on checkout and portal provider/configuration failures', async () => {
    const portalCustomerKey = (userId: string) => `cus_portal_${userId}`;
    const scenarios: Array<{
      name: string;
      env: Partial<MeridianWorkerEnv>;
      fetchImpl: typeof fetch;
      expectedStatus: number;
      expectedCode: string;
      portal?: boolean;
    }> = [
      {
        name: 'missing checkout configuration',
        env: { STRIPE_SECRET_KEY: undefined },
        fetchImpl: async () => new Response('{}', { status: 200 }),
        expectedStatus: 503,
        expectedCode: 'BILLING_NOT_CONFIGURED',
      },
      {
        name: 'provider checkout API failure',
        env: {},
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: 'Stripe declined the request' } }), { status: 402 }),
        expectedStatus: 502,
        expectedCode: 'PAYMENT_PROVIDER_ERROR',
      },
      {
        name: 'checkout response without URL',
        env: {},
        fetchImpl: async () => new Response(JSON.stringify({ id: 'cs_missing_url' }), { status: 200 }),
        expectedStatus: 502,
        expectedCode: 'PAYMENT_PROVIDER_ERROR',
      },
      {
        name: 'provider portal API failure',
        env: {},
        fetchImpl: async (input) => {
          if (String(input).endsWith('/v1/billing_portal/sessions')) {
            return new Response(JSON.stringify({ error: { message: 'Portal unavailable' } }), { status: 500 });
          }
          return new Response('{}', { status: 404 });
        },
        expectedStatus: 502,
        expectedCode: 'PAYMENT_PROVIDER_ERROR',
        portal: true,
      },
    ];

    for (const scenario of scenarios) {
      const { db, env, worker } = createTestWorker({
        env: {
          BILLING_PROVIDER: 'stripe',
          BILLING_PRODUCT_ID: 'prod_vossan_monthly',
          BILLING_MONTHLY_PRICE_ID: 'price_vossan_monthly',
          BILLING_CURRENCY: 'usd',
          BILLING_DISPLAY_PRICE: '$4.99',
          STRIPE_SECRET_KEY: 'sk_test_123456',
          STRIPE_WEBHOOK_SECRET: 'whsec_test_123456',
          ...scenario.env,
        },
        fetchImpl: scenario.fetchImpl,
      });
      try {
        const { cookie } = await registerUser(worker, env, {
          email: `failure-${encodeURIComponent(scenario.name)}@example.com`,
          deviceId: `dev-failure-${scenarios.indexOf(scenario)}`,
        });
        if (scenario.portal) {
          const me = await apiReq(worker, env, 'GET', '/api/auth/me', { cookie });
          const user = me.json.user as { userId: string } | undefined;
          const userId = user?.userId;
          assert.ok(userId, 'portal failure scenario must resolve the registered user ID');
          await db
            .prepare('INSERT INTO billing_customers (user_id, provider, external_customer_id, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?)')
            .bind(userId, 'stripe', portalCustomerKey(userId), 0, 0)
            .run();
          const res = await apiReq(worker, env, 'POST', '/api/billing/portal', {
            cookie,
            body: { returnUrl: `${ORIGIN}/profile` },
          });
          assert.equal(res.res.status, scenario.expectedStatus, scenario.name);
          assert.equal(res.json.code, scenario.expectedCode, scenario.name);
          assert.equal(res.json.portalUrl, undefined, scenario.name);
          continue;
        }
        const res = await apiReq(worker, env, 'POST', '/api/billing/checkout', {
          cookie,
          body: {
            returnUrl: `${ORIGIN}/profile`,
            premiumAgeDeclaration: createPremiumAgeOfMajorityDeclaration(),
          },
        });
        assert.equal(res.res.status, scenario.expectedStatus, scenario.name);
        assert.equal(res.json.code, scenario.expectedCode, scenario.name);
        assert.equal(res.json.checkoutUrl, undefined, scenario.name);
      } finally {
        db.close();
      }
    }
  });

  it('3. Verifies Stripe HMAC-SHA256 webhooks, idempotency, and full monthly subscription lifecycle', async () => {
    const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    const webhookSecret = 'whsec_test_lifecycle_secret_001';
    const { db, env, worker } = createTestWorker({
      env: {
        BILLING_PROVIDER: 'stripe',
        BILLING_PRODUCT_ID: 'prod_vossan_monthly',
        BILLING_MONTHLY_PRICE_ID: 'price_vossan_monthly',
        BILLING_CURRENCY: 'usd',
        BILLING_DISPLAY_PRICE: '$4.99',
        STRIPE_SECRET_KEY: 'sk_test_lifecycle',
        STRIPE_WEBHOOK_SECRET: webhookSecret,
      },
      nowMs: () => nowMs,
      fetchImpl: async (input) => {
        if (String(input).endsWith('/v1/billing_portal/sessions')) {
          return new Response(
            JSON.stringify({ url: 'https://billing.stripe.com/p/session/test_portal_1' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      },
    });

    const sendSignedWebhook = async (eventObj: Record<string, unknown>, opts?: { secret?: string; timestampSec?: number }) => {
      const rawBody = JSON.stringify(eventObj);
      const sig = await computeStripeWebhookSignatureHeader({
        rawBody,
        secret: opts?.secret ?? webhookSecret,
        timestampSec: opts?.timestampSec ?? Math.floor(nowMs / 1000),
      });
      // Webhooks are server-to-server (no Origin or CSRF header)
      const res = await worker.fetch(
        new Request(`${ORIGIN}/api/billing/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig },
          body: rawBody,
        }),
        env,
      );
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { res, json };
    };

    try {
      const { user, cookie } = await registerUser(worker, env, { email: 'subscriber@example.com', deviceId: 'dev-sub-01' });

      // Invalid signature rejected
      const badSig = await sendSignedWebhook(
        { id: 'evt_bad_sig', type: 'checkout.session.completed', data: { object: {} } },
        { secret: 'whsec_wrong_secret' },
      );
      assert.equal(badSig.res.status, 401);
      assert.equal(badSig.json.code, 'INVALID_WEBHOOK_SIGNATURE');

      // Missing or malformed signature header rejected
      const noSig = await worker.fetch(
        new Request(`${ORIGIN}/api/billing/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'evt_no_sig', type: 'checkout.session.completed', data: { object: {} } }),
        }),
        env,
      );
      assert.equal(noSig.status, 401);
      assert.equal(((await noSig.json()) as { code: string }).code, 'INVALID_WEBHOOK_SIGNATURE');

      const malformedSig = await worker.fetch(
        new Request(`${ORIGIN}/api/billing/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 'v1=deadbeef' },
          body: JSON.stringify({ id: 'evt_malformed_sig', type: 'checkout.session.completed', data: { object: {} } }),
        }),
        env,
      );
      assert.equal(malformedSig.status, 401);
      assert.equal(((await malformedSig.json()) as { code: string }).code, 'INVALID_WEBHOOK_SIGNATURE');

      // Modified signed body cannot reuse the original signature
      const signedOriginal = JSON.stringify({ id: 'evt_tampered', type: 'checkout.session.completed', data: { object: {} } });
      const tamperedSig = await computeStripeWebhookSignatureHeader({
        rawBody: signedOriginal,
        secret: webhookSecret,
        timestampSec: Math.floor(nowMs / 1000),
      });
      const tampered = await worker.fetch(
        new Request(`${ORIGIN}/api/billing/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Stripe-Signature': tamperedSig },
          body: signedOriginal.replace('evt_tampered', 'evt_tampered_modified'),
        }),
        env,
      );
      assert.equal(tampered.status, 401);
      assert.equal(((await tampered.json()) as { code: string }).code, 'INVALID_WEBHOOK_SIGNATURE');

      // Invalid JSON and invalid envelope are rejected before entitlement processing
      for (const [rawBody, expectedCode] of [
        ['{not-json', 'INVALID_JSON'],
        [JSON.stringify({ id: 'evt_no_object', type: 'checkout.session.completed' }), 'INVALID_WEBHOOK_PAYLOAD'],
      ] as const) {
        const sig = await computeStripeWebhookSignatureHeader({
          rawBody,
          secret: webhookSecret,
          timestampSec: Math.floor(nowMs / 1000),
        });
        const res = await worker.fetch(
          new Request(`${ORIGIN}/api/billing/webhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig },
            body: rawBody,
          }),
          env,
        );
        assert.equal(res.status, 400);
        assert.equal(((await res.json()) as { code: string }).code, expectedCode);
      }

      // Unhandled event type is acknowledged but never applied
      const unhandled = await sendSignedWebhook({
        id: 'evt_unhandled',
        type: 'customer.created',
        created: Math.floor(nowMs / 1000),
        data: { object: { id: 'cus_stripe_001' } },
      });
      assert.equal(unhandled.res.status, 200);
      assert.equal(unhandled.json.applied, false);

      // Unpaid checkout completion does not grant Premium
      const unpaid = await sendSignedWebhook({
        id: 'evt_unpaid_checkout',
        type: 'checkout.session.completed',
        created: Math.floor(nowMs / 1000),
        data: {
          object: {
            id: 'cs_unpaid',
            customer: 'cus_stripe_001',
            subscription: 'sub_stripe_001',
            payment_status: 'unpaid',
            client_reference_id: (await registerUser(worker, env, {
              email: 'unpaid@example.com',
              deviceId: 'dev-unpaid-01',
            })).user.userId,
          },
        },
      });
      assert.equal(unpaid.res.status, 200);
      assert.equal(unpaid.json.applied, false);

      // Expired replay timestamp rejected
      const expiredTs = await sendSignedWebhook(
        { id: 'evt_old_ts', type: 'checkout.session.completed', data: { object: {} } },
        { timestampSec: Math.floor(nowMs / 1000) - 600 },
      );
      assert.equal(expiredTs.res.status, 401);
      assert.equal(expiredTs.json.code, 'WEBHOOK_TIMESTAMP_EXPIRED');

      // 1) checkout.session.completed -> activates Premium
      const periodEndSec = Math.floor(nowMs / 1000) + 30 * 24 * 3600;
      const checkoutEvent = {
        id: 'evt_checkout_1',
        type: 'checkout.session.completed',
        created: Math.floor(nowMs / 1000),
        data: {
          object: {
            id: 'cs_1',
            customer: 'cus_stripe_001',
            subscription: 'sub_stripe_001',
            payment_status: 'paid',
            client_reference_id: user.userId,
            metadata: { user_id: user.userId, account_id_hash: user.accountIdHash },
          },
        },
      };
      const w1 = await sendSignedWebhook(checkoutEvent);
      assert.equal(w1.res.status, 200);
      assert.equal(w1.json.applied, true);
      assert.equal(w1.json.duplicate, false);

      // Duplicate webhook delivery -> idempotent no-op
      const w1Dup = await sendSignedWebhook(checkoutEvent);
      assert.equal(w1Dup.res.status, 200);
      assert.equal(w1Dup.json.duplicate, true);
      assert.equal(w1Dup.json.applied, false);

      const entActive = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      assert.equal((entActive.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, true);
      assert.equal((entActive.json.entitlement as { subscriptionStatus: string }).subscriptionStatus, 'active');

      // A valid but older signed event must not regress newer entitlement state
      const stale = await sendSignedWebhook({
        id: 'evt_stale_payment_failed',
        type: 'invoice.payment_failed',
        created: Math.floor(nowMs / 1000) - 120,
        data: { object: { customer: 'cus_stripe_001', subscription: 'sub_stripe_001' } },
      });
      assert.equal(stale.res.status, 200);
      assert.equal(stale.json.applied, false);
      const entAfterStale = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      assert.equal((entAfterStale.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, true);

      // Customer portal session works now that billing_customers row exists
      const portal = await apiReq(worker, env, 'POST', '/api/billing/portal', {
        cookie,
        body: { returnUrl: `${ORIGIN}/profile` },
      });
      assert.equal(portal.res.status, 200);
      assert.equal(portal.json.portalUrl, 'https://billing.stripe.com/p/session/test_portal_1');

      // Portal rejects unsafe return URLs and Stripe API failures without leaking a URL
      const badPortalReturn = await apiReq(worker, env, 'POST', '/api/billing/portal', {
        cookie,
        body: { returnUrl: 'https://evil.example/steal' },
      });
      assert.equal(badPortalReturn.res.status, 400);
      assert.equal(badPortalReturn.json.code, 'INVALID_INPUT');

      // 2) Renewal: invoice.payment_succeeded
      const wRenew = await sendSignedWebhook({
        id: 'evt_renew_1',
        type: 'invoice.payment_succeeded',
        created: Math.floor(nowMs / 1000),
        data: {
          object: {
            customer: 'cus_stripe_001',
            subscription: 'sub_stripe_001',
            lines: { data: [{ period: { start: Math.floor(nowMs / 1000), end: periodEndSec } }] },
          },
        },
      });
      assert.equal(wRenew.res.status, 200);

      // 3) Scheduled cancellation (cancel_at_period_end = true): retains paid access until period end
      const wCancelSched = await sendSignedWebhook({
        id: 'evt_cancel_sched_1',
        type: 'customer.subscription.updated',
        created: Math.floor(nowMs / 1000),
        data: {
          object: {
            id: 'sub_stripe_001',
            customer: 'cus_stripe_001',
            status: 'active',
            cancel_at_period_end: true,
            current_period_end: periodEndSec,
          },
        },
      });
      assert.equal(wCancelSched.res.status, 200);
      const entCancelSched = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      const snapCancel = entCancelSched.json.entitlement as Record<string, unknown>;
      assert.equal(snapCancel.hasPremiumEntitlement, true);
      assert.equal(snapCancel.subscriptionStatus, 'canceled');
      assert.equal(snapCancel.cancelAtPeriodEnd, true);

      // 4) Payment failed -> revokes entitlement immediately (no silent indefinite access)
      const wFail = await sendSignedWebhook({
        id: 'evt_fail_1',
        type: 'invoice.payment_failed',
        created: Math.floor(nowMs / 1000),
        data: {
          object: {
            customer: 'cus_stripe_001',
            subscription: 'sub_stripe_001',
          },
        },
      });
      assert.equal(wFail.res.status, 200);
      const entFailed = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      assert.equal((entFailed.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, false);
      assert.equal((entFailed.json.entitlement as { subscriptionStatus: string }).subscriptionStatus, 'past_due');

      // 5) Re-activate then refund -> revokes entitlement
      await sendSignedWebhook({
        id: 'evt_renew_2',
        type: 'invoice.payment_succeeded',
        created: Math.floor(nowMs / 1000),
        data: { object: { customer: 'cus_stripe_001', subscription: 'sub_stripe_001' } },
      });
      const wRefund = await sendSignedWebhook({
        id: 'evt_refund_1',
        type: 'charge.refunded',
        created: Math.floor(nowMs / 1000),
        data: { object: { customer: 'cus_stripe_001' } },
      });
      assert.equal(wRefund.res.status, 200);
      const entRefunded = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      assert.equal((entRefunded.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, false);

      // 6) Subscription deleted -> expired
      const wExpired = await sendSignedWebhook({
        id: 'evt_deleted_1',
        type: 'customer.subscription.deleted',
        created: Math.floor(nowMs / 1000),
        data: { object: { id: 'sub_stripe_001', customer: 'cus_stripe_001', status: 'canceled' } },
      });
      assert.equal(wExpired.res.status, 200);
      const entExpired = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      assert.equal((entExpired.json.entitlement as { subscriptionStatus: string }).subscriptionStatus, 'expired');

      // Charge disputes revoke access just like refunds
      const wDispute = await sendSignedWebhook({
        id: 'evt_dispute_1',
        type: 'charge.dispute.created',
        created: Math.floor(nowMs / 1000),
        data: { object: { customer: 'cus_stripe_001' } },
      });
      assert.equal(wDispute.res.status, 200);
      const entDisputed = await apiReq(worker, env, 'GET', '/api/entitlements', { cookie });
      assert.equal((entDisputed.json.entitlement as { hasPremiumEntitlement: boolean }).hasPremiumEntitlement, false);

      // Webhooks for unknown users are acknowledged as ignored, never applied
      const unknownUser = await sendSignedWebhook({
        id: 'evt_unknown_user',
        type: 'invoice.payment_succeeded',
        created: Math.floor(nowMs / 1000),
        data: { object: { customer: 'cus_does_not_exist', subscription: 'sub_does_not_exist' } },
      });
      assert.equal(unknownUser.res.status, 200);
      assert.equal(unknownUser.json.applied, false);

      const recorded = await db
        .prepare('SELECT event_type, processing_status, error_code FROM payment_webhook_events WHERE external_event_id = ?')
        .bind('evt_unknown_user')
        .first<{ event_type: string; processing_status: string; error_code: string | null }>();
      assert.equal(recorded?.processing_status, 'ignored');
      assert.equal(recorded?.error_code, 'USER_NOT_FOUND');
    } finally {
      db.close();
    }
  });

  it('4. Demonstrates real two-device sync & cloud backup/restore with integrity checks and cross-account isolation', async () => {
    const nowMs = Date.UTC(2026, 11, 2, 14, 0, 0);
    const webhookSecret = 'whsec_test_two_device';
    const { db, env, worker } = createTestWorker({
      env: {
        BILLING_PROVIDER: 'stripe',
        BILLING_PRODUCT_ID: 'prod_vossan',
        BILLING_MONTHLY_PRICE_ID: 'price_vossan',
        STRIPE_SECRET_KEY: 'sk_test_2dev',
        STRIPE_WEBHOOK_SECRET: webhookSecret,
      },
      nowMs: () => nowMs,
    });

    try {
      // Register Device A & activate Premium via verified webhook
      const devA = await registerUser(worker, env, { email: 'twodev@example.com', deviceId: 'dev-alpha-01' });
      const rawActivate = JSON.stringify({
        id: 'evt_activate_2dev',
        type: 'checkout.session.completed',
        created: Math.floor(nowMs / 1000),
        data: {
          object: {
            customer: 'cus_2dev',
            subscription: 'sub_2dev',
            payment_status: 'paid',
            client_reference_id: devA.user.userId,
            metadata: { user_id: devA.user.userId },
          },
        },
      });
      const sig = await computeStripeWebhookSignatureHeader({
        rawBody: rawActivate,
        secret: webhookSecret,
        timestampSec: Math.floor(nowMs / 1000),
      });
      const actRes = await worker.fetch(
        new Request(`${ORIGIN}/api/billing/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig },
          body: rawActivate,
        }),
        env,
      );
      assert.equal(actRes.status, 200);

      // Sign in on Device B for the same account
      const loginB = await apiReq(worker, env, 'POST', '/api/auth/login', {
        body: {
          email: 'twodev@example.com',
          password: 'StrongPass123!',
          deviceId: 'dev-beta-02',
          deviceLabel: 'Phone PWA',
          platform: 'pwa_mobile',
        },
      });
      assert.equal(loginB.res.status, 200);

      // Verify /api/sync/devices/register and GET /api/sync/devices
      const regSyncB = await apiReq(worker, env, 'POST', '/api/sync/devices/register', {
        cookie: loginB.cookie,
        body: { deviceId: 'dev-beta-02', label: 'Phone PWA', platform: 'pwa_mobile' },
      });
      assert.equal(regSyncB.res.status, 200);

      const listDevs = await apiReq(worker, env, 'GET', '/api/sync/devices', { cookie: devA.cookie });
      assert.equal(listDevs.res.status, 200);
      assert.equal((listDevs.json.devices as unknown[]).length, 2);

      // Device A pushes a real goal change
      const pushA = await apiReq(worker, env, 'POST', '/api/sync/push', {
        cookie: devA.cookie,
        body: {
          deviceId: 'dev-alpha-01',
          syncEpoch: 1,
          cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
          mutations: [
            {
              mutationId: '11111111-1111-4111-8111-111111111111',
              deviceId: 'dev-alpha-01',
              accountIdHash: devA.user.accountIdHash,
              entityType: 'goal',
              entityId: 'goal-cross-device-1',
              op: 'upsert',
              baseVersion: 0,
              syncEpoch: 1,
              clientUpdatedAtMs: nowMs,
              payload: { id: 'goal-cross-device-1', title: 'Ship Vossan Premium', status: 'active' },
            },
          ],
        },
      });
      assert.equal(pushA.res.status, 200);
      assert.equal((pushA.json.accepted as unknown[]).length, 1);

      // Device B pulls and receives Device A's goal change
      const pullB = await apiReq(
        worker,
        env,
        'GET',
        '/api/sync/pull?deviceId=dev-beta-02&syncEpoch=1&afterServerSeq=0',
        { cookie: loginB.cookie },
      );
      assert.equal(pullB.res.status, 200);
      const records = pullB.json.changes as Array<{ entityId: string; payload?: { title?: string } }>;
      assert.equal(records.length, 1);
      assert.equal(records[0].entityId, 'goal-cross-device-1');
      assert.equal(records[0].payload?.title, 'Ship Vossan Premium');

      // Cloud Backup: initial + incremental + preview + restore + integrity tamper detection
      const bkp1 = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: devA.cookie,
        body: {
          deviceId: 'dev-alpha-01',
          backupType: 'initial',
          payload: { goals: [{ id: 'goal-cross-device-1', title: 'Ship Vossan Premium' }], habits: [] },
        },
      });
      assert.equal(bkp1.res.status, 201);
      const backup1 = bkp1.json.backup as { backupId: string; backupVersion: number; checksumSha256: string };
      assert.equal(backup1.backupVersion, 1);

      const bkp2 = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: loginB.cookie,
        body: {
          deviceId: 'dev-beta-02',
          backupType: 'incremental',
          parentBackupId: backup1.backupId,
          payload: { goals: [{ id: 'goal-cross-device-1', title: 'Ship Vossan Premium v2' }] },
        },
      });
      assert.equal(bkp2.res.status, 201);
      const backup2 = bkp2.json.backup as { backupId: string; backupVersion: number; parentBackupId: string };
      assert.equal(backup2.backupVersion, 2);
      assert.equal(backup2.parentBackupId, backup1.backupId);

      // Restore preview + full restore
      const preview = await apiReq(worker, env, 'GET', `/api/backups/${backup2.backupId}?preview=true`, {
        cookie: devA.cookie,
      });
      assert.equal(preview.res.status, 200);
      assert.equal((preview.json.backup as { integrityVerified: boolean }).integrityVerified, true);
      assert.equal((preview.json.backup as { payload?: unknown }).payload, undefined);

      const fullRestore = await apiReq(worker, env, 'GET', `/api/backups/${backup2.backupId}`, {
        cookie: devA.cookie,
      });
      assert.equal(fullRestore.res.status, 200);
      assert.equal(
        ((fullRestore.json.backup as { payload: { goals: Array<{ title: string }> } }).payload.goals[0]).title,
        'Ship Vossan Premium v2',
      );

      // Cross-account isolation: User B cannot read or delete User A's backup
      const otherUser = await registerUser(worker, env, { email: 'other@example.com', deviceId: 'dev-other-01' });
      // Grant otherUser entitlement so they pass entitlement gate and test object-level ownership
      await db.prepare('UPDATE users SET has_premium_entitlement = 1 WHERE user_id = ?').bind(otherUser.user.userId).run();
      const crossRead = await apiReq(worker, env, 'GET', `/api/backups/${backup1.backupId}`, { cookie: otherUser.cookie });
      assert.equal(crossRead.res.status, 404);
      const crossDel = await apiReq(worker, env, 'DELETE', `/api/backups/${backup1.backupId}`, { cookie: otherUser.cookie });
      assert.equal(crossDel.res.status, 404);

      // Integrity tamper check: mutate payload_json in D1 -> restore fails with 409 BACKUP_INTEGRITY_FAILED
      await db
        .prepare('UPDATE cloud_backups SET payload_json = ? WHERE backup_id = ?')
        .bind('{"tampered":true}', backup1.backupId)
        .run();
      const tamperedRestore = await apiReq(worker, env, 'GET', `/api/backups/${backup1.backupId}`, {
        cookie: devA.cookie,
      });
      assert.equal(tamperedRestore.res.status, 409);
      assert.equal(tamperedRestore.json.code, 'BACKUP_INTEGRITY_FAILED');

      // Delete backup2
      const delBkp2 = await apiReq(worker, env, 'DELETE', `/api/backups/${backup2.backupId}`, { cookie: devA.cookie });
      assert.equal(delBkp2.res.status, 200);

      // PR4 backup safety: parent with children cannot be deleted (409), and
      // a backup whose schema is newer than the server supports fails closed.
      const bkp3 = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: devA.cookie,
        body: {
          deviceId: 'dev-alpha-01',
          backupType: 'initial',
          schemaVersion: 7,
          payload: { goals: [{ id: 'goal-cross-device-1', title: 'Ship Vossan Premium v3' }] },
        },
      });
      assert.equal(bkp3.res.status, 201);
      const backup3 = bkp3.json.backup as { backupId: string; backupVersion: number };
      const bkp4 = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: devA.cookie,
        body: {
          deviceId: 'dev-alpha-01',
          backupType: 'incremental',
          parentBackupId: backup3.backupId,
          payload: { goals: [{ id: 'goal-cross-device-1', title: 'Ship Vossan Premium v4' }] },
        },
      });
      assert.equal(bkp4.res.status, 201);
      const backup4 = bkp4.json.backup as { backupId: string; backupVersion: number };
      const delParentBlocked = await apiReq(worker, env, 'DELETE', `/api/backups/${backup3.backupId}`, { cookie: devA.cookie });
      assert.equal(delParentBlocked.res.status, 409);
      assert.equal(delParentBlocked.json.code, 'BACKUP_HAS_CHILDREN');
      const delBkp4 = await apiReq(worker, env, 'DELETE', `/api/backups/${backup4.backupId}`, { cookie: devA.cookie });
      assert.equal(delBkp4.res.status, 200);
      const delBkp3 = await apiReq(worker, env, 'DELETE', `/api/backups/${backup3.backupId}`, { cookie: devA.cookie });
      assert.equal(delBkp3.res.status, 200);

      // Restore fails closed when the stored schema is newer than supported.
      const bkp5 = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: devA.cookie,
        body: {
          deviceId: 'dev-alpha-01',
          backupType: 'initial',
          schemaVersion: 7,
          payload: { goals: [{ id: 'goal-cross-device-1', title: 'Ship Vossan Premium v5' }] },
        },
      });
      assert.equal(bkp5.res.status, 201);
      const backup5 = bkp5.json.backup as { backupId: string; backupVersion: number };
      await db
        .prepare('UPDATE cloud_backups SET schema_version = 99 WHERE backup_id = ?')
        .bind(backup5.backupId)
        .run();
      const futureRestore = await apiReq(worker, env, 'GET', `/api/backups/${backup5.backupId}`, { cookie: devA.cookie });
      assert.equal(futureRestore.res.status, 400);
      assert.equal(futureRestore.json.code, 'UNSUPPORTED_SCHEMA_VERSION');
      const delBkp5 = await apiReq(worker, env, 'DELETE', `/api/backups/${backup5.backupId}`, { cookie: devA.cookie });
      assert.equal(delBkp5.res.status, 200);

      // Concurrent creates both succeed with distinct versions (retry loop).
      const [concA, concB] = await Promise.all([
        apiReq(worker, env, 'POST', '/api/backups', {
          cookie: devA.cookie,
          body: { deviceId: 'dev-alpha-01', backupType: 'initial', payload: { goals: [] } },
        }),
        apiReq(worker, env, 'POST', '/api/backups', {
          cookie: devA.cookie,
          body: { deviceId: 'dev-alpha-01', backupType: 'initial', payload: { goals: [] } },
        }),
      ]);
      assert.equal(concA.res.status, 201);
      assert.equal(concB.res.status, 201);
      const concVersions = [
        (concA.json.backup as { backupVersion: number }).backupVersion,
        (concB.json.backup as { backupVersion: number }).backupVersion,
      ].sort((a, b) => a - b);
      assert.equal(concVersions[1] - concVersions[0], 1);

      // Revoke Device A via DELETE /api/sync/devices/:deviceId
      const revA = await apiReq(worker, env, 'DELETE', '/api/sync/devices/dev-alpha-01', { cookie: loginB.cookie });
      assert.equal(revA.res.status, 200);
      assert.equal(revA.json.revoked, true);

      // Account deletion cleans up remaining cloud_backups, subscriptions, and billing_customers
      const delAcct = await apiReq(worker, env, 'DELETE', '/api/account', {
        cookie: loginB.cookie,
        body: { confirm: true },
      });
      assert.equal(delAcct.res.status, 200);
      const remainingBackups = await db
        .prepare('SELECT COUNT(*) AS c FROM cloud_backups WHERE user_id = ?')
        .bind(devA.user.userId)
        .first<{ c: number }>();
      const remainingSubs = await db
        .prepare('SELECT COUNT(*) AS c FROM subscriptions WHERE user_id = ?')
        .bind(devA.user.userId)
        .first<{ c: number }>();
      assert.equal(Number(remainingBackups?.c ?? -1), 0);
      assert.equal(Number(remainingSubs?.c ?? -1), 0);
    } finally {
      db.close();
    }
  });

  it('5. Rejects oversized and unsupported cloud backups while preserving existing records', async () => {
    const { db, env, worker } = createTestWorker();
    try {
      const user = await registerUser(worker, env, { email: 'backup-limits@example.com', deviceId: 'dev-limit-01' });
      await db.prepare('UPDATE users SET has_premium_entitlement = 1 WHERE user_id = ?').bind(user.user.userId).run();

      const oversized = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: user.cookie,
        body: {
          deviceId: 'dev-limit-01',
          backupType: 'initial',
          payload: { blob: 'x'.repeat(2 * 1024 * 1024 + 1) },
        },
      });
      assert.equal(oversized.res.status, 413);
      assert.equal(oversized.json.code, 'BACKUP_TOO_LARGE');

      const unsupported = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: user.cookie,
        body: {
          deviceId: 'dev-limit-01',
          backupType: 'initial',
          schemaVersion: 99,
          payload: { habits: [] },
        },
      });
      assert.equal(unsupported.res.status, 400);
      assert.equal(unsupported.json.code, 'UNSUPPORTED_SCHEMA_VERSION');

      const stored = await db
        .prepare('SELECT COUNT(*) AS c FROM cloud_backups WHERE user_id = ?')
        .bind(user.user.userId)
        .first<{ c: number }>();
      assert.equal(Number(stored?.c ?? -1), 0, 'rejected payloads must not be persisted');

      const valid = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: user.cookie,
        body: {
          deviceId: 'dev-limit-01',
          backupType: 'initial',
          payload: { schemaVersion: 7, exportedAt: new Date().toISOString(), appName: 'Vossan AI', data: { habits: [] } },
        },
      });
      assert.equal(valid.res.status, 201);
    } finally {
      db.close();
    }
  });

  it('6. Requires entitlement and a registered device for backup creation, export, and deletion', async () => {
    const { db, env, worker } = createTestWorker();
    try {
      const user = await registerUser(worker, env, { email: 'entitlement@example.com', deviceId: 'dev-ent-01' });
      const denyCreate = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: user.cookie,
        body: { deviceId: 'dev-ent-01', backupType: 'initial', payload: { habits: [] } },
      });
      assert.equal(denyCreate.res.status, 403);
      assert.equal(denyCreate.json.code, 'PREMIUM_ENTITLEMENT_REQUIRED');

      await db.prepare('UPDATE users SET has_premium_entitlement = 1 WHERE user_id = ?').bind(user.user.userId).run();
      const denyDevice = await apiReq(worker, env, 'POST', '/api/backups', {
        cookie: user.cookie,
        body: { deviceId: 'dev-unregistered', backupType: 'initial', payload: { habits: [] } },
      });
      assert.equal(denyDevice.res.status, 403);
      assert.equal(denyDevice.json.code, 'DEVICE_SESSION_MISMATCH');

      const preview = await apiReq(worker, env, 'GET', '/api/backups/bkp_missing?preview=true', { cookie: user.cookie });
      assert.equal(preview.res.status, 404);
      const deleteMissing = await apiReq(worker, env, 'DELETE', '/api/backups/bkp_missing', { cookie: user.cookie });
      assert.equal(deleteMissing.res.status, 404);

      const noOrigin = await worker.fetch(
        new Request(`${ORIGIN}/api/backups`, {
          method: 'GET',
          headers: { Cookie: user.cookie, Origin: 'https://evil.example' },
        }),
        env,
      );
      assert.equal(noOrigin.status, 403);
    } finally {
      db.close();
    }
  });
});
