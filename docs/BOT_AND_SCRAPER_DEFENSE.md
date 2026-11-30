# Vossan AI — Comprehensive Bot, Scraper & Automated Abuse Defense

Vossan AI implements a **7-layer defense-in-depth architecture** designed to make automated abuse, API scraping, and AI cost amplification expensive and unreliable while keeping ordinary human usage frictionless.

## Layer 1 — Cloudflare Edge Protection (Dashboard Configuration Required)

Application code in a Worker **cannot** enable account-level or zone-level Cloudflare dashboard protections automatically. Configure the following in the Cloudflare Dashboard (exact steps in `docs/CLOUDFLARE_DEPLOYMENT.md`):
- **DDoS Protection**: Always-on L3/L4/L7 mitigation (included on Free plan).
- **WAF Managed Rules**: Cloudflare Free Managed Ruleset (Free plan) + OWASP Core Ruleset (Pro+).
- **WAF Custom Rules**: Endpoint-aware rules protecting `/api/ai/*` without issuing domain-wide interactive challenges that break SSE streams, PWA service workers, or legitimate API fetches.
- **Bot Fight Mode**: Free plan (or Super Bot Fight Mode on Pro/Business) with skip rules for verified search engine crawlers on public pages.
- **Browser Integrity Check**: Enabled at zone level.

## Layer 2 — Cloudflare Turnstile (`src/server/security/turnstile.ts`)

- **Trigger Policy**:
  - **Required** on `/api/ai/test` (credential testing entry point) when `TURNSTILE_ENABLED=true`.
  - **Adaptive** on `/api/ai/generate`, `/api/ai/chat/stream`, and `/api/ai/custom/models` when behavioral abuse score crosses the challenge threshold (`>= 40`).
  - **Not required** on harmless UI interactions or low-risk reads (`/api/ai/health`, `/api/ai/config`, `/api/ai/quota`).
- **Mandatory Server-Side Verification**: Calls `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` ([Turnstile Server-Side Validation Docs](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)), verifying `success`, `hostname`, `action`, `cdata`, and token age (`<= 300s`).
- **Instant Replay Defense**: Because Cloudflare Turnstile's global token redemption convergence takes up to 5 seconds, `SessionCoordinatorDO` stores SHA-256 hashes of redeemed tokens for 5 minutes and immediately rejects replays before calling Siteverify.
- **Controlled Outage Recovery**: Controlled via `TURNSTILE_FAIL_MODE` (`closed` by default; `degraded_strict_limit` optionally allows reduced suspicious-tier rate limits during verified Cloudflare Siteverify outages).

## Layer 3 — Centralized Application-Level Rate Limiting (`policyRegistry.ts`)

| Endpoint Category | Anon / min | Verified / min | Suspicious / min | Weight | Max Concurrent | Max Body |
|---|---|---|---|---|---|---|
| `ai_connection_test` | 4 | 8 | 2 | 3 | 1 | 16 KB |
| `ai_chat` | 10 | 20 | 4 | 2 | 2 | 7.8 MB |
| `ai_streaming` | 8 | 16 | 3 | 3 | 2 | 256 KB |
| `plan_generation` | 3 | 6 | 1 | 5 | 1 | 256 KB |
| `ai_decision` | 12 | 24 | 4 | 1 | 2 | 32 KB |
| `ai_provider_fallback` | 6 | 12 | 2 | 2 | 2 | 7.8 MB |
| `calibration` | 6 | 12 | 2 | 3 | 1 | 256 KB |
| `configuration` | 12 | 20 | 5 | 1 | 2 | 16 KB |
| `custom_models` | 4 | 8 | 2 | 2 | 1 | 16 KB |
| `public_metadata` | 30 | 60 | 10 | 1 | 4 | 4 KB |
| `sensitive_state_change` | 6 | 12 | 2 | 2 | 1 | 8 KB |
| `unknown_api_route` | 6 | 10 | 2 | 3 | 1 | 4 KB |

### Consistency Architecture
- **Edge PoP-Local (`ratelimits` bindings)**: `EDGE_API_RATE_LIMITER` (90/60s), `EDGE_AI_RATE_LIMITER` (45/60s), `EDGE_AUTH_TEST_RATE_LIMITER` (12/60s) keyed by trusted `CF-Connecting-IP` + route category. Sheds volumetric floods cheaply before DO invocation.
- **Strict Global Atomic Limits (`SessionCoordinatorDO` & `GlobalQuotaCoordinatorDO`)**: Enforces exact per-session sliding windows, weighted cost budgets (30/60/12 units/min), concurrent stream locks, 5-minute fallback retry budgets (12 retries), and global provider RPM/TPM/RPD across all PoPs.

## Layer 4 — Request Cost & Resource Protection

- **Body & Schema Bounds**: Enforced via streaming byte counter (`readBoundedJsonBody`) and JSON nesting depth guard (`maxJsonDepth = 12`) before parsing/AI dispatch.
- **Prompt & Context Caps**: Max 36,000 prompt chars, 40,000 systemInstruction chars, 16 chat turns (6,000 chars/turn, 48,000 total), 8,192 max output tokens, 40 calibration turns/session.
- **Idempotency Deduplication**: `Idempotency-Key` caches expensive generation results for 10 minutes per session so client retries cannot multiply upstream AI spend.
- **Timeouts & Cancellation**: First-visible-text timeout (25s), total stream timeout (60s), generation timeout (25s/30s), and `AbortSignal` propagation cancel upstream AI calls immediately on client disconnect.

## Layer 5 — Scraper & Data Extraction Defense

- **Zero Private Data Exposure**: Vossan AI's private user data lives in browser IndexedDB, never exposed on public endpoints. All `/api/ai/*` endpoints are bound to HttpOnly session cookies and return zero cross-session records.
- **Cache Isolation**: Every API response sets `Cache-Control: no-store, no-cache, must-revalidate, private` and `X-Robots-Tag: noindex, nofollow, noarchive` so personalized AI responses never enter shared CDN caches.
- **Enumeration Defense**: Unknown `/api/*` routes return uniform `404` responses without leaking internal structure and increment the `unknown_route_enumeration` abuse signal.
- **`public/robots.txt`**: Signals `Allow: /` and `Disallow: /api/` for well-behaved crawlers (explicitly documented as a policy signal, not a security boundary).

## Layer 6 & 7 — Behavioral Abuse Scoring & Automated Defense Response (`abuseDetector.ts`)

- **Explainable Signals**: `invalid_request` (+4), `oversized_payload` (+8), `rate_limit_hit` (+10), `unknown_route_enumeration` (+10), `fallback_amplification` (+10), `provider_auth_failure` (+12), `concurrency_abuse` (+12), `turnstile_failure` (+15), `csrf_or_origin_violation` (+18), `turnstile_replay` (+25), `ssrf_attempt` (+30).
- **Escalation Tiers**:
  - `0–19`: **Allow** (normal traffic)
  - `20–39`: **Throttle** (drops session to `suspicious` tier with tighter rate & weighted budgets)
  - `40–69`: **Require Turnstile** (`403 TURNSTILE_REQUIRED` on adaptive AI endpoints)
  - `70–99`: **Temporary Cooldown** (`429 RATE_LIMITED` for 5 minutes)
  - `>= 100`: **Revoke Session** (`403 AUTH_ERROR`, wipes DO credentials, clears cookie)
- **False-Positive Recovery**: Exponential score decay (15-minute half-life) + `-30` score reduction on passing a verified Turnstile challenge ensures normal users are never permanently locked out by transient errors.
