# Vossan AI — Owner Pre-Launch Non-Code Checklist
Last updated: December 2026

Complete these operator tasks before opening public US launch:

- [ ] **LLC Formation & Legal Entity:** Form operator LLC and update the Operator Identity wording in `src/domain/legalConsent.ts` — Privacy "Operator Identity and Scope" and Terms "Operator Identity, Audience (13+), and Independent AI Providers" — which currently read "Vossan AI is operated by an individual operator (sole proprietor) based in the State of Texas, United States".
- [ ] **DMCA Designated Agent Registration ($6):** Register Designated Agent with the US Copyright Office (`copyright.gov/dmca-directory/`) and update the "DMCA Contact" section of the Copyright / DMCA Policy in `src/domain/legalConsent.ts` (`/legal/copyright`), which currently reads "Vossan AI DMCA Contact (vossan.contact@gmail.com; mailing address published upon US Copyright Office directory registration)".
- [ ] **NCMEC ESP Registration:** Register Vossan AI as an Electronic Service Provider (ESP) with NCMEC CyberTipline.
- [ ] **Google AdSense Sensitive Categories:** In AdSense Blocking Controls, block sensitive categories including weight-loss, dieting, dating, alcohol, and gambling; confirm Non-Personalized Ads default.
- [ ] **Custom Domain & Abuse Inbox (48h SLA):** Configure production domain, verify `vossan.contact@gmail.com` monitoring for `[ABUSE]`, `[TAKEDOWN]`, `[APPEAL]`, `[PARENT REQUEST]`, and `[LEGAL REQUEST]` with a 48-hour response target.
- [ ] **Cloudflare Access + MFA on `/api/admin/*`:** Put `/api/admin/*` behind Cloudflare Access with MFA required; set `ADMIN_MODERATION_SECRET`, `CF_ACCESS_TEAM_DOMAIN`, and `CF_ACCESS_AUD` in Worker secrets/vars.
- [ ] **Counsel Review:** Review finalized Terms, Privacy Policy, Consumer Health Data Privacy Policy, Copyright/DMCA Policy, Community Guidelines, and Google Gemini API consumer/under-18 Terms posture with qualified legal counsel.
