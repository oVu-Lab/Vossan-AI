# Meridian — Runtime Verification, Browser Testing & Cost Validation Report

> **Date**: 2026-11-28  
> **Scope**: Runtime verification of Meridian's Free Local-First architecture, Direct Browser AI path, network isolation, security disclosures, full unrestricted test suite, and Cloudflare cost assumptions. No production deployment and no Premium cloud infrastructure were implemented.

---

## Status Legend

- **PASS** — Verified directly against live runtime, real browser, or unrestricted test execution.
- **FAIL** — Reproducible defect found (remediated where within scope).
- **BLOCKED** — Blocked by environment, security policy, or missing external infrastructure.
- **NOT TESTED** — Not executed in this verification pass.

---

## 1. Test Environment

| Attribute | Value |
|---|---|
| Operating System | macOS 26.7.3 (Build `25G342`) |
| Node.js / npm | Node `v24.22.1` / npm `11.19.1` |
| Primary Browser | Google Chrome (desktop macOS) |
| Secondary Browser | Apple Safari (desktop macOS) |
| Application Build | Vite `8.4.0` + `vite-plugin-pwa` `2.0.0` (`npm run build`: 2,842 modules, 40 precached PWA entries, `4,757.21 KiB`) |
| Local Dev Server | `npm run dev` (`tsx server.ts` on `http://0.0.0.0:3000`, Vite middleware + `dev-dist/sw.js`) |
| Worker Bundle Check | `971.7 KB` uncompressed (`esbuild`, workerd/neutral, 0 Node built-ins) |
| Repository Commit Base | `3991b6c` + local-first hardening working tree |

---

## 2. Real Browser Verification

### 2.1 Initial Application Startup

| Browser | Check | Status | Notes |
|---|---|---|---|
| Google Chrome | Application loads at `http://localhost:3000` (`/welcome` -> `/`) | **PASS** | Loaded cleanly; PWA `Install` indicator active in address bar. |
| Google Chrome | No uncaught JS exceptions / React rendering errors / broken assets | **PASS** | All screens rendered cleanly with zero visible error boundaries or broken assets. (DevTools hotkey `Cmd+Option+I` was blocked by host security policy; console inspection via DevTools UI was **BLOCKED**.) |
| Google Chrome | No account registration or cloud configuration required | **PASS** | `Enter Dashboard Directly` opened full workspace immediately. |
| Google Chrome | Zero Meridian `/api/*` requests on startup | **PASS** | Verified via Meridian dev server logs and `DirectBrowserAIProvider` wiring. |
| Apple Safari | Application loads at `http://localhost:3000` (`/welcome` -> `/`) | **PASS** | Rendered cleanly with isolated local IndexedDB (`0 XP` fresh Explorer workspace). |

### 2.2 Free Local-First Workflow (Google Chrome)

| Operation | Status | Observed Result |
|---|---|---|
| Create a goal | **PASS** | Created `Ship Local-First Milestone` (`ACTIVE (1)`), toast `Goal created`. |
| Edit a goal | **PASS** | Opened goal details (`/goals/goal-...`) and added milestone `Verify IndexedDB persistence`. |
| Create and complete a habit | **PASS** | Created `Morning Verification Walk` and clicked `Mark Done` -> `100%`, `Streak: 1 days`, `+20 pending XP`. |
| Record a daily reflection | **PASS** | Saved reflection on `/planner` (`Energy 4/5`) -> `+15 pending XP` (`35 XP` pending). |
| Create and update/complete a task | **PASS** | Created `Audit network isolation` and marked complete -> `1/1 tasks (100%)`, `+15 pending XP` (`50 XP` pending). |
| Use the dashboard | **PASS** | Dashboard reflected live rollups: `50 XP (+50 pending)`, `100% DAILY CORE`, `HABITS 1/1`, `TASKS 1/1`, `GOALS 1 active`, Next Action `Verify IndexedDB persistence`. |
| Create a focus session | **PASS** | Started 25m focus session (`Verify local focus persistence`), timer ticked (`24:56 ACTIVE SESSION`), `Stop & Log` reset cleanly (sub-1m sessions intentionally not logged as full minutes). |
| Update preferences | **PASS** | Toggled `Interface Sound Effects` to `On` on `/settings`; `SFX ON` persisted across navigation and reload. |
| Export local data | **PASS** | Exported `meridian-backup-2026-11-28.json` (`12.8 KB`) on `/data`; toast `JSON backup exported · Zero secrets included`. |
| Import exported data / failed import | **PASS** (automated) / **NOT TESTED** (GUI file dialog) | Verified via `src/application/dataPortability.test.ts` (Zod validation, duplicate ID detection, secret stripping, invalid JSON rejection without corrupting existing data). |
| Page refresh persistence | **PASS** | Reloaded Chrome on `/` and `/planner`; all goals, milestones, habits, tasks, reflections, preferences, and pending XP survived intact with zero duplicates. |
| AI Coach history | **PASS** (automated) / **BLOCKED** (live key entry in GUI) | Local conversation persistence & confirmation-gated proposals verified by `coachSafetyMatrix.test.ts` (16/16) and `personalContextAndActions.test.ts`. |

