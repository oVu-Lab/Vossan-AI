# Wave 2 (v5.0 R3) Progress Checkpoint

- **Current Phase**: `W2-A` (complete, awaiting W2-B1)
- **Preflight Mode**: `CODE_AND_CI_ONLY` (Node `v22.23.5`, npm `12.2.2`, Chromium `/usr/bin/google-chrome`, `sharp@0.35.5` AVIF OK; Playwright JS package absent — zero install loops)
- **Prep Base SHA**: `0d7c594bde58e46e4de15624e86d2c1f22961dc9`
- **Last Green Commit SHA**: this W2-A commit (`git log -1 --format=%H`; parent `0d7c594bde58e46e4de15624e86d2c1f22961dc9`)

## Bundle Measurements (gzip-9, `BUNDLE_BUDGET_VERBOSE=true npm run build`)

| Metric | Baseline (`0d7c594`) | W2-A Actual | Delta | Gate Limit |
|---|---:|---:|---:|---|
| `/welcome` initial JS (bare union) | `164,997 B` (`161.13 KB`) | **`158,406 B` (`154.69 KB`)** | **`-6,591 B`** | `<= 161,413 B` (`>= -3,584 B`) |
| `/welcome` initial JS (+768 B reserve) | — | **`159,174 B` (`155.44 KB`)** | — | `<= 162,181 B` (table `<= 162,187 B`) |
| Margin to internal control `164,352 B` | — | bare `5,946 B` / reserve `5,178 B` | — | `>= 1,536 B` |
| Global CSS (`main-*.css`) | `51,289 B` (`50.09 KB`) | `51,158 B` (`49.96 KB`) | `-131 B` | `<= 55.00 KB` |
| Route CSS (`welcome-css-*.css`) | `6,316 B` (`6.17 KB`) | `6,330 B` (`6.18 KB`) | `+14 B` | `<= 12.00 KB` target / `<= 14.00 KB` hard |
| Lazy `welcome-stage` | `38,482 B` (`37.58 KB`) | `30,644 B` (`29.93 KB`) | `-7,838 B` | `<= 34.00 KB` target / `<= 42.00 KB` hard |
| Lazy `welcome-fx` | `1,493 B` (`1.46 KB`) | `1,494 B` (`1.46 KB`) | `+1 B` | `<= 6.00 KB` |
| Lazy `WelcomeLiveDemo` (`welcome-demo`) | `13,350 B` (`13.04 KB`) | `13,344 B` (`13.03 KB`) | `-6 B` | `<= 28.00 KB` |
| Lazy `welcome-blueprints` | `8,303 B` (`8.11 KB` old) | `10,042 B` (`9.81 KB`) | `+1,739 B` | `<= 14.00 KB` |
| `eval` / `new Function` scan | `0` | **`0 hit(s)`** | — | `0` |

## Gates Passed

- `npm run typecheck`: PASS (`exit 0`)
- `npm run test:architecture`: PASS (`exit 0`)
- `BUNDLE_BUDGET_VERBOSE=true npm run build`: PASS (`exit 0`)
- `node e2e/welcome-v5-budget.mjs --gate=W2-A --parent-manifest=/tmp/vossan-wave2-artifacts/parent-manifest.json`: `BUDGET_GATE_PASS` (`exit 0`)
- `npm test`: PASS (`821/821`, `119` suites, `0` fail, `0` skipped)
- `npm run test:worker`: PASS (`241/241`, `33` suites, `0` fail, `0` skipped)
- `npm run worker:bundle:check`: PASS (`exit 0`)
- `npm run worker:config:check:deploy`: PASS (`exit 0`)
- Protected & §6.1 frozen files diff vs `0d7c594bde58e46e4de15624e86d2c1f22961dc9`: **`PROTECTED_FILES_OK (0 bytes changed)`**

## Completed Files & Next Exact Step

- **Completed (W2-A)**:
  - Shared ABI & clock: `welcome/juiceTypes.ts`, `welcome/clock.ts`, `welcome/stageBridge.ts` (6-anchor `StageViewKind` + `vxCore` compat, `pack35`, `StageSceneState`, `measureAnchorUv`, `emitEnergyConduit`, activation gate).
  - Bundle reclaim (A1+A2+A3): `welcome/sections/PreviewBoundary.tsx`, `welcome/blueprints/welcome-blueprints.tsx`, `welcome/fx/scrollProgress.ts`, `welcome/fx/welcome-fx.ts`, trimmed `WelcomeSections.tsx` (native `<details>` FAQ, static `70+`/`$0`, deferred demo/modules/privacy), `HeroHangar.tsx` (removed `useMagnetic` & mount-time fx), `OpeningSequence.tsx` (verify-only lazy fx), `WelcomePage.tsx` (intent/verify gated stage & legacy MechaVfxLayer).
  - Single-context 6-anchor WebGL2 stage core: deleted legacy `geometry/`, `scenes/{vxCore,shaftBackdrop}.ts`, `shaders/hardSurface.glsl.ts`; added `deterministicRng.ts`, `impactTiming.ts`, `shaders/{relayField,energyFlow}.glsl.ts`, `scenes/{relayField,energyFlow}.ts`; updated `gl/{hdrCaps,postChain}.ts` (2-level Kawase, §5.5 calibration, `EXT_float_blend`, memory budget), `qualityGovernor.ts` (removed streak), `viewRegistry.ts` (CSS-px 6px-inflated contrast pinning, `<section>` excluded, 6-slot seam clipping), DOM-only `ImpactOverlay.tsx`, single-canvas `welcome-stage.tsx`, `scheduler.ts`, `verifyDriver.ts`, `fallback/posterFrames.ts`, copied `fallback/hero-poster-{dark,light}.avif` and updated `welcome.css` URLs.
  - Tests & budget tool: hardened `contracts/welcomeContracts.test.ts` (excludes `contracts/`, comments, tests; scans real JSX + real shared owner files), added `e2e/welcome-v5-budget.mjs`, added `{deterministicRng,impactTiming,verifyDriver}.test.ts`, updated `gl/hdrCaps.test.ts`, `qualityGovernor.test.ts`, `viewRegistry.test.ts`.
- **Next Exact Step**: `W2-B1` (`WELCOME_REFACTOR_PLAN.md` §1.2–1.3.2, §3.1–3.4.1, §6.1–6.4): dual-window 5-cell board, 5 breakpoints, Snap/Manual 198 states, unified 6400->6475->6505 XP ledger & 48 combinations, 98+40+4 contrast test sync, 54+10+9 TestID contract sync, further `>= 96 B` net reduction.
- **Pending (due to `CODE_AND_CI_ONLY`)**: visual screenshot verification, 5-breakpoint clearance measurements, and dual-theme AVIF poster re-capture will be recorded in `WAVE2_HANDOFF.md` during Verify/Polish with `[PENDING_LOCAL_VISUAL_AND_POSTER]`.
