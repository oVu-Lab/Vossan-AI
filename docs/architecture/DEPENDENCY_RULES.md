# Dependency Rules

Vossan AI enforces architectural boundaries automatically so feature additions cannot introduce circular references, leak provider secrets or infrastructure details into UI/business logic, or bypass centralized AI model routing and quota governance.

## Enforced Rules
1. **`no-circular`**: Zero circular dependencies across all modules in `src/`.
2. **`domain-pure-no-outer-layers`**: `src/domain/*` cannot import `application`, `infrastructure`, `server`, `presentation`, or `bootstrap`.
3. **`domain-no-framework-or-db-or-ai`**: `src/domain/*` cannot import `react`, `react-dom`, `react-router`, `dexie`, `@google/genai`, `recharts`, or `motion`.
4. **`application-no-infrastructure-or-presentation`**: `src/application/*` may import only `domain` and `config`.
5. **`application-no-ui-frameworks`**: `src/application/*` cannot import UI libraries, Dexie, or `@google/genai`.
6. **`infrastructure-no-presentation`**: `src/infrastructure/*` cannot import `server`, `presentation`, or `bootstrap`.
7. **`client-infra-no-direct-gemini-sdk`**: Client infrastructure (`src/infrastructure/*`) must call `/api/ai/*` server proxy routes, never `@google/genai` directly.
8. **`server-isolated-from-client-layers`**: `src/server/*` may depend only on `src/config/*`, `src/domain/*`, and Node/server packages.
9. **`client-no-server-ai`**: No client module under `domain`, `application`, `infrastructure`, `presentation`, or `bootstrap` may import `src/server/*`.
10. **`presentation-no-raw-infrastructure`**: `src/presentation/*` must access services via `useApp().services`, never by importing `src/infrastructure/*`, `src/server/*`, or `src/bootstrap/*`.
11. **`presentation-no-raw-db-or-gemini`**: `src/presentation/*` cannot import `dexie` or `@google/genai`.
12. **`ads-isolated`**: `src/domain/*` and `src/application/*` cannot import `src/infrastructure/ads/*`.
13. **`features-no-hardcoded-gemini-models`**: `src/presentation/*` and `src/application/*` must route by `capabilityId` and read candidate models exclusively from `src/config/aiGovernanceConfig.ts`, never hardcoding Gemini model IDs (across generations 1.5–4.x).
14. **`no-direct-provider-urls-in-client`**: Client layers must never call upstream Gemini or OpenAI-compatible URLs directly.

## Running the Check
```bash
npm run test:architecture
```
This executes `tsx scripts/verify-dsm.ts` (compatible with TypeScript 7), scanning every `.ts`/`.tsx` source file in `src/` and exiting with code `1` if any rule fails. A matching `.dependency-cruiser.cjs` config is also maintained for TypeScript 5/6 toolchains.
