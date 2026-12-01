# Vossan AI — Cloudflare Compute & Cost Model (Reconciled)

> **Methodology**: This document strictly separates **Measured** values (reproduced from actual instrumented code paths in `src/server/cloudflare/workerBackend.test.ts` and `npm run worker:bundle:check`), **Calculated** values (derived via explicit arithmetic from measured per-request counts), and **Assumptions / Estimates** (production billing metrics such as real DO wall-clock duration that cannot be measured in mocked Node tests).
>
> **Important Billing Distinction**: All cost projections below cover **Cloudflare infrastructure charges only**. External AI provider charges (Google Gemini API, custom OpenAI-compatible endpoints) are billed separately by the user's or operator's AI provider and are excluded from Cloudflare totals.

---

## 1. Measured Per-Request Resource Consumption (Reproduced from Code)

Reproduced via `npm run test:worker` (`workerBackend.test.ts` Test 9) and `npm run worker:bundle:check`:

| Operation / Endpoint | Worker Requests | Session DO RPCs | Global DO RPCs | DOs Created | SQLite Reads (Warm / Cold) | SQLite Writes (`put`) | Alarm Writes (`setAlarm`) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Free Local-First UI / IndexedDB / XP / Context / Export** | **0** | **0** | **0** | **0** | 0 / 0 | **0** | **0** |
| **Free Direct Browser-to-Provider AI (BYOK Gemini/Custom)** | **0** | **0** | **0** | **0** | 0 / 0 | **0** | **0** |
| Static SPA/PWA Asset (`GET /`, `/assets/*`) | 0 (Static Assets) | 0 | 0 | 0 | 0 / 0 | 0 | 0 |
| `GET /api/ai/health` (no cookie) | 1 | 0 | 0 | 0 | 0 / 0 | 0 | 0 |
| `GET /api/ai/config` (no cookie) | 1 | 0 | 0 | 0 | 0 / 0 | 0 | 0 |
| `GET /api/unknown` (cookie-less bot 404) | 1 | 0 | 0 | 0 | 0 / 0 | 0 | 0 |
| `GET /api/ai/config` (with cookie, warm) | 1 | 1 | 0 | 0 | 0 / 1 | **0** | **0** |
| `POST /api/ai/config` (save server-proxy key) | 1 | 3 | 0 | 0–1 | 0 / 1 | 2 | 1 (forced) |
| `POST /api/ai/session/revoke` | 1 | 2 | 0 | 0 | 0 / 1 | 1 | 1 (forced) |
| `POST /api/ai/generate` (server-proxy, shared key) | 1 | 2 | 2 | 0 | 0 / 2 | **2** (1S daily + 1G RPD) | 0 (1/hr throttle) |
| `POST /api/ai/generate` (server-proxy, shared key + Idempotency-Key) | 1 | 2 | 2 | 0 | 0 / 2 | **3** (+1S idem) | 0 (1/hr throttle) |
| `POST /api/ai/generate` (server-proxy, BYOK key) | 1 | 4 | 0 | 0 | 0 / 1 | **2** (1S daily + 1S RPD) | 0 (1/hr throttle) |

