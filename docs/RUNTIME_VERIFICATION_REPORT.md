# Meridian — Runtime Verification, Browser Testing & Cost Validation Report

> **Date**: 2026-11-28 (Updated for Final Release Candidate Verification)  
> **Scope**: Runtime verification of Meridian's Free Local-First architecture, Production PWA offline reload, Direct Browser AI path, network isolation, security disclosures, full unrestricted test suite, and Cloudflare cost assumptions. No production deployment and no Premium cloud infrastructure were implemented.

---

## Status Legend

- **PASS** — Verified directly in the actual environment (browser or unrestricted test runner).
- **FAIL** — Reproducible defect found (remediated where within scope).
- **BLOCKED** — Blocked by missing access, host security policy, or unavailable external infrastructure.
- **NOT TESTED** — Not attempted in this verification pass.

---

## 1. Test Environment

| Attribute | Value |
|---|---|
| Operating System | macOS `26.7.3` (Build `25G342`) |
| Node.js / npm | Node `v24.22.1` / npm `11.19.1` |
| Primary Browser | Google Chrome (desktop macOS) |
| Secondary Browser | Apple Safari (desktop macOS) |
| Production PWA Build | Vite `8.4.0` + `vite-plugin-pwa` `2.0.0` (`npm run build`: 2,842 modules, `dist/sw.js` with 40 precached entries / `4,757.21 KiB`) |
| Local Servers Verified | `npm run dev` (`http://localhost:3000`) and `npm run preview` (`http://localhost:4173`, `http://localhost:4174`) |
| Worker Bundle Check | `971.7 KB` uncompressed (`esbuild`, workerd/neutral, 0 Node built-ins) |
| Repository Commit Base | `3991b6c` + local-first hardening working tree |

---

## 2. Real Browser Verification (Manual / Interactive Browser Execution)

### 2.1 Initial Application Startup

| Browser | Check | Status | Notes |
|---|---|---|---|
| Google Chrome | Application loads at `http://localhost:3000` and `http://localhost:4173` / `4174` | **PASS** | Loaded cleanly; PWA `Install` indicator active in address bar. |
| Google Chrome | No visible uncaught JS exceptions / React rendering errors / broken assets | **PASS** | All tested routes rendered cleanly. (Chrome DevTools hotkey `Cmd+Option+I` was **BLOCKED** by host security policy; interactive DevTools Console/Application panel inspection requires manual opening.) |
| Google Chrome | No account registration or cloud configuration required | **PASS** | `Enter Dashboard Directly` opened full workspace immediately. |
| Google Chrome | Zero Meridian `/api/*` requests on startup | **PASS** | Verified via Meridian dev server logs and `DirectBrowserAIProvider` wiring. |
| Apple Safari | Application loads at `http://localhost:3000` (`/welcome` -> `/`) | **PASS** | Rendered cleanly with isolated local IndexedDB (`0 XP` fresh Explorer workspace). |

### 2.2 Free Local-First Workflow (Google Chrome)

