# Meridian — Cloudflare Preview Setup Guide

This step-by-step guide walks you through setting up and deploying a **Preview** version of Meridian on Cloudflare. It is written for anyone new to Cloudflare and keeps your **Preview** environment completely separate from **Production**.

> **Important Safety Rule — Never Touch Production**
> Every command in this guide includes `--env preview` (or targets `meridian-premium-db-preview`). Never run `--env production` and never select `meridian-ai-production` while setting up Preview.

---

## What You Are Setting Up (Plain-English Overview)

When Meridian runs on Cloudflare Preview, four Cloudflare pieces work together:

1. **Cloudflare Worker (`meridian-ai-preview`)** — Hosts the Meridian web app (`./dist`) and handles `/api/*` requests. In **Free Mode**, Meridian stays 100% local in your browser and makes **zero** Worker, Durable Object, or D1 calls.
2. **Cloudflare D1 Database (`meridian-premium-db-preview`)** — A SQLite database used **only** for Premium Mode accounts, multi-device sync, leaderboard scores, and community posts/comments.
3. **Cloudflare Durable Objects (`SessionCoordinatorDO`, `GlobalQuotaCoordinatorDO`, `UserSyncCoordinatorDO`)** — Lightweight per-session / per-account state coordinators automatically created by Cloudflare when you deploy.
4. **Cloudflare Secrets** — Encrypted keys stored safely inside Cloudflare (never committed to Git).

---

## Step 1 — Prerequisites on Your Computer

