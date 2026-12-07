import { LEGAL_POLICY_CATALOG } from '../../domain/legalConsent';
import { FEATURE_MODULES } from '../marketing/featuresData';
import { SITE_ORIGIN } from '../marketing/marketingConfig';

export { SITE_ORIGIN };

export const PUBLIC_MARKETING_ROUTES = [
  '/welcome',
  '/pricing',
  '/about',
  '/contact',
  '/legal',
  ...LEGAL_POLICY_CATALOG.map((policy) => `/legal/${policy.slug}`),
  ...FEATURE_MODULES.map((feature) => `/features/${feature.slug}`),
] as const;

export function canonicalPublicUrl(route: string): string {
  const path = route.startsWith('/') ? route : `/${route}`;
  return `${SITE_ORIGIN}${path}`;
}
