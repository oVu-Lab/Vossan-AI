# Legal Applicability Assessment

> **DRAFT — LEGAL REVIEW REQUIRED.** This is a conditional engineering assessment, not a legal opinion or compliance certification.

| Framework | Potential applicability | Relevant behavior | Missing evidence | Recommended action |
|---|---|---|---|---|
| GDPR / UK GDPR | If EU/UK users are targeted or monitored; controller/processor roles and establishment require analysis | Local-first processing; optional cloud sync; direct AI transfers to Google/custom providers; IP hashes/user-agent; E2EE metadata | Legal basis mapping, records of processing, DPA/SCCs, DPO/representative decision, full rights workflow | Counsel review; publish policy; execute processor terms; document transfers |
| EU/UK ePrivacy | Device storage/access and electronic communications | localStorage/IndexedDB, font requests, Turnstile, future ads | Consent exemption analysis; deployed third-party request inventory | Counsel review; do not assume banner is or is not required |
| CCPA/CPRA | If California consumers are served and thresholds apply | Account/device identifiers, IP hashes, user-agent, commercial/community data; no current sale/share or live ads | Notice-at-collection, retention disclosures, request workflow, “Do Not Sell/Share” analysis | Counsel review; update policy and request process |
| Other US state privacy laws | If users reside in states with applicable thresholds | Similar account/device/AI data flows | State-by-state applicability and rights mapping | Counsel review |
| COPPA | If service is directed to children under 13 or has actual knowledge | No age gate/DOB; account creation possible; AI/community features | Audience determination, parental consent, data minimization | Business/legal decision; do not add age gate without documented requirement |
| GDPR Article 8 | If EU/UK minors use the service | No age assurance | Age-of-consent analysis and member-state variation | Counsel review |
| Consumer protection / advertising | Future ads, claims, pricing | Live ads disabled; placeholders and ad-block detection exist | Advertising disclosure, substantiation, refund/cancellation terms | Counsel review before enabling ads/payments |
| AI transparency | EU AI Act or other AI disclosure rules may apply depending on role/use | AI-generated content and third-party AI processing | Risk classification, transparency notices, provider terms | Counsel review |

## Age-related options and blocker

Options include: (a) restrict service to adults with an age affirmation; (b) implement neutral age screening and parental consent where required; (c) keep the service strictly non-directed to children and document the audience decision. The current source does neither. A business/legal decision is required before adding an age gate or collecting birth dates.
