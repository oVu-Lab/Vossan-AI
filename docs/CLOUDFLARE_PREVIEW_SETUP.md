# Vossan AI — Cloudflare Pages + Worker Preview Setup Guide

This step-by-step guide walks you through deploying Vossan AI's **Preview** environment on Cloudflare using the split **Cloudflare Pages + Backend Worker** architecture:

1. **Cloudflare Pages (`vossan-ai` → `*.pages.dev`)** hosts the Vite/PWA frontend (`dist/`), serves all static files and SPA routes with unlimited free static requests (0 Function invocations), and forwards **only `/api/*`** via a minimal Pages Function (`functions/api/[[path]].ts`) using a Cloudflare **Service Binding (`MERIDIAN_API`)**.
2. **Cloudflare Worker (`vossan-ai-preview`, private — `workers_dev: false`)** remains the dedicated backend API service owning authentication (`meridian_auth_sid`), D1 (`meridian-premium-db-preview`), Durable Objects (`SessionCoordinatorDO`, `GlobalQuotaCoordinatorDO`, `UserSyncCoordinatorDO`), Premium Sync, Leaderboard, and Community APIs.

> **Important Safety Rule — Never Touch Production**
> Every command in this guide targets `--env preview` (or `meridian-premium-db-preview` and a Preview Pages branch). Never run `--env production`, never select `vossan-ai-production`, and never point Preview to Production D1 or Workers.

---

## Step 1 — Prerequisites & Local Cloudflare Sign-In

