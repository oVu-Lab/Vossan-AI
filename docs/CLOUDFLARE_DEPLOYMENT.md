# Vossan AI — Cloudflare Deployment & Operations Guide

## 1. Environment Variable & Secret Inventory

| Variable / Secret | Classification | Where Configured | Required in Prod? | Missing Behavior |
|---|---|---|---|---|
| `ENVIRONMENT` | Worker env var | `wrangler.jsonc` (`vars`) | Yes (`production`) | Defaults to `development` |
| `ALLOWED_ORIGINS` | Worker env var | `wrangler.jsonc` (`vars`) | Yes (exact prod origin) | Cross-origin requests rejected |
| `TURNSTILE_ENABLED` | Worker env var | `wrangler.jsonc` (`vars`) | Recommended (`true`) | Turnstile checks bypassed when `false` |
| `TURNSTILE_FAIL_MODE` | Worker env var | `wrangler.jsonc` (`vars`) | Yes (`closed`) | Defaults to `closed` |
| `TURNSTILE_EXPECTED_HOSTNAME` | Worker env var | `wrangler.jsonc` (`vars`) | Yes when Turnstile enabled | Falls back to request URL hostname |
| `VERIFY_CUSTOM_DNS_VIA_DOH` | Worker env var | `wrangler.jsonc` (`vars`) | Recommended (`true`) | Skips DoH resolution check when `false` |
| `CUSTOM_PROVIDER_ALLOWED_HOSTS` | Worker env var | `wrangler.jsonc` (`vars`) | Optional | Allows any public HTTPS host passing SSRF guard |
| `REQUIRE_STRICT_CSRF_TOKEN` | Worker env var | `wrangler.jsonc` (`vars`) | Optional (`false`) | Uses Origin + `X-Vossan AI-AI-Request: 1` |
| `SESSION_ENCRYPTION_KEY` | **Cloudflare Secret** | `wrangler secret put` | **Mandatory** (>= 32 random bytes) | Throws error in preview/prod when encrypting keys |
| `CSRF_SIGNING_SECRET` | **Cloudflare Secret** | `wrangler secret put` | **Mandatory** (>= 32 random bytes) | CSRF token header omitted |
| `TURNSTILE_SECRET_KEY` | **Cloudflare Secret** | `wrangler secret put` | **Mandatory** if `TURNSTILE_ENABLED=true` | Rejects Turnstile verification (`not_configured`) |
| `GEMINI_API_KEY` | **Cloudflare Secret** | `wrangler secret put` | Optional (server default) | Users supply their own Gemini key per session |
| `PORT` | Development-only | Local `.env` | Local Express only | Defaults to `3000` |

**Never commit secrets into `wrangler.jsonc`, `.env.example`, or source control.**

## 2. Deployment Commands

### Local Development
- **Express + Vite (existing workflow preserved)**: `npm run dev`
- **Cloudflare Worker bundle check**: `npm run worker:bundle:check`
- **Cloudflare Worker local dev (with Wrangler installed)**:
  ```bash
  npm run build
  npx wrangler dev
  ```
  Create a local `.dev.vars` (gitignored) with local test secrets:
  ```bash
  SESSION_ENCRYPTION_KEY=dev-only-32-byte-random-secret-key
  CSRF_SIGNING_SECRET=dev-only-32-byte-csrf-signing-key
  ```

### Preview & Production Deployment
1. Build the Vite + PWA frontend into `./dist`:
   ```bash
   npm run build
   ```
2. Set Cloudflare Secrets per environment (never share secrets between preview and production):
   ```bash
   npx wrangler secret put SESSION_ENCRYPTION_KEY --env production
   npx wrangler secret put CSRF_SIGNING_SECRET --env production
   npx wrangler secret put TURNSTILE_SECRET_KEY --env production
   npx wrangler secret put GEMINI_API_KEY --env production   # optional
   ```
3. Update `ALLOWED_ORIGINS` and `TURNSTILE_EXPECTED_HOSTNAME` in `wrangler.jsonc` to your actual custom domain.
4. Dry-run bundle verification:
   ```bash
   npx wrangler deploy --env production --dry-run
   ```
5. Deploy (requires explicit production approval):
   ```bash
   npx wrangler deploy --env production
   ```

## 3. Manual Cloudflare Dashboard Configuration Checklist

Deploying the Worker via Wrangler **does not** configure zone-level or account-level Cloudflare protections. Configure these manually in the Cloudflare Dashboard:

1. **Custom Domain & Origin Isolation**:
   - Attach your custom domain under **Workers & Pages → vossan-ai-production → Settings → Domains & Routes**.
   - Keep `workers_dev: false` in `env.production` so attackers cannot bypass zone WAF rules via `*.workers.dev`.
2. **SSL/TLS**:
   - Set SSL/TLS encryption mode to **Full (strict)**, enable **Always Use HTTPS**, and enable **Minimum TLS Version 1.2**.
3. **WAF & Bot Protections (Endpoint-Aware)**:
   - Enable **Cloudflare Free Managed Ruleset** (Free plan) or **OWASP Core Ruleset** (Pro+).
   - Enable **Browser Integrity Check**.
   - Enable **Bot Fight Mode** (Free plan) or **Super Bot Fight Mode** (Pro/Business) — **do not** enable a blanket JS challenge on `/api/ai/chat/stream` or `/sw.js`, which would break SSE streaming and PWA updates.
   - Add a **WAF Custom Rule** for `/api/ai/*` blocking empty User-Agent / known scraper toolkits while allowing standard browser fetches.
4. **Turnstile Widget Setup**:
   - Create separate Turnstile widgets for Preview and Production hostnames under **Turnstile → Add Widget** (Managed mode).
   - Store the widget secret in `TURNSTILE_SECRET_KEY` via `wrangler secret put`.
5. **Spending Limits & Alerts**:
   - Configure **Workers & Durable Objects Spending Limits** and 80% email alerts in **Billing → Usage & Limits** to prevent surprise charges under DDoS or abuse spikes.

## 4. Plan Limits & Cost Budget Reference

Verified against [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) and [Cloudflare Durable Objects Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/):

| Resource | Workers Free | Workers Paid ($5/mo min) | Vossan AI Safeguard |
|---|---|---|---|
| Worker Requests | 100,000 / day | Unlimited ($0.30/M after 10M) | Edge `ratelimits` sheds floods before DO |
| Worker CPU Time | 10 ms / request | 30s default (up to 5 min) | Zero heavy CPU; native `fetch` streaming |
| Subrequests / request | 50 | 10,000 | Max 3–4 internal/upstream subrequests |
| HTTP Wall Duration | Unlimited (while connected) | Unlimited (while connected) | SSE bounded to 60s total / 25s first-token |
| Durable Objects (SQLite) | 100k req/day, 13k GB-s/day, 5 GB | 1M req/mo, 400k GB-s/mo, 5 GB-mo | 24h Alarm `deleteAll()` prevents storage growth |
| Worker Bundle Size | 64 MiB uncompressed | 64 MiB uncompressed | Verified 961 KB uncompressed (~1.5% of limit) |

## 5. Secret Rotation Policy

- **Rotation of `CSRF_SIGNING_SECRET`**: Update via `wrangler secret put`; existing browsers refresh their CSRF token on the next `GET /api/ai/config`.
- **Rotation of `SESSION_ENCRYPTION_KEY`**: Active sessions with encrypted user keys will fail decryption and prompt users to re-enter their key in AI Setup (24h max impact window).
- **Rotation of `TURNSTILE_SECRET_KEY` / `GEMINI_API_KEY`**: Zero-downtime update via `wrangler secret put`.
