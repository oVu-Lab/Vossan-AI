/**
 * Paid Monthly Billing & Subscription Lifecycle Service (L2 Server, Cloudflare Workers + D1).
 *
 * Implements:
 * - Centralized, server-controlled monthly billing configuration (never hardcoded in client)
 * - Stripe Hosted Checkout (`mode=subscription`, monthly price ID controlled by server env)
 * - Stripe Customer Portal for self-service cancellation & payment management
 * - Web-Crypto HMAC-SHA256 Stripe webhook signature verification with replay tolerance
 * - Idempotent webhook processing (`payment_webhook_events`) and atomic D1 state transitions
 *   across `subscriptions`, `billing_customers`, `premium_entitlements`, `entitlement_events`,
 *   `users`, and `account_lifecycle_events`
 * - Versioned age-of-majority self-declaration check before checkout session creation
 *
 * Security invariants:
 * - Pure Web Standards only (zero `node:*` imports; Cloudflare Workers bundle safe).
 * - Never grants Premium from a browser redirect or client-supplied payload.
 * - Never trusts client-supplied amounts, prices, or user IDs.
 * - Never stores raw payment card numbers or payment credentials in D1.
 */

import { evaluatePremiumPurchaseEligibility } from '../../domain/eligibility';
import { isOriginAllowed, parseAllowedOrigins } from '../security/corsAndCsrf';
import { constantTimeEqual, generateSessionId, sha256Hex } from '../security/cryptoUtils';
import type {
  AuthenticatedAccount,
  BillingPublicConfig,
  ServerEntitlementSnapshot,
  SubscriptionLifecycleEventType,
  SubscriptionStatus,
} from '../../domain/premiumContracts';
import { getServerEntitlementSnapshot } from './authService';
import type { D1DatabaseLike, MeridianWorkerEnv } from './types';

const TEXT_ENCODER = new TextEncoder();
const DEFAULT_STRIPE_API_BASE = 'https://api.stripe.com';
const WEBHOOK_TOLERANCE_SEC = 300; // 5 minutes replay protection window

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export interface ResolvedServerBillingConfig {
  readonly provider: 'stripe' | null;
  readonly productId: string | null;
  readonly monthlyPriceId: string | null;
  readonly currency: string | null;
  readonly displayPrice: string | null;
  readonly stripeSecretKey: string | null;
  readonly webhookSecret: string | null;
  readonly stripeApiBaseUrl: string;
  readonly available: boolean;
  readonly unavailableReason: string | null;
}

export function resolveServerBillingConfig(env: MeridianWorkerEnv): ResolvedServerBillingConfig {
  const rawProvider = (env.BILLING_PROVIDER ?? '').trim().toLowerCase();
  const provider = rawProvider === 'stripe' ? 'stripe' : null;
  const productId = (env.BILLING_PRODUCT_ID ?? '').trim() || null;
  const monthlyPriceId = (env.BILLING_MONTHLY_PRICE_ID ?? '').trim() || null;
  const currency = (env.BILLING_CURRENCY ?? '').trim().toLowerCase() || null;
  const displayPrice = (env.BILLING_DISPLAY_PRICE ?? '').trim() || null;
  const stripeSecretKey = (env.STRIPE_SECRET_KEY ?? '').trim() || null;
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET ?? env.PAYMENT_WEBHOOK_SECRET ?? '').trim() || null;
  const stripeApiBaseUrl = ((env.STRIPE_API_BASE_URL ?? '').trim() || DEFAULT_STRIPE_API_BASE).replace(/\/+$/, '');

  let unavailableReason: string | null = null;
  if (!provider) {
    unavailableReason = 'Paid Premium billing is not configured in this environment yet.';
  } else if (!stripeSecretKey || !webhookSecret) {
    unavailableReason = 'Payment provider API and webhook credentials are not configured yet.';
  } else if (!productId || !monthlyPriceId) {
    unavailableReason = 'An operator-approved monthly product and price ID have not been configured yet.';
  }

  return {
    provider,
    productId,
    monthlyPriceId,
    currency,
    displayPrice: unavailableReason ? null : displayPrice,
    stripeSecretKey,
    webhookSecret,
    stripeApiBaseUrl,
    available: unavailableReason === null,
    unavailableReason,
  };
}

