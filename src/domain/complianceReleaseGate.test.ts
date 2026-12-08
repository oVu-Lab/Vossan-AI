import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getEffectiveAgeBand, resolveAgeBand } from './ageBand';
import { LEGAL_POLICY_CATALOG, LEGAL_POLICY_IDS, getLegalPolicyById } from './legalConsent';
import { AGE_TIER_FOOTER_TEXT, GUARDIAN_CONSENT_TEXT } from '../presentation/components/AgeTierComparison';
import { BLOCKED_LAUNCH_COUNTRIES, evaluateRegionStatus } from './regionPolicy';
import { isWithinQuietHours, shouldSuppressLocalNotification } from './quietHours';
import { checkNormalizedContentSafety } from './premiumContracts';

/**
 * Compliance release gate (PR 2 scope): age-band / guardian-consent / region
 * invariants that must hold before any release. PR 4 extends this file with
 * the Item 12 verification (age-tier card render checks live in
 * profilePremium.test.tsx).
 */
describe('Compliance Release Gate — PR 2 (age bands, guardian consent, region guards, legal catalog)', () => {
  it('1. Legal policy catalog is complete: 9 policies including health-data, copyright, and community-guidelines', () => {
    assert.equal(LEGAL_POLICY_CATALOG.length, 9);
    assert.equal(LEGAL_POLICY_IDS.length, 9);
    assert.deepEqual([...LEGAL_POLICY_IDS].sort(), [
      'advertising',
      'community_guidelines',
      'cookies',
      'copyright',
      'data_retention',
      'health_data',
      'privacy',
      'terms',
      'third_party_services',
    ]);

    const health = getLegalPolicyById('health_data');
    assert.ok(health);
    assert.equal(health.route, '/legal/health-data');
    assert.equal(health.title, 'Consumer Health Data Privacy Policy');
    assert.match(health.summary, /13–15/);

    const copyright = getLegalPolicyById('copyright');
    assert.ok(copyright);
    assert.equal(copyright.route, '/legal/copyright');
    assert.equal(copyright.title, 'Copyright / DMCA Policy');
    assert.ok(
      copyright.sections.some((s) => s.paragraphs.some((p) => p.includes('Vossan AI DMCA Contact'))),
      'DMCA contact wording must be present',
    );

    const guidelines = getLegalPolicyById('community_guidelines');
    assert.ok(guidelines);
    assert.equal(guidelines.route, '/legal/community-guidelines');
    assert.equal(guidelines.title, 'Community Guidelines');
    assert.ok(
      guidelines.sections.some((s) => s.paragraphs.some((p) => p.includes('Two Isolated Spaces') || p.includes('Teen (13–17)'))),
      'Guidelines must describe the two isolated spaces',
    );
  });

  it('2. Age-band resolution never admits under-13 and graduates teens to 18_plus with turns_18_month cleared', () => {
    const now = new Date('2026-12-08T00:00:00.000Z');
    assert.equal(resolveAgeBand(2016, 5, now), 'under_13');
    assert.equal(resolveAgeBand(2014, 1, now), 'under_13');
    const justTurned13 = resolveAgeBand(2013, 11, now);
    assert.ok(typeof justTurned13 === 'object' && justTurned13.ageBand === '13_15');

    const teen = resolveAgeBand(2012, 6, now);
    assert.ok(typeof teen === 'object' && teen.ageBand === '13_15');
    assert.equal(teen.turns18Month, '2030-06');

    const at18 = getEffectiveAgeBand(
      { ageBand: '16_17', turns18Month: '2030-06' },
      new Date('2030-06-01T00:00:00.000Z'),
    );
    assert.equal(at18.ageBand, '18_plus');
    assert.equal(at18.turns18Month, null);
    assert.equal(at18.graduated, true);
  });

  it('3. Region policy fails closed for the launch blocklist and blocks teen Community in Australia', () => {
    assert.equal(BLOCKED_LAUNCH_COUNTRIES.size, 32);
    for (const country of ['DE', 'FR', 'GB', 'CH', 'XX', 'T1', '']) {
      assert.equal(evaluateRegionStatus(country).restricted, true, `${country || '(empty)'} must be restricted`);
      assert.equal(evaluateRegionStatus(country).cloudAllowed, false);
      assert.equal(evaluateRegionStatus(country).geminiAllowed, false);
    }
    assert.equal(evaluateRegionStatus('US').restricted, false);
    assert.equal(evaluateRegionStatus('US').cloudAllowed, true);
    assert.equal(evaluateRegionStatus('AU').restricted, false);
    assert.equal(evaluateRegionStatus('AU').teenCommunityAllowed, false);
    assert.equal(evaluateRegionStatus('AU').teenCommunityRestricted, true);
    assert.equal(evaluateRegionStatus('US').teenCommunityAllowed, true);
  });

  it('4. Guardian attestation and age-tier footer copy are exact and protective', () => {
    assert.equal(
      GUARDIAN_CONSENT_TEXT,
      'I confirm my parent or legal guardian has reviewed and agreed to the Vossan AI Terms of Service and Privacy Policy on my behalf.',
    );
    assert.match(AGE_TIER_FOOTER_TEXT, /Your exact birth date is never stored/);
    assert.match(AGE_TIER_FOOTER_TEXT, /locked after signup/);
    assert.match(AGE_TIER_FOOTER_TEXT, /automatically move to the 18\+ tier in the month they turn 18/);
    assert.doesNotMatch(AGE_TIER_FOOTER_TEXT, /unlock|upgrade|better/i);
  });

  it('5. Privacy and Terms catalog entries no longer claim no age or jurisdiction collection', () => {
    const privacy = getLegalPolicyById('privacy')!;
    const eligibility = privacy.sections.find((s) => s.heading.startsWith('Feature-Level Eligibility'));
    assert.ok(eligibility, 'Privacy policy must still carry the Feature-Level Eligibility section');
    assert.doesNotMatch(
      eligibility.paragraphs.join(' '),
      /does not collect dates of birth and does not infer legal jurisdiction/,
    );
    assert.match(eligibility.paragraphs.join(' '), /neutral birth month and year/);

    const terms = getLegalPolicyById('terms')!;
    const operator = terms.sections.find((s) => s.heading.startsWith('Operator Identity'));
    assert.ok(operator);
    assert.doesNotMatch(operator.paragraphs.join(' '), /without collecting dates of birth/);
    assert.match(operator.paragraphs.join(' '), /parent or legal guardian/);

    const liability = terms.sections.find((s) => s.heading === 'Disclaimers and Liability');
    assert.ok(liability, 'Terms must carry the Disclaimers and Liability section');
    assert.match(
      liability.paragraphs.join(' '),
      /Vossan AI Operator \(Texas, United States\)/,
    );
  });
});

