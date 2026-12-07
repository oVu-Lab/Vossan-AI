import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { buildApiSecurityHeaders, buildAppSecurityHeaders } from './securityHeaders';

const adsenseOrigin = 'https://pagead2.googlesyndication.com';
const cloudflareAnalyticsScriptOrigin = 'https://static.cloudflareinsights.com';
const cloudflareAnalyticsConnectOrigin = 'https://cloudflareinsights.com';

function directive(csp: string, name: string): string {
  const match = csp
    .split(';')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`${name} `));
  assert.ok(match, `missing ${name} directive`);
  return match;
}

test('app CSP allows only the established AdSense runtime origins', () => {
  const csp = buildAppSecurityHeaders(false)['Content-Security-Policy'];

  assert.equal(
    directive(csp, 'script-src'),
    `script-src 'self' https://challenges.cloudflare.com ${adsenseOrigin} ${cloudflareAnalyticsScriptOrigin}`,
  );
  assert.equal(
    directive(csp, 'frame-src'),
    `frame-src https://challenges.cloudflare.com ${adsenseOrigin}`,
  );
  assert.equal(
    directive(csp, 'connect-src'),
    `connect-src 'self' https://generativelanguage.googleapis.com https://challenges.cloudflare.com ${adsenseOrigin} ${cloudflareAnalyticsConnectOrigin}`,
  );
  assert.equal(directive(csp, 'img-src'), "img-src 'self' data: blob:");

  assert.doesNotMatch(csp, /https:\/\/googleads\.g\.doubleclick\.net/);
  assert.doesNotMatch(csp, /https:\/\/www\.google-analytics\.com/);
  assert.doesNotMatch(csp, /\*/);
  // Fonts are self-hosted: no Google Fonts origins anywhere in the CSP.
  assert.doesNotMatch(csp, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.doesNotMatch(directive(csp, 'script-src'), /unsafe-eval/);
});

test('production and development app CSP differ only by HSTS', () => {
  const development = buildAppSecurityHeaders(false);
  const production = buildAppSecurityHeaders(true);

  assert.equal(production['Content-Security-Policy'], development['Content-Security-Policy']);
  assert.equal(production['Strict-Transport-Security'], 'max-age=31536000; includeSubDomains');
  assert.equal(development['Strict-Transport-Security'], undefined);
});

test('API CSP remains deny-by-default', () => {
  const headers = buildApiSecurityHeaders(true);

  assert.equal(headers['Content-Security-Policy'], "default-src 'none'; frame-ancestors 'none'");
  assert.doesNotMatch(headers['Content-Security-Policy'], /pagead2\.googlesyndication\.com/);
});

test('public/_headers stays synchronized with buildAppSecurityHeaders(true)', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'public/_headers'), 'utf8');
  const rootBlockMatch = raw.match(/^\/\*\r?\n((?:[ \t]+.+\r?\n?)+)/m);
  assert.ok(rootBlockMatch, 'missing /* header block in public/_headers');

  const parsedHeaders: Record<string, string> = {};
  for (const line of rootBlockMatch[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    assert.ok(colon > 0, `invalid header line: ${trimmed}`);
    parsedHeaders[trimmed.slice(0, colon).trim()] = trimmed.slice(colon + 1).trim();
  }

  const expected = buildAppSecurityHeaders(true);
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(parsedHeaders[key], value, `mismatch for header ${key} between public/_headers and securityHeaders.ts`);
  }
});
