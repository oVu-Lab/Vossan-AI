import assert from 'node:assert/strict';
import test from 'node:test';

import { buildApiSecurityHeaders, buildAppSecurityHeaders } from './securityHeaders';

const adsenseOrigin = 'https://pagead2.googlesyndication.com';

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
    `script-src 'self' https://challenges.cloudflare.com ${adsenseOrigin}`,
  );
  assert.equal(
    directive(csp, 'frame-src'),
    `frame-src https://challenges.cloudflare.com ${adsenseOrigin}`,
  );
  assert.equal(
    directive(csp, 'connect-src'),
    `connect-src 'self' https://generativelanguage.googleapis.com https://challenges.cloudflare.com https://fonts.googleapis.com https://fonts.gstatic.com ${adsenseOrigin}`,
  );
  assert.equal(directive(csp, 'img-src'), "img-src 'self' data: blob:");

  assert.doesNotMatch(csp, /https:\/\/googleads\.g\.doubleclick\.net/);
  assert.doesNotMatch(csp, /https:\/\/www\.google-analytics\.com/);
  assert.doesNotMatch(csp, /\*/);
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
