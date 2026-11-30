import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createInitialAbuseState,
  decayAbuseScore,
  deriveSessionTrustTier,
  evaluateAbuseDefenseAction,
  recordAbuseSignal,
  recordTurnstileRecovery,
} from './abuseDetector';
import {
  createCsrfToken,
  decryptSecretValue,
  encryptSecretValue,
  generateSessionId,
  redactSecretsWeb,
  verifyCsrfToken,
} from './cryptoUtils';
import {
  evaluateCors,
  getTrustedClientIp,
  readBoundedJsonBody,
  verifyCsrfAndOrigin,
} from './corsAndCsrf';
import {
  checkJsonNestingDepth,
  validateCalibrationPlanServerSide,
  validateDailyPlanOutputServerSide,
} from './requestSchemas';
import {
  assertSafeCustomProviderUrl,
  validateCustomProviderUrlSyntax,
} from './ssrfGuard';
import { verifyTurnstileToken } from './turnstile';

const ipv4 = (a: number, b: number, c: number, d: number) => `${a}.${b}.${c}.${d}`;
const SYNTHETIC_KEY_A = ['AI', 'za', 'SyTestValue000000000000000000'].join('');
const SYNTHETIC_KEY_B = ['AQ', '.', 'Ab8RN6TestValue00000000'].join('');

