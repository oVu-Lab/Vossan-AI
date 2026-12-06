# Vossan AI — Owner Action Execution Plan

**Date:** 2026-12-04 CST
**Project:** `/Users/julian/Projects/Vossan-AI`
**Release status:** **NOT READY — DO NOT DEPLOY**
**Authoritative register:** `docs/RELEASE_BLOCKER_REGISTER.md`

## Scope and boundaries

This plan is documentation only. Nothing in it was executed: no deployment, no production
access, no remote migration, no live Stripe operation, no live AI provider call, no
pricing, entitlement, or advertising change, no additional personal information
collection, and no commit, push, merge, or staging. Advertising remains disabled
(`src/config/appConfig.ts:37`). No legal identity, address, approval, contract, or
compliance claim has been invented. Facts not verifiable locally are marked NOT
VERIFIED rather than assumed.

## Outstanding item reconciliation

The planning brief referenced 21 unresolved blockers. Verified against the register
table there are **28** items with work remaining — 24 BLOCKED plus 4 PARTIAL — because
5 of the 33 records are fully RESOLVED (P1-1, P1-9, P1-10, P1-14, P1-24). The register's
older counts line said 6 RESOLVED / 14 BLOCKED, which matched neither figure. Both
discrepancies are now recorded in `docs/RELEASE_BLOCKER_REGISTER.md` and the count line
was corrected. The register table itself is unchanged and no blocker ID or status was
invented or altered.

**All 28 outstanding blockers:**

- **BLOCKED (24):** P0-1, P0-2, P0-3, P0-4, P0-5, P0-6, P0-7, P0-8, P0-9, P1-2, P1-4,
  P1-6, P1-7, P1-8, P1-11, P1-12, P1-15, P1-16, P1-18, P1-19, P1-20, P1-21, P1-22, P1-23
- **PARTIAL (4):** P1-3, P1-5, P1-13, P1-17

## 1. Owner decision items

Decisions that only the project owner can make. Making the decision requires no legal or
engineering work, though most carry downstream consequences.

### P0-1 — Operator identity placeholders in legal drafts

- **Why it remains unresolved:** `docs/legal/TERMS_OF_SERVICE_DRAFT.md` and
  `docs/legal/PRIVACY_POLICY_DRAFT.md` still contain `[LEGAL ENTITY NAME]`,
  `[REGISTERED ADDRESS]`, `[GOVERNING LAW]`, and `[EFFECTIVE DATE]`, as confirmed in
  `docs/legal/README.md`.
- **Exact action required:** Supply verified legal entity name, registered address,
  privacy/support contacts, governing law, venue, and effective dates.
  `docs/legal/README.md` already records a confirmed general/support/privacy contact
  address, so only the placeholder tokens need replacing.
- **Responsible party:** Project owner.
- **Expertise or authorization:** Owner authority over the operating entity. Drafting is
  not restricted to counsel, but counsel should confirm wording before publication.
- **Prerequisites:** None — this is the root of the dependency chain.
- **Required evidence:** Completed drafts with no remaining placeholder tokens, plus a
  dated owner sign-off note.
- **Completion criteria:** No bracketed placeholder remains in either draft, and counsel
  confirms it is ready for review.
- **Dependencies:** None. Unblocks P0-2 through P0-8.
- **Handled locally:** Yes.

### P1-6 — Monetization posture unapproved

- **Why it remains unresolved:** `PREVIEW_PREMIUM_FREE_FOR_ALL: "true"` at
  `wrangler.worker.jsonc:79,142,206` grants Premium backend access to every authenticated
  account, while advertising is disabled at `src/config/appConfig.ts:37`.
  `docs/MONETIZATION_POLICY_CONFLICT.md` documents the resulting inconsistency.
- **Exact action required:** Approve one posture in writing — paid-only billing,
  free-with-ads (which requires advertising policy work and separate authorization),
  permanent free Premium, or keep preview-only pending a later decision.
- **Responsible party:** Project owner.
- **Expertise or authorization:** Business and legal decision; counsel must review
  whichever posture is selected.
- **Prerequisites:** None to decide. Counsel review of the consequences follows.
- **Required evidence:** A dated written decision recording the posture and its
  consequences.
- **Completion criteria:** Posture recorded, and every downstream config and legal-text
  consequence assigned an owner.
- **Dependencies:** Blocks P1-7 and P1-8, and strongly influences P0-7 and P1-15.
- **Handled locally:** The decision yes. Implementation no — implementing a new posture
  involves config or code changes outside this task's scope, and ads stay disabled until
  separately authorized.

