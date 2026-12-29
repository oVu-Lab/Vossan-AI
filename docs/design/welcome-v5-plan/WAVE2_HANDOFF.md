[PENDING_LOCAL_VISUAL_AND_POSTER]

# Wave 2 (v5.0 R3) Remote Delivery & Local Verification Handoff

Wave 2 code, unit tests, bundle budget enforcement, protected-file verification, and 7/7 CI gates are complete and pushed on branch `feat/obsidian-cobalt-mecha` (PR #49). Wave 3 (`W3-P6..P9`), Wave 4, and Wave 5 have **not** been started.

## 1. Preflight Mode & Honest Scope Disclosure

Re-checked read-only with `node docs/design/welcome-v5-plan/tools/preflight-env.mjs` at `2026-12-29T15:53:50.734Z` (zero package installs performed):

- **`mode`**: `CODE_AND_CI_ONLY`
- **`node`**: `22.23.5` (`ok: true`, required `>=22.0.0`)
- **`npm`**: `/opt/nvm/current/bin/npm` (`ok: true`)
- **`dist` / `headers`**: `dist/index.html` (`ok: true`), `public/_headers` (`ok: true`, `hasCsp: true`)
- **`playwright`**: `ok: false` (`Playwright not found across PLAYWRIGHT_MODULE_PATH, repo/tool node_modules, or global node_modules`)
- **`chromium`**: `/usr/bin/google-chrome` (`ok: true`)
- **`webgl2`**: `skipped: true` (Playwright module unavailable)
- **`avifEncoder` / `pngDecoder`**: `sharp@0.35.5` (`ok: true`, `avifOutput: true`, `rawDecode: true`)

**Explicit non-claims**: Because Playwright JS was absent in this remote environment, **strict-CSP browser `stepTo` screenshots, 5-breakpoint clearance/hit-target visual audits (`1440/1280/1024/390/360`), deterministic double-replay RGBA comparison, WebGL2 SwiftShader `readPixels`, and dual-theme `1344x184` AVIF poster re-capture were NOT executed** and are honestly deferred below. No temporary PNGs or logs were committed to git or `docs/screenshots/`.

## 2. Stage Commit SHAs (`feat/obsidian-cobalt-mecha`)

| Stage | Commit SHA | Summary |
|---|---|---|
| Prep Base | `0d7c594bde58e46e4de15624e86d2c1f22961dc9` | Wave 2 baseline & tooling |
| W2-A | `aa7d193e5219057e300d663fc47a74ca399db760` | Single clock, 6-anchor WebGL2 stage, FBO fallback, eager reclaim (`158,406 B`) |
| W2-B1 | `b000bc3804a49ee3f0e6ac76d54d5f8a62d5884b` | Dual-window 5-cell board, 198-state solver, unified 6400→6475→6505 XP ledger, 98+40+4 contrast, 54+10+9 TestIDs (`158,286 B`) |
| W2-B2 | `b390deed88bc2baa5d41243bb08c2edf68b346f7` | Thin eager `audioPort.ts`, lazy `fx/` JUICE/5-R3 modules + tests, `e2e/welcome-v5-verify.mjs`, extended `e2e/welcome-v5-budget.mjs` (`158,634 B`) |
| Verify/Polish | this commit (`git log -1 --format=%H`) | Final `CODE_AND_CI_ONLY` handoff & `WAVE2_PROGRESS.md` closure |

## 3. Exact Bundle Size Table (gzip-9, `BUNDLE_BUDGET_VERBOSE=true npm run build`)

| Metric | Baseline (`0d7c594`) | W2-A (`aa7d193`) | W2-B1 (`b000bc3`) | W2-B2 (`b390dee`) | Final vs Baseline | Gate Limit |
|---|---:|---:|---:|---:|---:|---|
| `/welcome` initial JS (bare) | `164,997 B` (`161.13 KB`) | `158,406 B` (`154.69 KB`) | `158,286 B` (`154.58 KB`) | **`158,634 B` (`154.92 KB`)** | **`-6,363 B`** | `<= 161,701 B` (`+348 B` vs W2-B1, max `+384 B`) |
| `/welcome` initial JS (+768 B reserve) | — | `159,174 B` (`155.44 KB`) | `159,054 B` (`155.33 KB`) | **`159,402 B` (`155.67 KB`)** | — | `<= 162,469 B` (table `<= 162,475 B`) |
| Margin to internal control `164,352 B` | — | `5,946 B` / `5,178 B` | `6,066 B` / `5,298 B` | **`5,718 B`** / **`4,950 B`** | — | `>= 1,536 B` |
| Global CSS (`main-*.css`) | `51,289 B` (`50.09 KB`) | `51,158 B` (`49.96 KB`) | `51,114 B` (`49.92 KB`) | `51,114 B` (`49.92 KB`) | `-175 B` | `<= 55.00 KB` |
| Route CSS (`welcome-css-*.css`) | `6,316 B` (`6.17 KB`) | `6,330 B` (`6.18 KB`) | `5,792 B` (`5.66 KB`) | `5,792 B` (`5.66 KB`) | `-524 B` | `<= 12.00 KB` target / `<= 14.00 KB` hard |
| Lazy `welcome-stage` | `38,482 B` (`37.58 KB`) | `30,644 B` (`29.93 KB`) | `30,645 B` (`29.93 KB`) | `30,652 B` (`29.93 KB`) | `-7,830 B` | `<= 34.00 KB` target / `<= 42.00 KB` hard |
| Lazy `welcome-fx` | `1,493 B` (`1.46 KB`) | `1,494 B` (`1.46 KB`) | `1,549 B` (`1.51 KB`) | **`5,484 B` (`5.36 KB`)** | `+3,991 B` | `<= 6.00 KB` (`6,144 B`) |
| Lazy `welcome-demo` (`WelcomeLiveDemo` shim) | `13,350 B` (`13.04 KB`) | `13,344 B` (`13.03 KB`) | `18,410 B` (`17.98 KB`) (`95 B` shim) | `18,409 B` (`17.98 KB`) (`95 B` shim) | `+5,059 B` | `<= 28.00 KB` |
| Lazy `welcome-blueprints` | `8,303 B` (`8.11 KB`) | `10,042 B` (`9.81 KB`) | `10,041 B` (`9.81 KB`) | `10,040 B` (`9.80 KB`) | `+1,737 B` | `<= 14.00 KB` |
| `eval` / `new Function` scan | `0` | `0 hit(s)` | `0 hit(s)` | `0 hit(s)` | `0` | `0` |

## 4. 7/7 CI & Protected-File Verification

- `npm run typecheck`: PASS (`exit 0`)
- `npm run test:architecture`: PASS (`exit 0`)
- `BUNDLE_BUDGET_VERBOSE=true npm run build`: PASS (`exit 0`, prerendered 22 public routes + `404.html`, display font `17.39 KB` raw)
- `npm test`: PASS (**`841/841`**, `119` suites, `0` fail, `0` skipped) — covers 198-board enumeration & 4 solutions, 48 exact 1-slot+F boards, 48 XP ledger combinations, 98+40+4 contrast matrix, 54+10+9 TestID contracts, `welcome.css` `@layer wx-fallback, wx;` / `.wx-root` scope, stage RNG/timing/governor/registry/verifyDriver tests, and `fx/{comboEngine,microChoreography,audioLadder,feedbackLayout}` tests
- `npm run test:worker`: PASS (**`241/241`**, `33` suites, `0` fail, `0` skipped)
- `npm run worker:bundle:check`: PASS (`exit 0`)
- `npm run worker:config:check:deploy`: PASS (`exit 0`)
- Protected files & §6.1 frozen files diff vs `0d7c594bde58e46e4de15624e86d2c1f22961dc9`: **`PROTECTED_FILES_OK (0 bytes changed)`** & **`FROZEN_FILES_OK (0 bytes changed)`**

## 5. Exact Local Rerun Commands (Visual Self-Audit & Poster Capture)

Run these commands locally where Playwright + Chromium are available:

```bash
# 1. Sync branch and run production build
git fetch origin && git checkout feat/obsidian-cobalt-mecha && git pull --ff-only
BUNDLE_BUDGET_VERBOSE=true npm run build

# 2. Run strict-CSP deterministic core verification (or --mode=matrix for full 5-viewport sweep)
npx -p playwright-core node e2e/welcome-v5-verify.mjs --mode=core --snap-dir=/tmp/vossan-wave2-artifacts/v5-snaps
# Optional full matrix run:
npx -p playwright-core node e2e/welcome-v5-verify.mjs --mode=matrix --snap-dir=/tmp/vossan-wave2-artifacts/v5-matrix

# 3. Capture dual-theme 1344x184 @ stepTo(1.2) AVIF posters into welcome/fallback/ (each <= 60 KB)
#    Do NOT write into frozen public/ or docs/screenshots/.
npx -p playwright-core node e2e/welcome-v5-verify.mjs --update-posters --snap-dir=/tmp/vossan-wave2-artifacts/v5-posters
# Alternative standalone poster tool:
npx -p playwright-core node docs/design/welcome-v5-plan/tools/capture-welcome-poster.mjs --step=1.2 --clip=48,220,1344,184 --dest-dir=src/presentation/marketing/welcome/fallback

# 4. Confirm poster sizes <= 60 KB and frozen paths remain untouched
ls -lh src/presentation/marketing/welcome/fallback/hero-poster-*.avif
git diff --name-only 0d7c594bde58e46e4de15624e86d2c1f22961dc9 -- public/ docs/screenshots/
```