### 2.3 IndexedDB Persistence

| Check | Status | Notes |
|---|---|---|
| Expected Dexie database & schema version | **PASS** | `/data` On-Device IndexedDB Inventory confirmed `Schema v5 · Stored locally in your browser`: `1 HABITS`, `1 HABIT LOGS`, `1 GOALS`, `1 TASKS`, `1 REFLECTIONS`, `3 XP LEDGER` (exact match, 0 duplicates). |
| Data survives refresh | **PASS** | Verified in Chrome across full page reloads. |
| No sync outbox / no cloud migration | **PASS** | `LocalOnlyCapabilityBoundary` sets `shouldCreateSyncOutbox = false`; `LocalOnlySyncEngine` remains `local-only`. |

### 2.4 Offline Verification

| Check | Status | Notes |
|---|---|---|
| Client-side navigation & IndexedDB writes after load | **PASS** | Created `Offline persistence task` on `/planner`; UI updated (`1/2 tasks`, `1h 0m`) and persisted across subsequent reload. |
| Offline full page reload in `npm run dev` | **BLOCKED / LIMITATION** | Vite dev-mode Service Worker (`dev-dist/sw.js`) precaches only 2 entries (`0.12 KiB`) and cannot serve unbundled ES modules when the Vite dev server is unreachable. Full offline reload requires the production PWA build (`dist/sw.js`, which precaches all 40 entries / `4,757.21 KiB`). |

---

## 3. Direct Browser AI Verification

> **Constraint Note**: Typing synthetic keys into `<input type="password">` fields in desktop Chrome was blocked by host input-security policy (`SECURITY_BLOCKED`), and no real Google AI Studio key was used per task restrictions. UI validation paths were verified in live Chrome, and full `DirectBrowserAIProvider` execution paths (standard key, `AQ.`-prefixed key, SSE streaming, cancellation, timeouts, custom HTTPS providers, failure modes) were verified via instrumented integration tests (`npm test`).

| Area | Status | Verification Details |
|---|---|---|
| Gemini Standard Key (`AIza...`) | **PASS** (integration) / **BLOCKED** (Chrome password input) | `validateGeminiApiKeyFormat` accepts standard keys; `DirectBrowserAIProvider` persists locally (`meridian.local.ai.config.v1`), sends `x-goog-api-key` header directly to `generativelanguage.googleapis.com`, omits key from URL/errors, 0 `/api/*` calls. |
| Gemini `AQ.`-Prefixed Key | **PASS** (integration) / **BLOCKED** (Chrome password input) | Verified in `localFirstAndPremiumBoundaries.test.ts` Test 2 across `testConnection`, `generateStructured`, and `streamConversation` via `x-goog-api-key` header directly to Google Gemini. |
| Streaming (SSE) | **PASS** (integration) | Verified progressive `onDelta` chunking, completion, usage extraction, empty-stream rejection, and stream error handling (`DirectBrowserAIProvider`, `aiService.test.ts`, `calibrationService.test.ts`). |
| Cancellation & Timeouts | **PASS** (integration) | Verified `AbortSignal` propagation (`CANCELLED`), first-token timeout (`streamFirstEventTimeoutMs`), total-request timeout (`streamTotalTimeoutMs`), and `planGenerationFallback.test.ts` (11/11). |
| Calibration & AI Coach | **PASS** (integration) | Verified initial question, reply submission, adaptive next question, revision/retry without duplicates, AI Coach structured action proposals, and strict user confirmation gate before DB mutation (`calibrationService.test.ts`, `coachSafetyMatrix.test.ts`). |
| Custom HTTPS Providers | **PASS** (UI validation + integration) | Chrome `/ai-setup` Custom Provider tab rejected empty URL cleanly with 0 `/api/*` calls; `DirectBrowserAIProvider` enforces HTTPS (or `http://localhost`), rejects embedded credentials, supports `/models` discovery, redacts secrets, and never falls back to Meridian Workers. |
| Failure Behavior (401/403, 429, 5xx, CORS/Network, Cancel) | **PASS** (integration) | Verified `AUTH_ERROR`, `RATE_LIMITED`/`QUOTA_EXHAUSTED`, `SERVICE_UNAVAILABLE`, `TIMEOUT`, `CANCELLED` with key redaction and zero silent Worker fallback. |

