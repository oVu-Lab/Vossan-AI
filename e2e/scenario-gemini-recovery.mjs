#!/usr/bin/env node
// Browser E2E Verification: Gemini Test Connection (Settings + Onboarding) & AI Coach Conversations.
// Intercepts https://generativelanguage.googleapis.com at the browser network boundary with deterministic
// mock responses (no production credentials, no secrets in logs or screenshots).
import { createHarnessContext } from './run-browser.mjs';

const SYNTHETIC_AQ_KEY = 'AQ.Ab8RN6SyntheticBrowserE2EKey9876543210';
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

function toGeminiSse(textPayload) {
  const half = Math.max(1, Math.floor(textPayload.length / 2));
  const part1 = textPayload.slice(0, half);
  const part2 = textPayload.slice(half);
  return (
    `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: part1 }] } }] })}\n\n` +
    `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: part2 }] } }],
      usageMetadata: { promptTokenCount: 24, candidatesTokenCount: 18, totalTokenCount: 42 },
    })}\n\n`
  );
}

const h = await createHarnessContext({ name: 'gemini-recovery' });
const { page } = h;
const ORIGIN = h.origin || 'https://vossan.test';

let failNextStream = false;
let geminiCalls = [];

await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const req = route.request();
  const url = req.url();
  const headers = req.headers();
  const postData = req.postData() ?? '';

  geminiCalls.push({
    url,
    hasApiKeyHeader: Boolean(headers['x-goog-api-key']),
    apiKeyInUrl: url.includes(SYNTHETIC_AQ_KEY),
    hasVossanCsrfHeader: Boolean(headers['x-meridian-csrf-token'] || headers['x-meridian-ai-request']),
    postData,
  });

  // Simulate small network delay so loading state is observable in the real UI
  await new Promise((r) => setTimeout(r, 120));

  if (url.includes('/v1beta/decisions')) {
    // Simulate a standard AI Studio key without allowlisted Decision 1 access (403 PERMISSION_DENIED)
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
    if (headers['x-goog-api-key'] !== SYNTHETIC_AQ_KEY) {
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
        candidates: [{ content: { parts: [{ text: 'ready' }] } }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 1, totalTokenCount: 9 },
      }),
    });
    return;
  }

  if (url.includes(':streamGenerateContent')) {
    if (failNextStream) {
      failNextStream = false;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 503, message: 'Service temporarily overloaded' },
        }),
      });
      return;
    }

    const isFollowUp = postData.includes('My first test question') && postData.includes('Second follow-up question');
    const replyText = isFollowUp
      ? 'Follow-up acknowledged with preserved conversation history.'
      : 'First Gemini coaching reply received cleanly.';
    const envelope = buildCoachEnvelope(replyText);

    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: toGeminiSse(envelope),
    });
    return;
  }

  await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
});

