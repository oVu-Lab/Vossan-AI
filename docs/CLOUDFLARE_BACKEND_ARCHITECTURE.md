# Vossan AI — Cloudflare Backend Architecture & DO Restart Audit

> **Scope**: Documents the **actual implemented** Cloudflare Workers + Durable Objects layer (`src/server/cloudflare/*`), its role as a minimal trusted infrastructure layer, a complete `/api/*` endpoint audit, and the Phase 1 Durable Object in-memory state & restart audit.

## 1. Strategic Responsibility Boundary

- **Free Local-First Users**: Normal application logic, IndexedDB storage, XP Ledger, Personal Context Engine, and Free BYOK direct-to-provider AI generate **0 Worker `/api/*` requests** (static SPA/PWA assets are served via Cloudflare Static Assets).
- **Cloudflare Workers Role**: Minimal trusted infrastructure layer reserved for explicitly authorized server-proxied AI, shared server-key quota coordination, abuse prevention, and future Premium authentication / Cloud API Key Vault / Multi-Device Sync. Workers **never** execute ordinary product logic.

---

## 2. Complete `/api/*` Endpoint Audit (Actual Current Implementation)

| Endpoint | Purpose | User Tier | Required for Free Local-First? | DO Usage | SQLite Reads / Writes | External Calls | Can Be Bypassed for Free? |
|---|---|---|---|---|---|---|---|
| `GET /api/ai/health` | Server-proxy health check | Explicit proxy | **No** | 0 (no cookie) / 1S (cookie) | 0–1 / 0 | 0 | **Yes (bypassed)** |
| `GET /api/ai/config` | Server-proxy config snapshot | Explicit proxy | **No** | 0 (no cookie) / 1S (cookie) | 0–1 / 0 | 0 | **Yes (bypassed)** |
| `POST /api/ai/config` | Save encrypted server-proxy key | Explicit proxy | **No** | 3S | 0–1 / 2 + 1 alarm | 0 | **Yes (bypassed)** |
| `DELETE /api/ai/config/key` | Clear encrypted server-proxy key | Explicit proxy | **No** | 3S | 0–1 / 2 | 0 | **Yes (bypassed)** |
| `POST /api/ai/session/revoke` | Revoke server-proxy session & wipe keys | Explicit proxy | **No** | 2S | 0–1 / 1 + 1 alarm | 0 | **Yes (bypassed)** |
| `GET /api/ai/quota` | Read server-side quota snapshot | Explicit proxy | **No** | 2S + 1G (or 3S BYOK) | 0–1 / 0 | 0 | **Yes (bypassed)** |
| `POST /api/ai/custom/models` | Server-side SSRF-guarded custom `/models` | Explicit proxy | **No** | 3S + 2G | 0–1 / 2 | Custom `/models` | **Yes (bypassed)** |
| `POST /api/ai/test` | Turnstile-gated server-proxy connection test | Explicit proxy | **No** | 2–3S + 2G | 0–1 / 2–3 | Turnstile + Provider | **Yes (bypassed)** |
| `POST /api/ai/decision` | Server-proxied Decision 1 classification | Explicit proxy | **No** | 2S + 2G | 0–1 / 2 | Gemini Decision API | **Yes (bypassed)** |
| `POST /api/ai/generate` | Server-proxied AI generation + validation | Explicit proxy | **No** | 2S + 2G (or 4S BYOK) | 0–2 / 2–3 | Gemini / Custom | **Yes (bypassed)** |
| `POST /api/ai/chat/stream` | Server-proxied SSE streaming | Explicit proxy | **No** | 2S + 2G (or 4S BYOK) | 0–2 / 2 | Gemini / Custom | **Yes (bypassed)** |

*Legend: `S` = `SessionCoordinatorDO`, `G` = `GlobalQuotaCoordinatorDO`. No D1, R2, or Premium account/sync endpoints are implemented in this release.*

---

## 3. Durable Object In-Memory State & Restart Audit

### 3.1 `SessionCoordinatorDO` (`src/server/cloudflare/sessionCoordinatorDO.ts`)

