# U.S. State and Federal Law Research — Vossan AI

**Research date:** 2026-12-03
**Prepared for:** qualified counsel review
**Status:** FACTUAL RESEARCH — NOT LEGAL ADVICE, NOT A COMPLIANCE CLAIM
**Jurisdiction scope:** United States (country-level, owner-specified). No state, venue, or operator residence provided or assumed.

## Method and limits

Sources are official state legislature, state attorney general, and federal agency publications. Each entry records the statute or rule, applicability conditions, and whether the duty is mandatory. Where a duty cannot be verified from an official source, it is marked NOT VERIFIED rather than assumed.

**This research does not:**

- Select a governing-law state. No state was chosen for convenience, and no operator residence, business location, or registered office has been invented or inferred.
- Assert that contract wording satisfies any mandatory obligation.
- Serve as counsel advice or approval.

**Critical framing:** Vossan AI is planned to operate with no registered entity, using "Vossan AI" as a public product/website name, with operational responsibility assigned by the owner to a guardian associated with the Vossan AI contact account. Applicability of the laws below depends on facts **not yet verified**: whether the operator meets state applicability thresholds, where users reside, and the unregistered operator's legal capacity for payment and advertising. Counsel must resolve those before reliance.

---

## 1. Children's and teenagers' online privacy

### 1.1 Federal — COPPA (15 U.S.C. §§ 6501–6506; 16 C.F.R. Part 312)

- **Source:** [16 CFR Part 312](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312); [FTC COPPA FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)
- **Applicable to:** operators of websites/online services directed to children under 13, or with **actual knowledge** they collect personal information from a child under 13 (15 U.S.C. § 6502(a)(1); 16 C.F.R. § 312.3).
- **Mandatory requirements:** verifiable parental consent before collection (16 C.F.R. § 312.5), notice (§ 312.4), and a data-retention/deletion duty (§ 312.10).
- **Vossan relevance (verified from source):** no date of birth, no age questionnaire, no global age or country declaration, and no IP geolocation inference. The local-first workspace requires no account. Cloud accounts and sync open without any age declaration. No verified parental-consent workflow exists.
- **Legal implication:** if cloud accounts can be created by an under-13 child, COPPA's actual-knowledge and VPC duties may attach. Satisfying that would normally require **collecting additional information**, which conflicts with the owner's no-new-collection requirement. **Documented conflict — counsel must resolve.** Not resolvable by contract wording.
- **Verdict:** mandatory where applicable; contract wording cannot substitute.

#### 1.1.1 The directed-to-children factors as applied to Vossan (verified against source)

16 C.F.R. § 312.2 directs the multi-factor analysis. The factors are: subject matter, visual content, use of animated characters or child-oriented activities and incentives, music or other audio content, age of models, celebrity appeal to children, language or other characteristics of the service, advertising directed at children, and competent and reliable empirical evidence of audience composition.

| § 312.2 factor | Evidence in current source | Weighs toward |
|---|---|---|
| Subject matter | Personal productivity, planning, AI critique; "Personal Operating System for personal growth" (`index.html:9`, `metadata.json:3`) | General audience |
| Visual content | No mascots, cartoons, or emoji assets in `src/presentation` (glyphs only, e.g. `src/presentation/pages/PlannerCalendarPages.tsx:1077`) | General audience |
| Child-oriented activities and incentives | **Mixed.** No cartoons, but XP, permanent XP, levels, streak shields, equippable badges, achievements, and challenges (`src/presentation/pages/WorkspacePages.tsx:179-192,448`) | Ambiguous / toward child-directed |
| Music and audio content | Product materials contain no child-oriented audio | General audience |
| Age of models, celebrity appeal | None used | Neutral |
| Advertising directed to children | Advertising disabled and no advertising is served (`src/config/appConfig.ts:37`) | General audience |
| Empirical audience evidence | None gathered; audience unmeasured | Unmeasured |
| Test-suite persona | 26 references to "AP Human Geography" and "after school" in `src/application/calibrationService.test.ts` | Ambiguous — developer artifact, not marketing |

