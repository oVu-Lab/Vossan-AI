import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { E2EE_CRYPTO_CONSTANTS, type DeviceWrappedKeyEnvelope, type RecoveryKeyBlob } from '../../domain/e2eeContracts';
import {
  E2eeKeyRing,
  generateAccountMasterKey,
  generateDeviceKeyPair,
  generateRecoveryKey,
  unwrapKeyBundleForDevice,
  unwrapKeyBundleFromRecovery,
} from '../../infrastructure/crypto/e2eeCrypto';
import { LocalPremiumPreferencesStore } from '../../infrastructure/premium/localPremiumStore';
import { PremiumService } from '../../application/premiumService';
import type { EmailDeliveryProviderPort } from './authService';
import { createMeridianWorkerHandler } from './worker';
import type { MeridianWorkerEnv, WorkersRateLimitBinding } from './types';
import { getLegalPolicyById, type TermsAcceptanceProof } from '../../domain/legalConsent';
import { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } from '../localD1Adapter';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

function createWindow3TestEnv(options?: {
  now?: () => number;
  emailProvider?: EmailDeliveryProviderPort;
}) {
  const db = new LocalSqliteD1Database(':memory:');
  const appliedMigrations = db.applyMigrationsDir(MIGRATIONS_DIR);
  const syncDo = createInMemorySyncCoordinatorNamespace(options?.now ?? (() => Date.now()));

  const counts = new Map<string, number>();
  const edgeLimiter: WorkersRateLimitBinding = {
    async limit({ key, delta = 1 }) {
      const next = (counts.get(key) ?? 0) + delta;
      counts.set(key, next);
      return { success: next <= 500 };
    },
  };

  const env: MeridianWorkerEnv = {
    ENVIRONMENT: 'test',
    ALLOWED_ORIGINS: 'https://vossan.test',
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'true',
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: syncDo,
    EDGE_API_RATE_LIMITER: edgeLimiter,
  };

  const auditLines: string[] = [];
  const handler = createMeridianWorkerHandler({
    now: options?.now ?? (() => Date.now()),
    emailProvider: options?.emailProvider,
    onAuditLog: (line) => auditLines.push(line),
  });
  return { db, appliedMigrations, env, handler, auditLines };
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0] ?? '';
}

async function apiReq(
  handler: ReturnType<typeof createMeridianWorkerHandler>,
  env: MeridianWorkerEnv,
  method: string,
  pathname: string,
  options?: { cookie?: string; body?: unknown; headers?: Record<string, string> },
) {
  const headers: Record<string, string> = {
    Origin: 'https://vossan.test',
    'X-Meridian-Requested-With': 'meridian-web',
    ...(options?.headers ?? {}),
  };
  if (options?.cookie) headers.Cookie = options.cookie;
  if (options?.body !== undefined) headers['Content-Type'] = 'application/json';

  const req = new Request(`https://vossan.test${pathname}`, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler.fetch(req, env);
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json, cookie: extractCookie(res) };
}

/** Registration requires Terms acceptance; built from live policy metadata. */
const WINDOW3_TERMS_ACCEPTANCE: TermsAcceptanceProof = (() => {
  const termsPolicy = getLegalPolicyById('terms');
  if (!termsPolicy) throw new Error('Terms policy metadata unavailable');
  return {
    policyId: 'terms',
    policyVersion: termsPolicy.version,
    materialRevision: termsPolicy.materialRevision,
    accepted: true,
    acceptedAtIso: '2026-11-30T18:30:00.000Z',
  };
})();

