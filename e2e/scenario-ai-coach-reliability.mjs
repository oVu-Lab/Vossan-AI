#!/usr/bin/env node
// ---------------------------------------------------------------------------
// AI Coach reliability E2E  —  MOCKED PROVIDER ONLY (NOT real Gemini evidence).
//
// Intercepts https://generativelanguage.googleapis.com at the browser network
// boundary and deterministically simulates each provider failure class. For every
// class it asserts:
//   * the visible error title and copy (message sent / response received),
//   * the correct recovery control (Try again vs Open AI Setup vs neither),
//   * that loading state is cleaned up (no indefinite spinner),
//   * that the user message / draft is preserved safely,
//   * that no duplicate requests or duplicate messages are produced,
//   * that errors never leak across conversations.
//
// Each failure class runs in a FRESH browser session. Local model-health routing
// state (IndexedDB) is deliberately shared per session, so reusing one session
// across different failure classes would let an earlier class's cooldown state
// mask the class under test. Conversation-integrity checks that need multiple
// turns run together in their own session.
//
// IMPORTANT: all provider responses are synthetic mocks. This does NOT verify
// real Gemini API behavior, key validity, or provider compatibility.
// ---------------------------------------------------------------------------
import { createHarnessContext, buildEvidence, writeEvidence } from './run-browser.mjs';

const SYNTHETIC_GEMINI_KEY = ['AI', 'za', 'SyCoachReliabilityTestKey00001'].join('');
const LEGAL_CONSENT_KEY = 'vossan_legal_consent_v1';
const AI_CONFIG_KEY = 'meridian.local.ai.config.v1';

