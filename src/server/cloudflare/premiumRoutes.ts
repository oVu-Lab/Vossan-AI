import type { DevicePlatform, LeaderboardPeriod } from '../../domain/premiumContracts';
import type { SyncPushBatchRequest } from '../../domain/syncContracts';
import { readBoundedJsonBody } from '../security/corsAndCsrf';
import { ENDPOINT_POLICY_REGISTRY, type EndpointCategory } from '../security/policyRegistry';
import {
  buildAuthSessionCookieHeader,
  buildClearAuthCookieHeader,
  confirmEmailVerificationToken,
  confirmPasswordRecoveryToken,
  deleteCloudAccount,
  exportCloudAccountData,
  getServerEntitlementSnapshot,
  isPreviewPremiumFreeForAll,
  listUserDevices,
  loginAccount,
  logoutSession,
  registerAccount,
  registerOrUpdateDevice,
  requestAuthActionToken,
  revokeUserDevice,
  updatePublicProfileMetadata,
  validateAuthSession,
} from './authService';
import {
  createCommunityComment,
  createCommunityPost,
  deleteCommunityComment,
  deleteCommunityPost,
  getCommunityPostDetail,
  getPublicCommunityProfileByHandle,
  listCommunityPosts,
  reportCommunityContent,
  updateCommunityComment,
  updateCommunityPost,
} from './communityService';
import { queryLeaderboard } from './leaderboardService';
import { getCloudSyncOverview, handleSyncPull, handleSyncPush } from './syncService';
import type { MeridianWorkerEnv } from './types';

