# Architecture Overview

Vossan AI follows a strict five-layer Clean / Hexagonal architecture governed by a Dependency Structure Matrix (DSM) and enforced automatically via `npm run test:architecture`.

## Runtime Topology
- **Client SPA + PWA (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 + Vite + Dexie IndexedDB + `vite-plugin-pwa` Workbox service worker.
- **Server Proxy (`server.ts`)**: Express server running on port `3000`, mounting Vite middleware in development and serving `dist/` in production. All Gemini API calls (`@google/genai`) execute exclusively on the server using `process.env.GEMINI_API_KEY`—zero API keys are ever exposed to the browser.

## Layers
1. **L0 — Domain & Config (`src/domain/`, `src/config/`)**: Pure TypeScript types, date helpers, Zod schemas, habit streak/heatmap algorithms, goal progress formulas, XP/achievement rules, challenge safety guardrails, analytics aggregations, and port contracts (`AIProvider`, `SocialService`, `PlatformAdapter`, `AdProviderAdapter`). Zero framework or I/O dependencies.
2. **L1 — Application (`src/application/`)**: Use-case orchestration (`AIService`, `buildDailyCoachingContext`, `buildGoalPlanningContext`, `buildProgressReviewContext`, `buildExportPayload`, `validateAndPreviewImport`, `resolveImportSnapshot`) and repository port interfaces (`MeridianRepository`, `AppServices`).
3. **L2 — Infrastructure (`src/infrastructure/`)**: Concrete implementations of L0/L1 ports:
   - `db/meridianDb.ts` & `db/dexieRepository.ts` (Dexie IndexedDB v1–v2)
   - `ai/httpGeminiProvider.ts` (fetch + SSE streaming to `/api/ai/*`)
   - `platform/webPlatformAdapter.ts` (honest browser capability reporting)
   - `social/localSocialAdapter.ts` (local-only community contract stub)
   - `ads/adConfig.ts` (isolated, disabled-by-default `ADS_ENABLED = false` adapter)
4. **L3 — Presentation (`src/presentation/`)**: Design system primitives, `AppContext` (consumes `AppServices` via DI), `AppShell`, and all 30 responsive screens. Never imports from `src/infrastructure/` or `src/bootstrap/`.
5. **L4 — Bootstrap (`src/bootstrap/container.ts`, `src/App.tsx`, `src/main.tsx`)**: Composition root instantiating L2 adapters once and injecting them into `AppProvider`.