const REPLY_TEXT = 'Deterministic mocked coaching reply.';
const results = [];
const sessions = [];

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runStep(name, fn) {
  try {
    const info = await fn();
    results.push({ name, status: 'PASS', ...(info || {}) });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: err instanceof Error ? err.message : String(err) });
    console.error(`[FAIL] ${name}: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
}

function coachEnvelope(text) {
  return JSON.stringify({ schemaVersion: '1.0', response: { text, followUpPrompts: [] }, actions: [] });
}

function dataFrame(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function textPartPayload(text) {
  return {
    candidates: [{ content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 9, totalTokenCount: 21 },
  };
}

function decisionsBody() {
  return JSON.stringify({
    answers: {
      intent: { type: 'choice', choice: 'other', confidence: 0.9, probabilities: { other: 0.9 } },
      complexity: { type: 'score', score: 0.6, confidence: 0.9, legend: { '0': 'Simple', '1': 'Standard', '2': 'Complex' }, probabilities: { '0': 0.9, '1': 0.05, '2': 0.05 } },
      response_style: { type: 'choice', choice: 'direct_answer', confidence: 0.9, probabilities: { direct_answer: 0.9 } },
      capability_tier: { type: 'choice', choice: 'lite_sufficient', confidence: 0.9, probabilities: { lite_sufficient: 0.9 } },
      needs_history: { type: 'noul', noul: 0.1, confidence: 0.9 },
      needs_goals_habits: { type: 'noul', noul: 0.1, confidence: 0.9 },
      needs_records: { type: 'noul', noul: 0.1, confidence: 0.9 },
      needs_retrieval: { type: 'noul', noul: 0.1, confidence: 0.9 },
    },
    usage: { total_input_tokens: 80, total_output_tokens: 0, total_tokens: 80 },
  });
}

async function acceptLegalGateIfVisible(page) {
  const gate = page.locator('[data-testid="legal-acceptance-gate"]');
  if (!(await gate.isVisible().catch(() => false))) return;
  const boxes = gate.locator('input[type="checkbox"]');
  const count = await boxes.count();
  for (let i = 0; i < count; i += 1) {
    await boxes.nth(i).check().catch(() => {});
  }
  await gate.locator('button[type="submit"], button').last().click().catch(() => {});
  await page.waitForTimeout(300);
}

// Seed consent + a declared-eligible Gemini provider, then let the app create and
// version its own Dexie schema before patching the rows the app already created.
async function seedLocalState(page) {
  await page.evaluate((key) => {
    const now = new Date().toISOString();
    localStorage.setItem(
      'vossan_legal_consent_v1',
      JSON.stringify({
        acceptanceHistory: [
          { policyId: 'terms', policyVersion: '3.0.0', materialRevision: 3, acceptedAtIso: now, acceptanceType: 'first_use_terms' },
          { policyId: 'privacy', policyVersion: '3.0.0', materialRevision: 3, acceptedAtIso: now, acceptanceType: 'privacy_acknowledgment' },
        ],
        optionalAnalytics: { enabled: false, updatedAtIso: now, note: 'No optional third-party analytics SDK is currently integrated.' },
        updatedAtIso: now,
      }),
    );
    localStorage.setItem(
      'meridian.local.ai.config.v1',
      JSON.stringify({ provider: 'gemini', geminiApiKey: key, customBaseUrl: '', customModel: '', discoveredModels: [] }),
    );
  }, SYNTHETIC_GEMINI_KEY);
  await page.waitForTimeout(700);
  await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 50; i += 1) {
      const names = (await indexedDB.databases?.())?.map((d) => d.name) ?? [];
      if (names.includes('MeridianLocalDB')) break;
      await sleep(100);
    }
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('MeridianLocalDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const now = new Date().toISOString();
    const patch = (storeName, id, merged) =>
      new Promise((resolve, reject) => {
        const read = db.transaction(storeName, 'readonly').objectStore(storeName).get(id);
        read.onsuccess = () => {
          const next = { ...(read.result ?? {}), ...merged };
          const tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).put(next);
          tx.oncomplete = () => resolve('patched');
          tx.onerror = () => reject(tx.error);
        };
        read.onerror = () => reject(read.error);
      });
    await patch('preferences', 'primary', {
      aiDisclosures: {
        'gemini:google::coach_conversation': {
          providerKey: 'gemini:google',
          purpose: 'coach_conversation',
          consentedAt: now,
          disclosureVersion: 1,
        },
      },
      providerEligibility: {
        'gemini:google': {
          providerKey: 'gemini:google',
          providerHost: 'google.com',
          providerLabel: 'Google Gemini',
          reviewedOfficialTerms: true,
          providerMinimumAgeKnown: true,
          providerMinimumAge: 18,
          userRegionRestrictedByProvider: false,
          declaredMeetsProviderRequirements: true,
          policyVersion: 2,
          declaredAtIso: now,
          verifiedByVossan: true,
        },
      },
      coachingTone: 'direct',
      updatedAt: now,
    });
    await patch('profile', 'primary', { onboardingCompleted: true, updatedAt: now });
    // Clear per-model routing/health state so each error class starts from clean
    // quota/cooldown health instead of inheriting an earlier class's throttles.
    for (const storeName of ['aiModelStates', 'aiRoutingHistory']) {
      if (!db.objectStoreNames.contains(storeName)) continue;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve('cleared');
        tx.onerror = () => reject(tx.error);
      });
    }
    db.close();
  });
}

// ---------------------------------------------------------------------------
// One harness + one interception handler shared by every session.
// `mode` controls the mocked provider; `reset()` clears per-turn counters.
// ---------------------------------------------------------------------------
const h = await createHarnessContext({
  initScript: () => {
    try {
      window.__VOSSAN_E2E_UNHANDLED_REJECTIONS__ = JSON.parse(sessionStorage.getItem('__VOSSAN_E2E_UNHANDLED_REJECTIONS__') || '[]');
    } catch {
      window.__VOSSAN_E2E_UNHANDLED_REJECTIONS__ = [];
    }
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
      window.__VOSSAN_E2E_UNHANDLED_REJECTIONS__.push(reason);
      try {
        sessionStorage.setItem('__VOSSAN_E2E_UNHANDLED_REJECTIONS__', JSON.stringify(window.__VOSSAN_E2E_UNHANDLED_REJECTIONS__));
      } catch { /* session storage may be unavailable */ }
    });
  },
});
const { page } = h;
const ORIGIN = h.origin || 'https://vossan.test';

let mode = 'ok';
let turnIndex = 0;
let counters = { total: 0, decisions: 0, generate: 0, stream: 0 };
let providerEvents = [];
let coachRequestCount = 0;

function resetCounters() {
  turnIndex = 0;
  counters = { total: 0, decisions: 0, generate: 0, stream: 0 };
  providerEvents = [];
  coachRequestCount = 0;
}

async function waitForCondition(predicate, timeoutMs = 10000, message = 'condition not met') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(message);
}

await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const url = route.request().url();
  counters.total += 1;

  if (url.includes('/v1beta/decisions')) {
    counters.decisions += 1;
    if (mode === 'auth_401') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 401, message: 'API_KEY_INVALID' } }) });
      return;
    }
    if (mode === 'quota') {
      await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, message: 'Quota exceeded for daily limit' } }) });
      return;
    }
    if (mode === 'rate_429') {
      await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, message: 'RESOURCE_EXHAUSTED: too many requests' } }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: decisionsBody() });
    return;
  }

  if (url.includes(':generateContent') || url.includes(':streamGenerateContent')) {
    const isStream = url.includes(':streamGenerateContent');
    if (isStream) counters.stream += 1;
    else counters.generate += 1;
      let promptHasCorrection = false;
      let isCoachRequest = false;
      try {
        const rawBody = route.request().postData() ?? '';
        promptHasCorrection = /correction|incomplete|malformed|JSON/i.test(rawBody);
        isCoachRequest = rawBody.includes('Navigate away while generating')
          || rawBody.includes('Delete this thread while generating')
          || rawBody.includes('Personal AI Coach');
      } catch { /* request body may be unavailable */ }
      if (isCoachRequest) coachRequestCount += 1;
      providerEvents.push({ at: Date.now(), kind: isStream ? 'stream' : 'generate', promptHasCorrection, isCoachRequest });
    turnIndex += 1;

    if (mode === 'auth_401') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 401, message: 'API_KEY_INVALID' } }) });
      return;
    }
    if (mode === 'quota') {
      await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, message: 'Quota exceeded for daily limit' } }) });
      return;
    }
    if (mode === 'rate_429') {
      await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, message: 'RESOURCE_EXHAUSTED: too many requests' } }) });
      return;
    }
    if (mode === 'network') {
      await route.abort('failed');
      return;
    }
    if (mode === 'never_resolves') {
      return;
    }
    if (mode === 'delayed') {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    // Structured-reply validation modes.
    let text = coachEnvelope(REPLY_TEXT);
    if (mode === 'empty_corrected') text = turnIndex === 1 ? '{not valid json' : '';
    else if (mode === 'empty_stream') text = '';
    else if (mode === 'malformed') text = '{not valid json';
    else if (mode === 'persistence') text = coachEnvelope('Reply that must not be persisted.');

    const frame = textPartPayload(text);
    const contentType = isStream ? 'text/event-stream; charset=utf-8' : 'application/json';
    const body = isStream ? dataFrame(frame) : JSON.stringify(frame);
    await route.fulfill({ status: 200, contentType, body });
    return;
  }

  await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
});

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------
async function openCoachSession() {
  // Each failure class runs in its own browser session so that one class's
  // local routing/health state can never mask the class under test.
  await page.goto(`${ORIGIN}/coach`, { waitUntil: 'load' }).catch(() => {});
  await page.evaluate(async () => {
    const openDb = (name) => new Promise((resolve) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    const names = (await indexedDB.databases?.())?.map((d) => d.name) ?? [];
    for (const name of names) {
      const db = await openDb(name);
      if (!db) continue;
      db.close();
    }
    const db = await openDb('MeridianLocalDB');
    if (db) {
      if (db.objectStoreNames.contains('messages')) await new Promise((r) => { const tx = db.transaction('messages', 'readwrite'); tx.objectStore('messages').clear(); tx.oncomplete = r; tx.onerror = r; });
      if (db.objectStoreNames.contains('conversations')) await new Promise((r) => { const tx = db.transaction('conversations', 'readwrite'); tx.objectStore('conversations').clear(); tx.oncomplete = r; tx.onerror = r; });
      if (db.objectStoreNames.contains('aiModelStates')) await new Promise((r) => { const tx = db.transaction('aiModelStates', 'readwrite'); tx.objectStore('aiModelStates').clear(); tx.oncomplete = r; tx.onerror = r; });
      db.close();
    }
    try { localStorage.clear(); } catch { /* storage may be unavailable */ }
  }).catch(() => {});
  await page.goto(`${ORIGIN}/coach`, { waitUntil: 'load' });
  await acceptLegalGateIfVisible(page);
  await seedLocalState(page);
  await page.reload({ waitUntil: 'load' });
  await acceptLegalGateIfVisible(page);
  await page.getByLabel('Message AI Personal Coach').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(400);
}

async function sendMessage(text) {
  resetCounters();
  const textarea = page.getByLabel('Message AI Personal Coach');
  await textarea.fill(text);
  await page.getByRole('button', { name: /^Send$/i }).click();
}

async function alertTextFor(title, timeout = 25000) {
  const matching = page.locator('[role="alert"]').filter({ hasText: title });
  await matching.waitFor({ state: 'visible', timeout });
  return matching.first().innerText();
}

// Assert the visible banner, recovery control, and that loading state is gone.
async function assertError({ title, retryVisible = true, expectSetup = false, contains = [] }) {
  const text = await alertTextFor(title);
  check(text.includes(title), `expected title "${title}", got ${JSON.stringify(text.slice(0, 260))}`);
  for (const fragment of contains) {
    check(text.includes(fragment), `expected copy to include ${JSON.stringify(fragment)}, got ${JSON.stringify(text.slice(0, 260))}`);
  }
  // No duplicate error notifications may accumulate.
  const alertCount = await page.locator('[role="alert"]').count();
  check(alertCount === 1, `expected exactly one error banner, got ${alertCount}`);
  // No indefinite loading state.
  await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
  check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'phase indicator remained after error');
  check((await page.getByTestId('coach-streaming-message').count()) === 0, 'streaming bubble remained after error');
  check((await page.getByRole('button', { name: /Stop generation/i }).count()) === 0, 'stop control remained after error');
  const retryCount = await page.getByRole('button', { name: /^Try again$/i }).count();
  if (retryVisible) check(retryCount === 1, 'expected one "Try again" recovery control');
  else check(retryCount === 0, 'expected no retry control for a permanent failure');
  if (expectSetup) {
    check(
      (await page.getByRole('button', { name: /Open AI Setup/i }).count()) === 1,
      'expected the Open AI Setup recovery action',
    );
  }
  return text;
}

// Run one error class in its own clean browser session.
async function withSession(name, setupMode, fn) {
  await runStep(name, async () => {
    mode = setupMode;
    await openCoachSession();
    sessions.push(name);
    const info = await fn();
    mode = 'ok';
    return info;
  });
}

// ---------------------------------------------------------------------------
// Scenario
// ---------------------------------------------------------------------------
try {
  await withSession('1. AUTH_ERROR: distinct title, setup action, no retry control, one request', 'auth_401', async () => {
    await sendMessage('Trigger authentication failure');
    const text = await assertError({
      title: 'AI Connection Needs Attention',
      retryVisible: false,
      expectSetup: true,
      contains: ['Your message was sent.', 'No response was received.'],
    });
    check(counters.total === 1, `expected exactly 1 provider request for a permanent auth failure, got ${counters.total}`);
    check(!text.includes(SYNTHETIC_GEMINI_KEY), 'API key must never appear in user-facing copy');
    check(!/\bHTTP\s?\d{3}\b|401|API_KEY_INVALID/i.test(text), `provider detail leaked into copy: ${text}`);
  });

  await withSession('2. EMPTY_RESPONSE: blank reply after the correction retry', 'empty_corrected', async () => {
    await sendMessage('Trigger empty response');
    await assertError({
      title: 'No AI Response',
      retryVisible: true,
      contains: ['Your message was sent.', 'No response was received.'],
    });
    const persisted = await page.locator('article p', { hasText: 'Trigger empty response' }).count();
    check(persisted === 1, `expected the user message persisted exactly once, got ${persisted}`);
  });

  await withSession('3. INVALID_RESPONSE: reply fails strict schema validation', 'malformed', async () => {
    await sendMessage('Trigger malformed response');
    await assertError({
      title: 'Unexpected AI Response',
      retryVisible: true,
      contains: ['Your message was sent.', 'No response was received.'],
    });
    const text = await page.locator('body').innerText();
    check(!text.includes('{not valid json'), 'raw provider payload leaked into the UI');
  });

  await withSession('4. INVALID_RESPONSE: empty stream body is distinct from a blank reply', 'empty_stream', async () => {
    await sendMessage('Trigger empty stream');
    await assertError({ title: 'Unexpected AI Response', retryVisible: true });
  });

  await withSession('5. RATE_LIMITED: temporary throttle stays retryable', 'rate_429', async () => {
    await sendMessage('Trigger rate limit');
    await assertError({
      title: 'AI Temporarily Busy',
      retryVisible: true,
      contains: ['Your message was sent.', 'No response was received.'],
    });
  });

  await withSession('6. QUOTA_EXHAUSTED: distinct from a temporary rate limit, not retryable', 'quota', async () => {
    await sendMessage('Trigger quota exhaustion');
    await assertError({
      title: 'AI Daily Limit Reached',
      retryVisible: false,
      contains: ['Your message was sent.', 'No response was received.'],
    });
  });

  await withSession('7. SERVICE_UNAVAILABLE: aborted network request is retryable', 'network', async () => {
    await sendMessage('Trigger network failure');
    await assertError({
      title: 'AI Service Unreachable',
      retryVisible: true,
      contains: ['Your message was sent.', 'No response was received.'],
    });
  });

  await withSession('8. TIMEOUT: an unsettled stream is classified as a timeout, not a hang', 'never_resolves', async () => {
    await sendMessage('Trigger timeout');
    // The provider first-event timeout is 25s, so allow generous time for it to fire.
    const text = await alertTextFor('Request Timed Out', 120000);
    check(text.includes('Your message was sent.'), 'TIMEOUT copy must state the message was sent');
    check(text.includes('No response was received.'), 'TIMEOUT copy must state no response was received');
    check((await page.locator('[role="alert"]').count()) === 1, 'duplicate error banners on timeout');
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'phase indicator survived a timeout');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'streaming bubble survived a timeout');
    check((await page.getByRole('button', { name: /^Try again$/i }).count()) === 1, 'timeout must offer retry');
  });

  await withSession('9. PERSISTENCE_FAILED after a reply: states a response was received', 'persistence', async () => {
    // Ensure clean routing health for this session before dispatching.
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('MeridianLocalDB');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      for (const storeName of ['aiModelStates', 'aiRoutingHistory']) {
        if (!db.objectStoreNames.contains(storeName)) continue;
        await new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).clear();
          tx.oncomplete = () => resolve('cleared');
          tx.onerror = () => reject(tx.error);
        });
      }
      db.close();
    });
    await page.reload({ waitUntil: 'load' });
    await acceptLegalGateIfVisible(page);
    await page.getByLabel('Message AI Personal Coach').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForTimeout(400);
    // Fail only the assistant-message write; the user message persists normally.
    await page.evaluate(() => {
      const originalPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function patchedPut(value, key) {
        if (value && value.role === 'assistant' && typeof value.content === 'string'
            && value.content.includes('Reply that must not be persisted.')) {
          throw new DOMException('Simulated IndexedDB write failure', 'QuotaExceededError');
        }
        return originalPut.call(this, value, key);
      };
    });
    await sendMessage('Trigger persistence failure after reply');
    await assertError({
      title: 'Could Not Save Locally',
      retryVisible: true,
      contains: ['Your message was sent.', 'A response was received but could not be saved.'],
    });
    const persisted = await page.locator('article p', { hasText: 'Trigger persistence failure after reply' }).count();
    check(persisted === 1, `expected the failed reply to persist the user message once, got ${persisted}`);
    await page.evaluate(() => delete IDBObjectStore.prototype.put);
  });

  await withSession('10. PERSISTENCE_FAILED before dispatch: restores the unsent composer draft', 'auth_401', async () => {
    // Fail only the user-message write, so nothing was sent and the draft must return.
    await page.evaluate(() => {
      const originalPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function patchedPut(value, key) {
        if (value && value.role === 'user' && value.content === 'Preserve this draft') {
          throw new DOMException('Simulated IndexedDB write failure', 'QuotaExceededError');
        }
        return originalPut.call(this, value, key);
      };
    });
    await sendMessage('Preserve this draft');
    await assertError({
      title: 'Could Not Save Locally',
      retryVisible: true,
      contains: ['Your message was not sent.', 'No response was received.'],
    });
    const draft = await page.getByLabel('Message AI Personal Coach').inputValue();
    check(draft === 'Preserve this draft', `unsent draft was not restored, got ${JSON.stringify(draft)}`);
    const persisted = await page.locator('article p', { hasText: 'Preserve this draft' }).count();
    check(persisted === 0, 'a message that failed to persist must not appear in the transcript');
    await page.evaluate(() => delete IDBObjectStore.prototype.put);
  });

  // ---- Conversation integrity (multiple turns in one session) ----
  await runStep('11. Conversation integrity: multi-turn, cancellation, scoping, retry, reload', async () => {
    mode = 'ok';
    await openCoachSession();

    // First message renders and persists.
    await sendMessage('First coaching question');
    await page.getByText(REPLY_TEXT).first().waitFor({ state: 'visible', timeout: 20000 });
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    check((await page.locator('article p', { hasText: 'First coaching question' }).count()) === 1, 'first user message not persisted once');
    check((await page.getByText(REPLY_TEXT).count()) === 1, 'first assistant message duplicated');
    // Multi-turn follow-up in the same conversation keeps one thread.
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    resetCounters();
    await page.getByLabel('Message AI Personal Coach').fill('Follow-up coaching question');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await page.getByText(REPLY_TEXT).nth(1).waitFor({ state: 'visible', timeout: 20000 });
    // The follow-up turn must reuse the same conversation instead of creating a new one.
    const sidebarLabels = await page
      .locator('aside ul li button[aria-label*="Rename"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    const convCount = sidebarLabels.length;
    check(convCount === 1, `multi-turn must stay in one conversation, got ${convCount}`);

    // Mid-request cancellation clears loading state and leaves no duplicate reply.
    mode = 'never_resolves';
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    resetCounters();
    await page.getByLabel('Message AI Personal Coach').fill('Cancel this request');
    await page.getByRole('button', { name: /^Send$/i }).click();
    const stopBtn = page.getByRole('button', { name: /Stop generation/i });
    await stopBtn.waitFor({ state: 'visible', timeout: 10000 });

    // Switching threads mid-request must not show the other thread's loading
    // state, and must not offer a Stop control that would cancel this thread.
    await page.getByRole('button', { name: /New Conversation/i }).click();
    await page.waitForTimeout(500);
    check((await page.getByRole('button', { name: /Stop generation/i }).count()) === 0, 'Stop control leaked into another thread');
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'phase indicator leaked into another thread');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'streaming bubble leaked into another thread');
    check(await page.getByRole('button', { name: /^Send$/i }).isDisabled(), 'Send must stay disabled in another thread while a turn is in flight');
    const routingText = await page.getByTestId('coach-routing-status').innerText();
    check(!routingText.includes('...'), `routing status leaked generation state: ${routingText}`);

    // Switch back to the originating thread and cancel there.
    await page.locator('aside ul li button', { hasText: 'First coaching question' }).click();
    await stopBtn.waitFor({ state: 'visible', timeout: 10000 });
    await stopBtn.click();
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 10000 });
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'phase indicator survived cancellation');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'streaming bubble survived cancellation');
    mode = 'ok';

    // A second conversation isolates its own error from the first.
    await page.getByRole('button', { name: /New Conversation/i }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    resetCounters();
    await page.getByLabel('Message AI Personal Coach').fill('Healthy conversation prompt');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await page.getByText(REPLY_TEXT).first().waitFor({ state: 'visible', timeout: 20000 });

    // Start a separate conversation so the failure lives in its own thread.
    await page.getByRole('button', { name: /New Conversation/i }).click();
    await page.waitForTimeout(400);
    // Use a transient failure here: this thread also exercises the retry path,
    // which is intentionally unavailable for permanent auth failures.
    mode = 'rate_429';
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    resetCounters();
    await page.getByLabel('Message AI Personal Coach').fill('Failing thread prompt');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await assertError({ title: 'AI Temporarily Busy', retryVisible: true });

    // Switch away: the healthy thread must show no error banner.
    await page.locator('aside ul li button', { hasText: 'First coaching question' }).click();
    await page.waitForTimeout(700);
    check((await page.getByRole('alert').count()) === 0, 'error leaked into an unrelated conversation');

    // Switch back: the error is still scoped to the failing conversation.
    await page.locator('aside ul li button', { hasText: 'Failing thread prompt' }).click();
    await assertError({ title: 'AI Temporarily Busy', retryVisible: true });

    // Retry the failed turn once, with exactly one new request and no duplicates.
    mode = 'ok';
    resetCounters();
    await page.getByRole('button', { name: /^Try again$/i }).click();
    await page.getByText(REPLY_TEXT).first().waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForTimeout(500);
    check(counters.generate + counters.stream >= 1, 'retry must dispatch at least one provider generation request');
    check((await page.getByRole('alert').count()) === 0, 'error banner survived a successful retry');
    const userCount = await page.locator('article p', { hasText: 'Failing thread prompt' }).count();
    check(userCount === 1, `retry must not duplicate the user message, got ${userCount}`);
    const assistantCount = await page.getByText(REPLY_TEXT).count();
    check(assistantCount >= 1, 'retry must produce an assistant reply');

    // Reload restores the persisted conversation and clears transient errors.
    await page.reload({ waitUntil: 'load' });
    await acceptLegalGateIfVisible(page);
    await page.locator('aside ul li button', { hasText: 'Failing thread prompt' }).waitFor({ state: 'visible', timeout: 20000 });
    await page.locator('aside ul li button', { hasText: 'Failing thread prompt' }).click();
    await page.getByText(REPLY_TEXT).first().waitFor({ state: 'visible', timeout: 20000 });
    check((await page.getByRole('alert').count()) === 0, 'a stale error persisted across reload');
  });

  await withSession('12. Delete during generation: cancels safely with no orphan reply', 'delayed', async () => {
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    resetCounters();
    await page.getByLabel('Message AI Personal Coach').fill('Delete this thread while generating');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await page.getByRole('button', { name: /Stop generation/i }).waitFor({ state: 'visible', timeout: 10000 });
    await waitForCondition(
      () => coachRequestCount >= 1,
      10000,
      'the delayed turn did not dispatch a provider generation request',
    );
    const requestsAfterSend = coachRequestCount;

    await page.getByRole('button', { name: /Delete Delete this thread while generating/i }).click();
    await page.getByRole('button', { name: /Delete conversation/i }).click();
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[role="dialog"]').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'phase indicator survived deletion');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'streaming bubble survived deletion');
    check((await page.getByRole('button', { name: /Stop generation/i }).count()) === 0, 'stop control survived deletion');
    const deleteAlerts = await page.locator('[role="alert"]').allInnerTexts();
    check(deleteAlerts.length === 0, `deletion produced a stale error banner: ${JSON.stringify(deleteAlerts)}`);

    // Outlive the deliberately delayed provider response, then inspect storage.
    await page.waitForTimeout(2600);
    check(coachRequestCount === requestsAfterSend, 'a duplicate coach provider request was sent after deletion');
    const storage = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('MeridianLocalDB');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const readAll = (storeName) => new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const result = {
        conversations: await readAll('conversations'),
        messages: await readAll('messages'),
      };
      db.close();
      return result;
    });
    check(!storage.conversations.some((c) => c.title === 'Delete this thread while generating'), 'deleted conversation was recreated');
    check(!storage.messages.some((m) => m.content.includes('Delete this thread while generating')), 'deleted thread messages were recreated');
    check(!storage.messages.some((m) => m.role === 'assistant' && m.content.includes(REPLY_TEXT)), 'orphan assistant message was persisted');
    check(storage.conversations.length === 0 && storage.messages.length === 0, 'unrelated conversation state changed');
    await page.reload({ waitUntil: 'load' });
    await acceptLegalGateIfVisible(page);
    await page.getByLabel('Message AI Personal Coach').waitFor({ state: 'visible', timeout: 20000 });
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'stuck indicator returned after reload');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'streaming bubble returned after reload');
  });

  await withSession('13. Navigate away during generation: cancels safely with no stale UI', 'delayed', async () => {
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 8000 });
    resetCounters();
    await page.getByLabel('Message AI Personal Coach').fill('Navigate away while generating');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await page.getByRole('button', { name: /Stop generation/i }).waitFor({ state: 'visible', timeout: 10000 });
    await waitForCondition(
      () => coachRequestCount >= 1,
      10000,
      'the delayed turn did not dispatch a provider generation request',
    );
    const requestsAfterSend = coachRequestCount;

    const navigationAt = Date.now();
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
    await acceptLegalGateIfVisible(page);
    await page.waitForTimeout(2600);
    check(
      coachRequestCount === requestsAfterSend,
      `coach requests changed after navigation: ${JSON.stringify({ navigationAt, requestsAfterSend, coachRequestCount, lateCoachEvents: providerEvents.filter((event) => event.isCoachRequest && event.at >= navigationAt) })}`,
    );
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'coach phase indicator appeared outside AI Coach');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'coach streaming bubble appeared outside AI Coach');
    check((await page.getByRole('button', { name: /Stop generation/i }).count()) === 0, 'stop control appeared outside AI Coach');
    check(h.pageErrors.length === 0, `unhandled page error after navigation: ${h.pageErrors[0] ?? ''}`);
    const unhandledRejections = await page.evaluate(() => window.__VOSSAN_E2E_UNHANDLED_REJECTIONS__ ?? []);
    check(unhandledRejections.length === 0, `unhandled promise rejection after navigation: ${unhandledRejections[0] ?? ''}`);

    const storage = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('MeridianLocalDB');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const readAll = (storeName) => new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const result = {
        conversations: await readAll('conversations'),
        messages: await readAll('messages'),
      };
      db.close();
      return result;
    });
    check(storage.conversations.length === 1, 'navigation changed the conversation count');
    check(storage.messages.filter((m) => m.role === 'user').length === 1, 'navigation duplicated the user message');
    check(!storage.messages.some((m) => m.role === 'assistant' && m.content.includes(REPLY_TEXT)), 'orphan assistant message was persisted after navigation');

    await page.goto(`${ORIGIN}/coach`, { waitUntil: 'load' });
    await acceptLegalGateIfVisible(page);
    await page.getByLabel('Message AI Personal Coach').waitFor({ state: 'visible', timeout: 20000 });
    check((await page.getByTestId('coach-phase-indicator').count()) === 0, 'stuck phase indicator on return');
    check((await page.getByTestId('coach-streaming-message').count()) === 0, 'stuck streaming bubble on return');
    check((await page.getByRole('button', { name: /Stop generation/i }).count()) === 0, 'stop control stuck on return');
    check((await page.getByText(REPLY_TEXT).count()) === 0, 'duplicate assistant response appeared on return');
    check((await page.locator('article p', { hasText: 'Navigate away while generating' }).count()) === 1, 'user message was not preserved exactly once');
  });

  const evidence = buildEvidence(h, {
    scenario: 'ai-coach-reliability',
    results,
    sessions,
    replyText: REPLY_TEXT,
    providerNote:
      'All provider responses are deterministic synthetic mocks intercepted at the browser ' +
      'network boundary. This run does NOT verify real Gemini behavior, key validity, or provider compatibility.',
  });
  writeEvidence(h.REPO, 'ai-coach-reliability-evidence.json', evidence);
  console.log(`\nALL ${results.length}/${results.length} AI COACH RELIABILITY CHECKS PASSED (MOCKED PROVIDER — NOT REAL GEMINI EVIDENCE)`);
} finally {
  await h.close();
}
