import type {
  DeviceWrappedKeyEnvelope,
  E2eePublicKeyJwk,
  RecoveryKeyBlob,
} from '../../domain/e2eeContracts';
import { getCommunitySegmentForAgeBand, isMinorAgeBand } from '../../domain/ageBand';
import type { CommunityStrikeType, DevicePlatform, LeaderboardPeriod } from '../../domain/premiumContracts';
import { validateDisplayNameSafety } from '../../domain/premiumContracts';
import { isHealthSyncEntityType, type SyncPushBatchRequest } from '../../domain/syncContracts';
import { evaluateRegionStatus, type RegionPolicyFlags } from '../../domain/regionPolicy';
import { CSRF_HEADER_NAME, maybeIssueCsrfHeader, readBoundedJsonBody } from '../security/corsAndCsrf';
import { ENDPOINT_POLICY_REGISTRY, type EndpointCategory } from '../security/policyRegistry';
import {
  buildAuthSessionCookieHeader,
  buildClearAuthCookieHeader,
  checkAuthRateLimit,
  confirmEmailVerificationToken,
  confirmPasswordRecoveryToken,
  deleteCloudAccount,
  exportCloudAccountData,
  getServerEntitlementSnapshot,
  isPreviewPremiumFreeForAll,
  listUserDevices,
  listUserSessions,
  loginAccount,
  logoutSession,
  pruneExpiredAccountLifecycleEvents,
  pruneDeletedAccountTombstones,
  registerAccount,
  registerOrUpdateDevice,
  requestAuthActionToken,
  revokeAllOtherSessions,
  revokeUserDevice,
  updatePublicProfileMetadata,
  validateAuthSession,
  type EmailDeliveryProviderPort,
} from './authService';
import {
  acceptCommunityGuidelines,
  blockCommunityUser,
  createCommunityComment,
  createCommunityPost,
  deleteCommunityComment,
  deleteCommunityPost,
  getCommunityPostDetail,
  getCommunityStanding,
  getPublicCommunityProfileByHandle,
  listCommunityBlocks,
  listCommunityPosts,
  reportCommunityContent,
  reportLeaderboardNickname,
  acknowledgeCommunityScreeningNotice,
  submitCommunityAppeal,
  unblockCommunityUser,
  updateCommunityComment,
  updateCommunityPost,
} from './communityService';
import {
  adminBanCommunityUser,
  adminPurgeUnder13User,
  adminRemoveCommunityPost,
  adminResolveAppeal,
  authenticateAdminRequest,
  issueCommunityStrike,
  listAdminCommunityAppeals,
  listAdminCommunityReports,
} from './adminModerationService';
import {
  approveDeviceEnrollment,
  bootstrapE2eeAccount,
  getE2eeAccountState,
  getE2eeRecoveryBlob,
  recoverDeviceWithKeyProof,
  requestDeviceEnrollment,
  rotateAccountE2eeKeys,
} from './e2eeService';
import {
  createCloudBackup,
  deleteCloudBackup,
  getCloudBackupForRestore,
  listCloudBackups,
} from './backupService';
import {
  createStripeBillingPortalSession,
  createStripeCheckoutSession,
  getBillingPublicConfig,
  processStripeWebhook,
} from './billingService';
import { queryLeaderboard } from './leaderboardService';
import { getCloudSyncOverview, handleSyncPull, handleSyncPush } from './syncService';
import type { MeridianWorkerEnv } from './types';

/**
 * Premium Backend HTTP Route Dispatcher (L2 Server, Cloudflare Workers + D1 + UserSyncCoordinatorDO).
 *
 * Handles:
 * - `/api/auth/*` (register, login, logout, me, profile, sessions, devices, device revoke, verify-email, recovery)
 * - `/api/e2ee/*` (cross-device E2EE key bootstrap, state, enrollment, recovery, rotation)
 * - `/api/entitlements` (read-only server-verified entitlement status)
 * - `/api/account/export` & `DELETE /api/account`
 * - `/api/sync/push`, `/api/sync/pull`, `/api/sync/status`
 * - `/api/leaderboard`
 * - `/api/community/*` (posts, comments, reports, public profiles)
 *
 * Never trusts client-provided ownership, sequence, or entitlement claims.
 * Never invoked in Free Mode.
 */

export function isPremiumApiRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/api/auth/') ||
    pathname.startsWith('/api/e2ee/') ||
    pathname === '/api/entitlements' ||
    pathname.startsWith('/api/billing/') ||
    pathname === '/api/backups' ||
    pathname.startsWith('/api/backups/') ||
    pathname === '/api/account' ||
    pathname === '/api/account/export' ||
    pathname.startsWith('/api/sync/') ||
    pathname === '/api/leaderboard' ||
    pathname.startsWith('/api/leaderboard/') ||
    pathname === '/api/region-status' ||
    pathname.startsWith('/api/community/') ||
    pathname.startsWith('/api/admin/')
  );
}

export interface PremiumRouteContext {
  request: Request;
  url: URL;
  method: string;
  pathname: string;
  env: MeridianWorkerEnv;
  category: EndpointCategory;
  requestId: string;
  nowMs: number;
  clientIp?: string;
  /**
   * Edge-resolved caller country (ISO-3166-1 alpha-2, 'XX' when unknown).
   * Resolved by the Worker from `request.cf?.country` first, falling back to the
   * `X-Vossan-Country` header only when `request.cf` is absent (Service Binding
   * hop from `functions/api/[[path]].ts` or local tests). Never trust a raw
   * client-supplied header when `request.cf?.country` is present.
   */
  country: string;
  emailProvider?: EmailDeliveryProviderPort;
  fetchImpl?: typeof fetch;
  respondJson: (status: number, payload: unknown, extraHeaders?: Record<string, string>) => Response;
}

/**
 * Region gating is enforced on the production Worker only. Local/dev/test
 * environments (and the unit-test worker harness) run without edge country
 * data, so gating there would reject every request that lacks a country
 * header. Production fail-closed behavior is covered by
 * `ageBandAndRegion.test.ts` (ENVIRONMENT: 'production').
 */
export function isRegionGateEnforced(env: MeridianWorkerEnv): boolean {
  return env.ENVIRONMENT === 'production';
}

export function getRegionPolicyFlags(env: MeridianWorkerEnv): RegionPolicyFlags {
  return {
    allowEeaUkCloud: env.ALLOW_EEA_UK_CLOUD === 'true',
    allowEeaUkCommunity: env.ALLOW_EEA_UK_COMMUNITY === 'true',
    certifiedCmpActive: env.CERTIFIED_CMP_ACTIVE === 'true',
  };
}

