import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGeminiAvailability,
  GEMINI_REJECTION_MESSAGES,
  getGeminiRejectionPresentation,
  type GeminiRejectionCode,
} from './geminiAvailability';
import { evaluateRegionStatus } from './regionPolicy';
import {
  migrateLegacyGeminiDeclaration,
  resolveProviderEligibilityDeclaration,
} from './eligibility';

describe('Gemini availability evaluator (L0 Domain)', () => {
  it('allows 18_plus US user with confirmation and disclosure (Case A)', () => {
    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
      hasValidConfirmation: true,
      requireConfirmation: true,
      hasDisclosureConsent: true,
      requireDisclosure: true,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.code, null);
    assert.equal(decision.message, null);
  });

  it('allows local-only user (ageBand=null) in US with confirmation (Case B)', () => {
    const decision = evaluateGeminiAvailability({
      ageBand: null,
      regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
      hasValidConfirmation: true,
      requireConfirmation: true,
      hasDisclosureConsent: true,
      requireDisclosure: true,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.code, null);
  });

  it('allows US, CA, and AU (18+ not blocked by teen Australia rule) and blocks DE, GB', () => {
    for (const country of ['US', 'CA', 'AU']) {
      const decision = evaluateGeminiAvailability({
        ageBand: '18_plus',
        regionState: { status: 'loaded', region: evaluateRegionStatus(country) },
        hasValidConfirmation: true,
        requireConfirmation: true,
      });
      assert.equal(decision.allowed, true, `Expected ${country} to allow Gemini for 18+`);
    }

    for (const country of ['DE', 'GB', 'FR', 'CH', 'NO', 'IS', 'LI']) {
      const decision = evaluateGeminiAvailability({
        ageBand: '18_plus',
        regionState: { status: 'loaded', region: evaluateRegionStatus(country) },
        hasValidConfirmation: true,
        requireConfirmation: true,
      });
      assert.equal(decision.allowed, false, `Expected ${country} to block Gemini`);
      assert.equal(decision.code, 'REGION_BLOCKED');
      assert.equal(decision.message, "Google Gemini isn't available in your region yet.");
      assert.equal(decision.action, 'none');
    }
  });

  it('maps XX and T1 (unknown/VPN/Tor) to REGION_UNKNOWN with Retry and never says not available in your region', () => {
    for (const country of ['XX', 'T1', '']) {
      const decision = evaluateGeminiAvailability({
        ageBand: '18_plus',
        regionState: { status: 'loaded', region: evaluateRegionStatus(country) },
        hasValidConfirmation: true,
        requireConfirmation: true,
      });
      assert.equal(decision.allowed, false);
      assert.equal(decision.code, 'REGION_UNKNOWN');
      assert.equal(
        decision.message,
        "We couldn't check your region. Turn off VPN or private relay and try again.",
      );
      assert.equal(decision.action, 'retry_region');
      assert.doesNotMatch(decision.message ?? '', /not available in your region|isn't available in your region/i);
    }
  });

  it('maps failed fetch to REGION_CHECK_FAILED with Retry and recovers on retry', () => {
    const failed = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'error', httpStatus: 503 },
    });
    assert.equal(failed.allowed, false);
    assert.equal(failed.code, 'REGION_CHECK_FAILED');
    assert.equal(failed.message, "Couldn't reach Vossan AI to check availability.");
    assert.equal(failed.action, 'retry_region');

    // Simulated retry succeeds with US
    const recovered = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
      hasValidConfirmation: true,
      requireConfirmation: true,
    });
    assert.equal(recovered.allowed, true);
    assert.equal(recovered.code, null);
  });

  it('blocks 13_15 and 16_17 with AGE_BAND_UNDER_18', () => {
    for (const ageBand of ['13_15', '16_17'] as const) {
      const decision = evaluateGeminiAvailability({
        ageBand,
        regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
        hasValidConfirmation: true,
        requireConfirmation: true,
      });
      assert.equal(decision.allowed, false);
      assert.equal(decision.code, 'AGE_BAND_UNDER_18');
      assert.equal(decision.message, 'Google Gemini is for users 18 and older.');
    }
  });

  it('returns CONFIRMATION_MISSING with open_confirmation action when checkbox is missing', () => {
    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
      hasValidConfirmation: false,
      requireConfirmation: true,
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'CONFIRMATION_MISSING');
    assert.equal(
      decision.message,
      "Confirm you're 18+ and accept Google's terms to continue.",
    );
    assert.equal(decision.action, 'open_confirmation');
  });

  it('returns DISCLOSURE_CONSENT_MISSING when disclosure consent is missing', () => {
    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
      hasValidConfirmation: true,
      requireConfirmation: true,
      hasDisclosureConsent: false,
      requireDisclosure: true,
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'DISCLOSURE_CONSENT_MISSING');
    assert.equal(decision.action, 'open_disclosure');
  });

  it('table test: every rejection code maps to its own distinct message and ONLY REGION_BLOCKED uses the region-blocked message', () => {
    const codes: readonly GeminiRejectionCode[] = [
      'REGION_BLOCKED',
      'REGION_UNKNOWN',
      'REGION_CHECK_FAILED',
      'AGE_BAND_UNDER_18',
      'CONFIRMATION_MISSING',
      'DISCLOSURE_CONSENT_MISSING',
    ];
    const seenMessages = new Set<string>();
    const regionBlockedMsg = GEMINI_REJECTION_MESSAGES.REGION_BLOCKED;

    for (const code of codes) {
      const pres = getGeminiRejectionPresentation(code);
      assert.equal(pres.code, code);
      assert.ok(pres.message.length > 0);
      assert.equal(seenMessages.has(pres.message), false, `Duplicate message for ${code}`);
      seenMessages.add(pres.message);
      if (code === 'REGION_BLOCKED') {
        assert.equal(pres.message, regionBlockedMsg);
      } else {
        assert.notEqual(pres.message, regionBlockedMsg);
        assert.doesNotMatch(pres.message, /not available in your region|isn't available in your region/i);
      }
    }

    // Unmapped codes must return a generic message containing the code, never the region message
    const unmapped = getGeminiRejectionPresentation('SOME_UNMAPPED_CODE');
    assert.match(unmapped.message, /SOME_UNMAPPED_CODE/);
    assert.notEqual(unmapped.message, regionBlockedMsg);
    assert.doesNotMatch(unmapped.message, /not available in your region|isn't available in your region/i);
  });

  it('unreadable older confirmation returns null so UI prompts re-confirmation instead of rejecting with region error', () => {
    assert.equal(migrateLegacyGeminiDeclaration({ broken: true }), null);
    assert.equal(
      resolveProviderEligibilityDeclaration(
        { 'gemini:google': { broken: true } as never },
        'gemini:google',
      ),
      null,
    );
    const decision = evaluateGeminiAvailability({
      ageBand: '18_plus',
      regionState: { status: 'loaded', region: evaluateRegionStatus('US') },
      hasValidConfirmation: false,
      requireConfirmation: true,
    });
    assert.equal(decision.code, 'CONFIRMATION_MISSING');
  });
});
