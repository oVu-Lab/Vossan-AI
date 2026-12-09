import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  isAdSuppressedForAgeBandAndRoute,
  isTeenAgeBand,
  TEEN_AD_SUPPRESSED_PLACEMENTS,
  TEEN_AD_SUPPRESSED_ROUTE_PREFIXES,
} from '../../domain/adContracts';
import {
  AI_NON_ADVICE_NOTICE,
  createProviderEligibilityDeclaration,
  CUSTOM_PROVIDER_CONFIRMATION_CHECKBOX_TEXT,
  evaluateProviderEligibility,
} from '../../domain/eligibility';
import { LEGAL_POLICY_CATALOG } from '../../domain/legalConsent';
import { LegalPolicyDetailPage, PolicyCenterPage } from '../pages/LegalPolicyPages';

function collectUserFacingFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectUserFacingFiles(full));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(full);
    }
  }
  return results;
}

describe('Launch Copy Consistency, Teen Ads, Teen Custom AI & Legal Hub', () => {
  it('1. Teen ads are suppressed on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing routes only', () => {
    assert.equal(isTeenAgeBand('13_15'), true);
    assert.equal(isTeenAgeBand('16_17'), true);
    assert.equal(isTeenAgeBand('18_plus'), false);
    assert.equal(isTeenAgeBand(null), false);

    assert.ok(TEEN_AD_SUPPRESSED_ROUTE_PREFIXES.includes('/community'));
    assert.ok(TEEN_AD_SUPPRESSED_ROUTE_PREFIXES.includes('/workouts'));
    assert.ok(TEEN_AD_SUPPRESSED_ROUTE_PREFIXES.includes('/nutrition'));
    assert.ok(TEEN_AD_SUPPRESSED_ROUTE_PREFIXES.includes('/breathing'));
    assert.ok(TEEN_AD_SUPPRESSED_PLACEMENTS.includes('community_feed_banner'));

    const suppressedRoutes = ['/community', '/community/post/123', '/workouts', '/nutrition', '/breathing', '/wellness'];
    for (const band of ['13_15', '16_17'] as const) {
      for (const pathname of suppressedRoutes) {
        assert.equal(
          isAdSuppressedForAgeBandAndRoute({ ageBand: band, placementId: 'dashboard_footer', pathname }),
          true,
          `Expected ads suppressed for ${band} on ${pathname}`,
        );
      }
      assert.equal(
        isAdSuppressedForAgeBandAndRoute({ ageBand: band, placementId: 'community_feed_banner', pathname: '/dashboard' }),
        true,
        `Expected community_feed_banner suppressed for ${band}`,
      );
      assert.equal(
        isAdSuppressedForAgeBandAndRoute({ ageBand: band, placementId: 'dashboard_footer', pathname: '/dashboard' }),
        false,
        `Expected non-suppressed route /dashboard allowed for ${band}`,
      );
      assert.equal(
        isAdSuppressedForAgeBandAndRoute({ ageBand: band, placementId: 'analytics_sidebar', pathname: '/analytics' }),
        false,
        `Expected non-suppressed route /analytics allowed for ${band}`,
      );
    }

    assert.equal(
      isAdSuppressedForAgeBandAndRoute({ ageBand: '18_plus', placementId: 'dashboard_footer', pathname: '/workouts' }),
      false,
    );
  });

  it('2. Custom HTTPS provider allows 13–17 after confirmation checkbox while Gemini stays 18+', () => {
    assert.match(CUSTOM_PROVIDER_CONFIRMATION_CHECKBOX_TEXT, /minimum age and terms of use/i);
    assert.match(AI_NON_ADVICE_NOTICE, /not medical, mental health, or dietary advice/i);

    const withoutConfirm = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.mistral.ai',
    });
    assert.equal(withoutConfirm.allowed, false);
    assert.equal(withoutConfirm.primaryErrorCode, 'PROVIDER_POLICY_UNKNOWN');

    const teenDeclaration = createProviderEligibilityDeclaration({
      providerKey: 'custom:api.mistral.ai',
      providerHost: 'api.mistral.ai',
      providerLabel: 'Mistral',
      providerMinimumAgeKnown: true,
      providerMinimumAge: 13,
      userRegionRestrictedByProvider: false,
      declaredAtIso: '2026-12-08T12:00:00.000Z',
    });
    assert.ok(teenDeclaration.declaredAtIso.length > 0);
    assert.equal(teenDeclaration.providerHost, 'api.mistral.ai');

    const withConfirm = evaluateProviderEligibility({
      providerId: 'custom',
      providerKey: 'custom:api.mistral.ai',
      declaration: teenDeclaration,
    });
    assert.equal(withConfirm.allowed, true);
    assert.equal(withConfirm.primaryErrorCode, null);

    const geminiUnder18 = evaluateProviderEligibility({
      providerId: 'gemini',
      declaration: createProviderEligibilityDeclaration({
        providerKey: 'gemini',
        providerHost: 'generativelanguage.googleapis.com',
        providerLabel: 'Google Gemini',
        providerMinimumAgeKnown: true,
        providerMinimumAge: 16,
        userRegionRestrictedByProvider: false,
        declaredAtIso: '2026-12-08T12:00:00.000Z',
      }),
    });
    assert.equal(geminiUnder18.allowed, false);
  });

  it('3. Copy scan: zero matches in user-facing copy for removed legacy claims', () => {
    const forbidden = [
      'transitions automatically to non-personalized ads',
      'fail-closed until Vossan AI reviews',
      'adult Free Premium users',
      'supported server-side configurations',
    ];
    const files = collectUserFacingFiles(path.resolve(process.cwd(), 'src'));
    const hits: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const phrase of forbidden) {
        if (content.toLowerCase().includes(phrase.toLowerCase())) {
          hits.push(`${path.relative(process.cwd(), file)}: "${phrase}"`);
        }
      }
    }
    assert.deepEqual(hits, [], `Forbidden legacy copy found:\n${hits.join('\n')}`);
  });

  it('4. Legal hub renders "Last updated: December 2026" on every policy card', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/legal']}>
        <PolicyCenterPage />
      </MemoryRouter>,
    );
    const matches = html.match(/Last updated:\s*December 2026/g) ?? [];
    assert.equal(
      matches.length,
      LEGAL_POLICY_CATALOG.length,
      `Expected ${LEGAL_POLICY_CATALOG.length} policy cards with "Last updated: December 2026", found ${matches.length}`,
    );
  });

  it('5. Legal policies link to Cloudflare Workers AI Data Usage docs and omit "fail-closed until" in user-facing copy', () => {
    const cfDocsUrl = 'https://developers.cloudflare.com/workers-ai/platform/data-usage/';
    for (const slug of ['privacy', 'community-guidelines', 'third-party-services'] as const) {
      const html = renderToStaticMarkup(
        <MemoryRouter initialEntries={[`/legal/${slug}`]}>
          <Routes>
            <Route path="/legal/:slug" element={<LegalPolicyDetailPage />} />
          </Routes>
        </MemoryRouter>,
      );
      assert.ok(
        html.includes(`href="${cfDocsUrl}"`),
        `Expected /legal/${slug} to render a clickable link to ${cfDocsUrl}`,
      );
    }

    for (const policy of LEGAL_POLICY_CATALOG) {
      const combined = [
        policy.title,
        policy.summary,
        ...policy.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]),
      ].join(' ');
      assert.doesNotMatch(
        combined,
        /fail-closed until/i,
        `Policy "${policy.slug}" must not contain user-facing "fail-closed until" copy`,
      );
    }
  });
});