export function getBillingPublicConfig(env: MeridianWorkerEnv): BillingPublicConfig {
  const cfg = resolveServerBillingConfig(env);
  return {
    provider: cfg.provider,
    available: cfg.available,
    billingInterval: 'month',
    currency: cfg.available ? cfg.currency : null,
    displayPrice: cfg.available ? cfg.displayPrice : null,
    productIdConfigured: Boolean(cfg.productId),
    priceIdConfigured: Boolean(cfg.monthlyPriceId),
    portalSupported: cfg.available,
    unavailableReason: cfg.unavailableReason,
  };
}

/**
 * Validates that a client-provided return URL stays on the same origin or an explicitly allowed origin.
 * Prevents open redirects after checkout or billing portal exit.
 */
export function resolveSafeReturnUrl(
  rawReturnUrl: string | undefined,
  requestOrigin: string,
  env: MeridianWorkerEnv,
  fallbackPath: string,
): { ok: true; url: string } | { ok: false; message: string } {
  const environment = (env.ENVIRONMENT ?? 'development').trim().toLowerCase();
  const parsedAllowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS, environment);
  const normalizedRequestOrigin = requestOrigin.trim().replace(/\/+$/, '').toLowerCase();

  if (!rawReturnUrl || !rawReturnUrl.trim()) {
    return { ok: true, url: `${requestOrigin}${fallbackPath}` };
  }

  try {
    const parsed = new URL(rawReturnUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, message: 'Return URL must use http or https.' };
    }
    const parsedOrigin = parsed.origin.toLowerCase();
    const isSameOrigin = parsedOrigin === normalizedRequestOrigin;
    if (!isSameOrigin && !isOriginAllowed(parsedOrigin, parsedAllowedOrigins, environment)) {
      return { ok: false, message: 'Return URL origin is not allowed.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, message: 'Return URL must be a valid absolute URL.' };
  }
}

export async function computeStripeWebhookSignatureHeader(params: {
  rawBody: string;
  secret: string;
  timestampSec: number;
}): Promise<string> {
  const signedPayload = `${params.timestampSec}.${params.rawBody}`;
  const sig = await hmacSha256Hex(params.secret, signedPayload);
  return `t=${params.timestampSec},v1=${sig}`;
}

