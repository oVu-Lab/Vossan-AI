#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { resolveChromiumExecutable } from './run-browser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const DIST = path.join(REPO, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function startDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME[ext] || 'application/octet-stream';
      const headers = { 'Content-Type': mime };
      if (urlPath === '/sw.js') {
        headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
      }
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, origin: `http://localhost:${addr.port}` });
    });
  });
}

async function seedEligibleWorkspace(page) {
  await page.evaluate(async () => {
    // Wait for MeridianLocalDB to initialize, then mark onboarding + eligibility so all app routes are testable
    const openDb = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('MeridianLocalDB');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await openDb();
    const tx = db.transaction(['profile', 'preferences', 'habits'], 'readwrite');
    const profileStore = tx.objectStore('profile');
    const prefStore = tx.objectStore('preferences');
    const habitStore = tx.objectStore('habits');

    const getReq = (store, key) =>
      new Promise((resolve) => {
        const r = store.get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(null);
      });

    const profile = (await getReq(profileStore, 'primary')) || {
      id: 'primary',
      displayName: 'PWA Tester',
      bio: 'Testing PWA',
      focusAreas: ['Focus'],
      onboardingCompleted: true,
      xp: 0,
      streakShields: 2,
      equippedBadgeId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    profile.onboardingCompleted = true;
    profileStore.put(profile);

    const prefs = (await getReq(prefStore, 'primary')) || { id: 'primary' };
    if (!prefs.platformEligibility) {
      prefs.platformEligibility = {
        declaredJurisdictionCode: 'US',
        declaredCountryCode: 'US',
        declaredRegionCode: null,
        jurisdictionSource: 'user_declared',
        ageBand: '18_plus',
        declarationConfirmed: true,
        policyVersion: 2,
        jurisdictionRuleVersion: 1,
        declaredAtIso: new Date().toISOString(),
      };
      prefStore.put(prefs);
    }

    habitStore.put({
      id: 'pwa-verify-habit-1',
      name: 'Morning Mobility',
      category: 'Health',
      frequency: 'daily',
      targetValue: 1,
      unit: 'session',
      color: '#22D3EE',
      startDate: '2026-01-01',
      archived: false,
      paused: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
}

async function main() {
  const { server, origin } = await startDistServer(DIST);
  const resolvedBrowser = resolveChromiumExecutable();
  const browser = await chromium.launch({
    executablePath: resolvedBrowser.executablePath,
    headless: true,
    args: ['--no-sandbox'],
  });

  const report = {
    origin,
    browserVersion: browser.version(),
    manifest: null,
    serviceWorker: null,
    offline: null,
    caches: [],
    apiRequestsObserved: [],
    viewports: [],
    pageErrors: [],
  };

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'allow',
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => report.pageErrors.push(String(err)));
    context.on('request', (req) => {
      try {
        const u = new URL(req.url());
        if (u.origin === origin && u.pathname.startsWith('/api/')) {
          report.apiRequestsObserved.push(u.pathname);
        }
      } catch {
        // ignore
      }
    });

    // 1. Load app and verify Manifest + Icons
    await page.goto(origin, { waitUntil: 'networkidle', timeout: 30_000 });
    const manifestRes = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      const href = link?.getAttribute('href') || '/manifest.webmanifest';
      const resp = await fetch(href);
      const json = await resp.json();
      const iconChecks = [];
      for (const icon of json.icons || []) {
        const ir = await fetch(icon.src);
        iconChecks.push({ src: icon.src, status: ir.status, sizes: icon.sizes, purpose: icon.purpose });
      }
      return { href, status: resp.status, name: json.name, display: json.display, shortcuts: (json.shortcuts || []).length, iconChecks };
    });
    report.manifest = manifestRes;

    // 2. Verify real Service Worker registration & activation
    const swInfo = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.ready;
      return {
        supported: true,
        scope: reg.scope,
        activeState: reg.active?.state || null,
        scriptURL: reg.active?.scriptURL || null,
      };
    });
    report.serviceWorker = swInfo;

    // Enter workspace via real UI on /welcome (check terms, click Enter Dashboard Directly)
    const enterBtn = page.locator('[data-testid="welcome-skip-dashboard"]');
    if (await enterBtn.isVisible().catch(() => false)) {
      const termsBox = page.locator('[data-testid="welcome-terms-checkbox"]');
      if (await termsBox.isVisible().catch(() => false)) {
        await termsBox.check();
      }
      await enterBtn.click();
      await page.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });
      await page.waitForTimeout(400);
    }
    // Seed a habit record to verify IndexedDB persistence across offline reload
    await seedEligibleWorkspace(page);
    await page.goto(`${origin}/`, { waitUntil: 'networkidle', timeout: 30_000 });

    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    report.serviceWorker.controlledAfterReload = controlled;
    report.caches = await page.evaluate(async () => (typeof caches !== 'undefined' ? caches.keys() : []));

    // 3. Test real Offline startup & navigation via Service Worker
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForSelector('[data-testid="pwa-offline-banner"]', { timeout: 10_000 });
    const offlineBannerText = await page.locator('[data-testid="pwa-offline-banner"]').innerText();
    const idbHabitSurvived = await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open('MeridianLocalDB');
        req.onsuccess = () => resolve(req.result);
      });
      const count = await new Promise((resolve) => {
        const tx = db.transaction('habits', 'readonly');
        const r = tx.objectStore('habits').get('pwa-verify-habit-1');
        r.onsuccess = () => resolve(Boolean(r.result));
      });
      db.close();
      return count;
    });

    // Navigate to /settings and /calendar while offline
    await page.goto(`${origin}/settings`, { waitUntil: 'domcontentloaded', timeout: 15_000 });
    const settingsOfflineHeading = await page.locator('h1').first().innerText();
    await page.goto(`${origin}/calendar`, { waitUntil: 'domcontentloaded', timeout: 15_000 });
    const calendarOfflineHeading = await page.locator('h1').first().innerText();

    report.offline = {
      reloadedOffline: true,
      offlineBannerText,
      idbHabitSurvived,
      settingsOfflineHeading,
      calendarOfflineHeading,
    };

    await context.setOffline(false);

    // 4. Responsive overflow audit across all required viewport profiles
    const viewports = [
      { label: 'mobile-320', width: 320, height: 568 },
      { label: 'android-360', width: 360, height: 800 },
      { label: 'iphone-se-375', width: 375, height: 667 },
      { label: 'iphone-390', width: 390, height: 844 },
      { label: 'iphone-max-430', width: 430, height: 932 },
      { label: 'tablet-768', width: 768, height: 1024 },
      { label: 'desktop-1440', width: 1440, height: 900 },
    ];
    const routes = ['/', '/habits', '/calendar', '/coach', '/settings', '/profile', '/data'];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const routeResults = [];
      for (const route of routes) {
        await page.goto(`${origin}${route}`, { waitUntil: 'networkidle', timeout: 20_000 });
        await page.waitForTimeout(150);
        const metrics = await page.evaluate(() => ({
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        }));
        routeResults.push({ route, ...metrics });
      }
      report.viewports.push({
        label: vp.label,
        width: vp.width,
        height: vp.height,
        maxOverflowPx: Math.max(...routeResults.map((r) => r.overflowPx)),
        routes: routeResults,
      });
    }

    await context.close();
  } finally {
    await browser.close();
    server.close();
  }

  console.log(JSON.stringify(report, null, 2));

  const overflowFailures = report.viewports.filter((v) => v.maxOverflowPx > 1);
  if (
    !report.manifest ||
    report.manifest.status !== 200 ||
    !report.serviceWorker?.activeState ||
    !report.serviceWorker?.controlledAfterReload ||
    !report.offline?.idbHabitSurvived ||
    report.apiRequestsObserved.length > 0 ||
    report.pageErrors.length > 0 ||
    overflowFailures.length > 0
  ) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