### P1-11 — Support ownership and contact

- **Why it remains unresolved:** `docs/OPERATIONAL_GAP_ANALYSIS.md` records support as
  documentation-only, with no named owner or staffed channel.
- **Exact action required:** Name a primary and a backup support contact, define the
  contact channel and escalation path, and record them in `docs/OPERATIONAL_RUNBOOK.md`,
  replacing the current "owner must designate" instructions.
- **Responsible party:** Project owner.
- **Expertise or authorization:** Owner staffing decision.
- **Prerequisites:** None.
- **Required evidence:** Named roles, channel, and escalation path in the runbook.
- **Completion criteria:** A primary and backup contact exist and can be routed to.
- **Dependencies:** Supports P1-12 and P1-15.
- **Handled locally:** Yes.

### P1-12 — Incident ownership and escalation authority

- **Why it remains unresolved:** Audit logging exists, but no incident owner, tooling, or
  authority is named.
- **Exact action required:** Name the incident owner and escalation authority, and confirm
  which monitoring surface they use.
- **Responsible party:** Project owner.
- **Expertise or authorization:** Owner decision; requires someone able to authorize
  containment.
- **Prerequisites:** None.
- **Required evidence:** Named owner and escalation path recorded in the runbook's
  security-incident-response section.
- **Completion criteria:** A named person can execute containment, revocation, and counsel
  escalation.
- **Dependencies:** Supports P1-18 and P1-19.
- **Handled locally:** Yes.

### P1-15 — Billing support, dispute authority, and observability

- **Why it remains unresolved:** Webhook handling is partial and there is no retry
  dashboard or alerting. Local webhook correctness does not authorize refunds or support
  promises.
- **Exact action required:** Approve refund and dispute authority, define the workflow,
  then enable webhook observability (retry visibility, alerting).
- **Responsible party:** Project owner, with engineering to add observability.
- **Expertise or authorization:** Business/legal decision on refund authority plus an
  engineering task for observability.
- **Prerequisites:** P0-7 for the substantive terms P1-6 for premise.
- **Required evidence:** Named refund/dispute authority, a recording standard for billing
  contacts, and alerting evidence.
- **Completion criteria:** Disputes can be received, triaged, and acted on without
  unauthorized promises.
- **Dependencies:** P0-7, P1-6.
- **Handled locally:** Authority yes. Observability implementation is engineering work
  outside this task's scope.

### P1-16 — Provider outage communication

- **Why it remains unresolved:** No official provider status sources or communication
  channel are defined; publishing anything now would be speculative.
- **Exact action required:** Name the official Cloudflare, Stripe, and AI provider status
  sources and the owner-approved communication channel.
- **Responsible party:** Project owner.
- **Expertise or authorization:** Owner decision.
- **Prerequisites:** P1-11 — a channel must exist first.
- **Required evidence:** Status URLs and a named communicator recorded in the runbook.
- **Completion criteria:** An outage can be reported factually through an owned channel.
- **Dependencies:** P1-11.
- **Handled locally:** Yes.

### P1-18 — Operator access control

- **Why it remains unresolved:** No named roles, no enforced 2FA, no offboarding process.
- **Exact action required:** Establish a named production access list with 2FA, least
  required scope, and offboarding, then complete a Cloudflare account access review.
- **Responsible party:** Project owner, exercising administrative Cloudflare access.
- **Expertise or authorization:** Administrative access to the Cloudflare account. This is
  a qualified-administrator action, not an owner-only action.
- **Prerequisites:** P0-9 only in that the review happens alongside production
  verification; it can be done earlier.
- **Required evidence:** Named access list, 2FA confirmation, offboarding procedure, and a
  dated review record.
- **Completion criteria:** Every production-capable identity is individually named and
  auditable.
- **Dependencies:** P0-9 and P1-19.
- **Handled locally:** No — requires live Cloudflare account administration.

### P1-19 — Availability and recovery targets

- **Why it remains unresolved:** No RPO or RTO approved, and no recovery test executed.
- **Exact action required:** Approve availability, rollback, and recovery targets, then run
  the authorized drill.
- **Responsible party:** Owner approves the targets; operator executes the drill.
- **Expertise or authorization:** Owner sets targets; an authorized operator performs the
  drill.
- **Prerequisites:** P1-17 as the drill target and P1-18 for access.
- **Required evidence:** Approved numeric targets plus a dated drill result.
- **Completion criteria:** Targets approved and recovery demonstrated.
- **Dependencies:** P1-17, P1-18, P0-9.
- **Handled locally:** Approval yes; the drill no.