export async function verifyStripeWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
  nowMs?: number;
  toleranceSec?: number;
}): Promise<{ ok: true; timestampSec: number } | { ok: false; code: string; message: string }> {
  const header = params.signatureHeader.trim();
  if (!header) {
    return { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Missing Stripe-Signature header.' };
  }
  const parts = header.split(',').map((p) => p.trim());
  let timestampSec: number | null = null;
  const v1Signatures: string[] = [];

  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === 't') {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestampSec = parsed;
      }
    } else if (key === 'v1' && /^[0-9a-f]{64}$/i.test(val)) {
      v1Signatures.push(val.toLowerCase());
    }
  }

  if (timestampSec === null || v1Signatures.length === 0) {
    return { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Malformed Stripe-Signature header.' };
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const tolerance = params.toleranceSec ?? WEBHOOK_TOLERANCE_SEC;
  if (Math.abs(nowSec - timestampSec) > tolerance) {
    return {
      ok: false,
      code: 'WEBHOOK_TIMESTAMP_EXPIRED',
      message: 'Webhook signature timestamp is outside the allowed replay window.',
    };
  }

  const expectedSig = await hmacSha256Hex(params.webhookSecret, `${timestampSec}.${params.rawBody}`);
  const matched = v1Signatures.some((candidate) => constantTimeEqual(candidate, expectedSig));
  if (!matched) {
    return { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Webhook signature verification failed.' };
  }

  return { ok: true, timestampSec };
}

async function recordPremiumAgeDeclaration(
  db: D1DatabaseLike,
  user: AuthenticatedAccount,
  declaration: unknown,
  nowMs?: number,
): Promise<void> {
  const record = declaration as { policyVersion: number; declaredAtIso: string };
  const resolvedNowMs = nowMs ?? Date.now();
  const declaredAtMs = Date.parse(record.declaredAtIso);
  await db
    .prepare(
      `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
       VALUES (?, ?, ?, 'premium_age_of_majority_declared', ?, ?)`,
    )
    .bind(
      `evt_${generateSessionId().slice(0, 16)}`,
      user.userId,
      user.accountIdHash,
      JSON.stringify({
        ageOfMajorityConfirmed: true,
        policyVersion: record.policyVersion,
        declaredAtIso: record.declaredAtIso,
        assuranceLevel: 'self_declared',
        isLegalProofOfAge: false,
      }),
      Number.isFinite(declaredAtMs) ? declaredAtMs : resolvedNowMs,
    )
    .run();
}

export async function createStripeCheckoutSession(params: {
  db: D1DatabaseLike;
  env: MeridianWorkerEnv;
  user: AuthenticatedAccount;
  returnUrl?: string;
  requestOrigin: string;
  premiumAgeDeclaration?: unknown;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<
  | { ok: true; checkoutUrl: string; sessionId: string; provider: 'stripe' }
  | { ok: false; status: number; code: string; message: string }
> {
  // Paid Premium is gated off at launch: checkout is unavailable until the
  // operator explicitly enables it (ENABLE_PAID_PREMIUM=true) AND Stripe is
  // configured. Fail closed with a stable code, never a live checkout.
  if (params.env.ENABLE_PAID_PREMIUM !== 'true') {
    return {
      ok: false,
      status: 503,
      code: 'paid_premium_unavailable',
      message: 'Paid Premium is not available yet. Free Premium remains free during the preview period.',
    };
  }
  const cfg = resolveServerBillingConfig(params.env);
  if (!cfg.available || !cfg.stripeSecretKey || !cfg.monthlyPriceId) {
    return {
      ok: false,
      status: 503,
      code: 'BILLING_NOT_CONFIGURED',
      message: cfg.unavailableReason ?? 'Premium purchasing is currently unavailable.',
    };
  }

  const purchaseEligibility = evaluatePremiumPurchaseEligibility(params.premiumAgeDeclaration);
  if (!purchaseEligibility.allowed) {
    return {
      ok: false,
      status: 403,
      code: purchaseEligibility.reasonCode ?? 'PREMIUM_AGE_DECLARATION_REQUIRED',
      message: purchaseEligibility.notice,
    };
  }

  await recordPremiumAgeDeclaration(params.db, params.user, params.premiumAgeDeclaration, params.nowMs);

  const safeReturn = resolveSafeReturnUrl(params.returnUrl, params.requestOrigin, params.env, '/profile');
  if (!safeReturn.ok) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: safeReturn.message };
  }

  const successUrl = new URL(safeReturn.url);
  successUrl.searchParams.set('billing', 'checkout_return');
  const cancelUrl = new URL(safeReturn.url);
  cancelUrl.searchParams.set('billing', 'checkout_canceled');

  // Reuse existing Stripe customer reference if present
  const existingCustomer = await params.db
    .prepare('SELECT external_customer_id FROM billing_customers WHERE user_id = ? AND provider = ? LIMIT 1')
    .bind(params.user.userId, 'stripe')
    .first<{ external_customer_id: string }>();

  const form = new URLSearchParams();
  form.set('mode', 'subscription');
  form.set('line_items[0][price]', cfg.monthlyPriceId);
  form.set('line_items[0][quantity]', '1');
  form.set('client_reference_id', params.user.userId);
  form.set('success_url', successUrl.toString());
  form.set('cancel_url', cancelUrl.toString());
  form.set('metadata[user_id]', params.user.userId);
  form.set('metadata[account_id_hash]', params.user.accountIdHash);
  form.set('subscription_data[metadata][user_id]', params.user.userId);
  form.set('subscription_data[metadata][account_id_hash]', params.user.accountIdHash);
  if (existingCustomer?.external_customer_id) {
    form.set('customer', existingCustomer.external_customer_id);
  } else {
    form.set('customer_email', params.user.email);
  }

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const res = await fetchFn(`${cfg.stripeApiBaseUrl}/v1/checkout/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.stripeSecretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };

  if (!res.ok || !data.url || !data.id) {
    return {
      ok: false,
      status: 502,
      code: 'PAYMENT_PROVIDER_ERROR',
      message: data.error?.message || 'Unable to start checkout with the payment provider.',
    };
  }

  return {
    ok: true,
    checkoutUrl: data.url,
    sessionId: data.id,
    provider: 'stripe',
  };
}

export async function createStripeBillingPortalSession(params: {
  db: D1DatabaseLike;
  env: MeridianWorkerEnv;
  user: AuthenticatedAccount;
  returnUrl?: string;
  requestOrigin: string;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; portalUrl: string; provider: 'stripe' }
  | { ok: false; status: number; code: string; message: string }
> {
  // Paid Premium is gated off at launch, matching checkout: the portal is
  // unavailable until the operator explicitly enables it
  // (ENABLE_PAID_PREMIUM=true). Fail closed with the same stable code.
  if (params.env.ENABLE_PAID_PREMIUM !== 'true') {
    return {
      ok: false,
      status: 503,
      code: 'paid_premium_unavailable',
      message: 'Paid Premium is not available yet. Free Premium remains free during the preview period.',
    };
  }
  const cfg = resolveServerBillingConfig(params.env);
  if (!cfg.available || !cfg.stripeSecretKey) {
    return {
      ok: false,
      status: 503,
      code: 'BILLING_NOT_CONFIGURED',
      message: cfg.unavailableReason ?? 'Billing management is currently unavailable.',
    };
  }

  const customer = await params.db
    .prepare('SELECT external_customer_id FROM billing_customers WHERE user_id = ? AND provider = ? LIMIT 1')
    .bind(params.user.userId, 'stripe')
    .first<{ external_customer_id: string }>();

  if (!customer?.external_customer_id) {
    return {
      ok: false,
      status: 404,
      code: 'BILLING_CUSTOMER_NOT_FOUND',
      message: 'No active billing customer record was found for this account.',
    };
  }

  const safeReturn = resolveSafeReturnUrl(params.returnUrl, params.requestOrigin, params.env, '/profile');
  if (!safeReturn.ok) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: safeReturn.message };
  }

  const form = new URLSearchParams();
  form.set('customer', customer.external_customer_id);
  form.set('return_url', safeReturn.url);

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const res = await fetchFn(`${cfg.stripeApiBaseUrl}/v1/billing_portal/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.stripeSecretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    error?: { message?: string };
  };

  if (!res.ok || !data.url) {
    return {
      ok: false,
      status: 502,
      code: 'PAYMENT_PROVIDER_ERROR',
      message: data.error?.message || 'Unable to open the billing management portal.',
    };
  }

  return { ok: true, portalUrl: data.url, provider: 'stripe' };
}

interface StripeWebhookEventShape {
  id?: string;
  type?: string;
  created?: number;
  data?: {
    object?: Record<string, unknown>;
  };
}

function unixSecToIso(val: unknown): string | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return new Date(val * 1000).toISOString();
  }
  return null;
}