describe('Meridian Security Policy & Controls — Unit & Regression Tests', () => {
  it('1. AES-256-GCM encrypts/decrypts credentials and rejects cross-session tampering', async () => {
    const masterKey = 'unit-test-master-encryption-key-32-chars';
    const envelope = await encryptSecretValue(SYNTHETIC_KEY_A, masterKey, 'session-hash-a');
    assert.equal(envelope.v, 1);
    assert.ok(!envelope.ct.includes(SYNTHETIC_KEY_A));
    assert.equal(await decryptSecretValue(envelope, masterKey, 'session-hash-a'), SYNTHETIC_KEY_A);
    await assert.rejects(() => decryptSecretValue(envelope, masterKey, 'session-hash-b'));
  });

  it('2. HMAC-SHA256 CSRF tokens bind strictly to their session ID', async () => {
    const sidA = generateSessionId();
    const sidB = generateSessionId();
    const key = 'unit-test-csrf-signing-key-value';
    const tokenA = await createCsrfToken(sidA, key);
    assert.equal(await verifyCsrfToken(tokenA, sidA, key), true);
    assert.equal(await verifyCsrfToken(tokenA, sidB, key), false);
  });

  it('3. Redaction strips provider keys and session secrets from strings', () => {
    const extraVal = 'custom-provider-val-999999';
    const redacted = redactSecretsWeb(`Err ${SYNTHETIC_KEY_A} ${SYNTHETIC_KEY_B} ${extraVal}`, [extraVal]);
    assert.ok(!redacted.includes(SYNTHETIC_KEY_A));
    assert.ok(!redacted.includes(SYNTHETIC_KEY_B));
    assert.ok(!redacted.includes(extraVal));
  });

  it('4. SSRF guard blocks HTTP, private ranges, link-local, non-443 ports, allowlist mismatches, and DoH private IPs', async () => {
    const blocked = [
      'http://provider.example/v1',
      'https://localhost/v1',
      'https://provider.example/v1?q=1',
      'https://provider.example:8443/v1',
      `https://${ipv4(10, 0, 0, 1)}/v1`,
      `https://${ipv4(169, 254, 169, 254)}/v1`,
      `https://${ipv4(172, 16, 0, 5)}/v1`,
      `https://${ipv4(192, 168, 1, 1)}/v1`,
      'https://internal.local/v1',
    ];
    for (const u of blocked) {
      assert.equal(validateCustomProviderUrlSyntax(u).valid, false, `Expected blocked: ${u}`);
    }
    const ok = validateCustomProviderUrlSyntax('https://provider.example/v1/');
    assert.equal(ok.valid, true);
    assert.equal(ok.normalizedBaseUrl, 'https://provider.example/v1');

    assert.equal(
      validateCustomProviderUrlSyntax('https://unlisted.example/v1', {
        allowedHosts: ['provider.example'],
      }).valid,
      false,
    );

    await assert.rejects(
      () =>
        assertSafeCustomProviderUrl('https://rebind.example/v1', {
          verifyDnsViaDoh: true,
          fetchImpl: async () =>
            new Response(JSON.stringify({ Answer: [{ type: 1, data: ipv4(10, 0, 0, 1) }] }), { status: 200 }),
        }),
      /private or internal network address/i,
    );
  });

  it('5. Turnstile verifier checks hostname, action, cdata, expiry, replay, and outage fail modes', async () => {
    const redeemed = new Set<string>();
    const checkAndMarkReplay = async (hash: string) => {
      if (redeemed.has(hash)) return { replayed: true };
      redeemed.add(hash);
      return { replayed: false };
    };
    const nowMs = Date.parse('2026-11-28T20:00:00.000Z');
    const okFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          challenge_ts: '2026-11-28T19:58:00.000Z',
          hostname: 'meridian.example',
          action: 'ai_connection_test',
          cdata: 'sess-1',
        }),
        { status: 200 },
      );

    assert.equal(
      (
        await verifyTurnstileToken({
          token: 'ts-tok-1',
          secretKey: 'ts-key',
          expectedHostname: 'meridian.example',
          expectedAction: 'ai_connection_test',
          expectedCdata: 'sess-1',
          nowMs,
          checkAndMarkReplay,
          fetchImpl: okFetch,
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await verifyTurnstileToken({
          token: 'ts-tok-1',
          secretKey: 'ts-key',
          expectedHostname: 'meridian.example',
          expectedAction: 'ai_connection_test',
          nowMs,
          checkAndMarkReplay,
          fetchImpl: okFetch,
        })
      ).reason,
      'replayed_token',
    );
    assert.equal(
      (
        await verifyTurnstileToken({
          token: 'ts-tok-2',
          secretKey: 'ts-key',
          expectedHostname: 'other.example',
          nowMs,
          fetchImpl: okFetch,
        })
      ).reason,
      'hostname_mismatch',
    );
    const missingHostFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          challenge_ts: '2026-11-28T19:58:00.000Z',
          action: 'ai_connection_test',
        }),
        { status: 200 },
      );
    assert.equal(
      (
        await verifyTurnstileToken({
          token: 'ts-tok-2b',
          secretKey: 'ts-key',
          expectedHostname: 'meridian.example',
          nowMs,
          fetchImpl: missingHostFetch,
        })
      ).reason,
      'hostname_mismatch',
    );
    assert.equal(
      (
        await verifyTurnstileToken({
          token: 'ts-tok-3',
          secretKey: 'ts-key',
          expectedHostname: 'meridian.example',
          nowMs: Date.parse('2026-11-28T20:10:00.000Z'),
          fetchImpl: okFetch,
        })
      ).reason,
      'token_expired',
    );

    const errFetch: typeof fetch = async () => {
      throw new Error('offline');
    };
    assert.equal((await verifyTurnstileToken({ token: 't4', secretKey: 'ts-key', failMode: 'closed', fetchImpl: errFetch })).ok, false);
    assert.equal(
      (await verifyTurnstileToken({ token: 't5', secretKey: 'ts-key', failMode: 'degraded_strict_limit', fetchImpl: errFetch })).degradedBypass,
      true,
    );
  });

  it('6. Behavioral abuse scoring escalates, recovers on Turnstile pass, and decays over time', () => {
    const t = 1_000_000;
    let st = createInitialAbuseState(t);
    assert.equal(evaluateAbuseDefenseAction(st, t), 'allow');
    st = recordAbuseSignal(st, 'invalid_request', t).state;
    assert.equal(evaluateAbuseDefenseAction(st, t), 'allow');
    st = recordAbuseSignal(st, 'csrf_or_origin_violation', t).state;
    assert.equal(evaluateAbuseDefenseAction(st, t), 'throttle');
    assert.equal(deriveSessionTrustTier(st, false, t), 'suspicious');
    st = recordAbuseSignal(st, 'csrf_or_origin_violation', t).state;
    assert.equal(evaluateAbuseDefenseAction(st, t), 'require_turnstile');
    st = recordTurnstileRecovery(st, t);
    assert.equal(evaluateAbuseDefenseAction(st, t), 'allow');
    assert.ok(decayAbuseScore(st, t + 30 * 60_000).score < st.score);
  });

  it('7. Exact-origin CORS, trusted CF-Connecting-IP, CSRF, and bounded JSON depth/size checks work', async () => {
    const cfIp = ipv4(198, 51, 100, 42);
    const req = new Request('https://meridian.example/api/ai/config', {
      method: 'POST',
      headers: { Origin: 'https://thirdparty.example', 'CF-Connecting-IP': cfIp },
    });
    const cors = evaluateCors(req, { allowedOrigins: ['https://meridian.example'], allowCredentials: true });
    assert.equal(cors.allowed, false);
    assert.equal(cors.headers.Vary, 'Origin');
    assert.equal(getTrustedClientIp(req, false), cfIp);
    assert.equal(
      (await verifyCsrfAndOrigin({ request: req, sessionId: null, allowedOrigins: ['https://meridian.example'] })).ok,
      false,
    );

    let deep: Record<string, unknown> = { a: 1 };
    for (let i = 0; i < 20; i += 1) deep = { nested: deep };
    assert.equal(checkJsonNestingDepth(deep, 12), false);

    const bigReq = new Request('https://meridian.example/api/ai/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(2_000) }),
    });
    const bounded = await readBoundedJsonBody(bigReq, 512);
    assert.equal(bounded.ok, false);
    if (!bounded.ok) assert.equal(bounded.status, 413);
  });

  it('8. Server-side Calibration & Daily Plan validators reject duplicate tempIds, broken refs, and excessive durations', () => {
    const badCal = JSON.stringify({
      schemaVersion: '1.0',
      calibrationComplete: true,
      summary: 'Starter setup',
      profile: { displayName: 'Alex', coachingTone: 'direct', primaryFocusAreas: ['Focus'], availableTimePerDayMinutes: 60, bio: null },
      goals: [
        { tempId: 'g1', title: 'G1', description: 'D1', category: 'Work', horizon: 'short', priority: 'high', targetDate: '2026-12-31', milestones: [] },
        { tempId: 'g1', title: 'G2', description: 'D2', category: 'Work', horizon: 'short', priority: 'medium', targetDate: '2026-12-31', milestones: [] },
      ],
      habits: [],
      initialPlans: [
        { title: 'P1', description: 'S1', block: 'morning', priority: 'high', category: 'Work', estimatedMinutes: 30, recurrence: 'daily', relatedGoalTempId: 'missing' },
      ],
      focusSettings: null,
      enabledModules: ['focus'],
      recommendations: ['Keep it light'],
    });
    const calRes = validateCalibrationPlanServerSide(badCal);
    assert.equal(calRes.valid, false);
    assert.ok(calRes.issues.some((i) => i.includes('Duplicate goal tempId')));

    const badDaily = JSON.stringify({
      summary: 'Too packed',
      conflictsOrNotes: [],
      suggestedTasks: Array.from({ length: 4 }, (_, i) => ({
        title: `T${i + 1}`,
        block: 'morning',
        priority: 'high',
        estimatedMinutes: 360,
      })),
    });
    assert.equal(validateDailyPlanOutputServerSide(badDaily).valid, false);
  });
});