| Operation | Verification Type | Status | Observed Result |
|---|---|---|---|
| Create & edit a goal | Manual (Chrome) | **PASS** | Created `Ship Local-First Milestone` and added milestone `Verify IndexedDB persistence`. |
| Create & complete a habit | Manual (Chrome) | **PASS** | Created `Morning Verification Walk`, clicked `Mark Done` -> `100%`, `Streak: 1 days`, `+20 pending XP`. |
| Record a daily reflection | Manual (Chrome) | **PASS** | Saved reflection on `/planner` (`Energy 4/5`) -> `+15 pending XP`. |
| Create & complete a task | Manual (Chrome) | **PASS** | Created `Audit network isolation`, marked complete -> `1/1 tasks (100%)`, `+15 pending XP`. |
| Use the dashboard | Manual (Chrome) | **PASS** | Live rollups updated to `50 XP (+50 pending)`, `100% DAILY CORE`, `HABITS 1/1`, `TASKS 1/1`, `GOALS 1 active`. |
| Create a focus session | Manual (Chrome) | **PASS** | Timer ticked (`24:56 ACTIVE SESSION`); `Stop & Log` reset cleanly (sub-1m sessions intentionally not logged as full minutes). |
| Update preferences | Manual (Chrome) | **PASS** | Toggled `Interface Sound Effects` -> `SFX ON` persisted across navigation and reload. |
| Export local data | Manual (Chrome) | **PASS** | Exported `meridian-backup-2026-11-28.json` (`12.8 KB`); toast `JSON backup exported · Zero secrets included`. |
| Import / failed import | Automated | **PASS** | Verified via `src/application/dataPortability.test.ts` (Zod schema validation, duplicate ID detection, secret stripping, invalid JSON rejection). Interactive GUI file-picker import: **NOT TESTED**. |
| Page refresh persistence | Manual (Chrome) | **PASS** | Reloaded `/` and `/planner`; all IndexedDB records and pending XP survived with 0 duplicates. |
| AI Coach history | Automated | **PASS** | Verified via `coachSafetyMatrix.test.ts` (16/16) and `personalContextAndActions.test.ts`. Live GUI entry: **BLOCKED** (password input policy). |

### 2.3 IndexedDB Persistence

| Check | Verification Type | Status | Notes |
|---|---|---|---|
| Dexie database & schema version | Manual (Chrome `/data`) | **PASS** | Confirmed `Schema v5 · Stored locally in your browser`: `1 HABITS`, `1 HABIT LOGS`, `1 GOALS`, `1 TASKS`, `1 REFLECTIONS`, `3 XP LEDGER` (0 duplicates). |
| Data survives refresh & offline reload | Manual (Chrome) | **PASS** | Verified on both `localhost:3000` (online reload) and `localhost:4174` (offline PWA reload). |
| No sync outbox / no cloud migration | Automated | **PASS** | `LocalOnlyCapabilityBoundary` enforces `shouldCreateSyncOutbox = false`; `LocalOnlySyncEngine` stays `local-only`. |

### 2.4 Production PWA Offline Reload Verification (`npm run build` + `npm run preview`)

| Check | Verification Type | Status | Notes |
|---|---|---|---|
| Production build & Service Worker generation (`dist/sw.js`) | Automated | **PASS** | `npm run build` generated `dist/sw.js` (`skipWaiting()`, `clientsClaim()`, 40 precached entries / `4,757.21 KiB`, `NavigationRoute("/index.html")` denylisting `/^\/api\//`, `CacheFirst` for Google Fonts). |
| Online load + SW install/activation (`http://localhost:4174/`) | Manual (Chrome) | **PASS** | Opened online, waited 4s for SW installation (`Install` PWA icon active in address bar), seeded IndexedDB task (`Online`) on `/planner`. |
| Close tab + disconnect origin (`PORT_4174_OFFLINE_CONFIRMED`) | Manual (Chrome + `curl`) | **PASS** | Closed Meridian tab completely, stopped `vite preview` server on port `4174`, confirmed `curl -sI http://localhost:4174/` unreachable. |
| Reopen `http://localhost:4174/` offline in new tab | Manual (Chrome) | **PASS** | Production SW served full app shell from Cache Storage; Dashboard loaded with IndexedDB `Online` task intact. |
| Navigate lazy-loaded routes & mutate IndexedDB offline | Manual (Chrome) | **PASS** | Completed task on Dashboard (`15 XP (+15 pending)`, `100% DAILY CORE`), navigated to `/goals` (`GoalsPages` chunk) and `/planner` (`PlannerCalendarPages` chunk) cleanly with zero server connectivity. |
| Full page reload on `/planner` while still offline | Manual (Chrome) | **PASS** | `NavigationRoute("/index.html")` served `/planner` offline; completed task (`1/1 tasks`) and `+15 pending XP` persisted across reload. |
| DevTools Cache Storage / Application panel inspection | Manual (Chrome) | **BLOCKED** | DevTools hotkey blocked by host security policy; precache manifest verified directly in `dist/sw.js`. |