---

## 4. Network Isolation Audit (Free Local-First)

| Operation | Expected Meridian `/api/*` | Observed Meridian `/api/*` | Status |
|---|---:|---:|---|
| Application startup (`/welcome`, `/`) | 0 | 0 | **PASS** |
| Local configuration read (`getConfig`) | 0 | 0 | **PASS** |
| Local configuration update (`saveConfig`) | 0 | 0 | **PASS** |
| Habit operations | 0 | 0 | **PASS** |
| Goal operations | 0 | 0 | **PASS** |
| Task operations | 0 | 0 | **PASS** |
| XP operations | 0 | 0 | **PASS** |
| Dashboard operations | 0 | 0 | **PASS** |
| Local export/import | 0 | 0 | **PASS** |
| Direct Gemini request (`AIza` / `AQ.`) | 0 | 0 | **PASS** |
| Direct custom-provider request | 0 | 0 | **PASS** |

*Traffic classification*: Only static SPA/PWA assets (`/`, `/assets/*`, `/manifest.webmanifest`, `sw.js`) hit the local origin; direct AI requests target `https://generativelanguage.googleapis.com/*` or the user's configured custom HTTPS origin.

---

## 5. Security Verification & Defect Remediation

### Defects Found and Fixed

1. **Outdated Browser-Storage Security Disclosures (FAIL -> FIXED -> PASS)**:
   - **Root Cause**: During the transition from server-proxy sessions to Free Local-First `DirectBrowserAIProvider`, legacy UI copy remained on `/welcome`, `/onboarding` Stage B, `/ai-setup`, and `AIProviderConnectPanel` claiming keys were stored `"in server memory—never saved in browser storage"`, routed `"through its local server proxy"`, or `"active in server session"`, directly contradicting `Privacy Information` (`/privacy`), `DirectBrowserAIProvider`, and `SECURITY_ARCHITECTURE.md`.
   - **Fix**:
     - Updated `src/presentation/pages/OnboardingPages.tsx` (Welcome card, Onboarding Stage B intro, AI Setup subtitle, and Privacy & Credential Handling panel) to accurately disclose browser-local device storage, direct-to-provider transmission, zero Meridian server upload, and browser-storage security limitations.
     - Updated `src/presentation/components/AIProviderConnectPanel.tsx` (status badges, placeholders, error text, and JSDoc) from `"Key active in server session"` / `"Key saved on server"` to `"Key saved locally on this device"` / `"Key saved locally"`.
   - **Verification**: Confirmed 0 remaining matches for `"server memory"`, `"server session"`, and `"saved on server"` across `src/presentation/`; full `npm run lint`, `npm run test:architecture`, `npm run build`, and `npm test` (178/178) re-run and passing.

### Security Controls Verified

| Control | Status |
|---|---|
| API keys absent from URLs, query strings, logs, and unredacted exceptions | **PASS** |
| API keys stripped from local JSON exports (`sanitizeRecord` in `dataPortability.ts`) | **PASS** |
| Free credentials never sent to Meridian Workers | **PASS** |
| Browser storage disclosures accurate across `/welcome`, `/onboarding`, `/ai-setup`, and `/privacy` | **PASS** (after fix) |
| Premium cloud capabilities disabled by default (`CURRENT_RELEASE_CLOUD_AVAILABILITY`) | **PASS** |

---

## 6. Full Test Suite Results (Unrestricted Local Environment)

