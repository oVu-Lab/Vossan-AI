/**
 * Lightweight Legal Policy Navigation Metadata (L0 Domain).
 *
 * Pure TypeScript only — zero imports from application, infrastructure, server,
 * presentation, bootstrap, React, Dexie, or the full LEGAL_POLICY_CATALOG prose.
 * Kept separate so public landing bundles (/welcome) can render footer links
 * without pulling full policy copy into the initial JS payload.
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

export interface LegalPolicyNavItem {
  readonly id: LegalPolicyId;
  readonly slug: string;
  readonly route: string;
  readonly shortTitle: string;
}

export const OFFICIAL_CONTACT_EMAIL = 'vossan.contact@gmail.com';
export const CURRENT_POLICY_VERSION = '3.0.0';

export const LEGAL_POLICY_NAV_ITEMS: readonly LegalPolicyNavItem[] = [
  { id: 'privacy', slug: 'privacy', route: '/legal/privacy', shortTitle: 'Privacy' },
  { id: 'terms', slug: 'terms', route: '/legal/terms', shortTitle: 'Terms' },
  { id: 'advertising', slug: 'advertising', route: '/legal/advertising', shortTitle: 'Advertising' },
  { id: 'cookies', slug: 'cookies', route: '/legal/cookies', shortTitle: 'Cookies & Storage' },
  { id: 'third_party_services', slug: 'third-party-services', route: '/legal/third-party-services', shortTitle: 'Third-Party Services' },
  { id: 'data_retention', slug: 'data-retention', route: '/legal/data-retention', shortTitle: 'Data Retention' },
  { id: 'health_data', slug: 'health-data', route: '/legal/health-data', shortTitle: 'Health Data' },
  { id: 'copyright', slug: 'copyright', route: '/legal/copyright', shortTitle: 'Copyright' },
  { id: 'community_guidelines', slug: 'community-guidelines', route: '/legal/community-guidelines', shortTitle: 'Community Guidelines' },
] as const;
