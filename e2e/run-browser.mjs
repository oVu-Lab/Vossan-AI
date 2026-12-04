#!/usr/bin/env node
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { attachDistServer } from './helpers/dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const DIST = path.join(REPO, 'dist');
const ORIGIN = 'https://vossan.test';
const SHOTS = path.join(REPO, 'e2e', 'screenshots');
const require = createRequire(import.meta.url);

export const AD_HOST_HINTS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
  'adnxs.com',
  'rubiconproject.com',
  'pubmatic.com',
  'criteo.com',
  'taboola.com',
  'outbrain.com',
];

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function isSameOrigin(url, origin) {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

function isLocalSynthetic(url) {
  return url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:');
}

function hostMatchesHint(hostname, hint) {
  const h = hostname.toLowerCase();
  const needle = hint.toLowerCase();
  return h === needle || h.endsWith(`.${needle}`) || h.includes(needle);
}

export function classifyRequest(url, origin = ORIGIN) {
  if (isLocalSynthetic(url)) {
    return { category: 'local-synthetic', expected: true, reason: 'data/blob/about URL' };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { category: 'other-third-party', expected: false, reason: 'unparseable URL' };
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '/';

  if (parsed.origin === origin) {
    if (pathname.startsWith('/api/')) {
      return { category: 'first-party-api', expected: true, reason: 'same-origin /api/* request' };
    }
    return { category: 'first-party-asset', expected: true, reason: 'same-origin application asset/navigation' };
  }

  if (hostname === 'fonts.googleapis.com' || hostname === 'fonts.gstatic.com') {
    return { category: 'google-fonts', expected: true, reason: 'Google Fonts resource' };
  }

  if (AD_HOST_HINTS.some((hint) => hostMatchesHint(hostname, hint))) {
    return { category: 'advertising-related', expected: false, reason: `hostname matched advertising hint: ${hostname}` };
  }

  return { category: 'other-third-party', expected: false, reason: `external host: ${hostname}` };
}

export function classifyRequests(requests, origin = ORIGIN) {
  const buckets = {
    'first-party-asset': [],
    'first-party-api': [],
    'google-fonts': [],
    'advertising-related': [],
    'other-third-party': [],
    'local-synthetic': [],
  };

  const classified = requests.map((req) => {
    const c = classifyRequest(req.url, origin);
    const record = { ...req, classification: c.category, expectedExternal: c.expected, classificationReason: c.reason };
    buckets[c.category].push(record);
    return record;
  });

  const expectedExternal = [...buckets['google-fonts']].filter((r) => r.classification === 'google-fonts');
  const unexpectedExternal = [
    ...buckets['other-third-party'],
  ];
  // Advertising is always unexpected in this app's E2E evidence unless explicitly whitelisted by a future scenario.
  const unexpectedAdvertising = [...buckets['advertising-related']];

  return {
    all: classified,
    buckets,
    counts: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.length])),
    expectedExternal,
    unexpectedExternal,
    unexpectedAdvertising,
  };
}

export function resolveChromiumExecutable(options = {}) {
  const explicit = options.executablePath ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? null;
  if (explicit) {
    if (!fs.existsSync(explicit)) {
      throw new Error(
        `Chromium executable not found at ${explicit}. ` +
        'Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH or pass executablePath to a valid executable, or install Playwright Chromium.',
      );
    }
    return { executablePath: explicit, source: options.executablePath ? 'option' : 'env' };
  }

  try {
    const pw = require('playwright-core');
    const bundled = typeof pw.chromium?.executablePath === 'function' ? pw.chromium.executablePath() : null;
    if (bundled && fs.existsSync(bundled)) {
      return { executablePath: bundled, source: 'playwright-bundled' };
    }
  } catch {
    // ignore; fall through to actionable error
  }

  throw new Error(
    'No Chromium executable is available. ' +
    'Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, pass createHarnessContext({ executablePath }), or install Playwright Chromium (for example: npx playwright install chromium).',
  );
}