## 2. Legal professional review

Only qualified counsel can resolve these. Not applicable to a lay owner, and none may be
resolved by editing documents without counsel review. The full question set for counsel is
in `docs/LEGAL_AND_PROVIDER_REVIEW_PACKAGE.md`.

### P0-2 — No qualified legal approval of ToS/Privacy

- **Why it remains unresolved:** Both documents are drafts with no counsel approval.
- **Exact action required:** Counsel reviews and approves the final ToS and Privacy
  Policy.
- **Responsible party:** Qualified counsel.
- **Expertise or authorization:** Legal professional.
- **Prerequisites:** P0-1.
- **Required evidence:** Counsel sign-off recording reviewer, date, and scope.
- **Completion criteria:** Counsel approves publication.
- **Dependencies:** P0-1.
- **Handled locally:** No.

### P0-3 — No legal position on applicable regimes

- **Why it remains unresolved:** No counsel position exists on GDPR/UK GDPR, CCPA/CPRA,
  COPPA, ePrivacy, consumer protection, or AI transparency.
- **Exact action required:** Counsel issues a written applicability position for each
  regime, grounded in where users actually are.
- **Responsible party:** Qualified counsel, ideally per jurisdiction.
- **Expertise or authorization:** Legal professional.
- **Prerequisites:** P0-1, P0-2.
- **Required evidence:** A written position per regime, referenced from
  `docs/legal/LEGAL_APPLICABILITY.md`.
- **Completion criteria:** Each regime has an applicability conclusion and any required
  change is identified.
- **Dependencies:** P0-1, P0-2. Informs P0-5, P0-6, P1-7, P1-8.
- **Handled locally:** No.

### P0-4 — No executed DPAs or SCCs

- **Why it remains unresolved:** `docs/legal/` holds no executed data processing agreement
  or SCC for Cloudflare, Stripe, Turnstile, or the AI providers. Counsel should also
  confirm whether existing provider terms already cover this.
- **Exact action required:** Execute the required agreements, or record confirmed existing
  coverage, for each processor.
- **Responsible party:** Owner and counsel.
- **Expertise or authorization:** Contracting authority plus legal review.
- **Prerequisites:** P0-3.
- **Required evidence:** Executed agreements, or written confirmation of coverage.
- **Completion criteria:** Every processor has documented terms the owner relies on.
- **Dependencies:** P0-3. Gates P1-13.
- **Handled locally:** No.

### P0-5 — Minor-user obligations unresolved

- **Why it remains unresolved:** `src/domain/eligibility.ts` provides provider-scoped
  eligibility confirmation — Gemini's independent 18+ and regional rules, and a
  fail-closed custom-provider policy — but there is no global age gate, and additional
  collection is not permitted.
- **Exact action required:** Counsel determines the global minor-access position. Either
  the existing provider-scoped model is confirmed sufficient, or counsel specifies a
  policy change that does not add prohibited collection.
- **Responsible party:** Qualified counsel, with owner authority for any resulting product
  change.
- **Expertise or authorization:** Legal professional. Any new age-gate design needs
  explicit owner approval and its own legal review.
- **Prerequisites:** P0-2, P0-3.
- **Required evidence:** A written position on minors covering the provider-scoped 18+
  confirmation model.
- **Completion criteria:** A defensible position covering minors that the owner has
  approved acting on.
- **Dependencies:** P0-2, P0-3.
- **Handled locally:** No.

### P0-6 — Jurisdiction rules undefined

- **Why it remains unresolved:** There is no IP-based jurisdiction inference and no
  jurisdiction rules.
- **Exact action required:** Counsel defines applicable jurisdiction rules with legal
  approval, without inferring jurisdiction from IP.
- **Responsible party:** Qualified counsel.
- **Expertise or authorization:** Legal professional.
- **Prerequisites:** P0-3.
- **Required evidence:** Approved jurisdiction rules.
- **Completion criteria:** Rules approved and, if implementation is required, scoped.
- **Dependencies:** P0-3.
- **Handled locally:** No.

### P0-7 — Subscription terms incomplete

- **Why it remains unresolved:** Terms lack price, renewal, refund, tax, chargeback,
  withdrawal rights, and entitlement timing.
- **Exact action required:** Define and approve full subscription terms for the chosen
  posture.