1. Have a Cloudflare account at [dash.cloudflare.com](https://dash.cloudflare.com).
2. Open your terminal in the repository root.
3. Confirm Wrangler runs via `npx` (`wrangler` is not installed in `package.json`; `npx wrangler` runs it on demand):
   ```bash
   npx wrangler --version
   ```
4. Sign in locally (opens Cloudflare in your browser — never paste tokens or passwords into chat):
   ```bash
   npx wrangler login
   npx wrangler whoami
   ```

---

## Part A — Backend API Worker Setup (`wrangler.worker.jsonc`)

### Step 2 — Create the Preview D1 Database

**Option A — Cloudflare Dashboard:**
1. Go to **Storage & Databases** → **D1 SQL Database** → **Create**.
2. Name it: `meridian-premium-db-preview` (matching `wrangler.jsonc` `database_name`).
3. Click **Create**, then copy the **Database ID** (UUID).

**Option B — Terminal:**
```bash
npx wrangler d1 create meridian-premium-db-preview
```

### Step 3 — Verify `wrangler.worker.jsonc` (`env.preview` Only)

Open `wrangler.worker.jsonc` and check **only** the `env.preview` block:
1. Confirm `env.preview.d1_databases[0].database_id` points to your `meridian-premium-db-preview` UUID (never Production).
2. `env.preview.vars.ALLOWED_ORIGINS` is preconfigured to `"https://*.vossan-ai.pages.dev"`, which safely allows single-label Cloudflare Pages commit (`https://<hash>.vossan-ai.pages.dev`) and branch (`https://<branch>.vossan-ai.pages.dev`) preview URLs in `preview` mode only (never in `production`, and never matching the bare `https://vossan-ai.pages.dev` production apex).

### Step 4 — Apply Preview D1 Migrations (in Exact Order)

Applies `migrations/0001_premium_initial_schema.sql` then `migrations/0002_auth_recovery_and_verification.sql` to `meridian-premium-db-preview` only:

```bash
npx wrangler d1 migrations apply meridian-premium-db-preview --remote --env preview -c wrangler.worker.jsonc
```

**Verify Step 4**: In **Storage & Databases → D1 SQL Database → meridian-premium-db-preview → Tables**, confirm all 13 tables exist (`users`, `user_sessions`, `devices`, `sync_records`, `applied_mutations`, `sync_cursors`, `xp_ledger_entries`, `day_session_records`, `community_posts`, `community_comments`, `community_reports`, `account_lifecycle_events`, `auth_action_tokens`).

### Step 5 — Deploy the Preview Backend Worker

```bash
npx wrangler deploy --env preview --dry-run -c wrangler.worker.jsonc
npx wrangler deploy --env preview -c wrangler.worker.jsonc
```

Because `env.preview.workers_dev` is `false`, `vossan-ai-preview` is **not** exposed as a primary `*.workers.dev` website — it is called privately by Cloudflare Pages through the `MERIDIAN_API` Service Binding.

### Step 6 — Set Required Secrets on the Preview Backend Worker

**Never commit secrets into `wrangler.jsonc` or Git, and never paste secrets into chat.**

Generate random 32-byte hex secrets locally (`openssl rand -hex 32`) and enter them via CLI or Dashboard (**Workers & Pages → vossan-ai-preview → Settings → Variables and Secrets**):

```bash
npx wrangler secret put SESSION_ENCRYPTION_KEY --env preview -c wrangler.worker.jsonc
npx wrangler secret put CSRF_SIGNING_SECRET --env preview -c wrangler.worker.jsonc
# Optional server-default Gemini key (users can always use direct browser BYOK without this):
npx wrangler secret put GEMINI_API_KEY --env preview -c wrangler.worker.jsonc
```

---

## Part B — Cloudflare Pages Frontend Setup (`wrangler.pages.jsonc`)

### Step 7 — Create the Cloudflare Pages Project (`vossan-ai`)

1. In the Cloudflare Dashboard, click **Workers & Pages** → **Create** → **Pages**.
2. Choose **Direct Upload** (or **Connect to Git** for automatic branch previews):
   - **Project name**: `vossan-ai` (gives public hostname `vossan-ai.pages.dev` and Preview branch hostnames `<branch>.vossan-ai.pages.dev`, subject to name availability).
   - If connecting Git: set **Build command** to `npm run build` and **Build output directory** to `dist`.

### Step 8 — Configure the Service Binding (`MERIDIAN_API`) in Cloudflare Dashboard

Keep Preview and Production completely separate:

1. Open **Workers & Pages** → **vossan-ai** (your Pages project) → **Settings** → **Bindings** (or **Functions → Service bindings**).
2. Under **Preview**:
   - Click **Add** → **Service binding**.
   - **Variable name**: `MERIDIAN_API`
   - **Service**: `vossan-ai-preview`
   - Click **Save**.
3. Under **Production** (only when you later prepare Production — do not touch Production during Preview testing):
   - **Variable name**: `MERIDIAN_API`
   - **Service**: `vossan-ai-production`

*(These exact bindings are also declared in `wrangler.pages.jsonc` under `env.preview.services` and `env.production.services`.)*

### Step 9 — Build and Deploy `dist/` to Cloudflare Pages Preview

```bash
# 1. Build frontend + PWA + copy public/_headers and public/_routes.json into dist/
npm run build

# 2. Run strict deploy-readiness validation (blocks if any placeholder or dist/ file is missing)
npm run worker:config:check:deploy

# 3. Deploy dist/ + functions/ to a Preview branch on *.pages.dev (never touches Production branch)
npx wrangler pages deploy dist --project-name=vossan-ai --branch=preview
```

Wrangler prints your live Preview URL (`<branch>.vossan-ai.pages.dev`, plus a unique deployment hash URL).

---

## Step 10 — Verify Your Live `*.pages.dev` Preview Deployment

Open your `<branch>.vossan-ai.pages.dev` URL in a browser (after completing Step 6 secrets!):

1. **Verify `*.pages.dev` Hostname & Static Assets**:
   - Confirm the site loads on `*.pages.dev` and SPA routes (`/profile`, `/habits`, `/planner`) reload cleanly without 404s.
   - Verify `dist/_routes.json` contains `{"version":1,"include":["/api/*"],"exclude":[]}` and check **Workers & Pages → vossan-ai → Metrics / Functions Logs**: browsing Free Mode pages (`/`, `/profile`, `/habits`, `/planner`) must record **0 Function invocations** and **0 `/api/*` requests** in DevTools Network tab.
2. **Verify API Proxying, Cookies & Auth**:
   - Enable **Premium Mode (Free Preview)** on `/profile` and register a test account.
   - In DevTools → Network → `POST /api/auth/register`:
     - Request URL is same-origin `/api/auth/register` on your `*.pages.dev` host.
     - Response includes `Set-Cookie: meridian_auth_sid=...; Path=/; HttpOnly; SameSite=Lax; ...; Secure` (host-only, no `Domain` attribute).
     - Response includes `Cache-Control: no-store, no-cache, must-revalidate, private`.
   - Reload `/profile` and confirm the session stays signed in and multi-device sync stays **off** until you explicitly enable it.
3. **Verify Production Untouched**:
   - Confirm `vossan-ai-production` and any Production D1 database were not created or modified.

---

## Intentionally Unconfigured External Integrations

- **Email Delivery Provider**: `/api/auth/verify-email/request` and `/api/auth/recovery/request` return `503 EMAIL_DELIVERY_NOT_CONFIGURED` until a real provider is wired into `EmailDeliveryProviderPort`.
- **Google AdSense (`VITE_ADSENSE_*`)**: Unconfigured by default; Free Mode shows 0 ads and Free Premium Preview renders clean `Reserved Ad Space · Free Premium Preview` placeholders.
- **Payment Provider**: Not integrated during Free Preview; `hasPremiumEntitlement` remains strictly server-verified (`false`).