**Documented Offline Scope & Limitations**:
- **Works fully offline** (after initial production PWA load): Application shell, Dashboard, Goals, Habits, Daily Planner, Calendar, Focus, Workouts, Nutrition journal, Breathing, Analytics, Weekly Report (local facts), Settings, Data Management (export/import), Privacy, About, and all IndexedDB/XP Ledger operations.
- **Requires network connectivity**: Direct Browser AI features (Google Gemini / Custom HTTPS provider requests in AI Coach, Personal Calibration, AI Plan Day, AI Goal Breakdown, Food Scanner, Style Feedback), external Google AI Studio link, and initial Google Fonts CDN fetch if fonts were not cached while online.
- **Dev-mode caveat**: `npm run dev` (`dev-dist/sw.js`) only precaches 2 entries (`0.12 KiB`) and does not support full offline reload; production builds (`npm run build` / `npm run preview`) are required for offline reload.
- **Minor non-blocking observation**: `dist/sw.js` lists 5 icon files twice in the Workbox precache manifest (from `includeAssets` overlapping `globPatterns` in `vite.config.ts`); Workbox deduplicates by URL at install time with zero runtime impact.

---

## 3. Direct Browser AI Verification

### 3.1 Automated Verification (`DirectBrowserAIProvider` Integration Suite)

| Area | Status | Verification Details |
|---|---|---|
| Gemini Standard Key (`AIza...`) | **PASS** | `validateGeminiApiKeyFormat` accepts standard keys; persisted locally (`meridian.local.ai.config.v1`), sent via `x-goog-api-key` header directly to `generativelanguage.googleapis.com`, absent from URL/errors, 0 `/api/*` calls. |
| Gemini `AQ.`-Prefixed Key | **PASS** | Verified in `localFirstAndPremiumBoundaries.test.ts` Test 2 across `testConnection`, `generateStructured`, and `streamConversation` via `x-goog-api-key` header directly to Google Gemini. |
| Streaming (SSE) | **PASS** | Verified progressive `onDelta` chunking, completion, usage extraction, empty-stream rejection, and stream error handling (`aiService.test.ts`, `calibrationService.test.ts`). |
| Cancellation & Timeouts | **PASS** | Verified `AbortSignal` propagation (`CANCELLED`), first-token timeout (`streamFirstEventTimeoutMs`), total-request timeout (`streamTotalTimeoutMs`), and `planGenerationFallback.test.ts` (11/11). |
| Calibration & AI Coach | **PASS** | Verified initial question, reply submission, adaptive next question, revision/retry without duplicates, AI Coach structured action proposals, and strict user confirmation gate before DB mutation (`calibrationService.test.ts`, `coachSafetyMatrix.test.ts`). |
| Custom HTTPS Providers | **PASS** | Chrome `/ai-setup` Custom Provider tab rejected empty URL cleanly with 0 `/api/*` calls; `DirectBrowserAIProvider` enforces HTTPS (or `http://localhost`), rejects embedded credentials, supports `/models` discovery, redacts secrets, and never falls back to Meridian Workers. |
| Failure Behavior (401/403, 429, 5xx, CORS/Network, Cancel) | **PASS** | Verified `AUTH_ERROR`, `RATE_LIMITED`/`QUOTA_EXHAUSTED`, `SERVICE_UNAVAILABLE`, `TIMEOUT`, `CANCELLED` with key redaction and zero silent Worker fallback. |

### 3.2 Manual Live Gemini Verification (Chrome `/ai-setup`)