function readString(obj: Record<string, unknown> | undefined, key: string): string | null {
  const v = obj?.[key];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function readMetadata(obj: Record<string, unknown> | undefined): Record<string, unknown> {
  const m = obj?.metadata;
  return m && typeof m === 'object' && !Array.isArray(m) ? (m as Record<string, unknown>) : {};
}

async function resolveWebhookTargetUser(params: {
  db: D1DatabaseLike;
  userIdHint: string | null;
  accountIdHashHint: string | null;
  externalCustomerId: string | null;
  externalSubscriptionId: string | null;
}): Promise<{ user_id: string; account_id_hash: string } | null> {
  if (params.userIdHint) {
    const row = await params.db
      .prepare("SELECT user_id, account_id_hash FROM users WHERE user_id = ? AND status = 'active' LIMIT 1")
      .bind(params.userIdHint)
      .first<{ user_id: string; account_id_hash: string }>();
    if (row) return row;
  }
  if (params.accountIdHashHint) {
    const row = await params.db
      .prepare("SELECT user_id, account_id_hash FROM users WHERE account_id_hash = ? AND status = 'active' LIMIT 1")
      .bind(params.accountIdHashHint)
      .first<{ user_id: string; account_id_hash: string }>();
    if (row) return row;
  }
  if (params.externalSubscriptionId) {
    const row = await params.db
      .prepare(
        `SELECT u.user_id, u.account_id_hash
         FROM subscriptions s
         JOIN users u ON u.user_id = s.user_id
         WHERE s.provider = 'stripe' AND s.external_subscription_id = ? AND u.status = 'active'
         LIMIT 1`,
      )
      .bind(params.externalSubscriptionId)
      .first<{ user_id: string; account_id_hash: string }>();
    if (row) return row;
  }
  if (params.externalCustomerId) {
    const row = await params.db
      .prepare(
        `SELECT u.user_id, u.account_id_hash
         FROM billing_customers c
         JOIN users u ON u.user_id = c.user_id
         WHERE c.provider = 'stripe' AND c.external_customer_id = ? AND u.status = 'active'
         LIMIT 1`,
      )
      .bind(params.externalCustomerId)
      .first<{ user_id: string; account_id_hash: string }>();
    if (row) return row;
  }
  return null;
}

export async function processStripeWebhook(params: {
  db: D1DatabaseLike;
  env: MeridianWorkerEnv;
  rawBody: string;
  signatureHeader: string;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      duplicate: boolean;
      applied: boolean;
      eventId: string;
      eventType: string;
      entitlement?: ServerEntitlementSnapshot | null;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const cfg = resolveServerBillingConfig(params.env);
  if (!cfg.webhookSecret) {
    return {
      ok: false,
      status: 503,
      code: 'WEBHOOK_NOT_CONFIGURED',
      message: 'Payment webhook verification secret is not configured in this environment.',
    };
  }

  const sigCheck = await verifyStripeWebhookSignature({
    rawBody: params.rawBody,
    signatureHeader: params.signatureHeader,
    webhookSecret: cfg.webhookSecret,
    nowMs,
  });
  if (!sigCheck.ok) {
    return { ok: false, status: 401, code: sigCheck.code, message: sigCheck.message };
  }

  let event: StripeWebhookEventShape;
  try {
    event = JSON.parse(params.rawBody) as StripeWebhookEventShape;
  } catch {
    return { ok: false, status: 400, code: 'INVALID_JSON', message: 'Webhook payload is not valid JSON.' };
  }

  const eventId = typeof event.id === 'string' ? event.id.trim() : '';
  const eventType = typeof event.type === 'string' ? event.type.trim() : '';
  const obj = event.data?.object;
  if (!eventId || !eventType || !obj || typeof obj !== 'object') {
    return { ok: false, status: 400, code: 'INVALID_WEBHOOK_PAYLOAD', message: 'Webhook event missing id, type, or data.object.' };
  }

  // Idempotency check: if already recorded in payment_webhook_events, acknowledge without re-applying.
  const existing = await params.db
    .prepare('SELECT external_event_id, processing_status FROM payment_webhook_events WHERE provider = ? AND external_event_id = ? LIMIT 1')
    .bind('stripe', eventId)
    .first<{ external_event_id: string; processing_status: string }>();
  if (existing) {
    return { ok: true, duplicate: true, applied: false, eventId, eventType };
  }

  const payloadSha256 = await sha256Hex(params.rawBody);
  const occurredAtIso = unixSecToIso(event.created) ?? new Date(nowMs).toISOString();
  const metadata = readMetadata(obj);
  const userIdHint = readString(metadata, 'user_id') ?? readString(obj, 'client_reference_id');
  const accountIdHashHint = readString(metadata, 'account_id_hash');
  const externalCustomerId = readString(obj, 'customer');
  const externalSubscriptionId =
    eventType.startsWith('customer.subscription.')
      ? readString(obj, 'id')
      : readString(obj, 'subscription');

  const targetUser = await resolveWebhookTargetUser({
    db: params.db,
    userIdHint,
    accountIdHashHint,
    externalCustomerId,
    externalSubscriptionId,
  });

  if (!targetUser) {
    await params.db
      .prepare(
        `INSERT INTO payment_webhook_events
         (provider, external_event_id, event_type, user_id, processing_status, payload_sha256, error_code, received_at_ms, processed_at_ms)
         VALUES ('stripe', ?, ?, NULL, 'ignored', ?, 'USER_NOT_FOUND', ?, ?)`,
      )
      .bind(eventId, eventType, payloadSha256, nowMs, nowMs)
      .run();
    return { ok: true, duplicate: false, applied: false, eventId, eventType, entitlement: null };
  }

  // Derive authoritative state transition
  let nextHasEntitlement: 0 | 1 | null = null;
  let nextSubStatus: SubscriptionStatus | null = null;
  let nextSubTableStatus: 'incomplete' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'expired' | null = null;
  let cancelAtPeriodEnd: 0 | 1 = obj.cancel_at_period_end === true ? 1 : 0;
  let lifecycleType: SubscriptionLifecycleEventType | null = null;
  let periodStartIso = unixSecToIso(obj.current_period_start);
  let periodEndIso = unixSecToIso(obj.current_period_end);
  let canceledAtIso = unixSecToIso(obj.canceled_at);
  let endedAtIso = unixSecToIso(obj.ended_at);

  // Extract period end from invoice lines if present
  if (!periodEndIso && obj.lines && typeof obj.lines === 'object') {
    const lineData = (obj.lines as { data?: Array<{ period?: { start?: number; end?: number } }> }).data;
    if (Array.isArray(lineData) && lineData[0]?.period) {
      periodStartIso = periodStartIso ?? unixSecToIso(lineData[0].period.start);
      periodEndIso = unixSecToIso(lineData[0].period.end);
    }
  }

  if (eventType === 'checkout.session.completed') {
    const paymentStatus = readString(obj, 'payment_status');
    if (paymentStatus === 'paid' || paymentStatus === 'no_payment_required') {
      nextHasEntitlement = 1;
      nextSubStatus = 'active';
      nextSubTableStatus = 'active';
      lifecycleType = 'subscription_created';
    }
  } else if (eventType === 'customer.subscription.created' || eventType === 'customer.subscription.updated') {
    const rawStatus = readString(obj, 'status') ?? '';
    const periodEndMs = periodEndIso ? Date.parse(periodEndIso) : NaN;
    const stillInPaidPeriod = Number.isFinite(periodEndMs) ? periodEndMs > nowMs : true;

    if (rawStatus === 'active' || rawStatus === 'trialing') {
      if (cancelAtPeriodEnd === 1) {
        // Canceled at period end: retain paid access until verified period end
        nextHasEntitlement = stillInPaidPeriod ? 1 : 0;
        nextSubStatus = stillInPaidPeriod ? 'canceled' : 'expired';
        nextSubTableStatus = rawStatus === 'trialing' ? 'trialing' : 'active';
        lifecycleType = stillInPaidPeriod ? 'subscription_canceled' : 'subscription_expired';
      } else {
        nextHasEntitlement = 1;
        nextSubStatus = 'active';
        nextSubTableStatus = rawStatus === 'trialing' ? 'trialing' : 'active';
        lifecycleType = eventType === 'customer.subscription.created' ? 'subscription_created' : 'subscription_renewed';
      }
    } else if (rawStatus === 'past_due' || rawStatus === 'unpaid' || rawStatus === 'incomplete') {
      // Failed renewal must NOT grant indefinite Premium access
      nextHasEntitlement = 0;
      nextSubStatus = 'past_due';
      nextSubTableStatus = rawStatus;
      lifecycleType = 'entitlement_revoked';
    } else if (rawStatus === 'canceled') {
      nextHasEntitlement = 0;
      nextSubStatus = 'expired';
      nextSubTableStatus = 'canceled';
      endedAtIso = endedAtIso ?? occurredAtIso;
      lifecycleType = 'subscription_expired';
    }
  } else if (eventType === 'invoice.payment_succeeded') {
    nextHasEntitlement = 1;
    nextSubStatus = 'active';
    nextSubTableStatus = 'active';
    cancelAtPeriodEnd = 0;
    lifecycleType = 'subscription_renewed';
  } else if (eventType === 'invoice.payment_failed') {
    nextHasEntitlement = 0;
    nextSubStatus = 'past_due';
    nextSubTableStatus = 'past_due';
    lifecycleType = 'entitlement_revoked';
  } else if (eventType === 'customer.subscription.deleted') {
    nextHasEntitlement = 0;
    nextSubStatus = 'expired';
    nextSubTableStatus = 'expired';
    cancelAtPeriodEnd = 0;
    endedAtIso = endedAtIso ?? occurredAtIso;
    lifecycleType = 'subscription_expired';
  } else if (eventType === 'charge.refunded' || eventType === 'charge.dispute.created') {
    nextHasEntitlement = 0;
    nextSubStatus = 'canceled';
    nextSubTableStatus = 'canceled';
    canceledAtIso = canceledAtIso ?? occurredAtIso;
    endedAtIso = endedAtIso ?? occurredAtIso;
    lifecycleType = 'entitlement_revoked';
  }

  if (nextHasEntitlement === null || nextSubStatus === null || lifecycleType === null) {
    await params.db
      .prepare(
        `INSERT INTO payment_webhook_events
         (provider, external_event_id, event_type, user_id, processing_status, payload_sha256, error_code, received_at_ms, processed_at_ms)
         VALUES ('stripe', ?, ?, ?, 'ignored', ?, 'UNHANDLED_EVENT_TYPE', ?, ?)`,
      )
      .bind(eventId, eventType, targetUser.user_id, payloadSha256, nowMs, nowMs)
      .run();
    return { ok: true, duplicate: false, applied: false, eventId, eventType, entitlement: null };
  }

  // Load existing subscription row to preserve external_subscription_id / period end if omitted on refund/dispute events
  const existingSub = await params.db
    .prepare('SELECT external_subscription_id, current_period_end_iso FROM subscriptions WHERE user_id = ? AND provider = ? ORDER BY updated_at_ms DESC LIMIT 1')
    .bind(targetUser.user_id, 'stripe')
    .first<{ external_subscription_id: string; current_period_end_iso: string | null }>();

  const eventCreatedMs = event.created ? Math.trunc(event.created * 1000) : null;
  if (eventCreatedMs !== null) {
    const newestAppliedEvent = await params.db
      .prepare(
        `SELECT occurred_at_iso FROM entitlement_events
         WHERE user_id = ? AND provider = 'stripe'
         ORDER BY occurred_at_iso DESC LIMIT 1`,
      )
      .bind(targetUser.user_id)
      .first<{ occurred_at_iso: string }>();
    const newestAppliedAtMs = newestAppliedEvent ? Date.parse(newestAppliedEvent.occurred_at_iso) : NaN;
    if (Number.isFinite(newestAppliedAtMs) && eventCreatedMs < newestAppliedAtMs) {
      await params.db
        .prepare(
          `INSERT INTO payment_webhook_events
           (provider, external_event_id, event_type, user_id, processing_status, payload_sha256, error_code, received_at_ms, processed_at_ms)
           VALUES ('stripe', ?, ?, ?, 'ignored', ?, 'STALE_EVENT', ?, ?)`,
        )
        .bind(eventId, eventType, targetUser.user_id, payloadSha256, nowMs, nowMs)
        .run();
      return { ok: true, duplicate: false, applied: false, eventId, eventType, entitlement: null };
    }
  }

  const resolvedSubId = externalSubscriptionId ?? existingSub?.external_subscription_id ?? null;
  const resolvedPeriodEnd = periodEndIso ?? existingSub?.current_period_end_iso ?? null;

  const statements = [
    params.db
      .prepare(
        `INSERT INTO payment_webhook_events
         (provider, external_event_id, event_type, user_id, processing_status, payload_sha256, error_code, received_at_ms, processed_at_ms)
         VALUES ('stripe', ?, ?, ?, 'processed', ?, NULL, ?, ?)`,
      )
      .bind(eventId, eventType, targetUser.user_id, payloadSha256, nowMs, nowMs),
    params.db
      .prepare(
        `INSERT OR IGNORE INTO entitlement_events (event_id, user_id, provider, event_type, occurred_at_iso, applied_at_ms)
         VALUES (?, ?, 'stripe', ?, ?, ?)`,
      )
      .bind(eventId, targetUser.user_id, lifecycleType, occurredAtIso, nowMs),
    params.db
      .prepare(
        `INSERT INTO premium_entitlements
         (user_id, account_id_hash, has_premium_entitlement, subscription_status, provider, external_subscription_id, current_period_end_iso, last_verified_event_id, updated_at_ms)
         VALUES (?, ?, ?, ?, 'stripe', ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           has_premium_entitlement = excluded.has_premium_entitlement,
           subscription_status = excluded.subscription_status,
           provider = excluded.provider,
           external_subscription_id = COALESCE(excluded.external_subscription_id, premium_entitlements.external_subscription_id),
           current_period_end_iso = COALESCE(excluded.current_period_end_iso, premium_entitlements.current_period_end_iso),
           last_verified_event_id = excluded.last_verified_event_id,
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(
        targetUser.user_id,
        targetUser.account_id_hash,
        nextHasEntitlement,
        nextSubStatus,
        resolvedSubId,
        resolvedPeriodEnd,
        eventId,
        nowMs,
      ),
    params.db
      .prepare(
        `UPDATE users SET
          has_premium_entitlement = ?,
          subscription_status = ?,
          subscription_provider = 'stripe',
          subscription_external_id = COALESCE(?, subscription_external_id),
          subscription_period_end_iso = COALESCE(?, subscription_period_end_iso),
          updated_at_ms = ?
         WHERE user_id = ?`,
      )
      .bind(nextHasEntitlement, nextSubStatus, resolvedSubId, resolvedPeriodEnd, nowMs, targetUser.user_id),
    params.db
      .prepare(
        `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        `evt_${generateSessionId().slice(0, 16)}`,
        targetUser.user_id,
        targetUser.account_id_hash,
        `billing_${eventType}`,
        JSON.stringify({
          eventId,
          subscriptionStatus: nextSubStatus,
          hasPremiumEntitlement: nextHasEntitlement === 1,
          cancelAtPeriodEnd: cancelAtPeriodEnd === 1,
        }),
        nowMs,
      ),
  ];

  if (externalCustomerId) {
    statements.push(
      params.db
        .prepare(
          `INSERT INTO billing_customers (user_id, provider, external_customer_id, created_at_ms, updated_at_ms)
           VALUES (?, 'stripe', ?, ?, ?)
           ON CONFLICT(user_id, provider) DO UPDATE SET
             external_customer_id = excluded.external_customer_id,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(targetUser.user_id, externalCustomerId, nowMs, nowMs),
    );
  }

  if (resolvedSubId && nextSubTableStatus) {
    statements.push(
      params.db
        .prepare(
          `INSERT INTO subscriptions
           (subscription_id, user_id, provider, external_subscription_id, external_customer_id, product_id, price_id, currency, billing_interval, status, cancel_at_period_end, current_period_start_iso, current_period_end_iso, canceled_at_iso, ended_at_iso, last_event_id, created_at_ms, updated_at_ms)
           VALUES (?, ?, 'stripe', ?, ?, ?, ?, ?, 'month', ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(provider, external_subscription_id) DO UPDATE SET
             external_customer_id = COALESCE(excluded.external_customer_id, subscriptions.external_customer_id),
             status = excluded.status,
             cancel_at_period_end = excluded.cancel_at_period_end,
             current_period_start_iso = COALESCE(excluded.current_period_start_iso, subscriptions.current_period_start_iso),
             current_period_end_iso = COALESCE(excluded.current_period_end_iso, subscriptions.current_period_end_iso),
             canceled_at_iso = COALESCE(excluded.canceled_at_iso, subscriptions.canceled_at_iso),
             ended_at_iso = COALESCE(excluded.ended_at_iso, subscriptions.ended_at_iso),
             last_event_id = excluded.last_event_id,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          `sub_${generateSessionId().slice(0, 16)}`,
          targetUser.user_id,
          resolvedSubId,
          externalCustomerId,
          cfg.productId,
          cfg.monthlyPriceId,
          cfg.currency ?? 'usd',
          nextSubTableStatus,
          cancelAtPeriodEnd,
          periodStartIso,
          resolvedPeriodEnd,
          canceledAtIso,
          endedAtIso,
          eventId,
          nowMs,
          nowMs,
        ),
    );
  }

  await params.db.batch(statements);
  const entitlement = await getServerEntitlementSnapshot(params.db, params.env, targetUser.user_id, nowMs);

  return {
    ok: true,
    duplicate: false,
    applied: true,
    eventId,
    eventType,
    entitlement,
  };
}