- **Measured Worker Bundle Size**: `971.7 KB` (`995,027 bytes`) uncompressed via `esbuild` (`1.48%` of Cloudflare's 64 MiB uncompressed limit; zero Node.js built-ins). Previously documented as `961.2 KB` before Phase 1 durable RPD hardening.

---

## 2. Reconciliation of Previous Model Errors

### 2.1 Durable Object Duration (`3,600 × 0.002s × 0.128 GB` Correction)

The previous model estimated DO Duration as `3,600 RPCs × 0.002s × 0.128 GB = 0.92 GB-s/user/month` by equating JavaScript CPU execution time (~2 ms) with Cloudflare Durable Object Duration. **That formula is incorrect.**

- **Actual Cloudflare Billing Rule**: Cloudflare bills Durable Object Duration (`GB-s`) for **wall-clock active duration** while the DO stays resident in memory (128 MB per DO instance) from the start of a request until the DO is evicted after inactivity (typically ~70–140 seconds of idle keep-alive per active burst unless using hibernatable WebSockets).
- **Example Wall-Clock Calculation (Assumption)**: If a server-proxied AI user has 3 active sessions per day (90 bursts/month) and each burst keeps their `SessionCoordinatorDO` resident for ~120 seconds of wall-clock time (active requests + idle keep-alive), that equals `90 × 120s × 0.128 GB = 1,382 GB-s/month` per *server-proxied* user — over **1,500× higher** than the old 0.92 GB-s estimate!
- **Why Local-First Phase 2 Solves This**: Because Free BYOK users now send AI requests **directly from the browser to Google Gemini**, they generate **0 DO RPCs and 0 GB-s of DO Duration**.
- **Reproducible Production Measurement Plan**:
  1. Deploy to a Cloudflare Preview environment with `observability.enabled = true`.
  2. Run a controlled 1-hour synthetic load profile (e.g., 10 concurrent sessions, 30 proxied turns each) against Preview.
  3. Query Cloudflare GraphQL Analytics API (`durableObjectsInvocationsAdaptiveGroups` and `durableObjectsStorageGroups`) for actual billed `duration` (GB-s), `requests`, `rowsRead`, and `rowsWritten`.
  4. Replace the assumed 120s/burst keep-alive constant with observed Preview `GB-s / active session burst`.

### 2.2 SQLite Writes Reconciliation (Old "~30/mo" vs. Hardened Implementation)

The previous model claimed `~30 SQLite writes/user/month` because it kept strict RPD and 24h `dailyCounters` strictly in DO memory (causing RPD to reset on DO eviction). After Phase 1 hardening:

- **What writes to SQLite**:
  - `SessionCoordinatorDO`: `dailyCounters` / `calibrationTurnCount` (1 write per proxied AI turn), BYOK strict RPD (1 write per proxied BYOK turn), credential updates (2 writes + 1 forced alarm), revocation (1 write + 1 forced alarm), idempotency store (1 write when `Idempotency-Key` supplied), abuse escalation (1 write on violation), Turnstile replay hash (1 write per verified challenge), hourly `setAlarm()` refresh (1 alarm write/active hour), and 24h `deleteAll()` cleanup (1 write).
  - `GlobalQuotaCoordinatorDO`: strict RPD (1 write per shared-key AI turn) + rate-limit/circuit-breaker writes on upstream 429/5xx.
- **Scenario-Based SQLite Write Estimates (Per Active User / Month)**:
  - **Free Local-Only / Free Direct BYOK**: **0 writes/month**.
  - **Server-Proxied AI User (300 turns/mo, Conservative)**: ~600–650 writes/month (2 writes/turn + ~20 credential/alarm/idempotency/cleanup writes).
  - **Server-Proxied AI User (900 turns/mo, Expected)**: ~1,850–2,000 writes/month (2 writes/turn + ~50–100 idempotency/Turnstile/alarm/abuse writes).
  - **High-Usage Server-Proxied User (2,500 turns/mo)**: ~5,200 writes/month.
  - Note: Even at 2,000 writes/user/month, Cloudflare Workers Paid includes **50,000,000 SQLite writes/month** (covers ~25,000 heavy server-proxied users before any overage at $1.00/M).

### 2.3 RPC Reconciliation (Previous 3,600 RPCs/User/Month vs. Local-First)

- Previous model assumed 100% of users (including Free BYOK) proxied 900 AI turns/month through Workers (`900 × 4 = 3,600 DO RPCs/user/month`).
- With Phase 2 Local-First Direct BYOK:
  - **Free Local-Only User**: **0 Worker reqs, 0 DO RPCs/month**.
  - **Free Direct BYOK User**: **0 Worker reqs, 0 DO RPCs/month**.
  - **Server-Proxied AI User (900 turns/mo)**: still `3,600 DO RPCs/month` (4 DO RPCs/turn), now strictly limited to users who explicitly opt into server proxy or use a shared server key.

---

## 3. Cloudflare Platform Pricing Reference (Assumed Baseline)

Reference: [Cloudflare Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Durable Objects Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/).

| Service | Workers Paid ($5/mo base) Included | Overage Rate |
|---|---|---|
| Workers Requests | 10M / month | $0.30 / million |
| Workers Static Assets | Unlimited static requests | $0 |
| DO Requests (SQLite) | 1M / month | $0.15 / million |
| DO Duration | 400,000 GB-s / month | $12.50 / million GB-s |
| DO SQLite Reads | 25B rows / month | $0.001 / million |
| DO SQLite Writes | 50M rows / month | $1.00 / million |
| DO SQLite Storage | 5 GB-month | $0.20 / GB-month |
| D1 Rows Read (Future Premium) | 25B rows / month | $0.001 / million |
| D1 Rows Written (Future Premium) | 50M rows / month | $1.00 / million |
| D1 Storage (Future Premium) | 5 GB | $0.75 / GB-month |
| R2 Storage (Deferred/Optional) | 10 GB-month | $0.015 / GB-month |

---

## 4. User-Tier Cost Breakdown (Per Active User / Month — Calculated from Assumptions)

| User Profile | Worker Reqs | DO RPCs | DO SQLite Writes | Est. DO Duration (GB-s)* | D1 Reads / Writes / Storage | R2 |
|---|---:|---:|---:|---:|---:|---:|
| **1. Free — Local-Only** | 0 | 0 | 0 | 0 | 0 / 0 / 0 | 0 |
| **2. Free — Direct Browser BYOK AI** | 0 | 0 | 0 | 0 | 0 / 0 / 0 | 0 |
| **3. Premium — Cloud Off** | 0 | 0 | 0 | 0 | 0 / 0 / 0 | 0 |
| **4. Premium — Cloud Key Vault Only** (Future) | ~10 | 0–2 | 0 | ~0–30 | ~20 / ~5 / <5 KB | 0 |
| **5. Premium — Multi-Device Sync Only** (Future, Expected) | ~600 | ~600 (`UserSyncDO`) | ~600 | ~300–600 | ~3,000 / ~2,500 / ~2 MB | 0 |
| **6. Premium — Both Vault + Sync** (Future, Expected) | ~610 | ~600 | ~600 | ~300–600 | ~3,020 / ~2,505 / ~2 MB | 0 |
| **7. Future Server-Proxied AI Workload** (900 turns/mo) | 900 | 3,600 | ~1,900 | ~1,380 (est.) | 0 / 0 / 0 | 0 |

*\*DO Duration assumes ~120s wall-clock residency per active burst (128 MB instance); must be validated in Cloudflare Preview before production budgeting.*

### Additional Lifecycle Costs (Future Premium Sync — Assumptions)
- **Initial Full Sync (New Device)**: ~2–5 paginated pull requests (`maxPullPageSize = 200`), ~1,000 D1 row reads, 0 D1 writes.
- **Incremental Sync**: ~20 sync batches/day (600/mo expected; 1,500/mo high usage), ~4 mutations/batch, ~10% retry/failure overhead factored into high-usage projections.
- **Account Export & Deletion**: ~1–3 Worker requests, ~1,000–5,000 D1 row reads (export) + ~1,000–5,000 D1 row deletes + 1 DO `deleteAll()` (deletion).
- **Auth Rate-Limit Cleanup (`auth_rate_limits`)**: Opportunistic, hourly-throttled bounded GC (`pruneExpiredAuthRateLimits`) triggered during auth rate-limit checks via a durable D1 checkpoint row (`__meta__:gc_checkpoint`, cached in-isolate per DB). Retention is 60 minutes (2× max 15m window + 15m block) with `blocked_until_ms <= nowMs` guard. Cost: **0 extra D1 reads/writes** on warm isolates within the 1-hour window; **1 PK read** on cold isolate start; at most **1 bounded batch/hour** (~720/month globally) deleting up to 200 expired rows + 1 checkpoint upsert.
- **Abuse / Bot Floods**: Cookie-less 404/CORS/CSRF/IP floods are rejected at Edge with **0 DO creations, 0 DO RPCs, 0 SQLite writes**.

---

## 5. Scenario-Based Monthly Cloudflare Cost Projections (Excludes AI Provider Charges)

### Explicit Scenario Assumptions
- **Conservative**: 10,000 Free users (direct BYOK/local) + 500 Premium Sync users (300 sync batches/mo, ~300 GB-s/user) + 0 server-proxied AI users.
- **Expected**: 50,000 Free users (direct BYOK/local) + 2,500 Premium Sync+Vault users (600 sync batches/mo, ~450 GB-s/user) + 100 explicit server-proxied AI users (900 turns/mo, ~1,380 GB-s/user).
- **High-Usage / Stress**: 100,000 Free users + 10,000 Premium Sync+Vault users (1,500 sync batches/mo + 10% retry overhead, ~900 GB-s/user) + 1,000 server-proxied AI users (1,500 turns/mo, ~2,300 GB-s/user) + 5M blocked bot requests/mo.

| Scenario | Total Worker Reqs / mo | Total DO RPCs / mo | Est. DO Duration (GB-s / mo) | D1 Writes / Storage | Est. Monthly Cloudflare Cost |
|---|---:|---:|---:|---:|---:|
| **Conservative** | 150,000 | 150,000 | ~150,000 GB-s | 0.6M writes / 1 GB | **$5.00 / mo** (within Paid base allowances) |
| **Expected** | 1.6M | 1.86M | ~1.26M GB-s | 6.3M writes / 5 GB | **~$16.00 / mo** ($5 base + $0.13 DO reqs + ~$10.75 DO duration) |
| **High-Usage / Stress** | 23.0M | 22.5M | ~11.3M GB-s | 66M writes / 20 GB | **~$176.00 / mo** ($5 base + $3.90 Workers + $3.23 DO reqs + ~$136.25 DO duration + $16 D1 writes + $11.25 D1 storage) |

**Key Architectural Insight**: Making Free users 100% Local-First + Direct BYOK reduces Cloudflare costs for 100,000 Free users from **hundreds/thousands of dollars per month in DO Duration & RPCs** down to **$0** (served entirely by Cloudflare Static Assets).
