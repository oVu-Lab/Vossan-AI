#!/usr/bin/env node
// Browser E2E Verification: Full Gemini Integration (Test Connection, Eligibility, Disclosure,
// Onboarding + Settings, Gemini 3.x thinking parts, multi-line SSE, >6k follow-up prompts,
// conversation switching, reload persistence, cancellation, error scoping, and error recovery).
// Intercepts https://generativelanguage.googleapis.com at the browser network boundary with
// deterministic synthetic mocks (no production credentials, no secrets in logs or screenshots).
import { createHarnessContext } from './run-browser.mjs';

const SYNTHETIC_AQ_KEY = 'AQ.Ab8RN6SyntheticBrowserE2EKey9876543210';
const SYNTHETIC_AIZA_KEY = ['AI', 'za', 'SySyntheticBrowserE2EKey00000001'].join('');
const INVALID_KEY = 'AQ.Ab8RN6InvalidTestKey000000000000000';
const results = [];

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runStep(name, fn) {
  try {
    const info = await fn();
    results.push({ name, status: 'PASS', info: info ?? {} });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: err instanceof Error ? err.message : String(err) });
    console.error(`[FAIL] ${name}: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
}

function buildCoachEnvelope(text, followUpPrompts = ['What should I focus on next?']) {
  return JSON.stringify({
    schemaVersion: '1.0',
    response: {
      text,
      followUpPrompts,
    },
    actions: [],
  });
}

function toGeminiThoughtAndMultilineSse(textPayload) {
  const half = Math.max(1, Math.floor(textPayload.length / 2));
  const part1 = textPayload.slice(0, half);
  const part2 = textPayload.slice(half);
  const thoughtFrame = `data: ${JSON.stringify({
    candidates: [{ content: { parts: [{ thought: true, text: 'INTERNAL_THOUGHT_MUST_NOT_APPEAR' }] } }],
  })}\n\n`;
  const prettyChunk1 = JSON.stringify(
    { candidates: [{ content: { parts: [{ text: part1 }] } }] },
    null,
    2,
  );
  const multilineFrame1 =
    prettyChunk1
      .split('\n')
      .map((line) => `data: ${line}`)
      .join('\n') + '\n\n';
  const frame2 = `data: ${JSON.stringify({
    candidates: [{ content: { parts: [{ text: part2 }] } }],
    usageMetadata: { promptTokenCount: 24, candidatesTokenCount: 18, totalTokenCount: 42 },
  })}\n\n`;
  return thoughtFrame + multilineFrame1 + frame2;
}

async function acceptLegalGateIfVisible(page) {
  if (await page.locator('[data-testid="legal-acceptance-gate"]').isVisible().catch(() => false)) {
    const boxes = page.locator('[data-testid="legal-acceptance-gate"] input[type="checkbox"]');
    const count = await boxes.count();
    for (let i = 0; i < count; i += 1) {
      await boxes.nth(i).check();
    }
    await page
      .locator('[data-testid="legal-acceptance-gate"] button[type="submit"], [data-testid="legal-acceptance-gate"] button')
      .last()
      .click();
    await page.waitForTimeout(300);
  }
}

const h = await createHarnessContext({ name: 'gemini-recovery' });
const { page } = h;
const ORIGIN = h.origin || 'https://vossan.test';

let streamBehavior = 'normal';
let generateBehavior = 'normal';
let geminiCalls = [];
let streamPayloads = [];

await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const req = route.request();
  const url = req.url();
  const headers = req.headers();
  const postData = req.postData() ?? '';

  geminiCalls.push({
    url,
    hasApiKeyHeader: Boolean(headers['x-goog-api-key']),
    apiKeyInUrl:
      url.includes(SYNTHETIC_AQ_KEY) || url.includes(SYNTHETIC_AIZA_KEY) || url.includes(INVALID_KEY),
    hasVossanCsrfHeader: Boolean(headers['x-meridian-csrf-token'] || headers['x-meridian-ai-request']),
    postData,
  });

  if (url.includes('/v1beta/decisions')) {
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 403, message: 'PERMISSION_DENIED for gemini-decision-1' },
      }),
    });
    return;
  }

  if (url.includes(':generateContent')) {
    await new Promise((r) => setTimeout(r, 80));
    const apiKey = headers['x-goog-api-key'];
    if (generateBehavior === 'thinking_400_then_ok') {
      const parsed = JSON.parse(postData || '{}');
      if (parsed.generationConfig?.thinkingConfig) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 400, message: 'INVALID_ARGUMENT: thinkingConfig not supported on this model' },
          }),
        });
        return;
      }
      generateBehavior = 'normal';
    }

    if (apiKey !== SYNTHETIC_AQ_KEY && apiKey !== SYNTHETIC_AIZA_KEY) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 400, message: 'API key not valid. Please pass a valid API key.' },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'INTERNAL_TEST_THOUGHT' },
                { text: 'ready' },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 1, totalTokenCount: 9 },
      }),
    });
    return;
  }

  if (url.includes(':streamGenerateContent')) {
    streamPayloads.push(postData);

    if (streamBehavior === 'slow_cancel') {
      await new Promise((r) => setTimeout(r, 4000));
      await route.abort('aborted').catch(() => {});
      return;
    }

    if (streamBehavior === 'slow_503') {
      await new Promise((r) => setTimeout(r, 500));
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 503, message: 'Service temporarily overloaded' } }),
      });
      return;
    }

    if (streamBehavior === 'auth_401') {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 401, message: 'API_KEY_INVALID' } }),
      });
      return;
    }

    await new Promise((r) => setTimeout(r, 80));
    let replyText = 'First Gemini 3 coaching reply received cleanly.';
    if (postData.includes('LONG_TAIL_MARKER_2026')) {
      replyText = 'Long follow-up received with full history and tail preserved.';
    } else if (postData.includes('Conversation B prompt')) {
      replyText = 'Reply strictly scoped to Conversation B.';
    } else if (postData.includes('Retry after error prompt')) {
      replyText = 'Recovered cleanly on retry without duplicate user message.';
    }

    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: toGeminiThoughtAndMultilineSse(buildCoachEnvelope(replyText)),
    });
    return;
  }

  await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
});

try {
  // 0. AI Coach before completing Gemini 18+ eligibility shows clear explanation + Open AI Setup button (0 outbound calls)
  await runStep('0. AI Coach blocks cleanly with GEMINI_ELIGIBILITY_REQUIRED message and navigates to /ai-setup#gemini-eligibility (0 outbound calls)', async () => {
    await page.goto(`${ORIGIN}/coach`, { waitUntil: 'networkidle' });
    await acceptLegalGateIfVisible(page);

    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.waitFor({ state: 'visible', timeout: 10000 });
    await textarea.fill('Can you help me review my morning habits?');
    await page.getByRole('button', { name: /^Send$/i }).click();

    await page.getByText('Gemini Eligibility Required').waitFor({ state: 'visible', timeout: 5000 });
    await page
      .getByText(/Gemini is unavailable because the required 18\+ eligibility confirmation has not been completed/i)
      .waitFor({ state: 'visible', timeout: 5000 });
    check(geminiCalls.length === 0, `Expected 0 outbound Gemini calls when eligibility missing, got ${geminiCalls.length}`);
    // Loading state must not remain stuck on Stop
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 5000 });

    const setupBtn = page.getByRole('button', { name: /Open AI Setup/i });
    await setupBtn.waitFor({ state: 'visible', timeout: 5000 });
    await setupBtn.click();
    await page.waitForURL(/\/ai-setup#gemini-eligibility$/, { timeout: 10000 });
    await page.locator('#gemini-eligibility').waitFor({ state: 'visible', timeout: 10000 });
  });

  // 1. Test Connection blocks before 18+ check with clear inline notice, Review button, and focus on click (0 outbound calls)
  await runStep('1. /ai-setup explains 18+ eligibility inline and on Test Connection click (0 outbound calls)', async () => {
    await page.locator('[data-testid="gemini-eligibility-inline-notice"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="review-gemini-eligibility-btn"]').waitFor({ state: 'visible', timeout: 5000 });

    await page.locator('#gemini-api-key-input').fill(SYNTHETIC_AQ_KEY);
    await page.getByText(/Confirm 18\+ eligibility above/i).waitFor({ state: 'visible', timeout: 5000 });

    const testBtn = page.getByRole('button', { name: /Test Connection/i });
    check(!(await testBtn.isDisabled()), 'Test Connection button should remain clickable to explain eligibility requirement');
    await testBtn.click();

    const statusBox = page.locator('[data-testid="ai-connection-status"]');
    await statusBox.waitFor({ state: 'visible', timeout: 5000 });
    const txt = await statusBox.textContent();
    check(txt && /Gemini Eligibility Required/i.test(txt), `Expected Gemini Eligibility Required heading, got: ${txt}`);
    check(
      txt && /18\+ eligibility confirmation has not been completed/i.test(txt),
      `Expected clear 18+ eligibility explanation, got: ${txt}`,
    );
    const checkboxFocused = await page
      .locator('[data-testid="gemini-provider-terms-checkbox"]')
      .evaluate((el) => document.activeElement === el);
    check(checkboxFocused, 'Expected clicking Test Connection without eligibility to focus the 18+ checkbox');
    check(geminiCalls.length === 0, `Expected 0 outbound calls before eligibility confirmation, got ${geminiCalls.length}`);
  });

  // 2. One-step 18+ checkbox + Test Connection -> Disclosure -> thinkingConfig 400 retry -> Connected
  await runStep('2. Checking 18+ + clicking Test Connection saves eligibility, prompts disclosure, retries thinkingConfig 400, and connects with AQ. key', async () => {
    generateBehavior = 'thinking_400_then_ok';
    await page.locator('[data-testid="gemini-provider-terms-checkbox"]').check();
    await page.getByRole('button', { name: /Test Connection/i }).click();

    const continueBtn = page.getByRole('button', { name: /^Continue$/i });
    await continueBtn.waitFor({ state: 'visible', timeout: 5000 });
    check(geminiCalls.length === 0, 'Must not call Gemini before disclosure consent');

    await continueBtn.click();

    const statusBox = page.locator('[data-testid="ai-connection-status"]');
    await statusBox.waitFor({ state: 'visible', timeout: 10000 });
    const statusText = await statusBox.textContent();
    check(statusText && /Gemini Connected/i.test(statusText), `Expected Gemini Connected, got: ${statusText}`);
    await page.getByRole('button', { name: /Re-test Connection/i }).waitFor({ state: 'visible', timeout: 5000 });

    check(geminiCalls.length === 2, `Expected 2 calls (initial 400 thinkingConfig + 1 clean retry), got ${geminiCalls.length}`);
    for (const c of geminiCalls) {
      check(c.hasApiKeyHeader, 'Missing x-goog-api-key header');
      check(!c.apiKeyInUrl, 'API key leaked into URL');
      check(!c.hasVossanCsrfHeader, 'Vossan CSRF header leaked to Google');
    }
  });

  // 3. Invalid key shows classified auth error, does not report connected, and updating to AIza key succeeds
  await runStep('3. Invalid key fails cleanly with classified error; updating to AIza key succeeds', async () => {
    await page.locator('#gemini-api-key-input').fill(INVALID_KEY);
    await page.getByRole('button', { name: /Test Connection/i }).click();

    const statusBox = page.locator('[data-testid="ai-connection-status"]');
    await statusBox.waitFor({ state: 'visible', timeout: 10000 });
    const badText = await statusBox.textContent();
    check(badText && /Connection Failed/i.test(badText), `Expected Connection Failed, got: ${badText}`);
    check(badText && !badText.includes(INVALID_KEY), 'Invalid API key leaked in UI');

    // Update to valid AIza key
    await page.locator('#gemini-api-key-input').fill(SYNTHETIC_AIZA_KEY);
    await page.getByRole('button', { name: /Test Connection/i }).click();
    await page.getByRole('button', { name: /Re-test Connection/i }).waitFor({ state: 'visible', timeout: 10000 });
    const goodText = await statusBox.textContent();
    check(goodText && /Gemini Connected/i.test(goodText), `Expected Gemini Connected after key update, got: ${goodText}`);
  });

  // 4. AI Coach first message with Gemini 3.x thought parts + multi-line SSE + Decision 1 403 fallback
  await runStep('4. AI Coach first message strips thought parts, parses multi-line SSE, and renders reply', async () => {
    await page.goto(`${ORIGIN}/coach`, { waitUntil: 'networkidle' });
    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.waitFor({ state: 'visible', timeout: 10000 });
    await textarea.fill('My first coaching question about morning habits.');
    await page.getByRole('button', { name: /^Send$/i }).click();

    await page.getByText('First Gemini 3 coaching reply received cleanly.').waitFor({ state: 'visible', timeout: 15000 });
    const bodyText = await page.locator('body').innerText();
    check(!bodyText.includes('INTERNAL_THOUGHT_MUST_NOT_APPEAR'), 'Gemini thought part leaked into Coach UI');
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 5000 });
  });

  // 5. Long (>6,000 char) follow-up preserves conversation history and tail marker
  await runStep('5. Follow-up prompt (>6,000 chars) preserves history and tail without truncation', async () => {
    streamPayloads = [];
    const textarea = page.getByLabel('Message AI Personal Coach');
    const longFollowUp = `${'Detailed weekly context note. '.repeat(230)}\nLONG_TAIL_MARKER_2026`;
    await textarea.fill(longFollowUp);
    await page.getByRole('button', { name: /^Send$/i }).click();

    await page
      .getByText('Long follow-up received with full history and tail preserved.')
      .waitFor({ state: 'visible', timeout: 15000 });

    const lastPayload = streamPayloads[streamPayloads.length - 1] ?? '';
    check(lastPayload.includes('My first coaching question about morning habits.'), 'First message missing from history');
    check(lastPayload.includes('LONG_TAIL_MARKER_2026'), 'Tail of >6,000-char follow-up was truncated');
    check(lastPayload.includes('Return ONLY raw JSON'), 'JSON format instruction footer was truncated');
  });

  // 6. Switch conversations, verify isolation, and confirm reload persistence
  await runStep('6. Switching conversations isolates threads and page reload preserves persisted history', async () => {
    await page.getByRole('button', { name: /New Conversation/i }).click();
    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.fill('Conversation B prompt for thread isolation.');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await page.getByText('Reply strictly scoped to Conversation B.').waitFor({ state: 'visible', timeout: 15000 });

    // Switch back to Conversation A
    await page.locator('aside ul li button', { hasText: 'My first coaching question' }).click();
    await page.getByText('First Gemini 3 coaching reply received cleanly.').waitFor({ state: 'visible', timeout: 5000 });
    const convAText = await page.locator('body').innerText();
    check(!convAText.includes('Reply strictly scoped to Conversation B.'), 'Conversation B leaked into Conversation A');

    // Reload and verify persistence
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('aside ul li button', { hasText: 'My first coaching question' }).click();
    await page.getByText('Long follow-up received with full history and tail preserved.').waitFor({ state: 'visible', timeout: 10000 });
  });

  // 7. Mid-stream cancellation via Stop button terminates loading cleanly
  await runStep('7. Clicking Stop mid-stream cancels request cleanly and restores composer', async () => {
    streamBehavior = 'slow_cancel';
    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.fill('Start a slow stream to cancel.');
    await page.getByRole('button', { name: /^Send$/i }).click();

    const stopBtn = page.getByRole('button', { name: /Stop generation/i });
    await stopBtn.waitFor({ state: 'visible', timeout: 5000 });
    await stopBtn.click();

    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 5000 });
    streamBehavior = 'normal';
  });

  // 8. Error scoping across conversation switch + AUTH_ERROR Open AI Setup action + safe retry
  await runStep('8. Errors stay scoped to failing conversation, auth errors link to /ai-setup, and retry recovers cleanly', async () => {
    streamBehavior = 'slow_503';
    await page.getByRole('button', { name: /New Conversation/i }).click();
    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.fill('Retry after error prompt');
    await page.getByRole('button', { name: /^Send$/i }).click();

    // Immediately switch to Conversation B before 503 resolves
    await page.locator('aside ul li button', { hasText: 'Conversation B prompt' }).click();
    await page.waitForTimeout(900);
    // Error must NOT appear inside Conversation B
    const leaked = await page.getByText('AI Coach request failed').isVisible().catch(() => false);
    check(!leaked, 'Conversation error leaked into unrelated thread');

    // Switch back to the failing conversation — error MUST be visible there
    await page.locator('aside ul li button', { hasText: 'Retry after error prompt' }).click();
    await page.getByText('AI Coach request failed').waitFor({ state: 'visible', timeout: 5000 });

    // Retry cleanly after restoring normal mock
    streamBehavior = 'normal';
    await page.getByRole('button', { name: /Try again/i }).click();
    await page
      .getByText('Recovered cleanly on retry without duplicate user message.')
      .waitFor({ state: 'visible', timeout: 15000 });
    const userMsgMatches = await page.locator('article p', { hasText: 'Retry after error prompt' }).count();
    check(userMsgMatches === 1, `Expected 1 persisted user message after retry, got ${userMsgMatches}`);

    // Auth error must expose Open AI Setup link
    streamBehavior = 'auth_401';
    await textarea.fill('Trigger auth failure');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await page.getByRole('button', { name: /Open AI Setup/i }).waitFor({ state: 'visible', timeout: 10000 });
    streamBehavior = 'normal';
  });

  // 9. Onboarding Stage B Test Connection & Continue to Personal Calibration
  await runStep('9. Onboarding Stage B verifies connection cleanly and unlocks Stage C Personal Calibration', async () => {
    await page.goto(`${ORIGIN}/onboarding`, { waitUntil: 'networkidle' });
    await acceptLegalGateIfVisible(page);

    // Stage A -> Stage B if on Stage A
    const nameInput = page.getByLabel(/What should Vossan AI call you/i);
    if (await nameInput.isVisible().catch(() => false)) {
      await nameInput.fill('Julian');
      await page.getByRole('button', { name: /Next: Connect Your AI/i }).click();
    }

    await page.locator('[data-testid="gemini-setup-stepper"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: /Test Connection/i }).click();
    const statusBox = page.locator('[data-testid="ai-connection-status"]');
    await statusBox.waitFor({ state: 'visible', timeout: 10000 });
    const statusText = await statusBox.textContent();
    check(statusText && /Gemini Connected/i.test(statusText), `Expected Gemini Connected in onboarding, got: ${statusText}`);

    const continueCalibrationBtn = page.getByRole('button', { name: /Continue to Calibration/i });
    await continueCalibrationBtn.waitFor({ state: 'visible', timeout: 5000 });
    check(!(await continueCalibrationBtn.isDisabled()), 'Continue to Calibration must be enabled after live test passes');
  });

  console.log(`\nALL ${results.length}/${results.length} GEMINI BROWSER E2E CHECKS PASSED`);
} finally {
  await h.close();
}
