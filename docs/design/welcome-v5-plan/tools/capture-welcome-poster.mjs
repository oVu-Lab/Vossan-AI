#!/usr/bin/env node
/**
 * Cross-platform Welcome hero WebGL2 poster capture & AVIF encoder.
 *
 * Dependency detection order (via ./_shared.mjs):
 * - Playwright: PLAYWRIGHT_MODULE_PATH -> repo/tool node_modules -> global node_modules
 * - Chromium: --chromium= -> PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH -> playwright bundled -> PATH
 * - AVIF encoder (unless --png-only): sharp (native AVIF) -> avifenc -> ffmpeg (libsvtav1/libaom-av1)
 *
 * Temporary PNGs default to /tmp/vossan-wave2-artifacts/posters (or VOSSAN_ARTIFACTS_DIR/posters).
 *
 * CLI flags:
 *   --step=<num>       Deterministic stepTo(t) timestamp in seconds (default: 8; v5.0 R3 §5.6 uses 1.2)
 *   --clip=x,y,w,h     Optional screenshot clip rect in CSS pixels (e.g. for v5 §5.6 1344x184 canvas)
 *   --dest-dir=<path>  AVIF output directory (default: public/assets/welcome relative to repo root)
 *   --out-dir=<path>   Intermediate PNG / dry-run directory (default: /tmp/vossan-wave2-artifacts/posters)
 *   --png-only         Capture intermediate PNGs only; do not encode or write AVIF files
 *   --dry-run          Write AVIF files into --out-dir instead of --dest-dir (never mutates repo)
 *   --root=<path>      Override repository root
 *   --chromium=<path>  Explicit Chromium executable path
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
} from './_shared.mjs';

const MAX_AVIF_BYTES = 60 * 1024;

function printUsage() {
  console.log([
    'Usage: node capture-welcome-poster.mjs [options]',
    '',
    'Options:',
    '  --step=<num>       stepTo(t) timestamp in seconds (default: 8)',
    '  --clip=x,y,w,h     Optional screenshot clip rectangle',
    '  --dest-dir=<path>  AVIF output dir (default: public/assets/welcome)',
    '  --out-dir=<path>   Artifacts PNG / dry-run dir (default: /tmp/vossan-wave2-artifacts/posters)',
    '  --png-only         Save PNGs to artifacts dir only without encoding AVIFs',
    '  --dry-run          Write encoded AVIFs to --out-dir instead of --dest-dir',
    '  --root=<path>      Override repo root',
    '  --chromium=<path>  Explicit Chromium executable path',
    '  --help             Show this message',
  ].join('\n'));
}

function parseClipFlag(raw) {
  if (!raw || raw === true) return null;
  const parts = String(raw).split(',').map((v) => Number(v.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || parts[2] <= 0 || parts[3] <= 0) {
    throw new Error(`Invalid --clip="${raw}". Expected "x,y,w,h" with finite numbers and w,h > 0.`);
  }
  const [x, y, width, height] = parts;
  return { x, y, width, height };
}

function failPreflight(message, hint) {
  console.error(`[capture-welcome-poster] PREFLIGHT FAILED: ${message}`);
  if (hint) console.error(`[capture-welcome-poster] Hint: ${hint}`);
  process.exit(1);
}

async function main() {
  const { flags } = parseCliFlags();
  if (flags.help || process.argv.includes('-h')) {
    printUsage();
    return;
  }

  const repoRoot = resolveRepoRoot(typeof flags.root === 'string' ? flags.root : undefined);
  const stepSec = flags.step !== undefined ? Number(flags.step) : 8;
  if (!Number.isFinite(stepSec) || stepSec < 0) {
    failPreflight(`Invalid --step value: ${flags.step}`, 'Pass a non-negative number, e.g. --step=8 or --step=1.2.');
  }

  let clip = null;
  try {
    clip = parseClipFlag(flags.clip);
  } catch (err) {
    failPreflight(err.message);
  }

  const pngOnly = Boolean(flags['png-only']);
  const dryRun = Boolean(flags['dry-run']);
  const outDir = typeof flags['out-dir'] === 'string'
    ? path.resolve(flags['out-dir'])
    : resolveArtifactsDir('posters');
  const destDir = typeof flags['dest-dir'] === 'string'
    ? (path.isAbsolute(flags['dest-dir']) ? flags['dest-dir'] : path.resolve(repoRoot, flags['dest-dir']))
    : path.join(repoRoot, 'public/assets/welcome');
  const avifOutDir = dryRun ? outDir : destDir;

  // Immediate startup preflight
  const distIndex = path.join(repoRoot, 'dist/index.html');
  const headersFile = path.join(repoRoot, 'public/_headers');
  if (!fs.existsSync(distIndex)) {
    failPreflight(`Missing ${distIndex}`, 'Run "npm run build" before capturing posters.');
  }
  if (!fs.existsSync(headersFile)) {
    failPreflight(`Missing ${headersFile}`, 'Ensure public/_headers exists in the repository root.');
  }

  const pw = detectPlaywright(repoRoot);
  if (!pw.ok) {
    failPreflight(
      pw.reason,
      'Install playwright-core or set PLAYWRIGHT_MODULE_PATH. Run preflight-env.mjs to inspect environment readiness.',
    );
  }

  const explicitChromium = typeof flags.chromium === 'string' ? flags.chromium : undefined;
  const chromiumInfo = detectChromium(pw.module, explicitChromium);
  if (!chromiumInfo.ok) {
    failPreflight(
      chromiumInfo.reason,
      'Install Playwright Chromium ("npx playwright install chromium") or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.',
    );
  }

  if (!pngOnly) {
    const encoderInfo = detectAvifEncoder(repoRoot);
    if (!encoderInfo.ok) {
      failPreflight(
        encoderInfo.detail?.reason || 'No AVIF encoder available',
        'Install sharp, avifenc, or ffmpeg (with libsvtav1 or libaom-av1), or re-run with --png-only.',
      );
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  if (!pngOnly) {
    fs.mkdirSync(avifOutDir, { recursive: true });
  }

  const staticServer = await startCspStaticServer(repoRoot);
  let browser = null;

  try {
    browser = await launchSwiftShaderBrowser(pw.module, chromiumInfo.executablePath);

    for (const mode of ['dark', 'light']) {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: mode,
      });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => console.error(`[${mode}] pageerror:`, err.message));

      await page.goto(`${staticServer.baseUrl}/welcome?wxverify=1&wxtier=t2`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.__wxStage), { timeout: 20000 });
      await page.evaluate(async ({ m, t }) => {
        if (m === 'dark') document.documentElement.classList.add('dark');
        else document.documentElement.classList.remove('dark');
        if (document.fonts?.ready) await document.fonts.ready;
        await window.__wxStage.ready;
        await window.__wxStage.stepTo(t);
        // Hide DOM chrome/text with visibility:hidden so layout rects (monolith-canvas) stay exact
        for (const sel of ['header', 'main', 'footer', '[data-wx-opening]']) {
          const el = document.querySelector(sel);
          if (el) el.style.visibility = 'hidden';
        }
        await window.__wxStage.stepTo(t);
      }, { m: mode, t: stepSec });

      const pngPath = path.join(outDir, `poster-${mode}.png`);
      const screenshotOptions = { path: pngPath, fullPage: false };
      if (clip) screenshotOptions.clip = clip;
      await page.screenshot(screenshotOptions);

      const stats = await page.evaluate(() => ({
        tier: window.__wxStage.tier,
        contexts: window.__wxStage.contexts,
        ...window.__wxStage.getStats(),
      }));
      console.log(`[${mode}] stage stats (step=${stepSec}):`, stats);
      console.log(`[${mode}] wrote PNG ${pngPath}`);

      if (!pngOnly) {
        const avifPath = path.join(avifOutDir, `hero-poster-${mode}.avif`);
        const encoded = await encodePngToAvif(pngPath, avifPath, {
          repoRoot,
          maxBytes: MAX_AVIF_BYTES,
        });
        const kb = (encoded.bytes / 1024).toFixed(2);
        const budgetTag = encoded.withinBudget ? 'within 60 KB budget' : 'EXCEEDS 60 KB budget';
        console.log(
          `[${mode}] wrote ${avifPath}: ${kb} KB (${encoded.encoder}, ${encoded.setting}, ${budgetTag})`,
        );
      }

      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    await staticServer.close();
  }
}

await main();