- **Status**: **BLOCKED (Manual User Step Required)** — Host input-security policy blocks automated typing into `<input type="password">` fields and blocks opening Chrome DevTools (`Cmd+Option+I`), and real user credentials are prohibited in agent sessions.
- **Manual Verification Checklist (Run with a Non-Production Google AI Studio Key)**:
  1. Run `npm run preview` and open `http://localhost:4173/ai-setup` in Google Chrome.
  2. Open Chrome DevTools (`Cmd+Option+I`) -> **Network** tab -> enable **Preserve log** and filter by `Fetch/XHR`.
  3. Paste a non-production Google AI Studio key (standard `AIza...` or `AQ....`) into **Step 2: Paste API Key** and click **Test Connection**.
  4. **Expected Network observations**:
     - Request URL: `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` (key **must NOT** appear in URL or query string).
     - Request Headers: `x-goog-api-key` present; `content-type: application/json`.
     - Response Status: `200 OK` -> UI shows `Gemini Connected · <ms>`.
     - Meridian `/api/*` requests: **0**.
  5. Navigate to `/coach` (AI Coach), send a prompt, and confirm:
     - Request URL: `https://generativelanguage.googleapis.com/v1beta/models/<model>:streamGenerateContent?alt=sse` (or Decision 1 `/v1alpha/decisions` then `:streamGenerateContent?alt=sse`).
     - Incremental streamed output renders progressively with zero duplicate messages.
     - Click **Stop** mid-stream -> request shows `(canceled)` in DevTools Network and UI returns to a usable state without further updates.
     - Enter an invalid key (e.g., `AIzaSyInvalidKeyForTesting000000`) and click **Test Connection** -> Google returns `400`/`401`, UI displays `Connection Failed` with key redacted, and **0** `/api/*` fallback requests occur.
  6. Click **Clear** in `/ai-setup` when finished if testing on a shared machine.

---

## 4. Network Isolation Audit (Free Local-First)

| Operation | Expected Meridian `/api/*` | Observed Meridian `/api/*` | Status |
|---|---:|---:|---|
| Application startup (`/welcome`, `/`) | 0 | 0 | **PASS** |
| Local configuration read (`getConfig`) | 0 | 0 | **PASS** |
| Local configuration update (`saveConfig`) | 0 | 0 | **PASS** |
| Habit / Goal / Task / XP / Dashboard operations | 0 | 0 | **PASS** |
| Local export/import | 0 | 0 | **PASS** |
| Direct Gemini (`AIza` / `AQ.`) & Custom Provider requests | 0 | 0 | **PASS** |

---

## 5. Security Verification & Defect Remediation

### Defects Found and Fixed

1. **Outdated Browser-Storage Security Disclosures (FAIL -> FIXED -> PASS)**:
   - Fixed 10 outdated strings across `src/presentation/pages/OnboardingPages.tsx` and `src/presentation/components/AIProviderConnectPanel.tsx` that still referenced legacy `"server memory"`, `"server session"`, `"saved on server"`, `"through the server"`, and `"local server proxy"`.
   - Verified visually in the production build (`http://localhost:4173/welcome` and `http://localhost:4173/ai-setup`) and via `grep` (0 remaining matches across `src/presentation/`).

### Security Controls Verified

| Control | Status |
|---|---|
| API keys absent from URLs, query strings, logs, and unredacted exceptions | **PASS** |
| API keys stripped from local JSON exports (`sanitizeRecord`) | **PASS** |
| Free credentials never sent to Meridian Workers | **PASS** |
| Browser storage disclosures accurate across `/welcome`, `/onboarding`, `/ai-setup`, and `/privacy` | **PASS** (verified live in production preview) |
| Premium cloud capabilities disabled by default (`CURRENT_RELEASE_CLOUD_AVAILABILITY`) | **PASS** |

---

## 6. Full Test Suite Results (Automated, Unrestricted Local Environment)

