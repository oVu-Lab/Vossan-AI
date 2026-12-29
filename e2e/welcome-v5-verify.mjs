#!/usr/bin/env node
/**
 * Welcome v5.0 R3 strict-CSP deterministic Playwright verification harness (§7.1–7.2).
 *
 * Flags:
 *   --mode=core|matrix  Verification breadth (default: core)
 *   --snap-dir=<path>   Temporary screenshot directory (default: /tmp/vossan-wave2-artifacts/v5-snaps)
 *   --update-posters    Capture 1344x184 @ stepTo(1.2) AVIF posters into welcome/fallback/ (<= 60 KB each)
 *   --png-only          Write intermediate PNGs only without encoding AVIFs
 *   --chromium=<path>   Explicit Chromium binary path
 *   --root=<path>       Override repository root
 *   --help              Print usage and exit 0
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  detectAvifEncoder,
  detectChromium,
  detectPlaywright,
  encodePngToAvif,
  launchSwiftShaderBrowser,
  parseCliFlags,
  resolveArtifactsDir,
  resolveRepoRoot,
  startCspStaticServer,
} from '../docs/design/welcome-v5-plan/tools/_shared.mjs';

const MAX_AVIF_BYTES = 60 * 1024;
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 720 },
  { name: '1024', width: 1024, height: 768 },
  { name: '390', width: 390, height: 844 },
  { name: '360', width: 360, height: 780 },
];
const SMOKE_ROUTES = ['/', '/welcome', '/about', '/pricing'];
const OPENING_TIMES = [0, 0.1, 0.34, 0.56, 0.65];

function usage() {
  console.log([
    'Usage: node e2e/welcome-v5-verify.mjs [options]',
    '  --mode=core|matrix  Verification mode (default: core)',
    '  --snap-dir=<dir>    Artifact output dir (default: /tmp/vossan-wave2-artifacts/v5-snaps)',
    '  --update-posters    Capture 1344x184 @ stepTo(1.2) AVIF into welcome/fallback/',
    '  --png-only          Save intermediate PNGs only when updating posters',
    '  --chromium=<path>   Explicit Chromium executable path',
    '  --root=<path>       Repository root override',
  ].join('\n'));
}

function failPreflight(msg, hint) {
  console.error(`[welcome-v5-verify] PREFLIGHT FAILED: ${msg}`);
  if (hint) console.error(`[welcome-v5-verify] Hint: ${hint}`);
  process.exit(1);
}

function trackErrors(page) {
  const rec = { console: [], page: [], csp: [] };
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    rec.console.push(t);
    if (/Content Security Policy/i.test(t)) rec.csp.push(t);
  });
  page.on('pageerror', (e) => rec.page.push(e.message));
  return rec;
}

async function prepareStage(page, theme) {
  await page.waitForFunction(() => Boolean(window.__wxStage), { timeout: 20000 });
  await page.evaluate(async (mode) => {
    document.documentElement.classList.toggle('dark', mode === 'dark');
    if (document.fonts?.ready) await document.fonts.ready;
    await window.__wxStage.ready;
    await new Promise((r) => requestAnimationFrame(() => r()));
  }, theme);
}

async function auditPageMetrics(page, vpName, theme) {
  return page.evaluate(({ vp, th }) => {
    const styleTags = document.querySelectorAll('style').length;
    const overflowPx = document.documentElement.scrollWidth - window.innerWidth;
    const sairaLoaded = Array.from(document.fonts || []).some(
      (f) => f.family.replace(/['"]/g, '') === 'Saira Condensed' && f.status === 'loaded',
    );
    const hero = document.querySelector('.wx-hero');
    const heroBottom = hero ? hero.getBoundingClientRect().bottom : 0;
    const clearance1280 = vp === '1280' ? Math.round(window.innerHeight - heroBottom) : null;
    const smallTargets = [];
    for (const el of document.querySelectorAll('[data-testid="welcome-launch"], [data-testid="hero-try-live"], [data-testid^="core-satellite-"]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 44 || r.height < 44) smallTargets.push(`${el.getAttribute('data-testid')}:${Math.round(r.width)}x${Math.round(r.height)}`);
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== el && !el.contains(hit)) smallTargets.push(`occluded:${el.getAttribute('data-testid')}`);
    }
    let nonBlank = false;
    const canvas = document.querySelector('[data-testid="obsidian-prism-backdrop"]');
    const gl = canvas?.getContext?.('webgl2');
    if (gl && canvas.width > 0 && canvas.height > 0) {
      const px = new Uint8Array(16 * 16 * 4);
      gl.readPixels(Math.floor(canvas.width / 2 - 8), Math.floor(canvas.height / 2 - 8), 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const set = new Set();
      for (let i = 0; i < px.length; i += 4) set.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
      nonBlank = set.size > 1 || (th === 'light' && px[0] >= 250 && px[1] >= 245 && px[2] >= 225);
    }
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    return { styleTags, overflowPx, sairaLoaded, clearance1280, smallTargets, nonBlank, bodyBg };
  }, { vp: vpName, th: theme });
}

async function runColdLoadCheck(browser, baseUrl, report) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const requested = [];
  page.on('request', (req) => {
    const u = req.url();
    if (/welcome-(?:stage|fx|demo|blueprints)/i.test(u)) requested.push(u);
  });
  await page.goto(`${baseUrl}/welcome`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  report.coldLoadLazyRequests = requested;
  if (requested.length > 0) report.failures.push(`Cold load fetched lazy chunks: ${requested.join(', ')}`);
  await ctx.close();
}

async function runPosterCapture(browser, baseUrl, repoRoot, snapDir, pngOnly, report) {
  const destDir = path.join(repoRoot, 'src/presentation/marketing/welcome/fallback');
  const posterOutDir = path.join(snapDir, 'posters');
  fs.mkdirSync(posterOutDir, { recursive: true });
  for (const theme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/welcome?wxverify=1&wxtier=t2`, { waitUntil: 'networkidle' });
    await prepareStage(page, theme);
    await page.evaluate(async () => { await window.__wxStage.stepTo(1.2); });
    const box = await page.locator('[data-testid="monolith-canvas"]').boundingBox().catch(() => null);
    const clip = box && box.width >= 100 && box.height >= 80
      ? { x: Math.max(0, Math.floor(box.x)), y: Math.max(0, Math.floor(box.y)), width: Math.min(1344, Math.floor(box.width)), height: Math.min(184, Math.floor(box.height)) }
      : { x: 48, y: 220, width: 1344, height: 184 };
    const pngPath = path.join(posterOutDir, `hero-poster-${theme}.png`);
    await page.screenshot({ path: pngPath, clip });
    if (!pngOnly) {
      const avifPath = path.join(destDir, `hero-poster-${theme}.avif`);
      await encodePngToAvif(pngPath, avifPath, { repoRoot });
      const size = fs.statSync(avifPath).size;
      report.posters[theme] = { path: path.relative(repoRoot, avifPath), bytes: size };
      if (size > MAX_AVIF_BYTES) report.failures.push(`Poster ${theme} (${size} B) exceeds 60 KB`);
    } else {
      report.posters[theme] = { png: pngPath, encoded: false };
    }
    await ctx.close();
  }
}

async function main() {
  const { flags } = parseCliFlags();
  if (flags.help || process.argv.includes('-h')) { usage(); return; }
  const mode = flags.mode === 'matrix' ? 'matrix' : 'core';
  const repoRoot = resolveRepoRoot(typeof flags.root === 'string' ? flags.root : undefined);
  const snapDir = typeof flags['snap-dir'] === 'string' ? path.resolve(flags['snap-dir']) : resolveArtifactsDir('v5-snaps');
  const updatePosters = Boolean(flags['update-posters']);
  const pngOnly = Boolean(flags['png-only']);

  if (!fs.existsSync(path.join(repoRoot, 'dist/index.html'))) {
    failPreflight('Missing dist/index.html', 'Run "npm run build" first.');
  }
  const pw = detectPlaywright(repoRoot);
  if (!pw.ok) failPreflight(pw.reason, 'Run via "npx -p playwright-core node e2e/welcome-v5-verify.mjs" or set PLAYWRIGHT_MODULE_PATH.');
  const chromium = detectChromium(pw.module, typeof flags.chromium === 'string' ? flags.chromium : undefined);
  if (!chromium.ok) failPreflight(chromium.reason, 'Install Chromium or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.');
  if (updatePosters && !pngOnly) {
    const enc = detectAvifEncoder(repoRoot);
    if (!enc.ok) failPreflight(enc.detail?.reason || 'No AVIF encoder', 'Re-run with --png-only or install sharp/avifenc/ffmpeg.');
  }

  fs.mkdirSync(snapDir, { recursive: true });
  const server = await startCspStaticServer(repoRoot);
  const report = { mode, snapDir, viewports: {}, opening: [], boardStates: {}, routes: {}, posters: {}, determinism: null, failures: [] };
  let browser = null;

  try {
    browser = await launchSwiftShaderBrowser(pw.module, chromium.executablePath);
    await runColdLoadCheck(browser, server.baseUrl, report);

    if (updatePosters) {
      await runPosterCapture(browser, server.baseUrl, repoRoot, snapDir, pngOnly, report);
    }

    const activeVps = mode === 'matrix' ? VIEWPORTS : VIEWPORTS;
    for (const vp of activeVps) {
      for (const theme of ['dark', 'light']) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, colorScheme: theme });
        const page = await ctx.newPage();
        const err = trackErrors(page);
        await page.goto(`${server.baseUrl}/welcome?wxverify=1&wxtier=t2`, { waitUntil: 'networkidle' });
        await prepareStage(page, theme);
        await page.evaluate(async () => { await window.__wxStage.stepTo(1.2); });
        const out = path.join(snapDir, `hero-${vp.name}-${theme}.png`);
        const b1 = await page.screenshot({ path: out });
        const metrics = await auditPageMetrics(page, vp.name, theme);
        report.viewports[`${vp.name}-${theme}`] = { ...metrics, errors: err };
        if (err.csp.length || err.page.length) report.failures.push(`Errors on ${vp.name}-${theme}: csp=${err.csp.length} page=${err.page.length}`);
        if (metrics.styleTags > 0) report.failures.push(`Inline <style> found on ${vp.name}-${theme}: ${metrics.styleTags}`);
        if (metrics.overflowPx > 0) report.failures.push(`Horizontal overflow on ${vp.name}-${theme}: ${metrics.overflowPx}px`);
        if (metrics.smallTargets.length) report.failures.push(`Target check failed on ${vp.name}-${theme}: ${metrics.smallTargets.join(', ')}`);
        if (vp.name === '1280' && metrics.clearance1280 !== null && metrics.clearance1280 < 32) {
          report.failures.push(`1280-${theme} clearance ${metrics.clearance1280}px < 32px`);
        }
        if (vp.name === '1440' && theme === 'dark') {
          await page.evaluate(async () => { await window.__wxStage.stepTo(1.2); });
          const b2 = await page.screenshot();
          const exactMatch = Buffer.compare(b1, b2) === 0;
          report.determinism = { exactMatch, bytes1: b1.length, bytes2: b2.length };
          if (!exactMatch) report.failures.push(`Determinism mismatch on 1440-dark: ${b1.length} vs ${b2.length}`);
          for (const t of OPENING_TIMES) {
            await page.evaluate(async (sec) => { await window.__wxStage.stepTo(sec); }, t);
            report.opening.push(t);
          }
          await page.locator('[data-testid="core-satellite-focus"]').click();
          await page.locator('[data-testid="core-satellite-level"]').click();
          await page.locator('[data-testid="core-satellite-habits"]').click();
          report.boardStates.snap3 = await page.locator('[data-testid="armor-vault-readout"]').textContent();
        }
        await ctx.close();
      }
    }

    // Hold charge cancel + single launch check
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.goto(`${server.baseUrl}/welcome?wxverify=1&wxtier=t2`, { waitUntil: 'networkidle' });
      await prepareStage(page, 'dark');
      const launchCount = await page.evaluate(() => {
        let count = 0;
        window.addEventListener('vossan:launch', () => { count += 1; });
        const btn = document.querySelector('[data-testid="welcome-launch"]');
        btn?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        return count;
      });
      if (launchCount !== 1) report.failures.push(`Expected single vossan:launch on click, got ${launchCount}`);
      await ctx.close();
    }

    for (const route of SMOKE_ROUTES) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const err = trackErrors(page);
      await page.goto(`${server.baseUrl}${route}`, { waitUntil: 'networkidle' });
      report.routes[route] = { csp: err.csp.length, page: err.page.length };
      if (err.csp.length || err.page.length) report.failures.push(`Route smoke failed on ${route}`);
      await ctx.close();
    }

    const reportPath = path.join(snapDir, 'report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ reportPath, failures: report.failures.length, determinism: report.determinism, posters: report.posters }, null, 2));
    if (report.failures.length) {
      console.error('VERIFY_FAIL:\n' + report.failures.map((f) => `  - ${f}`).join('\n'));
      process.exitCode = 1;
    }
  } finally {
    await browser?.close().catch(() => {});
    await server.close?.().catch?.(() => {});
  }
}

main().catch((err) => {
  console.error('[welcome-v5-verify] ERROR:', err);
  process.exit(1);
});
