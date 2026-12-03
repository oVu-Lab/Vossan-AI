# Vossan AI — Updated Release Blocker Register

**Date:** 2026-12-02
**Purpose:** Single current register of all release blockers, with evidence, owner, engineering feasibility, and dependencies.
**Release status:** **NOT READY — DO NOT DEPLOY**

---

## 1. Register

| ID | Category | Severity | Status | Evidence | Required action | Responsible party | Engineering can resolve? | Dependencies |
|---|---|---:|---|---|---|---|---|---|
| P0-1 | Legal / Operator identity | P0 | BLOCKED | `docs/legal/TERMS_OF_SERVICE_DRAFT.md`, `docs/legal/PRIVACY_POLICY_DRAFT.md` contain placeholders | Insert actual operator identity, address, contacts, governing law, venue, effective dates | Owner | No | Owner decision |
| P0-2 | Legal review | P0 | BLOCKED | Draft documents have no qualified legal approval | Obtain qualified legal review and approval for ToS/Privacy | Qualified counsel | No | P0-1 |
| P0-3 | Legal / Jurisdictions | P0 | BLOCKED | No legal opinion for GDPR/UK GDPR, CCPA/CPRA, COPPA, ePrivacy, consumer protection, AI transparency | Obtain applicable legal guidance | Qualified counsel | No | P0-1, P0-2 |
| P0-4 | Legal / DPAs | P0 | BLOCKED | No executed DPAs/SCCs in `docs/legal/` | Execute required third-party agreements | Owner / counsel | No | Providers |
| P0-5 | Legal / Minors | P0 | BLOCKED | Provider-scoped age confirmation exists (`src/domain/eligibility.ts`); no global age gate | Resolve minor-user obligations without new prohibited information collection | Qualified counsel | No | P0-2, P0-3 |
| P0-6 | Legal / Jurisdiction | P0 | BLOCKED | No IP-based jurisdiction inference; no jurisdiction rules | Define applicable jurisdiction rules with legal approval | Qualified counsel | No | P0-3 |
| P0-7 | Legal / Billing terms | P0 | BLOCKED | Subscription terms lack price, renewal, refund, tax, chargeback, withdrawal rights, entitlement timing | Define and approve full subscription terms | Owner / counsel | No | Monetization decision |
| P0-8 | Legal / Provider terms | P0 | BLOCKED | Provider policies in docs, no execution status | Review and approve all third-party terms | Owner / counsel | No | Providers |
| P0-9 | Production verification | P0 | BLOCKED | No remote verification allowed | Verify production bindings, migrations, runtime by authorized operator | Operator | No | Deployment authority |
| P1-1 | Security / CSRF | P1 | RESOLVED | `wrangler.worker.jsonc:84,148,212` = true; CSRF E2E 33/33 PASS | None. Do not repeat CSRF work unless regression appears | — | Yes | — |
| P1-2 | Production verification | P1 | BLOCKED | Production config/secrets/Turnstile unverified | Verify by authorized operator | Operator | No | Deployment authority |
| P1-3 | Accessibility / Evidence | P1 | PARTIAL | Targeted defects fixed; full WCAG evidence absent | Complete criterion-by-criterion WCAG 2.2 AA assessment | Accessibility reviewer | Partial | Automated/manual audit |
| P1-4 | Accessibility / Device testing | P1 | BLOCKED | Only emulated Chromium tested | Test on physical devices across supported browsers | Operator | No | Physical devices |
| P1-5 | Accessibility / Audit | P1 | PARTIAL | `docs/ACCESSIBILITY_AUDIT_RESULTS.md` | Complete manual audit across all routes, zoom, contrast, touch targets | Accessibility reviewer | Partial | P1-3 |
| P1-6 | Monetization | P1 | BLOCKED | `wrangler.worker.jsonc:79,142,206` free Premium; ads disabled (`src/config/appConfig.ts:37`) | Decide and approve final monetization posture | Owner | No | Legal review |
| P1-7 | Legal / Docs alignment | P1 | BLOCKED | Privacy plan vs Terms Stripe paths conflict | Reconcile legal drafts with launch posture | Counsel | No | P1-6 |
| P1-8 | Legal / Billing docs | P1 | BLOCKED | Terms use "future" language | Update Terms to reflect actual subscription status | Counsel | No | P1-6 |
| P1-9 | E2E repository | P1 | RESOLVED | E2E files tracked; screenshots ignored | None | — | Yes | — |
| P1-10 | E2E secrets | P1 | RESOLVED | Fixtures use placeholders | None | — | Yes | — |
| P1-11 | Ops / Support | P1 | BLOCKED | `docs/OPERATIONAL_GAP_ANALYSIS.md` support is documentation-only | Define support ownership, contact, escalation | Owner | No | Owner decision |
| P1-12 | Ops / Incident response | P1 | BLOCKED | Audit logs exist; no incident tooling/ownership | Define response, monitoring, escalation | Owner | No | Owner decision |
| P1-13 | Ops / Account deletion | P1 | PARTIAL | Deletion implemented; delayed purge unverified | Implement/verify retention cleanup executor | Engineering + owner | Partial | P0-4, P0-9 |
| P1-14 | Ops / Export | P1 | PARTIAL | Export implemented; no schema/version manifest | Add export manifest/completeness tests | Engineering | Yes | — |
| P1-15 | Ops / Billing support | P1 | BLOCKED | Webhook handling partial; no retry dashboard or alerting | Define dispute workflow and add observability | Owner + engineering | Partial | P0-7 |
| P1-16 | Ops / Provider outages | P1 | BLOCKED | No official status sources or owner communication path | Define provider outage procedures | Owner | No | Owner decision |
| P1-17 | Ops / Backup and sync failures | P1 | PARTIAL | Recovery logic exists; diagnostics and scheduled purge missing | Add diagnostics, restore-apply, recovery drill | Engineering + owner | Partial | Deployment authority |
| P1-18 | Ops / Access control/logging | P1 | BLOCKED | No named operator roles, 2FA, offboarding | Enforce operator access controls | Owner | No | Owner decision |
| P1-19 | Ops / Availability and recovery | P1 | BLOCKED | No approved targets or tested recovery | Define targets and run recovery test | Owner | No | Deployment authority |
| P1-20 | Production runtime | P1 | BLOCKED | Deployed bindings/behavior unverified | Verify by authorized operator | Operator | No | Deployment authority |
| P1-21 | Production D1 | P1 | BLOCKED | Local schema reviewed; remote state unverified | Verify D1 migrations/schema compatibility | Operator | No | Deployment authority |
| P1-22 | Live Stripe | P1 | BLOCKED | Only local signed webhook fixtures used | Verify live checkout/webhook behavior | Operator | No | Deployment authority |
| P1-23 | Live AI providers | P1 | BLOCKED | Provider calls mocked or consent-gated | Verify live provider behavior with real keys | Operator | No | Deployment authority |
| P1-24 | Production verification plan | P1 | RESOLVED | `docs/PRODUCTION_VERIFICATION_PLAN.md` exists | None | — | Yes | — |

---

## 2. Counts

- **P0:** 9 (all BLOCKED)
- **P1:** 24 (4 RESOLVED, 5 PARTIAL, 0 OPEN, 15 BLOCKED)
- **Total:** 33

**Engineering-complete:** P1-1, P1-9, P1-10, P1-24.
**Engineering-partial:** P1-3, P1-5, P1-13, P1-14, P1-17.
**Open evidence gaps:** None; accessibility evidence remains PARTIAL rather than complete.
**Owner/legal/operational decisions required:** All P0 blockers and the remaining P1 blockers.

---

## 3. Final Assessment

**Overall status:** NOT READY — DO NOT DEPLOY

The CSRF implementation is complete and browser E2E passes 33/33. This resolves the prior CSRF configuration blocker. All remaining blockers require owner decisions, qualified legal review, operational capability, production verification, or additional accessibility evidence. Automated tests alone do not authorize release.
