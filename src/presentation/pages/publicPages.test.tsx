import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { APP_CONFIG } from '../../config/appConfig';
import { OFFICIAL_CONTACT_EMAIL } from '../../domain/legalConsent';
import { LegalFooter } from '../components/LegalFooter';
import { AboutPage, ContactPage, PricingPage } from './PublicPages';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

const FORBIDDEN_INTERNAL_PHRASES = [
  'Pending Operator Approval',
  'Pre-Launch',
  'prelaunch',
  'Awaiting Review',
  'Operator Review',
  'preview_free',
  'entitlement_state',
  'Durable Object',
  'MERIDIAN_DB',
];

describe('Public Product Pages — About, Contact, Pricing & Zero-Backend Rendering', () => {
  it('renders /about standalone (zero DB/Worker providers) with honest independent AI interface identity', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/about']}>
        <AboutPage />
      </MemoryRouter>,
    );

    const plainText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    assert.match(plainText, /independent AI-powered interface/i);
    assert.match(plainText, /not an AI model provider/i);
    assert.match(plainText, /not Google, Gemini, or an official partner/i);
    assert.match(plainText, /IndexedDB/);
    assert.match(plainText, /MeridianLocalDB/);
    assert.match(plainText, /Separate Billing/i);
    assert.match(html, /vossan\.contact@gmail\.com/);
    assert.doesNotMatch(html, /privacy@vossan\.com|support@vossan\.com/i);
    for (const phrase of FORBIDDEN_INTERNAL_PHRASES) {
      assert.equal(html.includes(phrase), false, `/about must not contain "${phrase}"`);
    }
  });

  it('renders /contact standalone with official email vossan.contact@gmail.com, working mailto link, and zero fake forms', () => {
    assert.equal(OFFICIAL_CONTACT_EMAIL, 'vossan.contact@gmail.com');
    assert.equal(APP_CONFIG.contactEmail, 'vossan.contact@gmail.com');

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/contact']}>
        <ContactPage />
      </MemoryRouter>,
    );

    assert.match(html, /vossan\.contact@gmail\.com/);
    assert.match(html, /href="mailto:vossan\.contact@gmail\.com"/);
    assert.match(html, /General Inquiries/);
    assert.match(html, /Technical Support/);
    assert.match(html, /Product Feedback/);
    assert.match(html, /Privacy &amp; Data Requests/);
    // Must not build a fake contact submission form without a backend
    assert.equal(html.includes('<form'), false, '/contact must not render a fake <form>');
    assert.doesNotMatch(html, /privacy@vossan\.com|support@vossan\.com/i);
    for (const phrase of FORBIDDEN_INTERNAL_PHRASES) {
      assert.equal(html.includes(phrase), false, `/contact must not contain "${phrase}"`);
    }
  });

  it('renders /pricing standalone with three transparent tiers (Free, Free Premium, Paid Premium $0.99/mo)', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/pricing']}>
        <PricingPage />
      </MemoryRouter>,
    );

    assert.match(html, /Free Plan/);
    assert.match(html, /Free Premium/);
    assert.match(html, /Paid Premium/);
    assert.match(html, /\$0\.99\/mo/);
    assert.match(html, /non-personalized ads/i);
    assert.match(html, /Cancel anytime/i);
    assert.match(html, /IndexedDB/);
    assert.match(html, /completely separate from Vossan/i);
    assert.match(html, /age of majority applicable in your jurisdiction/i);
    assert.match(html, /not proof of age/i);
    assert.match(html, /end-to-end encryption/i);
    for (const phrase of FORBIDDEN_INTERNAL_PHRASES) {
      assert.equal(html.includes(phrase), false, `/pricing must not contain "${phrase}"`);
    }
  });

  it('wires /about, /contact, and /pricing as standalone public routes before AppShell and links them in LegalFooter', () => {
    const appSource = readRepoFile('src/App.tsx');
    const runtimeSource = readRepoFile('src/AppRuntime.tsx');
    const appShellIndex = runtimeSource.indexOf('element={<AppShell />}');
    assert.ok(appShellIndex !== -1);

    for (const route of ['/about', '/contact', '/pricing']) {
      const idx = runtimeSource.indexOf(`path="${route}"`);
      assert.ok(idx !== -1, `AppRuntime.tsx must retain ${route}`);
      assert.ok(idx < appShellIndex, `${route} must be registered outside AppShell`);
      assert.ok(appSource.includes(`pathname === '${route}'`), `App.tsx must select public ${route} without loading AppRuntime`);
    }

    const footerHtml = renderToStaticMarkup(
      <MemoryRouter>
        <LegalFooter />
      </MemoryRouter>,
    );
    assert.match(footerHtml, /href="\/about"/);
    assert.match(footerHtml, /href="\/pricing"/);
    assert.match(footerHtml, /href="\/contact"/);
    assert.match(footerHtml, /href="mailto:vossan\.contact@gmail\.com"/);
    assert.match(footerHtml, /href="\/legal"/);
    assert.match(footerHtml, /aria-label="Secondary site links"/);
    assert.ok(footerHtml.includes('min-h-[44px]'));
    // Mobile targets stay 44px; desktop (sm:) may relax to the 36px HUD minimum.
    assert.doesNotMatch(footerHtml, /(^|[\s"])min-h-\[36px\]/);
  });
});
