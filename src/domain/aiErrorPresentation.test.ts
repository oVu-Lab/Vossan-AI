import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIError } from './aiContracts';
import {
  containsTechnicalErrorLeak,
  formatUserFacingAIError,
} from './aiErrorPresentation';

describe('AI Error Presentation — Consumer-Safe Error Formatting', () => {
  it('5. exposes distinct messages and sent/received status for empty and persistence responses', () => {
    const empty = formatUserFacingAIError(new AIError('EMPTY_RESPONSE', 'empty upstream', true), {
      context: 'coach',
      isOnline: true,
      messageSent: true,
      responseReceived: false,
    });
    assert.equal(empty.code, 'EMPTY_RESPONSE');
    assert.equal(empty.title, 'No AI Response');
    assert.equal(empty.retryable, true);
    assert.equal(empty.messageSent, true);
    assert.equal(empty.responseReceived, false);
    assert.equal(containsTechnicalErrorLeak(empty.message), false);

    const persistence = formatUserFacingAIError(new AIError('PERSISTENCE_FAILED', 'indexeddb blocked', true), {
      context: 'coach',
      isOnline: true,
      messageSent: false,
      responseReceived: false,
    });
    assert.equal(persistence.code, 'PERSISTENCE_FAILED');
    assert.equal(persistence.title, 'Could Not Save Locally');
    assert.equal(persistence.retryable, true);
    assert.equal(persistence.messageSent, false);
    assert.equal(persistence.responseReceived, false);
    assert.equal(containsTechnicalErrorLeak(persistence.message), false);

    const responseNotSaved = formatUserFacingAIError(
      new AIError('PERSISTENCE_FAILED', 'indexeddb blocked', true),
      { context: 'coach', isOnline: true, messageSent: true, responseReceived: true },
    );
    assert.equal(responseNotSaved.responseReceived, true);
    assert.equal(responseNotSaved.messageSent, true);
  });

  it('1. Strips raw provider messages, HTTP status codes, model IDs, request IDs, and stack traces', () => {
    const technicalErrors = [
      new AIError(
        'SERVICE_UNAVAILABLE',
        'HTTP 503 from gemini-2.5-flash-lite (genreq-abc123): RESOURCE_EXHAUSTED at DirectBrowserAIProvider (src/infrastructure/ai/directBrowserAIProvider.ts:600:12)',
        true,
        undefined,
        { upstreamStatus: 503, errorOrigin: 'gemini_upstream', requestId: 'genreq-abc123' },
      ),
      new AIError('INVALID_RESPONSE', 'Zod JSON schema validation failed on Decision 1 output', true),
      new AIError('RATE_LIMITED', 'HTTP 429 quota exceeded on gemini-3.5-flash-lite', true, 15_000),
      new AIError('TIMEOUT', 'Request timed out after 45000ms on Cloudflare Worker', true),
      new Error('Failed to fetch https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash: 500'),
    ];

    for (const err of technicalErrors) {
      const formatted = formatUserFacingAIError(err, { context: 'calibration', isOnline: true });
      assert.equal(
        containsTechnicalErrorLeak(formatted.message),
        false,
        `Leaked technical details in: ${formatted.message}`,
      );
      assert.equal(containsTechnicalErrorLeak(formatted.title), false);
      assert.ok(formatted.message.length > 10);
    }
  });

  it('2. Produces clear actionable message for invalid or missing API keys', () => {
    const authErr = new AIError('AUTH_ERROR', 'HTTP 401 API_KEY_INVALID', false, undefined, {
      upstreamStatus: 401,
    });
    const formatted = formatUserFacingAIError(authErr, { context: 'coach', isOnline: true });
    assert.equal(formatted.isAuthError, true);
    assert.match(formatted.message, /API key/i);
    assert.match(formatted.message, /Settings/i);
    assert.equal(containsTechnicalErrorLeak(formatted.message), false);

    const connFormatted = formatUserFacingAIError(authErr, { context: 'connection', isOnline: true });
    assert.equal(connFormatted.isAuthError, true);
    assert.match(connFormatted.message, /API key/i);
    assert.equal(containsTechnicalErrorLeak(connFormatted.message), false);
  });

  it('3. Produces friendly offline and cancellation messages while preserving progress', () => {
    const offline = formatUserFacingAIError(new AIError('OFFLINE', 'offline', false), {
      context: 'calibration',
      isOnline: false,
    });
    assert.equal(offline.isOffline, true);
    assert.match(offline.message, /offline/i);
    assert.match(offline.message, /local data is safe/i);

    const cancelled = formatUserFacingAIError(new AIError('CANCELLED', 'aborted', false), {
      context: 'calibration',
      isOnline: true,
    });
    assert.equal(cancelled.isCancelled, true);
    assert.match(cancelled.message, /progress is saved/i);
  });

  it('4. Formats provider eligibility error codes clearly without technical leaks', () => {
    const codes = [
      'GEMINI_ELIGIBILITY_REQUIRED',
      'PROVIDER_AGE_RESTRICTED',
      'PROVIDER_REGION_RESTRICTED',
      'PROVIDER_POLICY_UNKNOWN',
      'PROVIDER_CLIENT_RESTRICTION',
      'PROVIDER_REVIEW_REQUIRED',
    ] as const;

    for (const code of codes) {
      const formatted = formatUserFacingAIError(new AIError(code, `Blocked by ${code}`, false), {
        context: 'connection',
        isOnline: true,
      });
      assert.equal(formatted.retryable, false, `${code} must not be retryable`);
      assert.equal(formatted.isEligibilityError, true);
      assert.equal(formatted.isAuthError, false, `${code} must never be classified as an API key auth error`);
      assert.equal(containsTechnicalErrorLeak(formatted.message), false, `No technical leak for ${code}`);
      assert.ok(formatted.title.length > 3);
      assert.ok(formatted.message.length > 15);
    }

    const geminiMissing = formatUserFacingAIError(
      new AIError('GEMINI_ELIGIBILITY_REQUIRED', 'Missing Gemini eligibility', false),
      { context: 'coach', isOnline: true },
    );
    assert.equal(geminiMissing.code, 'GEMINI_ELIGIBILITY_REQUIRED');
    assert.equal(geminiMissing.isGeminiEligibilityRequired, true);
    assert.equal(geminiMissing.isAuthError, false);
    assert.equal(geminiMissing.title, 'Gemini Eligibility Required');
    assert.match(geminiMissing.message, /18\+ eligibility confirmation has not been completed/i);
    assert.match(geminiMissing.message, /Open AI Setup/i);
  });
});
