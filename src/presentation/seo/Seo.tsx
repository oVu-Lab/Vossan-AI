import React from 'react';
import { SITE_NAME } from '../marketing/marketingConfig';
import { canonicalUrl, OG_IMAGE_URL, type JsonLd } from './structuredData';

export interface SeoProps {
  /** ≤ 60 characters. */
  title: string;
  /** ≤ 155 characters. */
  description: string;
  /** Route path, e.g. "/pricing". */
  path: string;
  image?: string;
  noindex?: boolean;
  jsonLd?: JsonLd[];
}

/**
 * Per-route metadata using React 19 native metadata hoisting: <title>, <meta> and <link>
 * rendered here are hoisted into <head>. JSON-LD uses a non-executable data block
 * (type="application/ld+json"), so the strict script-src CSP is unaffected.
 */
export const Seo: React.FC<SeoProps> = ({ title, description, path, image = OG_IMAGE_URL, noindex = false, jsonLd = [] }) => {
  const url = canonicalUrl(path);
  return (
    <>
      <title data-prerender>{title}</title>
      <meta data-prerender name="description" content={description} />
      {noindex ? <meta data-prerender name="robots" content="noindex" /> : <link data-prerender rel="canonical" href={url} />}
      <meta data-prerender property="og:type" content="website" />
      <meta data-prerender property="og:site_name" content={SITE_NAME} />
      <meta data-prerender property="og:title" content={title} />
      <meta data-prerender property="og:description" content={description} />
      <meta data-prerender property="og:url" content={url} />
      <meta data-prerender property="og:image" content={image} />
      <meta data-prerender property="og:image:width" content="1200" />
      <meta data-prerender property="og:image:height" content="630" />
      <meta data-prerender name="twitter:card" content="summary_large_image" />
      <meta data-prerender name="twitter:title" content={title} />
      <meta data-prerender name="twitter:description" content={description} />
      <meta data-prerender name="twitter:image" content={image} />
      {jsonLd.map((data, i) => (
        <script
          key={i}
          data-prerender
          type="application/ld+json"
          // JSON data block (not executed). Escape "<" to prevent breaking out of the element.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
        />
      ))}
    </>
  );
};

export const PUBLIC_ROUTE_META = {
  '/about': {
    title: 'About Vossan AI — the private AI Personal OS',
    description:
      'Vossan AI is an independent, local-first AI Personal OS. Learn what it is, what it is not, and how your data and AI keys stay under your control.',
  },
  '/pricing': {
    title: 'Vossan AI Pricing — free local workspace, Paid Premium coming soon',
    description:
      'Free local workspace on your device. Optional hosted sync free with non-personalized ads after consent; ad-free Paid Premium ($0.99/month) coming soon.',
  },
  '/contact': {
    title: 'Contact Vossan AI — support, feedback & privacy',
    description: 'Email Vossan AI for general inquiries, technical support, product feedback, or privacy and data requests.',
  },
  '/legal': {
    title: 'Vossan AI Policy Center — terms, privacy & more',
    description: 'Read the Vossan AI Terms of Service, Privacy Policy and related policies in one public policy center.',
  },
} as const;
