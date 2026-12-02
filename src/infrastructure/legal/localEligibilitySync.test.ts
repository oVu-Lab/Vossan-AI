import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createProviderEligibilityDeclaration } from '../../domain/eligibility';
import {
  LOCAL_ELIGIBILITY_STORAGE_KEY,
  broadcastLocalEligibilityChange,
  loadLocalEligibilityMirror,
} from './localEligibilitySync';

function installStorage() {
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
  return {
    backing,
    restore: () => {
      globalRec.window = prevWindow;
    },
  };
}

describe('localEligibilitySync — provider-only cross-tab mirror', () => {
  it('stores only valid per-provider declarations and rejects mismatched keys or versions', () => {
    const { backing, restore } = installStorage();

    try {
      const gemini = createProviderEligibilityDeclaration({
        providerKey: 'gemini:google',
        providerHost: 'generativelanguage.googleapis.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 18,
        verifiedByVossan: true,
      });
      const custom = createProviderEligibilityDeclaration({
        providerKey: 'custom:api.example.com',
        providerHost: 'api.example.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 16,
      });
      broadcastLocalEligibilityChange({
        providerEligibility: {
          'gemini:google': gemini,
          'custom:api.example.com': custom,
        },
      });

      const loaded = loadLocalEligibilityMirror();
      assert.equal(loaded?.providerEligibility['gemini:google'].providerMinimumAge, 18);
      assert.equal(loaded?.providerEligibility['custom:api.example.com'].verifiedByVossan, false);

      backing.set(
        LOCAL_ELIGIBILITY_STORAGE_KEY,
        JSON.stringify({
          providerEligibility: {
            'wrong-key': gemini,
            'custom:api.example.com': { ...custom, policyVersion: 1 },
          },
          updatedAtIso: '2026-12-02T12:00:00.000Z',
        }),
      );
      const sanitized = loadLocalEligibilityMirror();
      assert.equal(Object.keys(sanitized?.providerEligibility ?? {}).length, 0);
      assert.equal('platformEligibility' in (sanitized ?? {}), false);
    } finally {
      restore();
    }
  });

  it('migrates the previous customProviderEligibility field without restoring global eligibility', () => {
    const { backing, restore } = installStorage();
    try {
      const custom = createProviderEligibilityDeclaration({
        providerKey: 'custom:api.example.com',
        providerHost: 'api.example.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 16,
      });
      backing.set(
        LOCAL_ELIGIBILITY_STORAGE_KEY,
        JSON.stringify({
          customProviderEligibility: { 'custom:api.example.com': custom },
          updatedAtIso: '2026-12-02T12:00:00.000Z',
        }),
      );
      const loaded = loadLocalEligibilityMirror();
      assert.equal(loaded?.providerEligibility['custom:api.example.com'].providerMinimumAge, 16);
      assert.equal('platformEligibility' in (loaded ?? {}), false);
    } finally {
      restore();
    }
  });
});
