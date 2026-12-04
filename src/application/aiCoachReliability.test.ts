import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIError } from '../domain/aiContracts';
import { classifyAIErrorCategory, isFallbackEligibleError } from '../domain/aiRouting';
import {
  containsTechnicalErrorLeak,
  formatUserFacingAIError,
} from '../domain/aiErrorPresentation';
import { ThirdPartyDisclosureRequiredError } from '../domain/permissions';

describe('AI Coach Error Contract — Distinct Classification & Safe Recovery Copy', () => {
  it('preserves distinct categories for every user-facing failure class', () => {
    const cases: Array<[string, string, string]> = [
      ['AUTH_ERROR', 'auth', 'AI Connection Needs Attention'],
      ['GEMINI_ELIGIBILITY_REQUIRED', 'unknown', 'Gemini Eligibility Required'],
      ['DISCLOSURE_REQUIRED', 'unknown', 'AI Data Disclosure Required'],
      ['RATE_LIMITED', 'rate_limit', 'AI Temporarily Busy'],
      ['QUOTA_EXHAUSTED', 'quota_exhausted', 'AI Daily Limit Reached'],
      ['MODEL_UNAVAILABLE', 'model_unavailable', 'AI Model Unavailable'],
      ['SERVICE_UNAVAILABLE', 'server_error', 'AI Service Unreachable'],
      ['TIMEOUT', 'timeout', 'Request Timed Out'],
      ['EMPTY_RESPONSE', 'invalid_response', 'No AI Response'],
      ['INVALID_RESPONSE', 'invalid_response', 'Unexpected AI Response'],
      ['PERSISTENCE_FAILED', 'persistence_failure', 'Could Not Save Locally'],
      ['CANCELLED', 'cancelled', 'Request Cancelled'],
      ['AI_ERROR', 'unknown', 'Could Not Complete Request'],
    ];

    for (const [code, expectedCategory, title] of cases) {
      const error = code === 'DISCLOSURE_REQUIRED'
        ? new ThirdPartyDisclosureRequiredError('Gemini', 'coach_conversation')
        : new AIError(code as never, `technical ${code} HTTP 500 gemini-2.5-flash`);
      const formatted = formatUserFacingAIError(error, {
        context: 'coach',
        isOnline: true,
        messageSent: true,
        responseReceived: false,
      });
      assert.equal(formatted.code, code);
      assert.equal(formatted.title, title, `bad title for ${code}`);
      assert.equal(formatted.messageSent, true);
      assert.equal(formatted.responseReceived, false);
      assert.equal(containsTechnicalErrorLeak(formatted.message), false, `technical leak for ${code}`);
      if (code !== 'AI_ERROR' && code !== 'GEMINI_ELIGIBILITY_REQUIRED' && code !== 'DISCLOSURE_REQUIRED') {
        assert.equal(classifyAIErrorCategory(code as never, 'x'), expectedCategory, `bad category for ${code}`);
      }
    }
  });

  it('does not convert specific failures into generic AI_ERROR', () => {
    const formatted = formatUserFacingAIError(
      new AIError('QUOTA_EXHAUSTED', 'daily quota reached gemini-2.5-flash', false),
      { context: 'coach', isOnline: true, messageSent: true },
    );
    assert.equal(formatted.code, 'QUOTA_EXHAUSTED');
    assert.equal(formatted.title, 'AI Daily Limit Reached');
    assert.equal(formatted.retryable, false);
    assert.equal(formatted.isAuthError, false);
    assert.equal(formatted.isEligibilityError, false);
  });

  it('guards fallback retries: terminal auth AND eligibility never retry; transient response failures do', () => {
    for (const code of ['AUTH_ERROR', 'GEMINI_ELIGIBILITY_REQUIRED', 'INVALID_INPUT', 'CANCELLED'] as const) {
      assert.equal(isFallbackEligibleError(code), false, `${code} must not retry`);
    }
    for (const code of ['TIMEOUT', 'SERVICE_UNAVAILABLE', 'RATE_LIMITED', 'MODEL_UNAVAILABLE', 'EMPTY_RESPONSE', 'INVALID_RESPONSE'] as const) {
      assert.equal(isFallbackEligibleError(code), true, `${code} should retry during fallback`);
    }
    assert.equal(formatUserFacingAIError(new AIError('EMPTY_RESPONSE', 'empty', true)).retryable, true);
    assert.equal(formatUserFacingAIError(new AIError('PERSISTENCE_FAILED', 'write failed', true)).retryable, true);
  });

  it('reports whether the user message was sent and whether a response was received', () => {
    const sentNoReply = formatUserFacingAIError(new AIError('TIMEOUT', 'timeout', true), {
      context: 'coach',
      isOnline: true,
      messageSent: true,
      responseReceived: false,
    });
    assert.equal(sentNoReply.messageSent, true);
    assert.equal(sentNoReply.responseReceived, false);

    const notSent = formatUserFacingAIError(new AIError('PERSISTENCE_FAILED', 'write failed', true), {
      context: 'coach',
      isOnline: true,
      messageSent: false,
      responseReceived: false,
    });
    assert.equal(notSent.messageSent, false);
    assert.equal(notSent.responseReceived, false);
  });

  it('keeps eligibility and disclosure strictly separate from API key authentication', () => {
    const eligibility = formatUserFacingAIError(
      new AIError('GEMINI_ELIGIBILITY_REQUIRED', 'missing 18+', false),
      { context: 'coach', isOnline: true },
    );
    assert.equal(eligibility.isEligibilityError, true);
    assert.equal(eligibility.isAuthError, false);
    assert.equal(eligibility.retryable, false);

    const auth = formatUserFacingAIError(new AIError('AUTH_ERROR', 'bad key', false), {
      context: 'coach',
      isOnline: true,
    });
    assert.equal(auth.isAuthError, true);
    assert.equal(auth.isEligibilityError, false);
    assert.equal(auth.retryable, false);
  });

  it('never reports a local storage failure as a provider rate limit or quota error', () => {
    // Regression: an IndexedDB write failure surfaces as a raw DOMException whose
    // message mentions "quota", which must not be classified as QUOTA_EXHAUSTED /
    // RATE_LIMITED provider throttling.
    const storage = new DOMException('Storage quota exceeded', 'QuotaExceededError');
    const formatted = formatUserFacingAIError(storage, {
      context: 'coach',
      isOnline: true,
      messageSent: true,
      responseReceived: true,
    });
    assert.equal(formatted.code, 'PERSISTENCE_FAILED');
    assert.equal(formatted.title, 'Could Not Save Locally');
    assert.equal(formatted.retryable, true);
    assert.equal(formatted.responseReceived, true);
    assert.equal(containsTechnicalErrorLeak(formatted.message), false);

    for (const name of ['ConstraintError', 'InvalidStateError', 'TransactionInactiveError', 'DataError']) {
      const code = formatUserFacingAIError(new DOMException('local write rejected', name), {
        context: 'coach',
        isOnline: true,
      }).code;
      assert.equal(code, 'PERSISTENCE_FAILED', `${name} must be classified as a persistence failure`);
    }
  });

  it('keeps a genuine provider throttle classified as RATE_LIMITED, not persistence', () => {
    const formatted = formatUserFacingAIError(new Error('429 Resource exhausted'), {
      context: 'coach',
      isOnline: true,
    });
    assert.equal(formatted.code, 'RATE_LIMITED');
    assert.equal(formatted.title, 'AI Temporarily Busy');

    const quotaFormatted = formatUserFacingAIError(new Error('daily quota exceeded'), {
      context: 'coach',
      isOnline: true,
    });
    assert.equal(quotaFormatted.code, 'RATE_LIMITED');
  });
});