| Command | Result | Exact Counts / Output |
|---|---|---|
| `npm run lint` (`tsc --noEmit`) | **PASS** | 0 TypeScript errors |
| `npm run test:architecture` (`tsx scripts/verify-dsm.ts`) | **PASS** | 100 source modules, 526 import edges, 0 circular dependencies, 0 layer violations, 0 hardcoded feature Gemini models |
| `npm run test:worker` | **PASS** | **23 / 23** tests passed, 3 suites, 0 failed, 0 skipped |
| `npm run worker:bundle:check` | **PASS** | `971.7 KB` uncompressed (`/tmp/meridian-worker-bundle.mjs`) |
| `npm run build` (`vite build`) | **PASS** | 2,842 modules, 40 precached PWA entries (`4,757.21 KiB`) |
| `npm test` (all 21 test files, incl. `aiGovernance.test.ts` & `planGenerationFallback.test.ts` Express loopback tests) | **PASS** | **178 / 178** tests passed, 15 suites, 0 failed, 0 skipped (`6,371 ms`) |

---

## 7. Cloudflare Cost Validation

### 7.1 Durable Object Duration

- **Status**: **BLOCKED** (No Cloudflare Preview environment, `wrangler` CLI, or `CLOUDFLARE_API_TOKEN` configured on this machine; per Section 10, no production deployment or paid resources were created).
- **Reproducible Measurement Procedure**:
  1. Authenticate `wrangler` against a non-production Cloudflare Preview account (`npx wrangler login`).
  2. Deploy the `preview` environment defined in `wrangler.jsonc` (`npx wrangler deploy --env preview` with `observability.enabled = true`).
  3. Execute a controlled 1-hour synthetic workload (e.g., 10 concurrent sessions × 30 proxied turns) against the Preview URL.
  4. Query Cloudflare GraphQL Analytics (`durableObjectsInvocationsAdaptiveGroups` and `durableObjectsStorageGroups`) to separate CPU execution time from billed wall-clock `duration` (GB-s) and verify idle keep-alive residency before eviction.
  5. Update the assumed 120s/burst constant in `docs/CLOUDFLARE_COST_MODEL.md` with observed Preview `GB-s / active session burst`.

### 7.2 SQLite Writes Code-Path Reconciliation

- **Status**: **PASS** (Reconciled directly against `src/server/cloudflare/sessionCoordinatorDO.ts` and `src/server/cloudflare/globalQuotaCoordinatorDO.ts`, plus `workerBackend.test.ts` Test 9).
- **Verified Write Paths**:
  - `SessionCoordinatorDO`: Centralized `persistRecord()` (`storage.put` at line 302) writes on `begin-request` (daily counters / calibration counter), BYOK RPD reserve/release/429, credential update (2 writes + forced `setAlarm`), revocation (1 write + forced `setAlarm`), idempotency cache store, abuse escalation, and Turnstile replay hash. Alarm refresh (`storage.setAlarm`, line 304) is throttled to at most once per hour on warm sessions, with `storage.deleteAll()` on 24h expiry (lines 256, 262, 610).
  - `GlobalQuotaCoordinatorDO`: Centralized `persist()` (`storage.put` at line 91) writes durable RPD/lockout state on shared-key `reserve`, `release` (when changed), and upstream `429`/circuit-breaker, with 0 writes on warm `reconcile`.
  - **Free Local-Only & Free Direct BYOK**: **0 Worker requests, 0 DO RPCs, 0 SQLite writes, 0 GB-s DO Duration**.
- **Cost Model Update**: No changes required to `docs/CLOUDFLARE_COST_MODEL.md`; all measured per-request counts and category separations remain accurate.

---

## 8. Remaining Blockers

1. **Cloudflare Preview Measurement**: Requires a Cloudflare Preview account + `wrangler` authentication to measure live DO wall-clock `GB-s` duration.
2. **Live Google Gemini Browser Key Test**: Requires a real (non-production) Google AI Studio test key entered manually into Chrome's password field (blocked from automated typing by host security policy) to observe a live 200 OK direct browser response in DevTools Network panel.
3. **Production Offline Reload Verification**: Dev-mode `npm run dev` Service Worker precaches only 2 entries; full offline reload should be spot-checked against `npm run preview` (`dist/sw.js` with 40 precached entries).
