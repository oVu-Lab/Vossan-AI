import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createProviderEligibilityDeclaration } from '../../domain/eligibility';
import {
  LOCAL_ELIGIBILITY_STORAGE_KEY,
  broadcastLocalEligibilityChange,
  loadLocalEligibilityMirror,
} from './localEligibilitySync';
import { recordDisclosureConsent, THIRD_PARTY_DISCLOSURE_VERSION } from '../../domain/permissions';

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

  it('mirrors only valid current-version consent records and propagates an empty map after withdrawal', () => {
    const { backing, restore } = installStorage();
    try {
      const granted = recordDisclosureConsent(undefined, { provider: 'gemini' }, 'coach_conversation');
      const invalidKey: Record<string, unknown> = {
        ...granted,
        'custom:example.com::image_analysis': {
          providerKey: 'gemini:google',
          purpose: 'image_analysis' as const,
          consentedAt: '2026-12-03T00:00:00.000Z',
          disclosureVersion: THIRD_PARTY_DISCLOSURE_VERSION,
        },
      };
      broadcastLocalEligibilityChange({ aiDisclosures: invalidKey as never });
      const loaded = loadLocalEligibilityMirror();
      assert.deepEqual(Object.keys(loaded?.aiDisclosures ?? {}), [
        'gemini:google::coach_conversation',
      ]);

      broadcastLocalEligibilityChange({ aiDisclosures: {} });
      assert.deepEqual(loadLocalEligibilityMirror()?.aiDisclosures, {});
      assert.deepEqual(Object.keys(JSON.parse(backing.get(LOCAL_ELIGIBILITY_STORAGE_KEY) ?? '{}')), [
        'providerEligibility',
        'aiDisclosures',
        'updatedAtIso',
      ]);
    } finally {
      restore();
    }
  });

  it('merges partial broadcasts so one half of the mirror never erases the other', () => {
    const { backing, restore } = installStorage();
    try {
      const gemini = createProviderEligibilityDeclaration({
        providerKey: 'gemini:google',
        providerHost: 'generativelanguage.googleapis.com',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 18,
        verifiedByVossan: true,
      });

      // Step 1: save only provider declarations.
      broadcastLocalEligibilityChange({ providerEligibility: { 'gemini:google': gemini } });

      // Step 2: save only disclosure consent (declarations omitted from the payload).
      broadcastLocalEligibilityChange({ aiDisclosures: recordDisclosureConsent(undefined, { provider: 'gemini' }, 'coach_conversation') });

      const merged = loadLocalEligibilityMirror();
      assert.equal(merged?.providerEligibility['gemini:google']?.providerMinimumAge, 18);
      assert.deepEqual(Object.keys(merged?.aiDisclosures ?? {}), ['gemini:google::coach_conversation']);

      // Step 3: withdrawal still clears consent without dropping declarations.
      broadcastLocalEligibilityChange({ aiDisclosures: {} });
      const withdrawn = loadLocalEligibilityMirror();
      assert.ok(withdrawn, 'the mirror must still be readable after consent withdrawal');
      assert.deepEqual(withdrawn?.aiDisclosures, {});
      assert.equal(withdrawn?.providerEligibility['gemini:google']?.providerMinimumAge, 18);
      assert.ok(backing.has(LOCAL_ELIGIBILITY_STORAGE_KEY));
    } finally {
      restore();
    }
  });
});