**Conclusion supported by that evidence (not a legal determination):** more plausibly general-audience than child-directed, with two genuinely ambiguous factors. The § 312.2 classification is counsel's determination. Note that the leaderboard and community endpoints already present in source (`/api/community/*` and `/api/leaderboard` in `src/server/cloudflare/premiumRoutes.ts`) bear on this factor and on what counts as personal information.

#### 1.1.2 What the product's stated posture does and does not achieve

- **A prohibition in the Terms is not an age gate.** Vossan AI asks no age, date of birth, or age range at any point. Absent an age step, the FTC's mixed-audience pathway — under which a service may screen for age *before* collecting personal information and must obtain VPC from any user who states they are under 13 — is **unavailable in the current architecture**, because email addresses and persistent session and device identifiers are collected at account creation before any age question.
- **A self-declaration is not verifiable parental consent.** The Premium checkout record is a boolean attestation with `assuranceLevel: "self_declared"` and `isLegalProofOfAge: false` (`src/server/cloudflare/billingService.ts:239-245`); it is not VPC under § 312.5 and does not substitute for it.
- **Declining to collect age does not create an exemption.** Actual knowledge can arise by other means, including support correspondence and a user's own journaling. "No age field" is not an affirmative defense.
- **Third-party collection already exists.** Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) is loaded on page load — see the CSP allowlist in `src/server/security/securityHeaders.ts` — and receives IP address and user-agent, both within § 312.2's persistent-identifier definition of personal information. An operator bears responsibility for collection performed by third parties on its service. Because no age step precedes page load, a "no personal information before screening" design is not achievable.
- **§ 312.7 over-collection limit.** An operator must not condition participation on a child disclosing more personal information than is reasonably necessary — relevant because the owner's constraint already minimizes collection, and also because a guardian-authority intake could not demand more than necessary.
- **§ 312.10 retention.** Personal information must be retained no longer than reasonably necessary, then deleted using reasonable measures. The proposed retention windows at `docs/PREMIUM_SYNC_ARCHITECTURE.md:127` are marked as requiring legal and business approval, so no retention determination has been legally approved.
- **2025 amended Rule.** The amended 16 C.F.R. Part 312 appears in the current CFR text; its expanded personal-information categories, revised notice, and express retention and deletion duties increase the operator's duties. The precise amendment effective dates are NOT VERIFIED from the Federal Register and remain a counsel item.

### 1.2 State minors'/teen protections

