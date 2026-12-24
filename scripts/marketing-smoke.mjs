#!/usr/bin/env node
/**
 * Marketing surface smoke check against a production build (dist/).
 * - Serves dist/ with the CSP from public/_headers (so CSP violations surface as console errors)
 *   and Cloudflare-Pages-style routing (dist/<route>/index.html, else SPA index.html).
 * - Visits public routes at 360 / 390 / 1440 px, reports console errors, horizontal overflow,
 *   <title>/description/canonical/og:image/robots, H1 text, and writes screenshots.
 * Usage: node scripts/marketing-smoke.mjs [--reduced-motion] [--out=dir]
 * Requires Playwright (playwright or playwright-core) + Chromium available locally.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const id of ['playwright', 'playwright-core', '/usr/local/lib/node_modules/playwright']) {
    try {
      return require(id);
    } catch {
      /* try next */
    }
  }
  throw new Error('Playwright not found (npm i -D playwright-core && npx playwright install chromium)');
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const args = new Set(process.argv.slice(2));
const reducedMotion = args.has('--reduced-motion');
const outArg = [...args].find((a) => a.startsWith('--out='));
const OUT = outArg ? outArg.slice(6) : path.join(ROOT, 'e2e', 'screenshots', 'marketing');
fs.mkdirSync(OUT, { recursive: true });

const headersRaw = fs.readFileSync(path.join(ROOT, 'public/_headers'), 'utf8');
const csp = (headersRaw.match(/Content-Security-Policy:\s*(.+)/) || [])[1]?.trim();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.avif': 'image/avif', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) {
    const pre = path.join(DIST, url.pathname, 'index.html');
    file = fs.existsSync(pre) ? pre : path.join(DIST, 'index.html');
  }
  const ext = path.extname(file);
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  if (ext === '.html' && csp) headers['Content-Security-Policy'] = csp;
  if (url.pathname === '/sw.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('/* sw disabled in smoke */');
    return;
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const ROUTES = ['/welcome', '/pricing', '/about', '/contact', '/legal', '/features/habits', '/this-does-not-exist'];
const WIDTHS = [
  { w: 360, h: 780 },
  { w: 390, h: 844 },
  { w: 1440, h: 900 },
];

const { chromium } = loadPlaywright();
const browser = await chromium.launch({ headless: true });
const report = [];
for (const vp of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, reducedMotion: reducedMotion ? 'reduce' : 'no-preference', colorScheme: 'dark' });
  for (const route of ROUTES) {
    const page = await ctx.newPage();
    const errors = [];
    const external = new Set();
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.origin !== ORIGIN && !u.protocol.startsWith('data')) external.add(u.origin);
    });
    await page.goto(ORIGIN + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1800);
    const info = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      return {
        title: document.title,
        titles: document.querySelectorAll('title').length,
        description: q('meta[name="description"]')?.getAttribute('content') ?? null,
        canonical: q('link[rel="canonical"]')?.getAttribute('href') ?? null,
        ogImage: q('meta[property="og:image"]')?.getAttribute('content') ?? null,
        robots: q('meta[name="robots"]')?.getAttribute('content') ?? null,
        h1: q('h1')?.innerText ?? null,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        particles: Boolean(q('[data-testid="welcome-particles"]')),
        boot: Boolean(q('[data-testid="welcome-boot-sequence"]')),
      };
    });
    const name = `${route.replace(/\W+/g, '_') || 'root'}-${vp.w}${reducedMotion ? '-rm' : ''}.png`;
    await page.screenshot({ path: path.join(OUT, name), fullPage: false });
    report.push({ route, width: vp.w, ...info, errors, external: [...external] });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
server.close();
console.log(JSON.stringify(report, null, 1));
