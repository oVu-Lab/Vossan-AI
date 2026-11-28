# ADR 0001: Local-First Storage with DSM-Enforced Clean Architecture

## Status
Accepted

## Context
Personal development data (habits, reflections, nutrition notes, goals, and coaching conversations) is deeply personal. Users need fast offline reliability across mobile and desktop browsers without mandatory cloud accounts, while the codebase must stay maintainable across 30 screens and multiple AI capabilities.

## Decision
1. **Local-First IndexedDB Persistence**: Store all primary user records in IndexedDB via Dexie behind the `MeridianRepository` port (`src/application/ports.ts`).
2. **Server-Proxied AI Only**: Route all Gemini API calls through Express endpoints (`/api/ai/*`) using server-side `process.env.GEMINI_API_KEY`, keeping credentials completely out of the browser and export files.
3. **Strict Five-Layer DSM Architecture**: Organize `src/` into L0 Domain, L1 Application, L2 Infrastructure, L3 Presentation, and L4 Bootstrap, verified automatically on every change via `npm run test:architecture`.

## Consequences
- Users can track habits, plan days, run focus timers, and log workouts completely offline.
- Business rules (streaks, XP curves, goal progress, import/export validation) are fast, deterministic, and unit-tested without browser or database mocks.
- Future cloud sync or optional community spaces can be added by implementing `SyncEngine` and `SocialService` in `src/infrastructure/` without rewriting domain logic or UI screens.
