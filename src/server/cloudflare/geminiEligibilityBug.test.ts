import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMeridianWorkerHandler, resolveRequestCountry } from './worker';
import { onRequest as pagesApiProxy } from '../../../functions/api/[[path]]';
import {
  resolveProviderEligibilityDeclaration,
  createProviderEligibilityDeclaration,
  evaluateCombinedEligibility,
} from '../../domain/eligibility';
import {
  evaluateGeminiAvailability,
} from '../../domain/geminiAvailability';
import {
  loadLocalEligibilityMirror,
  broadcastLocalEligibilityChange,
  LOCAL_ELIGIBILITY_STORAGE_KEY,
} from '../../infrastructure/legal/localEligibilitySync';
import type { RegionStatus } from '../../domain/regionPolicy';

const ORIGIN = 'https://vossan-ai.pages.dev';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Gemini eligibility bug fix & region-status verification (Cases A-D + edge cases)', () => {
  it('Case A: 18_plus cloud account, trusted country=US, GET /api/region-status works without D1, session, or CSRF', async () => {
    const worker = createMeridianWorkerHandler();
    const req = new Request(`${ORIGIN}/api/region-status`, {
      method: 'GET',
      headers: {
        Origin: ORIGIN,
        'X-Vossan-Country': 'US',
      },
    });
    const res = await worker.fetch(req, {
      ENVIRONMENT: 'production',
      ALLOWED_ORIGINS: ORIGIN,
      REQUIRE_STRICT_CSRF_TOKEN: 'true',
      CSRF_SIGNING_SECRET: 'test-secret-0123456789abcdef',
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const region = (await res.json()) as RegionStatus;
    assert.equal(region.country, 'US');
    assert.equal(region.geminiAllowed, true);

    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region },
      hasValidConfirmation: true,
      requireConfirmation: true,
      hasDisclosureConsent: true,
      requireDisclosure: true,
    });
    assert.equal(decision.allowed, true);
  });

  it('Case B: Local-only user (ageBand=null), country=US, 18+ & Google Terms box checked -> Gemini allowed', async () => {
    const worker = createMeridianWorkerHandler();
    const req = new Request(`${ORIGIN}/api/region-status`, {
      method: 'GET',
      headers: {
        Origin: ORIGIN,
        'X-Vossan-Country': 'US',
      },
    });
    const res = await worker.fetch(req, {
      ENVIRONMENT: 'production',
      ALLOWED_ORIGINS: ORIGIN,
    });
    assert.equal(res.status, 200);
    const region = (await res.json()) as RegionStatus;

    const decl = createProviderEligibilityDeclaration({
      providerKey: 'gemini:google',
      providerHost: 'generativelanguage.googleapis.com',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 18,
      userRegionRestrictedByProvider: false,
      verifiedByVossan: true,
    });
    const evalRes = evaluateCombinedEligibility({
      feature: 'ai_byok_gemini',
      provider: {
        providerId: 'gemini',
        providerKey: 'gemini:google',
        declaration: decl,
      },
    });
    assert.equal(evalRes.allowed, true);

    const decision = evaluateGeminiAvailability({
      ageBand: null,
      regionState: { status: 'loaded', region },
      hasValidConfirmation: evalRes.allowed,
      requireConfirmation: true,
    });
    assert.equal(decision.allowed, true);
  });

  it('Case C: Case A after reload and in a second tab still recognizes saved confirmation', () => {
    const storage = createMemoryStorage();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = { localStorage: storage };
    try {
      const decl = createProviderEligibilityDeclaration({
        providerKey: 'gemini:google',
        providerHost: 'generativelanguage.googleapis.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 18,
        userRegionRestrictedByProvider: false,
        verifiedByVossan: true,
      });
      broadcastLocalEligibilityChange({
        providerEligibility: { 'gemini:google': decl },
      });
      const reloaded = loadLocalEligibilityMirror();
      assert.ok(reloaded?.providerEligibility['gemini:google']);
      const resolved = resolveProviderEligibilityDeclaration(
        reloaded?.providerEligibility,
        'gemini:google',
      );
      assert.ok(resolved);
      assert.equal(resolved.providerKey, 'gemini:google');
    } finally {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });

  it('Case D: Confirmation saved by older version on main (policyVersion: 1 or google-gemini key) is migrated and recognized', () => {
    const storage = createMemoryStorage();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = { localStorage: storage };
    try {
      const olderMainDecl = {
        providerKey: 'google-gemini',
        providerHost: 'generativelanguage.googleapis.com',
        reviewedOfficialTerms: true,
        providerMinimumAgeKnown: true,
        providerMinimumAge: 18,
        userRegionRestrictedByProvider: false,
        declaredMeetsProviderRequirements: true,
        policyVersion: 1,
        declaredAtIso: '2026-11-15T12:00:00.000Z',
        verifiedByVossan: true,
      };
      storage.setItem(
        LOCAL_ELIGIBILITY_STORAGE_KEY,
        JSON.stringify({
          providerEligibility: { 'google-gemini': olderMainDecl },
          aiDisclosures: {},
          updatedAtIso: '2026-11-15T12:00:00.000Z',
        }),
      );
      const reloaded = loadLocalEligibilityMirror();
      const resolved = resolveProviderEligibilityDeclaration(
        reloaded?.providerEligibility,
        'gemini:google',
      );
      assert.ok(resolved, 'Expected older main confirmation to be migrated and recognized');
      assert.equal(resolved.providerKey, 'gemini:google');
      assert.equal(
        evaluateCombinedEligibility({
          feature: 'ai_byok_gemini',
          provider: { providerId: 'gemini', providerKey: 'gemini:google', declaration: resolved },
        }).allowed,
        true,
      );
    } finally {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });

  it('Spoofed X-Vossan-Country header is stripped by Pages Function and ignored by Worker when cf.country is set', async () => {
    const worker = createMeridianWorkerHandler();
    const spoofedReq = new Request(`${ORIGIN}/api/region-status`, {
      method: 'GET',
      headers: { Origin: ORIGIN, 'X-Vossan-Country': 'US' },
    }) as Request & { cf?: { country?: string } };
    spoofedReq.cf = { country: 'DE' };

    const res = await pagesApiProxy({
      request: spoofedReq,
      env: {
        MERIDIAN_API: {
          fetch: (forwarded: Request) =>
            worker.fetch(forwarded, {
              ENVIRONMENT: 'production',
              ALLOWED_ORIGINS: ORIGIN,
            }),
        },
      },
    });
    assert.equal(res.status, 200);
    const region = (await res.json()) as RegionStatus;
    assert.equal(region.country, 'DE');
    assert.equal(region.geminiAllowed, false);

    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region },
    });
    assert.equal(decision.code, 'REGION_BLOCKED');
  });

  it('DEV_REGION_OVERRIDE works in preview/development when edge country is missing, and is STRICTLY IGNORED in production', async () => {
    const req = new Request(`${ORIGIN}/api/region-status`, {
      method: 'GET',
      headers: { Origin: ORIGIN },
    });

    // Preview/dev: DEV_REGION_OVERRIDE='US' is honored when cf.country and header are absent
    assert.equal(
      resolveRequestCountry(req, { ENVIRONMENT: 'preview', DEV_REGION_OVERRIDE: 'US' }),
      'US',
    );
    assert.equal(
      resolveRequestCountry(req, { ENVIRONMENT: 'development', DEV_REGION_OVERRIDE: 'US' }),
      'US',
    );

    // Production: DEV_REGION_OVERRIDE='US' MUST be ignored -> fails closed to 'XX'
    assert.equal(
      resolveRequestCountry(req, { ENVIRONMENT: 'production', DEV_REGION_OVERRIDE: 'US' }),
      'XX',
    );

    const worker = createMeridianWorkerHandler();
    const prodRes = await worker.fetch(req, {
      ENVIRONMENT: 'production',
      ALLOWED_ORIGINS: ORIGIN,
      DEV_REGION_OVERRIDE: 'US',
    });
    assert.equal(prodRes.status, 200);
    const prodRegion = (await prodRes.json()) as RegionStatus;
    assert.equal(prodRegion.country, 'XX');
    assert.equal(prodRegion.geminiAllowed, false);

    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region: prodRegion },
    });
    assert.equal(decision.code, 'REGION_UNKNOWN');
    assert.equal(decision.action, 'retry_region');
  });
});
