# Vossan Quality Overhaul Plan

## Phase 1: Complete Product Audit
- Inspect all routes, navigation, workspace, goals, habits, XP, AI Coach, calibration, settings, premium, devices, sync, privacy, PWA, public pages.
- For each feature: entry point, workflow, empty/loading/success/error states, persistence, mobile, accessibility, test coverage.
- Create `docs/archive/PRODUCT_QUALITY_AUDIT.md` with P0/P1/P2/P3 classifications, file references, reproduction steps.

## Phase 2: UX and Interaction Quality
- Navigation consistency, active states, no dead-ends, back-navigation, mobile behavior.
- Interaction feedback: buttons, validation, loading, success/error messages, retry, destructive confirmations, unsaved changes.
- Empty states: explain feature, why empty, next actions.
- Forms: validation timing, error placement, keyboard nav, required-field communication, submission feedback, duplicate prevention.
- Responsive UX: layouts, navigation, dialogs, tables, inputs, touch targets, safe-area handling.

## Phase 3: Accessibility
- Semantic HTML, heading hierarchy, accessible names, keyboard navigation, focus visibility, dialog focus management, announcements, contrast, form labels/errors, reduced motion, touch targets, dynamic content.
- Use existing tooling, add regression tests, target WCAG 2.2 AA.

## Phase 4: Local-First Reliability and Data Integrity
- IndexedDB: transaction failures, migrations, concurrency, interrupted writes, init, corrupt records, quota errors, recovery.
- Offline workflows: startup, local edits, reload, reconnection, sync failure, retry, duplicate prevention.
- Premium sync: lease recovery, outbox recovery, cross-tab, retries, conflicts, tombstones, account isolation, entitlement revocation, device removal.
- Cloud backup: creation, versioning, restore validation, integrity, account isolation, deletion, failure recovery.

## Phase 5: Security and Privacy Review
- Auth, entitlement enforcement, account/device isolation, API validation, input/output encoding, DOM injection, XSS, CSRF, CORS, CSP, secrets, sensitive storage, logging, backup access, sync payload validation, webhook boundaries.
- Verify: client Premium flags can't grant server access, identifiers can't cross accounts, sensitive data stays local unless opted in, Gemini age restrictions enforced, unknown provider eligibility fail-closed, no credentials in logs/reports.

## Phase 6: Performance Engineering
- Measure before optimizing: JS bundle, route splitting, lazy loading, rerenders, expensive calculations, large lists, images, SW cache, IndexedDB queries, memory, background tasks.
- Investigate chunks >500 kB, implement improvements where practical, preserve offline behavior, record measurements.

## Phase 7: Complete User Journey Testing
- Playwright E2E coverage: first visit, onboarding, calibration, dashboard, goals, habits, XP, AI Coach (fixtures), settings, sign-in/out, premium presentation, device management, sync, backup/restore, entitlement revocation, PWA guidance, offline editing/reconnection, error recovery.
- Use real routes/services where possible, distinguish real integrations from fixtures.

## Phase 8: Technical Debt and Architecture
- Preserve DSM layers, DI, IndexedDB schema, Cloudflare architecture, sync contracts, Premium boundaries, E2EE boundaries.
- Look for duplicate logic, dead code, unused components, unnecessary dependencies, circular deps, coupling, inconsistent error handling/naming, missing tests.

## Phase 9: Final Verification
- Run all verification commands: typecheck, test, test:worker, test:architecture, worker:config:check, worker:bundle:check, ads:config:check, build.
- Run relevant E2E scenarios; fix failures caused by changes.

## Constraints
- Preserve local-first architecture; keep ads disabled; no pricing invention; no live Stripe; no deploy; no remote D1 migrations; no production data changes; reuse Cloudflare resources; preserve Gemini age restrictions and Premium/consent rules; no unnecessary data collection; no subagents; no git init/commit/push; no destructive data changes; no fake production behavior; no claimed physical device verification.