- **Responsible party:** Owner and counsel.
- **Expertise or authorization:** Legal professional plus a business decision on pricing.
- **Prerequisites:** P1-6.
- **Required evidence:** Complete terms text and owner price approval.
- **Completion criteria:** Consumer-protection-clean terms for a real price point.
- **Dependencies:** P1-6. Gates P1-15 and P1-22.
- **Handled locally:** No.

### P0-8 — Third-party provider terms unreviewed

- **Why it remains unresolved:** Provider policies are documented in
  `docs/legal/THIRD_PARTY_SERVICES.md` and
  `docs/legal/ELIGIBILITY_AND_PROVIDER_POLICY.md`, with no acceptance or execution status.
- **Exact action required:** Review and approve all third-party terms — Cloudflare,
  Stripe, Turnstile, Gemini, and custom-provider program rules.
- **Responsible party:** Owner and counsel, with provider confirmation.
- **Expertise or authorization:** Legal professional plus the provider acceptance itself.
- **Prerequisites:** P0-3.
- **Required evidence:** Reviewed and accepted terms per provider.
- **Completion criteria:** No provider is used on terms the owner has not reviewed.
- **Dependencies:** P0-3.
- **Handled locally:** No.

### P1-7 — Privacy vs Terms conflict on the billing path

- **Why it remains unresolved:** The Privacy draft describes Premium as planned or not
  active, while Terms describe implemented Stripe paths and source contains billing
  routes.
- **Exact action required:** Counsel reconciles both drafts to the approved posture.
- **Responsible party:** Counsel.
- **Expertise or authorization:** Legal professional.
- **Prerequisites:** P0-2, P1-6.
- **Required evidence:** Aligned drafts with no contradictory statement.
- **Completion criteria:** Both documents describe the same reality.
- **Dependencies:** P1-6.
- **Handled locally:** No.

### P1-8 — Terms use "future" language

- **Why it remains unresolved:** Terms describe subscription functionality as future rather
  than current.
- **Exact action required:** Counsel updates Terms to match the actual subscription
  status.
- **Responsible party:** Counsel.
- **Expertise or authorization:** Legal professional.
- **Prerequisites:** P0-2, P1-6.
- **Required evidence:** Terms updated to actual status.
- **Completion criteria:** No unapproved "future" claims remain.
- **Dependencies:** P1-6.
- **Handled locally:** No.

## 3. Qualified adult or operator actions

### P1-4 — Physical device testing never performed

- **Why it remains unresolved:** Only emulated Chromium was exercised. No evidence exists
  from physical iPhone Safari, Android Chrome, or desktop browsers.
- **Exact action required:** Execute `docs/PHYSICAL_DEVICE_TEST_PLAN.md` on real hardware.
- **Responsible party:** Operator or accessibility reviewer with physical devices in hand.
- **Expertise or authorization:** Physical devices plus someone able to operate VoiceOver
  and TalkBack.
- **Prerequisites:** None. A reachable build URL is required.
- **Required evidence:** Per-device signed results recording device, OS, browser, and
  version.
- **Completion criteria:** The matrix passes on every supported device, or every defect is
  filed and retested.
- **Dependencies:** Feeds P1-3 and P1-5.
- **Handled locally:** Only with real hardware. Emulator results do not satisfy this item.

### P1-3 / P1-5 — Accessibility evidence incomplete (PARTIAL)

- **Why P1-3 remains unresolved:** Contrast, target-size, and public-route DOM defects
  were fixed and tested, but screen-reader, reflow, text-spacing, and the
  authenticated-route matrix remain incomplete.
- **Why P1-5 remains unresolved:** `docs/archive/ACCESSIBILITY_22AA_FINAL_AUDIT.md` records 7/7
  public routes clean for landmarks, names, duplicate IDs, 44px targets, and overflow, but
  the authenticated, physical-device, and zoom/text-spacing audits remain.
- **Exact action required:** Complete the criterion-by-criterion WCAG 2.2 AA matrix across
  authenticated routes and assistive-technology states.
- **Responsible party:** Accessibility reviewer.
- **Expertise or authorization:** Competent accessibility auditor using real screen
  readers.
- **Prerequisites:** P1-4 for physical-device rows, and an authenticated test account for
  route coverage.
- **Required evidence:** Completed matrix with criterion, method, result, and defect
  references. No conformance claim may be made without full coverage.
- **Completion criteria:** Every applicable criterion has a recorded method and result.
- **Dependencies:** P1-4.
- **Handled locally:** Partial — DOM criteria yes, assistive-technology criteria no.

## 4. Third-party provider confirmations

