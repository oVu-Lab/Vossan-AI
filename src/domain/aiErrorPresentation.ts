import { AIError } from './aiContracts';
import { EligibilityError, type EligibilityErrorCode } from './eligibility';

export type AIErrorUIContext =
  | 'calibration'
  | 'coach'
  | 'plan'
  | 'connection'
  | 'vision'
  | 'general';

export interface UserFacingAIError {
  readonly title: string;
  readonly message: string;
  readonly isCancelled: boolean;
  readonly isAuthError: boolean;
  readonly isOffline: boolean;
  readonly retryable: boolean;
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
  PLATFORM_ELIGIBILITY_REQUIRED: {
    title: 'Eligibility Declaration Needed',
    message: 'Select your country or region and age eligibility band before using this feature.',
  },
  PLATFORM_NOT_ELIGIBLE: {
    title: 'Feature Restricted',
    message:
      'This feature is unavailable for your declared jurisdiction and age eligibility band. Local-only workspace tools remain available where permitted.',
  },
  GUARDIAN_CONSENT_REQUIRED: {
    title: 'Guardian Consent Required',
    message:
      'In your jurisdiction, verified parent or guardian consent is required for cloud accounts and external AI features. Because Vossan does not yet offer a verified guardian-consent workflow, this feature remains disabled.',
  },
  PROVIDER_AGE_RESTRICTED: {
    title: 'Provider Age Restriction',
    message:
      'This AI provider imposes a higher minimum age requirement than your declared age band. You can continue using Vossan locally or connect a compatible custom provider.',
  },
  PROVIDER_REGION_RESTRICTED: {
    title: 'Provider Unavailable in Region',
    message:
      'This AI provider is restricted in your declared region. You can continue using Vossan locally or connect an eligible custom provider.',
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
  },
): UserFacingAIError {
  const context = options?.context ?? 'general';
  const online =
    options?.isOnline ??
    (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true);

  if (error instanceof EligibilityError) {
    const copy = ELIGIBILITY_USER_COPY[error.code];
    return {
      title: copy.title,
      message: copy.message,
      isCancelled: false,
      isAuthError: false,
      isOffline: false,
      retryable: false,
    };
  }

  if (error instanceof AIError) {
    if (error.code === 'AGE_CONFIRMATION_REQUIRED') {
      const copy = ELIGIBILITY_USER_COPY.PLATFORM_ELIGIBILITY_REQUIRED;
      return {
        title: copy.title,
        message: copy.message,
        isCancelled: false,
        isAuthError: false,
        isOffline: false,
        retryable: false,
      };
    }

    if (isEligibilityErrorCode(error.code)) {
      const copy = ELIGIBILITY_USER_COPY[error.code];
      return {
        title: copy.title,
        message: copy.message,
        isCancelled: false,
        isAuthError: false,
        isOffline: false,
        retryable: false,
      };
    }

    if (error.code === 'CANCELLED') {
      return {
        title: 'Request Cancelled',
        message: 'Your progress is saved. You can try again whenever you are ready.',
        isCancelled: true,
        isAuthError: false,
        isOffline: false,
        retryable: true,
      };
    }

    if (error.code === 'OFFLINE' || !online) {
      return {
        title: "You're Offline",
        message: "You're offline. Your local data is safe.",
        isCancelled: false,
        isAuthError: false,
        isOffline: true,
        retryable: true,
      };
    }

    if (error.code === 'AUTH_ERROR' || error.code === 'UNCONFIGURED') {
      return {
        title: 'AI Connection Needs Attention',
        message:
          context === 'connection'
            ? "We couldn't verify your API key. Make sure it's copied completely and try again."
            : 'Your AI connection needs attention. Check your API key in Settings.',
        isCancelled: false,
        isAuthError: true,
        isOffline: false,
        retryable: false,
      };
    }

    if (error.code === 'TURNSTILE_REQUIRED') {
      return {
        title: 'Verification Needed',
        message: 'Please complete the quick verification check and try again.',
        isCancelled: false,
        isAuthError: false,
        isOffline: false,
        retryable: true,
      };
    }

    if (error.code === 'RATE_LIMITED' || error.code === 'QUOTA_EXHAUSTED') {
      return {
        title: 'AI Temporarily Busy',
        message:
          'The AI service is temporarily busy. Your progress is saved. Please wait a moment and try again.',
        isCancelled: false,
        isAuthError: false,
        isOffline: false,
        retryable: true,
      };
    }

    if (error.code === 'TIMEOUT') {
      return {
        title: 'Request Timed Out',
        message: 'This request took longer than expected. Your progress is saved. Please try again.',
        isCancelled: false,
        isAuthError: false,
        isOffline: false,
        retryable: true,
      };
    }

    if (error.code === 'INVALID_ENDPOINT') {
      return {
        title: 'Check Provider Address',
        message: 'Please enter a valid HTTPS provider address and try again.',
        isCancelled: false,
        isAuthError: false,
        isOffline: false,
        retryable: false,
      };
    }

    return {
      title: 'Could Not Complete Request',
      message: getDefaultContextMessage(context),
      isCancelled: false,
      isAuthError: false,
      isOffline: false,
      retryable: error.retryable,
    };
  }

  if (!online) {
    return {
      title: "You're Offline",
      message: "You're offline. Your local data is safe.",
      isCancelled: false,
      isAuthError: false,
      isOffline: true,
      retryable: true,
    };
  }

  const rawMsg = error instanceof Error ? error.message : '';
  if (/abort|cancel/i.test(rawMsg)) {
    return {
      title: 'Request Cancelled',
      message: 'Your progress is saved. You can try again whenever you are ready.',
      isCancelled: true,
      isAuthError: false,
      isOffline: false,
      retryable: true,
    };
  }

  if (/401|403|api.?key|unauthenticated|permission_denied/i.test(rawMsg)) {
    return {
      title: 'AI Connection Needs Attention',
      message:
        context === 'connection'
          ? "We couldn't verify your API key. Make sure it's copied completely and try again."
          : 'Your AI connection needs attention. Check your API key in Settings.',
      isCancelled: false,
      isAuthError: true,
      isOffline: false,
      retryable: false,
    };
  }

  if (/429|rate.?limit|quota|resource_exhausted/i.test(rawMsg)) {
    return {
      title: 'AI Temporarily Busy',
      message:
        'The AI service is temporarily busy. Your progress is saved. Please wait a moment and try again.',
      isCancelled: false,
      isAuthError: false,
      isOffline: false,
      retryable: true,
    };
  }

  if (/timeout|timed out/i.test(rawMsg)) {
    return {
      title: 'Request Timed Out',
      message: 'This request took longer than expected. Your progress is saved. Please try again.',
      isCancelled: false,
      isAuthError: false,
      isOffline: false,
      retryable: true,
    };
  }

  return {
    title: 'Could Not Complete Request',
    message: getDefaultContextMessage(context),
    isCancelled: false,
    isAuthError: false,
    isOffline: false,
    retryable: true,
  };
}
