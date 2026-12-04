import { AIError } from './aiContracts';
import { EligibilityError, type EligibilityErrorCode } from './eligibility';
import { ThirdPartyDisclosureRequiredError } from './permissions';

export type AIErrorUIContext =
  | 'calibration'
  | 'coach'
  | 'plan'
  | 'connection'
  | 'vision'
  | 'general';

export interface UserFacingAIError {
  readonly code?: string;
  readonly title: string;
  readonly message: string;
  readonly isCancelled: boolean;
  readonly isAuthError: boolean;
  readonly isEligibilityError: boolean;
  readonly isGeminiEligibilityRequired: boolean;
  readonly isDisclosureRequired: boolean;
  readonly isOffline: boolean;
  readonly retryable: boolean;
  readonly messageSent: boolean;
  readonly responseReceived: boolean;
}

const TECHNICAL_LEAK_PATTERNS: readonly RegExp[] = [
  /\bHTTP\s*[1-5]\d{2}\b/i,
  /\b(400|401|403|404|408|412|429|500|502|503|504)\b/,
  /\bgemini-[a-z0-9._-]+\b/i,
  /\bgenreq-[a-z0-9-]+\b/i,
  /\b(RESOURCE_EXHAUSTED|UNAUTHENTICATED|PERMISSION_DENIED|INVALID_ARGUMENT|BLOCK_REASON)\b/,
  /\b(Decision\s*1|Cloudflare|Turnstile|Durable\s*Object|Worker|D1\s*database|Zod|JSON\s*schema|stack\s*trace)\b/i,
  /\bat\s+[A-Za-z0-9_$.]+\s+\([^)]+:\d+:\d+\)/,
];

const ELIGIBILITY_USER_COPY: Record<EligibilityErrorCode, { title: string; message: string }> = {
  GEMINI_ELIGIBILITY_REQUIRED: {
    title: 'Gemini Eligibility Required',
    message:
      'Gemini is unavailable because the required 18+ eligibility confirmation has not been completed. Open AI Setup to review the eligibility requirements.',
  },
  PROVIDER_AGE_RESTRICTED: {
    title: 'Provider Age Restriction',
    message:
      'Google Gemini API requires users to be 18 or older. Confirm Gemini’s eligibility requirements when connecting, or continue using Vossan locally or a compatible custom provider.',
  },
  PROVIDER_REGION_RESTRICTED: {
    title: 'Provider Unavailable in Region',
    message:
      'This AI provider is restricted in your region under its own terms. You can continue using Vossan locally or connect an eligible custom provider.',
  },
  PROVIDER_POLICY_UNKNOWN: {
    title: 'Provider Terms Declaration Needed',
    message:
      'Review your custom AI provider’s official terms and complete the local provider eligibility declaration in Settings before connecting.',
  },
  PROVIDER_CLIENT_RESTRICTION: {
    title: 'Provider Unavailable',
    message:
      'This AI provider’s terms prohibit client applications that may be accessed by users under 18. You can continue using Vossan locally or connect a compatible custom provider.',
  },
  PROVIDER_REVIEW_REQUIRED: {
    title: 'Provider Currently Restricted',
    message:
      'This AI provider is currently unavailable in Vossan while provider client-terms compatibility is unresolved. You can continue using Vossan locally or connect a compatible custom provider.',
  },
};

function isEligibilityErrorCode(code: string): code is EligibilityErrorCode {
  return Object.prototype.hasOwnProperty.call(ELIGIBILITY_USER_COPY, code);
}

/**
 * Checks whether a string contains technical/internal details that should
 * never be shown to normal consumers.
 */
export function containsTechnicalErrorLeak(text: string): boolean {
  return TECHNICAL_LEAK_PATTERNS.some((re) => re.test(text));
}

function getDefaultContextMessage(context: AIErrorUIContext): string {
  switch (context) {
    case 'calibration':
      return "We couldn't complete this step. Your progress is saved. Please try again.";
    case 'coach':
      return "We couldn't complete this request. Your conversation is saved. Please try again.";
    case 'plan':
      return "We couldn't generate your plan right now. Your inputs are saved. Please try again.";
    case 'connection':
      return "We couldn't verify your AI connection. Please check your settings and try again.";
    case 'vision':
      return "We couldn't analyze this image right now. Please try again.";
    default:
      return "We couldn't complete this request. Your progress is saved. Please try again.";
  }
}

