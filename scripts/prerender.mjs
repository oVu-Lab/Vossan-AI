import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import { PUBLIC_MARKETING_ROUTES } from '../src/presentation/seo/publicRoutes.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const [
  { WelcomePage },
  { AboutPage, ContactPage, PricingPage },
  { PolicyCenterPage, LegalPolicyDetailPage },
  { FeaturePage, NotFoundPage },
] = await Promise.all([
  import('../src/presentation/pages/WelcomePage.tsx'),
  import('../src/presentation/pages/PublicPages.tsx'),
  import('../src/presentation/pages/LegalPolicyPages.tsx'),
  import('../src/presentation/pages/MarketingPages.tsx'),
]);

const routeElements = [
  React.createElement(Route, { key: '/welcome', path: '/welcome', element: React.createElement(WelcomePage) }),
  React.createElement(Route, { key: '/about', path: '/about', element: React.createElement(AboutPage) }),
  React.createElement(Route, { key: '/contact', path: '/contact', element: React.createElement(ContactPage) }),
  React.createElement(Route, { key: '/pricing', path: '/pricing', element: React.createElement(PricingPage) }),
  React.createElement(Route, { key: '/legal', path: '/legal', element: React.createElement(PolicyCenterPage) }),
  React.createElement(Route, { key: '/legal/:slug', path: '/legal/:slug', element: React.createElement(LegalPolicyDetailPage) }),
  React.createElement(Route, { key: '/features/:slug', path: '/features/:slug', element: React.createElement(FeaturePage) }),
  React.createElement(Route, { key: '*', path: '*', element: React.createElement(NotFoundPage) }),
];

const baseHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const manifestPath = path.join(dist, '.vite/manifest.json');
if (!fs.existsSync(manifestPath)) throw new Error('Vite manifest missing; build the app before prerendering.');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const welcomeCssEntry = Object.values(manifest).find(
  (item) => item.src?.endsWith('presentation/marketing/welcome/welcome.css') || item.name === 'welcome-css',
);
const welcomeCssFile = welcomeCssEntry?.file?.endsWith('.css')
  ? welcomeCssEntry.file
  : welcomeCssEntry?.css?.[0];
if (!welcomeCssFile) {
  throw new Error('Could not resolve emitted welcome.css asset from dist/.vite/manifest.json');
}
const welcomeCssHref = `/${welcomeCssFile.replace(/^\/+/, '')}`;
const wxMetaTag = `<meta name="wx-route-css" content="${welcomeCssHref}">`;
const welcomeRouteCssLink = `<link rel="stylesheet" href="${welcomeCssHref}" data-route-css="welcome">`;

// Update dist/index.html (SPA shell) with wx-route-css meta (never data-prerender)
if (!baseHtml.includes('name="wx-route-css"')) {
  fs.writeFileSync(path.join(dist, 'index.html'), baseHtml.replace('</head>', `    ${wxMetaTag}\n  </head>`));
}

// Primary font preloads are owned exclusively by vite.config.ts preload-primary-fonts plugin.
if (!baseHtml.includes('plus-jakarta-sans-latin-wght-normal-') || !baseHtml.includes('jetbrains-mono-latin-wght-normal-')) {
  throw new Error('Expected primary font preloads from Vite preload-primary-fonts plugin in dist/index.html.');
}
const displayFontRel = 'fonts/saira-condensed-latin-700-normal.woff2';
const displayFontAbs = path.join(dist, displayFontRel);
if (!fs.existsSync(displayFontAbs)) {
  throw new Error(`Expected self-hosted display font at dist/${displayFontRel}`);
}
if (fs.statSync(displayFontAbs).size > 25 * 1024) {
  throw new Error(`Display font dist/${displayFontRel} exceeds 25 KB budget.`);
}
const displayFontPreload = `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${displayFontRel}">`;
const htmlTemplate = baseHtml.includes('name="wx-route-css"')
  ? baseHtml
  : baseHtml.replace('</head>', `    ${wxMetaTag}\n  </head>`);

function assertUniqueFontPreloads(html, routeLabel) {
  const hrefs = [...html.matchAll(/<link\b[^>]*rel="preload"[^>]*as="font"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  for (const href of hrefs) {
    if (seen.has(href)) throw new Error(`Duplicate font preload ${href} on ${routeLabel}`);
    seen.add(href);
  }
  const hasDisplay = hrefs.some((h) => h.includes('saira-condensed-latin-700-normal'));
  if (routeLabel === '/welcome' && !hasDisplay) {
    throw new Error('Missing Saira Condensed display font preload on /welcome');
  }
  if (routeLabel !== '/welcome' && hasDisplay) {
    throw new Error(`Unexpected Saira Condensed display font preload on ${routeLabel}`);
  }
}

function extractPrerenderHead(markup) {
  const tags = [];
  const patterns = [
    /<(?:meta|link)\b[^>]*\bdata-prerender(?:="")?[^>]*\/?>/g,
    /<(title|script)\b[^>]*\bdata-prerender(?:="")?[^>]*>[\s\S]*?<\/\1>/g,
  ];
  let body = markup;
  for (const pattern of patterns) {
    body = body.replace(pattern, (tag) => {
      tags.push(tag);
      return '';
    });
  }
  return { body, head: tags.join('\n') };
}

for (const route of PUBLIC_MARKETING_ROUTES) {
  const rendered = renderToString(
    React.createElement(
      StaticRouter,
      { location: route },
      React.createElement(Routes, null, routeElements),
    ),
  );
  const { body, head } = extractPrerenderHead(rendered);
  if (!head.includes('data-prerender')) throw new Error(`No prerendered SEO head generated for ${route}`);
  const routeSpecificHead = route === '/welcome' ? `${welcomeRouteCssLink}\n${displayFontPreload}\n${head}` : head;
  const routeHtml = htmlTemplate
    .replace(/<title data-default-seo>[\s\S]*?<\/title>\s*/, '')
    .replace(/<meta data-default-seo[^>]*\/>\s*/g, '')
    .replace('</head>', `${routeSpecificHead}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  if (route !== '/welcome' && routeHtml.includes('data-route-css="welcome"')) {
    throw new Error(`Unexpected welcome route stylesheet injected on ${route}`);
  }
  assertUniqueFontPreloads(routeHtml, route);
  const destination = path.join(dist, route.slice(1), 'index.html');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, routeHtml);
}

const notFoundMarkup = renderToString(
  React.createElement(
    StaticRouter,
    { location: '/not-found' },
    React.createElement(NotFoundPage),
  ),
);
const { body: notFoundBody, head: notFoundHead } = extractPrerenderHead(notFoundMarkup);
const notFoundHtml = htmlTemplate
  .replace(/<title data-default-seo>[\s\S]*?<\/title>\s*/, '')
  .replace(/<meta data-default-seo[^>]*\/>\s*/g, '')
  .replace('</head>', `${notFoundHead}\n  </head>`)
  .replace('<div id="root"></div>', `<div id="root">${notFoundBody}</div>`);
fs.writeFileSync(path.join(dist, '404.html'), notFoundHtml);
assertUniqueFontPreloads(notFoundHtml, '/404');

console.log(`Prerendered ${PUBLIC_MARKETING_ROUTES.length} public routes and 404.html`);