/**
 * Premium Backend HTTP Route Dispatcher (L2 Server, Cloudflare Workers + D1 + UserSyncCoordinatorDO).
 *
 * Handles:
 * - `/api/auth/*` (register, login, logout, me, profile, devices, device revoke)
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
    pathname === '/api/entitlements' ||
    pathname === '/api/account' ||
    pathname === '/api/account/export' ||
    pathname.startsWith('/api/sync/') ||
    pathname === '/api/leaderboard' ||
    pathname.startsWith('/api/community/')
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
  respondJson: (status: number, payload: unknown, extraHeaders?: Record<string, string>) => Response;
}

export async function handlePremiumApiRoute(ctx: PremiumRouteContext): Promise<Response> {
  const { request, url, method, pathname, env, category, requestId, nowMs, respondJson } = ctx;
  const db = env.MERIDIAN_DB;

  if (!db) {
    return respondJson(503, {
      code: 'D1_NOT_CONFIGURED',
      message: 'Cloudflare D1 database binding (MERIDIAN_DB) is not configured in this environment.',
      retryable: false,
      requestId,
    });
  }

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

  /* ------------------------- Unauthenticated Auth Routes ------------------------- */

  // POST /api/auth/register
  if (pathname === '/api/auth/register' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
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
      nowMs,
    });
    if (!reg.ok) {
      return respondJson(reg.status, { code: reg.code, message: reg.message, retryable: false, requestId });
    }
    return respondJson(
      201,
      {
        user: reg.user,
        deviceId: reg.deviceId,
        previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
      },
      { 'Set-Cookie': buildAuthSessionCookieHeader(reg.sessionToken, request) },
    );
  }

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const login = await loginAccount({
      db,
      email: typeof b.email === 'string' ? b.email : '',
      password: typeof b.password === 'string' ? b.password : '',
      deviceId: typeof b.deviceId === 'string' ? b.deviceId : undefined,
      deviceLabel: typeof b.deviceLabel === 'string' ? b.deviceLabel : undefined,
      platform: (b.platform === 'pwa_desktop' || b.platform === 'pwa_mobile' ? b.platform : 'web') as DevicePlatform,
      nowMs,
    });
    if (!login.ok) {
      return respondJson(login.status, { code: login.code, message: login.message, retryable: false, requestId });
    }
    return respondJson(
      200,
      {
        user: login.user,
        deviceId: login.deviceId,
        previewModeFreeForAll: isPreviewPremiumFreeForAll(env),
      },
      { 'Set-Cookie': buildAuthSessionCookieHeader(login.sessionToken, request) },
    );
  }

  // POST /api/auth/verify-email/request & /confirm (secure boundary; requires external email provider)
  if (pathname === '/api/auth/verify-email/request' && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const res = await requestAuthActionToken({
      db,
      email: typeof bodyRes.data.email === 'string' ? bodyRes.data.email : '',
      purpose: 'email_verification',
      nowMs,
    });
    if (!res.ok) return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    return respondJson(200, { requested: true, expiresAtIso: res.expiresAtIso });
  }
  if (pathname === '/api/auth/verify-email/confirm' && method === 'POST') {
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
    const res = await requestAuthActionToken({
      db,
      email: typeof bodyRes.data.email === 'string' ? bodyRes.data.email : '',
      purpose: 'password_recovery',
      nowMs,
    });
    if (!res.ok) return respondJson(res.status, { code: res.code, message: res.message, retryable: false, requestId });
    return respondJson(200, { requested: true, expiresAtIso: res.expiresAtIso });
  }
  if (pathname === '/api/auth/recovery/confirm' && method === 'POST') {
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

  // POST /api/auth/logout
  if (pathname === '/api/auth/logout' && method === 'POST') {
    await logoutSession(db, auth.sessionHash, nowMs);
    return respondJson(
      200,
      { loggedOut: true, requestId },
      { 'Set-Cookie': buildClearAuthCookieHeader(request) },
    );
  }

  // PATCH /api/auth/profile — update public displayName / bio / equippedBadgeId
  if (pathname === '/api/auth/profile' && method === 'PATCH') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const b = bodyRes.data;
    const updated = await updatePublicProfileMetadata({
      db,
      userId: auth.user.userId,
      displayName: typeof b.displayName === 'string' ? b.displayName : undefined,
      publicBio: typeof b.publicBio === 'string' ? b.publicBio : undefined,
      equippedBadgeId:
        b.equippedBadgeId === null || typeof b.equippedBadgeId === 'string' ? b.equippedBadgeId : undefined,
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
    const device = await registerOrUpdateDevice({
      db,
      userId: auth.user.userId,
      deviceId,
      label: typeof b.label === 'string' ? b.label : 'Web Browser',
      platform: (b.platform === 'pwa_desktop' || b.platform === 'pwa_mobile' ? b.platform : 'web') as DevicePlatform,
      nowMs,
    });
    return respondJson(200, { device });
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
    return respondJson(200, { revoked: true, deviceId: targetDeviceId });
  }

  // GET /api/account/export
  if (pathname === '/api/account/export' && method === 'GET') {
    const exported = await exportCloudAccountData(db, auth.user, nowMs);
    return respondJson(200, exported);
  }

  // DELETE /api/account
  if (pathname === '/api/account' && method === 'DELETE') {
    const receipt = await deleteCloudAccount({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user: auth.user,
      nowMs,
    });
    return respondJson(200, receipt, { 'Set-Cookie': buildClearAuthCookieHeader(request) });
  }

  /* ------------------------- Multi-Device Sync Routes ------------------------- */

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
    const pushRes = await handleSyncPush({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user: auth.user,
      batch,
      nowMs,
    });
    if (!pushRes.ok) {
      return respondJson(pushRes.status, {
        code: pushRes.code,
        message: pushRes.message,
        errors: pushRes.errors,
        requiresCleanResync: pushRes.requiresCleanResync,
        retryable: false,
        requestId,
      });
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
    const deviceId = url.searchParams.get('deviceId')?.trim() || auth.sessionDeviceId || '';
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

  // GET /api/community/posts
  if (pathname === '/api/community/posts' && method === 'GET') {
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 15);
    const categoryFilter = url.searchParams.get('category') ?? undefined;
    const feed = await listCommunityPosts({
      db,
      currentUserId: auth.user.userId,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 15,
      category: categoryFilter,
    });
    return respondJson(200, feed);
  }

  // POST /api/community/posts
  if (pathname === '/api/community/posts' && method === 'POST') {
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
    });
    if (!created.ok) {
      return respondJson(created.status, { code: created.code, message: created.message, retryable: false, requestId });
    }
    return respondJson(201, { post: created.post });
  }

  // POST /api/community/reports
  if (pathname === '/api/community/reports' && method === 'POST') {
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
    const profile = await getPublicCommunityProfileByHandle(db, decodeURIComponent(profileMatch[1]));
    if (!profile) {
      return respondJson(404, { code: 'NOT_FOUND', message: 'Public profile not found.', retryable: false, requestId });
    }
    return respondJson(200, { profile });
  }

  // POST /api/community/posts/:postId/comments
  const postCommentsMatch = /^\/api\/community\/posts\/([^/]+)\/comments$/.exec(pathname);
  if (postCommentsMatch && method === 'POST') {
    const bodyRes = await parseBody();
    if (!bodyRes.ok) return bodyRes.response;
    const created = await createCommunityComment({
      db,
      currentUserId: auth.user.userId,
      postId: decodeURIComponent(postCommentsMatch[1]),
      body: typeof bodyRes.data.body === 'string' ? bodyRes.data.body : '',
      nowMs,
    });
    if (!created.ok) {
      return respondJson(created.status, { code: created.code, message: created.message, retryable: false, requestId });
    }
    return respondJson(201, { comment: created.comment });
  }

  // GET / PATCH / DELETE /api/community/posts/:postId
  const postMatch = /^\/api\/community\/posts\/([^/]+)$/.exec(pathname);
  if (postMatch) {
    const postId = decodeURIComponent(postMatch[1]);
    if (method === 'GET') {
      const commentsPage = Number(url.searchParams.get('commentsPage') ?? 1);
      const commentsPageSize = Number(url.searchParams.get('commentsPageSize') ?? 20);
      const detail = await getCommunityPostDetail({
        db,
        currentUserId: auth.user.userId,
        postId,
        commentsPage: Number.isFinite(commentsPage) ? commentsPage : 1,
        commentsPageSize: Number.isFinite(commentsPageSize) ? commentsPageSize : 20,
      });
      if (!detail) {
        return respondJson(404, { code: 'NOT_FOUND', message: 'Post not found.', retryable: false, requestId });
      }
      return respondJson(200, detail);
    }
    if (method === 'PATCH') {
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
      });
      if (!updated.ok) {
        return respondJson(updated.status, { code: updated.code, message: updated.message, retryable: false, requestId });
      }
      return respondJson(200, { post: updated.post });
    }
    if (method === 'DELETE') {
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
      const bodyRes = await parseBody();
      if (!bodyRes.ok) return bodyRes.response;
      const updated = await updateCommunityComment({
        db,
        currentUserId: auth.user.userId,
        commentId,
        body: typeof bodyRes.data.body === 'string' ? bodyRes.data.body : '',
        nowMs,
      });
      if (!updated.ok) {
        return respondJson(updated.status, { code: updated.code, message: updated.message, retryable: false, requestId });
      }
      return respondJson(200, { comment: updated.comment });
    }
    if (method === 'DELETE') {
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
