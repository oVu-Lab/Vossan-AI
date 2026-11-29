/**
 * Cloudflare Workers Environment & Binding Interfaces (L2 Server).
 *
 * Self-contained TypeScript interfaces matching Cloudflare Workers runtime APIs
 * (Durable Objects, Rate Limiting bindings, Static Assets, Secrets, Vars) so
 * application & Worker code typechecks cleanly both with and without `@cloudflare/workers-types`.
 */

export interface WorkersRateLimitOutcome {
  success: boolean;
}

export interface WorkersRateLimitBinding {
  limit(options: { key: string; delta?: number }): Promise<WorkersRateLimitOutcome>;
}

export interface WorkersAssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

export interface DurableObjectIdLike {
  toString(): string;
}

export interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): DurableObjectIdLike;
  get(id: DurableObjectIdLike): DurableObjectStubLike;
}

export interface DurableObjectStorageLike {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface DurableObjectStateLike {
  id: DurableObjectIdLike;
  storage: DurableObjectStorageLike;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface MeridianWorkerEnv {
  // Environment & Deployment Mode
  ENVIRONMENT?: 'development' | 'preview' | 'production' | string;
  ALLOWED_ORIGINS?: string;
  CUSTOM_PROVIDER_ALLOWED_HOSTS?: string;
  VERIFY_CUSTOM_DNS_VIA_DOH?: string;
  REQUIRE_STRICT_CSRF_TOKEN?: string;
  TURNSTILE_ENABLED?: string;
  TURNSTILE_FAIL_MODE?: 'closed' | 'degraded_strict_limit' | string;
  TURNSTILE_EXPECTED_HOSTNAME?: string;

  // Gemini Model Pool & Timeout Overrides
  MERIDIAN_GEMINI_ENABLE_MODELS?: string;
  MERIDIAN_GEMINI_DISABLE_MODELS?: string;
  MERIDIAN_GEMINI_SAFETY_MARGIN?: string;
  MERIDIAN_GEMINI_DECISION_1_ENABLED?: string;
  MERIDIAN_GEMINI_GENERATE_TIMEOUT_MS?: string;
  MERIDIAN_GEMINI_COMPLEX_GENERATE_TIMEOUT_MS?: string;
  MERIDIAN_GEMINI_STREAM_FIRST_EVENT_TIMEOUT_MS?: string;
  MERIDIAN_GEMINI_STREAM_TOTAL_TIMEOUT_MS?: string;

  // Cloudflare Secrets (NEVER committed in wrangler.jsonc)
  GEMINI_API_KEY?: string;
  SESSION_ENCRYPTION_KEY?: string;
  CSRF_SIGNING_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;

  // Cloudflare Durable Objects (SQLite-backed)
  SESSION_COORDINATOR?: DurableObjectNamespaceLike;
  GLOBAL_QUOTA_COORDINATOR?: DurableObjectNamespaceLike;

  // Cloudflare Native Workers Rate Limiting Bindings (Edge PoP-local)
  EDGE_API_RATE_LIMITER?: WorkersRateLimitBinding;
  EDGE_AI_RATE_LIMITER?: WorkersRateLimitBinding;
  EDGE_AUTH_TEST_RATE_LIMITER?: WorkersRateLimitBinding;

  // Cloudflare Workers Static Assets (./dist)
  ASSETS?: WorkersAssetsBinding;
}
