import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { APP_CONFIG } from '../../config/appConfig';
import { LEGAL_POLICY_CATALOG } from '../../domain/legalConsent';
import { LegalPolicyDetailPage } from '../pages/LegalPolicyPages';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

describe('legalPolicyAccess — public routes, navigation, footer, onboarding, settings, registration & kill switch', () => {
  it('src/App.tsx registers standalone /legal and /legal/:slug routes outside AppShell and wraps with LegalConsentProvider', () => {
    const appSource = readRepoFile('src/App.tsx');

    assert.match(appSource, /<LegalConsentProvider>/);
    assert.match(appSource, /<Route\s+path="\/legal"\s+element=\{<PolicyCenterPage\s*\/>\}\s*\/>/);
    assert.match(appSource, /<Route\s+path="\/legal\/:slug"\s+element=\{<LegalPolicyDetailPage\s*\/>\}\s*\/>/);

    const legalRouteIndex = appSource.indexOf('path="/legal"');
    const legalSlugRouteIndex = appSource.indexOf('path="/legal/:slug"');
    const appShellRouteIndex = appSource.indexOf('element={<AppShell />}');

    assert.ok(legalRouteIndex !== -1 && legalSlugRouteIndex !== -1 && appShellRouteIndex !== -1);
    assert.ok(
      legalRouteIndex < appShellRouteIndex && legalSlugRouteIndex < appShellRouteIndex,
      '/legal and /legal/:slug must be registered as standalone routes outside AppShell',
    );
  });

  it('src/presentation/layout/AppShell.tsx includes /legal in Workspace nav and mounts LegalFooter and LegalAcceptanceGate', () => {
    const appShellSource = readRepoFile('src/presentation/layout/AppShell.tsx');

    assert.match(appShellSource, /to:\s*'\/legal'/);
    assert.match(appShellSource, /<LegalFooter\b/);
    assert.match(appShellSource, /<LegalAcceptanceGate\b/);
  });

  it('src/presentation/components/LegalFooter.tsx renders links to /legal, all 6 policy routes, and /settings#privacy-consent', () => {
    const footerSource = readRepoFile('src/presentation/components/LegalFooter.tsx');

    assert.match(footerSource, /to="\/legal"/);
    assert.match(footerSource, /LEGAL_POLICY_CATALOG\.map\(/);
    assert.match(footerSource, /to=\{policy\.route\}/);
    assert.match(footerSource, /to="\/settings#privacy-consent"/);
    assert.equal(LEGAL_POLICY_CATALOG.length, 6);
  });

  it('src/presentation/pages/OnboardingPages.tsx renders unchecked welcome-terms-checkbox and LegalFooter', () => {
    const onboardingSource = readRepoFile('src/presentation/pages/OnboardingPages.tsx');

    assert.match(onboardingSource, /const\s+\[termsChecked,\s*setTermsChecked\]\s*=\s*useState\(false\)/);
    assert.match(onboardingSource, /data-testid="welcome-terms-checkbox"/);
    assert.match(onboardingSource, /<LegalFooter\b/);
  });

  it('src/presentation/pages/WorkspacePages.tsx mounts ConsentManagementSection in SettingsPage and links to /legal in PrivacyPage', () => {
    const workspaceSource = readRepoFile('src/presentation/pages/WorkspacePages.tsx');

    const settingsStart = workspaceSource.indexOf('export const SettingsPage');
    const privacyStart = workspaceSource.indexOf('export const PrivacyPage');
    assert.ok(settingsStart !== -1 && privacyStart !== -1);

    const settingsSlice = workspaceSource.slice(settingsStart, privacyStart);
    const privacySlice = workspaceSource.slice(privacyStart);

    assert.match(settingsSlice, /<ConsentManagementSection\s*\/>/);
    assert.match(privacySlice, /<Link\s+to="\/legal">/);
    for (const policy of LEGAL_POLICY_CATALOG) {
      assert.ok(
        privacySlice.includes(`to="${policy.route}"`),
        `PrivacyPage should link to ${policy.route}`,
      );
    }
  });

  it('src/presentation/components/ProfilePremiumSection.tsx renders unchecked register-terms-checkbox and forwards termsAcceptance', () => {
    const profilePremiumSource = readRepoFile('src/presentation/components/ProfilePremiumSection.tsx');

    assert.match(
      profilePremiumSource,
      /const\s+\[registerTermsAccepted,\s*setRegisterTermsAccepted\]\s*=\s*useState\(false\)/,
    );
    assert.match(profilePremiumSource, /data-testid="register-terms-checkbox"/);
    assert.match(profilePremiumSource, /termsAcceptance:\s*\{/);
  });

  it('keeps global ad kill switch disabled in appConfig.ts and zero ad scripts in index.html', () => {
    assert.equal(APP_CONFIG.ads.enabled, false);

    const appConfigSource = readRepoFile('src/config/appConfig.ts');
    assert.match(appConfigSource, /ads:\s*\{\s*enabled:\s*false\b/);

    const indexHtml = readRepoFile('index.html');
    assert.equal(indexHtml.includes('adsbygoogle.js'), false);
    assert.equal(indexHtml.includes('pagead2.googlesyndication.com'), false);
  });

  it('does not render Operator Review Items Pending Before Public Launch on the Terms of Service page', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/legal/terms'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/legal/:slug',
            element: React.createElement(LegalPolicyDetailPage),
          }),
        ),
      ),
    );

    assert.ok(html.includes('Terms of Service'));
    assert.equal(html.includes('Operator Review Items Pending Before Public Launch'), false);
    assert.equal(
      html.includes('The following operator-specific details are not yet finalized in this pre-launch build'),
      false,
    );
  });
});
