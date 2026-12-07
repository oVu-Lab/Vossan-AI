# Architecture Overview

Vossan AI follows a strict five-layer Clean / Hexagonal architecture governed by a Dependency Structure Matrix (DSM) and enforced automatically via `npm run test:architecture`.

## Runtime Topology
- **Client SPA + PWA (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 + Vite + Dexie IndexedDB + `vite-plugin-pwa` Workbox service worker.
- **Direct Browser-to-Provider AI (default)**: `src/infrastructure/ai/directBrowserAIProvider.ts` sends AI requests from the browser straight to Google Gemini or a user-configured HTTPS custom provider, bypassing Vossan AI servers. The user's BYOK key is stored in browser `localStorage` on the current device under `meridian.local.ai.config.v1` (never bundled, never sent to Vossan AI backend services; readable by the device owner, DevTools, and site-enabled extensions — not hardware-backed).
- **Server Proxy (`server.ts`, explicit opt-in)**: Express server running on port `3000`, mounting Vite middleware in development and serving `dist/` in production. On this path all Gemini API calls (`@google/genai`) execute exclusively on the server using `process.env.GEMINI_API_KEY`—no API keys are exposed to the browser.

## Layers
1. **L0 — Domain & Config (`src/domain/`, `src/config/`)**: Pure TypeScript types, date helpers, Zod schemas, habit streak/heatmap algorithms, goal progress formulas, XP/achievement rules, challenge safety guardrails, analytics aggregations, and port contracts (`AIProvider`, `SocialService`, `PlatformAdapter`, `AdProviderAdapter`). Zero framework or I/O dependencies.
2. **L1 — Application (`src/application/`)**: Use-case orchestration (`AIService`, `buildDailyCoachingContext`, `buildGoalPlanningContext`, `buildProgressReviewContext`, `buildExportPayload`, `validateAndPreviewImport`, `resolveImportSnapshot`) and repository port interfaces (`MeridianRepository`, `AppServices`).
3. **L2 — Infrastructure (`src/infrastructure/`)**: Concrete implementations of L0/L1 ports:
   - `db/meridianDb.ts` & `db/dexieRepository.ts` (Dexie IndexedDB v1–v7)
   - `ai/directBrowserAIProvider.ts` (default: direct browser→Gemini/custom provider, key in `localStorage`)
   - `ai/httpGeminiProvider.ts` (opt-in proxy: fetch + SSE streaming to `/api/ai/*`)
   - `platform/webPlatformAdapter.ts` (honest browser capability reporting)
   - `social/localSocialAdapter.ts` (local-only community contract stub)
   - `ads/adConfig.ts` (isolated AdSense adapter; `ADS_ENABLED = true` with zero published slot IDs, so ad requests fail closed)
   - `ai/directBrowserAIProvider.ts` consults the shared `ThirdPartyAIDisclosureGate` immediately before provider network I/O.
4. **L3 — Presentation (`src/presentation/`)**: Design system primitives, `AppContext` (consumes `AppServices` via DI), `AppShell`, and all 30 responsive screens. Never imports from `src/infrastructure/` or `src/bootstrap/`.
5. **L4 — Bootstrap (`src/bootstrap/container.ts`, `src/App.tsx`, `src/main.tsx`)**: Composition root instantiating L2 adapters once and injecting them into `AppProvider`.

## Privacy & Legal Documentation
Legal drafts and data-flow/retention disclosures live in [`docs/legal/`](../legal/README.md). They are marked **DRAFT — LEGAL REVIEW REQUIRED** and describe verified source behavior, not deployed runtime state or legal compliance.
