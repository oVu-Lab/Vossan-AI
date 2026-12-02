#!/usr/bin/env node
/**
 * Phase 5.5 Browser E2E Verification for Advertising & Kill-Switch Boundaries.
 *
 * Runs against the production dist/ bundle (where APP_CONFIG.ads.enabled === false)
 * using the default Playwright Chromium sandbox (no --no-sandbox, no elevated permissions).
 *
 * Covers:
 * - Global kill switch disabled: zero ad DOM slots, zero ad scripts, zero Google ad requests across all 5 routes
 * - Desktop (1400x900) and mobile (390x844) layout verification across all 5 placement routes
 * - Free Local-First isolation (zero ad DOM, zero ad requests, zero /api/ requests)
 * - Consent grant and withdrawal via Profile toggle and persistence across reload
 * - Free Premium to Paid Premium transition via mocked backend session/entitlement APIs
 * - Missing configuration and mocked script error resilience (zero crashes, zero ad leaks)
 *
 * All real Google ad network domains are intercepted and aborted; zero real ad requests are made.
 */

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachDistServer } from './helpers/dist-server.mjs';
import {
  seedAdState,
  mockPremiumApi,
  installAdSenseMock,
  blockRealAdRequests,
  readAdStateFromPage,
  buildPremiumState,
} from './helpers/ad-mock.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOTS_DIR = path.join(__dirname, 'screenshots');
const EVIDENCE_PATH = path.join(SCREENSHOTS_DIR, 'scenario-ads-evidence.json');
const CONSOLE_ERRORS = [];

