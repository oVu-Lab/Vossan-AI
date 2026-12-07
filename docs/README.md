# Vossan AI Documentation

Vossan is the free, private AI Personal OS for habits, goals, focus, fitness, and growth — everything stays on your device.

## Documentation Map

- [Quick Start](./QUICK_START.md) — Set up Vossan, connect an AI provider, and build your first workspace
- [Product Specification](./PRODUCT_SPEC.md) — Product mission, principles, and screen catalog
- [Feature Matrix](./FEATURE_MATRIX.md) — Status of all 30 screens and core capabilities
- [Runtime Truth & Feature Availability](./RUNTIME_TRUTH.md) — Source/config availability vs. deployed runtime (NOT VERIFIED)
- [Architecture Overview](./architecture/OVERVIEW.md) — Layered system structure and runtime boundaries
- [Dependency Structure Matrix (DSM)](./architecture/DSM.md) — Verified lower-triangular module dependency matrix
- [Dependency Rules](./architecture/DEPENDENCY_RULES.md) — Automated enforcement rules and commands
- [Data Model](./architecture/DATA_MODEL.md) — Dexie IndexedDB schema (v1–v2) and export format
- [ADR 0001: Local-First DSM Architecture](./architecture/ADR/0001-local-first-dsm-architecture.md)
- [Design System](./design/DESIGN_SYSTEM.md) — HUD v2 tokens, typography, glass surfaces, and accessibility
- [Component Guide](./design/COMPONENT_GUIDE.md) — Reusable design system primitives and accessibility patterns
- [Gemini AI Integration](./AI/GEMINI_INTEGRATION.md) — Direct browser-to-provider default, optional server proxy, disclosure gate, streaming, and error handling
- [Prompt Registry](./AI/PROMPT_REGISTRY.md) — All 8 AI capabilities, schemas, and safety rules
- [Security](./SECURITY.md) — Secret handling, input validation, and safe rendering
- [Legal & Privacy Drafts](./legal/README.md) — Privacy Policy, Terms, retention, cookies, transfers, and AI data flow (DRAFT — LEGAL REVIEW REQUIRED)
- [Testing](./TESTING.md) — Unit tests, architecture checks, and verification workflow
- [Contributing](./CONTRIBUTING.md) — Development workflow, architecture expectations, and pull-request guidance
- [Deployment](./DEPLOYMENT.md) — Local development, production build, and PWA configuration
- [Platform Limitations](./PLATFORM_LIMITATIONS.md) — Honest Web/PWA boundaries vs. native OS features
- [Archived Reports](./archive/README.md) — Historical audits, release status, and recovery reports