try {
  // 1. Accept legal gate if shown & navigate to /ai-setup
  await runStep('1. Open Gemini Settings (/ai-setup) and confirm 18+ eligibility', async () => {
    await page.goto(`${ORIGIN}/ai-setup`, { waitUntil: 'networkidle' });

    // Accept legal terms gate if present on fresh profile
    const legalBtn = page.getByRole('button', { name: /Accept & Continue|I Agree|Continue/i });
    const legalCheckbox = page.locator('input[type="checkbox"]').first();
    if (await page.locator('[data-testid="legal-acceptance-gate"]').isVisible().catch(() => false)) {
      const boxes = page.locator('[data-testid="legal-acceptance-gate"] input[type="checkbox"]');
      const count = await boxes.count();
      for (let i = 0; i < count; i += 1) {
        await boxes.nth(i).check();
      }
      await page.locator('[data-testid="legal-acceptance-gate"] button[type="submit"], [data-testid="legal-acceptance-gate"] button').last().click();
      await page.waitForTimeout(300);
    } else if (await page.getByText(/Terms of Service/i).isVisible().catch(() => false) && await legalBtn.isVisible().catch(() => false)) {
      if (await legalCheckbox.isVisible().catch(() => false)) await legalCheckbox.check();
      await legalBtn.click();
      await page.waitForTimeout(300);
    }

    await page.locator('[data-testid="gemini-provider-terms-checkbox"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="gemini-provider-terms-checkbox"]').check();
    await page.locator('[data-testid="save-gemini-provider-declaration"]').click();
    await page.getByText(/18\+ confirmed/i).waitFor({ state: 'visible', timeout: 10000 });
  });

  // 2. Enter AQ. key, click Test Connection, accept disclosure dialog, observe loading + connected state
  await runStep('2. Test Connection with AQ. key prompts disclosure, shows loading state, and confirms connection', async () => {
    await page.locator('#gemini-api-key-input').fill(SYNTHETIC_AQ_KEY);
    const testBtn = page.getByRole('button', { name: /Test Connection/i });
    await testBtn.click();

    // Disclosure dialog must appear before any outbound Gemini request
    const continueBtn = page.getByRole('button', { name: /^Continue$/i });
    await continueBtn.waitFor({ state: 'visible', timeout: 5000 });
    check(geminiCalls.length === 0, `Expected 0 outbound Gemini calls before consent, got ${geminiCalls.length}`);

    await continueBtn.click();

    // Verify real connection status appears and loading terminates
    const statusBox = page.locator('[data-testid="ai-connection-status"]');
    await statusBox.waitFor({ state: 'visible', timeout: 10000 });
    const statusText = await statusBox.textContent();
    check(statusText && /Gemini Connected/i.test(statusText), `Expected Gemini Connected, got: ${statusText}`);
    await page.getByRole('button', { name: /Re-test Connection/i }).waitFor({ state: 'visible', timeout: 5000 });

    check(geminiCalls.length === 1, `Expected 1 Gemini test call, got ${geminiCalls.length}`);
    check(geminiCalls[0].hasApiKeyHeader, 'Missing x-goog-api-key header');
    check(!geminiCalls[0].apiKeyInUrl, 'API key leaked into URL');
    check(!geminiCalls[0].hasVossanCsrfHeader, 'Vossan CSRF header leaked to Google');
  });

  // 3. Open AI Coach, send first message, verify Decision 1 403 fallback + streamed response
  await runStep('3. AI Coach first message streams Gemini response despite Decision 1 403', async () => {
    await page.goto(`${ORIGIN}/coach`, { waitUntil: 'networkidle' });
    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.waitFor({ state: 'visible', timeout: 10000 });
    await textarea.fill('My first test question about morning habits.');
    await page.getByRole('button', { name: /^Send$/i }).click();

    await page.getByText('First Gemini coaching reply received cleanly.').waitFor({ state: 'visible', timeout: 15000 });
    // Loading indicator must terminate
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 5000 });
  });

  // 4. Send follow-up message and verify conversation history is preserved
  await runStep('4. AI Coach follow-up preserves conversation history', async () => {
    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.fill('Second follow-up question building on the first.');
    await page.getByRole('button', { name: /^Send$/i }).click();

    await page.getByText('Follow-up acknowledged with preserved conversation history.').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 5000 });
  });

  // 5. Refresh page and verify persisted conversation survives reload
  await runStep('5. Refreshing /coach preserves persisted conversation history', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText('First Gemini coaching reply received cleanly.').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('Follow-up acknowledged with preserved conversation history.').waitFor({ state: 'visible', timeout: 10000 });
  });

  // 6. Trigger a failed request, confirm clear error appears and loading terminates
  await runStep('6. Failed request shows clear error and terminates loading cleanly', async () => {
    failNextStream = true;
    // Also fail fallback attempts so the UI displays the error state cleanly
    await page.route('https://generativelanguage.googleapis.com/**/*streamGenerateContent*', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 503, message: 'Service temporarily unavailable' } }),
      });
    });

    const textarea = page.getByLabel('Message AI Personal Coach');
    await textarea.fill('Trigger failure test message');
    await page.getByRole('button', { name: /^Send$/i }).click();

    await page.getByText('AI Coach request failed').waitFor({ state: 'visible', timeout: 15000 });
    // Loading state must terminate (Send button visible, not stuck on Stop)
    await page.getByRole('button', { name: /^Send$/i }).waitFor({ state: 'visible', timeout: 5000 });
  });

  console.log(`\nALL ${results.length}/${results.length} GEMINI BROWSER E2E CHECKS PASSED`);
} finally {
  await h.close();
}