P0-4 and P0-8 require provider confirmation, but the items below are provider-side
confirmations in their own right. Full question sets and non-fabrication rules are in
`docs/LEGAL_AND_PROVIDER_REVIEW_PACKAGE.md`.

- **P1-23 — Live AI provider verification.** Real Gemini key validity, model availability,
  quota, regional availability, and streaming behavior with authorized keys. All current
  AI Coach and Gemini evidence is mock-based, per
  `docs/archive/AI_COACH_LIFECYCLE_E2E_REPORT.md` and `docs/archive/FINAL_RELEASE_GATE_REPORT.md`.
  Requires an authorized environment with real credentials. Eligibility and disclosure
  gates must remain enforced — verification goes through the gates, never around them.
- **Cloudflare platform confirmation.** Worker, Pages, D1, and Durable Object availability
  on the current plan, plus support and terms posture.
- **Stripe account confirmation.** Live-mode capability, webhook endpoint configuration,
  and Billing Portal availability. Review only until P1-22 is authorized.
- **Turnstile confirmation.** Production hostname registration and key pairing. The
  declared production value is `vossan-ai.pages.dev`
  (`wrangler.worker.jsonc:205-210`) — confirm this is the intended live domain.

## 5. Production verification — authorized operator only

Detail and the full checklist are in `docs/PRODUCTION_VERIFICATION_CHECKLIST.md`. None of
these is executable locally.

| ID | What must be verified | Requires |
|---|---|---|
| P0-9 | Overall production runtime verification under authorization | Owner authorization, named operator, window, rollback contact |
| P1-2 | Production config, secret presence, Turnstile behavior | Authorized operator |
| P1-20 | Deployed bindings and runtime behavior | Authorized operator |
| P1-21 | Applied D1 migration state matches local migrations | Authorized operator |

Local declared configuration already passes, per `docs/PRODUCTION_DEPLOYMENT_READINESS.md`
— that validates the template, not the deployed runtime. Deployed behavior remains NOT
VERIFIED.

Note a documentation defect: `docs/PRODUCTION_VERIFICATION_PLAN.md:68` says the expected
schema version is 7, but 8 migrations exist (`migrations/0001_*.sql` through
`0008_billing_and_cloud_backups.sql`) and `docs/PRODUCTION_DEPLOYMENT_READINESS.md`
records 0001–0008. The operator must verify against 8. This is a doc inconsistency, not an
application change.

## 6. Live billing verification — authorized operator only

| ID | What must be verified | Requires |
|---|---|---|
| P1-22 | Live Stripe checkout and webhook behavior | Authorized operator |

A controlled non-production Stripe flow is the acceptance path where possible. No live-mode
charge may be made without explicit owner authorization and P0-7 terms in place.

## 7. Operational partials with an engineering-plus-owner share

These PARTIAL items have local engineering done but an external verification or approval
share that engineering alone cannot close.

- **P1-13 — Account deletion and retention.** Durable receipt, revocation, cleanup, and
  bounded tombstone/audit executors are implemented and unit-tested. Remaining: verify the
  deployed cleanup executor and have counsel approve the retention periods. The 90-day
  lifecycle and 365-day tombstone values are engineering defaults pending legal approval,
  as recorded in `docs/OPERATIONAL_RUNBOOK.md`. Requires P0-4 and P0-9.
- **P1-17 — Backup and restore.** Backup/restore integrity, ownership, and Premium
  isolation tests pass. Remaining: the restore-apply drill, operator diagnostics, and
  recovery targets. Requires deployment authority.

## 8. Recommended execution order

1. Owner supplies identity values (P0-1).
2. Owner decides monetization posture (P1-6).
3. Counsel reviews and approves ToS/Privacy and all regime positions (P0-2, P0-3, then
   P0-5, P0-6, P0-7, P0-8, P1-7, P1-8 as posture allows).
4. Owner assigns operational ownership: support, incident, outage, billing authority,
   access control, recovery targets (P1-11, P1-12, P1-15, P1-16, P1-18, P1-19).
5. Accessibility reviewer and operator run physical and screen-reader testing (P1-4, then
   P1-3, P1-5).
6. Authorized operator performs production and provider verification (P0-9, P1-2, P1-20,
   P1-21, P1-22, P1-23) and the recovery drill (P1-17, P1-19, P1-13).
7. Re-run the full release gate only once dated evidence exists for every item.

## Completion rule

Every action above must return dated evidence and a named owner. Documentation alone does
not resolve a blocker. The verdict remains **NOT READY** until all mandatory blockers are
RESOLVED.
