# Privacy Controls & User Rights

> **DRAFT — LEGAL REVIEW REQUIRED.**

## In-product controls

| Control | Location | Behavior | Withdrawal/effect |
|---|---|---|---|
| AI context toggles | Settings / AI Setup / Profile | Select which local categories may be summarized for AI | Future requests use updated categories; does not recall data already sent |
| Third-party AI disclosure | AI Coach, Nutrition, Wellbeing, and transmission-boundary gate | Records consent per provider + purpose | Revoking consent blocks future transmissions |
| BYOK key deletion | AI Setup | Removes local provider key | Future AI requests require reconfiguration |
| Advertising consent | Premium settings / state model | Tri-state `unknown`/`granted`/`denied`; default unknown | Denied/unknown blocks ad scripts/requests; Premium Mode does not grant consent |
| Multi-device sync | Profile | Explicit opt-in; off by default | Disabling stops sync; local data remains |
| Sensitive sync (reflections/coach history) | E2EE sync panel | Separate explicit opt-in; E2EE required | Disabling stops future sensitive sync and clears pending sensitive outbox |
| Device/session revocation | Account Security | Revokes sessions/devices | Revoked device cannot continue cloud access |
| Data export | Data Management | Local JSON export; cloud export for account data | Export is user-initiated |
| Local reset | Data Management | Clears AI history or all local IndexedDB tables | Irreversible for local data |
| Cloud account deletion | Account Security | Revokes, deletes D1/DO application data, returns receipt | Local workspace preserved; backups may persist until platform recovery expires |

## Rights request procedure

Contact `vossan.contact@gmail.com`. Include enough information to identify the account and request type. Identity verification may be required. The current source provides in-product export and deletion for many workflows but does not implement a complete external rights-request portal or appeal workflow.

## Rights that may apply

Depending on jurisdiction: access, correction, deletion, portability, restriction, objection, withdrawal of consent, non-discrimination, and information about automated decision-making. Legal applicability and exceptions require counsel review.

## Complaints

Users may contact `vossan.contact@gmail.com` and, where applicable, their local supervisory authority. This draft does not designate a representative or Data Protection Officer; that is a business/legal decision.
