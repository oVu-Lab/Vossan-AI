# Terms of Service

> **DRAFT — LEGAL REVIEW REQUIRED.** This draft describes the intended product model. It is not legal advice, is not approved by counsel, and must not be published until counsel completes review and all open items below are resolved. This revision records owner-provided decisions and factual U.S. legal research dated 2026-12-03; it does **not** assert legal compliance or approval.

**Effective date of this revision:** December 3, 2026 (owner-provided; not evidence that legal review or approval has occurred)  
**Provider / operator identity:** **No registered company.** Vossan AI is a public-facing product and website name only. No legal entity, LLC, corporation, registered business name, registered address, or business registration number exists or may be asserted. Operational responsibility is assigned by the owner to the guardian associated with the Vossan AI contact account below (an owner-provided responsibility assignment; the guardian's identity is not published and independent legal authority is not claimed).  
**Contact:** `vossan.contact@gmail.com`  
**Governing law / venue:** **OPEN — not selected.** The owner has specified the United States as the intended country-level jurisdiction and has provided no state, venue, or operator residence. No state has been assumed. See section 11.

## 1. Service scope and feature-level eligibility

Vossan AI is an independent AI-powered interface and local-first productivity workspace. Vossan AI is not an AI model provider and is not Google, Gemini, or an official partner of any AI provider. Features may include local workspace tools, optional cloud sync, leaderboard, community, and optional third-party AI provider integrations using user-provided credentials or supported server configurations. The service is provided on an as-available basis; uptime, availability, and data durability commitments are not made unless a separate written agreement says otherwise.

Vossan AI does not require a global country, region, or age-band declaration to use its local-first workspace. Eligibility information is requested only where a specific feature genuinely requires it. Vossan AI does not collect dates of birth or any age value, and does not infer your legal jurisdiction from your IP address. Optional cloud accounts, sync, backup, and account deletion retain authentication, isolation, encryption, export, and deletion protections without a global age or region gate. **Stating that Vossan AI collects no age or jurisdiction information is not a statement that it collects no personal information at all:** account, session, device, and structured sync metadata are processed as described in the [Privacy Policy](./PRIVACY_POLICY_DRAFT.md). Section 1.1 addresses children and minors, and section 1.2 records the obligations this document does not claim to resolve. See [Eligibility & Provider Policy](./ELIGIBILITY_AND_PROVIDER_POLICY.md).

### 1.1 Children, minors, and teen users

**How the § 312.2 factors actually weigh.** On the factors the FTC enumerates in 16 C.F.R. § 312.2, most point away from a child-directed service: the subject matter is personal productivity, planning, and structured AI critique; the public marketing copy names no child or teenage audience (`index.html:6-14`, `metadata.json:3`); the interface uses no animated characters or mascots and contains no emoji or cartoon assets (`src/presentation` uses plain glyphs only); no children appear in product materials; no child celebrities, child-oriented music, or other child-directed audio is used; and no advertising of any kind is served, so there is no child-directed advertising (`src/config/appConfig.ts:37`); the operator has gathered no competent and reliable empirical evidence of actual audience composition, so that factor is unmeasured.

**Two factors cut the other way, and are disclosed rather than omitted.** The workspace does use game mechanics — XP, permanent XP, levels, streak shields, equippable badges, an achievement catalog, and challenges — which can be characterized as child-oriented activities and incentives (`src/presentation/pages/WorkspacePages.tsx:179-192,448`). And the product's own test suite models a teenage student persona, with 26 references to "AP Human Geography" and "after school" in `src/application/calibrationService.test.ts`. That fixture is a developer artifact rather than published marketing, but it is evidence about intended use cases and is therefore recorded here instead of being left out.

**The service is not directed to children.** Vossan AI is designed, marketed, and operated for a general audience and does not knowingly collect personal information from children under 13. On the balance of the factors above — adult-oriented subject matter and copy, no child-directed visuals, and no child-directed advertising, against the presence of game mechanics and a student test persona — the service is more plausibly general-audience than child-directed. **That is a factual description of the product with its ambiguous factors disclosed, not a legal determination.** Classification under 16 C.F.R. § 312.2 is counsel's call; actual audience composition is unmeasured, and Vossan AI has not gathered competent and reliable empirical evidence about it; the surrounding features — public profiles, posts, and comments served by `/api/community/*` and `/api/leaderboard` — may affect how the FTC or a court would characterize the service. See `docs/legal/US_STATE_LAW_RESEARCH.md` sections 1.1 and 1.2.

**Users under 13.** Users under 13 may not create a Vossan AI cloud account or use the leaderboard or community features. Those are the only Vossan AI features that involve account registration, persistent server-side identifiers, or publicly visible user information; the local-first workspace requires no account and sends no workspace data to Vossan AI. Use by a child under 13 is permitted only where a parent or guardian has given consent that is legally valid in that child's jurisdiction **and** Vossan AI has implemented a verifiable parental consent mechanism for the purpose. **As of this revision Vossan AI has implemented no verifiable parental consent mechanism**, and the owner has directed that Vossan AI not collect the information such a mechanism would require. Under-13 use of the account, sync, leaderboard, and community features is therefore not available on terms the operator can presently demonstrate to be lawful.

**A prohibition in these Terms is not an age check.** Vossan AI asks no age, date of birth, or age-range question at account creation or at any other point, and does not infer age from an IP address, device signal, or analytics. A self-declared age gate is not a substitute for verifiable parental consent, and a contractual prohibition does not by itself end COPPA obligations once they attach.

**When Vossan AI becomes aware that child-protection duties apply.** If Vossan AI obtains actual knowledge that a cloud account holder is under 13, Vossan AI will, through the contact in section 12: stop further collection from that account; disable access to the account, sync, leaderboard, and community features; delete the account and the personal information collected through it, including sync envelopes, structural sync metadata, leaderboard records, and community posts and comments, subject to the platform backup limits described in the Privacy Policy and [Data Retention & Deletion](./DATA_RETENTION_AND_DELETION.md); and honor a parent's or guardian's request to review that child's personal information, refuse its further use or maintenance, or delete it (16 C.F.R. §§ 312.4–312.6, § 312.10). Vossan AI does not condition participation in any activity on a child providing more personal information than is reasonably necessary to take part in it (16 C.F.R. § 312.7).

**Status of that commitment: operational, and not yet verified.** The request intake, guardian-authority handling, delayed-purge execution, and support staffing required to carry it out are incomplete or unverified in the deployed environment (P1-11 and P1-13 in `docs/RELEASE_BLOCKER_REGISTER.md`). This paragraph states intended handling; it is not evidence that the handling exists, and it does not resolve P0-5.

**Teen users and mandatory state protections for under-18s.** Several states define "child" more broadly than COPPA does. California's age-appropriate design regime, Cal. Civ. Code § 1798.99.28 et seq., reaches a service "likely to be accessed by children" and defines "child" as an individual under 18 (Cal. Civ. Code § 1798.99.30). **That trigger does not depend on Vossan AI knowing any individual user's age**, so declining to collect age information does not avoid it. Separately, the California Youth Privacy rules key the sale/sharing consent duties to the business's *actual knowledge* of age — consumers at least 13 and less than 16 may affirmatively authorize, and for those under 13 the parent or guardian must (Cal. Civ. Code § 1798.120(c); 11 C.C.R. §§ 7071–7072). Vossan AI does not sell or share personal information, and because live advertising is disabled no targeted advertising or profiling for advertising occurs; if advertising is ever enabled, those duties and the equivalent youth provisions of other state privacy laws would attach for affected users. These are the operator's own duties and are not discharged by a user's or guardian's agreement to anything in these Terms.

Where an age-appropriate design regime applies, it offers a covered business a choice between estimating the age of child users and applying the privacy and data protections afforded to children to **all** consumers (Cal. Civ. Code § 1798.99.31(a)(5)). Because the owner has prohibited age collection, **Vossan AI's stated posture is the second option: minor-directed protections are applied to every user rather than determined user by user.** This posture is the only one available to Vossan AI without new collection, and it is stated here as an intention for counsel to validate, not as a completed implementation. Assembly Bill 2246 (Chapter 187, Statutes of 2026) repeals and re-adds that title effective January 1, 2027; it retains the same age-estimation-or-apply-to-all choice, now cross-referenced to the Digital Age Assurance Act (Cal. Civ. Code §§ 1798.500 et seq.), and adds that **a contract provision entered into by a child or a child's parent or guardian as a result of a design feature of a covered service is voidable at the child's election** — which includes the provisions of a terms-of-service agreement. Vossan AI therefore does not represent that this document is enforceable against a minor in California, and whether its design features fall within that title is a legal question counsel must decide. No such determination has been made, and Vossan AI makes no representation that these Terms satisfy any age-appropriate design statute.

Nothing in these Terms waives, limits, or conditions any statutory right of a minor, a parent, or a guardian, including any right to review or delete personal information, and nothing transfers Vossan AI's legal obligations to a user or guardian. Where a parent or guardian acts for a minor, Vossan AI does not treat an unverified assertion of being a parent or guardian as proof of legal authority to act, and may require evidence of that authority permitted by law. Because Vossan AI does not collect guardian identity, a request that cannot be handled without collecting it is recorded as a conflict below rather than resolved by assumption.

### 1.2 Conflicts these Terms cannot resolve

These are recorded as unresolved conflicts, not as compliance statements. None is closed by the wording above, and each remains tracked under P0-5.

| Conflict | Why contract wording is insufficient |
|---|---|
| Verifiable parental consent (16 C.F.R. § 312.5) requires a consent mechanism and parental identity evidence that the owner has prohibited collecting. | VPC is an operational method; no clause can supply it. |
| The "mixed audience" age-screening pathway (16 C.F.R. § 312.2) is available only where **no** personal information is collected from any visitor before age information is collected. | Vossan AI collects an email address and persistent session and device identifiers at account creation with no preceding age step, so this pathway is presently unavailable. |
| Actual knowledge under COPPA can arise without an age field — from support correspondence, or from a user's own writing in reflections, journal entries, or AI Coach messages. | Declining to ask for age does not prevent actual knowledge from arising and creates no exemption. |
| Whether Vossan AI is "likely to be accessed by children" depends on audience composition and on platform features that exist in source: public profiles, user posts, comments, and reports served by `/api/community/*` and `/api/leaderboard` (`src/server/cloudflare/premiumRoutes.ts`). | Classification is a legal and evidentiary determination; none has been made. |
| Google Gemini API Additional Terms restrict API clients directed toward or likely to be accessed by individuals under 18, while Vossan AI applies no platform age gate and keeps Gemini available behind a per-provider 18+ confirmation. | The restriction belongs to the provider's own terms and cannot be lifted by Vossan AI's Terms; the owner's no-collection constraint leaves the tension unresolved (section 5). |
| The Premium checkout age-of-majority declaration is a self-declaration stored as a boolean attestation (`src/server/cloudflare/billingService.ts:239-245`), not proof of age, and contract capacity rules for minors are set by state law. | A stored self-declaration neither establishes capacity nor displaces the state rules that govern a minor's ability to contract. |

## 2. Plans

The owner has recorded the following intended three-plan structure (owner decision, December 3, 2026):

- **Free —** free plan with advertising.
- **Free Premium —** free plan with advertising.
- **Premium —** paid plan without advertising.

No entitlement difference between Free and Free Premium is authorized or described here, and none may be asserted without an owner decision and counsel approval.

**Current status of this structure — no advertisements are served.** Advertising is enabled in the current build only as a disabled-by-configuration fail-closed integration (`APP_CONFIG.ads.enabled = true`, publisher ID set for site verification, zero ad unit IDs published), so no advertising script loads and no advertising request occurs; actual ad delivery additionally depends on the account owner's AdSense advertising toggle. Accordingly the advertising-supported description of Free and Free Premium is **aspirational and not presently operative**. Paid Premium (Stripe) code paths exist in source but are **not active or verified**; subscription terms remain incomplete and are under counsel review.

## 3. User responsibilities

You are responsible for providing accurate information when a specific feature requests it (for example, a provider-specific eligibility declaration or the Premium age-of-majority declaration), for maintaining access to your device and browser storage, and for safeguarding your API keys, passwords, recovery keys, and devices. Do not use the service to violate law, infringe rights, harass others, upload malicious content, or attempt to bypass security, eligibility, or consent controls. Where you are a parent or guardian supervising a minor's use, that supervision does not transfer Vossan AI's own legal obligations to you, and does not by itself establish your legal authority to act for that minor (section 1.1).

## 4. Account security

Account security depends on your credentials and device security. Cloud sessions may be revoked, devices may be removed, and recovery may require a user-held Recovery Key. If you lose all enrolled devices and your Recovery Key, encrypted cloud data may be unrecoverable. Vossan AI cannot decrypt E2EE payloads.

## 5. AI-generated content and third-party providers

AI outputs may be inaccurate, incomplete, or inappropriate and are not professional medical, legal, financial, or mental-health advice. AI features depend on third-party providers with independent eligibility rules. Each provider enforces its own terms, minimum age, regional rules, and client restrictions. Google Gemini API requires API users to be 18 or older and is subject to Google's regional restrictions; Vossan AI asks for a Gemini-specific confirmation and does not verify Google account age. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan AI has verified the provider's rules; a local declaration alone does not establish eligibility. Third-party AI data-sharing disclosure consent is also required before transmission. Context-selection controls do not guarantee removal of all personal information.

**Unresolved provider tension (recorded, not resolved).** The Gemini API Additional Terms also restrict API *clients* that are directed toward or likely to be accessed by individuals under 18, and that restriction is not lifted by a per-user confirmation or by these Terms. Vossan AI applies no platform-wide age gate, so whether the deployed service is "likely to be accessed by individuals under 18" is a legal question the owner's no-collection constraint leaves open. See section 1.2 and P0-8 in `docs/RELEASE_BLOCKER_REGISTER.md`.

## 6. Data export and deletion

Local data can be exported or reset from Data Management. Cloud account deletion revokes sessions/devices and deletes application-level D1 data, while Cloudflare backup windows may retain residual copies until platform recovery expires. Local workspace data is preserved unless you separately reset it. See the Privacy Policy and Data Retention & Deletion draft.

## 7. Suspension and termination

We may suspend or terminate access for security, abuse, legal, or operational reasons. You may stop using the service at any time and may delete your cloud account. Provisions that by nature should survive termination (for example disclaimers, liability limits, and dispute terms) survive.

## 8. Intellectual property

The service software, branding, and original content are owned by Vossan AI (an unregistered public-facing product and website name) or its licensors. You retain rights in your own content. You grant only the limited rights needed to operate features you enable. Open-source dependencies remain subject to their licenses; see the repository notices and dependency licenses.

## 9. Disclaimers and liability

TO THE MAXIMUM EXTENT PERMITTED BY LAW, THE SERVICE IS PROVIDED “AS IS” AND “AS AVAILABLE” WITHOUT WARRANTIES. LIABILITY LIMITATIONS, EXCLUSIONS, AND ANY MANDATORY CONSUMER RIGHTS MUST BE DRAFTED AND APPROVED BY COUNSEL FOR THE RELEVANT JURISDICTIONS.

## 10. Paid subscription (Premium)

Paid Vossan subscriptions pay solely for Vossan’s own features and online services; third-party AI provider usage charges remain separate and billed by the user’s chosen provider. Before checkout, you must confirm that you have reached the age of majority applicable in your jurisdiction. This is a self-declaration, not proof of age or a substitute for verification required by Stripe or applicable law. Where a specific guardian, payment, or consumer-protection requirement applies, that requirement controls. Where auto-renewal or negative-option charging is used, mandatory federal and state duties apply that **cannot be satisfied by contract wording alone** — clear pre-charge disclosure of price, renewal, and cancellation terms; affirmative consent before charging; and a cancellation process that is at least as easy as signup. Those duties require checkout and billing-portal implementation and verification, not edits to this document. See `docs/legal/US_STATE_LAW_RESEARCH.md` section 3 for sources (16 C.F.R. Part 425; 15 U.S.C. § 8403; Cal. Bus. & Prof. Code § 17602). The following terms still require legal review before launch: price, billing period, renewal, cancellation, refunds, taxes, chargebacks, entitlement timing, and consumer withdrawal rights.

## 11. Governing law and disputes

**Governing law: not selected. Venue: not selected.** The owner has specified the United States as the intended country-level jurisdiction and has provided no state, venue, or operator residence; no operator residence or business location has been established in project records, and none has been invented for this draft.

**This limitation is documented rather than resolved by invention.** A governing-law clause is a contractual allocation between the parties; it **cannot** override mandatory consumer-protection, privacy, minor-protection, or automatic-renewal statutes that apply independently to a consumer in their own state, and it cannot manufacture a jurisdictional connection that does not otherwise exist.

Counsel must therefore either select a governing law and venue on verified facts, or retain a structure that does not purport to override mandatory statutory rights. Mandatory consumer rights are preserved by this draft regardless of any clause later selected.

## 12. Changes and contact

Terms may be updated with a new effective date once counsel approves selection. Contact: `vossan.contact@gmail.com`.