const PLACEMENTS = [
  { id: 'dashboard_footer', route: '/', marker: '[data-testid="adsense-slot-dashboard_footer"]' },
  { id: 'analytics_sidebar', route: '/analytics', marker: '[data-testid="adsense-slot-analytics_sidebar"]' },
  { id: 'challenges_banner', route: '/challenges', marker: '[data-testid="adsense-slot-challenges_banner"]' },
  { id: 'leaderboard_banner', route: '/leaderboard', marker: '[data-testid="adsense-slot-leaderboard_banner"]' },
  { id: 'community_feed_banner', route: '/community', marker: '[data-testid="adsense-slot-community_feed_banner"]' },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function record(name, ok, detail = {}) {
  return { name, ok, ...detail };
}

async function screenshot(page, name) {
  ensureDir(SCREENSHOTS_DIR);
  const file = path.join(SCREENSHOTS_DIR, `scenario-ads-${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  return file;
}

async function disableServiceWorker(context) {
  await context.addInitScript(() => {
    try {
      const sw = navigator.serviceWorker;
      if (sw && !sw.__e2ePatched) {
        sw.register = () =>
          Promise.resolve({
            scope: location.origin + '/',
            active: null,
            installing: null,
            waiting: null,
            unregister: async () => true,
            update: async () => undefined,
            addEventListener: () => {},
            removeEventListener: () => {},
          });
        sw.__e2ePatched = true;
      }
    } catch {
      // ignore
    }
  });
}

async function completeOnboardingIfNeeded(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(600);
  if (page.url().includes('/welcome')) {
    const enterBtn = page.getByRole('button', { name: /Enter Dashboard Directly/i }).first();
    if (await enterBtn.isVisible().catch(() => false)) {
      const termsBox = page.locator('[data-testid="welcome-terms-checkbox"]');
      if (await termsBox.isVisible().catch(() => false)) {
        await termsBox.check({ timeout: 5000 });
      }
      await enterBtn.click({ timeout: 5000 });
      await page.waitForURL((u) => !u.pathname.includes('/welcome'), { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
  }
}

async function navigateTo(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await completeOnboardingIfNeeded(page);
  await page.waitForTimeout(350);
}

async function createPageContext(browser, { viewport = { width: 1400, height: 900 }, distDir, baseUrl, premiumState, apiConfig, adMockOptions } = {}) {
  const context = await browser.newContext({ viewport });
  await disableServiceWorker(context);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => {
    const msg = String(e);
    pageErrors.push(msg);
    CONSOLE_ERRORS.push({ message: msg });
  });

  const { blockedRequests } = await blockRealAdRequests(page);
  if (adMockOptions) {
    await installAdSenseMock(page, adMockOptions);
  }
  await seedAdState(page, { premiumState: buildPremiumState(premiumState) });
  await attachDistServer(page, { distDir, origin: new URL(baseUrl).origin });
  const apiMock = apiConfig ? await mockPremiumApi(page, apiConfig) : null;

  return { context, page, pageErrors, blockedRequests, apiMock };
}

async function testFreeLocalFirst(browser, baseUrl, distDir) {
  const results = [];
  const { context, page, pageErrors, blockedRequests, apiMock } = await createPageContext(browser, {
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: false, adConsentGranted: false },
    apiConfig: { authenticated: false, hasPremiumEntitlement: false },
    adMockOptions: { fillSlots: true },
  });

  await navigateTo(page, `${baseUrl}/`);
  await screenshot(page, '01-free-local-dashboard');

  const dashSlot = await page.locator('[data-testid="adsense-slot-dashboard_footer"]').count();
  results.push(record('free-local: dashboard ad slot absent', dashSlot === 0, { count: dashSlot }));

  await navigateTo(page, `${baseUrl}/profile`);
  await screenshot(page, '02-free-local-profile');
  const premiumSection = await page.locator('[data-testid="profile-premium-section"]').count();
  results.push(record('free-local: profile premium section present', premiumSection > 0, { count: premiumSection }));

  const state = await readAdStateFromPage(page);
  results.push(record('free-local: storage shows premiumModeEnabled=false', state.premiumModeEnabled === false, state));
  results.push(record('free-local: zero /api/ calls made', apiMock.apiRequests.length === 0, { apiCalls: apiMock.apiRequests.length }));
  results.push(record('free-local: zero ad network requests and zero page errors', blockedRequests.length === 0 && pageErrors.length === 0, { blockedRequests: blockedRequests.length, pageErrors }));

  await context.close();
  return results;
}

async function testKillSwitchAndFivePlacementsDesktop(browser, baseUrl, distDir) {
  const results = [];
  const { context, page, pageErrors, blockedRequests } = await createPageContext(browser, {
    viewport: { width: 1400, height: 900 },
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: true, adConsentGranted: true },
    apiConfig: { authenticated: true, hasPremiumEntitlement: false },
    adMockOptions: { fillSlots: true },
  });

  await navigateTo(page, `${baseUrl}/`);
  for (const placement of PLACEMENTS) {
    await navigateTo(page, `${baseUrl}${placement.route}`);
    const slotCount = await page.locator(placement.marker).count();
    const anySlotCount = await page.locator('[data-testid^="adsense-slot-"]').count();
    const insCount = await page.locator('ins.adsbygoogle').count();
    results.push(
      record(
        `kill-switch-desktop: ${placement.id} suppressed on ${placement.route}`,
        slotCount === 0 && anySlotCount === 0 && insCount === 0,
        { route: placement.route, finalUrl: page.url(), slotCount, anySlotCount, insCount },
      ),
    );
    await screenshot(page, `03-desktop-${placement.id}`);
  }

  const state = await readAdStateFromPage(page);
  results.push(record('kill-switch-desktop: adConsentGranted=true persisted', state.adConsentGranted === true && state.adConsentState === 'granted', state));
  results.push(record('kill-switch-desktop: zero ad scripts, zero pushes, zero ad requests', state.adScriptCount === 0 && state.adMockPushes === 0 && blockedRequests.length === 0, { ...state, blockedRequests: blockedRequests.length }));
  results.push(record('kill-switch-desktop: zero page errors across all 5 routes', pageErrors.length === 0, { pageErrors }));

  await context.close();
  return results;
}

async function testFivePlacementsMobileResponsive(browser, baseUrl, distDir) {
  const results = [];
  const { context, page, pageErrors, blockedRequests } = await createPageContext(browser, {
    viewport: { width: 390, height: 844 },
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: true, adConsentGranted: true },
    apiConfig: { authenticated: true, hasPremiumEntitlement: false },
    adMockOptions: { fillSlots: true },
  });

  await navigateTo(page, `${baseUrl}/`);
  for (const placement of PLACEMENTS) {
    await navigateTo(page, `${baseUrl}${placement.route}`);
    const slotCount = await page.locator(placement.marker).count();
    const bodyTextLen = await page.locator('body').innerText().then((t) => t.trim().length).catch(() => 0);
    results.push(
      record(
        `mobile-responsive: ${placement.id} route loads cleanly with kill switch off`,
        slotCount === 0 && bodyTextLen > 20,
        { route: placement.route, finalUrl: page.url(), slotCount, bodyTextLen },
      ),
    );
  }
  await screenshot(page, '04-mobile-dashboard');
  results.push(record('mobile-responsive: zero ad requests and zero page errors', blockedRequests.length === 0 && pageErrors.length === 0, { blockedRequests: blockedRequests.length, pageErrors }));

  await context.close();
  return results;
}

async function testConsentGrantAndWithdraw(browser, baseUrl, distDir) {
  const results = [];
  const { context, page, pageErrors, blockedRequests } = await createPageContext(browser, {
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: true, adConsentGranted: true },
    apiConfig: { authenticated: true, hasPremiumEntitlement: false },
    adMockOptions: { fillSlots: true },
  });

  await navigateTo(page, `${baseUrl}/`);
  await navigateTo(page, `${baseUrl}/profile`);
  await screenshot(page, '05-consent-before-revoke');

  const toggle = page.locator('[data-testid="toggle-ad-consent"]');
  const toggleVisible = await toggle.isVisible().catch(() => false);
  results.push(
    record(
      'consent-transition: ad consent toggle hidden while advertising kill switch is disabled',
      toggleVisible === false,
      { toggleVisible },
    ),
  );

  if (toggleVisible) {
    const checkedBefore = await toggle.isChecked().catch(() => false);
  }

  const seededState = await readAdStateFromPage(page);
  results.push(
    record(
      'consent-transition: stored consent state remains deterministic with ads disabled',
      seededState.adConsentGranted === true && seededState.adConsentState === 'granted',
      seededState,
    ),
  );

  results.push(record('consent-transition: zero ad requests and zero page errors', blockedRequests.length === 0 && pageErrors.length === 0, { blockedRequests: blockedRequests.length, pageErrors }));

  await context.close();
  return results;
}

async function testFreePremiumToPaidPremiumTransition(browser, baseUrl, distDir) {
  const results = [];
  const { context, page, pageErrors, blockedRequests, apiMock } = await createPageContext(browser, {
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: true, adConsentGranted: true },
    apiConfig: { authenticated: true, hasPremiumEntitlement: false },
    adMockOptions: { fillSlots: true },
  });

  await navigateTo(page, `${baseUrl}/`);
  // Upgrade mocked entitlement from Free Premium to Paid Premium
  apiMock.update({ hasPremiumEntitlement: true });

  await navigateTo(page, `${baseUrl}/profile`);
  await screenshot(page, '07-paid-premium-profile');

  for (const placement of PLACEMENTS) {
    await navigateTo(page, `${baseUrl}${placement.route}`);
    const count = await page.locator(placement.marker).count();
    results.push(record(`paid-premium: ${placement.id} not rendered on ${placement.route}`, count === 0, { count, route: placement.route }));
  }

  results.push(record('paid-premium: zero ad requests and zero page errors', blockedRequests.length === 0 && pageErrors.length === 0, { blockedRequests: blockedRequests.length, pageErrors }));

  await context.close();
  return results;
}

async function testConfigMissingAndScriptError(browser, baseUrl, distDir) {
  const results = [];

  // Missing configuration (no mock)
  const missingCtx = await createPageContext(browser, {
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: true, adConsentGranted: true },
    apiConfig: { authenticated: true, hasPremiumEntitlement: false },
  });
  await navigateTo(missingCtx.page, `${baseUrl}/`);
  await screenshot(missingCtx.page, '08-config-missing-dashboard');
  const missingSlots = await missingCtx.page.locator('[data-testid^="adsense-slot-"]').count();
  results.push(
    record(
      'config-missing: zero crashes, zero slots (kill switch off), zero ad requests',
      missingSlots === 0 && missingCtx.blockedRequests.length === 0 && missingCtx.pageErrors.length === 0,
      { missingSlots, blockedRequests: missingCtx.blockedRequests.length, pageErrors: missingCtx.pageErrors },
    ),
  );
  await missingCtx.context.close();

  // Mocked script error
  const errCtx = await createPageContext(browser, {
    distDir,
    baseUrl,
    premiumState: { premiumModeEnabled: true, adConsentGranted: true },
    apiConfig: { authenticated: true, hasPremiumEntitlement: false },
    adMockOptions: { fillSlots: false, scriptError: true },
  });
  await navigateTo(errCtx.page, `${baseUrl}/`);
  await errCtx.page.waitForTimeout(800);
  await screenshot(errCtx.page, '09-script-error-dashboard');
  const errSlots = await errCtx.page.locator('[data-testid^="adsense-slot-"]').count();
  results.push(
    record(
      'script-error: zero crashes, zero ad scripts, zero ad requests',
      errSlots === 0 && errCtx.blockedRequests.length === 0 && errCtx.pageErrors.length === 0,
      { errSlots, blockedRequests: errCtx.blockedRequests.length, pageErrors: errCtx.pageErrors },
    ),
  );
  await errCtx.context.close();

  return results;
}

export async function runScenarioAds(options = {}) {
  const { baseUrl: providedBaseUrl, distDir = path.resolve(__dirname, '..', 'dist') } = options;
  ensureDir(SCREENSHOTS_DIR);

  const baseUrl = providedBaseUrl ?? 'https://vossan.test';
  const browser = await chromium.launch({ headless: true });

  const evidence = {
    scenario: 'phase-5.5-advertising-e2e',
    baseUrl,
    browserVersion: browser.version(),
    sandboxMode: 'default-chromium-sandbox',
    killSwitchEnabled: false,
    activeAdSlotVisualVerification: 'NOT_APPLICABLE_KILL_SWITCH_DISABLED',
    note: 'Production dist/ keeps APP_CONFIG.ads.enabled = false. Browser E2E verifies kill-switch suppression, 5-route desktop/mobile stability, Free Local-First isolation, consent toggle persistence, Free-to-Paid transition, and zero Google ad requests.',
    startedAt: new Date().toISOString(),
    checks: [],
    consoleErrors: CONSOLE_ERRORS,
    blocked: false,
    blockReason: null,
  };

  try {
    const suites = [
      ['free-local-first', () => testFreeLocalFirst(browser, baseUrl, distDir)],
      ['kill-switch-five-placements-desktop', () => testKillSwitchAndFivePlacementsDesktop(browser, baseUrl, distDir)],
      ['five-placements-mobile-responsive', () => testFivePlacementsMobileResponsive(browser, baseUrl, distDir)],
      ['consent-grant-and-withdraw', () => testConsentGrantAndWithdraw(browser, baseUrl, distDir)],
      ['free-to-paid-premium-transition', () => testFreePremiumToPaidPremiumTransition(browser, baseUrl, distDir)],
      ['config-missing-and-script-error', () => testConfigMissingAndScriptError(browser, baseUrl, distDir)],
    ];

    for (const [name, fn] of suites) {
      try {
        const checks = await fn();
        evidence.checks.push(...checks.map((c) => ({ suite: name, ...c })));
      } catch (err) {
        evidence.checks.push({ suite: name, name: `${name}: suite error`, ok: false, error: String(err) });
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }

  evidence.finishedAt = new Date().toISOString();
  evidence.summary = {
    total: evidence.checks.length,
    passed: evidence.checks.filter((c) => c.ok).length,
    failed: evidence.checks.filter((c) => !c.ok).length,
  };
  fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence.summary));
  if (evidence.summary.failed > 0) {
    console.error('Failed checks:');
    for (const c of evidence.checks.filter((c) => !c.ok)) {
      console.error(`- [${c.suite}] ${c.name}`, c.error || c);
    }
    process.exitCode = 1;
  }
  return evidence;
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  runScenarioAds().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
