# Wave 2 (v5.0 R3) Progress Checkpoint

- **Current Phase**: `W2-B1` (complete, awaiting W2-B2)
- **Preflight Mode**: `CODE_AND_CI_ONLY` (Node `v22.23.5`, npm `12.2.2`, Chromium `/usr/bin/google-chrome`, `sharp@0.35.5` AVIF OK; Playwright JS package absent — zero install loops)
- **Prep Base SHA**: `0d7c594bde58e46e4de15624e86d2c1f22961dc9`
- **W2-A Commit SHA**: `aa7d193e5219057e300d663fc47a74ca399db760`
- **Last Green Commit SHA**: this W2-B1 commit (`git log -1 --format=%H`; parent `aa7d193e5219057e300d663fc47a74ca399db760`)

## Bundle Measurements (gzip-9, `BUNDLE_BUDGET_VERBOSE=true npm run build`)

| Metric | Baseline (`0d7c594`) | W2-A (`aa7d193`) | W2-B1 Actual | Delta vs Baseline | Delta vs W2-A | Gate Limit |
|---|---:|---:|---:|---:|---:|---|
| `/welcome` initial JS (bare union) | `164,997 B` (`161.13 KB`) | `158,406 B` (`154.69 KB`) | **`158,286 B` (`154.58 KB`)** | **`-6,711 B`** | **`-120 B`** | `<= 161,317 B` & `<= 158,310 B` (`>= -96 B`) |
| `/welcome` initial JS (+768 B reserve) | — | `159,174 B` (`155.44 KB`) | **`159,054 B` (`155.33 KB`)** | — | `-120 B` | `<= 162,085 B` (table `<= 162,091 B`) |
| Margin to internal control `164,352 B` | — | bare `5,946 B` / reserve `5,178 B` | bare **`6,066 B`** / reserve **`5,298 B`** | — | `+120 B` | `>= 1,536 B` |
| Global CSS (`main-*.css`) | `51,289 B` (`50.09 KB`) | `51,158 B` (`49.96 KB`) | `51,114 B` (`49.92 KB`) | `-175 B` | `-44 B` | `<= 55.00 KB` |
| Route CSS (`welcome-css-*.css`) | `6,316 B` (`6.17 KB`) | `6,330 B` (`6.18 KB`) | `5,792 B` (`5.66 KB`) | `-524 B` | `-538 B` | `<= 12.00 KB` target / `<= 14.00 KB` hard |
| Lazy `welcome-stage` | `38,482 B` (`37.58 KB`) | `30,644 B` (`29.93 KB`) | `30,645 B` (`29.93 KB`) | `-7,837 B` | `+1 B` | `<= 34.00 KB` target / `<= 42.00 KB` hard |
| Lazy `welcome-fx` | `1,493 B` (`1.46 KB`) | `1,494 B` (`1.46 KB`) | `1,549 B` (`1.51 KB`) | `+56 B` | `+55 B` | `<= 6.00 KB` |
| Lazy `welcome-demo` (`WelcomeLiveDemo` shim) | `13,350 B` (`13.04 KB`) | `13,344 B` (`13.03 KB`) | `18,410 B` (`17.98 KB`) (`95 B` shim) | `+5,060 B` | `+5,066 B` | `<= 28.00 KB` |
| Lazy `welcome-blueprints` | `8,303 B` (`8.11 KB` old) | `10,042 B` (`9.81 KB`) | `10,041 B` (`9.81 KB`) | `+1,738 B` | `-1 B` | `<= 14.00 KB` |
| `eval` / `new Function` scan | `0` | **`0 hit(s)`** | **`0 hit(s)`** | — | — | `0` |

## Gates Passed

- `npm run typecheck`: PASS (`exit 0`)
- `npm run test:architecture`: PASS (`exit 0`)
- `BUNDLE_BUDGET_VERBOSE=true npm run build`: PASS (`exit 0`)
- `node e2e/welcome-v5-budget.mjs --gate=W2-B1 --prev-bytes=158406 --parent-manifest=/tmp/vossan-wave2-artifacts/parent-manifest.json`: `BUDGET_GATE_PASS` (`exit 0`)
- `npm test`: PASS (`831/831`, `119` suites, `0` fail, `0` skipped)
- `npm run test:worker`: PASS (`241/241`, `33` suites, `0` fail, `0` skipped)
- `npm run worker:bundle:check`: PASS (`exit 0`)
- `npm run worker:config:check:deploy`: PASS (`exit 0`)
- Protected & §6.1 frozen files diff vs `0d7c594bde58e46e4de15624e86d2c1f22961dc9`: **`PROTECTED_FILES_OK (0 bytes changed)`** & **`FROZEN_FILES_OK (0 bytes changed)`**

## Completed Files & Next Exact Step

- **Completed (W2-B1)**:
  - Palette/CSS/Contrast: `welcome/welcome.css` (25 §1.2 tokens + `--wx-edge`, shell-seam rules, flat-fill CTA, 5-breakpoint `.wx-hero`/`.wx-board`/`.wx-windows`/`.wx-keybed`/`.wx-chip`), `welcome/contracts/welcomeContrast.test.ts` (98 positive + 40 outer-edge + seam + 4 negative guards).
  - Dual-window board, solver & ledger (lazy `welcome-demo`): `demoSeed.ts` (eager-safe types & seeds), `heroTrackData.ts`, `demo/engine/{board,ledger,hints,demoEngine,demoSession}.ts`, `demo/KeptPlan.tsx`, `demo/welcome-demo.tsx`, `WelcomeLiveDemo.tsx` thin re-export, `demo/{DemoConsole,XpConduit,useFocusClock}.tsx`, `demo/modes/FocusMode.tsx` (`demo-focus-preset-sprint-3s`).
  - Eager Hero wiring: `heroSessionState.ts` (bounded 8-intent queue, memoized lazy load), `CommandCore.tsx` (fieldset board, `useSoundSettings`-synced `hero-sound-cue`, expanding `armor-vault-readout` detail, lazy `posterFrames`), `sections/HeroHangar.tsx`, `WelcomeHeroParts.tsx` (removed `BootTerminal`), `WelcomePage.tsx` (removed `MechaVfxLayer`).
  - Tests & budget tool: `contracts/welcomeTestIds.ts`, `contracts/welcomeContracts.test.ts` (54+10+9), `demo/engine/{board,ledger,hints,demoEngine}.test.ts` (198 boards / 4 solutions / 48 exact 1-slot+F, 48 XP ledger combos), updated `e2e/welcome-v5-budget.mjs` (`--prev-bytes=` and `demo/` leak guard).
- **Next Exact Step**: `W2-B2` (`WELCOME_REFACTOR_PLAN.md` §2.1–2.4, §3.5, §6.1 L1367–1369, §6.3–6.4, §7.1–7.2): thin eager `welcome/audioPort.ts`, lazy `welcome/fx/{comboEngine,microChoreography,audioLadder,feedbackLayout}.ts` + tests, update `fx/{welcome-fx,opening,holdCharge}.ts`, create `e2e/welcome-v5-verify.mjs`, extend `e2e/welcome-v5-budget.mjs` (delta `<= +384 B` vs `158,286 B`).
- **Pending (due to `CODE_AND_CI_ONLY`)**: visual screenshot verification, 5-breakpoint clearance measurements, and dual-theme AVIF poster re-capture will be recorded in `WAVE2_HANDOFF.md` during Verify/Polish with `[PENDING_LOCAL_VISUAL_AND_POSTER]`.
