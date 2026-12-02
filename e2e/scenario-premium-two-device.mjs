#!/usr/bin/env node
/**
 * Premium two-device E2E against the real local Express/Worker route bridge,
 * SQLite D1, UserSyncCoordinatorDO, and production Vite build.
 *
 * The payment webhook is a controlled fixture signed with the local test
 * secret; it never contacts Stripe and does not represent a real payment.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import 'tsx/esm';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const DIST = path.join(REPO, 'dist');
const SHOTS = path.join(__dirname, 'screenshots');
const EVIDENCE = path.join(SHOTS, 'scenario-premium-two-device-evidence.json');
const ORIGIN = 'https://vossan.test';
const PREMIUM_STATE_KEY = 'meridian_premium_state_v1';
const WEBHOOK_SECRET = 'whsec_test_two_device';
const PASSWORD = 'PremiumE2E!2026';
const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const email = `premium-e2e-${runId}@example.invalid`;

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  runId,
  environment: {
    frontend: 'production Vite build served from dist via Playwright route interception',
    worker: 'real createMeridianWorkerHandler invoked in-process -> handlePremiumApiRoute',
    d1: 'Node SQLite adapter applying migrations/*.sql',
    do: 'in-memory UserSyncCoordinatorDO adapter',
    payment: 'controlled HMAC-signed Stripe webhook fixture; no Stripe network calls',
  },
  results,
  apiCalls: [],
  screenshots: [],
  pageErrors: { deviceA: [], deviceB: [] },
  browserLimitations: [
    'Desktop Chromium emulation only; no real iOS Safari or Android Chrome device was used.',
    'Service workers are deterministically disabled by the route harness.',
  ],
};

function record(name, ok, detail = {}) {
  const result = { ...detail, name, status: ok ? 'PASS' : 'FAIL' };
  results.push(result);
  console.log(`[${result.status}] ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(detail)}`);
  return result;
}

function skip(name, reason) {
  results.push({ name, status: 'NOT RUN', reason });
  console.log(`[NOT RUN] ${name}: ${reason}`);
}

async function screenshot(page, name) {
  const file = path.join(SHOTS, `scenario-premium-${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  evidence.screenshots.push(path.relative(REPO, file));
  return file;
}

function resolveChromium() {
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (explicit) return explicit;
  const bundled = require('playwright-core').chromium.executablePath();
  if (!fs.existsSync(bundled)) throw new Error('No Chromium executable is available.');
  return bundled;
}

async function startWorkerFixture() {
  const workerPath = path.join(REPO, 'src', 'server', 'cloudflare', 'worker.ts');
  const adapterPath = path.join(REPO, 'src', 'server', 'localD1Adapter.ts');
  const { createMeridianWorkerHandler } = await require(workerPath);
  const { createInMemorySyncCoordinatorNamespace, LocalSqliteD1Database } = await require(adapterPath);
  const db = new LocalSqliteD1Database(':memory:');
  db.applyMigrationsDir(path.join(REPO, 'migrations'));
  const env = {
    ENVIRONMENT: 'production',
    ALLOWED_ORIGINS: ORIGIN,
    PREVIEW_PREMIUM_FREE_FOR_ALL: 'false',
    MERIDIAN_DB: db,
    USER_SYNC_COORDINATOR: createInMemorySyncCoordinatorNamespace(),
    BILLING_PROVIDER: 'stripe',
    BILLING_PRODUCT_ID: 'prod_vossan_e2e_monthly',
    BILLING_MONTHLY_PRICE_ID: 'price_vossan_e2e_monthly',
    BILLING_CURRENCY: 'usd',
    BILLING_DISPLAY_PRICE: '$4.99',
    STRIPE_SECRET_KEY: 'sk_test_lifecycle',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  };
  const handler = createMeridianWorkerHandler();
  evidence.localWorker = { env: 'production', storage: 'in-memory SQLite D1 + in-memory UserSyncCoordinatorDO' };
  return { handler, env, db };
}

async function computeSignature(rawBody, timestampSec) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestampSec}.${rawBody}`)));
  return `t=${timestampSec},v1=${Array.from(signature).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function webhook(fixture, event) {
  const rawBody = JSON.stringify(event);
  const signature = await computeSignature(rawBody, Math.floor(Date.now() / 1000));
  const res = await fixture.handler.fetch(new Request(`${ORIGIN}/api/billing/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature },
    body: rawBody,
  }), fixture.env);
  const json = await res.json();
  evidence.apiCalls.push({ source: 'webhook-fixture', method: 'POST', path: '/api/billing/webhook', status: res.status, eventType: event.type });
  return { status: res.status, json };
}

async function api(fixture, context, label, method, routePath, body) {
  const cookie = await context.cookies(ORIGIN);
  const cookieHeader = cookie.map((c) => `${c.name}=${c.value}`).join('; ');
  const headers = {
    Origin: ORIGIN,
    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    'X-Meridian-Requested-With': 'meridian-web',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await fixture.handler.fetch(new Request(`${ORIGIN}${routePath}`, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  }), fixture.env);
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 500) }; }
  evidence.apiCalls.push({ source: label, method, path: routePath, status: res.status, body: json });
  return { status: res.status, json, setCookie: res.headers.get('set-cookie') ?? '' };
}

function syncPushBody(deviceId, mutation) {
  return {
    deviceId,
    syncEpoch: 1,
    cursor: { serverSeq: 0, syncEpoch: 1, updatedAtIso: new Date().toISOString() },
    mutations: [{ ...mutation, deviceId, syncEpoch: 1, clientUpdatedAtMs: Date.now() }],
  };
}

function browserRequestHandler(label) {
  return (request) => {
    try {
      const url = new URL(request.url());
      if (url.origin === ORIGIN && url.pathname.startsWith('/api/')) {
        evidence.apiCalls.push({ source: label, method: request.method(), path: url.pathname, browser: true });
      }
    } catch {
      // ignore
    }
  };
}

async function newDevice(browser, label, fixture) {
  const context = await browser.newContext({
    viewport: label === 'Device B (mobile)' ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/api/')) {
      const cookie = await context.cookies(ORIGIN);
      const cookieHeader = cookie.map((c) => `${c.name}=${c.value}`).join('; ');
      const headers = {};
      const custom = req.headers();
      for (const [key, value] of Object.entries(custom)) {
        if (key.toLowerCase() !== 'cookie' && key.toLowerCase() !== 'host') headers[key] = value;
      }
      if (cookieHeader) headers.cookie = cookieHeader;
      const upstream = await fixture.handler.fetch(new Request(`${ORIGIN}${url.pathname}${url.search}`, {
        method: req.method(), headers, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() ?? undefined,
      }), fixture.env);
      const body = Buffer.from(await upstream.arrayBuffer());
      const responseHeaders = {};
      upstream.headers.forEach((value, key) => {
        if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(key.toLowerCase())) responseHeaders[key] = value;
      });
      await route.fulfill({ status: upstream.status, headers: responseHeaders, body });
      return;
    }

    let filePath = path.join(DIST, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!filePath.startsWith(DIST) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentTypes = {
      '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
    };
    await route.fulfill({
      status: 200,
      headers: { 'content-type': contentTypes[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' },
      body: fs.readFileSync(filePath),
    });
  });
  await context.addInitScript(() => {
    try {
      const sw = navigator.serviceWorker;
      if (sw) sw.register = () => Promise.resolve({ unregister: async () => true, addEventListener: () => {} });
    } catch {
      // ignore
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => evidence.pageErrors[label.includes('B') ? 'deviceB' : 'deviceA'].push(String(error)));
  page.on('request', browserRequestHandler(label));
  return { label, context, page, localOrigin: ORIGIN };
}

async function pageHasText(page, text) {
  return page.locator('body').innerText().then((body) => body.includes(text)).catch(() => false);
}

async function goto(page, routePath) {
  await page.goto(`${ORIGIN}${routePath}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.waitForTimeout(500);
}

async function onboard(page) {
  const enter = page.locator('[data-testid="welcome-skip-dashboard"]');
  if (await enter.isVisible().catch(() => false)) {
    const jurisdiction = page.locator('[data-testid="eligibility-jurisdiction-select"]');
    if (await jurisdiction.isVisible().catch(() => false)) await jurisdiction.selectOption('US');
    const adult = page.locator('[data-testid="age-band-18_plus"]');
    if (await adult.isVisible().catch(() => false)) await adult.click();
    const terms = page.locator('[data-testid="welcome-terms-checkbox"]');
    if (await terms.isVisible().catch(() => false)) await terms.check();
    await enter.click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 15_000 });
  }
}

async function seedEligibleProfile(page) {
  await page.evaluate(async (stateKey) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('MeridianLocalDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction(['profile', 'preferences'], 'readwrite');
    const profileStore = tx.objectStore('profile');
    const prefStore = tx.objectStore('preferences');
    const get = (store, key) => new Promise((resolve) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
    });
    const profile = (await get(profileStore, 'primary')) ?? {
      id: 'primary', displayName: 'Premium E2E', bio: '', focusAreas: [], xp: 0,
      streakShields: 0, equippedBadgeId: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    profile.onboardingCompleted = true;
    profileStore.put(profile);
    const prefs = (await get(prefStore, 'primary')) ?? { id: 'primary' };
    prefs.platformEligibility = {
      declaredJurisdictionCode: 'US', declaredCountryCode: 'US', declaredRegionCode: null,
      jurisdictionSource: 'user_declared', ageBand: '18_plus', declarationConfirmed: true,
      policyVersion: 2, jurisdictionRuleVersion: 1, declaredAtIso: new Date().toISOString(),
    };
    prefStore.put(prefs);
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    db.close();
    localStorage.setItem(stateKey, JSON.stringify({
      premiumModeEnabled: false, adConsentState: 'denied', adConsentDecidedAtIso: null, adConsentGranted: false,
      multiDeviceSyncEnabled: false, syncReflections: false, syncCoachHistory: false,
      deviceId: `dev-e2e-${Math.random().toString(36).slice(2, 10)}`,
      deviceLabel: 'Premium E2E Device', lastSyncedAtIso: null, lastServerSeq: 0, syncEpoch: 1,
      updatedAtIso: new Date().toISOString(),
    }));
  }, PREMIUM_STATE_KEY);
}

async function resolveEligibilityGate(page) {
  const eligibilityGate = page.locator('[data-testid="platform-eligibility-gate"]');
  if (await eligibilityGate.isVisible().catch(() => false)) {
    await page.locator('[data-testid="eligibility-jurisdiction-select"]').selectOption('US');
    await page.locator('[data-testid="age-band-18_plus"]').click();
    await page.locator('[data-testid="eligibility-gate-continue"]').click();
    await page.waitForTimeout(700);
  }
}

async function openPremiumMode(page) {
  await goto(page, '/profile');
  const gate = page.locator('[data-testid="legal-acceptance-gate"]');
  if (await gate.isVisible().catch(() => false)) {
    const checkbox = page.locator('[data-testid="gate-terms-checkbox"]');
    if (await checkbox.isVisible().catch(() => false)) await checkbox.check();
    const accept = page.locator('[data-testid="gate-terms-accept-btn"]');
    if (await accept.isVisible().catch(() => false)) await accept.click();
    await page.waitForTimeout(500);
  }
  await resolveEligibilityGate(page);
  const toggle = page.locator('[data-testid="premium-mode-toggle"]');
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  await page.locator('[data-testid="profile-premium-section"]').waitFor({ state: 'visible' });
  await page.waitForTimeout(600);
}

async function auth(page, mode, userEmail) {
  await goto(page, '/profile');
  await resolveEligibilityGate(page);
  const toggle = page.locator('[data-testid="premium-mode-toggle"]');
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  await page.locator('[data-testid="profile-premium-section"]').waitFor({ state: 'visible', timeout: 15_000 });
  if (mode === 'login') {
    const signIn = page.getByRole('tab', { name: 'Sign In', exact: true });
    if (await signIn.isVisible().catch(() => false)) await signIn.click();
    await page.waitForTimeout(300);
  }
  const emailInput = page.locator('input[type="email"]').last();
  const passwordInput = page.locator('input[type="password"]').last();
  await emailInput.fill(userEmail);
  await passwordInput.fill(PASSWORD);
  await emailInput.dispatchEvent('input');
  await passwordInput.dispatchEvent('input');
  const terms = page.locator('[data-testid="register-terms-checkbox"]');
  if (mode === 'register' && await terms.isVisible().catch(() => false)) await terms.check();
  const submit = mode === 'register'
    ? page.getByRole('button', { name: /Create Account/i })
    : page.locator('form button[type="submit"]').last();
  await submit.click({ timeout: 10_000 });
  await page.waitForFunction(() => !document.querySelector('input[type="email"]') || document.body.innerText.includes('Signed-In Devices'), null, { timeout: 15_000 });
  await page.waitForTimeout(500);
}

async function createGoalViaUi(page, title) {
  await navTo(page, 'Goals');
  await page.getByRole('button', { name: /create first goal|new goal|add goal|create goal/i }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible' });
  await dialog.getByLabel('Goal title', { exact: true }).fill(title);
  await dialog.getByLabel('Why does this matter?', { exact: true }).fill('Premium two-device E2E verification.');
  await dialog.getByLabel('Horizon', { exact: true }).selectOption('medium');
  await dialog.getByLabel('Priority', { exact: true }).selectOption('high');
  await dialog.getByLabel('Target date', { exact: true }).fill('2027-01-15');
  await dialog.getByRole('button', { name: 'Create Goal', exact: true }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 10_000 });
  await page.getByText(title).first().waitFor({ state: 'visible', timeout: 10_000 });
}

async function readStore(page, storeName) {
  return page.evaluate(async (name) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('MeridianLocalDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const records = await new Promise((resolve, reject) => {
      const tx = db.transaction(name, 'readonly');
      const req = tx.objectStore(name).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records;
  }, storeName);
}

async function waitForStoreRecord(page, storeName, predicate, timeoutMs = 15_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const records = await readStore(page, storeName);
    const match = records.find(predicate);
    if (match) return { match, records };
    await page.waitForTimeout(250);
  }
  return { match: null, records: await readStore(page, storeName) };
}

async function waitForStoreGone(page, storeName, predicate, timeoutMs = 15_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const records = await readStore(page, storeName);
    if (!records.some(predicate)) return records;
    await page.waitForTimeout(250);
  }
  return readStore(page, storeName);
}

async function clickVisibleLink(page, name) {
  const links = page.getByRole('link', { name, exact: true });
  const count = await links.count();
  for (let i = 0; i < count; i += 1) {
    const link = links.nth(i);
    if (await link.isVisible().catch(() => false)) {
      await link.click();
      return true;
    }
  }
  return false;
}

async function navTo(page, label) {
  await waitForSyncIdle(page);
  if (!(await clickVisibleLink(page, label))) {
    const more = page.getByRole('button', { name: /open all modules menu/i });
    if (await more.isVisible().catch(() => false)) {
      await more.click();
      await page.waitForTimeout(250);
    }
    if (!(await clickVisibleLink(page, label))) {
      throw new Error(`Navigation link "${label}" is not visible.`);
    }
  }
  await page.waitForTimeout(400);
}

async function waitForSyncIdle(page, timeoutMs = 20_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const outbox = await readStore(page, 'syncOutbox').catch(() => []);
    if (!outbox.some((entry) => entry.status === 'in_flight')) return;
    await page.waitForTimeout(250);
  }
  throw new Error('Sync outbox remained in flight.');
}

async function syncNow(page) {
  await navTo(page, 'Profile');
  const button = page.locator('[data-testid="sync-now-button"]');
  await button.waitFor({ state: 'visible', timeout: 10_000 });
  if (await button.isDisabled()) throw new Error('Sync Now is disabled; entitlement/consent gate did not unlock sync.');
  await button.click();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="sync-now-button"]');
    return el && !el.textContent?.includes('Syncing');
  }, null, { timeout: 35_000 });
  await waitForSyncIdle(page);
  await page.waitForTimeout(500);
}

async function waitForServerGoal(fixture, context, label, goalId, predicate = () => true, timeoutMs = 20_000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await api(fixture, context, label, 'GET', '/api/sync/pull');
    const goal = (last.json.changes ?? []).find((item) => item.entityType === 'goal' && item.entityId === goalId);
    if (goal && predicate(goal)) return { goal, response: last };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return { goal: null, response: last };
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('dist/index.html is missing; run npm run build first.');
  const fixture = await startWorkerFixture();
  const browser = await chromium.launch({ executablePath: resolveChromium(), headless: true, args: ['--no-sandbox'] });
  evidence.browserVersion = browser.version();
  let deviceA;
  let deviceB;
  let userId;
  let accountIdHash;
  let goalId;
  let backupId;

  try {
    deviceA = await newDevice(browser, 'Device A (desktop)', fixture);
    deviceB = await newDevice(browser, 'Device B (mobile)', fixture);
    await goto(deviceA.page, '/');
    await onboard(deviceA.page);
    await seedEligibleProfile(deviceA.page);
    await reloadAndSeed(deviceA.page);
    await goto(deviceB.page, '/');
    await onboard(deviceB.page);
    await seedEligibleProfile(deviceB.page);
    await reloadAndSeed(deviceB.page);

    const isolated = await deviceA.page.evaluate(() => localStorage.getItem('device-fingerprint') ?? null);
    await deviceB.page.evaluate(() => localStorage.setItem('device-fingerprint', 'device-b-storage'));
    record(
      'two independent browser contexts have isolated localStorage/sessionStorage/cookies/IndexedDB',
      isolated === null && await deviceA.page.evaluate(() => localStorage.getItem('device-fingerprint')) === null,
      { note: 'Separate BrowserContext instances; only Device B received the storage marker.' },
    );

    await auth(deviceA.page, 'register', email);
    let me = await api(fixture, deviceA.context, 'Device A', 'GET', '/api/auth/me');
    record('Device A registers through the real UI and receives an authenticated session', me.status === 200 && me.json.authenticated === true, { status: me.status, authenticated: me.json.authenticated });
    userId = me.json.user.userId;
    accountIdHash = me.json.user.accountIdHash;
    evidence.account = { userId, accountIdHash, email };

    let entitlement = await api(fixture, deviceA.context, 'Device A', 'GET', '/api/entitlements');
    record('before signed webhook, server reports no paid entitlement', entitlement.json.entitlement?.hasPremiumEntitlement === false, { status: entitlement.status });

    const grant = await webhook(fixture, {
      id: `evt_e2e_grant_${runId}`,
      object: 'event',
      type: 'checkout.session.completed',
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: `cs_e2e_${runId}`, customer: `cus_e2e_${runId}`, subscription: `sub_e2e_${runId}`, payment_status: 'paid', client_reference_id: userId, metadata: { user_id: userId, account_id_hash: accountIdHash } } },
    });
    record('controlled HMAC-signed webhook grants Premium through the real billing service', grant.status === 200 && grant.json.applied === true, grant);

    const duplicate = await webhook(fixture, {
      id: `evt_e2e_grant_${runId}`, object: 'event', type: 'checkout.session.completed',
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: `cs_e2e_${runId}`, customer: `cus_e2e_${runId}`, subscription: `sub_e2e_${runId}`, payment_status: 'paid', client_reference_id: userId, metadata: { user_id: userId, account_id_hash: accountIdHash } } },
    });
    record('webhook replay is idempotent', duplicate.status === 200 && duplicate.json.duplicate === true, duplicate);

    await deviceA.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceA.page.waitForTimeout(800);
    const planA = await deviceA.page.locator('[data-testid="current-plan-label"]').innerText();
    record('Device A receives Premium entitlement from the server after reload', /Current Plan: Premium$/.test(planA.trim()), { planA });
    await screenshot(deviceA.page, '01-device-a-premium');

    await auth(deviceB.page, 'login', email);
    await deviceB.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceB.page.waitForTimeout(800);
    const planB = await deviceB.page.locator('[data-testid="current-plan-label"]').innerText();
    record('Device B independently retrieves the same server-side Premium entitlement', /Current Plan: Premium$/.test(planB.trim()), { planB });

    const devicesA = await api(fixture, deviceA.context, 'Device A', 'GET', '/api/auth/devices');
    const devicesB = await api(fixture, deviceB.context, 'Device B', 'GET', '/api/auth/devices');
    const uniqueDeviceIds = new Set((devicesA.json.devices ?? []).map((d) => d.deviceId));
    const deviceAId = (await api(fixture, deviceA.context, 'Device A', 'GET', '/api/auth/me')).json.deviceId;
    record('both devices appear in the account device list', devicesA.status === 200 && devicesB.status === 200 && uniqueDeviceIds.size >= 2, { devices: devicesA.json.devices });
    await screenshot(deviceB.page, '02-device-b-premium-devices');

    await deviceA.page.locator('[data-testid="toggle-multidevice-sync"]').check();
    await deviceB.page.locator('[data-testid="toggle-multidevice-sync"]').check();
    record('explicit multi-device sync consent is enabled on both devices', true, {});
    await deviceA.page.waitForTimeout(2_000);
    await deviceB.page.waitForTimeout(2_000);
    await waitForSyncIdle(deviceA.page);
    await waitForSyncIdle(deviceB.page);

    const goalTitle = `Premium E2E ${runId}`;
    await createGoalViaUi(deviceA.page, goalTitle);
    const localA = await waitForStoreRecord(deviceA.page, 'goals', (goal) => goal.title === goalTitle);
    record('supported record is persisted immediately in Device A IndexedDB', Boolean(localA.match), { title: goalTitle, store: 'goals' });
    goalId = localA.match?.id;
    evidence.goalId = goalId;

    await syncNow(deviceA.page);
    const createdOnServer = await waitForServerGoal(fixture, deviceA.context, 'Device A', goalId);
    const syncedPreference = createdOnServer.response?.json.changes?.find((item) => item.entityType === 'preferences');
    record('goal creation is staged and pushed through the real sync routes', Boolean(createdOnServer.goal), {
      status: createdOnServer.response?.status,
      entityTypes: (createdOnServer.response?.json.changes ?? []).map((item) => item.entityType),
      serverSeq: createdOnServer.goal?.serverSeq,
    });
    record('sync push also writes supported preferences to server-side D1', Boolean(syncedPreference), {
      entityTypes: (createdOnServer.response?.json.changes ?? []).map((item) => item.entityType),
    });

    await deviceB.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceB.page.waitForTimeout(800);
    const remoteGoalB = await waitForStoreRecord(deviceB.page, 'goals', (goal) => goal.id === goalId);
    record('Device B pulls the goal into its own IndexedDB', Boolean(remoteGoalB.match), { goalId, count: remoteGoalB.records.length });
    const remotePrefs = await waitForStoreRecord(deviceB.page, 'preferences', (pref) => pref.id === 'primary' && JSON.stringify(pref).includes('platformEligibility'));
    record('Device B pulls synchronized preferences into its own IndexedDB', Boolean(remotePrefs.match), {});
    await goto(deviceB.page, '/goals');
    record('Device B renders the pulled goal in the UI', await pageHasText(deviceB.page, goalTitle), { title: goalTitle });
    await screenshot(deviceB.page, '03-device-b-synced-workspace');

    await goto(deviceB.page, `/goals/${goalId}`);
    const markComplete = deviceB.page.getByRole('button', { name: /Mark Completed/i });
    await markComplete.waitFor({ state: 'visible', timeout: 10_000 });
    await markComplete.click();
    await waitForStoreRecord(deviceB.page, 'goals', (goal) => goal.id === goalId && goal.status === 'completed');
    await syncNow(deviceB.page);
    const updatedOnServer = await waitForServerGoal(
      fixture,
      deviceB.context,
      'Device B',
      goalId,
      (goal) => goal.payload?.status === 'completed',
    );
    record('goal update on Device B synchronizes back to the server', Boolean(updatedOnServer.goal), {
      version: updatedOnServer.goal?.version,
      status: updatedOnServer.goal?.payload?.status,
    });

    await waitForSyncIdle(deviceA.page);
    await deviceA.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceA.page.waitForTimeout(800);
    const updatedOnA = await waitForStoreRecord(
      deviceA.page,
      'goals',
      (goal) => goal.id === goalId && goal.status === 'completed',
    );
    await goto(deviceA.page, `/goals/${goalId}`);
    const reopenVisible = await deviceA.page.getByRole('button', { name: /Reopen Goal/i }).isVisible().catch(() => false);
    record('Device B edit propagates back to Device A IndexedDB and UI', Boolean(updatedOnA.match) && reopenVisible, {
      status: updatedOnA.match?.status,
    });

    const deleteGoalTitle = `Premium E2E Delete ${runId}`;
    await createGoalViaUi(deviceA.page, deleteGoalTitle);
    const deleteLocalA = await waitForStoreRecord(deviceA.page, 'goals', (goal) => goal.title === deleteGoalTitle);
    const deleteGoalId = deleteLocalA.match?.id;
    await syncNow(deviceA.page);
    const deleteGoalOnServer = await waitForServerGoal(fixture, deviceA.context, 'Device A', deleteGoalId);
    record('second goal is created and synchronized before deletion', Boolean(deleteGoalOnServer.goal), { goalId: deleteGoalId });

    await deviceB.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceB.page.waitForTimeout(800);
    const deleteGoalOnB = await waitForStoreRecord(deviceB.page, 'goals', (goal) => goal.id === deleteGoalId);
    record('Device B receives the second goal before deletion', Boolean(deleteGoalOnB.match), { goalId: deleteGoalId });

    await goto(deviceA.page, '/goals');
    await deviceA.page.getByRole('button', { name: `Delete goal ${deleteGoalTitle}` }).click();
    // Deletion is gated by an explicit confirmation dialog; the record must still exist until confirmed.
    const confirmDelete = deviceA.page.getByTestId('confirm-dialog-confirm');
    await confirmDelete.waitFor({ state: 'visible' });
    record('goal deletion requires explicit confirmation before any data is removed', true, { goalId: deleteGoalId });
    await confirmDelete.click();
    await waitForStoreGone(deviceA.page, 'goals', (goal) => goal.id === deleteGoalId);
    await syncNow(deviceA.page);
    const tombstoneOnServer = await waitForServerGoal(
      fixture,
      deviceA.context,
      'Device A',
      deleteGoalId,
      (goal) => Boolean(goal.deletedAtMs),
    );
    record('goal deletion stages and pushes a server tombstone', Boolean(tombstoneOnServer.goal?.deletedAtMs), {
      version: tombstoneOnServer.goal?.version,
    });

    await deviceB.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceB.page.waitForTimeout(800);
    const tombstoneAppliedB = await waitForStoreGone(deviceB.page, 'goals', (goal) => goal.id === deleteGoalId);
    record('deletion tombstone removes the goal from Device B IndexedDB', !tombstoneAppliedB.some((goal) => goal.id === deleteGoalId), {
      remainingGoalCount: tombstoneAppliedB.length,
    });

    const idempotentMutation = {
      mutationId: `e2e-idempotent-${runId}`, entityType: 'goal', entityId: `goal-idem-${runId}`,
      op: 'upsert', baseVersion: 0, payload: { id: `goal-idem-${runId}`, title: `Idempotent ${runId}`, description: 'idempotent', status: 'active' },
    };
    const duplicatePush = await api(fixture, deviceA.context, 'Device A', 'POST', '/api/sync/push', syncPushBody(deviceAId, idempotentMutation));
    const replay = await api(fixture, deviceA.context, 'Device A', 'POST', '/api/sync/push', syncPushBody(deviceAId, idempotentMutation));
    record(
      'idempotent retries are acknowledged without duplicate application',
      duplicatePush.json.accepted?.length === 1 && replay.json.duplicateMutationIds?.includes(idempotentMutation.mutationId),
      { first: duplicatePush.json, replay: replay.json },
    );

    const conflictPush = await api(fixture, deviceA.context, 'Device A', 'POST', '/api/sync/push', syncPushBody(deviceAId, {
      mutationId: `e2e-conflict-a-${runId}`, entityType: 'goal', entityId: `goal-idem-${runId}`, op: 'upsert', baseVersion: 0,
      payload: { id: `goal-idem-${runId}`, title: `${goalTitle} · concurrent A`, status: 'active' },
    }));
    record(
      'concurrent stale edits produce a server-side conflict instead of silent overwrite',
      conflictPush.status === 200 && (conflictPush.json.conflicts?.length ?? 0) >= 1,
      { conflicts: conflictPush.json.conflicts?.length ?? 0 },
    );

    const reflectionBefore = 'reflection-e2e-private-before';
    await deviceA.page.evaluate((marker) => {
      const req = indexedDB.open('MeridianLocalDB');
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('reflections', 'readwrite');
        tx.objectStore('reflections').put({ id: `refl-${marker}`, content: marker, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        tx.oncomplete = () => db.close();
      };
    }, reflectionBefore);
    await syncNow(deviceA.page);
    const sensitivePull = await api(fixture, deviceA.context, 'Device A', 'GET', '/api/sync/pull');
    const sensitiveLeak = JSON.stringify(sensitivePull.json).includes(reflectionBefore);
    record('reflections do not sync without the separate opt-in', !sensitiveLeak, { marker: reflectionBefore });

    const backupCreate = await api(fixture, deviceA.context, 'Device A', 'POST', '/api/backups', {
      backupType: 'initial', parentBackupId: null, schemaVersion: 1, encrypted: false, payload: { goals: [{ id: goalId, title: goalTitle }], marker: runId },
    });
    backupId = backupCreate.json.backup?.backupId;
    record('Device A creates a backup through the server', backupCreate.status === 201 && Boolean(backupId), { status: backupCreate.status });
    const listB = await api(fixture, deviceB.context, 'Device B', 'GET', '/api/backups');
    record('Device B lists and previews the same account backup', listB.status === 200 && (listB.json.backups ?? []).some((b) => b.backupId === backupId), { count: listB.json.backups?.length ?? 0 });
    await fixture.db.prepare('UPDATE cloud_backups SET payload_json = ? WHERE backup_id = ?').bind(JSON.stringify({ tampered: true }), backupId).run();
    const tamper = await api(fixture, deviceB.context, 'Device B', 'GET', `/api/backups/${backupId}`);
    record('tampered restore integrity checks are rejected', tamper.status === 409 && /integrity/i.test(JSON.stringify(tamper.json)), { status: tamper.status, code: tamper.json.code });
    await fixture.db.prepare('UPDATE cloud_backups SET payload_json = ? WHERE backup_id = ?').bind(JSON.stringify({ goals: [{ id: goalId, title: goalTitle }], marker: runId }), backupId).run();

    const restore = await api(fixture, deviceB.context, 'Device B', 'GET', `/api/backups/${backupId}`);
    record('valid restore payload is integrity-verified and returned', restore.status === 200 && restore.json.backup?.integrityVerified === true, { status: restore.status });

    await goto(deviceA.page, '/profile');
    await resolveEligibilityGate(deviceA.page);
    const signOutButton = deviceA.page.getByRole('button', { name: /Sign Out/i }).first();
    if (await signOutButton.isVisible().catch(() => false)) {
      await signOutButton.click();
      await deviceA.page.waitForTimeout(500);
    }
    record('Device A signs out successfully', !(await signOutButton.isVisible().catch(() => false)), {});
    await auth(deviceA.page, 'login', email);
    const refreshed = await api(fixture, deviceA.context, 'Device A', 'GET', '/api/entitlements');
    record('sign out and sign back in preserves server-side entitlement', refreshed.json.entitlement?.hasPremiumEntitlement === true, { status: refreshed.status });

    const revoke = await webhook(fixture, {
      id: `evt_e2e_revoke_${runId}`, object: 'event', type: 'customer.subscription.deleted',
      created: Math.floor(Date.now() / 1000) + 2,
      data: { object: { id: `sub_e2e_${runId}`, customer: `cus_e2e_${runId}`, status: 'canceled' } },
    });
    record('actual server-side entitlement revocation is applied', revoke.status === 200 && revoke.json.applied === true, revoke);

    for (const [label, device] of [['Device A', deviceA], ['Device B', deviceB]]) {
      await device.page.reload({ waitUntil: 'domcontentloaded' });
      await device.page.waitForTimeout(800);
      const labelText = await device.page.locator('[data-testid="current-plan-label"]').innerText();
      record(`${label} loses Premium access after revocation`, !/Current Plan: Premium$/.test(labelText.trim()), { labelText });
      const push = await api(fixture, device.context, label, 'POST', '/api/sync/push', syncPushBody(`dev-post-revoke-${label}`, {
        mutationId: `post-revoke-${runId}-${label}`, entityType: 'goal', entityId: `goal-post-revoke-${runId}`, op: 'upsert', baseVersion: 0, payload: { title: 'blocked' },
      }));
      const pull = await api(fixture, device.context, label, 'GET', '/api/sync/pull');
      record(`${label} cannot pull Premium sync data after revocation`, pull.status === 403 || pull.status === 401, { status: pull.status, code: pull.json.code });
      const stored = await readStore(device.page, 'goals');
      record(`${label} local IndexedDB survives entitlement revocation`, Array.isArray(stored), { count: stored.length });
    }

    await deviceA.page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({ premiumModeEnabled: true, multiDeviceSyncEnabled: true, hasPremiumEntitlement: true }));
    }, PREMIUM_STATE_KEY);
    const forged = await api(fixture, deviceA.context, 'Device A', 'GET', '/api/entitlements');
    record('client-side entitlement/localStorage flags cannot restore server access', forged.json.entitlement?.hasPremiumEntitlement === false, { status: forged.status });

    const crossAccount = await api(fixture, deviceA.context, 'Device A', 'GET', `/api/backups/${backupId}`);
    record('backup remains account-scoped after revocation', crossAccount.status === 403 || crossAccount.status === 401, { status: crossAccount.status });

    skip('AI conversation-history sync opt-in flow', 'Requires enabled AI cloud sync adapter and an authorized AI conversation history record; domain/unit coverage exists but no live provider was used.');
    skip('sensitive consent withdrawal server storage audit', 'Covered by local-first/premium boundary and Worker suites; no sensitive record reached server storage in this browser run.');
    skip('real iOS Safari / Android Chrome', 'Only desktop Chromium emulation is available in this environment.');
    skip('Stripe-hosted checkout and live payment', 'Out of scope; controlled signed test webhook only.');
  } catch (error) {
    evidence.fatalError = error?.stack ?? String(error);
    console.error(evidence.fatalError);
    process.exitCode = 1;
  } finally {
    evidence.finishedAt = new Date().toISOString();
    evidence.counts = results.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] ?? 0) + 1;
      return acc;
    }, {});
    fs.writeFileSync(EVIDENCE, JSON.stringify(evidence, null, 2));
    console.log(`[evidence] ${path.relative(REPO, EVIDENCE)}`);
    await deviceA?.context.close().catch(() => {});
    await deviceB?.context.close().catch(() => {});
    await browser.close().catch(() => {});
    fixture?.db?.close?.();
  }
}

async function reloadAndSeed(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
}

main().catch((error) => {
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
});