| Variable | Classification | Initialization | Restart / Eviction Behavior | Persistence | Failure Behavior | Weakens Security / Quota if Reset? |
|---|---|---|---|---|---|---|
| `cachedRecord` | Disposable cache | `null`; lazy-loaded from SQLite `meridian_session_v2` | Reloaded from SQLite on cold start | Backed by SQLite `STORAGE_KEY_STATE` | Falls back to fresh record if expired (`expiresAtMs <= now`) | **No** — all security-sensitive fields live in SQLite |
| `byokQuotaHydrated` | Disposable cache flag | `false` | Re-hydrates `byokQuotaManager` from `record.byokQuotaDurableState` | Backed by SQLite `byokQuotaDurableState` | Re-hydrates cleanly on next RPC | **No** |
| `minuteWindows` | Ephemeral rate window | Empty `Map` | Resets to empty on eviction | In-memory only (0 writes) | Pruned per 60s window | **Documented Tradeoff**: 60s burst window is warm-incarnation only; backed by PoP Edge Rate Limiters + durable 24h `dailyCounters` + durable `abuse` |
| `weightedMinuteEvents` | Ephemeral rate window | `[]` | Resets to empty on eviction | In-memory only (0 writes) | Pruned per 60s window | Same explicit warm-incarnation model as `minuteWindows` |
| `fallbackRetryTimestamps` | Ephemeral retry window | `[]` | Resets to empty on eviction | In-memory only (escalation persists to durable `abuse`) | Pruned per 5m window | **Low** — repeated abuse persists in durable `abuse.score` |
| `activeLeases` | Concurrency lease | `[]` | Cleared on eviction (in-flight requests terminate) | In-memory only; 90s TTL auto-pruning | Auto-recovers in <= 90s if Worker crashes without calling `finish-request` | **No** |
| `byokModelLeases` | Concurrency lease | Empty `Map` | Cleared on eviction | In-memory only; 90s TTL auto-pruning | RPD already durably persisted on reserve; lease expires at 90s | **No** |
| `record.encryptedGeminiKey` / `encryptedCustomKey` | Security-sensitive durable state | Undefined | Survives eviction; wiped on revoke or 24h Alarm | SQLite AES-256-GCM + HKDF | Decryption fails on wrong session hash/AAD | **Protected** |
| `record.revoked` | Security-sensitive durable state | `false` | **Survives eviction** (verified by Test 7) | SQLite (forced alarm) | Blocks all requests (HTTP 403) until 24h wipe | **Protected** |
| `record.dailyCounters` & `calibrationTurnCount` | Strict quota state | `{}` / `0` | **Survives eviction** (persisted on `begin-request`) | SQLite | Enforces 24h session caps across restarts | **Protected** |
| `record.byokQuotaDurableState` | Strict quota state | Undefined | **Survives eviction** (verified by Test 7) | SQLite (persisted on reserve/release/429) | Enforces Pacific-time RPD & daily exhaustion | **Protected** |
| `record.idempotencyCache` | Retry / idempotency state | `{}` | **Survives eviction** (verified by Test 7) | SQLite (25-entry cap, TTL pruned) | Deduplicates retries without extra upstream calls | **Protected** |
| `record.redeemedTurnstileHashes` & `record.abuse` | Security-sensitive durable state | `{}` / initial | **Survives eviction** | SQLite | Prevents Turnstile replay and preserves cooldown/revocation | **Protected** |

### 3.2 `GlobalQuotaCoordinatorDO` (`src/server/cloudflare/globalQuotaCoordinatorDO.ts`)

| Variable | Classification | Initialization | Restart / Eviction Behavior | Persistence | Failure Behavior | Weakens Security / Quota if Reset? |
|---|---|---|---|---|---|---|
| `hydrated` | Disposable cache flag | `false` | Triggers 1 SQLite `get('meridian_global_quota_v1')` | Backed by SQLite | Restores durable RPD & lockouts | **No** |
| `quotaManager` durable slice (`dailyRequests`, `dailyExhaustedDateKey`, `pacificDateKey`, `cooldownUntilMs`, `disabledUntilMs`) | Strict quota state | Fresh Pacific-day counters | **Survives eviction** (verified by Test 7) | SQLite on reserve/release/429/circuit-breaker; 0 writes on reconcile | Auto-rolls over at Pacific midnight (`America/Los_Angeles`) | **Protected** |
| `quotaManager` 60s RPM/TPM arrays | Ephemeral rate window | Empty arrays | Resets on eviction | In-memory only (0 extra writes) | Warm-incarnation burst enforcement; backed by Edge Rate Limiters + strict durable RPD + upstream 429 cooldown | **Explicitly Documented Consistency Model** |
| `activeModelLeases` / `activeDecisionLeases` / `activeCustomReleases` | Concurrency lease | Empty `Map`s | Cleared on eviction | In-memory only; 90s TTL auto-pruning (verified by Test 8) | Auto-releases abandoned slots after 90s | **No** |
| `customLimiter` | Ephemeral concurrency & short cooldown | Empty `Map`s | Resets on eviction | In-memory only | 90s lease TTL prevents host deadlock | **Low** (short 2–120s host cooldown only) |

### 3.3 Alarm Throttling Audit (`SessionCoordinatorDO`)
- `persistRecord()` updates `record.lastAlarmSetAtMs = nowMs` **before** calling `storage.put()`, so throttle state survives DO restarts.
- `setAlarm()` is forced immediately on initial write, credential update, and revocation, and throttled to at most once per hour (`ALARM_REFRESH_INTERVAL_MS = 3,600,000 ms`) on warm sessions.
- **No Delayed Expiration**: If activity extends `expiresAtMs` inside the 1-hour throttle window, the existing alarm fires slightly early at the old `expiresAtMs`, detects `stored.expiresAtMs > nowMs`, and reschedules `setAlarm(stored.expiresAtMs)`. Expiration happens at exact `expiresAtMs`, never delayed, and `deleteAll()` wipes all storage cleanly.
- **Verification Scope**: All restart, eviction, and alarm behaviors are verified via mocked Durable Object storage simulations (`workerBackend.test.ts` Tests 7 & 8) — **not** yet verified on live Cloudflare production runtime.

---

## 4. Implementation Status Boundary

- **Implemented & Tested**: `worker.ts`, `sessionCoordinatorDO.ts`, `globalQuotaCoordinatorDO.ts`, `aiGateway.ts`, security policies, simulated DO eviction/restart/alarm tests (`npm run test:worker`, `npm run worker:bundle:check`).
- **Designed but Not Implemented**: Premium authentication, `UserSyncCoordinatorDO`, D1 bindings, Cloud API Key Vault endpoints, account deletion endpoints.
- **External Configuration Required**: Cloudflare account, secrets (`SESSION_ENCRYPTION_KEY`, `CSRF_SIGNING_SECRET`, `TURNSTILE_SECRET_KEY`, optional `GEMINI_API_KEY`), custom domain, WAF/Turnstile dashboard config, and billing caps.
