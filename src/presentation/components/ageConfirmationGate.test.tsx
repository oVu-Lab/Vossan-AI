import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { APP_CONFIG } from '../../config/appConfig';
import {
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
} from '../../domain/eligibility';
import {
  PlatformEligibilityGateView,
  PlatformEligibilitySelector,
} from './AgeConfirmationGate';

describe('PlatformEligibilityGate UI Invariants', () => {
  it('renders data-minimizing region & age-band selector with zero date-of-birth inputs', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PlatformEligibilitySelector, {
          jurisdictionCode: 'US',
          ageBand: '13_to_15',
          onJurisdictionChange: () => {},
          onAgeBandChange: () => {},
        }),
      ),
    );

    assert.ok(html.includes(`Policy v${PLATFORM_ELIGIBILITY_POLICY_VERSION}`));
    assert.ok(html.includes('eligibility-jurisdiction-select'));
    assert.ok(html.includes('age-band-13_to_15'));
    assert.ok(html.includes('Local Workspace &amp; Optional Cloud Features Available'));
    // Zero date-of-birth inputs
    assert.equal(html.includes('type="date"'), false);
    assert.equal(/date of birth/i.test(html.replace(/never asks for your date of birth/i, '')), false);
    // Zero internal workflow labels
    assert.equal(/Pending Operator Approval|Pre-Launch|prelaunch|Awaiting Review|Operator Review/i.test(html), false);
  });

  it('honestly restricts cloud/AI for under-threshold users without treating a checkbox as verified parental consent', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PlatformEligibilitySelector, {
          jurisdictionCode: 'US',
          ageBand: 'under_13',
          onJurisdictionChange: () => {},
          onAgeBandChange: () => {},
        }),
      ),
    );

    assert.ok(html.includes('Local-Only Mode Available'));
    assert.ok(html.includes('Guardian Consent Required'));
    assert.ok(html.includes('Self-declaration is not verified age assurance or verified parental consent'));
  });

  it('shows local-only fallback notice for unmapped jurisdictions (OTHER)', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PlatformEligibilitySelector, {
          jurisdictionCode: 'OTHER',
          ageBand: '18_plus',
          onJurisdictionChange: () => {},
          onAgeBandChange: () => {},
        }),
      ),
    );

    assert.ok(html.includes('Region Rules Not Yet Mapped'));
    assert.ok(html.includes('local-first browser workspace stays available'));
  });

  it('PlatformEligibilityGateView shows policy renewal copy and legacy 18+ migration guidance', () => {
    const migrationHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PlatformEligibilityGateView, {
          existingPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION - 1,
          legacyAgeConsent: {
            confirmed18Plus: true,
            policyVersion: 1,
            acceptedAt: '2026-01-01T00:00:00.000Z',
          },
          jurisdictionCode: '',
          ageBand: '',
          onJurisdictionChange: () => {},
          onAgeBandChange: () => {},
          onSubmit: () => {},
        }),
      ),
    );

    assert.ok(migrationHtml.includes('Confirm Your Country or Region'));
    assert.ok(migrationHtml.includes('Your previous 18+ confirmation is preserved'));
    assert.ok(migrationHtml.includes('disabled=""'));
    assert.equal(/Pending Operator Approval|Pre-Launch|prelaunch|Awaiting Review|Operator Review/i.test(migrationHtml), false);

    const renewalHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PlatformEligibilityGateView, {
          existingPolicyVersion: PLATFORM_ELIGIBILITY_POLICY_VERSION - 1,
          jurisdictionCode: '',
          ageBand: '',
          onJurisdictionChange: () => {},
          onAgeBandChange: () => {},
          onSubmit: () => {},
        }),
      ),
    );
    assert.ok(renewalHtml.includes('Updated Regional Eligibility Policy'));
  });


  it('keeps APP_CONFIG.ads.enabled strictly false', () => {
    assert.equal(APP_CONFIG.ads.enabled, false);
  });
});