export async function handlePremiumApiRoute(ctx: PremiumRouteContext): Promise<Response> {
  const { request, url, method, pathname, env, category, requestId, nowMs, respondJson, country } = ctx;
  const db = env.MERIDIAN_DB;

  const authSessionHeaders = async (sessionToken: string): Promise<Record<string, string>> => {
    const csrfToken = await maybeIssueCsrfHeader(
      sessionToken,
      env.CSRF_SIGNING_SECRET,
      ctx.nowMs,
    );
    return {
      'Set-Cookie': buildAuthSessionCookieHeader(sessionToken, request),
      ...(csrfToken ? { [CSRF_HEADER_NAME]: csrfToken } : {}),
    };
  };

  // GET /api/region-status — stateless unauthenticated edge region evaluation (fail-closed).
  // Runs before D1 checks so regional availability never fails if D1 is unavailable or unconfigured.
  if (pathname === '/api/region-status' && method === 'GET') {
    return respondJson(200, evaluateRegionStatus(country, getRegionPolicyFlags(env)), {
      'Cache-Control': 'no-store',
    });
  }

  if (!db) {
    return respondJson(503, {
      code: 'D1_NOT_CONFIGURED',
      message: 'Cloudflare D1 database binding (MERIDIAN_DB) is not configured in this environment.',
      retryable: false,
      requestId,
    });
  }

  // Opportunistic, bounded, idempotent cleanup of expired account lifecycle audit rows.
  // This never blocks the current auth/account/sync request.
  void pruneExpiredAccountLifecycleEvents({ db, nowMs }).catch(() => {});
  void pruneDeletedAccountTombstones({ db, nowMs }).catch(() => {});

  const parseBody = async (): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> => {
    const res = await readBoundedJsonBody(request, ENDPOINT_POLICY_REGISTRY[category].maxBodyBytes);
    if (!res.ok) {
      return {
        ok: false,
        response: respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId }),
      };
    }
    const obj =
      res.data && typeof res.data === 'object' && !Array.isArray(res.data)
        ? (res.data as Record<string, unknown>)
        : {};
    return { ok: true, data: obj };
  };

  const clientIp = ctx.clientIp ?? 'unknown';
  const enforceAuthRateLimit = async (
    action: 'login' | 'register' | 'verify_email_request' | 'verify_email_confirm' | 'recovery_request' | 'recovery_confirm' | 'e2ee_recover',
    subjectKey: string,
  ): Promise<Response | null> => {
    const rl = await checkAuthRateLimit({ db, action, subjectKey, nowMs });
    if (!rl.allowed) {
      const retrySec = Math.max(1, Math.ceil(rl.retryAfterMs / 1000));
      return respondJson(
        429,
        {
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts. Please wait and try again.',
          retryable: true,
          retryAfterMs: rl.retryAfterMs,
          requestId,
        },
        { 'Retry-After': String(retrySec) },
      );
    }
    return null;
  };

  /* ------------------------- Public / Signed Billing Routes ------------------------- */

  // GET /api/billing/config — Server-controlled centralized monthly pricing & availability
  if (pathname === '/api/billing/config' && method === 'GET') {
    return respondJson(200, { billing: getBillingPublicConfig(env) });
  }

  // POST /api/billing/webhook — Signed payment provider webhook (HMAC-SHA256 verified, idempotent)
  if (pathname === '/api/billing/webhook' && method === 'POST') {
    const maxBytes = ENDPOINT_POLICY_REGISTRY[category].maxBodyBytes;
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > maxBytes) {
      return respondJson(413, {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Webhook payload exceeds size limit.',
        retryable: false,
        requestId,
      });
    }
    const signatureHeader = request.headers.get('stripe-signature') ?? '';
    const webhookRes = await processStripeWebhook({
      db,
      env,
      rawBody,
      signatureHeader,
      nowMs,
    });
    if (!webhookRes.ok) {
      return respondJson(webhookRes.status, {
        code: webhookRes.code,
        message: webhookRes.message,
        retryable: false,
        requestId,
      });
    }
    return respondJson(200, {
      received: true,
      duplicate: webhookRes.duplicate,
      applied: webhookRes.applied,
      eventId: webhookRes.eventId,
      eventType: webhookRes.eventType,
    });
  }

  /* ------------------------- Unauthenticated Auth Routes ------------------------- */

  // POST /api/auth/register
  if (pathname === '/api/auth/register' && method === 'POST') {
    const rlRes = await enforceAuthRateLimit('register', `ip:${clientIp}`);
    if (rlRes) return rlRes;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    // US-first fail-closed region gate (production Worker only): blocked/unknown
    // countries cannot create cloud accounts at launch.
    if (isRegionGateEnforced(env) && evaluateRegionStatus(country, getRegionPolicyFlags(env)).restricted) {
      return respondJson(403, {
        code: 'REGION_RESTRICTED',
        message: 'Cloud accounts are not available in your region yet. You can keep using the free offline workspace on this device without an account.',
        retryable: false,
        requestId,
      });
    }
    const reg = await registerAccount({
      db,
      env,
      email: typeof b.email === 'string' ? b.email : '',
      password: typeof b.password === 'string' ? b.password : '',
      displayName: typeof b.displayName === 'string' ? b.displayName : 'Explorer',
      handle: typeof b.handle === 'string' ? b.handle : undefined,
      deviceId: typeof b.deviceId === 'string' ? b.deviceId : undefined,
      deviceLabel: typeof b.deviceLabel === 'string' ? b.deviceLabel : undefined,
      platform: (b.platform === 'pwa_desktop' || b.platform === 'pwa_mobile' ? b.platform : 'web') as DevicePlatform,
      termsAcceptance: b.termsAcceptance,
      birthYear: typeof b.birthYear === 'number' ? b.birthYear : undefined,
      birthMonth: typeof b.birthMonth === 'number' ? b.birthMonth : undefined,
      guardianConsentAttested: b.guardianConsentAttested === true,
      nowMs,
    });
    if (!reg.ok) {
      return respondJson(reg.status, {
        code: reg.code,
        message: reg.message,
        retryable: false,
        requestId,
      });
    }
    return respondJson(
      201,
      {
        user: reg.user,
        deviceId: reg.deviceId,
        previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
      },
      await authSessionHeaders(reg.sessionToken),
    );
  }

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const rawEmail = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const rlRes = await enforceAuthRateLimit('login', `ip:${clientIp}:email:${rawEmail}`);
    if (rlRes) return rlRes;
    const login = await loginAccount({
      db,
      email: rawEmail,
      password: typeof b.password === 'string' ? b.password : '',
      deviceId: typeof b.deviceId === 'string' ? b.deviceId : undefined,
      deviceLabel: typeof b.deviceLabel === 'string' ? b.deviceLabel : undefined,
      platform: (b.platform === 'pwa_desktop' || b.platform === 'pwa_mobile' ? b.platform : 'web') as DevicePlatform,
      nowMs,
    });
    if (!login.ok) {
      return respondJson(login.status, {
        code: login.code,
        message: login.message,
        retryable: false,
        requestId,
      });
    }
    return respondJson(
      200,
      {
        user: login.user,
        deviceId: login.deviceId,
        previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
      },
      await authSessionHeaders(login.sessionToken),
    );
  }

  // POST /api/auth/verify-email/request & /confirm (secure boundary; requires external email provider)
  if (pathname === '/api/auth/verify-email/request' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const rawEmail = typeof bodyRes.data.email === 'string' ? bodyRes.data.email.trim().toLowerCase() : '';
    const rlRes = await enforceAuthRateLimit('verify_email_request', `ip:${clientIp}:email:${rawEmail}`);
    if (rlRes) return rlRes;
    const res = await requestAuthActionToken({
      db,
      email: rawEmail,
      purpose: 'email_verification',
      emailProvider: ctx.emailProvider,
      nowMs,
    });
    if (!res.ok) return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    return respondJson(200, { requested: true, expiresAtIso: res.expiresAtIso });
  }
  if (pathname === '/api/auth/verify-email/confirm' && method === 'POST') {
    const rlRes = await enforceAuthRateLimit('verify_email_confirm', `ip:${clientIp}`);
    if (rlRes) return rlRes;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const res = await confirmEmailVerificationToken({
      db,
      token: typeof bodyRes.data.token === 'string' ? bodyRes.data.token : '',
      nowMs,
    });
    if (!res.ok) return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    return respondJson(200, { verified: true });
  }

  // POST /api/auth/recovery/request & /confirm (secure boundary; requires external email provider)
  if (pathname === '/api/auth/recovery/request' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const rawEmail = typeof bodyRes.data.email === 'string' ? bodyRes.data.email.trim().toLowerCase() : '';
    const rlRes = await enforceAuthRateLimit('recovery_request', `ip:${clientIp}:email:${rawEmail}`);
    if (rlRes) return rlRes;
    const res = await requestAuthActionToken({
      db,
      email: rawEmail,
      purpose: 'password_recovery',
      emailProvider: ctx.emailProvider,
      nowMs,
    });
    if (!res.ok) return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    return respondJson(200, { requested: true, expiresAtIso: res.expiresAtIso });
  }
  if (pathname === '/api/auth/recovery/confirm' && method === 'POST') {
    const rlRes = await enforceAuthRateLimit('recovery_confirm', `ip:${clientIp}`);
    if (rlRes) return rlRes;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const res = await confirmPasswordRecoveryToken({
      db,
      token: typeof bodyRes.data.token === 'string' ? bodyRes.data.token : '',
      newPassword: typeof bodyRes.data.newPassword === 'string' ? bodyRes.data.newPassword : '',
      nowMs,
    });
    if (!res.ok) return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    return respondJson(200, { passwordReset: true });
  }

  // GET /api/auth/me — returns authenticated session or null (no error noise)
  if (pathname === '/api/auth/me' && method === 'GET') {
    const auth = await validateAuthSession(request, db, env, nowMs);
    if (!auth) {
      return respondJson(200, {
        authenticated: false,
        user: null,
        previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
      });
    }
    return respondJson(200, {
      authenticated: true,
      user: auth.user,
      deviceId: auth.sessionDeviceId,
      previewModeFreeForAll: auth.previewModeFreeForAll,
    });
  }

  /* ------------------------- Admin Moderation ------------------------- */

  // POST /api/admin/moderation/strikes
  if (pathname === '/api/admin/moderation/strikes' && method === 'POST') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const strikeType = b.strikeType as CommunityStrikeType;
    if (strikeType !== 'warning' && strikeType !== 'pause_24h' && strikeType !== 'suspend_7d' && strikeType !== 'permanent_ban') {
      return respondJson(400, { code: 'INVALID_INPUT', message: 'Invalid strikeType.', retryable: false, requestId });
    }
    const issued = await issueCommunityStrike({
      db,
      userId: typeof b.userId === 'string' ? b.userId : '',
      strikeType,
      reason: typeof b.reason === 'string' ? b.reason : '',
      actorUserId: admin.actor,
      nowMs,
    });
    return respondJson(201, { strikeId: issued.strikeId });
  }

  // POST /api/admin/moderation/appeals/:appealId/resolve
  const appealResolveMatch = /^\/api\/admin\/moderation\/appeals\/([^/]+)\/resolve$/.exec(pathname);
  if (appealResolveMatch && method === 'POST') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    if (b.outcome !== 'upheld' && b.outcome !== 'overturned') {
      return respondJson(400, { code: 'INVALID_INPUT', message: 'outcome must be "upheld" or "overturned".', retryable: false, requestId });
    }
    const resolved = await adminResolveAppeal({
      db,
      appealId: decodeURIComponent(appealResolveMatch[1]),
      outcome: b.outcome,
      actorUserId: admin.actor,
      nowMs,
    });
    if (!resolved.ok) {
      return respondJson(resolved.status, { code: resolved.code, message: resolved.message, retryable: false, requestId });
    }
    return respondJson(200, { appealId: resolved.appealId, strikeId: resolved.strikeId, outcome: resolved.outcome });
  }

  // POST /api/admin/compliance/users/:userId/under-13-purge
  const purgeMatch = /^\/api\/admin\/compliance\/users\/([^/]+)\/under-13-purge$/.exec(pathname);
  if (purgeMatch && method === 'POST') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const purged = await adminPurgeUnder13User({
      db,
      userId: decodeURIComponent(purgeMatch[1]),
      actorUserId: admin.actor,
      nowMs,
    });
    if (!purged.ok) {
      return respondJson(purged.status, { code: purged.code, message: purged.message, retryable: false, requestId });
    }
    return respondJson(200, purged);
  }

  // GET /api/admin/community/reports — open content + leaderboard-nickname reports queue
  if (pathname === '/api/admin/community/reports' && method === 'GET') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const statusParam = url.searchParams.get('status');
    const status =
      statusParam === 'actioned' || statusParam === 'dismissed' || statusParam === 'all' ? statusParam : 'open';
    const reports = await listAdminCommunityReports({ db, status });
    return respondJson(200, { reports });
  }

  // POST /api/admin/community/posts/:id/remove — soft-hide, preserve title/body, optional legal hold
  const adminPostRemoveMatch = /^\/api\/admin\/community\/posts\/([^/]+)\/remove$/.exec(pathname);
  if (adminPostRemoveMatch && method === 'POST') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const removed = await adminRemoveCommunityPost({
      db,
      postId: decodeURIComponent(adminPostRemoveMatch[1]),
      legalHold: bodyRes.data.legalHold === true,
      actorUserId: admin.actor,
      nowMs,
    });
    if (!removed.ok) {
      return respondJson(removed.status, { code: removed.code, message: removed.message, retryable: false, requestId });
    }
    return respondJson(200, removed);
  }

  // POST /api/admin/community/users/:userId/ban — permanent community ban + optional session revocation
  const adminUserBanMatch = /^\/api\/admin\/community\/users\/([^/]+)\/ban$/.exec(pathname);
  if (adminUserBanMatch && method === 'POST') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const banned = await adminBanCommunityUser({
      db,
      userId: decodeURIComponent(adminUserBanMatch[1]),
      reason: typeof bodyRes.data.reason === 'string' ? bodyRes.data.reason : 'Permanent Community ban',
      revokeSessions: bodyRes.data.revokeSessions === true,
      actorUserId: admin.actor,
      nowMs,
    });
    if (!banned.ok) {
      return respondJson(banned.status, { code: banned.code, message: banned.message, retryable: false, requestId });
    }
    return respondJson(200, banned);
  }

  // GET /api/admin/community/appeals — pending (default) or recent appeals
  if (pathname === '/api/admin/community/appeals' && method === 'GET') {
    const admin = await authenticateAdminRequest({ request, env, fetchImpl: ctx.fetchImpl, nowMs });
    if (!admin.ok) {
      return respondJson(admin.status, { code: admin.code, message: admin.message, retryable: false, requestId });
    }
    const statusParam = url.searchParams.get('status');
    const status = statusParam === 'all' ? 'all' : 'pending';
    const appeals = await listAdminCommunityAppeals({ db, status });
    return respondJson(200, { appeals });
  }

  /* ------------------------- Authenticated Routes ------------------------- */
  const auth = await validateAuthSession(request, db, env, nowMs);
  if (!auth) {
    return respondJson(401, {
      code: 'AUTH_REQUIRED',
      message: 'Sign in to a Vossan AI account to access this Premium feature.',
      retryable: false,
      requestId,
    });
  }

  // Fail-closed region status for the authenticated section (production
  // Worker only via isRegionGateEnforced). Reused by the sync and community
  // gates below so every gate reads the same edge-resolved evaluation.
  const regionStatus = evaluateRegionStatus(country, getRegionPolicyFlags(env));

  // POST /api/auth/logout
  if (pathname === '/api/auth/logout' && method === 'POST') {
    await logoutSession(db, auth.sessionHash, nowMs);
    return respondJson(
      200,
      { loggedOut: true, requestId },
      { 'Set-Cookie': buildClearAuthCookieHeader(request) },
    );
  }

  // PATCH /api/auth/profile — update public displayName / bio / equippedBadgeId,
  // health-data sync consent, and leaderboard opt-in.
  // Age band and turns-18 month are server-locked: any client attempt to mutate
  // them is rejected (contact support for corrections).
  if (pathname === '/api/auth/profile' && method === 'PATCH') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    if (
      b.ageBand !== undefined ||
      b.turns18Month !== undefined ||
      b.turns_18_month !== undefined
    ) {
      return respondJson(403, {
        code: 'age_locked_contact_support',
        message: 'Your age tier is locked after signup. Contact vossan.contact@gmail.com for corrections.',
        retryable: false,
        requestId,
      });
    }
    if (b.healthDataSyncConsented === true && auth.user.ageBand === '13_15') {
      return respondJson(403, {
        code: 'health_data_sync_blocked_for_age_band',
        message: 'Health data sync (workouts, nutrition, wellbeing) stays local on-device only for ages 13–15.',
        retryable: false,
        requestId,
      });
    }
    // Reserved-nickname + contact-info safety filter on display names
    // (admin / moderator / vossan / official, URLs, emails, phones, @handles).
    if (typeof b.displayName === 'string') {
      const safety = validateDisplayNameSafety(b.displayName);
      if (!safety.allowed) {
        return respondJson(400, {
          code: 'INVALID_DISPLAY_NAME',
          message: safety.reason ?? 'Display name is not allowed.',
          retryable: false,
          requestId,
        });
      }
    }
    const updated = await updatePublicProfileMetadata({
      db,
      userId: auth.user.userId,
      displayName: typeof b.displayName === 'string' ? b.displayName : undefined,
      publicBio: typeof b.publicBio === 'string' ? b.publicBio : undefined,
      equippedBadgeId:
        b.equippedBadgeId === null || typeof b.equippedBadgeId === 'string' ? b.equippedBadgeId : undefined,
      healthDataSyncConsented: typeof b.healthDataSyncConsented === 'boolean' ? b.healthDataSyncConsented : undefined,
      leaderboardOptedIn: typeof b.leaderboardOptedIn === 'boolean' ? b.leaderboardOptedIn : undefined,
      nowMs,
    });
    if (!updated) {
      return respondJson(404, { code: 'NOT_FOUND', message: 'Account not found.', retryable: false, requestId });
    }
    return respondJson(200, { user: updated });
  }

  // GET /api/entitlements — read-only server-verified entitlement status
  if (pathname === '/api/entitlements' && method === 'GET') {
    const entitlement = await getServerEntitlementSnapshot(db, env, auth.user.userId, nowMs);
    return respondJson(200, {
      entitlement,
      paymentIntegrationStatus: 'placeholder_free_preview',
      note: 'Premium Mode is currently free during the feature-preview period. Paid entitlements are verified server-side only.',
    });
  }

  // GET /api/auth/sessions
  if (pathname === '/api/auth/sessions' && method === 'GET') {
    const sessions = await listUserSessions(db, auth.user.userId, auth.sessionHash);
    return respondJson(200, { sessions });
  }

  // POST /api/auth/sessions/revoke-all
  if (pathname === '/api/auth/sessions/revoke-all' && method === 'POST') {
    const res = await revokeAllOtherSessions({
      db,
      userId: auth.user.userId,
      accountIdHash: auth.user.accountIdHash,
      currentSessionHash: auth.sessionHash,
      nowMs,
    });
    return respondJson(200, { revokedOtherSessions: res.revokedCount });
  }

  // GET /api/auth/devices
  if (pathname === '/api/auth/devices' && method === 'GET') {
    const devices = await listUserDevices(db, auth.user.userId, auth.sessionDeviceId);
    return respondJson(200, { devices });
  }

  // POST /api/auth/devices
  if (pathname === '/api/auth/devices' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const deviceId = typeof b.deviceId === 'string' ? b.deviceId.trim() : '';
    if (deviceId.length < 4 || deviceId.length > 64) {
      return respondJson(400, { code: 'INVALID_INPUT', message: 'deviceId must be 4-64 characters.', retryable: false, requestId });
    }
    try {
      const device = await registerOrUpdateDevice({
        db,
        userId: auth.user.userId,
        deviceId,
        label: typeof b.label === 'string' ? b.label : 'Web Browser',
        platform: (b.platform === 'pwa_desktop' || b.platform === 'pwa_mobile' ? b.platform : 'web') as DevicePlatform,
        nowMs,
      });
      return respondJson(200, { device });
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string };
      if (e.code === 'DEVICE_REVOKED') {
        return respondJson(403, { code: 'DEVICE_REVOKED', message: e.message ?? 'Device is revoked.', retryable: false, requestId });
      }
      throw err;
    }
  }

  // POST /api/auth/devices/:deviceId/revoke
  const deviceRevokeMatch = /^\/api\/auth\/devices\/([^/]+)\/revoke$/.exec(pathname);
  if (deviceRevokeMatch && method === 'POST') {
    const targetDeviceId = decodeURIComponent(deviceRevokeMatch[1]);
    const res = await revokeUserDevice({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      userId: auth.user.userId,
      accountIdHash: auth.user.accountIdHash,
      deviceId: targetDeviceId,
      nowMs,
    });
    if (!res.revoked) {
      return respondJson(404, { code: 'NOT_FOUND', message: 'Device not found.', retryable: false, requestId });
    }
    return respondJson(200, {
      revoked: true,
      alreadyRevoked: Boolean(res.alreadyRevoked),
      rotationRequired: Boolean(res.rotationRequired),
      deviceId: targetDeviceId,
    });
  }

  /* ------------------------- Cross-Device E2EE Key Lifecycle Routes ------------------------- */

  const callingDeviceId = auth.sessionDeviceId ?? '';
  const resolveBoundDeviceId = (
    requestedDeviceId: unknown,
  ): { ok: true; deviceId: string } | { ok: false; response: Response } => {
    const trimmed = typeof requestedDeviceId === 'string' ? requestedDeviceId.trim() : '';
    if (auth.sessionDeviceId && trimmed && trimmed !== auth.sessionDeviceId) {
      return {
        ok: false,
        response: respondJson(403, {
          code: 'DEVICE_SESSION_MISMATCH',
          message: 'Requested deviceId does not match the authenticated device session.',
          retryable: false,
          requestId,
        }),
      };
    }
    return { ok: true, deviceId: auth.sessionDeviceId || trimmed || callingDeviceId };
  };

  // POST /api/e2ee/bootstrap
  if (pathname === '/api/e2ee/bootstrap' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const bound = resolveBoundDeviceId(b.deviceId);
    if (!bound.ok) return bound.response;
    const deviceId = bound.deviceId;
    const res = await bootstrapE2eeAccount({
      db,
      user: auth.user,
      deviceId,
      publicKeyJwk: b.publicKeyJwk as E2eePublicKeyJwk,
      publicKeyFingerprint: typeof b.publicKeyFingerprint === 'string' ? b.publicKeyFingerprint : '',
      selfWrappedKey: b.selfWrappedKey as DeviceWrappedKeyEnvelope,
      recoveryBlob: b.recoveryBlob as RecoveryKeyBlob,
      recoveryVerifierHash: typeof b.recoveryVerifierHash === 'string' ? b.recoveryVerifierHash : '',
      nowMs,
    });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, ...(res.stateVersion !== undefined ? { stateVersion: res.stateVersion } : {}), retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // GET /api/e2ee/state
  if (pathname === '/api/e2ee/state' && method === 'GET') {
    const bound = resolveBoundDeviceId(url.searchParams.get('deviceId'));
    if (!bound.ok) return bound.response;
    const deviceId = bound.deviceId;
    const res = await getE2eeAccountState({ db, user: auth.user, deviceId });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // POST /api/e2ee/devices/enroll/request
  if (pathname === '/api/e2ee/devices/enroll/request' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const bound = resolveBoundDeviceId(b.deviceId);
    if (!bound.ok) return bound.response;
    const deviceId = bound.deviceId;
    const res = await requestDeviceEnrollment({
      db,
      user: auth.user,
      deviceId,
      publicKeyJwk: b.publicKeyJwk as E2eePublicKeyJwk,
      publicKeyFingerprint: typeof b.publicKeyFingerprint === 'string' ? b.publicKeyFingerprint : '',
      nowMs,
    });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // POST /api/e2ee/devices/enroll/approve
  if (pathname === '/api/e2ee/devices/enroll/approve' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const bound = resolveBoundDeviceId(b.approverDeviceId);
    if (!bound.ok) return bound.response;
    const approverDeviceId = bound.deviceId;
    const res = await approveDeviceEnrollment({
      db,
      user: auth.user,
      approverDeviceId,
      targetDeviceId: typeof b.targetDeviceId === 'string' ? b.targetDeviceId.trim() : '',
      wrappedKey: b.wrappedKey as DeviceWrappedKeyEnvelope,
      expectedStateVersion: typeof b.expectedStateVersion === 'number' ? b.expectedStateVersion : undefined,
      nowMs,
    });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, ...(res.stateVersion !== undefined ? { stateVersion: res.stateVersion } : {}), retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // GET /api/e2ee/recovery-blob
  if (pathname === '/api/e2ee/recovery-blob' && method === 'GET') {
    const bound = resolveBoundDeviceId(url.searchParams.get('deviceId'));
    if (!bound.ok) return bound.response;
    const deviceId = bound.deviceId;
    const res = await getE2eeRecoveryBlob({ db, user: auth.user, deviceId });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // POST /api/e2ee/devices/recover
  if (pathname === '/api/e2ee/devices/recover' && method === 'POST') {
    const rlRes = await enforceAuthRateLimit('e2ee_recover', `user:${auth.user.userId}`);
    if (rlRes) return rlRes;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const bound = resolveBoundDeviceId(b.deviceId);
    if (!bound.ok) return bound.response;
    const deviceId = bound.deviceId;
    const res = await recoverDeviceWithKeyProof({
      db,
      user: auth.user,
      deviceId,
      publicKeyJwk: b.publicKeyJwk as E2eePublicKeyJwk,
      publicKeyFingerprint: typeof b.publicKeyFingerprint === 'string' ? b.publicKeyFingerprint : '',
      selfWrappedKey: b.selfWrappedKey as DeviceWrappedKeyEnvelope,
      recoveryVerifier: typeof b.recoveryVerifier === 'string' ? b.recoveryVerifier : '',
      nowMs,
    });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // POST /api/e2ee/keys/rotate
  if (pathname === '/api/e2ee/keys/rotate' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const bound = resolveBoundDeviceId(b.actorDeviceId);
    if (!bound.ok) return bound.response;
    const actorDeviceId = bound.deviceId;
    const res = await rotateAccountE2eeKeys({
      db,
      user: auth.user,
      actorDeviceId,
      expectedKeyVersion: typeof b.expectedKeyVersion === 'number' ? b.expectedKeyVersion : -1,
      expectedStateVersion: typeof b.expectedStateVersion === 'number' ? b.expectedStateVersion : -1,
      newKeyId: typeof b.newKeyId === 'string' ? b.newKeyId.trim() : '',
      wrappedKeys: Array.isArray(b.wrappedKeys) ? (b.wrappedKeys as DeviceWrappedKeyEnvelope[]) : [],
      recoveryBlob: b.recoveryBlob as RecoveryKeyBlob,
      recoveryVerifierHash: typeof b.recoveryVerifierHash === 'string' ? b.recoveryVerifierHash : '',
      rotationIdempotencyKey: typeof b.rotationIdempotencyKey === 'string' ? b.rotationIdempotencyKey.trim() : undefined,
      nowMs,
    });
    if (!res.ok) {
      return respondJson(res.status, { code: res.code, message: res.message, ...(res.stateVersion !== undefined ? { stateVersion: res.stateVersion } : {}), retryable: false, requestId });
    }
    return respondJson(res.status, res.data);
  }

  // GET /api/account/export
  if (pathname === '/api/account/export' && method === 'GET') {
    const exported = await exportCloudAccountData(db, auth.user, nowMs);
    return respondJson(200, exported);
  }

  // DELETE /api/account (requires explicit confirmation)
  if (pathname === '/api/account' && method === 'DELETE') {
    const headerConfirmed = request.headers.get('x-meridian-confirm-delete') === 'true';
    let bodyConfirmed = false;
    if (!headerConfirmed && request.headers.get('content-type')?.includes('application/json')) {
      const bodyRes = await parseBody();
      if (!bodyRes.ok) return bodyRes.response;
      bodyConfirmed = bodyRes.data.confirm === true;
    }
    if (!headerConfirmed && !bodyConfirmed) {
      return respondJson(400, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Explicit confirmation ({ confirm: true }) is required to permanently delete your account.',
        retryable: false,
        requestId,
      });
    }
    const receipt = await deleteCloudAccount({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user: auth.user,
      nowMs,
    });
    return respondJson(200, receipt, { 'Set-Cookie': buildClearAuthCookieHeader(request) });
  }

  // POST /api/billing/checkout — Create hosted monthly subscription checkout session
  if (pathname === '/api/billing/checkout' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const checkout = await createStripeCheckoutSession({
      db,
      env,
      user: auth.user,
      returnUrl: typeof bodyRes.data.returnUrl === 'string' ? bodyRes.data.returnUrl : undefined,
      requestOrigin: url.origin,
      premiumAgeDeclaration: bodyRes.data.premiumAgeDeclaration,
      fetchImpl: ctx.fetchImpl,
      nowMs,
    });
    if (!checkout.ok) {
      return respondJson(checkout.status, {
        code: checkout.code,
        message: checkout.message,
        retryable: checkout.status >= 500,
        requestId,
      });
    }
    return respondJson(200, {
      checkoutUrl: checkout.checkoutUrl,
      sessionId: checkout.sessionId,
      provider: checkout.provider,
    });
  }

  // POST /api/billing/portal — Create self-service subscription management / cancellation portal session
  if (pathname === '/api/billing/portal' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const portal = await createStripeBillingPortalSession({
      db,
      env,
      user: auth.user,
      returnUrl: typeof bodyRes.data.returnUrl === 'string' ? bodyRes.data.returnUrl : undefined,
      requestOrigin: url.origin,
      fetchImpl: ctx.fetchImpl,
    });
    if (!portal.ok) {
      return respondJson(portal.status, {
        code: portal.code,
        message: portal.message,
        retryable: portal.status >= 500,
        requestId,
      });
    }
    return respondJson(200, {
      portalUrl: portal.portalUrl,
      provider: portal.provider,
    });
  }

  /* ------------------------- Multi-Device Sync Routes ------------------------- */

  // Fail-closed region gate for cloud sync (production Worker only):
  // /api/sync/* requires cloudAllowed. Checked before the entitlement gate
  // so a region-restricted caller always sees 403 REGION_RESTRICTED and can
  // never sync, regardless of entitlement.
  if (isRegionGateEnforced(env) && pathname.startsWith('/api/sync/') && !regionStatus.cloudAllowed) {
    return respondJson(403, {
      code: 'REGION_RESTRICTED',
      message: 'Cloud sync is not available in your region yet. You can keep using the free offline workspace on this device without an account.',
      retryable: false,
      requestId,
    });
  }

  // Server-side entitlement or preview-period authorization check
  const authorizedForPremiumBackend = auth.user.hasPremiumEntitlement || auth.previewModeFreeForAll;
  if (!authorizedForPremiumBackend) {
    return respondJson(403, {
      code: 'PREMIUM_ENTITLEMENT_REQUIRED',
      message: 'A verified Premium subscription entitlement is required for this endpoint.',
      retryable: false,
      requestId,
    });
  }

  // POST /api/sync/devices/register — Entitlement-gated sync device registration
  if (pathname === '/api/sync/devices/register' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const deviceId = typeof b.deviceId === 'string' ? b.deviceId.trim() : '';
    if (deviceId.length < 4 || deviceId.length > 64) {
      return respondJson(400, { code: 'INVALID_INPUT', message: 'deviceId must be 4-64 characters.', retryable: false, requestId });
    }
    try {
      const device = await registerOrUpdateDevice({
        db,
        userId: auth.user.userId,
        deviceId,
        label: typeof b.label === 'string' ? b.label : 'Web Browser',
        platform: (b.platform === 'pwa_desktop' || b.platform === 'pwa_mobile' ? b.platform : 'web') as DevicePlatform,
        nowMs,
      });
      return respondJson(200, { device });
    } catch (err) {
      const e = err as { code?: string; message?: string };
      if (e.code === 'DEVICE_REVOKED') {
        return respondJson(403, { code: 'DEVICE_REVOKED', message: e.message ?? 'Device is revoked.', retryable: false, requestId });
      }
      throw err;
    }
  }

  // GET /api/sync/devices — Entitlement-gated registered sync devices list
  if (pathname === '/api/sync/devices' && method === 'GET') {
    const devices = await listUserDevices(db, auth.user.userId, auth.sessionDeviceId);
    return respondJson(200, { devices });
  }

  // DELETE /api/sync/devices/:deviceId — Entitlement-gated sync device revocation
  const syncDeviceDeleteMatch = /^\/api\/sync\/devices\/([^/]+)$/.exec(pathname);
  if (syncDeviceDeleteMatch && method === 'DELETE') {
    const targetDeviceId = decodeURIComponent(syncDeviceDeleteMatch[1]);
    const res = await revokeUserDevice({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      userId: auth.user.userId,
      accountIdHash: auth.user.accountIdHash,
      deviceId: targetDeviceId,
      nowMs,
    });
    if (!res.revoked) {
      return respondJson(404, { code: 'NOT_FOUND', message: 'Device not found.', retryable: false, requestId });
    }
    return respondJson(200, {
      revoked: true,
      alreadyRevoked: Boolean(res.alreadyRevoked),
      rotationRequired: Boolean(res.rotationRequired),
      deviceId: targetDeviceId,
    });
  }

  /* ------------------------- Premium Cloud Backup & Restore Routes ------------------------- */

  // GET /api/backups — List backup metadata for authenticated Premium account
  if (pathname === '/api/backups' && method === 'GET') {
    const limitParam = url.searchParams.get('limit');
    const limit = limitParam !== null ? Number(limitParam) : undefined;
    const backups = await listCloudBackups({ db, userId: auth.user.userId, limit });
    return respondJson(200, { backups });
  }

  // POST /api/backups — Create initial or incremental D1-backed cloud backup with SHA-256 checksum
  if (pathname === '/api/backups' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const bound = resolveBoundDeviceId(b.deviceId);
    if (!bound.ok) return bound.response;
    const created = await createCloudBackup({
      db,
      user: auth.user,
      deviceId: bound.deviceId,
      backupType: b.backupType === 'incremental' ? 'incremental' : 'initial',
      parentBackupId: typeof b.parentBackupId === 'string' ? b.parentBackupId : null,
      schemaVersion: typeof b.schemaVersion === 'number' ? b.schemaVersion : 1,
      encrypted: b.encrypted === true,
      payload: (b.payload && typeof b.payload === 'object' && !Array.isArray(b.payload)
        ? b.payload
        : null) as Record<string, unknown>,
      nowMs,
    });
    if (!created.ok) {
      return respondJson(created.status, {
        code: created.code,
        message: created.message,
        retryable: false,
        requestId,
      });
    }
    return respondJson(201, { backup: created.backup });
  }

  // GET / DELETE /api/backups/:backupId
  const backupIdMatch = /^\/api\/backups\/([^/]+)$/.exec(pathname);
  if (backupIdMatch) {
    const backupId = decodeURIComponent(backupIdMatch[1]);
    if (method === 'GET') {
      const previewOnly = url.searchParams.get('preview') === 'true';
      const restored = await getCloudBackupForRestore({
        db,
        userId: auth.user.userId,
        backupId,
        previewOnly,
      });
      if (!restored.ok) {
        return respondJson(restored.status, {
          code: restored.code,
          message: restored.message,
          retryable: false,
          requestId,
        });
      }
      return respondJson(200, { backup: restored.backup });
    }
    if (method === 'DELETE') {
      const deleted = await deleteCloudBackup({ db, userId: auth.user.userId, backupId });
      if (deleted.hasChildren) {
        return respondJson(409, { code: 'BACKUP_HAS_CHILDREN', message: 'Delete newer incremental backups first — this backup still has children.', retryable: false, requestId });
      }
      if (!deleted.deleted) {
        return respondJson(404, { code: 'BACKUP_NOT_FOUND', message: 'Cloud backup not found.', retryable: false, requestId });
      }
      return respondJson(200, { deleted: true, backupId });
    }
  }

  // GET /api/sync/status
  if (pathname === '/api/sync/status' && method === 'GET') {
    const [overview, devices] = await Promise.all([
      getCloudSyncOverview(db, auth.user),
      listUserDevices(db, auth.user.userId, auth.sessionDeviceId),
    ]);
    return respondJson(200, { ...overview, devices });
  }

  // POST /api/sync/push
  if (pathname === '/api/sync/push' && method === 'POST') {
    const syncConsentHeader = (request.headers.get('x-vossan-sync-consent') ?? '').trim().toLowerCase();
    if (syncConsentHeader === 'denied') {
      return respondJson(403, {
        code: 'SYNC_CONSENT_REQUIRED',
        message: 'Cloud sync consent has been withdrawn on this device.',
        retryable: false,
        requestId,
      });
    }
    if (!env.USER_SYNC_COORDINATOR) {
      return respondJson(503, {
        code: 'SYNC_COORDINATOR_UNAVAILABLE',
        message: 'UserSyncCoordinatorDO binding is not configured.',
        retryable: true,
        requestId,
      });
    }
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const batch = bodyRes.data as unknown as SyncPushBatchRequest;
    if (!batch || !batch.deviceId || !batch.cursor || !Array.isArray(batch.mutations)) {
      return respondJson(400, {
        code: 'INVALID_SYNC_BATCH',
        message: 'Sync push payload requires deviceId, cursor, and mutations array.',
        retryable: false,
        requestId,
      });
    }
    const boundPushDevice = resolveBoundDeviceId(batch.deviceId);
    if (!boundPushDevice.ok) {
      const revokedRow = await db
        .prepare('SELECT revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
        .bind(auth.user.userId, batch.deviceId.trim())
        .first<{ revoked_at_ms: number | null }>();
      if (revokedRow && revokedRow.revoked_at_ms !== null && revokedRow.revoked_at_ms !== undefined) {
        return respondJson(403, {
          code: 'DEVICE_REVOKED',
          message: 'This device has been revoked and can no longer synchronize.',
          retryable: false,
          requestId,
        });
      }
      return boundPushDevice.response;
    }
    // Health-data sync is hard-blocked for ages 13–15 by design: workout /
    // nutrition / wellbeing records stay local on-device only.
    if (
      auth.user.ageBand === '13_15' &&
      batch.mutations.some((m) => isHealthSyncEntityType(String((m as { entityType?: unknown }).entityType ?? '')))
    ) {
      return respondJson(403, {
        code: 'health_data_sync_blocked_for_age_band',
        message: 'Health data sync (workouts, nutrition, wellbeing) stays local on-device only for ages 13–15.',
        retryable: false,
        requestId,
      });
    }
    // Health-data sync for 16_17 and 18_plus requires explicit opt-in
    // consent: workout / nutrition / wellbeing records stay local until the
    // user consents (PATCH /api/auth/profile { healthDataSyncConsented: true }).
    if (
      (auth.user.ageBand === '16_17' || auth.user.ageBand === '18_plus') &&
      !auth.user.healthDataSyncConsented &&
      batch.mutations.some((m) => isHealthSyncEntityType(String((m as { entityType?: unknown }).entityType ?? '')))
    ) {
      return respondJson(403, {
        code: 'health_data_sync_consent_required',
        message: 'Enable health data sync consent in your profile before syncing workouts, nutrition, or wellbeing records.',
        retryable: false,
        requestId,
      });
    }
    const pushRes = await handleSyncPush({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user: auth.user,
      batch: { ...batch, deviceId: boundPushDevice.deviceId },
      nowMs,
    });
    if (!pushRes.ok) {
      const extraHeaders = pushRes.retryAfterMs
        ? { 'Retry-After': String(Math.max(1, Math.ceil(pushRes.retryAfterMs / 1000))) }
        : undefined;
      return respondJson(
        pushRes.status,
        {
          code: pushRes.code,
          message: pushRes.message,
          errors: pushRes.errors,
          requiresCleanResync: pushRes.requiresCleanResync,
          retryable: Boolean(pushRes.retryable),
          ...(pushRes.retryAfterMs ? { retryAfterMs: pushRes.retryAfterMs } : {}),
          requestId,
        },
        extraHeaders,
      );
    }
    return respondJson(200, pushRes.response);
  }

  // GET /api/sync/pull
  if (pathname === '/api/sync/pull' && method === 'GET') {
    if (!env.USER_SYNC_COORDINATOR) {
      return respondJson(503, {
        code: 'SYNC_COORDINATOR_UNAVAILABLE',
        message: 'UserSyncCoordinatorDO binding is not configured.',
        retryable: true,
        requestId,
      });
    }
    const rawPullDeviceId = url.searchParams.get('deviceId');
    const boundPullDevice = resolveBoundDeviceId(rawPullDeviceId);
    if (!boundPullDevice.ok) {
      const trimmedPull = rawPullDeviceId?.trim() ?? '';
      const revokedRow = trimmedPull
        ? await db
            .prepare('SELECT revoked_at_ms FROM devices WHERE user_id = ? AND device_id = ? LIMIT 1')
            .bind(auth.user.userId, trimmedPull)
            .first<{ revoked_at_ms: number | null }>()
        : null;
      if (revokedRow && revokedRow.revoked_at_ms !== null && revokedRow.revoked_at_ms !== undefined) {
        return respondJson(403, {
          code: 'DEVICE_REVOKED',
          message: 'This device has been revoked and can no longer synchronize.',
          retryable: false,
          requestId,
        });
      }
      return boundPullDevice.response;
    }
    const deviceId = boundPullDevice.deviceId;
    const syncEpoch = Number(url.searchParams.get('syncEpoch') ?? auth.user.syncEpoch);
    const afterServerSeq = Number(url.searchParams.get('afterServerSeq') ?? 0);
    const snapshotHighWatermarkParam = url.searchParams.get('snapshotHighWatermarkSeq');
    const pageSizeParam = url.searchParams.get('pageSize');

    if (!deviceId || !Number.isInteger(syncEpoch) || !Number.isInteger(afterServerSeq) || afterServerSeq < 0) {
      return respondJson(400, {
        code: 'INVALID_INPUT',
        message: 'Valid deviceId, syncEpoch, and afterServerSeq query parameters are required.',
        retryable: false,
        requestId,
      });
    }

    const pullRes = await handleSyncPull({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user: auth.user,
      deviceId,
      syncEpoch,
      afterServerSeq,
      snapshotHighWatermarkSeq: snapshotHighWatermarkParam !== null ? Number(snapshotHighWatermarkParam) : undefined,
      pageSize: pageSizeParam !== null ? Number(pageSizeParam) : undefined,
      nowMs,
    });
    if (!pullRes.ok) {
      return respondJson(pullRes.status, {
        code: pullRes.code,
        message: pullRes.message,
        requiresCleanResync: pullRes.requiresCleanResync,
        retryable: false,
        requestId,
      });
    }
    return respondJson(200, pullRes.response);
  }

  /* ------------------------- Premium Leaderboard ------------------------- */

  // GET /api/leaderboard
  if (pathname === '/api/leaderboard' && method === 'GET') {
    const rawPeriod = url.searchParams.get('period') ?? 'weekly';
    const period: LeaderboardPeriod =
      rawPeriod === 'monthly' || rawPeriod === 'all_time' ? rawPeriod : 'weekly';
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
    const board = await queryLeaderboard({
      db,
      currentUserId: auth.user.userId,
      period,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      nowMs,
    });
    return respondJson(200, board);
  }

  /* ------------------------- Premium Community ------------------------- */

  // Region gate for Community content routes (production Worker only).
  // Adults require communityAllowed; minors (13-17) require
  // teenCommunityAllowed (which additionally blocks AU). Applies to ALL
  // Community content routes (feed, posts, comments, reports, profiles,
  // blocks) — NOT to standing, appeals, guidelines acceptance, or
  // AI-moderation consent, which must stay reachable so a restricted-region
  // user can still check standing, appeal a strike, and manage consent.
  // /api/account/export is likewise never region-gated.
  const communityRegionBlocked =
    isRegionGateEnforced(env) &&
    (isMinorAgeBand(auth.user.ageBand)
      ? !regionStatus.teenCommunityAllowed
      : !regionStatus.communityAllowed);
  const requireCommunityRegionAllowed = (): Response | null =>
    communityRegionBlocked
      ? respondJson(403, {
          code: 'REGION_RESTRICTED',
          message: isMinorAgeBand(auth.user.ageBand)
            ? 'Community is not available for teen accounts in your region yet. You can keep using the free offline workspace on this device without an account.'
            : 'Community is not available in your region yet. You can keep using the free offline workspace on this device without an account.',
          retryable: false,
          requestId,
        })
      : null;

  // Viewer segment for zero cross-segment visibility (teen 13-17 vs adult 18+).
  const viewerSegment = getCommunitySegmentForAgeBand(auth.user.ageBand ?? '18_plus');

  // POST /api/community/guidelines/accept
  if (pathname === '/api/community/guidelines/accept' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const accepted = await acceptCommunityGuidelines({
      db,
      userId: auth.user.userId,
      screeningNoticeShown: b.screeningNoticeShown !== false,
      nowMs,
    });
    return respondJson(200, accepted);
  }

  // GET /api/community/standing
  if (pathname === '/api/community/standing' && method === 'GET') {
    const standing = await getCommunityStanding({ db, userId: auth.user.userId, nowMs });
    if (!standing) {
      return respondJson(404, { code: 'NOT_FOUND', message: 'Account not found.', retryable: false, requestId });
    }
    return respondJson(200, { standing });
  }

  // POST /api/community/screening-notice/ack (records one-time disclosure notice timestamp; not a consent)
  if (pathname === '/api/community/screening-notice/ack' && method === 'POST') {
    const res = await acknowledgeCommunityScreeningNotice({ db, userId: auth.user.userId, nowMs });
    return respondJson(200, res);
  }

  // POST /api/community/moderation-consent (deprecated no-op kept region-exempt for legacy clients;
  // automated screening is now required and never gated by consent)
  if (pathname === '/api/community/moderation-consent' && method === 'POST') {
    return respondJson(200, { ok: true, screeningRequired: true, deprecated: true });
  }

  // GET / POST /api/community/blocks
  if (pathname === '/api/community/blocks' && method === 'GET') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const blocks = await listCommunityBlocks({ db, blockerUserId: auth.user.userId });
    return respondJson(200, { blocks });
  }
  if (pathname === '/api/community/blocks' && method === 'POST') {
    const regionBlocked = requireCommunityRegionAllowed();
    if (regionBlocked) return regionBlocked;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const blocked = await blockCommunityUser({
      db,
      blockerUserId: auth.user.userId,
      blockedUserId: typeof b.blockedUserId === 'string' ? b.blockedUserId : '',
      nowMs,
    });
    if (!blocked.ok) {
      return respondJson(blocked.status, { code: blocked.code, message: blocked.message, retryable: false, requestId });
    }
    return respondJson(201, { blockId: blocked.blockId });
  }
  const blockDeleteMatch = /^\/api\/community\/blocks\/([^/]+)$/.exec(pathname);
  if (blockDeleteMatch && method === 'DELETE') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const removed = await unblockCommunityUser({
      db,
      blockerUserId: auth.user.userId,
      blockedUserId: decodeURIComponent(blockDeleteMatch[1]),
    });
    return respondJson(200, { removed: removed.removed });
  }

  // POST /api/community/appeals
  if (pathname === '/api/community/appeals' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const appeal = await submitCommunityAppeal({
      db,
      userId: auth.user.userId,
      strikeId: typeof b.strikeId === 'string' ? b.strikeId : undefined,
      targetType: b.targetType === 'post' || b.targetType === 'comment' ? b.targetType : undefined,
      mappedCategory: typeof b.mappedCategory === 'string' ? b.mappedCategory : undefined,
      reason: typeof b.reason === 'string' ? b.reason : undefined,
      nowMs,
    });
    if (!appeal.ok) {
      return respondJson(appeal.status, { code: appeal.code, message: appeal.message, retryable: false, requestId });
    }
    return respondJson(201, { appealId: appeal.appealId, strikeId: appeal.strikeId });
  }

  // POST /api/leaderboard/report-nickname
  if (pathname === '/api/leaderboard/report-nickname' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const reported = await reportLeaderboardNickname({
      db,
      reporterUserId: auth.user.userId,
      targetUserId: typeof b.targetUserId === 'string' ? b.targetUserId : '',
      reason: typeof b.reason === 'string' ? b.reason : '',
      details: typeof b.details === 'string' ? b.details : undefined,
      nowMs,
    });
    if (!reported.ok) {
      return respondJson(reported.status, { code: reported.code, message: reported.message, retryable: false, requestId });
    }
    return respondJson(201, { reportId: reported.reportId });
  }



  // GET /api/community/posts
  if (pathname === '/api/community/posts' && method === 'GET') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 15);
    const categoryFilter = url.searchParams.get('category') ?? undefined;
    const feed = await listCommunityPosts({
      db,
      currentUserId: auth.user.userId,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 15,
      category: categoryFilter,
      viewerSegment,
    });
    return respondJson(200, feed);
  }

  // POST /api/community/posts
  if (pathname === '/api/community/posts' && method === 'POST') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const created = await createCommunityPost({
      db,
      currentUserId: auth.user.userId,
      category: typeof b.category === 'string' ? b.category : 'milestone',
      title: typeof b.title === 'string' ? b.title : '',
      body: typeof b.body === 'string' ? b.body : '',
      nowMs,
      env,
      fetchImpl: ctx.fetchImpl,
    });
    if (!created.ok) {
      return respondJson(created.status, {
        code: created.code,
        message: created.message,
        ...(created.category ? { category: created.category } : {}),
        ...(created.guidelinesCategory ? { guidelinesCategory: created.guidelinesCategory } : {}),
        ...(created.appealEligible ? { appealEligible: true } : {}),
        retryable: false,
        requestId,
      });
    }
    if (created.pendingReview) {
      return respondJson(202, { post: created.post, pendingReview: true, message: created.message });
    }
    return respondJson(201, { post: created.post });
  }

  // POST /api/community/reports
  if (pathname === '/api/community/reports' && method === 'POST') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const reported = await reportCommunityContent({
      db,
      reporterUserId: auth.user.userId,
      targetType: b.targetType as 'post' | 'comment',
      targetId: typeof b.targetId === 'string' ? b.targetId : '',
      reason: typeof b.reason === 'string' ? b.reason : '',
      details: typeof b.details === 'string' ? b.details : undefined,
      // NOTE: a client-supplied `brigadingDetected` is deliberately NOT
      // forwarded — brigading is computed purely server-side.
      nowMs,
    });
    if (!reported.ok) {
      return respondJson(reported.status, { code: reported.code, message: reported.message, retryable: false, requestId });
    }
    return respondJson(201, reported);
  }

  // GET /api/community/profiles/:handle
  const profileMatch = /^\/api\/community\/profiles\/([^/]+)$/.exec(pathname);
  if (profileMatch && method === 'GET') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const profile = await getPublicCommunityProfileByHandle(db, decodeURIComponent(profileMatch[1]), viewerSegment);
    if (!profile) {
      return respondJson(404, { code: 'NOT_FOUND', message: 'Public profile not found.', retryable: false, requestId });
    }
    return respondJson(200, { profile });
  }

  // POST /api/community/posts/:postId/comments
  const postCommentsMatch = /^\/api\/community\/posts\/([^/]+)\/comments$/.exec(pathname);
  if (postCommentsMatch && method === 'POST') {
    const blocked = requireCommunityRegionAllowed();
    if (blocked) return blocked;
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const created = await createCommunityComment({
      db,
      currentUserId: auth.user.userId,
      postId: decodeURIComponent(postCommentsMatch[1]),
      body: typeof bodyRes.data.body === 'string' ? bodyRes.data.body : '',
      nowMs,
      env,
      fetchImpl: ctx.fetchImpl,
    });
    if (!created.ok) {
      return respondJson(created.status, {
        code: created.code,
        message: created.message,
        ...(created.category ? { category: created.category } : {}),
        ...(created.guidelinesCategory ? { guidelinesCategory: created.guidelinesCategory } : {}),
        ...(created.appealEligible ? { appealEligible: true } : {}),
        retryable: false,
        requestId,
      });
    }
    if (created.pendingReview) {
      return respondJson(202, { comment: created.comment, pendingReview: true, message: created.message });
    }
    return respondJson(201, { comment: created.comment });
  }

  // GET / PATCH / DELETE /api/community/posts/:postId
  const postMatch = /^\/api\/community\/posts\/([^/]+)$/.exec(pathname);
  if (postMatch) {
    const postId = decodeURIComponent(postMatch[1]);
    if (method === 'GET') {
      const blocked = requireCommunityRegionAllowed();
      if (blocked) return blocked;
      const commentsPage = Number(url.searchParams.get('commentsPage') ?? 1);
      const commentsPageSize = Number(url.searchParams.get('commentsPageSize') ?? 20);
      const detail = await getCommunityPostDetail({
        db,
        currentUserId: auth.user.userId,
        postId,
        commentsPage: Number.isFinite(commentsPage) ? commentsPage : 1,
        commentsPageSize: Number.isFinite(commentsPageSize) ? commentsPageSize : 20,
        viewerSegment,
      });
      if (!detail) {
        return respondJson(404, { code: 'NOT_FOUND', message: 'Post not found.', retryable: false, requestId });
      }
      return respondJson(200, detail);
    }
    if (method === 'PATCH') {
      const blocked = requireCommunityRegionAllowed();
      if (blocked) return blocked;
      const bodyRes = await parseBody();
      if (!bodyRes.ok) return bodyRes.response;
      const b = bodyRes.data;
      const updated = await updateCommunityPost({
        db,
        currentUserId: auth.user.userId,
        postId,
        title: typeof b.title === 'string' ? b.title : undefined,
        body: typeof b.body === 'string' ? b.body : undefined,
        category: typeof b.category === 'string' ? b.category : undefined,
        nowMs,
        env,
        fetchImpl: ctx.fetchImpl,
      });
      if (!updated.ok) {
        return respondJson(updated.status, {
          code: updated.code,
          message: updated.message,
          ...(updated.category ? { category: updated.category } : {}),
          ...(updated.guidelinesCategory ? { guidelinesCategory: updated.guidelinesCategory } : {}),
          ...(updated.appealEligible ? { appealEligible: true } : {}),
          retryable: false,
          requestId,
        });
      }
      if (updated.pendingReview) {
        return respondJson(202, { post: updated.post, pendingReview: true, message: updated.message });
      }
      return respondJson(200, { post: updated.post });
    }
    if (method === 'DELETE') {
      const blocked = requireCommunityRegionAllowed();
      if (blocked) return blocked;
      const deleted = await deleteCommunityPost({
        db,
        currentUserId: auth.user.userId,
        postId,
        nowMs,
      });
      if (!deleted.ok) {
        return respondJson(deleted.status, { code: deleted.code, message: deleted.message, retryable: false, requestId });
      }
      return respondJson(200, { deleted: true, postId });
    }
  }

  // PATCH / DELETE /api/community/comments/:commentId
  const commentMatch = /^\/api\/community\/comments\/([^/]+)$/.exec(pathname);
  if (commentMatch) {
    const commentId = decodeURIComponent(commentMatch[1]);
    if (method === 'PATCH') {
      const blocked = requireCommunityRegionAllowed();
      if (blocked) return blocked;
      const bodyRes = await parseBody();
      if (!bodyRes.ok) return bodyRes.response;
      const updated = await updateCommunityComment({
        db,
        currentUserId: auth.user.userId,
        commentId,
        body: typeof bodyRes.data.body === 'string' ? bodyRes.data.body : '',
        nowMs,
        env,
        fetchImpl: ctx.fetchImpl,
      });
      if (!updated.ok) {
        return respondJson(updated.status, {
          code: updated.code,
          message: updated.message,
          ...(updated.category ? { category: updated.category } : {}),
          ...(updated.guidelinesCategory ? { guidelinesCategory: updated.guidelinesCategory } : {}),
          ...(updated.appealEligible ? { appealEligible: true } : {}),
          retryable: false,
          requestId,
        });
      }
      if (updated.pendingReview) {
        return respondJson(202, { comment: updated.comment, pendingReview: true, message: updated.message });
      }
      return respondJson(200, { comment: updated.comment });
    }
    if (method === 'DELETE') {
      const blocked = requireCommunityRegionAllowed();
      if (blocked) return blocked;
      const deleted = await deleteCommunityComment({
        db,
        currentUserId: auth.user.userId,
        commentId,
        nowMs,
      });
      if (!deleted.ok) {
        return respondJson(deleted.status, { code: deleted.code, message: deleted.message, retryable: false, requestId });
      }
      return respondJson(200, { deleted: true, commentId });
    }
  }

  return respondJson(404, { code: 'NOT_FOUND', message: 'Premium API endpoint not found.', retryable: false, requestId });
}
