# Testing & Verification

Vossan AI uses fast, deterministic Node unit tests (`node:test` via `tsx`), automated DSM architecture enforcement, TypeScript static checks, production build checks, and headless Chromium browser verification.

## Automated Commands
```bash
# Run all 17 domain & application unit tests
npm test

# Verify DSM architectural rules (0 circular deps, 0 layer violations)
npm run test:architecture

# TypeScript static typecheck
npm run typecheck

# Production Vite + PWA bundle build
npm run build
```

## Unit Test Suites
1. `src/domain/habits.test.ts` — Daily streaks, weekday-only rest days, Streak Shields, paused streak freeze, weekly targets, and 91-day heatmap generation.
2. `src/domain/goals.test.ts` — Milestone progress percentage, overdue detection, and horizon grouping.
3. `src/domain/gamification.test.ts` — Monotonic XP/level curve, XP action caps, achievement unlock evaluation without duplicates, and challenge safety guardrails.
4. `src/application/dataPortability.test.ts` — Defensive secret stripping on export, invalid JSON rejection, duplicate ID detection, and merge/replace conflict resolution.
5. `src/application/aiService.test.ts` — Fenced JSON extraction, Zod validation errors, zero-retry enforcement on `AUTH_ERROR`, and controlled privacy context filtering.
6. `src/infrastructure/ai/aiDisclosureRegression.test.ts` — Provider/version-scoped third-party AI consent, zero-network denial paths, custom-provider isolation, connection-test/model-discovery gating, and direct/proxy path enforcement.