function log(...args) {
  console.log(...args);
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

export async function createHarnessContext(options = {}) {
  const {
    distDir = DIST,
    origin = ORIGIN,
    executablePath,
    initScript,
  } = options;

  ensureDir(SHOTS);
  const resolvedBrowser = resolveChromiumExecutable({ executablePath });
  log(`[harness] dist: ${distDir}`);
  log(`[harness] chromium executable (${resolvedBrowser.source}): ${resolvedBrowser.executablePath}`);

  const browser = await chromium.launch({ executablePath: resolvedBrowser.executablePath, headless: true });
  log(`[browser] version: ${browser.version()}`);

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  await context.addInitScript(() => {
    // Marker for tests; fresh browser context already starts with empty storage.
    window.__VOSSAN_E2E__ = true;
    // Disable service-worker registration deterministically without modifying app source.
    try {
      const sw = navigator.serviceWorker;
      if (sw && !sw.__e2ePatched) {
        const originalRegister = sw.register.bind(sw);
        const noopRegistration = Promise.resolve({
          scope: location.origin + '/',
          active: null,
          installing: null,
          waiting: null,
          unregister: async () => true,
          update: async () => undefined,
          addEventListener: () => {},
          removeEventListener: () => {},
        });
        sw.register = () => {
          window.__VOSSAN_E2E_SW_REGISTRATIONS_BLOCKED__ =
            (window.__VOSSAN_E2E_SW_REGISTRATIONS_BLOCKED__ || 0) + 1;
          return noopRegistration;
        };
        sw.__e2ePatched = true;
        sw.__e2eOriginalRegister = originalRegister;
      }
    } catch {
      // Ignore: tests should still run when serviceWorker is unavailable.
    }
  });
  if (typeof initScript === 'function') {
    await context.addInitScript(initScript);
  }

  const page = await context.newPage();
  const consoleMessages = [];
  const pageErrors = [];
  const navigationEvents = [];
  const requestRecords = new Map();

  function upsertRequestRecord(request, patch = {}) {
    const key = [
      request._guid || request.url(),
      request.method(),
      request.resourceType?.() || 'unknown',
      request.frame?.()?.url?.() || '',
    ].join('|');
    const existing = requestRecords.get(key) || {
      key,
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType?.() || 'unknown',
      frameUrl: request.frame?.()?.url?.() || '',
      isNavigationRequest: request.isNavigationRequest?.() || false,
      failure: null,
      status: null,
      statusText: null,
      responseUrl: null,
      timing: null,
    };
    const next = { ...existing, ...patch };
    requestRecords.set(key, next);
    return next;
  }

  page.on('console', (msg) => {
    consoleMessages.push({ type: msg.type(), text: msg.text() });
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err?.stack || String(err));
  });

  // Context-level listeners capture requests from all pages in the context and,
  // where Playwright exposes them, service-worker initiated requests.
  context.on('request', (req) => {
    upsertRequestRecord(req);
  });
  context.on('requestfinished', async (req) => {
    try {
      const resp = await req.response();
      upsertRequestRecord(req, {
        status: resp?.status?.() ?? null,
        statusText: resp?.statusText?.() ?? null,
        responseUrl: resp?.url?.() ?? null,
        timing: req.timing?.() ?? null,
      });
    } catch {
      upsertRequestRecord(req);
    }
  });
  context.on('requestfailed', (req) => {
    upsertRequestRecord(req, {
      failure: req.failure()?.errorText || 'unknown',
      timing: req.timing?.() ?? null,
    });
  });

  const distStats = await attachDistServer(page, { distDir, origin });

  return {
    REPO, DIST: distDir, ORIGIN: origin, SHOTS,
    browser, context, page,
    consoleMessages, pageErrors, navigationEvents, requestRecords, distStats,
    browserExecutable: resolvedBrowser,
    get requestLog() {
      return Array.from(requestRecords.values());
    },
    get failedRequests() {
      return this.requestLog.filter((r) => r.failure);
    },
    async goto(url, options = {}) {
      const event = {
        url,
        startedAt: new Date().toISOString(),
        ok: false,
        status: null,
        statusText: null,
        finalUrl: null,
        error: null,
        durationMs: null,
      };
      const t0 = Date.now();
      try {
        const response = await page.goto(url, { waitUntil: 'load', timeout: 30_000, ...options });
        event.status = response?.status?.() ?? null;
        event.statusText = response?.statusText?.() ?? null;
        event.finalUrl = page.url();
        event.ok = response ? response.ok() : true;
        if (response && !response.ok()) {
          event.error = `Navigation returned HTTP ${response.status()} ${response.statusText()}`;
        }
      } catch (err) {
        event.error = err?.stack || String(err);
        event.finalUrl = page.url();
        event.ok = false;
      } finally {
        event.durationMs = Date.now() - t0;
        navigationEvents.push(event);
      }
      if (!event.ok) {
        const detail = event.error || `Navigation failed for ${url}`;
        throw new Error(`[e2e navigation] ${detail}`);
      }
      return event;
    },
    async screenshot(name) {
      const file = path.join(SHOTS, name);
      await page.screenshot({ path: file, fullPage: true });
      log(`[screenshot] ${file}`);
      return file;
    },
    async close() { await browser.close(); },
  };
}