/**
 * Converts any AI or network error into a calm, consumer-safe message.
 * Never exposes raw provider error strings, stack traces, internal model names,
 * HTTP status codes, request IDs, or backend implementation details.
 */
export function formatUserFacingAIError(
  error: unknown,
  options?: {
    context?: AIErrorUIContext;
    isOnline?: boolean;
    messageSent?: boolean;
    responseReceived?: boolean;
  },
): UserFacingAIError {
  const context = options?.context ?? 'general';
  const messageSent = options?.messageSent ?? false;
  const responseReceived = options?.responseReceived ?? false;
  const online =
    options?.isOnline ??
    (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true);

  if (error instanceof EligibilityError) {
    const copy = ELIGIBILITY_USER_COPY[error.code];
    return {
      code: error.code,
      title: copy.title,
      message: copy.message,
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: true,
      isGeminiEligibilityRequired: error.code === 'GEMINI_ELIGIBILITY_REQUIRED',
      isDisclosureRequired: false,
      isOffline: false,
      retryable: false,
      messageSent,
      responseReceived,
    };
  }

  if (error instanceof ThirdPartyDisclosureRequiredError) {
    return {
      code: 'DISCLOSURE_REQUIRED',
      title: 'AI Data Disclosure Required',
      message: 'Review and accept the third-party AI data-sharing disclosure before sending requests to this provider.',
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: true,
      isOffline: false,
      retryable: false,
      messageSent,
      responseReceived,
    };
  }

  if (error instanceof AIError) {
    if (isEligibilityErrorCode(error.code)) {
      const copy = ELIGIBILITY_USER_COPY[error.code];
      return {
        code: error.code,
        title: copy.title,
        message: copy.message,
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: true,
        isGeminiEligibilityRequired: error.code === 'GEMINI_ELIGIBILITY_REQUIRED',
        isDisclosureRequired: false,
        isOffline: false,
        retryable: false,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'CANCELLED') {
      return {
        code: error.code,
        title: 'Request Cancelled',
        message: 'Your progress is saved. You can try again whenever you are ready.',
        isCancelled: true,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'OFFLINE' || !online) {
      return {
        code: 'OFFLINE',
        title: "You're Offline",
        message: "You're offline. Your local data is safe.",
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: true,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'AUTH_ERROR' || error.code === 'UNCONFIGURED') {
      return {
        code: error.code,
        title: 'AI Connection Needs Attention',
        message:
          context === 'connection'
            ? "We couldn't verify your API key. Make sure it's copied completely and try again."
            : 'Your AI connection needs attention. Check your API key in Settings.',
        isCancelled: false,
        isAuthError: true,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: false,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'TURNSTILE_REQUIRED') {
      return {
        code: error.code,
        title: 'Verification Needed',
        message: 'Please complete the quick verification check and try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'QUOTA_EXHAUSTED') {
      return {
        code: error.code,
        title: 'AI Daily Limit Reached',
        message:
          context === 'connection'
            ? 'This API key has reached its daily quota limit. Try again after the daily reset or test a different key.'
            : 'Your AI provider daily quota has been reached. Your progress is saved. Try again after the daily reset or switch keys in Settings.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: false,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'RATE_LIMITED') {
      return {
        code: error.code,
        title: 'AI Temporarily Busy',
        message:
          'The AI service is temporarily busy. Your progress is saved. Please wait a moment and try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'MODEL_UNAVAILABLE') {
      return {
        code: error.code,
        title: 'AI Model Unavailable',
        message:
          context === 'connection'
            ? 'The configured AI model is currently unavailable for this key. Verify your provider access or try again later.'
            : 'The selected AI model is currently unavailable. Your progress is saved. Please try again shortly or check Settings.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: false,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'INVALID_RESPONSE') {
      return {
        code: error.code,
        title: 'Unexpected AI Response',
        message:
          context === 'connection'
            ? 'The AI provider returned an unexpected response during verification. Please try again.'
            : 'The AI returned an incomplete response. Your progress is saved. Please try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'EMPTY_RESPONSE') {
      return {
        code: error.code,
        title: 'No AI Response',
        message: 'The AI returned an empty response. Your message is saved. Try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'PERSISTENCE_FAILED') {
      return {
        code: error.code,
        title: 'Could Not Save Locally',
        message: messageSent
          ? 'This reply could not be saved on this device. Try again.'
          : 'Your message could not be saved on this device. Try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'SERVICE_UNAVAILABLE') {
      return {
        code: error.code,
        title: 'AI Service Unreachable',
        message:
          context === 'connection'
            ? 'Could not reach the AI provider. Check your internet connection or browser network blockers and try again.'
            : 'Could not reach the AI service right now. Your progress is saved. Please try again shortly.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'INVALID_INPUT') {
      return {
        code: error.code,
        title: 'Request Rejected',
        message:
          context === 'connection'
            ? 'The AI provider rejected this connection check. Verify your key and provider settings, then try again.'
            : 'This request could not be processed by the AI provider. Try rephrasing and send again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: false,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'TIMEOUT') {
      return {
        code: error.code,
        title: 'Request Timed Out',
        message: 'This request took longer than expected. Your progress is saved. Please try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: true,
        messageSent,
        responseReceived,
      };
    }

    if (error.code === 'INVALID_ENDPOINT') {
      return {
        code: error.code,
        title: 'Check Provider Address',
        message: 'Please enter a valid HTTPS provider address and try again.',
        isCancelled: false,
        isAuthError: false,
        isEligibilityError: false,
        isGeminiEligibilityRequired: false,
        isDisclosureRequired: false,
        isOffline: false,
        retryable: false,
        messageSent,
        responseReceived,
      };
    }

    return {
      code: error.code,
      title: 'Could Not Complete Request',
      message: getDefaultContextMessage(context),
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: false,
      retryable: error.retryable,
      messageSent,
      responseReceived,
    };
  }

  if (!online) {
    return {
      code: 'OFFLINE',
      title: "You're Offline",
      message: "You're offline. Your local data is safe.",
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: true,
      retryable: true,
      messageSent,
      responseReceived,
    };
  }

  const rawMsg = error instanceof Error ? error.message : '';
  if (/abort|cancel/i.test(rawMsg)) {
    return {
      code: 'CANCELLED',
      title: 'Request Cancelled',
      message: 'Your progress is saved. You can try again whenever you are ready.',
      isCancelled: true,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: false,
      retryable: true,
      messageSent,
      responseReceived,
    };
  }

  if (/401|403|api.?key|unauthenticated|permission_denied/i.test(rawMsg)) {
    return {
      code: 'AUTH_ERROR',
      title: 'AI Connection Needs Attention',
      message:
        context === 'connection'
          ? "We couldn't verify your API key. Make sure it's copied completely and try again."
          : 'Your AI connection needs attention. Check your API key in Settings.',
      isCancelled: false,
      isAuthError: true,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: false,
      retryable: false,
      messageSent,
      responseReceived,
    };
  }

  // Local storage failures (IndexedDB quota, transaction aborts) must never be
  // reported as provider rate limits, even when their message mentions "quota".
  const isStorageError =
    error instanceof Error &&
    /^(QuotaExceededError|ConstraintError|InvalidStateError|TransactionInactiveError|DataError|ReadOnlyError|VersionError)$/i.test(
      error.name,
    );
  if (isStorageError) {
    return {
      code: 'PERSISTENCE_FAILED',
      title: 'Could Not Save Locally',
      message: messageSent
        ? 'This reply could not be saved on this device. Try again.'
        : 'Your message could not be saved on this device. Try again.',
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: false,
      retryable: true,
      messageSent,
      responseReceived,
    };
  }

  if (/429|rate.?limit|quota|resource_exhausted/i.test(rawMsg)) {
    return {
      code: 'RATE_LIMITED',
      title: 'AI Temporarily Busy',
      message:
        'The AI service is temporarily busy. Your progress is saved. Please wait a moment and try again.',
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: false,
      retryable: true,
      messageSent,
      responseReceived,
    };
  }

  if (/timeout|timed out/i.test(rawMsg)) {
    return {
      code: 'TIMEOUT',
      title: 'Request Timed Out',
      message: 'This request took longer than expected. Your progress is saved. Please try again.',
      isCancelled: false,
      isAuthError: false,
      isEligibilityError: false,
      isGeminiEligibilityRequired: false,
      isDisclosureRequired: false,
      isOffline: false,
      retryable: true,
      messageSent,
      responseReceived,
    };
  }

  return {
    code: 'AI_ERROR',
    title: 'Could Not Complete Request',
    message: getDefaultContextMessage(context),
    isCancelled: false,
    isAuthError: false,
    isEligibilityError: false,
    isGeminiEligibilityRequired: false,
    isDisclosureRequired: false,
    isOffline: false,
    retryable: true,
    messageSent,
    responseReceived,
  };
}
