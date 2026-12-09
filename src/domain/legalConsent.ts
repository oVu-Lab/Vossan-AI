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
const CURRENT_EFFECTIVE_DATE = 'December 2026';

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
      'Explains how Vossan AI stores data locally by default, what changes if you enable optional AI providers or Free Premium (13+ non-personalized ads), Paid Premium ($0.99/month, Coming Soon), and how you can export or delete your data.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Operator Identity and Scope',
        paragraphs: [
          `Vossan AI is operated by an individual operator (sole proprietor) based in the State of Texas, United States. Contact: ${OFFICIAL_CONTACT_EMAIL}.`,
          'Vossan AI offers three modes: Free (Local-First Open-Source BYOK under Apache License 2.0, local on-device storage, zero ads), Free Premium (13+ ad-supported hosted Sync, Leaderboard, and Community with non-personalized ads only after explicit consent), and Paid Premium ($0.99/month via Stripe — Coming Soon; ad-free hosted Sync, Leaderboard, and Community once launched).',
          'During the current preview period, Free Premium features are unlocked at no charge with zero ads because ad unit slots are not yet published. Ads are never switched on automatically without your explicit advertising consent, and you can return to Free Local-First mode anytime.',
        ],
      },
      {
        heading: 'Feature-Level Eligibility, Minors (13+), and Third-Party Providers',
        paragraphs: [
          'Vossan AI is intended for users aged 13 and older and is not directed to children under 13. The minimum cloud account age is 13 years old, or the higher minimum age of digital consent required in your jurisdiction. Users under 13 may not create a cloud account or use Sync, Leaderboard, or Community features. Cloud signup asks for a neutral birth month and year. We discard your birth month and year immediately after signup and store only your age band (13–15, 16–17, or 18+) plus, for accounts under 18, the month you turn 18 (YYYY-MM, automatically cleared once you turn 18). Users aged 13–17 must confirm that a parent or legal guardian has reviewed and agreed to the Terms of Service and Privacy Policy on their behalf. EEA, UK, and Swiss cloud access is fail-closed blocked at launch, and the Cloudflare edge country is used only for launch region gating — it is not stored as your residence.',
          'Third-party AI providers apply their own independent eligibility rules. Google Gemini API (labeled Advanced (18+)) requires API users to be 18 or older, is hidden for 13–17 cloud accounts, and is disabled in restricted regions. Selecting Google Gemini triggers a region check using only the country Cloudflare detects and stores nothing. You can connect any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms (HTTPS-only, SSRF protection, and third-party transmission disclosure still apply).',
          'Once Paid Premium launches, checkout will separately ask for an age-of-majority self-declaration (or parent/guardian checkout where required by law). That declaration is not proof of age and does not replace verification required by Stripe or applicable law.',
        ],
      },
      {
        heading: 'Local-First Default Storage',
        paragraphs: [
          'Vossan AI runs as a local-first application by default. Your profile, preferences, goals, habits, tasks, calendar events, focus sessions, workouts, meals, reflections, and local AI conversation history are stored on your device inside your browser’s local IndexedDB database.',
          'In the Free Plan (local-first mode), Vossan AI does not require an account and does not perform background cloud synchronization of your workspace records.',
        ],
      },
      {
        heading: 'AI Request Modes: Browser-Direct BYOK & Google Gemini Free-Tier Disclosure',
        paragraphs: [
          'Vossan AI is an independent productivity interface — not an AI model provider or partner of Google or Gemini. External AI requests run only after provider eligibility and third-party disclosure consent are satisfied.',
        ],
        bullets: [
          'Browser-direct BYOK by default: Your API key stays in your browser and is not sent to Vossan AI servers in default mode. Prompts, enabled workspace context, and optional meal/coach images are sent directly from your browser to your chosen provider endpoint under that provider’s privacy policy and billing terms.',
          'Optional server-proxy path (disabled in default browser-direct production mode): Source code includes an optional server-proxy transport for self-hosted deployments with temporary per-session encrypted key storage, 10-minute idempotency cache, essential session cookie, and 24-hour expiration.',
          'Google Gemini Unpaid/Free-Tier Warning: Outside the EEA, UK, and Switzerland, Google may use prompts and responses submitted on the unpaid/free Gemini tier to improve its products, and human reviewers may read them. Do not submit sensitive, confidential, or personal information to unpaid Gemini services (especially when using AI Coach or Nutrition Scanner).',
          'Custom OpenAI-compatible HTTPS endpoints: you can connect any custom HTTPS provider once you confirm you meet your chosen provider’s terms.',
        ],
      },
      {
        heading: 'Optional Cloud Sync, Community Data, and Required Layer 2 AI Safety Screening',
        paragraphs: [
          'Where optional cloud accounts and multi-device sync are enabled, Vossan AI processes account credentials, device metadata, and selected workspace entities on Cloudflare infrastructure. Sensitive categories (personal reflections and AI conversation history) are excluded from sync by default and require separate explicit opt-in plus client-side AES-256-GCM end-to-end encryption before upload.',
          'Community Data Collected: When you participate in the optional text-only Community, Vossan AI stores your posts, comments, nicknames and handles, reports, blocks, moderation strikes, appeals, edit history, and security rate-limit metadata (including hashed IP/rate-limit counters).',
          'Layer 2 AI Safety Screening (Required): Every Community post, comment, and edit is checked first by an automatic deterministic filter (Layer 1) and then by a required AI safety model (Cloudflare Workers AI Llama Guard) running on Cloudflare, our hosting provider. Only the text you write is checked; your name, nickname, email, age, and IP address are not sent. Per Cloudflare’s Workers AI documentation (https://developers.cloudflare.com/workers-ai/platform/data-usage/), standard stateless inference has zero data retention and Cloudflare does not use Customer Content processed by Workers AI to train AI models (processed by Cloudflare as our infrastructure provider under its terms).',
        ],
      },
      {
        heading: 'Google AdSense, Non-Personalized Ads, and Your Choices',
        paragraphs: [
          'Loading the application involves standard browser requests to Cloudflare hosting (and Turnstile anti-abuse checks on server endpoints) and Google Fonts for typography. Vossan AI integrates no third-party behavioral tracking or analytics SDK and never sells personal information.',
          'When real Free Premium ad slot IDs are published and you grant explicit advertising consent, Vossan AI requests Non-Personalized Ads only (requestNonPersonalizedAds = 1) for eligible Free Premium users aged 13+. Ages 13–17 may see non-personalized ads outside Community, with zero ads on Teen Community pages and zero ads on Workouts, Nutrition, and Breathing/Wellbeing screens. Even for non-personalized ads, Google AdSense may set cookies or local identifiers for frequency capping, aggregated reporting, and fraud prevention. No AdSense script loads in Free Local-First mode, in Paid Premium mode (Coming Soon), or in blocked launch regions (EEA/UK/CH).',
        ],
        bullets: [
          'Turn off Free Premium Mode anytime in Settings/Profile to return to Free Local-First BYOK mode with zero ads.',
          'Manage or block third-party cookies in your browser settings or via Google Ad Settings (https://adssettings.google.com/).',
        ],
      },
      {
        heading: 'Law Enforcement & Data Requests',
        paragraphs: [
          `Government and law-enforcement inquiries must be sent to ${OFFICIAL_CONTACT_EMAIL} with the subject [LEGAL REQUEST]. Vossan AI requires valid legal process (such as a subpoena, court order, or search warrant) before disclosing non-public user data, except in good-faith emergencies involving imminent risk of death or serious physical harm.`,
          'Mandatory NCMEC Reporting: Under 18 U.S.C. § 2258A, Vossan AI reports apparent child sexual abuse material (CSAM) or child sexual exploitation to the National Center for Missing & Exploited Children (NCMEC) and preserves related evidence intact for at least 1 year.',
          'No Voluntary Disclosure of E2EE Ciphertext: End-to-end encrypted reflections and AI conversations are encrypted on your device before upload; Vossan AI does not hold your decryption keys and cannot decrypt E2EE ciphertext.',
        ],
      },
      {
        heading: 'Your Data Controls and Privacy Contact',
        paragraphs: [
          'You can export your local workspace as JSON, clear AI chat history, or reset local IndexedDB workspace records anytime from Data Management. That reset clears local workspace records only; browser preferences and cookies persist until you clear site data in browser settings. If you created a cloud account, you can export cloud records or delete your cloud account from Profile settings.',
          `For privacy questions, parent/guardian requests ([PARENT REQUEST]), under-13 removal, or rights requests, contact Vossan AI at ${OFFICIAL_CONTACT_EMAIL}.`,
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
      'Sets the rules for using Vossan AI (Apache 2.0 open-source BYOK client + optional hosted Sync/Community), 13+ audience boundaries, Community Guidelines, Paid Premium ($0.99/month, Coming Soon), and Texas governing law.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Operator Identity, Audience (13+), and Independent AI Providers',
        paragraphs: [
          `Vossan AI is operated by an individual operator (sole proprietor) based in the State of Texas, United States (${OFFICIAL_CONTACT_EMAIL}). The open-source client is licensed under the Apache License 2.0.`,
          'Vossan AI is designed for users aged 13 and older and is not directed to children under 13. The minimum cloud account age is 13 years old, or the higher minimum age of digital consent required in your jurisdiction. Users under 13 may not create a cloud account or use Sync, Leaderboard, or Community features. Cloud signup asks for a neutral birth month and year, discards it immediately after signup, and stores only your age band (13–15, 16–17, or 18+) plus, for accounts under 18, the month you turn 18 (YYYY-MM, automatically cleared at 18); your age tier is locked after signup. Users aged 13–17 must confirm that a parent or legal guardian has reviewed and agreed to the Terms of Service and Privacy Policy on their behalf. Parents or guardians may email vossan.contact@gmail.com with the subject [PARENT REQUEST] to review or delete a minor’s account. Community is split into two isolated text-only spaces — Teen (13–17) and Adult (18+) — governed by our Community Guidelines (/legal/community-guidelines), with zero cross-visibility, no images, links, or direct messages, teen body-metric filters, zero ads on Teen Community pages, and a block on teen access from Australia. US-first edge region gating applies at launch; EEA, UK, and Swiss cloud access is fail-closed blocked.',
          'Third-party AI providers apply their own independent eligibility rules. Google Gemini API (Advanced (18+)) requires API users to be 18 or older, is hidden for 13–17 cloud accounts, and is disabled in restricted regions. You can connect any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms.',
        ],
      },
      {
        heading: 'Independent Product Identity and Plans',
        paragraphs: [
          'Vossan AI is an independent local-first productivity workspace — not an AI model provider or partner of Google or Gemini.',
          'Free (Local-First BYOK) runs locally on your device with zero ads. Free Premium (Ad-Supported, 13+) unlocks hosted Sync, Leaderboard, and Community with non-personalized ads only after explicit advertising consent and once real ad slot IDs are published (zero ads for ages 13–17 on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing screens; EEA/UK/CH blocked). Paid Premium ($0.99/month, Coming Soon) will offer ad-free hosted Sync, Leaderboard, and Community once launched.',
        ],
      },
      {
        heading: 'Acceptable Use & Community Guidelines',
        paragraphs: [
          'You agree to use Vossan AI lawfully and to follow our Community Guidelines (/legal/community-guidelines) whenever participating in Community spaces. Do not abuse, disrupt, reverse-engineer, or attempt unauthorized access to Vossan AI infrastructure, APIs, or other users’ accounts or content.',
        ],
        bullets: [
          'Follow all safety, anti-harassment, and text-only rules in /legal/community-guidelines.',
          'Do not attempt to bypass rate limits, anti-abuse checks, or session controls.',
          'Do not configure custom AI endpoints that target private or internal network addresses.',
        ],
      },
      {
        heading: 'AI Output Disclaimer',
        paragraphs: [
          'AI-generated coaching replies, nutrition estimates, critiques, plans, reflections, and suggestions are provided strictly for general informational and personal productivity purposes. They are not medical, mental health, dietary, financial, tax, or legal advice.',
          'AI outputs may be incomplete or inaccurate. You are solely responsible for reviewing and confirming any action before applying it to your workspace or making real-world decisions.',
        ],
      },
      {
        heading: 'Provider Accounts, API Keys, and Separate Charges',
        paragraphs: [
          'When you connect your own API key for a supported AI provider, you retain control of your provider account and credentials. You are responsible for complying with your chosen provider’s terms and for any usage charges billed directly by that provider.',
          'Provider usage charges are completely separate from any Vossan AI subscription. Once Paid Premium ($0.99/month, Coming Soon) launches, it will pay strictly for Vossan AI’s own hosted ad-free Sync, Leaderboard, and Community services — never for reselling your API key or third-party AI usage.',
        ],
      },
      {
        heading: 'Paid Premium ($0.99/month — Coming Soon; applies only once Paid Premium launches)',
        paragraphs: [
          'Paid Premium is not yet available for purchase. Once Paid Premium launches, checkout will require confirming you have reached the age of majority in your jurisdiction (or parent/guardian checkout where required by law). This self-declaration is not proof of age and does not replace verification required by Stripe or applicable law.',
        ],
        bullets: [
          'Price & Auto-Renewal: $0.99 USD/month billed monthly via Stripe Checkout, renewing automatically unless canceled before the next cycle.',
          'Cancellation & Refunds: Cancel anytime via Stripe Billing Portal or vossan.contact@gmail.com (takes effect at period end). Monthly fees are generally non-refundable once started except for duplicate/erroneous charges, statutory rights, or good-faith requests within 7 days. Applicable tax/VAT is calculated at Checkout.',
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
          `For general questions, billing support, or parent/guardian requests ([PARENT REQUEST]), contact Vossan AI at ${OFFICIAL_CONTACT_EMAIL}.`,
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
      'Explains how Ad-Supported Free Premium works, why ads are strictly non-personalized with zero ads on Teen Community pages, explicit consent rules, and regional launch blocks.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Current Build Status: Integration Enabled, Ads Off Until Slot IDs and Consent',
        paragraphs: [
          'The Google AdSense integration is enabled for site verification, but every ad placement fails closed with zero ad scripts, requests, or cookies until real ad slot IDs are published AND you grant explicit advertising consent. Ads never switch on automatically without consent, and you can withdraw consent anytime.',
        ],
      },
      {
        heading: 'Non-Personalized Ads Only, Teen Protections & Sensitive Category Blocks',
        paragraphs: [
          'To protect users aged 13+ and avoid cross-site behavioral profiling, Vossan AI configures Google AdSense to request Non-Personalized Ads only (requestNonPersonalizedAds = 1). Non-personalized ads rely on contextual information rather than behavioral tracking.',
          'Ages 13–17 may see non-personalized ads outside Community only after explicit advertising consent and once real slot IDs are published. Ages 13–17 see zero ads on Teen Community pages and zero ads on Workouts, Nutrition, and Breathing/Wellbeing screens. In addition, EEA, UK, and Switzerland cloud access and ad delivery are fail-closed blocked at launch.',
          'We block sensitive ad categories (such as dieting and weight loss, dating, alcohol, and gambling) for all users.',
          'Static site verification metadata (ads.txt and the site verification meta tag) emits no client JavaScript, sets no cookies, and transmits no user data.',
        ],
      },
      {
        heading: 'Advertising Rules and Tier Boundaries',
        paragraphs: [
          'Strict product and consent boundaries govern advertising on Vossan AI:',
        ],
        bullets: [
          'Advertising never appears in Free Local-First BYOK mode, in Paid Premium ($0.99/month, Coming Soon) once launched, or for ages 13–17 on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing screens.',
          'Advertising appears only for eligible Free Premium users who grant explicit advertising consent after ad slots are published.',
          'Users who decline or withdraw consent will not have advertising scripts loaded and can switch back to Free Local-First mode anytime.',
          'EEA, UK, and Switzerland cloud and ad delivery remain fail-closed blocked at launch; if those regions open later, a Google-certified CMP will be required first.',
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
      'Provides a factual technical inventory of browser storage mechanisms, caches, HttpOnly session cookies, and optional non-personalized AdSense cookies used by Vossan AI.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'IndexedDB Local Workspace Database',
        paragraphs: [
          'Vossan AI stores your local workspace records, habits, goals, tasks, reflections, focus history, calibration state, and optional local sync/E2EE metadata in IndexedDB under the database name MeridianLocalDB.',
        ],
      },
      {
        heading: 'Browser localStorage Keys',
        paragraphs: [
          'Vossan AI uses localStorage strictly for essential local configuration, consent state, and user preferences:',
        ],
        bullets: [
          'meridian.local.ai.config.v1 — local BYOK AI provider selection and client-side AI configuration.',
          'meridian_premium_state_v1 — local Premium Mode toggle, explicit consent flags, and device sync preferences.',
          'vossan_legal_consent_v1 — local record of legal policy acceptance history and version metadata.',
          'vossan_pwa_install_dismissed_at_v1 — local record of the most recent PWA install-prompt dismissal timestamp, used to avoid repeating the install prompt.',
          'vossan_eligibility_v1 — local cross-tab mirror of provider-specific AI eligibility declarations (for example, a Gemini 18+ acknowledgment or a custom provider confirmation with host and timestamp) and of third-party AI disclosure consent records (provider, purpose, and consent timestamp).',
          'vossan_signup_age_blocked — local flag set if an under-13 birth date is entered during cloud signup so cloud registration stays blocked on this device while the offline workspace remains usable.',
          'vossan_last_backup_at_v1 — timestamp of your most recent local JSON backup export.',
          'vossan_community_screening_notice_v1 — timestamp recording that the one-time Community automated safety screening disclosure notice was shown.',
          'vossan_provider_guide_seen_v1 — timestamp recording whether you have opened the scripted Custom Provider Guide.',
          'meridian_ui_sound_enabled — local preference for optional UI sound effects.',
          'vossan_ui_haptics_enabled — local preference for optional haptic feedback.',
          'vossan.welcome.boot.v1 — local flag recording whether the welcome hero intro animation has already played.',
          'Legacy sync keys (such as meridian_premium_outbox_v1, meridian_premium_conflicts_v1, meridian_premium_entity_sync_state_v1, and meridian_e2ee_sync_key_v1) used only when optional Premium sync is enabled.',
        ],
      },
      {
        heading: 'Browser sessionStorage and PWA Caches',
        paragraphs: [
          'Vossan AI uses sessionStorage for per-tab UI state only: meridian.chunk.reload.guard.v1 (prevents infinite reload loops after an app update), vossan:command-palette:recent (recent command palette actions), vossan:dashboard-booted and vossan:dashboard-sweep (dashboard intro animation state), and vossan:achievements-sheen (achievements sheen state).',
          'When installed or loaded as a Progressive Web App, the browser Cache API stores static application assets via Workbox precaching and cached Google Fonts stylesheets and font files for offline rendering.',
        ],
      },
      {
        heading: 'Essential HttpOnly Cookies & Optional AdSense Cookies',
        paragraphs: [
          'Vossan AI does not set any analytics cookies. Strictly necessary HttpOnly cookies are issued only when you opt into server-backed features, and optional third-party Google AdSense cookies are used only when Free Premium AdSense slots are active:',
        ],
        bullets: [
          'meridian_auth_sid — HttpOnly session cookie issued only when you register or sign in to an optional cloud account.',
          'meridian_ai_sid — HttpOnly session cookie issued only when using the explicit server AI proxy transport.',
          'Google AdSense cookies (e.g., __gads, __gpi, IDE when active) — third-party cookies managed by Google for frequency capping, aggregated reporting, and fraud prevention on Non-Personalized Ads (requestNonPersonalizedAds = 1), set only after explicit advertising consent and once real slot IDs are published; never set in Free Local-First mode, in Paid Premium mode, in EEA/UK/CH, or for ages 13–17 on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing screens.',
        ],
      },
      {
        heading: 'Storage Inquiries',
        paragraphs: [
          `If you have questions about browser storage or session cookies used by Vossan AI, email ${OFFICIAL_CONTACT_EMAIL}.`,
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
      'Lists every external infrastructure, AI, payment, advertising, font, and verification service referenced by Vossan AI.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Cloudflare Infrastructure',
        paragraphs: [
          'Vossan AI uses Cloudflare services to host the web application and power optional server-backed features:',
        ],
        bullets: [
          'Cloudflare Pages and Workers for application hosting and API routing.',
          'Cloudflare D1 and Durable Objects for optional Premium cloud accounts, sync storage, leaderboards, and community features.',
          'Cloudflare Turnstile for anti-abuse verification on protected server endpoints.',
          'Cloudflare DNS-over-HTTPS used server-side as part of the SSRF guard when validating custom AI endpoint hostnames.',
          'Cloudflare Workers AI (Llama Guard) for required automated safety screening of Community text — only the text you write is checked (no name, nickname, email, age, or IP); processed by Cloudflare as our infrastructure provider under its terms (zero data retention and no training on standard stateless inference per Cloudflare Workers AI documentation: https://developers.cloudflare.com/workers-ai/platform/data-usage/).',
        ],
      },
      {
        heading: 'Optional AI Providers',
        paragraphs: [
          'External AI requests occur only when the selected provider’s independent eligibility requirements are satisfied, and when you explicitly configure a provider and approve third-party transmission disclosure:',
        ],
        bullets: [
          'Google Gemini API (Advanced (18+)) — governed independently by Google’s Gemini API Additional Terms, which require API users to be 18 or older and exclude restricted regions. Hidden for 13–17 cloud accounts and disabled in restricted regions. Outside EEA/UK/CH, Google may use unpaid/free-tier prompts and responses to improve products and human reviewers may read them; do not submit sensitive or personal data on the free tier.',
          'Custom OpenAI-compatible HTTPS endpoints — evaluated independently under each provider’s own terms. You can connect any custom HTTPS provider once you confirm you meet your chosen provider’s terms (HTTPS-only, SSRF protection, and third-party transmission disclosure always apply).',
        ],
      },
      {
        heading: 'Fonts, Advertising, and Payments',
        paragraphs: [
          'Google Fonts stylesheets load application typography. Google AdSense integration is enabled in source (configured for Non-Personalized Ads only, zero ads for ages 13–17 on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing screens, and EEA/UK/CH blocked at launch) and remains fail-closed with zero ad requests until ad slot IDs are published and the user grants explicit advertising consent.',
          'Stripe will process Paid Premium ($0.99/month — Coming Soon) subscriptions via Stripe Checkout and the Stripe Billing Portal once Paid Premium launches. Vossan AI does not bind a transactional email provider by default and integrates no third-party behavioral analytics SDK.',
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
      'Describes how long local and optional cloud data is kept, how account deletion works, legal-hold and open-report preservation rules, and community retention windows.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Local-First Workspace Data',
        paragraphs: [
          'Data stored locally in your browser remains on your device until in-app controls update or remove it, or you clear site data in your browser settings. Data Management reset controls clear local workspace records in IndexedDB; browser preferences and cookies persist until cleared in browser settings.',
        ],
      },
      {
        heading: 'Server Sessions, Sync Records & Inactive Accounts',
        paragraphs: [
          'For optional server-backed features, Vossan AI enforces the following retention windows:',
        ],
        bullets: [
          'Optional server AI proxy sessions (when explicitly enabled) expire after 24 hours; server-side idempotency entries expire after 10 minutes.',
          'Cloud account authentication sessions expire after 30 days unless revoked earlier via sign-out or device revocation.',
          'Multi-device sync deletion tombstones are retained for 90 days so offline devices can reconcile deletions.',
          'Inactive cloud accounts are scheduled for deletion after 24 months of inactivity, with 30 days advance notice.',
        ],
      },
      {
        heading: 'Cloud Account Deletion & Legal-Hold / Open-Report Exception',
        paragraphs: [
          'When you delete your cloud account from Profile settings, Vossan AI immediately revokes all sessions and devices, clears profile PII and device labels, deletes synced workspace records, E2EE key metadata, and blocks, and removes unreported community posts and comments.',
          'Legal-Hold & Open-Report Exception: Any community post or comment subject to a legal hold or an open moderation report is NOT hard-deleted or overwritten when an account is deleted. Instead, it is immediately soft-hidden from public view while its original content is preserved intact for at least 1 year — including mandatory CSAM/NCMEC preservation under 18 U.S.C. § 2258A(h) — or until the legal hold or report investigation is released. An anonymized deleted-account tombstone is kept only as long as required to preserve that evidence or for the 365-day deletion-receipt window.',
        ],
      },
      {
        heading: 'Community & Moderation Retention Schedule',
        paragraphs: [
          'Community safety and moderation records follow separate retention windows from routine security logs:',
        ],
        bullets: [
          'Moderation & Audit Logs: Retained for 2 years (separate from 90-day routine security and authentication rate-limit logs; never pruned on the 90-day schedule).',
          'Legal-Hold & Open-Report Evidence: Retained intact (hidden from public view) for at least 1 year or until the hold/investigation is released.',
          'Community Strikes: Active for a 90-day rolling window; historical strike records are retained in moderation history.',
          'Community Reports: Retained until resolved, plus moderation audit retention.',
          'User Blocks: Retained until unblocked by the user or upon account deletion.',
          'Unreported User-Deleted Posts & Comments: Soft-deleted and purged after 30 days.',
        ],
      },
      {
        heading: 'Automated Daily Cleanup & Platform Backups',
        paragraphs: [
          'An automated daily server cleanup task runs every day to prune expired records:',
        ],
        bullets: [
          'Expired authentication rate-limit rows are pruned daily.',
          'Routine security and account-lifecycle logs are pruned after a 90-day retention window (moderation audit logs are excluded and kept for 2 years).',
          'Anonymized deleted-account tombstones and deletion receipts without active legal holds or open reports are pruned after 365 days.',
          'Cloudflare database point-in-time recovery backups follow Cloudflare platform recovery windows.',
        ],
      },
      {
        heading: 'Deletion and Retention Inquiries',
        paragraphs: [
          `For questions about local data deletion, cloud account deletion, or retention windows, contact ${OFFICIAL_CONTACT_EMAIL}.`,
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
      'Explains what health data Vossan AI collects, why it is processed, who receives it, age-band rules (local-only for 13–15; opt-in for 16+), leaderboard separation, and your rights to withdraw consent and delete synced health records.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Categories of Consumer Health Data Collected and Sources',
        paragraphs: [
          'Vossan AI collects consumer health data only when you directly enter it into the app: workout logs, nutrition and meal logs (including optional meal photos you scan), posture and wellbeing check-ins, and breathing session logs. By default, all of these records stay locally on your device in your browser’s IndexedDB storage.',
        ],
      },
      {
        heading: 'Purposes of Processing & Age-Band Rules',
        paragraphs: [
          'We process health data strictly for the features you explicitly use: on-device tracking and progress summaries, optional multi-device cloud sync, and optional AI coaching or nutrition scanning when you trigger an AI request.',
          'Age-Band Rules: For ages 13–15, cloud health-data sync is disabled by design — workouts, nutrition, and wellbeing records stay local on-device only and cannot be synced. For ages 16–17 and 18+, cloud health-data sync is off by default and requires a separate, explicit opt-in consent.',
        ],
      },
      {
        heading: 'Who Receives Health Data (Third Parties & Processors)',
        paragraphs: [
          'Vossan AI never sells consumer health data and never uses health data for advertising or behavioral profiling. Health data is shared only with processors needed for features you explicitly invoke:',
        ],
        bullets: [
          'Cloudflare (infrastructure storage and processing) — receives workout, nutrition, and wellbeing sync records only when an eligible 16+ user explicitly opts into cloud health-data sync.',
          'Your Chosen BYOK AI Provider (for example, Google Gemini for eligible 18+ users in supported regions, or a custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms) — receives meal photos or enabled workout/wellbeing context ONLY when you explicitly trigger AI Coach or Nutrition Scanner.',
        ],
      },
      {
        heading: 'Leaderboard Clarification',
        paragraphs: [
          'Your health metrics never appear on the Leaderboard. The Leaderboard displays nickname, level, and verified XP totals only — never raw weight, calories, meal logs, or workout logs. Leaderboard participation requires opt-in and is hidden by default for ages 13–15.',
        ],
      },
      {
        heading: 'Your Consumer Health Data Rights & Consent Withdrawal',
        paragraphs: [
          'You have the right to access, export, delete, and withdraw consent for your consumer health data at any time. Export or reset local records from Data Management, or export/delete your cloud account from Profile.',
          'Immediate Effect of Withdrawing Health-Data Sync Consent: When you turn off health-data sync consent in Profile, Vossan AI immediately stops future health-data sync AND deletes your previously synced cloud workout, nutrition, and wellbeing records from Vossan AI servers while keeping your local on-device IndexedDB records intact.',
          `To exercise health-data rights or ask questions, contact Vossan AI at ${OFFICIAL_CONTACT_EMAIL}.`,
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
      'How to report copyright infringement, how Vossan AI handles takedown notices, and the DMCA designated-agent contact.',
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
      'Rules for the two isolated text-only Community spaces (Teen 13–17 and Adult 18+): who can join, prohibited content, screening, reporting, strikes, and appeals.',
    pendingOperatorItems: [],
    sections: [
      {
        heading: 'Who Can Join and Two Isolated Spaces',
        paragraphs: [
          'Last updated: December 2026. Vossan AI Community is a place to share progress, cheer each other on, and stay accountable for everyone aged 13 and up (or the higher local digital consent age in your jurisdiction).',
          'Community is split into two isolated text-only spaces: Teen (13–17) and Adult (18+). Teens and adults cannot see, comment on, or interact with each other’s posts. Teen spaces are unavailable in Australia and restricted launch regions.',
        ],
        bullets: [
          'You need a Vossan AI cloud account and must be at least 13 years old (or higher local digital consent age).',
          'If you are under 18, a parent or legal guardian must review and agree to our Terms of Service and Privacy Policy on your behalf.',
          'Your display name and handle cannot impersonate staff (reserved words: admin, moderator, vossan, official) or contain contact information such as an email, phone number, URL, or @handle.',
          'The Community is text-only: no images, no links, and no direct messages.',
        ],
      },
      {
        heading: 'What You Can Share',
        paragraphs: [
          'Share text posts and comments about your habits, goals, focus sessions, workouts, and personal growth, along with encouragement, tips, and honest reflections.',
        ],
      },
      {
        heading: 'Not Allowed (Anywhere in the Community, Nicknames Included)',
        paragraphs: [
          'The following are strictly prohibited in posts, comments, and nicknames:',
        ],
        bullets: [
          'Sexual content of any kind. Any sexual content involving minors is reported to the National Center for Missing & Exploited Children (NCMEC) and law enforcement.',
          'Harassment, bullying, threats, or encouraging anyone to harm themselves or others.',
          'Hate speech or attacks based on race, ethnicity, national origin, religion, disability, sex, gender identity, sexual orientation, age, or serious illness.',
          'Content that promotes self-harm, suicide, eating disorders, extreme dieting or fasting, or "pro-ana" ideas.',
          'Promotion of illegal drugs, alcohol, vaping, gambling, or weapons (in teen spaces, any mention that encourages them).',
          'Sharing personal or contact information (yours or anyone else’s): real names, addresses, schools, phone numbers, emails, social handles, or invitations to talk on another app.',
          'Impersonating another person, Vossan AI staff, or a moderator; spam, scams, ads, referral codes, or selling; content you do not have the right to share; or anything illegal.',
          'In Teen (13–17) spaces, posts and comments cannot include body weight, body measurements, or calorie numbers.',
        ],
      },
      {
        heading: 'How Posts Are Screened',
        paragraphs: [
          'Every post, comment, and edit passes an automatic deterministic safety check first (Layer 1). It blocks links, personal/contact information, sexual content, self-harm and eating-disorder promotion, and — in teen spaces — body weight, measurements, and calorie numbers.',
          'Required AI safety screening (Layer 2): After Layer 1, every post, comment, and edit is checked by an AI safety model (Llama Guard) running on Cloudflare Workers AI, our hosting provider. Only the text you write is checked — your name, nickname, email, age, and IP address are not sent. Per Cloudflare’s Workers AI documentation (https://developers.cloudflare.com/workers-ai/platform/data-usage/), standard stateless inference has zero data retention and Cloudflare does not train on Customer Content (processed by Cloudflare as our infrastructure provider under its terms).',
          'If Layer 2 blocks a post or comment, you will see the Community Guidelines category and a short reason so you can edit, plus a "Request human review" action to appeal. If the screening model is temporarily unavailable or times out, your post is held as pending review (hidden from feeds) and retried automatically — unscreened content is never published.',
        ],
      },
      {
        heading: 'Report, Block, and Abuse Contacts',
        paragraphs: [
          'Tap Report on any post, comment, or nickname and choose a reason; reports are private. Tap Block to hide someone’s posts and comments immediately (unblock anytime in Blocked Users).',
        ],
        bullets: [
          'If you think someone is under 13, choose the "Someone may be under 13" report option.',
          `Email ${OFFICIAL_CONTACT_EMAIL} with the subject [ABUSE] or [TAKEDOWN] to report abuse or request takedown.`,
          `Parents or guardians can email ${OFFICIAL_CONTACT_EMAIL} with the subject [PARENT REQUEST] to review or delete a teen’s account.`,
          `To appeal a moderation decision, open Profile > Account Standing and tap Appeal, or email ${OFFICIAL_CONTACT_EMAIL} with the subject [APPEAL]. A person reviews every appeal.`,
        ],
      },
      {
        heading: 'Strikes, Expiry, and Under-13 Removal',
        paragraphs: [
          'Content that breaks these rules may be hidden or removed. Strikes: 1st = warning, 2nd = 24-hour posting pause, 3rd = 7-day suspension, 4th = permanent Community ban. Strikes expire after 90 days. Serious violations (such as sexual content involving minors, threats, or doxxing) lead to an immediate permanent ban and may be reported to authorities. A Community ban never deletes your local workspace, and you can always export your data.',
          'If we learn that an account holder is under 13, we immediately sign out all devices, delete synced records and profile information, and remove posts and comments — except content kept under a legal hold for a mandatory report, which stays hidden with its text preserved intact as evidence.',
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
