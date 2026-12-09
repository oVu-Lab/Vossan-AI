# Vossan AI — Production Deployment Guide

Cloudflare Pages (`vossan-ai`) deploys automatically on pushes to `main` via Cloudflare's GitHub integration and proxies `/api/*` through the `MERIDIAN_API` Service Binding to the Cloudflare Worker `vossan-ai-production`.

The Cloudflare Worker (`vossan-ai-production`) and its D1 database (`meridian-premium-db`) are deployed automatically by `.github/workflows/deploy-worker.yml` whenever the `CI` workflow succeeds on `main`, or manually via **Actions -> Deploy Production Worker -> Run workflow** on `main`.

---

## 1. One-Time GitHub Repository Setup

Add the following two GitHub Actions secrets under **Settings -> Secrets and variables -> Actions** (or scoped to the `production` GitHub Environment):

| Secret Name | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare Account ID (`0173b700012a7e135f199abc24629722`) |
| `CLOUDFLARE_API_TOKEN` | A scoped Cloudflare API token with the minimum permissions below |

### Minimum Cloudflare API Token Permissions
Create a custom API token in the Cloudflare Dashboard (**My Profile -> API Tokens -> Create Token**) scoped to your account with:
- **Account -> Workers Scripts -> Edit** (deploy `vossan-ai-production`)
- **Account -> D1 -> Edit** (apply remote D1 migrations to `meridian-premium-db`)
- **Account -> Workers AI -> Read** (bind `AI` Workers AI binding during deploy)
- **Account -> Account Settings -> Read** (resolve account metadata in Wrangler)

### Optional GitHub Environment Protection
Create a GitHub Environment named `production` (**Settings -> Environments -> New environment**) and optionally enable **Required reviewers** if you want manual approval before production Worker deploys run.

---

## 2. Cloudflare Worker Runtime Secrets vs. Non-Secret Vars

Non-secret configuration vars live in `wrangler.worker.jsonc` under `env.production.vars`.
Runtime secrets are **never** committed to git and must be set directly on `vossan-ai-production` via Wrangler:

```bash
npx wrangler secret put <SECRET_NAME> --config wrangler.worker.jsonc --env production
```

| Variable / Secret | Type | Where Set | Required for Launch | Purpose |
| --- | --- | --- | --- | --- |
| `ENVIRONMENT` | Var | `wrangler.worker.jsonc` (`production`) | Yes | Enables production fail-closed region gating and ignores `DEV_REGION_OVERRIDE` |
| `ALLOWED_ORIGINS` | Var | `wrangler.worker.jsonc` | Yes | Strict CORS/Origin allowlist (`https://vossan-ai.pages.dev`) |
| `TURNSTILE_ENABLED` | Var | `wrangler.worker.jsonc` (`true`) | Yes | Enforces Cloudflare Turnstile on protected endpoints |
| `TURNSTILE_FAIL_MODE` | Var | `wrangler.worker.jsonc` (`closed`) | Yes | Fail-closed Turnstile verification |
| `TURNSTILE_EXPECTED_HOSTNAME` | Var | `wrangler.worker.jsonc` | Yes | Verifies Turnstile token hostname (`vossan-ai.pages.dev`) |
| `VERIFY_CUSTOM_DNS_VIA_DOH` | Var | `wrangler.worker.jsonc` (`true`) | Yes | Server-side DNS-over-HTTPS SSRF guard for custom endpoints |
| `REQUIRE_STRICT_CSRF_TOKEN` | Var | `wrangler.worker.jsonc` (`true`) | Yes | Strict signed CSRF token enforcement |
| `PREVIEW_PREMIUM_FREE_FOR_ALL` | Var | `wrangler.worker.jsonc` (`true`) | Yes | Free preview Premium flag until paid checkout is enabled |
| `SESSION_ENCRYPTION_KEY` | **Secret** | `wrangler secret put` | **Yes** | Encrypts session credentials in Durable Objects |
| `CSRF_SIGNING_SECRET` | **Secret** | `wrangler secret put` | **Yes** | Signs per-session CSRF tokens |
| `TURNSTILE_SECRET_KEY` | **Secret** | `wrangler secret put` | **Yes** | Server-side Turnstile verification secret |
| `ADMIN_MODERATION_SECRET` | **Secret** | `wrangler secret put` | **Yes** (for admin queue) | Authenticates `/api/admin/*` moderation endpoints (fails closed 503 if unset) |
| `GEMINI_API_KEY` | **Secret** | `wrangler secret put` | Optional | Server-default Gemini key (not required for browser-direct BYOK) |
| `STRIPE_SECRET_KEY` | **Secret** | `wrangler secret put` | When paid billing launches | Stripe API secret for Paid Premium checkout |
| `STRIPE_WEBHOOK_SECRET` / `PAYMENT_WEBHOOK_SECRET` | **Secret** | `wrangler secret put` | When paid billing launches | HMAC-SHA256 verification for `/api/billing/webhook` |
| `CF_ACCESS_TEAM_DOMAIN` / `CF_ACCESS_AUD` | Var / Secret | Cloudflare Dashboard / Wrangler | Optional | Cloudflare Access JWT verification for admin moderation routes |

List currently configured secrets on production without revealing values:
```bash
npx wrangler secret list --config wrangler.worker.jsonc --env production
```

---

## 3. Manual Deployment

If you need to deploy from a local workstation (Node 22 + authenticated Wrangler):

```bash
npm ci
npm run typecheck
npm run test:worker
npm run worker:bundle:check
npm run worker:config:check:deploy
npx wrangler d1 migrations apply meridian-premium-db --remote --config wrangler.worker.jsonc --env production
npx wrangler deploy --config wrangler.worker.jsonc --env production
```

Or run the bundled script:
```bash
npm run deploy:production
```

---

## 4. Rollback Procedure

To roll back the Cloudflare Worker code to the previous deployment:

```bash
npx wrangler deployments list --config wrangler.worker.jsonc --env production
npx wrangler rollback --config wrangler.worker.jsonc --env production
```

> **Warning:** `wrangler rollback` rolls back **only** the Worker script. It does **not** undo applied D1 SQLite migrations. All migrations in `migrations/` must remain backward-compatible with the previous Worker version (additive columns/tables only, never destructive drops). If a migration must be reverted, author a new forward migration or restore from D1 Time Travel (`wrangler d1 time-travel`).