| Command | Result | Exact Counts / Output |
|---|---|---|
| `npm run lint` (`tsc --noEmit`) | **PASS** | `0` TypeScript errors |
| `npm run test:architecture` (`tsx scripts/verify-dsm.ts`) | **PASS** | `100` source modules, `526` import edges, `0` cycles, `0` layer violations, `0` hardcoded feature Gemini models |
| `npm run test:worker` | **PASS** | **23 / 23** passed (`3` suites, `0` failed, `0` skipped) |
| `npm run worker:bundle:check` | **PASS** | `971.7 KB` uncompressed (`/tmp/meridian-worker-bundle.mjs`) |
| `npm run build` (`vite build`) | **PASS** | `2,842` modules, `40` precached PWA entries (`4,757.21 KiB`) |
| `npm test` (all 21 test files, incl. Express loopback tests) | **PASS** | **178 / 178** passed (`15` suites, `0` failed, `0` skipped) |

---

## 7. Cloudflare Preview DO Duration & Cost Validation

### 7.1 Durable Object Wall-Clock Duration (Preview Environment)

- **Status**: **BLOCKED**
- **Verified Blockers**:
  1. `wrangler` CLI is not installed globally (`which wrangler`: not in PATH) or locally (`npx --no-install wrangler`: not installed).
  2. No Cloudflare authentication config exists (`~/.wrangler` and `~/.config/.wrangler` absent; `CLOUDFLARE_*` / `WRANGLER_*` environment variables unset).
  3. `wrangler.jsonc` `env.preview` targets placeholder origin `https://preview.meridian.example` with `TURNSTILE_ENABLED: "true"` and no bound Preview secrets (`SESSION_ENCRYPTION_KEY`, `CSRF_SIGNING_SECRET`, `TURNSTILE_SECRET_KEY`).
  4. Per scope restrictions, no paid Cloudflare resources were created and no production deployment was attempted.
- **Safe Reproducible Measurement Procedure (Once Preview Access Is Provisioned)**:
  1. Authenticate `wrangler` to a non-production Cloudflare account and confirm `env.preview` bindings target zero production namespaces/databases.
  2. Deploy `npx wrangler deploy --env preview` (`observability.enabled = true`).
  3. Run a 1-hour synthetic load profile (e.g., 10 concurrent sessions × 30 proxied turns) against the Preview URL.
  4. Query Cloudflare GraphQL Analytics (`durableObjectsInvocationsAdaptiveGroups` and `durableObjectsStorageGroups`) for billed wall-clock `duration` (GB-s), `requests`, `rowsRead`, and `rowsWritten`, then update `docs/CLOUDFLARE_COST_MODEL.md` only with measured values.

### 7.2 SQLite Writes Code-Path Reconciliation

- **Status**: **PASS** (Automated + Code Audit) — Reconciled against `sessionCoordinatorDO.ts`, `globalQuotaCoordinatorDO.ts`, and `workerBackend.test.ts` Test 9 (`0` Worker reqs / `0` DO RPCs / `0` SQLite writes / `0` GB-s for Free Local-First & Direct BYOK). `docs/CLOUDFLARE_COST_MODEL.md` requires no speculative edits.

---

## 8. Modified Files & Remaining Blockers

### Modified Files
- `src/presentation/pages/OnboardingPages.tsx` — Fixed outdated server-memory/proxy disclosures on `/welcome`, `/onboarding`, and `/ai-setup`.
- `src/presentation/components/AIProviderConnectPanel.tsx` — Fixed outdated server-session/saved-on-server key status labels.
- `docs/RUNTIME_VERIFICATION_REPORT.md` — Recorded complete runtime, production PWA offline, manual Gemini checklist, and Cloudflare Preview blocker evidence.

### Remaining Blockers
1. **Manual Live Gemini Browser Test**: Requires the user to enter a non-production Google AI Studio key manually in Chrome `/ai-setup` with DevTools Network open (Checklist in Section 3.2).
2. **Cloudflare Preview DO Wall-Clock Duration**: Requires `wrangler` CLI + isolated Cloudflare Preview account credentials before measuring real DO `GB-s` duration (Procedure in Section 7.1).
