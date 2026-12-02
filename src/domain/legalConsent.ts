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

const CURRENT_POLICY_VERSION = '2.0.0';
const CURRENT_MATERIAL_REVISION = 2;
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
      'Privacy contact email address',
      'Final effective date upon launch approval',
      'Data protection officer or regional representative designation',
    ],
    sections: [
      {
        heading: 'Platform Eligibility and Regional Youth Protections',
        paragraphs: [
          'Vossan evaluates platform eligibility using your declared country or region and a data-minimizing age eligibility band rather than collecting full dates of birth or inferring legal jurisdiction from IP geolocation.',
          'Applicable minimum age thresholds and parent or guardian consent rules vary by jurisdiction. Where a jurisdiction requires verifiable parental consent and Vossan does not currently offer a verified guardian-consent workflow, cloud accounts, cloud sync, community spaces, and external AI transmission remain unavailable while strictly local browser storage may remain available where permitted.',
          'When a jurisdiction’s requirements are not yet established in Vossan’s registry, Vossan does not treat unknown rules as permission to process personal data in cloud accounts or external AI providers.',
        ],
      },
      {
        heading: 'Local-First Default Storage',
        paragraphs: [
          'Vossan runs as a Local-First application by default. Your profile, preferences, goals, habits, tasks, calendar events, focus sessions, workouts, meals, reflections, and local AI conversation history are stored inside your browser in IndexedDB under the MeridianLocalDB database.',
          'In Free Local-First mode, Vossan does not automatically upload your workspace records to Vossan servers.',
        ],
      },
      {
        heading: 'Optional Bring-Your-Own-Key (BYOK) AI Features and Provider Eligibility',
        paragraphs: [
          'AI coaching and calibration features are optional and evaluated independently from platform eligibility. Each external AI provider sets its own minimum age, regional availability, and client-application terms.',
        ],
        bullets: [
          'Google Gemini API imposes adult-only (18+) and API client restrictions under Google’s Gemini API Additional Terms; Vossan does not verify Google account age and restricts Gemini integration where client-level terms cannot be satisfied.',
          'User-configured custom OpenAI-compatible HTTPS endpoints require reviewing that provider’s official terms and submitting a local eligibility declaration before connecting; Vossan does not independently verify custom provider declarations.',
          'Before sending workspace data to any eligible third-party AI provider, Vossan also requires separate explicit transmission disclosure approval.',
        ],
      },
      {
        heading: 'Optional Premium Cloud Account and End-to-End Encrypted Sync',
        paragraphs: [
          'If you explicitly enable Premium Mode and register or sign in to a cloud account, Vossan processes your account credentials, device registration metadata, and synced workspace entities through Cloudflare Workers, Cloudflare D1, and Cloudflare Durable Objects.',
          'Sensitive synced categories such as personal reflections and AI coach conversations use client-side AES-256-GCM end-to-end encryption before upload when sensitive sync is enabled.',
        ],
      },
      {
        heading: 'Analytics and Advertising Status',
        paragraphs: [
          'Vossan does not integrate any third-party analytics SDK. Global advertising is disabled in this build, so no advertising scripts are loaded and no advertising cookies are set.',
        ],
      },
      {
        heading: 'Your Data Controls',
        paragraphs: [
          'You can export your local workspace data or clear local browser storage at any time from the Data Management view. If you created an optional Premium cloud account, you can export your cloud account records or permanently delete your cloud account from the Profile and Account settings.',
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
      'Sets the rules for using Vossan in Free Local-First mode and optional Premium preview features, clarifies AI coaching limitations, and outlines BYOK responsibilities.',
    pendingOperatorItems: [
      'Legal entity name of the operator',
      'Registered business or mailing address',
      'Support contact email address',
      'Governing law and dispute venue',
      'Counsel-approved limitation of liability and warranty terms',
      'Final effective date upon launch approval',
    ],
    sections: [
      {
        heading: 'Platform Eligibility and Independent AI Provider Terms',
        paragraphs: [
          'Access to Vossan depends on your declared country or region, your declared age eligibility band, and the specific features you choose to use. Self-declarations do not constitute verified age assurance or verifiable parental consent.',
          'Cloud accounts, multi-device sync, community spaces, and external AI transmission are denied by default if your platform eligibility declaration is missing, outdated, from an unverified jurisdiction, or subject to unfulfilled parent or guardian consent requirements. External AI providers apply separate eligibility rules that are enforced independently from Vossan platform access.',
        ],
      },
      {
        heading: 'Scope of Service',
        paragraphs: [
          'Vossan provides personal productivity, habit tracking, goal planning, reflection, and optional AI coaching tools. The core workspace operates locally in your browser in Free Local-First mode.',
          'Optional Premium preview features, including cloud accounts, multi-device sync, leaderboards, and community posts, are available only if you explicitly enable Premium Mode and create an account.',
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
          'AI-generated coaching replies, plans, reflections, and suggestions are provided strictly for general informational and personal productivity coaching purposes. They are not medical, mental health, financial, tax, or legal advice.',
          'AI outputs may be incomplete or inaccurate. You are solely responsible for reviewing and confirming any action before applying it to your workspace or making real-world decisions.',
        ],
      },
      {
        heading: 'Bring-Your-Own-Key (BYOK) AI Responsibility',
        paragraphs: [
          'When you supply your own API key for Google Gemini or a custom OpenAI-compatible HTTPS endpoint, you are responsible for safeguarding your credentials, complying with your chosen AI provider’s terms, and managing any usage charges billed by that provider.',
        ],
      },
      {
        heading: 'Billing and Subscription Status',
        paragraphs: [
          'No paid billing, checkout flow, or paid subscription processor is currently active in Vossan. Optional Premium features are offered in preview mode without active payment collection.',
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
      'Explains that advertising is currently disabled globally in this build, clarifies build-time site verification files, and describes the consent rules that apply before ads can ever be enabled.',
    pendingOperatorItems: [
      'Decision on whether and when to enable advertising for Free Premium Preview users',
      'Integration and verification of a Google-certified Consent Management Platform for EEA, UK, and Switzerland before enabling ads',
      'Final effective date upon launch approval',
    ],
    sections: [
      {
        heading: 'Current Build Status: Advertising Disabled',
        paragraphs: [
          'The global advertising kill switch is disabled in this build. No advertising scripts are loaded in the browser, no ad network requests are initiated, and no advertisements are displayed anywhere in the application.',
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
          'If advertising is later enabled by the operator, strict product and consent boundaries apply:',
        ],
        bullets: [
          'Advertising will never appear in Free Local-First mode or in Paid Premium tiers.',
          'Advertising can only be considered for Free Premium Preview users who grant explicit opt-in consent.',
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
      'Privacy contact email address for storage inquiries',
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
          'vossan_eligibility_v1 — local cross-tab mirror of your declared jurisdiction, age eligibility band, and custom AI provider declarations.',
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
          'Vossan does not set any advertising or analytics cookies while advertising is disabled. Strictly necessary HttpOnly cookies are issued only when you opt into server-backed features:',
        ],
        bullets: [
          'meridian_auth_sid — HttpOnly session cookie issued only when you register or sign in to an optional Premium cloud account.',
          'meridian_ai_sid — HttpOnly session cookie issued only when using the explicit server AI proxy transport.',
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
          'External AI requests occur only when both platform eligibility and independent provider eligibility are satisfied, and when you explicitly configure a provider and approve third-party transmission disclosure:',
        ],
        bullets: [
          'Google Gemini API — governed by Google’s Gemini API Additional Terms, which require API users to be 18+ and prohibit API clients directed toward or likely to be accessed by users under 18. Restricted in Vossan while client-level contractual compatibility is unresolved.',
          'User-configured custom OpenAI-compatible HTTPS endpoints — governed by that provider’s own terms, subject to a local user eligibility declaration.',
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
          'Vossan currently does not integrate any transactional email service provider, any payment processor or billing gateway, or any third-party product analytics SDK.',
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
          'Data stored locally in your browser (IndexedDB and localStorage) remains on your device indefinitely until you clear it using the in-app Data Management reset controls or clear site data through your browser settings.',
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
          'When you request cloud account deletion via DELETE /api/account, the server hard-deletes associated workspace sync entities, device registrations, E2EE key metadata, sessions, and community records, and anonymizes the underlying user row to prevent account identifier reuse.',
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