describe('Compliance Release Gate — PR 4 Item 12 (teen quiet hours, Layer 1 always-on, region Gemini gate)', () => {
  it('6. Teen quiet hours suppress local notifications 22:00-07:00 only for 13-17', () => {
    const night = new Date(2026, 11, 8, 23, 30);
    const day = new Date(2026, 11, 8, 12, 0);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: night }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '16_17', now: night }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: day }), false);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '18_plus', now: night }), false);
    assert.equal(isWithinQuietHours(night), true);
    assert.equal(isWithinQuietHours(day), false);
  });

  it('7. Layer 1 deterministic filter stays authoritative: teen body metrics and contact info always blocked', () => {
    // No AI provider, no consent, no config can weaken Layer 1.
    assert.equal(checkNormalizedContentSafety('I weigh 45 kg now', { isTeenSegment: true }).allowed, false);
    assert.equal(checkNormalizedContentSafety('DM me at jordan@example.com', { isTeenSegment: false }).allowed, false);
    assert.equal(checkNormalizedContentSafety('https://example.com/look', { isTeenSegment: false }).allowed, false);
    assert.equal(checkNormalizedContentSafety('Hit my focus goal today, 25 minutes!', { isTeenSegment: true }).allowed, true);
  });

  it('8. Region gate hides Gemini where it is not allowed (EEA/UK/CH fail closed)', () => {
    const de = evaluateRegionStatus('DE', {});
    assert.equal(de.geminiAllowed, false);
    assert.equal(de.restricted, true);
    const us = evaluateRegionStatus('US', {});
    assert.equal(us.geminiAllowed, true);
    assert.equal(us.restricted, false);
  });
});
