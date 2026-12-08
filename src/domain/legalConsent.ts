/**
 * Legal Policy Catalog & Consent Domain Contracts (L0 Domain).
 *
 * Pure TypeScript only — zero imports from application, infrastructure, server,
 * presentation, bootstrap, React, or Dexie.
 *
 * Important pre-launch accuracy rules:
 * - Every policy reflects the actual Vossan codebase architecture as implemented.
 * - No policy claims regulatory compliance certifications or legal approvals.
 * - Operator identity, legal address, contact emails, governing law, effective dates,
 *   and minimum age decisions remain explicitly pending operator approval.
 */

export type LegalPolicyId =
  | 'privacy'
  | 'terms'
  | 'advertising'
  | 'cookies'
  | 'third_party_services'
  | 'data_retention'
  | 'health_data'
  | 'copyright'
  | 'community_guidelines';

export type PolicyPublicationStatus = 'pending_operator_approval' | 'finalized';

export type AcceptanceType =
  | 'first_use_terms'
  | 'terms_renewal'
  | 'privacy_acknowledgment'
  | 'account_registration';

export interface PolicySection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalPolicyDefinition {
  id: LegalPolicyId;
  slug: string;
  route: string;
  title: string;
  shortTitle: string;
  version: string;
  materialRevision: number;
  publicationStatus: PolicyPublicationStatus;
  effectiveDate: string | null;
  requiresAffirmativeAcceptance: boolean;
  summary: string;
  pendingOperatorItems: string[];
  sections: PolicySection[];
}

export interface PolicyAcceptanceRecord {
  policyId: LegalPolicyId;
  policyVersion: string;
  materialRevision: number;
  acceptedAtIso: string;
  acceptanceType: AcceptanceType;
}

export interface OptionalAnalyticsConsentState {
  available: false;
  granted: false;
  note: string;
}

export interface LegalConsentState {
  schemaVersion: 1;
  acceptanceHistory: PolicyAcceptanceRecord[];
  optionalAnalytics: OptionalAnalyticsConsentState;
  updatedAtIso: string | null;
}

export interface TermsAcceptanceEvaluation {
  status: 'accepted' | 'acceptance_required' | 'renewal_required';
  requiresAcceptance: boolean;
  currentPolicyVersion: string;
  currentMaterialRevision: number;
  latestRecord: PolicyAcceptanceRecord | null;
  previousVersion: string | null;
}

export interface TermsAcceptanceProof {
  policyId: 'terms';
  policyVersion: string;
  materialRevision: number;
  accepted: boolean;
  acceptedAtIso?: string;
}

export type TermsAcceptanceValidationResult =
  | { ok: true; record: TermsAcceptanceProof }
  | {
      ok: false;
      code: 'TERMS_ACCEPTANCE_REQUIRED' | 'TERMS_VERSION_MISMATCH';
      message: string;
    };

export const LEGAL_POLICY_IDS: readonly LegalPolicyId[] = [
  'privacy',
  'terms',
  'advertising',
  'cookies',
  'third_party_services',
  'data_retention',
  'health_data',
  'copyright',
  'community_guidelines',
];

export const LEGAL_ACCEPTANCE_TYPES: readonly AcceptanceType[] = [
  'first_use_terms',
  'terms_renewal',
  'privacy_acknowledgment',
  'account_registration',
];

export const DEFAULT_OPTIONAL_ANALYTICS_NOTE =
  'No optional third-party analytics SDK is currently integrated in Vossan.';

export const OFFICIAL_CONTACT_EMAIL = 'vossan.contact@gmail.com';

const CURRENT_POLICY_VERSION = '3.0.0';
const CURRENT_MATERIAL_REVISION = 3;
const CURRENT_PUBLICATION_STATUS: PolicyPublicationStatus = 'pending_operator_approval';
const CURRENT_EFFECTIVE_DATE = '2026-12-05';

