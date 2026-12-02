import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { APP_CONFIG } from '../../config/appConfig';
import { AGE_CONFIRMATION_CHECKBOX_TEXT, AGE_POLICY_VERSION } from '../../domain/permissions';
import { AgeConfirmationCheckbox, AgeConfirmationGateView } from './AgeConfirmationGate';

describe('AgeConfirmationGate UI & Configuration Invariants', () => {
  it('renders the exact mandatory 18+ confirmation checkbox text and defaults to unchecked', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(AgeConfirmationCheckbox, {
          checked: false,
          onChange: () => {},
        }),
      ),
    );
    assert.ok(html.includes(AGE_CONFIRMATION_CHECKBOX_TEXT));
    assert.ok(html.includes(`policy v${AGE_POLICY_VERSION}`));
    assert.ok(!html.includes('checked=""'));
  });

  it('AgeConfirmationGateView shows policy renewal copy when stored policyVersion is outdated', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(AgeConfirmationGateView, {
          existingPolicyVersion: AGE_POLICY_VERSION - 1,
          checked: false,
          onCheckedChange: () => {},
          onSubmit: () => {},
        }),
      ),
    );
    assert.ok(html.includes('Updated Policy &amp; Age Confirmation Required'));
    assert.ok(html.includes(AGE_CONFIRMATION_CHECKBOX_TEXT));
    assert.ok(html.includes('disabled=""'));
  });

  it('keeps APP_CONFIG.ads.enabled strictly false', () => {
    assert.equal(APP_CONFIG.ads.enabled, false);
  });
});