export async function snapshotIndexedDB(page, storeNames = [], preferredName = 'MeridianLocalDB') {
  return page.evaluate(async ({ storeNamesArg, preferredNameArg }) => {
    const openDb = (name) => new Promise((resolve) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    const listDatabases = async () => {
      try {
        return indexedDB.databases ? await indexedDB.databases() : null;
      } catch (e) {
        return { error: e.message };
      }
    };
    const readAll = (db, storeName) => new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve({ error: String(req.error) });
      } catch (e) {
        resolve({ error: e.message });
      }
    });

    const databases = await listDatabases();
    const names = Array.isArray(databases)
      ? databases.map((d) => d.name).filter(Boolean)
      : [preferredNameArg];
    if (!names.includes(preferredNameArg)) names.unshift(preferredNameArg);

    for (const name of names) {
      const db = await openDb(name);
      if (!db) continue;
      const availableStores = Array.from(db.objectStoreNames || []);
      const targets = storeNamesArg.length > 0 ? storeNamesArg : availableStores;
      const stores = {};
      for (const store of targets) {
        if (!availableStores.includes(store)) {
          stores[store] = { missing: true, records: [] };
          continue;
        }
        const records = await readAll(db, store);
        stores[store] = {
          missing: false,
          count: Array.isArray(records) ? records.length : null,
          records,
        };
      }
      db.close();
      return {
        ok: true,
        dbName: name,
        databases,
        availableStores,
        stores,
        capturedAt: new Date().toISOString(),
      };
    }

    return {
      ok: false,
      dbName: null,
      databases,
      availableStores: [],
      stores: {},
      capturedAt: new Date().toISOString(),
      error: `No IndexedDB database found. Preferred: ${preferredNameArg}`,
    };
  }, { storeNamesArg: storeNames, preferredNameArg: preferredName });
}

export async function inspectIndexedDB(page, preferredName = 'MeridianLocalDB') {
  const snap = await snapshotIndexedDB(page, [], preferredName);
  const counts = {};
  for (const [store, value] of Object.entries(snap.stores || {})) {
    counts[store] = value?.missing ? -1 : (value?.count ?? -1);
  }
  return {
    databases: snap.databases,
    dbName: snap.dbName,
    stores: snap.availableStores || [],
    counts,
    ok: snap.ok,
    error: snap.error || null,
  };
}

export async function readStoreRecords(page, storeName, dbName = 'MeridianLocalDB') {
  const snap = await snapshotIndexedDB(page, [storeName], dbName);
  const store = snap.stores?.[storeName];
  if (!snap.ok) return { error: snap.error || 'IndexedDB snapshot failed' };
  if (!store) return { error: `store missing: ${storeName}` };
  if (store.missing) return { error: `store missing: ${storeName}` };
  return store.records;
}

function recordKey(record) {
  if (record && typeof record === 'object') {
    if ('id' in record && record.id != null) return `id:${String(record.id)}`;
    if ('key' in record && record.key != null) return `key:${String(record.key)}`;
  }
  return `json:${JSON.stringify(record)}`;
}

export function diffStoreRecords(beforeRecords = [], afterRecords = [], identityFields = ['id']) {
  const before = Array.isArray(beforeRecords) ? beforeRecords : [];
  const after = Array.isArray(afterRecords) ? afterRecords : [];
  const getIdentity = (record) => {
    for (const field of identityFields) {
      if (record && typeof record === 'object' && record[field] != null) return `${field}:${String(record[field])}`;
    }
    return recordKey(record);
  };

  const beforeMap = new Map(before.map((r) => [getIdentity(r), r]));
  const afterMap = new Map(after.map((r) => [getIdentity(r), r]));

  const created = [];
  const updated = [];
  const unchanged = [];
  for (const [key, record] of afterMap.entries()) {
    if (!beforeMap.has(key)) {
      created.push(record);
      continue;
    }
    const prev = beforeMap.get(key);
    if (JSON.stringify(prev) !== JSON.stringify(record)) updated.push({ before: prev, after: record });
    else unchanged.push(record);
  }
  const deleted = [];
  for (const [key, record] of beforeMap.entries()) {
    if (!afterMap.has(key)) deleted.push(record);
  }
  return { created, updated, deleted, unchanged };
}

export function findRecordsByMarker(records = [], marker) {
  if (!marker) return [];
  return (Array.isArray(records) ? records : []).filter((record) => JSON.stringify(record).includes(marker));
}