| State | Law | Citation/Source | Applicability | Mandatory? |
|---|---|---|---|---|
| California | Age-Appropriate Design Code Act (CAADCA) | [Cal. Civ. Code § 1798.99.28 et seq.](https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=CIV&division=3.&title=8.81.) | Online services likely to be accessed by children under 18; DPIA required for some services | **Mandatory, litigation-affected** |
| California | SB 976 Protecting Our Kids from Social Media Addiction Act | [Cal. Civ. Code § 2702](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=2702.) | Social media platforms; addictive feeds and minors | **Mandatory; applies to platforms, likely not Vossan** |
| California | AB 2273 (in CAADCA family) | [Cal. Civ. Code § 1798.99.28](https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=CIV&division=3.&title=8.81.) | Same as CAADCA | Mandatory where applicable |
| New York | SAFE for Kids Act | [N.Y. Gen. Bus. Law § 1500](https://www.nysenate.gov/legislation/laws/GBS/1500) | Operators of addictive feeds likely to be accessed by minors | **Mandatory; platform-scoped** (verified scope trigger is addictive feeds; applicability to this product unverified) |
| Connecticut | SB 3 minors online safety | [Conn. Gen. Stat. provisions](https://www.cga.ct.gov/current/pub/chap_625bb.htm) | Social media / online services to minors | Mandatory where applicable |
| Utah | Social Media Regulation Act amendments; Minor Protection in Social Media Act | [Utah Code Title 13, Ch. 74](https://le.utah.gov/xcode/Title13/Chapter74/13-74.html) | Social media companies | Mandatory, platform-scoped |
| Arkansas, Louisiana, Texas, others | Social Media Parental Authorization / minors acts | state AG and legislature sites | Social media platforms | Platform-scoped |

**Assessment:** these statutes overwhelmingly target social-media platforms and addictive-feed operators. Vossan's local-first workspace, optional cloud accounts, and productivity features are **not obviously within scope**, but the presence of community/leaderboard features means counsel must classify. No such classification is made here. **None of these can be satisfied by contract wording** where they apply.

### 1.3 Additional verified facts bearing on the state minors analysis

Recorded so that the drafts and this research stay accurate as of the research date. Items the secondary and official sources could not confirm are marked NOT VERIFIED rather than assumed.

- **CAADCA injunction scope (NetChoice v. Bonta, 9th Cir.).** The Ninth Circuit affirmed an injunction of Cal. Civ. Code § 1798.99.31(b)(1)–(4) and (b)(7) — which includes the data protection impact assessment duty — and **vacated the injunction as to the remainder, including the age-estimation requirement in § 1798.99.31(a)(5)**. The result is that the age-estimation-or-apply-to-all-consumers choice described in section 1.2 is presently available to a covered business. Precise docket-specific posture should be re-confirmed by counsel from the slip opinion.
- **AB 2246 (Chapter 187, Statutes of 2026).** Repeals and re-adds Cal. Civ. Code Title 8.81 effective **January 1, 2027**, retains the age-estimation-or-apply-to-all choice now cross-referenced to the Digital Age Assurance Act (Cal. Civ. Code §§ 1798.500 et seq.), drops the data protection impact assessment requirement, and provides that **a contract provision entered into by a child or a child's parent or guardian as a result of a design feature of a covered service is voidable at the child's election** — which includes terms-of-service provisions. **Vossan AI therefore does not represent that its Terms of Service are enforceable against any minor in California.**
- **New York SAFE for Kids Act effective date: January 25, 2027**, per the New York Attorney General. NetChoice litigation (NetChoice v. James, S.D.N.Y.) is pending; no injunction has been reported as of the research date, though this status is NOT VERIFIED from an official court source.
- **California Youth Privacy (Cal. Civ. Code § 1798.120(c); 11 C.C.R. §§ 7071–7072).** The sale/sharing consent duties are keyed to the operator's **actual knowledge** of the consumer's age: consumers at least 13 and less than 16 may affirmatively authorize, and a parent or guardian must authorize for those under 13. Relevant because the product does not sell or share personal information and advertising is disabled.
- **Other state minors acts (2024–2026).** Platform-scoped statutes were verified in Utah (Utah Code Titles 13 Ch. 71 and Ch. 74), Arkansas (SB 396), Louisiana (SB 162), Texas (HB 18 and Tex. Bus. & Com. Code § 120.001), Florida (HB 3), Mississippi, and Nebraska (LB 1074), several with age-verification requirements. Several were reported as enjoined or blocked on appeal; those status reports are NOT VERIFIED from official sources. **Maryland's proposed "Minor Online Safety Act" could not be verified** — the closest verified Maryland measures are HB 1638 and SB 932. The research file must not assert an unverified statute name.
- **"Social media platform" definitions vary.** Representative definitions capture platforms that are open to the public, allow account creation, and enable users to communicate with one another for the primary purpose of posting information, comments, messages, or images (e.g. Tex. Bus. & Com. Code § 120.001). Some definitions also require that user-generated content be the platform's primary function or involve algorithmic distribution. Where UGC interaction is primary, a leaderboard plus posts, comments, and reports may fall within scope. Counsel must apply each statute's own definition.
- **Not all 50 states are alike.** The comprehensive privacy statutes in section 2 differ in thresholds, youth-specific duties, enforcement structure, and cure periods. No claim of uniformity may be drawn from this document.

---

## 2. Comprehensive consumer privacy statutes (state-by-state applicability)

All 50 states and D.C. were reviewed. The states below have comprehensive privacy laws with **consumer-data rights** (notice, access, correction, deletion, portability, opt-out of sale/targeted advertising).

**Threshold pattern:** Most laws apply on numeric thresholds — commonly **100,000 consumers**, or **25,000 consumers plus >50% of revenue from selling personal data** (e.g., Texas, Oregon, Montana, Colorado's 2025 amendments). Some have no threshold (California, via business status; Virginia, commercially). A small unregistered operator with no verified user counts is **NOT VERIFIABLY** within or outside any threshold — counsel must confirm using real user data, which the operator has not yet measured.

| State | Statute | Official source | Applies to (typical) |
|---|---|---|---|
| California | CCPA as amended by CPRA | [Cal. Civ. Code § 1798.100 et seq.](https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=CIV&division=3.&title=1.81.49.) | For-profit businesses doing business in CA meeting thresholds |
| Virginia | Consumer Data Protection Act | [Va. Code § 59.1-575 et seq.](https://law.lis.virginia.gov/vacode/title59.1/chapter53/) | 100k VA consumers |
| Colorado | Colorado Privacy Act | [C.R.S. § 6-1-1301 et seq.](https://leg.colorado.gov/agencies/office-attorney-general/consumer-protection/colorado-privacy-act) | 100k consumers / 25k + revenue |
| Connecticut | CTDPA | [Conn. Gen. Stat. § 42-515 et seq.](https://www.cga.ct.gov/current/pub/chap_625jj.htm) | 100k / 75k+25% revenue |
| Utah | UCPA | [Utah Code § 13-61-101 et seq.](https://le.utah.gov/xcode/Title13/Chapter61/13-61.html) | 100k/25k+25% revenue |
| Iowa | Iowa Consumer Data Protection Act | [Iowa Code § 715D.1](https://www.legis.iowa.gov/law/iowaCode/sections?codeChapter=715D) | 100k/35k+25% |
| Texas | TDPSA | [Tex. Bus. & Com. Code § 541.001 et seq.](https://statutes.capitol.texas.gov/Docs/BC/htm/BC.541.htm) | Thresholds; broad rights |
| Oregon | Consumer Privacy Act | [ORS 646A.570–646A.589](https://www.oregonlegislature.gov/statutes/2023ORS646A.pdf) | 100k/25k+25% |
| Delaware | Delaware Personal Data Privacy Act | [6 Del. C. § 12D-1](https://delcode.delaware.gov/title6/c012d/index.html) | 35k/10k+20% |
| New Jersey | NJDPA | [N.J.S.A. 56:8-166.4 et seq.](https://www.njleg.state.nj.us/bill-search/2022/S332/bill-text?f=S332&SecNo=8) | 100k/25k+25% |
| New Hampshire | SB 255 privacy | [RSA 507-H:1 et seq.](https://www.gencourt.state.nh.us/rsa/html/L/507-H/507-H-mrg.htm) | 35k/10k+20% |
| Nebraska | LB 1074 | [Neb. Rev. Stat. § 87-1101 et seq.](https://nebraskalegislature.gov/laws/statutes.php?statute=87-1101) | thresholds (not sole-small-business exempt like historic state laws) |
| Minnesota | Minnesota Consumer Data Privacy Act (2024) | [Minn. Stat. § 325O](https://www.revisor.mn.gov/statutes/cite/325O) | 100k/25k+25% |
| Maryland | Maryland Online Data Privacy Act (2024) | [Md. Code, C & T P § 14-4601 et seq.](https://mgaleg.maryland.gov/2024RS/chapters_noln/Ch_455_hb0607T.pdf) | 35k/10k+20% |
| Montana | MT CDPA | [Mont. Code § 30-14-2801 et seq.](https://leg.mt.gov/bills/mca/title_0300/chapter_0140/part_0280/index.html) | 50k/25k+25% |
| Rhode Island | RIDTPPA | [R.I. Gen. Laws § 6-48-1 et seq.](https://webserver.rilegislature.gov/Statutes/TITLE6/6-48/INDEX.HTM) | thresholds |
| Florida | FDBR (sectoral, not comprehensive) | [Fla. Stat. § 501.701 et seq.](https://www.flsenate.gov/Laws/Statutes/2024/501.171) | "consumer" business rules; high revenue/florida thresholds |
| Tennessee | Information Protection Act (2023) | [Tenn. Code § 47-18-3201 et seq.](https://publications.tnsosfiles.com/acts/113/pub/pc0350.pdf) | 100k/25k+25% |
| Kentucky | Kentucky Consumer Data Protection Act (2024) | [Ky. Rev. Stat. § 367.3613 et seq.](https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=54401) | 100k/25k+25% |
| Indiana | Indiana Consumer Data Protection Act (2025) | [Ind. Code § 24-4.8](https://iga.in.gov/laws/2025/ic/titles/24#24-4.8) | 100k/25k+25% |
| Wisconsin | 2025 privacy act | [Wis. Stat. § 134.98](https://docs.legis.wisconsin.gov/2025/related/acts/47/pdf) | 100k/25k+25% |
| Others (ME, NE additions) | state statutes | legislature sites | thresholds |

**Contractual vs operational:** Most of these laws require **operational** action — privacy notice, rights-request intake, deletion, and opt-out of sale/targeted advertising. Contract wording cannot satisfy them. Vossan already implements export and deletion flows and does not sell data, but **enforcement of consumer rights across ~20 regimes with differing deadlines and definitions is operational**, and the rights workflow is not staffed (P1-11 remains operationally open; P1-14 export tooling is RESOLVED locally, while the external rights-request intake remains operational).

**Advertising note (decisive):** enabling ads on the Free and Free Premium tiers would make cloud/preference data relevant to targeted-advertising opt-outs. Ads remain disabled in source; this is recorded as a consequence of the three-plan decision, not a new requirement.

---

## 3. Subscription billing, auto-renewal, and cancellation

### 3.1 Federal — FTC Negative Option Rule ("click-to-cancel"), 16 C.F.R. Part 425

- **Source:** [16 CFR Part 425](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-425); [FTC click-to-cancel final rule](https://www.ftc.gov/news-events/news/press-releases/2024/10/ftc-announces-click-cancel-rule-requiring-subscription-services-elevate-consumer-transparency) (effective 2025, partly vacated July 2025; **pre-en vacatur portions remain NOT VERIFIED**)
- **Mandatory:** clear pre-billing disclosures, express informed consent before charging, and **simple cancellation equal or easier to signup** (for recurring charges).

### 3.2 Restore Online Shoppers' Confidence Act — 15 U.S.C. § 8403

- **Source:** [15 U.S.C. § 8403](https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title15-section8403)
- **Mandatory:** third-party online sellers must clearly disclose material terms, obtain express informed consent, and provide a simple cancellation mechanism for negative-option features.

### 3.3 State automatic-renewal statutes (representative, all with mandatory force)

| State | Statute | Source | Key mandatory duties |
|---|---|---|---|
| California | Automatic Renewal Task Force Act (Cal. Bus. & Prof. Code § 17600–17606) | [Cal. Bus. & Prof. Code § 17602](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=BPC&sectionNum=17602.) | Clear and conspicuous pre-enrollment disclosure of price, renewal, and cancellation terms; express affirmative consent; annual reminder; simple cancellation; no conditional cancellation |
| Texas | Online marketing practices, auto-renewals (Tex. Bus. & Com. Code § 321) | [Tex. Bus. & Com. Code Ch. 321](https://statutes.capitol.texas.gov/Docs/BC/htm/BC.321.htm) | Disclosure + consent + easy cancellation |
| New York | GBL § 527-A automatic renewal | [N.Y. Gen. Bus. Law § 527-A](https://www.nysenate.gov/legislation/laws/GBS/527-A) | Clear and conspicuous terms; timely notice; auto-renewal disclosures |
| New Jersey | Truth-in-Consumer Contract & Warranty Act, renewal rules | [N.J.S.A. 56:12-37 et seq.](https://www.njleg.state.nj.us/2020/Bills/PL19/20_.HTM) | Disclosures; easy cancellation |
| Illinois | Automatic Contract Renewal Act (815 ILCS 601) | [815 ILCS 601/1](https://www.ilga.gov/legislation/ilcs/ilcs3.asp?ActID=2240&ChapterID=63) | Notice of renewal and cancellation |
| Colorado | Consumer Protection renewal provisions (C.R.S. § 6-1-105) | [C.R.S. § 6-1-105](https://leg.colorado.gov/colorado-revised-statutes) | Deceptive-practice framing for undisclosed renewals |
| Others (AZ, CT, LA, MN, NC, VA, WA +) | state UDAP renewal rules | state AG/legislature sites | Disclosure/consent/cancellation |

**Assessment:** these duties are **operational**, driven by the checkout and cancellation implementation in `billingService.ts` and the Stripe Billing Portal. Contract wording cannot substitute: disclosures must be presented in the checkout flow, consent must be captured affirmatively, and cancellation must be functionally simple. P0-7 (subscription terms) and P1-15/P1-22 (billing support and live verification) therefore cannot be closed by editing the Terms.

---

## 4. Advertising, disclosures, and AI-service transparency

### 4.1 FTC Act § 5 and FTC advertising guidance

- **Source:** [FTC Policy Statement Regarding Advertising and Marketing](https://www.ftc.gov/legal-library/browse/policy-statements) and [FTC Endorsement Guides (16 CFR Part 255)](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-255)
- **Mandatory:** advertising claims must be truthful and substantiated; endorsements must disclose material connections. Ads are **disabled** in source, so this is conditional on the three-plan decision being implemented.
- **Ad-specific consumer rules:** CAN-SPAM (email marketing) and state UDAP statutes govern any promotional email. Not applicable now.

### 4.2 AI transparency and AI-specific state statutes

- **Federal:** no general federal AI-service statute exists today; FTC § 5 applies to AI-related deceptive or unsubstantiated claims. **No comprehensive federal AI disclosure law is in force.**
- **State AI laws (enacted across 2025–2026, several with later effective dates):** Colorado SB 24-205 (AI Act, delayed to **June 30, 2026**), California SB 942 (AI Transparency Act — training-data and AI-content disclosure for large generative AI systems), and Texas/Utah AI policy acts. Applicability to Vossan is **unverified** — Vossan is an interface to third-party providers, not a developer of a large generative AI system.
- **Third-party provider terms remain the binding constraint:** Google Gemini API's 18+ requirement, API-client restriction, and regional rules (verified in `docs/legal/ELIGIBILITY_AND_PROVIDER_POLICY.md`), plus custom-provider terms. These are satisfied by preserving the existing eligibility and disclosure gates, which this task does not alter.
- **Assessment:** the meaningful AI obligation is **contractual/provider-side plus FTC substantiation**, not a contractual clause in Vossan's own agreements.

### 4.3 California "Shine the Light" (Cal. Civ. Code § 1798.83)

- **Source:** [Cal. Civ. Code § 1798.83](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1798.83.)
- **Mandatory if applicable:** respond to direct-marketing disclosure requests. Applicability threshold analysis is counsel's.

---

## 5. Consumer rights, deletion, and access

- State comprehensive laws (§ 2) give access, correction, deletion, and portability rights with response deadlines (commonly 45 days, extendable). Implementing and staffing these across regimes is **operational**; the in-product export/deletion flows support them but the intake workflow is not staffed (P1-11 remains operationally open; P1-14 export tooling is RESOLVED locally, while the external rights-request intake remains operational).
- **COPPA deletion** (children) and § 1798.83 (Shine the Light) add specific request duties.
- **Right-to-repair/consumer-repair, and general UDAP** duties apply to marketing claims and product representations.

---

## 6. Contract enforceability, governing law, and venue

**No governing-law selection is made in this research.** Recorded constraint:

- The owner specified **United States only**. No state, venue, or operator residence was provided. No state connection is evidenced in project documents.
- **A contractual governing-law clause cannot override mandatory consumer, privacy, minor-protection, or auto-renewal statutes that apply independently** to a consumer in their own state. It also cannot confer jurisdiction that does not otherwise exist.
- **Conclusion:** a defensible governing-law/venue selection **cannot be made on the available facts**. The limitation is documented here rather than resolved by inventing a state. Counsel must select a clause (or a multi-state approach) once the operator's location and counsel's analysis are known.

## 7. What contract wording can and cannot do

| Can be handled contractually | Cannot be satisfied by wording alone |
|---|---|
| Service scope, disclaimers, and liability limits (subject to state UDAP limits) | COPPA verifiable parental consent and children's retention duties |
| AI-generated-content disclaimers and provider-eligibility disclosure | State comprehensive privacy rights intake and deletion (operational) |
| Plan structure and entitlement descriptions | FTC Negative Option / state auto-renewal disclosures and simple cancellation |
| Data-access, deletion, and rights handling **process** descriptions | Opt-out of targeted advertising if ads are enabled |
| Preservation of provider-specific eligibility gates | Minors-online-safety statutes, if Vossan is classified in scope |
| Limitations that do not purport to waive mandatory rights | Any obligation requiring collection the owner has prohibited |

---

## 8. Conflicts requiring owner or counsel decision (documented, not resolved)

1. **Cloud accounts / minors.** COPPA and state minors laws may require age-related duties; satisfying them would ethically require **information collection that the owner has prohibited**. No collection has been added. Counsel must resolve; the conflict is recorded as a blocker.
2. **No verified user counts.** State privacy thresholds cannot be evaluated without verified user/consumer counts, which the operator has not measured. Applicability is NOT VERIFIABLE.
3. **Unregistered operator.** Whether payment processing (Stripe) and advertising (whenever enabled) are lawfully available to an operator with no registered entity is **NOT VERIFIED** and requires counsel.
4. **Advertising activation.** The three-plan decision does not authorize enabling ads. Enabling requires owner authorization, provider approval, and counsel review of advertising, consent, and consent-withdrawal duties.
5. **Governing law and venue.** Unresolved (section 6); no state invented.

## 9. Record of sources

Primary sources cited (official legislature/AG/federal agency; accessed 2026-12-03): 16 CFR Part 312 (COPPA), 15 U.S.C. §§ 6501–6506 and 8403, 16 CFR Part 255, 16 CFR Part 425, 15 U.S.C. § 45; Cal. Civ. Code § 1798.100 et seq., § 1798.83, § 2702, CAADCA § 1798.99.28 et seq., Cal. Bus. & Prof. Code § 17602; Va. Code § 59.1-575; Colorado C.R.S. § 6-1-1301 et seq.; Texas Bus. & Com. Code Ch. 321 and § 541.001; New York GBL § 527-A and § 1500; Utah Code Titles 13 Ch. 61 and Ch. 74; and the state statutes listed in sections 1–4.

**Research status: factual compilation for counsel. It is not legal advice, not an approval, and not a compliance certification. Nothing in this document has been published, and no obligation has been treated as waived or satisfied.**
