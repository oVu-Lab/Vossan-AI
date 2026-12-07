import { FAQ_ITEMS } from '../marketing/faqData';
import { GITHUB_URL, POSITIONING, SITE_NAME, SITE_ORIGIN } from '../marketing/marketingConfig';

export type JsonLd = Record<string, unknown>;

export const OG_IMAGE_URL = `${SITE_ORIGIN}/og/vossan-og.png`;

export function canonicalUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${SITE_ORIGIN}${clean === '/' ? '' : clean}`;
}

export function buildSoftwareApplicationJsonLd(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE_NAME,
    description: POSITIONING.sub,
    url: canonicalUrl('/welcome'),
    image: OG_IMAGE_URL,
    applicationCategory: 'LifestyleApplication',
    operatingSystem: 'Web, Android, iOS (PWA)',
    offers: [
      { '@type': 'Offer', name: 'Free Plan', price: '0', priceCurrency: 'USD' },
      { '@type': 'Offer', name: 'Free Premium', price: '0', priceCurrency: 'USD' },
      {
        '@type': 'Offer',
        name: 'Paid Premium',
        price: '0.99',
        priceCurrency: 'USD',
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: '0.99',
          priceCurrency: 'USD',
          billingDuration: 'P1M',
          unitText: 'MONTH',
        },
      },
    ],
  };
}

export function buildOrganizationJsonLd(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: SITE_ORIGIN,
    logo: `${SITE_ORIGIN}/pwa-512x512.png`,
    sameAs: [GITHUB_URL],
  };
}

export function buildFaqJsonLd(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

export function buildBreadcrumbJsonLd(items: ReadonlyArray<{ name: string; path: string }>): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}