export function buildPersistenceEvidence({ storeName, marker, identityFields = ['id'], before, after }) {
  const beforeRecords = before?.stores?.[storeName]?.records || [];
  const afterRecords = after?.stores?.[storeName]?.records || [];
  const diff = diffStoreRecords(beforeRecords, afterRecords, identityFields);
  const markedBefore = findRecordsByMarker(beforeRecords, marker);
  const markedAfter = findRecordsByMarker(afterRecords, marker);
  return {
    storeName,
    marker,
    identityFields,
    beforeCount: Array.isArray(beforeRecords) ? beforeRecords.length : null,
    afterCount: Array.isArray(afterRecords) ? afterRecords.length : null,
    createdCount: diff.created.length,
    updatedCount: diff.updated.length,
    deletedCount: diff.deleted.length,
    markedBeforeCount: markedBefore.length,
    markedAfterCount: markedAfter.length,
    markedAfter,
    diff,
  };
}

export function buildEvidence(h, extra = {}) {
  const requestLog = h.requestLog || [];
  const classified = classifyRequests(requestLog, h.ORIGIN);
  const firstPartyOrigin = h.ORIGIN;
  const coverage = {
    totalRequests: requestLog.length,
    includesContextRequests: true,
    includesPageErrors: true,
    includesConsole: true,
    includesNavigationEvents: true,
    includesServiceWorkerInterceptions: (h.distStats?.serviceWorker || []).length > 0,
    note: 'Request capture is context-level; service workers are deterministically stubbed/disabled by the harness and their intercepted asset requests are recorded. Browser-run verification is still required for full runtime confidence.',
  };

  return {
    browserVersion: h.browser?.version?.() || null,
    browserExecutable: h.browserExecutable || null,
    origin: firstPartyOrigin,
    dist: path.relative(h.REPO, h.DIST),
    ...extra,
    navigation: {
      events: h.navigationEvents || [],
      last: (h.navigationEvents || []).at(-1) || null,
    },
    network: {
      coverage,
      dist: h.distStats,
      requestLog: classified.all,
      byCategory: classified.buckets,
      countsByCategory: classified.counts,
      expectedExternal: classified.expectedExternal,
      unexpectedExternal: classified.unexpectedExternal,
      advertisingRelated: classified.buckets['advertising-related'],
      unexpectedAdvertising: classified.unexpectedAdvertising,
      failedRequests: h.failedRequests || [],
      // Back-compat fields:
      apiRequests: classified.buckets['first-party-api'],
      externalRequests: [
        ...classified.buckets['google-fonts'],
        ...classified.buckets['advertising-related'],
        ...classified.buckets['other-third-party'],
      ],
    },
    consoleMessages: h.consoleMessages || [],
    pageErrors: h.pageErrors || [],
  };
}

export function writeEvidence(repo, filename, evidence) {
  const evPath = path.join(repo, 'e2e', 'screenshots', filename);
  fs.writeFileSync(evPath, JSON.stringify(evidence, null, 2));
  log(`[evidence] ${path.relative(repo, evPath)}`);
  return evPath;
}

async function runScenarioA() {
  const h = await createHarnessContext();
  try {
    log('[test] goto /');
    const nav = await h.goto(`${h.ORIGIN}/`, { waitUntil: 'load', timeout: 30_000 });
    await h.page.waitForTimeout(1200);
    const loadMs = nav.durationMs;
    log(`[test] loaded in ${loadMs}ms`);

    const title = await h.page.title();
    const bodyText = (await h.page.locator('body').innerText().catch(() => '')) || '';
    const h1 = await h.page.locator('h1').first().innerText().catch(() => '(no h1)');
    log(`[page] title=${JSON.stringify(title)}`);
    log(`[page] h1=${JSON.stringify(h1)}`);

    const shot1 = await h.screenshot('scenario-a-01-initial.png');
    const idb = await snapshotIndexedDB(h.page, ['goals', 'tasks', 'reflections', 'dailyPlans']);
    log(`[indexedDB] ${JSON.stringify({ dbName: idb.dbName, stores: (idb.availableStores || []).length })}`);

    const evidence = buildEvidence(h, {
      scenario: 'A',
      loadMs,
      title,
      h1,
      bodyChars: bodyText.length,
      screenshot: path.relative(h.REPO, shot1),
      indexedDB: idb,
    });
    writeEvidence(h.REPO, 'scenario-a-evidence.json', evidence);
    return evidence;
  } finally {
    await h.close();
  }
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  runScenarioA().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