describe('Window 3 — Cross-Device E2EE, Device Security, Auth Hardening, Privacy Export & Account Deletion', () => {
  it('1. Applies migration 0005 cleanly and executes full cross-device E2EE lifecycle: bootstrap, enrollment, approval, revocation, rotation, concurrency & idempotency', async () => {
    const nowMs = Date.parse('2026-11-30T14:00:00.000Z');
    const { db, appliedMigrations, env, handler, auditLines } = createWindow3TestEnv({ now: () => nowMs });
    assert.ok(appliedMigrations.includes('0005_window3_e2ee_and_account_hardening.sql'));

    // Register primary device A
    const regA = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: {
        email: 'e2ee@example.com',
        password: 'StrongPassword123!',
        displayName: 'E2EE User',
        deviceId: 'dev-alpha-1',
        deviceLabel: 'MacBook',
        platform: 'web',
        termsAcceptance: WINDOW3_TERMS_ACCEPTANCE,
        birthYear: 1995,
        birthMonth: 6,
      },
    });
    assert.equal(regA.res.status, 201);
    const accountIdHash = (regA.json.user as { accountIdHash: string }).accountIdHash;

    // Device A bootstraps E2EE v1 with real Web Crypto
    const kpA = await generateDeviceKeyPair('dev-alpha-1');
    const amkV1 = generateAccountMasterKey(1);
    const ringA = await E2eeKeyRing.createFromKeyMaterials({ accountIdHash, currentKeyVersion: 1, keys: [amkV1] });
    const recoveryKey = generateRecoveryKey();
    const selfWrapA = await ringA.wrapForDevice({ targetDeviceId: 'dev-alpha-1', targetPublicKeyJwk: kpA.publicKeyJwk });
    const recoveryBlobV1 = await ringA.wrapForRecovery({
      recoveryKey,
      iterations: E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations,
    });
    const verifierV1 = await ringA.deriveCurrentRecoveryVerifier();

    const boot1 = await apiReq(handler, env, 'POST', '/api/e2ee/bootstrap', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-alpha-1',
        publicKeyJwk: kpA.publicKeyJwk,
        publicKeyFingerprint: kpA.publicKeyFingerprint,
        selfWrappedKey: selfWrapA,
        recoveryBlob: recoveryBlobV1,
        recoveryVerifierHash: verifierV1.recoveryVerifierHash,
      },
    });
    assert.equal(boot1.res.status, 201);
    assert.equal(boot1.json.keyVersion, 1);

    // Repeated bootstrap is idempotent
    const bootReplay = await apiReq(handler, env, 'POST', '/api/e2ee/bootstrap', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-alpha-1',
        publicKeyJwk: kpA.publicKeyJwk,
        publicKeyFingerprint: kpA.publicKeyFingerprint,
        selfWrappedKey: selfWrapA,
        recoveryBlob: recoveryBlobV1,
        recoveryVerifierHash: verifierV1.recoveryVerifierHash,
      },
    });
    assert.equal(bootReplay.res.status, 200);
    assert.equal(bootReplay.json.idempotentReplay, true);

    // Device B signs in and requests enrollment (starts as pending_approval; cannot self-authorize)
    const loginB = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: {
        email: 'e2ee@example.com',
        password: 'StrongPassword123!',
        deviceId: 'dev-beta-2',
        deviceLabel: 'iPhone',
        platform: 'pwa_mobile',
      },
    });
    assert.equal(loginB.res.status, 200);
    const kpB = await generateDeviceKeyPair('dev-beta-2');

    const enrollReq = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/request', {
      cookie: loginB.cookie,
      body: {
        deviceId: 'dev-beta-2',
        publicKeyJwk: kpB.publicKeyJwk,
        publicKeyFingerprint: kpB.publicKeyFingerprint,
      },
    });
    assert.equal(enrollReq.res.status, 201);
    assert.equal((enrollReq.json.device as { enrollmentStatus: string }).enrollmentStatus, 'pending_approval');

    // Repeated enrollment request is idempotent
    const enrollReqRepeat = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/request', {
      cookie: loginB.cookie,
      body: {
        deviceId: 'dev-beta-2',
        publicKeyJwk: kpB.publicKeyJwk,
        publicKeyFingerprint: kpB.publicKeyFingerprint,
      },
    });
    assert.equal(enrollReqRepeat.res.status, 200);
    assert.equal(enrollReqRepeat.json.idempotentReplay, true);

    // Unauthorized Device B CANNOT approve itself or obtain wrapped keys
    const selfApproveAttempt = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/approve', {
      cookie: loginB.cookie,
      body: {
        approverDeviceId: 'dev-beta-2',
        targetDeviceId: 'dev-beta-2',
        wrappedKey: selfWrapA,
      },
    });
    assert.equal(selfApproveAttempt.res.status, 403);
    assert.equal(selfApproveAttempt.json.code, 'APPROVER_NOT_AUTHORIZED');

    const stateBUnauth = await apiReq(handler, env, 'GET', '/api/e2ee/state', { cookie: loginB.cookie });
    assert.equal(stateBUnauth.res.status, 200);
    assert.equal(stateBUnauth.json.deviceStatus, 'pending_approval');
    assert.equal((stateBUnauth.json.wrappedKeys as unknown[]).length, 0);

    // Device B CANNOT enroll via recovery with a forged/wrong verifier (and remains pending_approval, not partially authorized)
    const badRecover = await apiReq(handler, env, 'POST', '/api/e2ee/devices/recover', {
      cookie: loginB.cookie,
      body: {
        deviceId: 'dev-beta-2',
        publicKeyJwk: kpB.publicKeyJwk,
        publicKeyFingerprint: kpB.publicKeyFingerprint,
        selfWrappedKey: selfWrapA,
        recoveryVerifier: '0'.repeat(64),
      },
    });
    assert.equal(badRecover.res.status, 403);
    assert.equal(badRecover.json.code, 'INVALID_RECOVERY_PROOF');

    // Authorized Device A inspects pending devices and approves Device B with wrapped AMK
    const stateA = await apiReq(handler, env, 'GET', '/api/e2ee/state', { cookie: regA.cookie });
    assert.equal(stateA.res.status, 200);
    const stateVersionBeforeApprove = stateA.json.stateVersion as number;

    const wrapForB = await ringA.wrapForDevice({ targetDeviceId: 'dev-beta-2', targetPublicKeyJwk: kpB.publicKeyJwk });
    const approveB = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/approve', {
      cookie: regA.cookie,
      body: {
        targetDeviceId: 'dev-beta-2',
        wrappedKey: wrapForB,
        expectedStateVersion: stateVersionBeforeApprove,
      },
    });
    assert.equal(approveB.res.status, 200);
    assert.equal((approveB.json.device as { enrollmentStatus: string }).enrollmentStatus, 'authorized');

    // Repeated approval is idempotent
    const approveBRepeat = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/approve', {
      cookie: regA.cookie,
      body: {
        targetDeviceId: 'dev-beta-2',
        wrappedKey: wrapForB,
        expectedStateVersion: stateVersionBeforeApprove,
      },
    });
    assert.equal(approveBRepeat.res.status, 200);
    assert.equal(approveBRepeat.json.idempotentReplay, true);

    // Device B fetches its wrapped key, unwraps AMK, and decrypts a reflection synced by Device A!
    const stateBAuth = await apiReq(handler, env, 'GET', '/api/e2ee/state', { cookie: loginB.cookie });
    assert.equal(stateBAuth.json.deviceStatus, 'authorized');
    const wrappedForBFromServer = (stateBAuth.json.wrappedKeys as DeviceWrappedKeyEnvelope[])[0];
    const unwrappedOnB = await unwrapKeyBundleForDevice({
      envelope: wrappedForBFromServer,
      accountIdHash,
      deviceId: 'dev-beta-2',
      devicePrivateKey: kpB.privateKey,
    });
    const ringB = await E2eeKeyRing.createFromKeyMaterials({
      accountIdHash,
      currentKeyVersion: unwrappedOnB.currentKeyVersion,
      keys: unwrappedOnB.keys,
    });

    const encReflectionV1 = await ringA.encryptSensitivePayload({
      entityType: 'reflection',
      entityId: 'ref-secret-1',
      syncEpoch: 1,
      payload: { body: 'TOP_SECRET_JOURNAL_ENTRY_ALPHA' },
    });
    const pushRef = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-alpha-1',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'mut-enc-ref-1',
            deviceId: 'dev-alpha-1',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-secret-1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            encryptedPayload: encReflectionV1,
          },
        ],
      },
    });
    assert.equal(pushRef.res.status, 200);

    // Verify D1 stores ONLY ciphertext (zero plaintext in D1 or audit logs)
    const d1Row = await db
      .prepare('SELECT payload_json, encrypted_payload_json FROM sync_records WHERE entity_id = ?')
      .bind('ref-secret-1')
      .first<{ payload_json: string | null; encrypted_payload_json: string | null }>();
    assert.equal(d1Row?.payload_json, null);
    assert.ok(d1Row?.encrypted_payload_json && !d1Row.encrypted_payload_json.includes('TOP_SECRET_JOURNAL_ENTRY_ALPHA'));
    assert.equal(auditLines.some((l) => l.includes('TOP_SECRET_JOURNAL_ENTRY_ALPHA') || l.includes(recoveryKey)), false);

    // Device B pulls and decrypts reflection
    const pullOnB = await apiReq(
      handler,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-beta-2&syncEpoch=1&afterServerSeq=0',
      { cookie: loginB.cookie },
    );
    assert.equal(pullOnB.res.status, 200);
    const pulledEnv = (pullOnB.json.changes as Array<{ encryptedPayload: typeof encReflectionV1 }>)[0].encryptedPayload;
    const decOnB = await ringB.decryptSensitivePayload(pulledEnv);
    assert.equal(decOnB.body, 'TOP_SECRET_JOURNAL_ENTRY_ALPHA');

    // Device C enrolls as pending, then Device A revokes Device B -> triggers rotationRequired=true
    const loginC = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: { email: 'e2ee@example.com', password: 'StrongPassword123!', deviceId: 'dev-gamma-3', platform: 'web' },
    });
    const kpC = await generateDeviceKeyPair('dev-gamma-3');
    await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/request', {
      cookie: loginC.cookie,
      body: { deviceId: 'dev-gamma-3', publicKeyJwk: kpC.publicKeyJwk, publicKeyFingerprint: kpC.publicKeyFingerprint },
    });

    const revokeB = await apiReq(handler, env, 'POST', '/api/auth/devices/dev-beta-2/revoke', {
      cookie: regA.cookie,
      body: {},
    });
    assert.equal(revokeB.res.status, 200);
    assert.equal(revokeB.json.rotationRequired, true);

    // Repeated revocation is idempotent
    const revokeBRepeat = await apiReq(handler, env, 'POST', '/api/auth/devices/dev-beta-2/revoke', {
      cookie: regA.cookie,
      body: {},
    });
    assert.equal(revokeBRepeat.res.status, 200);
    assert.equal(revokeBRepeat.json.alreadyRevoked, true);

    // Revoked device B cannot re-register or access E2EE state
    const reregisterB = await apiReq(handler, env, 'POST', '/api/auth/devices', {
      cookie: regA.cookie,
      body: { deviceId: 'dev-beta-2', label: 'Hijack', platform: 'web' },
    });
    assert.equal(reregisterB.res.status, 403);
    assert.equal(reregisterB.json.code, 'DEVICE_REVOKED');

    // Concurrent enrollment approval while rotation_required=1 MUST be rejected (409 KEY_ROTATION_REQUIRED)
    const stateAfterRevoke = await apiReq(handler, env, 'GET', '/api/e2ee/state', { cookie: regA.cookie });
    assert.equal(stateAfterRevoke.json.rotationRequired, true);
    const wrapForCStale = await ringA.wrapForDevice({ targetDeviceId: 'dev-gamma-3', targetPublicKeyJwk: kpC.publicKeyJwk });
    const blockedApprove = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/approve', {
      cookie: regA.cookie,
      body: {
        targetDeviceId: 'dev-gamma-3',
        wrappedKey: wrapForCStale,
        expectedStateVersion: stateAfterRevoke.json.stateVersion,
      },
    });
    assert.equal(blockedApprove.res.status, 409);
    assert.equal(blockedApprove.json.code, 'KEY_ROTATION_REQUIRED');

    // Device A rotates to keyVersion 2
    const amkV2 = await ringA.rotateToNextVersion();
    const wrapA_v2 = await ringA.wrapForDevice({ targetDeviceId: 'dev-alpha-1', targetPublicKeyJwk: kpA.publicKeyJwk });
    const wrapB_v2 = await ringA.wrapForDevice({ targetDeviceId: 'dev-beta-2', targetPublicKeyJwk: kpB.publicKeyJwk });
    const recoveryBlobV2 = await ringA.wrapForRecovery({
      recoveryKey,
      iterations: E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations,
    });
    const verifierV2 = await ringA.deriveCurrentRecoveryVerifier();

    // Rotation including revoked device B MUST be rejected!
    const badRotate = await apiReq(handler, env, 'POST', '/api/e2ee/keys/rotate', {
      cookie: regA.cookie,
      body: {
        expectedKeyVersion: 1,
        expectedStateVersion: stateAfterRevoke.json.stateVersion,
        newKeyId: amkV2.keyId,
        wrappedKeys: [wrapA_v2, wrapB_v2],
        recoveryBlob: recoveryBlobV2,
        recoveryVerifierHash: verifierV2.recoveryVerifierHash,
      },
    });
    assert.equal(badRotate.res.status, 400);
    assert.equal(badRotate.json.code, 'REVOKED_DEVICE_INCLUDED');

    // Rotation with stale expectedStateVersion MUST fail (concurrent conflict protection)
    const staleRotate = await apiReq(handler, env, 'POST', '/api/e2ee/keys/rotate', {
      cookie: regA.cookie,
      body: {
        expectedKeyVersion: 1,
        expectedStateVersion: 1,
        newKeyId: amkV2.keyId,
        wrappedKeys: [wrapA_v2],
        recoveryBlob: recoveryBlobV2,
        recoveryVerifierHash: verifierV2.recoveryVerifierHash,
      },
    });
    assert.equal(staleRotate.res.status, 409);
    assert.equal(staleRotate.json.code, 'E2EE_STATE_CONFLICT');

    // Valid rotation to v2 for active device A only
    const goodRotate = await apiReq(handler, env, 'POST', '/api/e2ee/keys/rotate', {
      cookie: regA.cookie,
      body: {
        expectedKeyVersion: 1,
        expectedStateVersion: stateAfterRevoke.json.stateVersion,
        newKeyId: amkV2.keyId,
        wrappedKeys: [wrapA_v2],
        recoveryBlob: recoveryBlobV2,
        recoveryVerifierHash: verifierV2.recoveryVerifierHash,
        rotationIdempotencyKey: 'rot-key-v2-1',
      },
    });
    assert.equal(goodRotate.res.status, 200);
    assert.equal(goodRotate.json.keyVersion, 2);
    assert.equal(goodRotate.json.rotationRequired, false);

    // Repeated rotation with same rotationIdempotencyKey is idempotent
    const rotateReplay = await apiReq(handler, env, 'POST', '/api/e2ee/keys/rotate', {
      cookie: regA.cookie,
      body: {
        expectedKeyVersion: 1,
        expectedStateVersion: stateAfterRevoke.json.stateVersion,
        newKeyId: amkV2.keyId,
        wrappedKeys: [wrapA_v2],
        recoveryBlob: recoveryBlobV2,
        recoveryVerifierHash: verifierV2.recoveryVerifierHash,
        rotationIdempotencyKey: 'rot-key-v2-1',
      },
    });
    assert.equal(rotateReplay.res.status, 200);
    assert.equal(rotateReplay.json.idempotentReplay, true);

    // New record encrypted under v2 cannot be decrypted by revoked Device B
    const encV2 = await ringA.encryptSensitivePayload({
      entityType: 'reflection',
      entityId: 'ref-post-revoke',
      syncEpoch: 1,
      payload: { body: 'POST_REVOCATION_SECRET' },
    });
    await assert.rejects(() => ringB.decryptSensitivePayload(encV2), /Missing E2EE SyncDataKey/i);

    // Device C recovers via Recovery Key after device loss (with real recoveryVerifier proof)
    const blobRes = await apiReq(handler, env, 'GET', '/api/e2ee/recovery-blob', { cookie: loginC.cookie });
    assert.equal(blobRes.res.status, 200);
    const recoveredOnC = await unwrapKeyBundleFromRecovery({
      blob: blobRes.json.recoveryBlob as RecoveryKeyBlob,
      accountIdHash,
      recoveryKey,
    });
    const ringC = await E2eeKeyRing.createFromKeyMaterials({
      accountIdHash,
      currentKeyVersion: recoveredOnC.currentKeyVersion,
      keys: recoveredOnC.keys,
    });
    const selfWrapC = await ringC.wrapForDevice({ targetDeviceId: 'dev-gamma-3', targetPublicKeyJwk: kpC.publicKeyJwk });
    const verifierOnC = await ringC.deriveCurrentRecoveryVerifier();

    const recoverC = await apiReq(handler, env, 'POST', '/api/e2ee/devices/recover', {
      cookie: loginC.cookie,
      body: {
        deviceId: 'dev-gamma-3',
        publicKeyJwk: kpC.publicKeyJwk,
        publicKeyFingerprint: kpC.publicKeyFingerprint,
        selfWrappedKey: selfWrapC,
        recoveryVerifier: verifierOnC.recoveryVerifier,
      },
    });
    assert.equal(recoverC.res.status, 200);
    assert.equal((recoverC.json.device as { enrollmentStatus: string }).enrollmentStatus, 'authorized');

    // Device C can decrypt BOTH legacy v1 AND post-rotation v2 records
    assert.equal((await ringC.decryptSensitivePayload(encReflectionV1)).body, 'TOP_SECRET_JOURNAL_ENTRY_ALPHA');
    assert.equal((await ringC.decryptSensitivePayload(encV2)).body, 'POST_REVOCATION_SECRET');

    ringA.wipe();
    ringB.wipe();
    ringC.wipe();
    db.close();
  });

  it('2. Hardens email verification, password recovery, session expiration/revocation, account enumeration resistance, and auth rate limits', async () => {
    let nowMs = Date.parse('2026-11-30T15:00:00.000Z');
    const sentEmails: Array<{ type: 'verify' | 'recover'; to: string; token: string }> = [];
    const emailProvider: EmailDeliveryProviderPort = {
      configured: true,
      async sendVerificationEmail({ toEmail, token }) {
        sentEmails.push({ type: 'verify', to: toEmail, token });
      },
      async sendPasswordRecoveryEmail({ toEmail, token }) {
        sentEmails.push({ type: 'recover', to: toEmail, token });
      },
    };

    const { db, env, handler } = createWindow3TestEnv({ now: () => nowMs, emailProvider });

    // Register user
    const reg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'auth@example.com', password: 'InitialPassword123!', displayName: 'Auth User', deviceId: 'dev-1', termsAcceptance: WINDOW3_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    assert.equal(reg.res.status, 201);

    // Account enumeration resistance on duplicate register: generic 400 REGISTRATION_UNAVAILABLE
    const dupReg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'auth@example.com', password: 'OtherPassword123!', displayName: 'Attacker', deviceId: 'dev-x', termsAcceptance: WINDOW3_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    assert.equal(dupReg.res.status, 400);
    assert.equal(dupReg.json.code, 'REGISTRATION_UNAVAILABLE');
    assert.ok(!String(dupReg.json.message).toLowerCase().includes('already exists'));

    // Account enumeration resistance on login: identical error for unknown email vs wrong password
    const loginUnknown = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: { email: 'nobody@example.com', password: 'SomePassword123!' },
    });
    const loginWrongPw = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: { email: 'auth@example.com', password: 'WrongPassword123!' },
    });
    assert.equal(loginUnknown.res.status, 401);
    assert.equal(loginWrongPw.res.status, 401);
    assert.equal(loginUnknown.json.code, loginWrongPw.json.code);
    assert.equal(loginUnknown.json.message, loginWrongPw.json.message);

    // Email verification: identical 200 response for unknown & known email, single-use token
    const verUnknown = await apiReq(handler, env, 'POST', '/api/auth/verify-email/request', {
      body: { email: 'nobody@example.com' },
    });
    const verKnown = await apiReq(handler, env, 'POST', '/api/auth/verify-email/request', {
      body: { email: 'auth@example.com' },
    });
    assert.equal(verUnknown.res.status, 200);
    assert.equal(verKnown.res.status, 200);
    assert.equal(verUnknown.json.requested, true);
    assert.equal(verKnown.json.requested, true);
    assert.equal(sentEmails.length, 1);

    const verifyToken = sentEmails[0].token;
    const confirmVer = await apiReq(handler, env, 'POST', '/api/auth/verify-email/confirm', {
      body: { token: verifyToken },
    });
    assert.equal(confirmVer.res.status, 200);
    assert.equal(confirmVer.json.verified, true);

    // Reusing consumed token fails
    const reuseVer = await apiReq(handler, env, 'POST', '/api/auth/verify-email/confirm', {
      body: { token: verifyToken },
    });
    assert.equal(reuseVer.res.status, 400);

    // Multiple sessions: list sessions (no raw hashes leaked) and revoke all other sessions
    const login2 = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: { email: 'auth@example.com', password: 'InitialPassword123!', deviceId: 'dev-2' },
    });
    assert.equal(login2.res.status, 200);

    const sessionsRes = await apiReq(handler, env, 'GET', '/api/auth/sessions', { cookie: reg.cookie });
    assert.equal(sessionsRes.res.status, 200);
    const sessions = sessionsRes.json.sessions as Array<Record<string, unknown>>;
    assert.equal(sessions.length, 2);
    assert.equal(sessions[0].sessionHash, undefined);

    const revokeOther = await apiReq(handler, env, 'POST', '/api/auth/sessions/revoke-all', {
      cookie: reg.cookie,
      body: {},
    });
    assert.equal(revokeOther.res.status, 200);
    assert.equal(revokeOther.json.revokedOtherSessions, 1);

    // Session 2 is now revoked (401), Session 1 still valid (200)
    assert.equal((await apiReq(handler, env, 'GET', '/api/auth/devices', { cookie: login2.cookie })).res.status, 401);
    assert.equal((await apiReq(handler, env, 'GET', '/api/auth/devices', { cookie: reg.cookie })).res.status, 200);

    // Password recovery revokes all active sessions and updates password
    const recReq = await apiReq(handler, env, 'POST', '/api/auth/recovery/request', {
      body: { email: 'auth@example.com' },
    });
    assert.equal(recReq.res.status, 200);
    const recToken = sentEmails.find((e) => e.type === 'recover')!.token;

    const recConfirm = await apiReq(handler, env, 'POST', '/api/auth/recovery/confirm', {
      body: { token: recToken, newPassword: 'NewStrongPassword456!' },
    });
    assert.equal(recConfirm.res.status, 200);

    // Old session revoked, old password fails, new password works
    assert.equal((await apiReq(handler, env, 'GET', '/api/auth/devices', { cookie: reg.cookie })).res.status, 401);
    assert.equal(
      (await apiReq(handler, env, 'POST', '/api/auth/login', { body: { email: 'auth@example.com', password: 'InitialPassword123!' } })).res.status,
      401,
    );
    const loginNewPw = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: { email: 'auth@example.com', password: 'NewStrongPassword456!', deviceId: 'dev-3' },
    });
    assert.equal(loginNewPw.res.status, 200);

    // Session expires cleanly after 30 days
    nowMs += 31 * 24 * 60 * 60 * 1000;
    assert.equal((await apiReq(handler, env, 'GET', '/api/auth/devices', { cookie: loginNewPw.cookie })).res.status, 401);

    // Auth rate limit blocks brute-force login attempts with 429 + Retry-After
    let hitRateLimit = false;
    for (let i = 0; i < 12; i += 1) {
      const attempt = await apiReq(handler, env, 'POST', '/api/auth/login', {
        body: { email: 'victim@example.com', password: `Guess-${i}-1234` },
      });
      if (attempt.res.status === 429) {
        hitRateLimit = true;
        assert.equal(attempt.json.code, 'RATE_LIMITED');
        assert.ok(Number(attempt.res.headers.get('retry-after')) >= 1);
        break;
      }
    }
    assert.equal(hitRateLimit, true, 'Expected 429 RATE_LIMITED after repeated failed login attempts');

    db.close();
  });

  it('3. Enforces privacy export completeness/isolation, explicit deletion confirmation, DO/D1 cleanup, idempotent deletion retry, and stale credential rejection', async () => {
    const nowMs = Date.parse('2026-11-30T16:00:00.000Z');
    const { db, env, handler } = createWindow3TestEnv({ now: () => nowMs });

    const u1 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'privacy1@example.com', password: 'Password123!', displayName: 'Alice', deviceId: 'dev-p1', termsAcceptance: WINDOW3_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    const u2 = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'privacy2@example.com', password: 'Password123!', displayName: 'Bob', deviceId: 'dev-p2', termsAcceptance: WINDOW3_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });

    // Unauthenticated export rejected
    assert.equal((await apiReq(handler, env, 'GET', '/api/account/export')).res.status, 401);

    // Push data for both users
    const acct1Hash = (u1.json.user as { accountIdHash: string }).accountIdHash;
    const kp1 = await generateDeviceKeyPair('dev-p1');
    const amk1 = generateAccountMasterKey(1);
    const ring1 = await E2eeKeyRing.createFromKeyMaterials({ accountIdHash: acct1Hash, currentKeyVersion: 1, keys: [amk1] });
    const recKey1 = generateRecoveryKey();
    await apiReq(handler, env, 'POST', '/api/e2ee/bootstrap', {
      cookie: u1.cookie,
      body: {
        deviceId: 'dev-p1',
        publicKeyJwk: kp1.publicKeyJwk,
        publicKeyFingerprint: kp1.publicKeyFingerprint,
        selfWrappedKey: await ring1.wrapForDevice({ targetDeviceId: 'dev-p1', targetPublicKeyJwk: kp1.publicKeyJwk }),
        recoveryBlob: await ring1.wrapForRecovery({ recoveryKey: recKey1, iterations: E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations }),
        recoveryVerifierHash: (await ring1.deriveCurrentRecoveryVerifier()).recoveryVerifierHash,
      },
    });
    const encRef1 = await ring1.encryptSensitivePayload({
      entityType: 'reflection',
      entityId: 'ref-p1',
      syncEpoch: 1,
      payload: { text: 'Alice private reflection' },
    });

    await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: u1.cookie,
      body: {
        deviceId: 'dev-p1',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-u1-task',
            deviceId: 'dev-p1',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-u1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 't-u1', title: 'Alice Task' },
          },
          {
            mutationId: 'm-u1-ref',
            deviceId: 'dev-p1',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-p1',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            encryptedPayload: encRef1,
          },
        ],
      },
    });
    await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: u2.cookie,
      body: {
        deviceId: 'dev-p2',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-u2-task',
            deviceId: 'dev-p2',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-u2',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 't-u2', title: 'Bob Secret Task' },
          },
        ],
      },
    });

    // Export for u1 contains ONLY u1 data, encrypted reflection ciphertext, e2eeMetadata, and ZERO secrets or u2 data
    const exp1 = await apiReq(handler, env, 'GET', '/api/account/export', { cookie: u1.cookie });
    assert.equal(exp1.res.status, 200);
    const manifest = exp1.json.manifest as {
      format: string;
      version: number;
      counts: Record<string, number>;
      excluded: string[];
    };
    assert.equal(manifest.format, 'vossan-cloud-account-export');
    assert.equal(manifest.version, 1);
    assert.equal(manifest.counts.syncRecords, 2);
    assert.ok(manifest.excluded.includes('password hashes'));
    assert.ok(manifest.excluded.includes('E2EE private keys'));
    const expJsonStr = JSON.stringify(exp1.json);
    assert.ok(expJsonStr.includes('Alice Task'));
    assert.ok(!expJsonStr.includes('Bob Secret Task'));
    assert.ok(!expJsonStr.includes('Alice private reflection'));
    assert.ok(!expJsonStr.includes('password_hash'));
    assert.ok(!expJsonStr.includes('recovery_verifier_hash'));
    const e2eeMeta = exp1.json.e2eeMetadata as { initialized: boolean; currentKeyVersion: number; encryptedSensitiveRecordCount: number };
    assert.equal(e2eeMeta.initialized, true);
    assert.equal(e2eeMeta.currentKeyVersion, 1);
    assert.equal(e2eeMeta.encryptedSensitiveRecordCount, 1);

    // Export audit event recorded
    const exportEvent = await db
      .prepare("SELECT event_type FROM account_lifecycle_events WHERE user_id = ? AND event_type = 'account_data_exported'")
      .bind((u1.json.user as { userId: string }).userId)
      .first<{ event_type: string }>();
    assert.equal(exportEvent?.event_type, 'account_data_exported');

    // DELETE /api/account WITHOUT explicit confirmation MUST be rejected (400 CONFIRMATION_REQUIRED)
    const unconfirmedDel = await apiReq(handler, env, 'DELETE', '/api/account', { cookie: u1.cookie });
    assert.equal(unconfirmedDel.res.status, 400);
    assert.equal(unconfirmedDel.json.code, 'CONFIRMATION_REQUIRED');

    // DELETE /api/account WITH explicit confirmation succeeds and cleans up D1 + E2EE + DO
    const confirmedDel = await apiReq(handler, env, 'DELETE', '/api/account', {
      cookie: u1.cookie,
      body: { confirm: true },
    });
    assert.equal(confirmedDel.res.status, 200);
    assert.equal(confirmedDel.json.status, 'deleted');
    assert.equal(confirmedDel.json.deletedCloudSyncRecords, 2);

    const userId1 = (u1.json.user as { userId: string }).userId;
    const e2eeLeft = await db.prepare('SELECT COUNT(*) AS cnt FROM e2ee_key_metadata WHERE user_id = ?').bind(userId1).first<{ cnt: number }>();
    const wrapsLeft = await db.prepare('SELECT COUNT(*) AS cnt FROM e2ee_wrapped_keys WHERE user_id = ?').bind(userId1).first<{ cnt: number }>();
    const syncLeft = await db.prepare('SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ?').bind(userId1).first<{ cnt: number }>();
    assert.equal(Number(e2eeLeft?.cnt ?? 0), 0);
    assert.equal(Number(wrapsLeft?.cnt ?? 0), 0);
    assert.equal(Number(syncLeft?.cnt ?? 0), 0);

    // Stale session and login cannot restore access to deleted account
    assert.equal((await apiReq(handler, env, 'GET', '/api/sync/status', { cookie: u1.cookie })).res.status, 401);
    assert.equal(
      (await apiReq(handler, env, 'POST', '/api/auth/login', { body: { email: 'privacy1@example.com', password: 'Password123!' } })).res.status,
      401,
    );

    // Retryable idempotent account deletion returns exact stored receipt
    const { deleteCloudAccount } = await import('./authService');
    const retryReceipt = await deleteCloudAccount({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user: u1.json.user as Parameters<typeof deleteCloudAccount>[0]['user'],
      nowMs: nowMs + 5000,
    });
    assert.equal(retryReceipt.status, 'deleted');
    assert.equal(retryReceipt.deletedAtIso, confirmedDel.json.deletedAtIso);
    assert.equal(retryReceipt.deletedCloudSyncRecords, 2);
    assert.equal(retryReceipt.deletionState, 'completed_pending_backup');
    assert.equal(retryReceipt.backupOrDelayedCleanupPending, true);
    assert.equal(retryReceipt.localWorkspacePreserved, true);
    assert.ok(retryReceipt.revocationCompletedAtIso);
    assert.ok(retryReceipt.userDataDeletionRequestedAtIso);
    assert.ok(retryReceipt.physicalD1DeletionCompletedAtIso);

    // User 2's data remains completely untouched
    const exp2 = await apiReq(handler, env, 'GET', '/api/account/export', { cookie: u2.cookie });
    assert.equal(exp2.res.status, 200);
    assert.ok(JSON.stringify(exp2.json).includes('Bob Secret Task'));

    ring1.wipe();
    db.close();
  });

  it('4. Preserves Sensitive Sync Gate default (false) and Local-First zero-network boundary', async () => {
    const store = new LocalPremiumPreferencesStore();
    let backendCalls = 0;
    const mockBackend = new Proxy(
      {},
      {
        get() {
          return async () => {
            backendCalls += 1;
            throw new Error('Backend should never be called in Free Local-First mode');
          };
        },
      },
    ) as unknown as ConstructorParameters<typeof PremiumService>[0]['backend'];
    const mockRepo = {} as ConstructorParameters<typeof PremiumService>[0]['repository'];

    // Default PremiumService keeps crossDeviceE2eeKeySharingReady = false
    const svc = new PremiumService({ repository: mockRepo, backend: mockBackend, store });
    const updated = svc.updateSyncConsents({
      multiDeviceSyncEnabled: true,
      syncReflections: true,
      syncCoachHistory: true,
    });
    assert.equal(updated.syncReflections, false, 'Sensitive reflection sync must stay disabled when gate is false');
    assert.equal(updated.syncCoachHistory, false, 'Sensitive coach history sync must stay disabled when gate is false');

    // Free Local-First user checkSession makes zero backend calls
    svc.setPremiumModeEnabled(false);
    const session = await svc.checkSession();
    assert.equal(session.authenticated, false);
    assert.equal(backendCalls, 0);
  });

  it('5. Blocks cross-device impersonation: pending device session cannot spoof authorized deviceId on E2EE or sync routes', async () => {
    const nowMs = Date.parse('2026-11-30T17:00:00.000Z');
    const { db, env, handler } = createWindow3TestEnv({ now: () => nowMs });

    const regA = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: {
        email: 'impersonate@example.com',
        password: 'StrongPassword123!',
        displayName: 'Owner',
        deviceId: 'dev-auth-a',
        platform: 'web',
        termsAcceptance: WINDOW3_TERMS_ACCEPTANCE,
        birthYear: 1995,
        birthMonth: 6,
      },
    });
    assert.equal(regA.res.status, 201);
    const accountIdHash = (regA.json.user as { accountIdHash: string }).accountIdHash;

    const kpA = await generateDeviceKeyPair('dev-auth-a');
    const amkV1 = generateAccountMasterKey(1);
    const ringA = await E2eeKeyRing.createFromKeyMaterials({ accountIdHash, currentKeyVersion: 1, keys: [amkV1] });
    const recoveryKey = generateRecoveryKey();
    const selfWrapA = await ringA.wrapForDevice({ targetDeviceId: 'dev-auth-a', targetPublicKeyJwk: kpA.publicKeyJwk });
    const recoveryBlobV1 = await ringA.wrapForRecovery({
      recoveryKey,
      iterations: E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations,
    });
    const verifierV1 = await ringA.deriveCurrentRecoveryVerifier();

    const boot = await apiReq(handler, env, 'POST', '/api/e2ee/bootstrap', {
      cookie: regA.cookie,
      body: {
        deviceId: 'dev-auth-a',
        publicKeyJwk: kpA.publicKeyJwk,
        publicKeyFingerprint: kpA.publicKeyFingerprint,
        selfWrappedKey: selfWrapA,
        recoveryBlob: recoveryBlobV1,
        recoveryVerifierHash: verifierV1.recoveryVerifierHash,
      },
    });
    assert.equal(boot.res.status, 201);

    // Pending Device B logs in and requests enrollment
    const loginB = await apiReq(handler, env, 'POST', '/api/auth/login', {
      body: {
        email: 'impersonate@example.com',
        password: 'StrongPassword123!',
        deviceId: 'dev-pending-b',
        platform: 'web',
      },
    });
    assert.equal(loginB.res.status, 200);
    const kpB = await generateDeviceKeyPair('dev-pending-b');
    const reqB = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/request', {
      cookie: loginB.cookie,
      body: {
        deviceId: 'dev-pending-b',
        publicKeyJwk: kpB.publicKeyJwk,
        publicKeyFingerprint: kpB.publicKeyFingerprint,
      },
    });
    assert.equal(reqB.res.status, 201);

    // Attack 1: Pending Device B tries to read authorized Device A's E2EE state
    const spoofState = await apiReq(handler, env, 'GET', '/api/e2ee/state?deviceId=dev-auth-a', {
      cookie: loginB.cookie,
    });
    assert.equal(spoofState.res.status, 403);
    assert.equal(spoofState.json.code, 'DEVICE_SESSION_MISMATCH');

    // Attack 2: Pending Device B tries to self-approve by spoofing approverDeviceId='dev-auth-a'
    const fakeWrap = await ringA.wrapForDevice({ targetDeviceId: 'dev-pending-b', targetPublicKeyJwk: kpB.publicKeyJwk });
    const spoofApprove = await apiReq(handler, env, 'POST', '/api/e2ee/devices/enroll/approve', {
      cookie: loginB.cookie,
      body: {
        approverDeviceId: 'dev-auth-a',
        targetDeviceId: 'dev-pending-b',
        wrappedKey: fakeWrap,
        expectedStateVersion: 1,
      },
    });
    assert.equal(spoofApprove.res.status, 403);
    assert.equal(spoofApprove.json.code, 'DEVICE_SESSION_MISMATCH');

    // Attack 3: Pending Device B tries to hijack key rotation by spoofing actorDeviceId='dev-auth-a'
    const spoofRotate = await apiReq(handler, env, 'POST', '/api/e2ee/keys/rotate', {
      cookie: loginB.cookie,
      body: {
        actorDeviceId: 'dev-auth-a',
        expectedKeyVersion: 1,
        expectedStateVersion: 1,
        newKeyId: 'amk-v2-hijack',
        wrappedKeys: [selfWrapA],
        recoveryBlob: recoveryBlobV1,
        recoveryVerifierHash: verifierV1.recoveryVerifierHash,
      },
    });
    assert.equal(spoofRotate.res.status, 403);
    assert.equal(spoofRotate.json.code, 'DEVICE_SESSION_MISMATCH');

    // Attack 4: Pending Device B tries to push/pull sync mutations spoofing deviceId='dev-auth-a'
    const spoofPush = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: loginB.cookie,
      body: {
        deviceId: 'dev-auth-a',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [],
      },
    });
    assert.equal(spoofPush.res.status, 403);
    assert.equal(spoofPush.json.code, 'DEVICE_SESSION_MISMATCH');

    const spoofPull = await apiReq(
      handler,
      env,
      'GET',
      '/api/sync/pull?deviceId=dev-auth-a&syncEpoch=1&afterServerSeq=0',
      { cookie: loginB.cookie },
    );
    assert.equal(spoofPull.res.status, 403);
    assert.equal(spoofPull.json.code, 'DEVICE_SESSION_MISMATCH');

    ringA.wipe();
    db.close();
  });

  it('6. Bounds auth_rate_limits storage via restart-safe hourly cleanup while preserving active windows and active blocks', async () => {
    const t0 = Date.parse('2026-11-30T18:00:00.000Z');
    const { db } = createWindow3TestEnv({ now: () => t0 });
    const { pruneExpiredAuthRateLimits, AUTH_RATE_LIMIT_RETENTION_MS } = await import('./authService');

    const insertRow = (key: string, count: number, windowStart: number, blockedUntil: number, updatedAt: number) => {
      db.raw
        .prepare(
          `INSERT INTO auth_rate_limits (bucket_key, attempt_count, window_start_ms, blocked_until_ms, updated_at_ms)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(key, count, windowStart, blockedUntil, updatedAt);
    };

    // 3 safely expired rows (> 60m old, not blocked)
    insertRow('login:expired-1', 3, t0 - 3 * 3600_000, 0, t0 - 3 * 3600_000);
    insertRow('login:expired-2', 5, t0 - 2 * 3600_000, t0 - 3600_000, t0 - 2 * 3600_000);
    insertRow('login:expired-3', 2, t0 - AUTH_RATE_LIMIT_RETENTION_MS - 1_000, 0, t0 - AUTH_RATE_LIMIT_RETENTION_MS - 1_000);

    // 1 boundary row still inside 60m retention (30m old -> must NOT be deleted)
    insertRow('login:within-retention', 4, t0 - 30 * 60_000, 0, t0 - 30 * 60_000);

    // 1 active window row (5m old -> must NOT be deleted)
    insertRow('login:active-window', 8, t0 - 5 * 60_000, 0, t0 - 5 * 60_000);

    // 1 actively blocked row (even if updated_at_ms is old, blocked_until_ms > nowMs -> must NOT be deleted)
    insertRow('login:active-block', 11, t0 - 2 * 3600_000, t0 + 10 * 60_000, t0 - 2 * 3600_000);

    // First bounded run (batchLimit=2) deletes oldest 2 expired rows and writes durable checkpoint
    const run1 = await pruneExpiredAuthRateLimits({ db, nowMs: t0, batchLimit: 2 });
    assert.equal(run1.ran, true);
    assert.equal(run1.deletedCount, 2);

    // Immediate repeat within 1 hour is throttled (0 writes)
    const throttled = await pruneExpiredAuthRateLimits({ db, nowMs: t0 + 10 * 60_000, batchLimit: 2 });
    assert.equal(throttled.ran, false);
    assert.equal(throttled.deletedCount, 0);

    // After 61 minutes, durable checkpoint allows next bounded cleanup run to delete remaining expired row
    const run2 = await pruneExpiredAuthRateLimits({ db, nowMs: t0 + 61 * 60_000, batchLimit: 10 });
    assert.equal(run2.ran, true);
    // At t0 + 61m: expired-3 (now >2h old), within-retention (now 91m old), active-window (now 66m old), active-block (block expired 51m ago, updated >3h ago) are all >60m & unblocked!
    assert.ok(run2.deletedCount >= 1);

    // Verify active rows created at t0 + 60m remain untouched when cleanup runs at t0 + 61m + 61m? Test explicit active preservation right at t0:
    const tFresh = t0 + 200 * 60_000;
    insertRow('login:fresh-active', 9, tFresh - 2 * 60_000, 0, tFresh - 2 * 60_000);
    insertRow('login:fresh-blocked', 11, tFresh - 20 * 60_000, tFresh + 12 * 60_000, tFresh - 20 * 60_000);
    const run3 = await pruneExpiredAuthRateLimits({ db, nowMs: tFresh, batchLimit: 200 });
    assert.equal(run3.ran, true);

    const remainingKeys = (
      await db.prepare('SELECT bucket_key FROM auth_rate_limits').all<{ bucket_key: string }>()
    ).results.map((r) => r.bucket_key);
    assert.ok(remainingKeys.includes('login:fresh-active'), 'Active window must be preserved');
    assert.ok(remainingKeys.includes('login:fresh-blocked'), 'Active block must be preserved');

    // Repeated forced cleanup when nothing is expired stays idempotent
    const repeatClean = await pruneExpiredAuthRateLimits({ db, nowMs: tFresh, force: true });
    assert.equal(repeatClean.ran, true);
    assert.equal(repeatClean.deletedCount, 0);

    db.close();
  });

  it('7. Rejects plaintext sensitive-entity pushes at the /api/sync/push boundary and never persists plaintext to D1', async () => {
    const nowMs = Date.parse('2026-11-30T17:00:00.000Z');
    const { db, env, handler, auditLines } = createWindow3TestEnv({ now: () => nowMs });

    const reg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'plain@example.com', password: '{{SECRET_qe3m7abc}}', displayName: 'Plain Guard', deviceId: 'dev-pg', termsAcceptance: WINDOW3_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    assert.equal(reg.res.status, 201);
    const cookie = reg.cookie;
    const userRowId = (reg.json.user as { userId: string }).userId;

    const secretText = 'PLAINTEXT_REFLECTION_MUST_NEVER_REACH_D1_424242';

    // 1) Plaintext reflection upsert → rejected by validateSyncBatch BEFORE any D1 write.
    const plainRef = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-pg',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-plain-ref',
            deviceId: 'dev-pg',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-plain',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 'ref-plain', content: secretText },
          },
        ],
      },
    });
    assert.equal(plainRef.res.status, 400, `plaintext reflection must be rejected (got ${plainRef.res.status})`);
    assert.equal(plainRef.json.code, 'INVALID_SYNC_BATCH');
    assert.ok(
      JSON.stringify(plainRef.json).includes('Plaintext payload is forbidden'),
      'rejection should explain the plaintext boundary',
    );
    assert.equal(JSON.stringify(plainRef.json).includes(secretText), false, 'error response must not echo plaintext');

    // 2) Plaintext coach_conversation upsert → also rejected (both sensitive types are guarded).
    const plainCoach = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-pg',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-plain-coach',
            deviceId: 'dev-pg',
            syncEpoch: 1,
            entityType: 'coach_conversation',
            entityId: 'conv-plain',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 'conv-plain', title: secretText },
          },
        ],
      },
    });
    assert.equal(plainCoach.res.status, 400);
    assert.equal(plainCoach.json.code, 'INVALID_SYNC_BATCH');

    // 3) A sensitive upsert with NO payload and NO encryptedPayload is also rejected (cannot smuggle an empty envelope).
    const emptyEnv = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-pg',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-empty-env',
            deviceId: 'dev-pg',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-empty',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
          },
        ],
      },
    });
    assert.equal(emptyEnv.res.status, 400);
    assert.equal(emptyEnv.json.code, 'INVALID_SYNC_BATCH');

    // Nothing was written to D1 for any rejected mutation, and no plaintext landed anywhere.
    const rows = await db
      .prepare('SELECT entity_type, entity_id, payload_json, encrypted_payload_json FROM sync_records WHERE user_id = ?')
      .bind(userRowId)
      .all<{ entity_type: string; entity_id: string; payload_json: string | null; encrypted_payload_json: string | null }>();
    assert.equal(rows.results.length, 0, 'rejected mutations must not be persisted');
    const mutationRows = await db
      .prepare('SELECT COUNT(*) AS cnt FROM applied_mutations WHERE user_id = ?')
      .bind(userRowId)
      .first<{ cnt: number }>();
    assert.equal(Number(mutationRows?.cnt ?? 0), 0);

    // 4) Valid encrypted reflection IS accepted; D1 stores ciphertext only and payload_json is NULL.
    const acctHash = (reg.json.user as { accountIdHash: string }).accountIdHash;
    const kp = await generateDeviceKeyPair('dev-pg');
    const amk = generateAccountMasterKey(1);
    const ring = await E2eeKeyRing.createFromKeyMaterials({ accountIdHash: acctHash, currentKeyVersion: 1, keys: [amk] });
    const recKey = generateRecoveryKey();
    const boot = await apiReq(handler, env, 'POST', '/api/e2ee/bootstrap', {
      cookie,
      body: {
        deviceId: 'dev-pg',
        publicKeyJwk: kp.publicKeyJwk,
        publicKeyFingerprint: kp.publicKeyFingerprint,
        selfWrappedKey: await ring.wrapForDevice({ targetDeviceId: 'dev-pg', targetPublicKeyJwk: kp.publicKeyJwk }),
        recoveryBlob: await ring.wrapForRecovery({ recoveryKey: recKey, iterations: E2EE_CRYPTO_CONSTANTS.pbkdf2MinIterations }),
        recoveryVerifierHash: (await ring.deriveCurrentRecoveryVerifier()).recoveryVerifierHash,
      },
    });
    assert.equal(boot.res.status, 201, `e2ee bootstrap failed: ${JSON.stringify(boot.json)}`);

    const encrypted = await ring.encryptSensitivePayload({
      entityType: 'reflection',
      entityId: 'ref-enc',
      syncEpoch: 1,
      payload: { id: 'ref-enc', content: secretText },
    });
    const encPush = await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie,
      body: {
        deviceId: 'dev-pg',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-enc-ref',
            deviceId: 'dev-pg',
            syncEpoch: 1,
            entityType: 'reflection',
            entityId: 'ref-enc',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            encryptedPayload: encrypted,
          },
        ],
      },
    });
    assert.equal(encPush.res.status, 200, `encrypted push failed: ${JSON.stringify(encPush.json)}`);
    assert.equal(Array.isArray(encPush.json.accepted) ? encPush.json.accepted.length : 0, 1);

    const stored = await db
      .prepare('SELECT payload_json, encrypted_payload_json FROM sync_records WHERE user_id = ? AND entity_id = ?')
      .bind(userRowId, 'ref-enc')
      .first<{ payload_json: string | null; encrypted_payload_json: string | null }>();
    assert.ok(stored, 'encrypted reflection should be persisted');
    assert.equal(stored.payload_json, null, 'sensitive entity must have NULL plaintext column even when encrypted');
    assert.ok(stored.encrypted_payload_json, 'encrypted envelope must be persisted');
    assert.equal(stored.encrypted_payload_json.includes(secretText), false, 'ciphertext column must not contain plaintext');

    // 5) Plaintext never appears in any D1 table content, export, or audit log for this user.
    const allSync = await db
      .prepare('SELECT payload_json, encrypted_payload_json FROM sync_records WHERE user_id = ?')
      .bind(userRowId)
      .all<{ payload_json: string | null; encrypted_payload_json: string | null }>();
    assert.equal(JSON.stringify(allSync.results).includes(secretText), false);
    const exp = await apiReq(handler, env, 'GET', '/api/account/export', { cookie });
    assert.equal(JSON.stringify(exp.json).includes(secretText), false, 'export must not expose sensitive plaintext');
    assert.equal(auditLines.some((l) => l.includes(secretText)), false, 'audit log must not expose sensitive plaintext');

    ring.wipe();
    db.close();
  });

  it('8. Account deletion D1 failure after revocation never yields or persists a misleading "deleted" receipt', async () => {
    const nowMs = Date.parse('2026-11-30T19:00:00.000Z');
    const { db, env, handler } = createWindow3TestEnv({ now: () => nowMs });

    const reg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: { email: 'faildel@example.com', password: '{{SECRET_qe3m7abc}}', displayName: 'Fail Del', deviceId: 'dev-fd', termsAcceptance: WINDOW3_TERMS_ACCEPTANCE, birthYear: 1995, birthMonth: 6 },
    });
    assert.equal(reg.res.status, 201);
    const user = reg.json.user as import('../../domain/premiumContracts').AuthenticatedAccount;

    // Seed data so the pre-delete counts are non-trivial.
    await apiReq(handler, env, 'POST', '/api/sync/push', {
      cookie: reg.cookie,
      body: {
        deviceId: 'dev-fd',
        syncEpoch: 1,
        cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date(nowMs).toISOString() },
        mutations: [
          {
            mutationId: 'm-fd-task',
            deviceId: 'dev-fd',
            syncEpoch: 1,
            entityType: 'task',
            entityId: 't-fd',
            op: 'upsert',
            baseVersion: 0,
            clientUpdatedAtMs: nowMs,
            payload: { id: 't-fd', title: 'seed' },
          },
        ],
      },
    });

    // Wrap D1 so the *second* batch (the hard-delete batch) throws, simulating a D1 outage
    // after revocation succeeded. The first batch (revoke) and the DO wipe run normally.
    const realDb = db;
    let batchCalls = 0;
    let failingDbCalls = 0;
    const failingDb = {
      prepare: (q: string) => realDb.prepare(q),
      exec: (q: string) => realDb.exec(q),
      async batch(statements: unknown[]) {
        batchCalls += 1;
        if (batchCalls === 2) {
          failingDbCalls += 1;
          throw new Error('SIMULATED_D1_OUTAGE_DURING_HARD_DELETE');
        }
        return realDb.batch(statements as never);
      },
    } as unknown as typeof realDb;

    const { deleteCloudAccount } = await import('./authService');
    await assert.rejects(
      () =>
        deleteCloudAccount({
          db: failingDb,
          syncCoordinator: env.USER_SYNC_COORDINATOR,
          user,
          nowMs,
        }),
      /SIMULATED_D1_OUTAGE_DURING_HARD_DELETE/,
      'deletion must surface the D1 failure rather than swallowing it',
    );
    assert.equal(failingDbCalls, 1, 'the hard-delete batch should have been the one that failed');

    // No receipt was persisted → no caller can be told "deleted".
    const receiptRow = await realDb
      .prepare('SELECT COUNT(*) AS cnt FROM account_deletion_receipts WHERE user_id = ?')
      .bind(user.userId)
      .first<{ cnt: number }>();
    assert.equal(Number(receiptRow?.cnt ?? 0), 0, 'no deletion receipt may be persisted when the hard-delete fails');

    // The user row must NOT be marked deleted; it stays deletion_pending so a retry can complete.
    const userRow = await realDb
      .prepare('SELECT status, email FROM users WHERE user_id = ?')
      .bind(user.userId)
      .first<{ status: string; email: string }>();
    assert.ok(userRow);
    assert.equal(userRow.status, 'deletion_pending');
    assert.equal(userRow.email, 'faildel@example.com', 'identifying email must not be scrubbed until deletion actually completes');

    // Because the batch was atomic, the seed data is still present (nothing half-deleted).
    const seedLeft = await realDb
      .prepare('SELECT COUNT(*) AS cnt FROM sync_records WHERE user_id = ?')
      .bind(user.userId)
      .first<{ cnt: number }>();
    assert.equal(Number(seedLeft?.cnt ?? 0), 1, 'failed hard-delete batch must roll back, not partially delete');

    // Sessions and devices WERE revoked by the first batch — that is correct and safe (fail-closed).
    const activeSessions = await realDb
      .prepare('SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND revoked_at_ms IS NULL')
      .bind(user.userId)
      .first<{ cnt: number }>();
    assert.equal(Number(activeSessions?.cnt ?? 0), 0, 'sessions should be revoked even when the later batch fails');

    // Retrying with a healthy DB completes the deletion and yields the real receipt.
    const retry = await deleteCloudAccount({
      db: realDb,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user,
      nowMs: nowMs + 1000,
    });
    assert.equal(retry.status, 'deleted');
    assert.equal(retry.deletedCloudSyncRecords, 1);
    const finalReceipt = await realDb
      .prepare('SELECT COUNT(*) AS cnt FROM account_deletion_receipts WHERE user_id = ?')
      .bind(user.userId)
      .first<{ cnt: number }>();
    assert.equal(Number(finalReceipt?.cnt ?? 0), 1);
    const finalUser = await realDb
      .prepare('SELECT status, email, password_hash FROM users WHERE user_id = ?')
      .bind(user.userId)
      .first<{ status: string; email: string; password_hash: string }>();
    assert.equal(finalUser?.status, 'deleted');
    assert.equal(finalUser?.email.includes('faildel@example.com'), false);
    assert.equal(finalUser?.password_hash, '');

    // Receipt represents a backup purge DEADLINE, not a completed purge.
    const purgeDeadline = Date.parse(retry.backupPurgeScheduledByIso);
    assert.equal(Number.isFinite(purgeDeadline), true);
    assert.equal(purgeDeadline, nowMs + 1000 + 30 * 24 * 60 * 60 * 1000, 'deadline = deletedAt + min(30d, tombstoneRetention)');
    assert.ok(!('backupPurgeCompletedAtIso' in retry), 'receipt must not claim a completed backup purge');
    assert.ok(!('backupPurged' in retry), 'receipt must not claim a completed backup purge');

    db.close();
  });

  it('9. Scrubs residual identifying device labels on account deletion while preserving non-identifying revocation tombstones and idempotency', async () => {
    const nowMs = Date.parse('2026-11-30T18:30:00.000Z');
    const { db, env, handler } = createWindow3TestEnv({ now: () => nowMs });

    const reg = await apiReq(handler, env, 'POST', '/api/auth/register', {
      body: {
        email: 'scrubdev@example.com',
        password: 'StrongPassword123!',
        displayName: 'Scrub User',
        deviceId: 'dev-scrub-1',
        deviceLabel: "Julian's Personal MacBook Pro",
        platform: 'web',
        termsAcceptance: WINDOW3_TERMS_ACCEPTANCE,
        birthYear: 1995,
        birthMonth: 6,
      },
    });
    assert.equal(reg.res.status, 201);
    const user = reg.json.user as import('../../domain/premiumContracts').AuthenticatedAccount;

    const delRes = await apiReq(handler, env, 'DELETE', '/api/account', {
      cookie: reg.cookie,
      body: { confirm: true },
    });
    assert.equal(delRes.res.status, 200);
    assert.equal(delRes.json.status, 'deleted');
    assert.equal(delRes.json.deletionState, 'completed_pending_backup');
    assert.equal(delRes.json.backupOrDelayedCleanupPending, true);
    assert.equal(delRes.json.localWorkspacePreserved, true);
    assert.ok(delRes.json.physicalD1DeletionCompletedAtIso);

    // Verify identifying device label, fingerprint, and last_sync_at_ms are scrubbed while tombstone remains
    const devRow = await db
      .prepare('SELECT device_id, label, public_key_fingerprint, last_sync_at_ms, revoked_at_ms FROM devices WHERE user_id = ?')
      .bind(user.userId)
      .first<{
        device_id: string;
        label: string;
        public_key_fingerprint: string | null;
        last_sync_at_ms: number | null;
        revoked_at_ms: number | null;
      }>();
    assert.ok(devRow, 'Non-identifying device tombstone should remain for referential & revocation integrity');
    assert.equal(devRow.label, 'Deleted Device');
    assert.equal(devRow.public_key_fingerprint, null);
    assert.equal(devRow.last_sync_at_ms, null);
    assert.ok(devRow.revoked_at_ms !== null);

    // Verify audit events & deletion receipt remain intact and contain no identifying device label
    const receiptRow = await db
      .prepare('SELECT receipt_json FROM account_deletion_receipts WHERE user_id = ?')
      .bind(user.userId)
      .first<{ receipt_json: string }>();
    assert.ok(receiptRow);
    assert.equal(receiptRow.receipt_json.includes("Julian's Personal MacBook Pro"), false);

    // Repeated deletion remains idempotent
    const { deleteCloudAccount } = await import('./authService');
    const retryReceipt = await deleteCloudAccount({
      db,
      syncCoordinator: env.USER_SYNC_COORDINATOR,
      user,
      nowMs: nowMs + 5_000,
    });
    assert.equal(retryReceipt.deletedAtIso, delRes.json.deletedAtIso);

    db.close();
  });

  it('10. Boundedly prunes expired account lifecycle audit rows while retaining recent security evidence', async () => {
    const nowMs = Date.parse('2026-12-01T18:00:00.000Z');
    const { db } = createWindow3TestEnv({ now: () => nowMs });
    const oldMs = nowMs - 91 * 24 * 60 * 60 * 1000;
    const recentMs = nowMs - 24 * 60 * 60 * 1000;

    const insertEvent = (id: string, createdAtMs: number) =>
      db
        .prepare(
          `INSERT INTO account_lifecycle_events (id, user_id, account_id_hash, event_type, metadata_json, created_at_ms)
           VALUES (?, ?, ?, 'test_event', '{}', ?)`,
        )
        .bind(id, 'user-gc', 'hash-gc', createdAtMs)
        .run();

    await insertEvent('evt-old-1', oldMs);
    await insertEvent('evt-old-2', oldMs + 1);
    await insertEvent('evt-old-3', oldMs + 2);
    await insertEvent('evt-recent-1', recentMs);

    const { pruneExpiredAccountLifecycleEvents, ACCOUNT_LIFECYCLE_RETENTION_MS } = await import('./authService');
    assert.equal(ACCOUNT_LIFECYCLE_RETENTION_MS, 90 * 24 * 60 * 60 * 1000);

    const first = await pruneExpiredAccountLifecycleEvents({
      db,
      nowMs,
      batchLimit: 2,
      force: true,
    });
    assert.equal(first.ran, true);
    assert.equal(first.deletedCount, 2);

    const second = await pruneExpiredAccountLifecycleEvents({
      db,
      nowMs,
      batchLimit: 2,
      force: true,
    });
    assert.equal(second.deletedCount, 1);

    const third = await pruneExpiredAccountLifecycleEvents({
      db,
      nowMs,
      batchLimit: 2,
      force: true,
    });
    assert.equal(third.deletedCount, 0);

    const remaining = await db
      .prepare('SELECT id FROM account_lifecycle_events ORDER BY created_at_ms ASC')
      .all<{ id: string }>();
    assert.deepEqual(
      (remaining.results ?? []).map((r) => r.id),
      ['evt-recent-1'],
    );

    db.close();
  });

  it('11. Boundedly prunes expired deleted-account tombstones and receipts while retaining active accounts', async () => {
    const nowMs = Date.parse('2026-12-01T18:00:00.000Z');
    const { db } = createWindow3TestEnv({ now: () => nowMs });
    const oldDeletedMs = nowMs - 366 * 24 * 60 * 60 * 1000;
    const recentDeletedMs = nowMs - 30 * 24 * 60 * 60 * 1000;

    const insertUser = (
      userId: string,
      status: string,
      deletedAtMs: number | null,
    ) =>
      db
        .prepare(
          `INSERT INTO users (
            user_id, account_id_hash, email, password_hash, password_salt, display_name, handle,
            status, current_sync_epoch, has_premium_entitlement, subscription_status,
            created_at_ms, updated_at_ms, deleted_at_ms
          ) VALUES (?, ?, ?, '', '', ?, ?, ?, 1, 0, 'preview_free', ?, ?, ?)`,
        )
        .bind(
          userId,
          `hash-${userId}`,
          `${userId}@example.com`,
          userId,
          userId,
          status,
          nowMs,
          nowMs,
          deletedAtMs,
        )
        .run();
    const insertReceipt = (userId: string) =>
      db
        .prepare(
          `INSERT INTO account_deletion_receipts (user_id, account_id_hash, receipt_json, created_at_ms)
           VALUES (?, ?, '{}', ?)`,
        )
        .bind(userId, `hash-${userId}`, nowMs)
        .run();

    await insertUser('u-old', 'deleted', oldDeletedMs);
    await insertReceipt('u-old');
    await insertUser('u-recent', 'deleted', recentDeletedMs);
    await insertReceipt('u-recent');
    await insertUser('u-active', 'active', null);

    const { pruneDeletedAccountTombstones, DELETED_ACCOUNT_TOMBSTONE_RETENTION_MS } = await import('./authService');
    assert.equal(DELETED_ACCOUNT_TOMBSTONE_RETENTION_MS, 365 * 24 * 60 * 60 * 1000);

    const pruned = await pruneDeletedAccountTombstones({
      db,
      nowMs,
      batchLimit: 1,
      force: true,
    });
    assert.equal(pruned.ran, true);
    assert.equal(pruned.deletedCount, 1);

    const users = await db
      .prepare('SELECT user_id FROM users ORDER BY user_id ASC')
      .all<{ user_id: string }>();
    assert.deepEqual(
      (users.results ?? []).map((r) => r.user_id),
      ['u-active', 'u-recent'],
    );
    const receipts = await db
      .prepare('SELECT user_id FROM account_deletion_receipts ORDER BY user_id ASC')
      .all<{ user_id: string }>();
    assert.deepEqual(
      (receipts.results ?? []).map((r) => r.user_id),
      ['u-recent'],
    );

    db.close();
  });
});
