# Dependency Structure Matrix (DSM)

Generated and verified directly against the codebase (`58` source modules, `302` import edges) via `npm run test:architecture` (`tsx scripts/verify-dsm.ts`).

## Layer-to-Layer Adjacency Matrix (Local Module Imports)

Rows represent the importing layer; columns represent the imported layer. Every non-zero entry lies on or below the main diagonal (strictly lower-triangular, zero upper-triangular violations, zero circular dependencies), with `L2:server` strictly isolated from client presentation, client infrastructure, and client bootstrap.

| From \ To | L0:config | L0:domain | L1:application | L2:infrastructure | L2:server | L3:presentation | L4:bootstrap | L4:root |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **L0:config** | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **L0:domain** | 1 | 12 | 0 | 0 | 0 | 0 | 0 | 0 |
| **L1:application** | 4 | 15 | 3 | 0 | 0 | 0 | 0 | 0 |
| **L2:infrastructure** | 3 | 9 | 1 | 2 | 0 | 0 | 0 | 0 |
| **L2:server** | 2 | 5 | 0 | 0 | 3 | 0 | 0 | 0 |
| **L3:presentation** | 6 | 60 | 5 | 0 | 0 | 76 | 0 | 0 |
| **L4:bootstrap** | 0 | 0 | 3 | 6 | 0 | 0 | 0 | 0 |
| **L4:root** | 0 | 0 | 0 | 0 | 0 | 17 | 1 | 2 |

## Architectural Highlights
- **Zero Circular Dependencies**: Verified by full DFS cycle detection across all 58 modules.
- **Local-First AI Routing Layering**: Pure multi-generation weighted routing & Pacific Time reset math live in `L0:domain` (`src/domain/aiRouting.ts`), orchestrated by `L1:application` (`src/application/localRoutingService.ts`, `src/application/aiService.ts`) via the `LocalRoutingStore` domain contract, and persisted in `L2:infrastructure` (`src/infrastructure/ai/dexieRoutingStore.ts`) using IndexedDB + Web Locks API.
- **Server-Side AI Isolation**: `src/server/ai/*` (`credentialVault`, `urlValidator`, `quotaManager`, `providerPipeline`) is strictly unreachable from any client layer (`domain`, `application`, `infrastructure`, `presentation`, `bootstrap`).
- **Centralized Multi-Generation Model Pool**: `src/application/*` and `src/presentation/*` have `0` hardcoded Gemini model IDs and resolve all candidate models exclusively from `src/config/aiGovernanceConfig.ts`.
- **Presentation Isolation**: `src/presentation/*` has `0` direct imports from `src/infrastructure/*`, `src/server/*`, `dexie`, or `@google/genai`.
- **Ad Module Isolation**: `src/infrastructure/ads/*` is only wired in `src/bootstrap/container.ts`; neither `src/domain/*` nor `src/application/*` depends on it.
