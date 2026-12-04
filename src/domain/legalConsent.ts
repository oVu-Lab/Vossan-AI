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
  | 'data_retention';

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
    effectiveDate: null,
    requiresAffirmativeAcceptance: false,
    summary:
      'Explains how Vossan stores data locally by default, what changes if you enable optional AI providers or optional Premium cloud accounts, and how you can export or delete your data.',
    pendingOperatorItems: [
      'Legal entity name of the operator',
      'Registered business or mailing address',
      'Final effective date upon launch approval',
      'Data protection officer or regional representative designation',
    ],
    sections: [
      {
        heading: 'Feature-Level Eligibility and Third-Party Providers',
        paragraphs: [
          'Vossan does not require a global country, region, or age-band declaration to use its local-first workspace. Eligibility is evaluated only when a specific feature requires it. Vossan does not collect dates of birth and does not infer legal jurisdiction from IP addresses.',
          'Optional cloud accounts, cloud sync, backup, and account deletion use authentication, session, device, and end-to-end encryption protections described below. Vossan does not impose a global age or region gate on those features.',
          'Third-party AI providers apply their own independent eligibility rules. Google Gemini API requires API users to be 18 or older and is subject to Google’s regional restrictions; Vossan asks for a Gemini-specific confirmation when you connect to or use Gemini. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan has verified the provider’s published rules. Vossan does not apply one provider’s age restriction to another provider or to the local workspace.',
          'Premium checkout separately asks for an age-of-majority self-declaration. That declaration is not proof of age and does not replace verification required by Stripe or applicable law. Jurisdiction-specific legal requirements remain subject to operator and legal counsel review.',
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
        heading: 'External Web Services, Analytics, and Advertising Status',
        paragraphs: [
          'Loading the application in a browser involves standard network requests to hosting and asset services such as Cloudflare infrastructure (and Turnstile where server auth protection applies) and Google Fonts for typography. Vossan does not claim that zero network requests leave your device.',
          'Vossan does not integrate any third-party analytics SDK. The Google AdSense integration is configured for site verification, but no AdSense ad units are published for this site, so no advertising scripts are loaded and no advertising cookies are set.',
        ],
      },
      {
        heading: 'Your Data Controls and Privacy Contact',
        paragraphs: [
          'You can export your local workspace as JSON, clear AI chat history, or reset all local IndexedDB workspace records at any time from Data Management. That reset clears the MeridianLocalDB IndexedDB database only; localStorage, sessionStorage, and cookies are not deleted by it, and those keys persist until you clear site data in your browser settings. If you created an optional cloud account, you can export cloud account records or permanently delete your cloud account from Profile settings.',
          `For privacy questions, data-handling inquiries, or rights requests, contact Vossan at ${OFFICIAL_CONTACT_EMAIL}.`,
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
    effectiveDate: null,
    requiresAffirmativeAcceptance: true,
    summary:
      'Sets the rules for using Vossan as an independent AI-powered interface and local-first productivity workspace, clarifies AI provider separation, and explains current plan and billing status.',
    pendingOperatorItems: [
      'Legal entity name of the operator',
      'Registered business or mailing address',
      'Governing law and dispute venue',
      'Counsel-approved limitation of liability and warranty terms',
      'Final effective date upon launch approval',
    ],
    sections: [
      {
        heading: 'Feature-Level Eligibility and Independent AI Provider Terms',
        paragraphs: [
          'Vossan does not require a global country, region, or age-band declaration to use its local-first workspace. Eligibility information is requested only where a specific feature genuinely requires it.',
          'Third-party AI providers apply their own independent eligibility rules. Google Gemini API requires API users to be 18 or older and is subject to Google’s regional restrictions; Vossan asks for a Gemini-specific confirmation when you connect to or use Gemini. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan has verified the provider’s rules. Vossan does not impose one provider’s restrictions on another provider or on the local workspace.',
          'Premium checkout separately requires an age-of-majority self-declaration. It is not proof of age and does not replace verification required by Stripe or applicable law. Jurisdiction-specific requirements remain subject to operator and legal counsel review.',
        ],
      },
      {
        heading: 'Independent Product Identity and Scope of Service',
        paragraphs: [
          'Vossan is an independent AI-powered interface and local-first productivity workspace for organizing workflows, habits, goals, planning, and structured reflection. Vossan is not an AI model provider and is not Google, Gemini, or an official partner of any AI provider.',
          'Core local workflows operate on your device in the Free Plan without requiring an account. Optional cloud features remain separate and off by default unless explicitly enabled where supported.',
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
          'Provider usage charges are completely separate from any Vossan subscription. Any future Vossan paid plan pays only for Vossan’s own features and online services — never for reselling your API key or including third-party AI model usage.',
        ],
      },
      {
        heading: 'Plans, Billing Status, and Purchases by Minors',
        paragraphs: [
          'Premium checkout requires you to confirm that you have reached the age of majority applicable in your jurisdiction. This is a self-declaration, not proof of age or a substitute for verification required by Stripe or applicable law. Where a specific legal or payment-provider requirement applies, that requirement controls.',
          `For general questions, support, or terms inquiries, contact Vossan at ${OFFICIAL_CONTACT_EMAIL}.`,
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
    effectiveDate: null,
    requiresAffirmativeAcceptance: false,
    summary:
      'Explains that the Google AdSense integration is configured for site verification while no ad units are published, so no advertising scripts load or ad requests occur, and describes the consent rules that apply before ads can be served.',
    pendingOperatorItems: [
      'Integration and verification of a Google-certified Consent Management Platform for EEA, UK, and Switzerland before enabling ads',
      'Final effective date upon launch approval',
    ],
    sections: [
      {
        heading: 'Current Build Status: AdSense Integration Enabled, No Ad Units Published',
        paragraphs: [
          'The Google AdSense integration is enabled in this build so that the site can be detected and verified. Enabling the integration is not the same as serving advertisements: no AdSense ad unit (slot) identifiers are published for this site, so every ad placement fails closed before any third-party script is injected.',
          'In this state no advertising scripts load in the browser, no ad network requests are initiated, no advertising cookies are set by Vossan, and no advertisements are displayed anywhere in the application. Advertising requests become technically possible only after the site owner publishes real ad unit identifiers, and even then only for signed-in Free Premium Preview visitors who have explicitly granted advertising consent in Settings.',
          'Whether Google actually serves advertising is additionally controlled by the advertising toggle on the AdSense account itself, which the account owner manages independently of this application. Vossan does not change that account setting and does not suppress or enable ad delivery on the Google side.',
        ],
      },
      {
        heading: 'Static Build-Time Site Verification',
        paragraphs: [
          'Static site verification metadata, specifically the ads.txt file and the google-adsense-account meta tag, may be present for domain ownership verification. These static declarations emit no client JavaScript, set no cookies, and transmit no browser or user data.',
        ],
      },
      {
        heading: 'Future Advertising Rules and Tier Boundaries',
        paragraphs: [
          'Strict product and consent boundaries govern advertising on Vossan, both now and if ad units are later published:',
        ],
        bullets: [
          'Advertising will never appear in Free Local-First mode or in Paid Premium tiers.',
          'Advertising can only appear for Free Premium Preview users who grant explicit opt-in consent, recorded with an explicit decision timestamp.',
          'Users who decline or withdraw consent will not have advertising scripts loaded.',
          'Before any advertising is enabled for users in the EEA, UK, or Switzerland, a Google-certified Consent Management Platform must be integrated and active.',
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
    effectiveDate: null,
    requiresAffirmativeAcceptance: false,
    summary:
      'Provides a factual inventory of browser storage mechanisms, caches, and HttpOnly session cookies used by Vossan.',
    pendingOperatorItems: [
      'Final effective date upon launch approval',
    ],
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
        heading: 'Essential HttpOnly Cookies',
        paragraphs: [
          'Vossan does not set any advertising or analytics cookies in this build, because no AdSense ad units are published and no advertising scripts load. Strictly necessary HttpOnly cookies are issued only when you opt into server-backed features:',
        ],
        bullets: [
          'meridian_auth_sid — HttpOnly session cookie issued only when you register or sign in to an optional cloud account.',
          'meridian_ai_sid — HttpOnly session cookie issued only when using the explicit server AI proxy transport.',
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
    effectiveDate: null,
    requiresAffirmativeAcceptance: false,
    summary:
      'Lists every external infrastructure, AI, font, and verification service currently referenced in the Vossan codebase, and clarifies services that are not integrated.',
    pendingOperatorItems: [
      'Subprocessor notification mechanism once operator entity details are published',
      'Final effective date upon launch approval',
    ],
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
        heading: 'Fonts and Site Verification',
        paragraphs: [
          'Google Fonts stylesheets are referenced in index.html to load application typography. Google AdSense is disabled via the global kill switch; the publisher identifier is present only for static build-time site verification and does not load ad scripts.',
        ],
      },
      {
        heading: 'Services Not Currently Integrated',
        paragraphs: [
          'Vossan does not bind a transactional email provider by default and does not integrate any third-party product analytics SDK. Optional Premium billing code paths integrate Stripe Checkout and the Stripe Customer Portal only when the operator configures them; this build does not verify live billing availability. Stripe processes payment data under its own terms.',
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
    effectiveDate: null,
    requiresAffirmativeAcceptance: false,
    summary:
      'Describes how long local and optional cloud data is kept and how deletion works.',
    pendingOperatorItems: [
      'Approval of proposed 90-day lifecycle audit log retention window',
      'Approval of proposed 365-day deleted-account tombstone retention window',
      'Confirmation of Cloudflare D1 automated backup retention and purge schedule',
      'Final effective date upon launch approval',
    ],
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
        heading: 'Audit Logs, Tombstones, and Platform Backups',
        paragraphs: [
          'Additional server-side retention behavior in the current codebase includes:',
        ],
        bullets: [
          'Security and lifecycle audit logs use a 90-day retention window for cleanup.',
          'Anonymized deleted-account tombstones use a 365-day retention window for cleanup.',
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
