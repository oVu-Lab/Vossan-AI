import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createCustomProviderEligibilityDeclaration,
  createPlatformEligibilityDeclaration,
} from '../../domain/eligibility';
import {
  LOCAL_ELIGIBILITY_STORAGE_KEY,
  broadcastLocalEligibilityChange,
  loadLocalEligibilityMirror,
} from './localEligibilitySync';

describe('localEligibilitySync — Cross-Tab Mirror & Tamper-Resilient Sanitization', () => {
  it('stores valid platform and custom provider declarations and discards spoofed localStorage payloads', () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };
    const globalRec = globalThis as Record<string, unknown>;
    const prevWindow = globalRec.window;
    globalRec.window = { localStorage: storage };

    try {
      const decl = createPlatformEligibilityDeclaration({ jurisdictionCode: 'DE', ageBand: '16_to_17' });
      const customDecl = createCustomProviderEligibilityDeclaration({
        providerKey: 'custom:api.example.com',
        providerHost: 'api.example.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 16,
      });
      broadcastLocalEligibilityChange({
        platformEligibility: decl,
        customProviderEligibility: { 'custom:api.example.com': customDecl },
      });

      const loaded = loadLocalEligibilityMirror();
      assert.equal(loaded?.platformEligibility?.declaredJurisdictionCode, 'DE');
      assert.equal(loaded?.platformEligibility?.ageBand, '16_to_17');
      assert.equal(
        loaded?.customProviderEligibility['custom:api.example.com']?.verifiedByVossan,
        false,
      );

      // Spoofed verifiedGuardianConsent or verifiedByVossan must be discarded cleanly
      storage.setItem(
        LOCAL_ELIGIBILITY_STORAGE_KEY,
        JSON.stringify({
          platformEligibility: { ...decl, verifiedGuardianConsent: true },
          customProviderEligibility: {
            'custom:api.example.com': { ...customDecl, verifiedByVossan: true },
          },
          updatedAtIso: new Date().toISOString(),
        }),
      );
      const sanitized = loadLocalEligibilityMirror();
      assert.equal(sanitized?.platformEligibility, null);
      assert.equal(Object.keys(sanitized?.customProviderEligibility ?? {}).length, 0);
    } finally {
      globalRec.window = prevWindow;
    }
  });
});
