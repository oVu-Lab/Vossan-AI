# Wave 2 (v5.0 R3) Progress Checkpoint

- **Current Phase**: `Done` (`W2-A -> W2-B1 -> W2-B2 -> Verify/Polish` complete; stopped before Wave 3)
- **Preflight Mode**: `CODE_AND_CI_ONLY` (Node `v22.23.5`, npm `12.2.2`, Chromium `/usr/bin/google-chrome`, `sharp@0.35.5` AVIF OK; Playwright JS package absent — zero install loops)
- **Prep Base SHA**: `0d7c594bde58e46e4de15624e86d2c1f22961dc9`
- **W2-A Commit SHA**: `aa7d193e5219057e300d663fc47a74ca399db760`
- **W2-B1 Commit SHA**: `b000bc3804a49ee3f0e6ac76d54d5f8a62d5884b`
- **W2-B2 Commit SHA**: `b390deed88bc2baa5d41243bb08c2edf68b346f7`
- **Last Green Commit SHA**: this Verify/Polish commit (`git log -1 --format=%H`; parent `b390deed88bc2baa5d41243bb08c2edf68b346f7`)
- **Handoff Status**: `docs/design/welcome-v5-plan/WAVE2_HANDOFF.md` (`[PENDING_LOCAL_VISUAL_AND_POSTER]`)

## Bundle Measurements (gzip-9, `BUNDLE_BUDGET_VERBOSE=true npm run build`)

| Metric | Baseline (`0d7c594`) | W2-A (`aa7d193`) | W2-B1 (`b000bc3`) | W2-B2 (`b390dee`) | Delta vs Baseline | Delta vs W2-B1 | Gate Limit |
|---|---:|---:|---:|---:|---:|---:|---|
| `/welcome` initial JS (bare union) | `164,997 B` (`161.13 KB`) | `158,406 B` (`154.69 KB`) | `158,286 B` (`154.58 KB`) | **`158,634 B` (`154.92 KB`)** | **`-6,363 B`** | **`+348 B`** | `<= 161,701 B` & `<= 158,670 B` (`<= +384 B`) |
| `/welcome` initial JS (+768 B reserve) | — | `159,174 B` (`155.44 KB`) | `159,054 B` (`155.33 KB`) | **`159,402 B` (`155.67 KB`)** | — | `+348 B` | `<= 162,469 B` (table `<= 162,475 B`) |
| Margin to internal control `164,352 B` | — | bare `5,946 B` / reserve `5,178 B` | bare `6,066 B` / reserve `5,298 B` | bare **`5,718 B`** / reserve **`4,950 B`** | — | `-348 B` | `>= 1,536 B` |
| Global CSS (`main-*.css`) | `51,289 B` (`50.09 KB`) | `51,158 B` (`49.96 KB`) | `51,114 B` (`49.92 KB`) | `51,114 B` (`49.92 KB`) | `-175 B` | `0 B` | `<= 55.00 KB` |
| Route CSS (`welcome-css-*.css`) | `6,316 B` (`6.17 KB`) | `6,330 B` (`6.18 KB`) | `5,792 B` (`5.66 KB`) | `5,792 B` (`5.66 KB`) | `-524 B` | `0 B` | `<= 12.00 KB` target / `<= 14.00 KB` hard |
| Lazy `welcome-stage` | `38,482 B` (`37.58 KB`) | `30,644 B` (`29.93 KB`) | `30,645 B` (`29.93 KB`) | `30,652 B` (`29.93 KB`) | `-7,830 B` | `+7 B` | `<= 34.00 KB` target / `<= 42.00 KB` hard |
| Lazy `welcome-fx` | `1,493 B` (`1.46 KB`) | `1,494 B` (`1.46 KB`) | `1,549 B` (`1.51 KB`) | **`5,484 B` (`5.36 KB`)** | `+3,991 B` | `+3,935 B` | `<= 6.00 KB` (`6,144 B`) |
| Lazy `welcome-demo` (`WelcomeLiveDemo` shim) | `13,350 B` (`13.04 KB`) | `13,344 B` (`13.03 KB`) | `18,410 B` (`17.98 KB`) (`95 B` shim) | `18,409 B` (`17.98 KB`) (`95 B` shim) | `+5,059 B` | `-1 B` | `<= 28.00 KB` |
| Lazy `welcome-blueprints` | `8,303 B` (`8.11 KB` old) | `10,042 B` (`9.81 KB`) | `10,041 B` (`9.81 KB`) | `10,040 B` (`9.80 KB`) | `+1,737 B` | `-1 B` | `<= 14.00 KB` |
| `eval` / `new Function` scan | `0` | **`0 hit(s)`** | **`0 hit(s)`** | **`0 hit(s)`** | — | — | `0` |

## Gates Passed

- `npm run typecheck`: PASS (`exit 0`)
- `npm run test:architecture`: PASS (`exit 0`)
- `BUNDLE_BUDGET_VERBOSE=true npm run build`: PASS (`exit 0`)
- `node e2e/welcome-v5-budget.mjs --gate=W2-B2 --prev-bytes=158286 --parent-manifest=/tmp/vossan-wave2-artifacts/parent-manifest.json`: `BUDGET_GATE_PASS` (`exit 0`)
- `node --check e2e/welcome-v5-verify.mjs && node e2e/welcome-v5-verify.mjs --help`: PASS (`exit 0`)
- `npm test`: PASS (`841/841`, `119` suites, `0` fail, `0` skipped)
- `npm run test:worker`: PASS (`241/241`, `33` suites, `0` fail, `0` skipped)
- `npm run worker:bundle:check`: PASS (`exit 0`)
- `npm run worker:config:check:deploy`: PASS (`exit 0`)
- Protected & §6.1 frozen files diff vs `0d7c594bde58e46e4de15624e86d2c1f22961dc9`: **`PROTECTED_FILES_OK (0 bytes changed)`** & **`FROZEN_FILES_OK (0 bytes changed)`**

## Open Deferred Items (`CODE_AND_CI_ONLY`)

- See `docs/design/welcome-v5-plan/WAVE2_HANDOFF.md` (`[PENDING_LOCAL_VISUAL_AND_POSTER]`): local Playwright strict-CSP `stepTo` screenshots, 5-breakpoint clearance/hit-target visual audits, deterministic double-replay check, and `1344x184` dual-theme AVIF poster re-capture into `src/presentation/marketing/welcome/fallback/`.

STATUS: WAVE2_COMPLETE