1. Make sure you have a Cloudflare account at [dash.cloudflare.com](https://dash.cloudflare.com).
   - **Note on Durable Objects**: Meridian uses SQLite-backed Durable Objects (`SessionCoordinatorDO`, `GlobalQuotaCoordinatorDO`, `UserSyncCoordinatorDO`), which are available on Cloudflare's Workers Free plan and Workers Paid plan.
2. Open your terminal in the Meridian project folder (`/Users/julian/Projects/Meridian-AI`).
3. Confirm you can run Wrangler (Cloudflare's official CLI) via `npx` (`wrangler` is not installed in `package.json`, so `npx wrangler` downloads and runs it on demand without modifying project dependencies):
   ```bash
   npx wrangler --version
   ```
4. Sign in to Cloudflare from your terminal (this opens your browser to log in directly with Cloudflare — never paste tokens or passwords into chat):
   ```bash
   npx wrangler login
   ```
   **How to verify Step 1 succeeded**: Run `npx wrangler whoami`. You should see your Cloudflare account email and Account ID.

---

## Step 2 — Create the Preview D1 Database

You can create the Preview D1 database either in the **Cloudflare Dashboard** (recommended for visual clarity) or via CLI. Pick **one** method below.

### Option A: Using the Cloudflare Dashboard (Click-by-Click)

1. Log in to [dash.cloudflare.com](https://dash.cloudflare.com).
2. In the left sidebar, click **Storage & Databases** → **D1 SQL Database**.
3. Click the blue **Create** (or **Create database**) button.
4. Enter the exact database name:
   ```text
   meridian-premium-db-preview
   ```
5. Leave the location as **Automatic** (or pick a region near you) and click **Create**.
6. On the database overview page, find **Database ID** (a UUID like `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`) and copy it.

### Option B: Using the Terminal

```bash
npx wrangler d1 create meridian-premium-db-preview
```

Copy the `database_id` printed in the terminal output.

**How to verify Step 2 succeeded**: In the Cloudflare Dashboard under **Storage & Databases → D1 SQL Database**, you see `meridian-premium-db-preview` listed with 0 tables.

---

## Step 3 — Paste the Preview Database ID and Preview Hostname into `wrangler.jsonc`

Open `wrangler.jsonc` in your editor and locate the `"env" → "preview"` section (do **not** edit `"production"`):

1. Replace `REPLACE_WITH_PREVIEW_D1_DATABASE_ID` with the Database ID you copied in Step 2:
   ```jsonc
   "d1_databases": [
     {
       "binding": "MERIDIAN_DB",
       "database_name": "meridian-premium-db-preview",
       "database_id": "PASTE-YOUR-PREVIEW-DATABASE-ID-HERE",
       "migrations_dir": "migrations"
     }
   ]
   ```
2. Find your Cloudflare `workers.dev` subdomain in the Cloudflare Dashboard:
   - Click **Workers & Pages** in the left sidebar.
   - Look on the right-hand panel for **Your subdomain** (for example, `myname.workers.dev`).
3. Update `ALLOWED_ORIGINS` and `TURNSTILE_EXPECTED_HOSTNAME` inside `"env" → "preview" → "vars"`:
   - **If using the default `workers.dev` Preview URL** (easiest for your first Preview):
     ```jsonc
     "ALLOWED_ORIGINS": "https://meridian-ai-preview.<your-subdomain>.workers.dev",
     "TURNSTILE_EXPECTED_HOSTNAME": "meridian-ai-preview.<your-subdomain>.workers.dev"
     ```
   - **If using a custom Preview hostname** (e.g., `preview.yourdomain.com`):
     ```jsonc
     "ALLOWED_ORIGINS": "https://preview.yourdomain.com",
     "TURNSTILE_EXPECTED_HOSTNAME": "preview.yourdomain.com"
     ```

**How to verify Step 3 succeeded**: Build the frontend (`npm run build`) and run the strict deploy-readiness check:
```bash
npm run build
npm run worker:config:check:deploy
```
You should see `PASS (DEPLOY-READY): wrangler.jsonc validated (...)`. (If any `REPLACE_WITH_*` placeholder or `dist/` asset is missing, this command exits with an error so you cannot accidentally deploy an incomplete config.)

---

## Step 4 — Apply the D1 Database Migrations (in Exact Order)

Meridian has two SQL migrations in `migrations/` that Wrangler applies in strict numeric order:
1. `migrations/0001_premium_initial_schema.sql` — Creates `users`, `user_sessions`, `devices`, `sync_records`, `applied_mutations`, `sync_cursors`, `xp_ledger_entries`, `day_session_records`, `community_posts`, `community_comments`, `community_reports`, and `account_lifecycle_events`.
2. `migrations/0002_auth_recovery_and_verification.sql` — Adds `email_verified_at_ms` to `users` and creates `auth_action_tokens`.

Run the migration command against the **remote Preview** database:

```bash
npx wrangler d1 migrations apply meridian-premium-db-preview --remote --env preview
```

When Wrangler asks you to confirm applying `0001_premium_initial_schema.sql` and `0002_auth_recovery_and_verification.sql`, type `y` and press Enter.

**How to verify Step 4 succeeded**:
- Terminal prints both migrations with a green checkmark (`✅`).
- In the Cloudflare Dashboard → **Storage & Databases → D1 SQL Database → meridian-premium-db-preview → Tables**, you see all 13 tables (including `users`, `sync_records`, `xp_ledger_entries`, `community_posts`, and `auth_action_tokens`).

---

## Step 5 — Build and Perform the First Preview Deployment

Because Worker bindings, Durable Objects, and rate limiters are defined right inside `wrangler.jsonc` under `env.preview`, deploying creates the `meridian-ai-preview` Worker and attaches all bindings automatically:

- **D1 Binding**: `MERIDIAN_DB` → `meridian-premium-db-preview`
- **Durable Object Bindings & Migrations**:
  - `SESSION_COORDINATOR` → `SessionCoordinatorDO` (SQLite migration `v1`)
  - `GLOBAL_QUOTA_COORDINATOR` → `GlobalQuotaCoordinatorDO` (SQLite migration `v1`)
  - `USER_SYNC_COORDINATOR` → `UserSyncCoordinatorDO` (SQLite migration `v2`)
- **Edge Rate Limit Bindings**: `EDGE_API_RATE_LIMITER`, `EDGE_AI_RATE_LIMITER`, `EDGE_AUTH_TEST_RATE_LIMITER`
- **Static Assets Binding**: `ASSETS` → `./dist` (with SPA routing, `/api/*` handled by the Worker first, and `public/_headers` copied to `dist/_headers` so Cloudflare Static Assets serves CSP & PWA cache headers with 0 Worker invocations)

Run these commands in order:

```bash
# 1. Build the frontend + PWA into ./dist
npm run build

# 2. Strict deploy-readiness check (blocks if any placeholder or dist/ file is missing)
npm run worker:config:check:deploy

# 3. Dry-run check (verifies bundle and config without publishing)
npx wrangler deploy --env preview --dry-run

# 4. Deploy to Preview ONLY (never touches production)
npx wrangler deploy --env preview
```

> **Important**: Complete **Step 6 (Secrets)** immediately after Step 5 and **before** running live functional tests in Step 9.

**How to verify Step 5 succeeded**:
- Wrangler prints the live Preview URL: `https://meridian-ai-preview.<your-subdomain>.workers.dev`.
- In the Cloudflare Dashboard → **Workers & Pages → meridian-ai-preview → Settings → Bindings**, you see `MERIDIAN_DB`, `SESSION_COORDINATOR`, `GLOBAL_QUOTA_COORDINATOR`, `USER_SYNC_COORDINATOR`, the three `EDGE_*_RATE_LIMITER` bindings, and `ASSETS`.

---

## Step 6 — Add Required Secrets in Cloudflare

**Never commit secrets into `wrangler.jsonc` or Git, and never paste secrets into chat.**

### Required Secrets for Preview

| Secret Name | Required? | What It Is Used For | How to Generate Locally |
|---|---|---|---|
| `SESSION_ENCRYPTION_KEY` | **Required** | Encrypts per-session AI credentials using AES-256-GCM inside `SessionCoordinatorDO` (minimum 32 random bytes) | `openssl rand -hex 32` |
| `CSRF_SIGNING_SECRET` | **Required** | Signs HMAC-SHA256 CSRF protection tokens bound to each session (minimum 32 random bytes) | `openssl rand -hex 32` |
| `GEMINI_API_KEY` | Optional | Server-default Google Gemini key if you want users to try AI without entering their own key. If omitted, users still use direct browser-to-Google AI Studio BYOK normally. | From Google AI Studio |
| `TURNSTILE_SECRET_KEY` | Optional (not needed while `TURNSTILE_ENABLED=false`) | Server-side verification key for Cloudflare Turnstile once a frontend Turnstile widget is enabled | From Cloudflare Dashboard → Turnstile |
| `PAYMENT_WEBHOOK_SECRET` | Optional (future) | Webhook verification secret for a future paid billing provider (not active during Free Preview) | Leave unset during Free Preview |

### Where to Enter Secrets

**Option A — Cloudflare Dashboard (Click-by-Click):**
1. Go to **Workers & Pages** → click **meridian-ai-preview** (confirm it says `-preview`, not `-production`).
2. Click **Settings** → **Variables and Secrets**.
3. Click **+ Add**, select **Secret**, enter the **Variable name** (e.g., `SESSION_ENCRYPTION_KEY`), paste the random value you generated locally, and click **Deploy** / **Save**.
4. Repeat for `CSRF_SIGNING_SECRET` (and optionally `GEMINI_API_KEY`).

**Option B — Wrangler CLI (prompts securely in your terminal):**
```bash
npx wrangler secret put SESSION_ENCRYPTION_KEY --env preview
npx wrangler secret put CSRF_SIGNING_SECRET --env preview
# Optional:
npx wrangler secret put GEMINI_API_KEY --env preview
```

**How to verify Step 6 succeeded**: In **Workers & Pages → meridian-ai-preview → Settings → Variables and Secrets**, both `SESSION_ENCRYPTION_KEY` and `CSRF_SIGNING_SECRET` appear as encrypted secrets (`Value encrypted`).

---

## Step 7 — Review Environment Variables (Already Pre-Configured in `wrangler.jsonc`)

These non-secret variables are already set under `env.preview.vars` in `wrangler.jsonc` and can also be viewed in **Workers & Pages → meridian-ai-preview → Settings → Variables and Secrets**:

| Variable | Preview Value | Purpose |
|---|---|---|
| `ENVIRONMENT` | `preview` | Identifies the Preview environment |
| `PREVIEW_PREMIUM_FREE_FOR_ALL` | `true` | Unlocks Premium Mode free during the Preview period (without faking paid entitlements) |
| `ALLOWED_ORIGINS` | Your Preview origin (`https://...`) | Strict CORS and CSRF origin allowlist |
| `TURNSTILE_ENABLED` | `false` | Keeps `/api/ai/test` working in Preview until a Turnstile frontend widget is mounted |
| `TURNSTILE_FAIL_MODE` | `closed` | Fail-closed safety default whenever Turnstile is enabled later |
| `TURNSTILE_EXPECTED_HOSTNAME` | Your Preview hostname | Expected hostname when Turnstile is enabled later |
| `VERIFY_CUSTOM_DNS_VIA_DOH` | `true` | Blocks private/internal IPs on custom AI provider URLs (SSRF defense) |
| `REQUIRE_STRICT_CSRF_TOKEN` | `false` | Enforces Origin + custom header checks (upgradeable to strict token mode) |

---

## Step 8 — Optional: Attach a Custom Preview Hostname

If you want `https://preview.yourdomain.com` instead of `*.workers.dev`:
1. Make sure your domain is added to Cloudflare DNS.
2. Go to **Workers & Pages** → **meridian-ai-preview** → **Settings** → **Domains & Routes**.
3. Click **+ Add** → **Custom Domain**.
4. Enter `preview.yourdomain.com` and click **Add Custom Domain**. Cloudflare automatically provisions DNS and HTTPS.
5. Make sure `ALLOWED_ORIGINS` in `wrangler.jsonc` (`env.preview.vars`) matches `https://preview.yourdomain.com`, then re-run `npx wrangler deploy --env preview`.

---

## Step 9 — Verify Your Live Preview Deployment

Once Steps 1–7 are complete, open your Preview URL in a browser and check:

1. **Free Mode Isolation**: Open browser DevTools → Network tab. Visit `/profile`, `/habits`, and `/planner` in Free Mode. Confirm **zero** `/api/*` requests are sent.
2. **Premium Mode Toggle & Ad Placeholder**: On `/profile`, enable **Premium Mode (Free Preview)**. Visit `/` (Dashboard) and confirm the clean `Reserved Ad Space · Free Premium Preview` card appears.
3. **Account Registration & Multi-Device Sync**: Register a test account on `/profile`, confirm sync stays **off** until you check **Automatic Multi-Device Sync**, create a goal/task, and verify sync succeeds (`Up to date · Last synced ...`).
4. **Leaderboard & Community**: Visit `/leaderboard` and `/community` and confirm both load cleanly from your Preview D1 database.
5. **Production Untouched**: In the Cloudflare Dashboard → **Workers & Pages**, confirm no `meridian-ai-production` Worker or production D1 database was created or modified.

---

## Intentionally Unconfigured External Integrations

These integrations are **not** required for Preview and remain cleanly stubbed with honest fallback behavior:

- **Transactional Email Delivery**: `/api/auth/verify-email/request` and `/api/auth/recovery/request` intentionally return `503 EMAIL_DELIVERY_NOT_CONFIGURED` until you wire a real email provider into `EmailDeliveryProviderPort`.
- **Google AdSense (`VITE_ADSENSE_*`)**: Leave `VITE_ADSENSE_PUBLISHER_ID` and `VITE_ADSENSE_SLOT_*` blank for Preview. Meridian displays clean user-facing `Reserved Ad Space · Free Premium Preview` placeholders with zero fake ads.
- **Payment / Subscription Provider**: No payment processor is integrated during the Free Preview period. `hasPremiumEntitlement` remains strictly server-verified (`false`), and Profile shows the **Free During Preview** placeholder.