export const LEGAL_POLICY_CATALOG: readonly LegalPolicyDefinition[] = [
  {
    id: 'privacy',
    slug: 'privacy',
    route: '/legal/privacy',
    title: 'Privacy Policy',
    shortTitle: 'Privacy',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'Explains how Vossan stores data locally by default, what changes if you enable optional AI providers, Ad-Supported Free Premium (13+ non-personalized ads), or Paid Premium ($0.99/month), and how you can export or delete your data.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Operator Identity and Scope',
        paragraphs: [
          `Vossan AI is operated by an individual operator (sole proprietor) based in the State of Texas, United States. Contact: ${OFFICIAL_CONTACT_EMAIL}.`,
          'Vossan AI offers three modes: Free (Local-First Open-Source BYOK under Apache License 2.0, zero server calls, zero ads), Free Premium (13+ ad-supported hosted Sync, Leaderboard, and Community unlocked by opting into non-personalized ads), and Paid Premium ($0.99/month via Stripe, ad-free hosted Sync, Leaderboard, and Community).',
          'During the Google AdSense site-review preview period, Free Premium features are unlocked at no charge with zero ads because ad slot IDs are not yet published. Once AdSense approves the site and slot IDs are configured, opted-in Free Premium users will automatically see non-personalized ads and may opt out anytime by returning to Local-First mode or upgrading to Paid Premium.',
        ],
      },
      {
        heading: 'Feature-Level Eligibility, Minors (13+), and Third-Party Providers',
        paragraphs: [
          'Vossan AI is intended for users aged 13 and older (secondary students and adults) and is not directed to children under 13. The minimum cloud account age is 13 years old, or the higher minimum age of digital consent required in your jurisdiction. Users under 13 may not create a cloud account or use Sync, Leaderboard, or Community features. Cloud signup asks for a neutral birth month and year (your exact birth date is never stored) to resolve an age band (13–15, 16–17, or 18+); users aged 13–17 must also confirm that a parent or legal guardian has reviewed and agreed to the Terms of Service and Privacy Policy on their behalf. EEA, UK, and Swiss cloud access is fail-closed blocked at launch, and the Cloudflare edge country is used only for that launch region gating — it is not stored as your residence.',
          'Third-party AI providers apply their own independent eligibility rules. Google Gemini API requires API users to be 18 or older and is subject to Google’s regional restrictions; Vossan asks for a Gemini-specific confirmation when you connect to or use Gemini. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan has verified the provider’s published rules.',
          'Paid Premium checkout separately asks for an age-of-majority self-declaration (or parent/guardian checkout where required by law). That declaration is not proof of age and does not replace verification required by Stripe or applicable law.',
        ],
      },
      {
        heading: 'Local-First Default Storage',
        paragraphs: [
          'Vossan runs as a local-first application by default. Your profile, preferences, goals, habits, tasks, calendar events, focus sessions, workouts, meals, reflections, and local AI conversation history are stored on your device inside your browser’s IndexedDB under the MeridianLocalDB database.',
          'In the Free Plan (local-first mode), Vossan does not require an account and does not perform background cloud synchronization of your workspace records.',
        ],
      },
      {
        heading: 'AI Request Modes: Direct BYOK vs. Optional Server Proxy',
        paragraphs: [
          'Vossan is an independent AI-powered interface and productivity tool — not an AI model provider, and not Google, Gemini, or an official partner of any AI provider. External AI requests happen only when the selected provider’s independent eligibility requirements and separate third-party transmission disclosure consent are satisfied.',
        ],
        bullets: [
          'Direct browser-to-provider mode (BYOK): When you connect a supported provider directly from your browser, prompts, enabled workspace context, images, and your provider API key are sent directly from your browser to your chosen provider endpoint. Vossan does not control that provider’s privacy practices, retention, or billing.',
          'Optional server-proxy mode: Where the server-proxy transport is explicitly used, requests pass through Vossan’s server/Worker before calling the upstream provider. In that mode, the server maintains temporary per-session encrypted credential storage (AES-256-GCM in SessionCoordinatorDO or server memory), a 10-minute idempotency cache to prevent duplicate generation retries, an essential HttpOnly session cookie (meridian_ai_sid), and automatic 24-hour session expiration and cleanup.',
          'Google Gemini API imposes an independent 18+ minimum age requirement and regional restrictions under Google’s Gemini API Additional Terms. Vossan enforces that requirement only for Gemini connections, does not verify Google account age, and does not impose Gemini’s 18+ rule on Vossan or on other providers.',
          'Custom OpenAI-compatible HTTPS endpoints are evaluated independently under their own applicable terms. A local declaration alone does not establish eligibility: custom providers remain restricted unless Vossan has verified the provider’s published rules. Unknown or unverified custom providers fail closed.',
        ],
      },
      {
        heading: 'Optional Cloud Sync and Sensitive Data Protection',
        paragraphs: [
          'IndexedDB remains the primary local store on your device. Where optional cloud accounts and multi-device sync are explicitly enabled, Vossan processes account credentials, device metadata, and selected workspace entities through Cloudflare Workers, Cloudflare D1, and Cloudflare Durable Objects.',
          'Sensitive categories — specifically personal reflections and AI conversation history — are excluded from sync by default and require separate explicit opt-in plus client-side AES-256-GCM end-to-end encryption before upload.',
        ],
      },
      {
        heading: 'Google AdSense Cookies, Non-Personalized Ads, and Your Choices',
        paragraphs: [
          'Loading the application in a browser involves standard network requests to hosting and asset services such as Cloudflare infrastructure (and Turnstile where server auth protection applies) and Google Fonts for typography. Vossan does not integrate any third-party analytics SDK or sell personal information.',
          'When you opt into Free Premium (Ad-Supported) and AdSense ad slots are active, Vossan requests Non-Personalized Ads by default (adsbygoogle.requestNonPersonalizedAds = 1) to protect users aged 13+ and avoid cross-site behavioral profiling. Even for non-personalized ads, Google AdSense may set or read cookies or local identifiers for frequency capping, aggregated reporting, and fraud prevention. No AdSense script loads and no ad cookies are set in Free Local-First mode or Paid Premium mode.',
        ],
        bullets: [
          'Turn off Free Premium Mode anytime in Settings/Profile to return to Free Local-First BYOK mode with zero ads.',
          'Upgrade to Paid Premium ($0.99/month) to keep hosted Sync, Leaderboard, and Community with zero ads.',
          'Manage or block third-party cookies in your browser settings or via Google Ad Settings (https://adssettings.google.com/).',
        ],
      },
      {
        heading: 'Your Data Controls and Privacy Contact',
        paragraphs: [
          'You can export your local workspace as JSON, clear AI chat history, or reset all local IndexedDB workspace records at any time from Data Management. That reset clears the MeridianLocalDB IndexedDB database only; localStorage, sessionStorage, and cookies are not deleted by it, and those keys persist until you clear site data in your browser settings. If you created an optional cloud account, you can export cloud account records or permanently delete your cloud account from Profile settings.',
          `For privacy questions, data-handling inquiries, under-13 account removal, or rights requests, contact Vossan at ${OFFICIAL_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
  {
    id: 'terms',
    slug: 'terms',
    route: '/legal/terms',
    title: 'Terms of Service',
    shortTitle: 'Terms',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: true,
    summary:
      'Sets the rules for using Vossan (Apache 2.0 open-source BYOK client + optional hosted Sync/Community), 13+ audience boundaries, $0.99/month Paid Premium terms, and Texas governing law.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Operator Identity, Audience (13+), and Independent AI Providers',
        paragraphs: [
          `Vossan AI is operated by an individual operator (sole proprietor) based in the State of Texas, United States (${OFFICIAL_CONTACT_EMAIL}). The open-source client is licensed under the Apache License 2.0.`,
          'Vossan AI is designed for users aged 13 and older (secondary students and adults) and is not directed to children under 13. The minimum cloud account age is 13 years old, or the higher minimum age of digital consent required in your jurisdiction. Users under 13 may not create a cloud account or use Sync, Leaderboard, or Community features. Cloud signup asks for a neutral birth month and year to resolve an age band (13–15, 16–17, or 18+); your exact birth date is never stored, and your age tier is locked after signup. Users aged 13–17 must confirm that a parent or legal guardian has reviewed and agreed to the Terms of Service and Privacy Policy on their behalf. Community is split into two isolated text-only spaces — Teen (13–17) and Adult (18+) — with zero cross-visibility or interaction, no images, links, or direct messages, teen body-metric filters, and a block on teen access from Australia. US-first edge region gating applies at launch; EEA, UK, and Swiss cloud access is fail-closed blocked. To protect teen users, Free Premium advertising defaults to Non-Personalized Ads (requestNonPersonalizedAds = 1) for all users.',
          'Third-party AI providers apply their own independent eligibility rules. Google Gemini API requires API users to be 18 or older and is subject to Google’s regional restrictions; Vossan asks for a Gemini-specific confirmation when you connect to or use Gemini. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan has verified the provider’s rules.',
        ],
      },
      {
        heading: 'Independent Product Identity and Plans',
        paragraphs: [
          'Vossan is an independent AI-powered interface and local-first productivity workspace — not an AI model provider, and not Google, Gemini, or an official partner of any AI provider.',
          'Free (Local-First BYOK) runs locally on your device with zero server calls and zero ads. Free Premium (Ad-Supported, 13+) unlocks hosted Sync, Leaderboard, and Community via non-personalized ads (free with zero ads during the AdSense review preview, transitioning automatically once AdSense slots are published; you may opt out anytime). Paid Premium ($0.99/month) unlocks hosted Sync, Leaderboard, and Community with zero ads.',
        ],
      },
      {
        heading: 'Acceptable Use',
        paragraphs: [
          'You agree to use Vossan lawfully and not to abuse, disrupt, reverse-engineer, or attempt unauthorized access to Vossan infrastructure, APIs, or other users’ accounts or community content.',
        ],
        bullets: [
          'Do not submit unlawful, harassing, or abusive content in optional community spaces.',
          'Do not attempt to bypass rate limits, anti-abuse checks, or session controls.',
          'Do not configure custom AI endpoints that target private or internal network addresses.',
        ],
      },
      {
        heading: 'AI Output Disclaimer',
        paragraphs: [
          'AI-generated coaching replies, critiques, plans, reflections, and suggestions are provided strictly for general informational and personal productivity purposes. They are not medical, mental health, financial, tax, or legal advice.',
          'AI outputs may be incomplete or inaccurate. You are solely responsible for reviewing and confirming any action before applying it to your workspace or making real-world decisions.',
        ],
      },
      {
        heading: 'Provider Accounts, API Keys, and Separate Charges',
        paragraphs: [
          'When you connect your own API key for a supported AI provider or custom OpenAI-compatible HTTPS endpoint, you retain control of your provider account and credentials. You are responsible for complying with your chosen provider’s terms and for any usage charges billed directly by that provider.',
          'Provider usage charges are completely separate from any Vossan subscription. Paid Premium ($0.99/month) pays strictly for Vossan’s own hosted ad-free Sync, Leaderboard, and Community services — never for reselling your API key or including third-party AI model usage.',
        ],
      },
      {
        heading: 'Paid Subscription Terms ($0.99/month via Stripe)',
        paragraphs: [
          'Paid Premium checkout requires you to confirm that you have reached the age of majority applicable in your jurisdiction (or have a parent/guardian complete checkout where required by law). This self-declaration is not proof of age and does not replace verification required by Stripe or applicable law.',
        ],
        bullets: [
          'Price & Auto-Renewal: $0.99 USD per month, billed monthly in advance via Stripe Checkout. Subscriptions renew automatically each month unless canceled before the end of the current billing period.',
          'Easy Cancellation: Cancel anytime via the in-app Manage Billing (Stripe Billing Portal) button or by emailing vossan.contact@gmail.com. Cancellation stops future charges and takes effect at the end of your current paid period.',
          'Entitlement Timing: Ad-free Paid Premium activates upon verified Stripe webhook confirmation and remains active through the end of your paid period.',
          'Refunds & Statutory Rights: Monthly fees are generally non-refundable once a cycle starts, except for duplicate/erroneous charges, mandatory statutory withdrawal/refund rights in your jurisdiction, or good-faith requests emailed to vossan.contact@gmail.com within 7 days.',
          'Taxes & Chargebacks: Applicable sales tax or VAT is calculated at Stripe Checkout. Please email support before initiating a chargeback so billing issues can be resolved promptly.',
        ],
      },
      {
        heading: 'Disclaimers and Liability',
        paragraphs: [
          'THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND. TO THE MAXIMUM EXTENT PERMITTED BY LAW, THE TOTAL LIABILITY OF Vossan AI Operator (Texas, United States) FOR ANY CLAIM ARISING OUT OF OR RELATING TO THE SERVICE IS LIMITED TO THE AMOUNTS YOU PAID TO VOSSAN AI IN THE 12 MONTHS BEFORE THE CLAIM AROSE, OR US $10, WHICHEVER IS GREATER. NOTHING IN THESE TERMS LIMITS LIABILITY THAT CANNOT BE LIMITED BY LAW.',
        ],
      },
      {
        heading: 'Governing Law and Contact',
        paragraphs: [
          'These Terms are governed by the laws of the State of Texas, United States, without regard to conflict-of-law rules, and disputes shall be brought in state or federal courts located in Texas. Nothing in these Terms overrides mandatory consumer-protection, privacy, automatic-renewal, or minor-protection laws that apply in your jurisdiction.',
          `For general questions, billing support, or terms inquiries, contact Vossan at ${OFFICIAL_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
  {
    id: 'advertising',
    slug: 'advertising',
    route: '/legal/advertising',
    title: 'Advertising Disclosure',
    shortTitle: 'Advertising',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'Explains how Ad-Supported Free Premium works, our 13+ default Non-Personalized Ads configuration (requestNonPersonalizedAds = 1), the Preview-to-AdSense transition, and consent rules.',
    pendingOperatorItems: [
      'Enable Google-certified CMP in AdSense Privacy & messaging before serving ads to EEA, UK, or Switzerland visitors',
    ],
    sections: [
      {
        heading: 'Current Build Status: AdSense Integration Enabled, Fail-Closed Until Slot IDs Are Published',
        paragraphs: [
          'The Google AdSense integration is enabled in this build so that the site can be detected and verified. Enabling the integration is not the same as serving advertisements: until AdSense site approval completes and real ad unit (slot) identifiers are published, every ad placement fails closed before any third-party script is injected.',
          'In this preview state no advertising scripts load in the browser, no ad network requests are initiated, no advertising cookies are set by Vossan, and Free Premium users can access Sync, Leaderboard, and Community at no charge. Once AdSense approves the site and slot identifiers are published, opted-in Free Premium users will automatically begin seeing non-personalized ads.',
          'Whether Google actually serves advertising is additionally controlled by the advertising toggle on the AdSense account itself, which the account owner manages independently of this application.',
        ],
      },
      {
        heading: 'Default Non-Personalized Ads (13+ Posture) & Static Site Verification',
        paragraphs: [
          'To protect teen and adult users alike without collecting dates of birth, Vossan configures Google AdSense to request Non-Personalized Ads by default (adsbygoogle.requestNonPersonalizedAds = 1). Non-personalized ads rely on contextual information rather than cross-site behavioral profiling.',
          'Static site verification metadata, specifically the ads.txt file and the google-adsense-account meta tag, may be present for domain ownership verification. These static declarations emit no client JavaScript, set no cookies, and transmit no browser or user data.',
        ],
      },
      {
        heading: 'Advertising Rules and Tier Boundaries',
        paragraphs: [
          'Strict product and consent boundaries govern advertising on Vossan, both now and once ad units are live:',
        ],
        bullets: [
          'Advertising never appears in Free Local-First BYOK mode or in Paid Premium ($0.99/month) mode.',
          'Advertising only appears for opted-in Free Premium users (13+) who grant explicit advertising consent.',
          'Users who decline or withdraw consent will not have advertising scripts loaded, and can switch back to Free Local-First mode or upgrade to Paid Premium at any time.',
          'Before serving advertising to users in the EEA, UK, or Switzerland, a Google-certified Consent Management Platform (such as Google AdSense Privacy & messaging) must be active.',
        ],
      },
    ],
  },
  {
    id: 'cookies',
    slug: 'cookies',
    route: '/legal/cookies',
    title: 'Cookie & Browser Storage Notice',
    shortTitle: 'Cookies & Storage',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'Provides a factual inventory of browser storage mechanisms, caches, HttpOnly session cookies, and optional non-personalized AdSense cookies used by Vossan.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'IndexedDB Local Workspace Database',
        paragraphs: [
          'Vossan stores your local workspace records, habits, goals, tasks, reflections, focus history, calibration state, and optional local sync/E2EE metadata in IndexedDB under the database name MeridianLocalDB.',
        ],
      },
      {
        heading: 'Browser localStorage Keys',
        paragraphs: [
          'Vossan uses localStorage strictly for essential local configuration, consent state, and user preferences:',
        ],
        bullets: [
          'meridian.local.ai.config.v1 — local BYOK AI provider selection and client-side AI configuration.',
          'meridian_premium_state_v1 — local Premium Mode toggle, explicit consent flags, and device sync preferences.',
          'vossan_legal_consent_v1 — local record of legal policy acceptance history and version metadata.',
          'vossan_pwa_install_dismissed_at_v1 — local record of the most recent PWA install-prompt dismissal timestamp, used to avoid repeating the install prompt.',
          'vossan_eligibility_v1 — local cross-tab mirror of provider-specific AI eligibility declarations (for example, a Gemini 18+ acknowledgment or a custom provider declaration) and of third-party AI disclosure consent records (provider, purpose, and consent timestamp).',
          'meridian_ui_sound_enabled — local preference for optional UI sound effects.',
          'Legacy sync keys (such as meridian_premium_outbox_v1, meridian_premium_conflicts_v1, meridian_premium_entity_sync_state_v1, and meridian_e2ee_sync_key_v1) used only when optional Premium sync is enabled.',
        ],
      },
      {
        heading: 'Browser sessionStorage and PWA Caches',
        paragraphs: [
          'Vossan stores a single session guard key in sessionStorage (meridian.chunk.reload.guard.v1) to prevent infinite reload loops after an application update.',
          'When installed or loaded as a Progressive Web App, the browser Cache API stores static application assets via Workbox precaching and cached Google Fonts stylesheets and font files for offline rendering.',
        ],
      },
      {
        heading: 'Essential HttpOnly Cookies & Optional AdSense Cookies',
        paragraphs: [
          'Vossan does not set any analytics cookies. Strictly necessary HttpOnly cookies are issued only when you opt into server-backed features, and optional third-party Google AdSense cookies are used only when Free Premium AdSense slots are active:',
        ],
        bullets: [
          'meridian_auth_sid — HttpOnly session cookie issued only when you register or sign in to an optional cloud account.',
          'meridian_ai_sid — HttpOnly session cookie issued only when using the explicit server AI proxy transport.',
          'Google AdSense cookies (e.g., __gads, __gpi, IDE when active) — third-party cookies managed by Google for frequency capping, aggregated reporting, and fraud prevention on Non-Personalized Ads (requestNonPersonalizedAds = 1); never set in Free Local-First or Paid Premium mode.',
        ],
      },
      {
        heading: 'Storage Inquiries',
        paragraphs: [
          `If you have questions about browser storage or session cookies used by Vossan, email ${OFFICIAL_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
  {
    id: 'third_party_services',
    slug: 'third-party-services',
    route: '/legal/third-party-services',
    title: 'Third-Party Services',
    shortTitle: 'Third-Party Services',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'Lists every external infrastructure, AI, payment, advertising, font, and verification service referenced in the Vossan codebase.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Cloudflare Infrastructure',
        paragraphs: [
          'Vossan uses Cloudflare services to host the web application and power optional server-backed features:',
        ],
        bullets: [
          'Cloudflare Pages and Workers for application hosting and API routing.',
          'Cloudflare D1 and Durable Objects for optional Premium cloud accounts, sync storage, leaderboards, and community features.',
          'Cloudflare Turnstile for anti-abuse verification on protected server endpoints.',
          'Cloudflare DNS-over-HTTPS used server-side as part of the SSRF guard when validating user-supplied custom AI endpoint hostnames.',
        ],
      },
      {
        heading: 'Optional AI Providers',
        paragraphs: [
          'External AI requests occur only when the selected provider’s independent eligibility requirements are satisfied, and when you explicitly configure a provider and approve third-party transmission disclosure:',
        ],
        bullets: [
          'Google Gemini API — governed independently by Google’s Gemini API Additional Terms, which require API users to be 18 or older and exclude restricted regions. Vossan asks for a Gemini-specific 18+ and regional-terms confirmation before connection; it does not perform Google AI Studio age verification.',
          'User-configured custom OpenAI-compatible HTTPS endpoints — evaluated independently under each provider’s own terms. A local declaration alone does not establish eligibility; unknown or unverified providers remain restricted until Vossan has verified the provider’s published rules.',
        ],
      },
      {
        heading: 'Fonts, Advertising, and Payments',
        paragraphs: [
          'Google Fonts stylesheets are referenced in index.html to load application typography. Google AdSense integration is enabled in source (defaulting to Non-Personalized Ads via requestNonPersonalizedAds = 1) and remains fail-closed with zero ad requests until ad slot IDs are published and the user opts into Free Premium.',
          'Stripe processes Paid Premium ($0.99/month) subscriptions via Stripe Checkout and the Stripe Billing Portal when configured. Vossan does not bind a transactional email provider by default and does not integrate any third-party product analytics SDK.',
        ],
      },
    ],
  },
  {
    id: 'data_retention',
    slug: 'data-retention',
    route: '/legal/data-retention',
    title: 'Data Retention & Deletion',
    shortTitle: 'Data Retention',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'Describes how long local and optional cloud data is kept and how automated daily cleanup and account deletion work.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Local-First Workspace Data',
        paragraphs: [
          'Data stored locally in your browser (IndexedDB and localStorage) remains on your device until individual in-app controls update or remove it, or you clear site data through your browser settings. The Data Management reset controls clear local workspace records in IndexedDB; they do not delete every browser storage key.',
        ],
      },
      {
        heading: 'Server Sessions and Sync Records',
        paragraphs: [
          'For optional server-backed features, the current codebase enforces the following retention windows:',
        ],
        bullets: [
          'Explicit server AI proxy sessions expire after 24 hours; server-side idempotency cache entries expire after 10 minutes.',
          'Optional Premium authentication sessions expire after 30 days unless revoked earlier via sign-out or session revocation.',
          'Multi-device sync deletion tombstones are retained for 90 days to allow offline devices to reconcile deletions.',
        ],
      },
      {
        heading: 'Cloud Account Deletion',
        paragraphs: [
          'When you request cloud account deletion via DELETE /api/account, the server hard-deletes associated workspace sync entities, E2EE key metadata, sessions, and community records; revokes every registered device and clears its label, public-key fingerprint, and last-sync value; and anonymizes the underlying user row to prevent account identifier reuse.',
        ],
      },
      {
        heading: 'Automated Daily Cleanup, Audit Logs, and Platform Backups',
        paragraphs: [
          'A Cloudflare Worker scheduled cron trigger (0 3 * * * UTC) runs daily automated cleanup in D1:',
        ],
        bullets: [
          'Expired authentication rate-limit rows are pruned daily.',
          'Security and lifecycle audit logs are pruned after a 90-day retention window.',
          'Anonymized deleted-account tombstones and deletion receipts are pruned after a 365-day retention window.',
          'Cloudflare D1 point-in-time recovery backups are governed by Cloudflare platform recovery windows rather than application-level purge controls.',
        ],
      },
      {
        heading: 'Deletion and Retention Inquiries',
        paragraphs: [
          `For questions about local data deletion, optional cloud account deletion, or retention windows, contact ${OFFICIAL_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
  {
    id: 'health_data',
    slug: 'health-data',
    route: '/legal/health-data',
    title: 'Consumer Health Data Privacy Policy',
    shortTitle: 'Health Data',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'Explains how workout, nutrition, and wellbeing data is handled: local on-device only for ages 13–15, off-by-default optional opt-in for ages 16–17 and 18+, and never sold or used for advertising.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'What Counts as Health Data',
        paragraphs: [
          'Workout logs, nutrition logs, and wellbeing logs are consumer health data. They stay on your device by default and sync to the cloud only when you separately opt in.',
        ],
      },
      {
        heading: 'Age-Band Rules',
        paragraphs: [
          'Ages 13–15: health data sync is disabled by design — workouts, nutrition, and wellbeing stay local on-device only and cannot be enabled. Ages 16–17 and 18+: health data sync is off by default and requires a separate explicit opt-in consent; you can withdraw it anytime from Profile, after which new health records stop syncing.',
        ],
      },
      {
        heading: 'No Sale, No Advertising Use',
        paragraphs: [
          'Vossan AI never sells health data and never uses it for advertising or behavioral profiling. Health data is processed only to provide the sync and leaderboard features you explicitly enable.',
        ],
      },
    ],
  },
  {
    id: 'copyright',
    slug: 'copyright',
    route: '/legal/copyright',
    title: 'Copyright / DMCA Policy',
    shortTitle: 'Copyright',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'How to report copyright infringement, how Vossan handles takedown notices, and the DMCA designated-agent contact.',
    pendingOperatorItems: [
      'Register a DMCA designated agent with the US Copyright Office and publish the mailing address here.',
    ],
    sections: [
      {
        heading: 'Reporting Infringement',
        paragraphs: [
          'If you believe content in the Vossan AI Community infringes your copyright, send a DMCA takedown notice to the contact below with: identification of the copyrighted work, identification of the infringing material (including a link or post ID), your contact information, a good-faith statement, a statement under penalty of perjury that you are authorized to act, and your signature.',
        ],
      },
      {
        heading: 'DMCA Contact',
        paragraphs: [
          'Vossan AI DMCA Contact (vossan.contact@gmail.com; mailing address published upon US Copyright Office directory registration).',
          'Vossan AI responds to valid DMCA notices by removing or disabling access to the allegedly infringing material and notifying the poster, who may submit a counter-notice. Repeat infringers lose Community access under the strike ladder.',
        ],
      },
    ],
  },
  {
    id: 'community_guidelines',
    slug: 'community-guidelines',
    route: '/legal/community-guidelines',
    title: 'Community Guidelines',
    shortTitle: 'Community Guidelines',
    version: CURRENT_POLICY_VERSION,
    materialRevision: CURRENT_MATERIAL_REVISION,
    publicationStatus: CURRENT_PUBLICATION_STATUS,
    effectiveDate: CURRENT_EFFECTIVE_DATE,
    requiresAffirmativeAcceptance: false,
    summary:
      'The rules for the two isolated text-only Community spaces (Teen 13–17 and Adult 18+): what you can share, what is never allowed, reporting and blocking, strikes, and appeals.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Two Isolated Spaces',
        paragraphs: [
          'Community is split into two isolated text-only spaces: Teen (13–17) and Adult (18+). Teens and adults cannot see, comment on, or interact with each other’s posts. There are no images, no links, and no direct messages. Teen spaces additionally filter body weight, measurements, and calorie numbers, and are unavailable in Australia and restricted regions.',
        ],
      },
      {
        heading: 'What You Can Share — and What Is Never Allowed',
        paragraphs: [
          'Share text posts and comments about habits, goals, focus sessions, workouts, and growth. Never allowed anywhere in the Community (including nicknames): sexual content of any kind; harassment, bullying, or threats; hate speech; self-harm, suicide, or eating-disorder promotion; illegal drugs, alcohol, vaping, gambling, or weapons promotion; personal or contact information (yours or anyone else’s); impersonation; spam, scams, or ads; content you do not have the right to share; or anything illegal.',
        ],
      },
      {
        heading: 'Report, Block, Strikes, and Appeals',
        paragraphs: [
          'Tap Report on any post, comment, or nickname and choose a reason; reports are private. Tap Block to hide someone’s posts and comments from you right away; you can unblock anytime from Blocked Users. Strikes: 1st = warning, 2nd = 24-hour posting pause, 3rd = 7-day suspension, 4th = permanent Community ban. Serious violations lead to an immediate permanent ban and may be reported to authorities. A Community ban never deletes your local workspace, and you can always export your data. If you disagree with a moderation decision, open Profile > Account Standing and submit an appeal, or email vossan.contact@gmail.com with the subject [APPEAL]. A person reviews every appeal.',
        ],
      },
      {
        heading: 'If You Are Struggling',
        paragraphs: [
          'If you are thinking about hurting yourself, you are not alone. In the US, call or text 988 (Suicide & Crisis Lifeline) or text HOME to 741741 (Crisis Text Line). If you are in immediate danger, call 911.',
        ],
      },
    ],
  },
];

const LEGAL_POLICY_ID_SET = new Set<string>(LEGAL_POLICY_IDS);
const LEGAL_ACCEPTANCE_TYPE_SET = new Set<string>(LEGAL_ACCEPTANCE_TYPES);

export function isLegalPolicyId(value: unknown): value is LegalPolicyId {
  return typeof value === 'string' && LEGAL_POLICY_ID_SET.has(value);
}

export function isAcceptanceType(value: unknown): value is AcceptanceType {
  return typeof value === 'string' && LEGAL_ACCEPTANCE_TYPE_SET.has(value);
}

export function getLegalPolicyById(
  id: LegalPolicyId,
  catalog: readonly LegalPolicyDefinition[] = LEGAL_POLICY_CATALOG,
): LegalPolicyDefinition | undefined {
  return catalog.find((policy) => policy.id === id);
}

export function getLegalPolicyBySlug(
  slug: string,
  catalog: readonly LegalPolicyDefinition[] = LEGAL_POLICY_CATALOG,
): LegalPolicyDefinition | undefined {
  const normalized = slug.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!normalized) return undefined;
  return catalog.find((policy) => policy.slug.toLowerCase() === normalized);
}

export function createInitialLegalConsentState(): LegalConsentState {
  return {
    schemaVersion: 1,
    acceptanceHistory: [],
    optionalAnalytics: {
      available: false,
      granted: false,
      note: DEFAULT_OPTIONAL_ANALYTICS_NOTE,
    },
    updatedAtIso: null,
  };
}

export function getLatestAcceptanceForPolicy(
  state: LegalConsentState,
  policyId: LegalPolicyId,
): PolicyAcceptanceRecord | null {
  let latest: PolicyAcceptanceRecord | null = null;
  for (const record of state.acceptanceHistory) {
    if (record.policyId !== policyId) continue;
    if (!latest) {
      latest = record;
      continue;
    }
    const latestMs = Date.parse(latest.acceptedAtIso);
    const currentMs = Date.parse(record.acceptedAtIso);
    if (Number.isFinite(latestMs) && Number.isFinite(currentMs)) {
      if (currentMs >= latestMs) {
        latest = record;
      }
    } else {
      latest = record;
    }
  }
  return latest;
}

export function evaluateTermsAcceptance(
  state: LegalConsentState,
  catalog: readonly LegalPolicyDefinition[] = LEGAL_POLICY_CATALOG,
): TermsAcceptanceEvaluation {
  const termsPolicy =
    getLegalPolicyById('terms', catalog) ?? getLegalPolicyById('terms', LEGAL_POLICY_CATALOG)!;
  const latestRecord = getLatestAcceptanceForPolicy(state, 'terms');

  if (!latestRecord) {
    return {
      status: 'acceptance_required',
      requiresAcceptance: true,
      currentPolicyVersion: termsPolicy.version,
      currentMaterialRevision: termsPolicy.materialRevision,
      latestRecord: null,
      previousVersion: null,
    };
  }

  if (latestRecord.materialRevision < termsPolicy.materialRevision) {
    return {
      status: 'renewal_required',
      requiresAcceptance: true,
      currentPolicyVersion: termsPolicy.version,
      currentMaterialRevision: termsPolicy.materialRevision,
      latestRecord,
      previousVersion: latestRecord.policyVersion,
    };
  }

  return {
    status: 'accepted',
    requiresAcceptance: false,
    currentPolicyVersion: termsPolicy.version,
    currentMaterialRevision: termsPolicy.materialRevision,
    latestRecord,
    previousVersion:
      latestRecord.policyVersion !== termsPolicy.version ? latestRecord.policyVersion : null,
  };
}

export function recordPolicyAcceptance(
  state: LegalConsentState,
  params: {
    policyId: LegalPolicyId;
    acceptanceType: AcceptanceType;
    acceptedAtIso?: string;
    catalog?: readonly LegalPolicyDefinition[];
  },
): LegalConsentState {
  const catalog = params.catalog ?? LEGAL_POLICY_CATALOG;
  const policy = getLegalPolicyById(params.policyId, catalog);
  if (!policy) {
    throw new Error(`Unknown legal policy id: ${params.policyId}`);
  }

  const acceptedAtIso =
    typeof params.acceptedAtIso === 'string' && params.acceptedAtIso.trim().length > 0
      ? params.acceptedAtIso
      : new Date().toISOString();

  const record: PolicyAcceptanceRecord = {
    policyId: policy.id,
    policyVersion: policy.version,
    materialRevision: policy.materialRevision,
    acceptedAtIso,
    acceptanceType: params.acceptanceType,
  };

  return {
    schemaVersion: 1,
    acceptanceHistory: [...state.acceptanceHistory, record],
    optionalAnalytics: {
      available: false,
      granted: false,
      note: state.optionalAnalytics?.note || DEFAULT_OPTIONAL_ANALYTICS_NOTE,
    },
    updatedAtIso: acceptedAtIso,
  };
}

const PUBLIC_EXEMPT_EXACT_ROUTES = new Set<string>([
  '/legal',
  '/privacy',
  '/about',
  '/contact',
  '/pricing',
  '/data',
  '/welcome',
  '/onboarding',
]);

export function isPublicPolicyOrExemptRoute(pathname: string): boolean {
  if (typeof pathname !== 'string') return false;
  const withoutQueryOrHash = pathname.split(/[?#]/, 1)[0] ?? '';
  const trimmed = withoutQueryOrHash.trim().toLowerCase();
  if (!trimmed) return false;
  const normalized = trimmed.length > 1 ? trimmed.replace(/\/+$/, '') : trimmed;
  if (PUBLIC_EXEMPT_EXACT_ROUTES.has(normalized)) {
    return true;
  }
  return normalized.startsWith('/legal/');
}

export function validateTermsAcceptanceProof(
  proof: unknown,
  catalog: readonly LegalPolicyDefinition[] = LEGAL_POLICY_CATALOG,
): TermsAcceptanceValidationResult {
  const termsPolicy =
    getLegalPolicyById('terms', catalog) ?? getLegalPolicyById('terms', LEGAL_POLICY_CATALOG)!;

  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) {
    return {
      ok: false,
      code: 'TERMS_ACCEPTANCE_REQUIRED',
      message: 'Affirmative acceptance of the current Terms of Service is required.',
    };
  }

  const candidate = proof as Record<string, unknown>;
  if (candidate.accepted !== true) {
    return {
      ok: false,
      code: 'TERMS_ACCEPTANCE_REQUIRED',
      message: 'Terms of Service must be explicitly accepted.',
    };
  }

  if (candidate.policyId !== 'terms') {
    return {
      ok: false,
      code: 'TERMS_ACCEPTANCE_REQUIRED',
      message: 'Terms acceptance proof must reference the Terms of Service policy.',
    };
  }

  const policyVersion =
    typeof candidate.policyVersion === 'string' ? candidate.policyVersion.trim() : '';
  const materialRevision = candidate.materialRevision;

  if (!policyVersion || typeof materialRevision !== 'number' || !Number.isInteger(materialRevision)) {
    return {
      ok: false,
      code: 'TERMS_ACCEPTANCE_REQUIRED',
      message: 'Terms acceptance proof must include a valid policy version and material revision.',
    };
  }

  if (
    policyVersion !== termsPolicy.version ||
    materialRevision !== termsPolicy.materialRevision
  ) {
    return {
      ok: false,
      code: 'TERMS_VERSION_MISMATCH',
      message: `Terms acceptance proof does not match the current Terms of Service (${termsPolicy.version}, revision ${termsPolicy.materialRevision}).`,
    };
  }

  const acceptedAtIso =
    typeof candidate.acceptedAtIso === 'string' && candidate.acceptedAtIso.trim().length > 0
      ? candidate.acceptedAtIso.trim()
      : undefined;

  return {
    ok: true,
    record: {
      policyId: 'terms',
      policyVersion,
      materialRevision,
      accepted: true,
      ...(acceptedAtIso ? { acceptedAtIso } : {}),
    },
  };
}
