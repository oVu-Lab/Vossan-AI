#!/usr/bin/env node
/**
 * Cleaned cross-platform Welcome v3 strict-CSP stepTo verification harness.
 *
 * Scope & role:
 * - Runs 6 deterministic WebGL2 frames (desktop dark/light idle/habits/level-burst + mobile dark/light)
 *   plus 16 strict-CSP multi-route smoke checks across /, /welcome, /about, /pricing.
 * - Optional --update-posters regenerates public/assets/welcome/hero-poster-{dark,light}.avif.
 * - Serves as the reference harness for Wave 2 v5.0 R3 verification (e2e/welcome-v5-verify.mjs).
 *
 * Dependency detection order (via ./_shared.mjs):
 * - Playwright: PLAYWRIGHT_MODULE_PATH -> repo/tool node_modules -> global node_modules
 * - Chromium: --chromium= -> PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH -> playwright bundled -> PATH
 * - PNG RGB24 decoder (orange pixel budget): sharp -> ffmpeg (FFMPEG_PATH / PATH)
 * - AVIF encoder (when --update-posters is passed): sharp -> avifenc -> ffmpeg (libsvtav1/libaom-av1)
 *
 * Temporary snapshots default to /tmp/vossan-wave2-artifacts/wave2-v3-snaps (overridable via --snap-dir=).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  decodePngToRgb24,
  detectAvifEncoder,
  detectChromium,
  detectPlaywright,
  detectPngDecoder,
  encodePngToAvif,
  launchSwiftShaderBrowser,
  parseCliFlags,
  resolveArtifactsDir,
  resolveRepoRoot,
  startCspStaticServer,
} from './_shared.mjs';

const MAX_AVIF_BYTES = 60 * 1024;

function failPreflight(message, hint) {
  console.error(`[wave2-v3-verify] PREFLIGHT FAILED: ${message}`);
  if (hint) console.error(`[wave2-v3-verify] Hint: ${hint}`);
  process.exit(1);
}

function makePageTracker(page, label) {
  const consoleErrors = [];
  const pageErrors = [];
  const cspViolations = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (/Content Security Policy|violates the following Content Security Policy/i.test(text)) {
        cspViolations.push(text);
      }
      consoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  return { label, consoleErrors, pageErrors, cspViolations };
}

async function measureOrangePercent(pngPath, repoRoot) {
  const raw = await decodePngToRgb24(pngPath, { repoRoot });
  const totalPixels = Math.floor(raw.length / 3);
  let brightOrangeCount = 0;
  let broadOrangeCount = 0;
  for (let i = 0; i < raw.length; i += 3) {
    const r = raw[i];
    const g = raw[i + 1];
    const b = raw[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 20) continue;
    const sat = d / Math.max(1, max);
    let hue = 0;
    if (max === r) hue = 60 * (((g - b) / d) % 6);
    else if (max === g) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - g) / d + 4);
    if (hue < 0) hue += 360;
    if (hue >= 8 && hue <= 46) {
      if (max >= 120 && d >= 65 && sat >= 0.50) brightOrangeCount++;
      if (max >= 80 && sat >= 0.40) broadOrangeCount++;
    }
  }
  return {
    totalPixels,
    brightOrangeCount,
    brightOrangePct: Number(((brightOrangeCount / totalPixels) * 100).toFixed(4)),
    broadOrangeCount,
    broadOrangePct: Number(((broadOrangeCount / totalPixels) * 100).toFixed(4)),
    orangePct: Number(((brightOrangeCount / totalPixels) * 100).toFixed(4)),
  };
}

async function main() {
  const { flags } = parseCliFlags();
  const repoRoot = resolveRepoRoot(typeof flags.root === 'string' ? flags.root : undefined);
  const snapDir = typeof flags['snap-dir'] === 'string'
    ? path.resolve(flags['snap-dir'])
    : resolveArtifactsDir('wave2-v3-snaps');
  const posterArtifactsDir = resolveArtifactsDir('posters');
  const posterDir = path.join(repoRoot, 'public/assets/welcome');
  const updatePosters = Boolean(flags['update-posters']);
  const explicitChromium = typeof flags.chromium === 'string' ? flags.chromium : undefined;

  // Immediate startup preflight
  const distIndex = path.join(repoRoot, 'dist/index.html');
  const headersFile = path.join(repoRoot, 'public/_headers');
  if (!fs.existsSync(distIndex)) {
    failPreflight(`Missing ${distIndex}`, 'Run "npm run build" before running verification.');
  }
  if (!fs.existsSync(headersFile)) {
    failPreflight(`Missing ${headersFile}`, 'Ensure public/_headers exists in the repository root.');
  }

  const pw = detectPlaywright(repoRoot);
  if (!pw.ok) {
    failPreflight(
      pw.reason,
      'Install playwright-core or set PLAYWRIGHT_MODULE_PATH. Run preflight-env.mjs to inspect readiness.',
    );
  }

  const chromiumInfo = detectChromium(pw.module, explicitChromium);
  if (!chromiumInfo.ok) {
    failPreflight(
      chromiumInfo.reason,
      'Install Playwright Chromium ("npx playwright install chromium") or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.',
    );
  }

  const pngDecoder = detectPngDecoder(repoRoot);
  if (!pngDecoder.ok) {
    failPreflight(
      pngDecoder.detail?.reason || 'No PNG decoder available',
      'Install sharp or ensure ffmpeg is on PATH (or set FFMPEG_PATH) for orange pixel budget measurement.',
    );
  }

  if (updatePosters) {
    const avifEncoder = detectAvifEncoder(repoRoot);
    if (!avifEncoder.ok) {
      failPreflight(
        avifEncoder.detail?.reason || 'No AVIF encoder available for --update-posters',
        'Install sharp, avifenc, or ffmpeg (libsvtav1/libaom-av1), or re-run without --update-posters.',
      );
    }
  }

  fs.mkdirSync(snapDir, { recursive: true });
  if (updatePosters) {
    fs.mkdirSync(posterArtifactsDir, { recursive: true });
    fs.mkdirSync(posterDir, { recursive: true });
  }

  const staticServer = await startCspStaticServer(repoRoot);
  const baseUrl = staticServer.baseUrl;

  let browser = null;
  const report = {
    snapDir,
    frames: {},
    determinism: null,
    orangeBudget: null,
    metrics: {},
    routes: {},
    failures: [],
  };

  try {
    browser = await launchSwiftShaderBrowser(pw.module, chromiumInfo.executablePath);

    async function captureFrame({ name, width, height, theme, timeSec, configure, alsoSavePoster, checkDeterminism }) {
      const ctx = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
        colorScheme: theme,
      });
      const page = await ctx.newPage();
      const tr = makePageTracker(page, name);
      await page.goto(`${baseUrl}/welcome?wxverify=1&wxtier=t2`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.__wxStage), { timeout: 20000 });
      await page.evaluate(async (m) => {
        if (m === 'dark') document.documentElement.classList.add('dark');
        else document.documentElement.classList.remove('dark');
        if (document.fonts?.ready) await document.fonts.ready;
        await window.__wxStage.ready;
      }, theme);

      if (configure) {
        await page.evaluate(configure);
      }

      await page.evaluate(async (t) => {
        await window.__wxStage.stepTo(t);
      }, timeSec);

      const outPath = path.join(snapDir, `${name}.png`);
      const buf1 = await page.screenshot({ path: outPath, fullPage: false });

      if (checkDeterminism) {
        await page.evaluate(async (t) => {
          await window.__wxStage.stepTo(t);
        }, timeSec);
        const buf2 = await page.screenshot({ fullPage: false });
        const exactMatch = Buffer.compare(buf1, buf2) === 0;
        report.determinism = { frame: name, exactMatch, bytes1: buf1.length, bytes2: buf2.length };
        if (!exactMatch) report.failures.push(`Determinism mismatch on ${name}: ${buf1.length} vs ${buf2.length}`);
      }

      const info = await page.evaluate(() => {
        const stageCanvas = document.querySelector('[data-testid="obsidian-prism-backdrop"]');
        const gl = stageCanvas?.getContext('webgl2');
        let uniqueSamples = 0;
        let sampleRange = 0;
        if (gl) {
          const px = new Uint8Array(16 * 16 * 4);
          const cx = Math.max(0, Math.floor(stageCanvas.width * 0.68 - 8));
          const cy = Math.max(0, Math.floor(stageCanvas.height * 0.5 - 8));
          gl.readPixels(cx, cy, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const set = new Set();
          let minL = 255;
          let maxL = 0;
          for (let i = 0; i < px.length; i += 4) {
            set.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
            const lum = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
            if (lum < minL) minL = lum;
            if (lum > maxL) maxL = lum;
          }
          uniqueSamples = set.size;
          sampleRange = Math.round(maxL - minL);
        }

        const h1 = document.querySelector('h1');
        const h1Style = h1 ? getComputedStyle(h1) : null;
        const monoEl = document.querySelector('.wx-hero-os-tag');
        const monoStyle = monoEl ? getComputedStyle(monoEl) : null;
        const h1Px = h1Style ? parseFloat(h1Style.fontSize) : 0;
        const monoPx = monoStyle ? parseFloat(monoStyle.fontSize) : 11;

        const sairaLoaded = Array.from(document.fonts || []).some(
          (f) => f.family.replace(/['"]/g, '') === 'Saira Condensed' && f.status === 'loaded',
        );

        const inlineStyles = document.querySelectorAll('style').length;
        const overflowPx = document.documentElement.scrollWidth - window.innerWidth;

        const launchBtn = document.querySelector('[data-testid="welcome-launch"]');
        const launchRect = launchBtn?.getBoundingClientRect() ?? null;
        const monolithCanvas = document.querySelector('[data-testid="monolith-canvas"]');
        const monolithRect = monolithCanvas?.getBoundingClientRect() ?? null;
        const tryLive = document.querySelector('[data-testid="hero-try-live"]');
        const tryLiveRect = tryLive?.getBoundingClientRect() ?? null;

        const smallControls = [];
        for (const el of document.querySelectorAll('header a, header button, .wx-hero-deck a, .wx-hero-deck button, .wx-channel-wing')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.height < 43.5 || r.width < 43.5) {
            smallControls.push({
              text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24),
              w: Math.round(r.width),
              h: Math.round(r.height),
            });
          }
        }

        const channelWingSizes = Array.from(document.querySelectorAll('.wx-channel-wing')).map((el) => {
          const r = el.getBoundingClientRect();
          return { id: el.getAttribute('data-testid'), w: Math.round(r.width), h: Math.round(r.height) };
        });

        // Computed WCAG 2.2 AA contrast ratios against effective background luminance
        const parseRgb = (s) => {
          const m = s && s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
          return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
        };
        const relLum = ([r, g, b]) => {
          const ch = (v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          };
          return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
        };
        const ratio = (fg, bg) => {
          const l1 = relLum(fg);
          const l2 = relLum(bg);
          return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
        };
        const isDarkHtml = document.documentElement.classList.contains('dark');
        const fallbackBg = isDarkHtml ? [10, 15, 26] : [238, 240, 236];
        const findBg = (el) => {
          let cur = el;
          while (cur && cur !== document.documentElement) {
            const rgb = parseRgb(getComputedStyle(cur).backgroundColor);
            if (rgb && rgb[3] >= 0.75) return rgb;
            cur = cur.parentElement;
          }
          return fallbackBg;
        };
        const checkContrast = (sel, minRatio) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return null;
          const fg = parseRgb(getComputedStyle(el).color);
          if (!fg) return null;
          const bg = findBg(el);
          const val = ratio(fg, bg);
          return { sel, ratio: val, minRatio, pass: val >= minRatio, fg: getComputedStyle(el).color };
        };
        const contrastChecks = [
          checkContrast('.wx-hero-sub', 4.5),
          checkContrast('.wx-hero-os-tag', 4.5),
          checkContrast('.wx-hero-outcome-label', 4.5),
          checkContrast('.wx-hero-outcome-detail', 4.5),
          checkContrast('header nav a', 4.5),
          checkContrast('h1', 3.0),
        ].filter(Boolean);

        const deadEls = document.querySelectorAll(
          '.wx-opening-shutter, .wx-reticle-brackets, .wx-corner, .wx-core-hud, .wx-core-bus, .wx-hero-ghost-num',
        ).length;

        return {
          tier: window.__wxStage.tier,
          attrTier: document.querySelector('.wx-root')?.getAttribute('data-wx-tier'),
          contexts: window.__wxStage.contexts,
          ...window.__wxStage.getStats(),
          uniqueSamples,
          sampleRange,
          h1Opacity: h1Style?.opacity,
          h1Px,
          monoPx,
          scaleRatio: monoPx > 0 ? Number((h1Px / monoPx).toFixed(2)) : 0,
          sairaLoaded,
          inlineStyles,
          overflowPx,
          launchBottom: launchRect ? Math.round(launchRect.bottom) : null,
          tryLiveBottom: tryLiveRect ? Math.round(tryLiveRect.bottom) : null,
          monolithBottom: monolithRect ? Math.round(monolithRect.bottom) : null,
          smallControls,
          channelWingSizes,
          contrastChecks,
          deadEls,
        };
      });

      const orange = await measureOrangePercent(outPath, repoRoot);

      report.frames[name] = {
        ...info,
        orange,
        consoleErrors: tr.consoleErrors,
        pageErrors: tr.pageErrors,
        cspViolations: tr.cspViolations,
      };

      if (!(info.contrastCount > 0)) report.failures.push(`${name}: contrastCount = ${info.contrastCount} (expected > 0)`);
      for (const c of info.contrastChecks) {
        if (!c.pass) report.failures.push(`${name}: contrast FAIL ${c.sel} = ${c.ratio}:1 (< ${c.minRatio}:1, fg=${c.fg})`);
      }
      if (orange.brightOrangePct > 1.5) {
        report.failures.push(`${name}: bright orange ${orange.brightOrangePct}% > 1.5%`);
      }

      if (tr.consoleErrors.length) report.failures.push(`${name}: console errors: ${tr.consoleErrors.join(' | ')}`);
      if (tr.pageErrors.length) report.failures.push(`${name}: page errors: ${tr.pageErrors.join(' | ')}`);
      if (tr.cspViolations.length) report.failures.push(`${name}: CSP violations: ${tr.cspViolations.join(' | ')}`);
      if (info.inlineStyles > 0) report.failures.push(`${name}: inline <style> count = ${info.inlineStyles}`);
      if (info.overflowPx > 0) report.failures.push(`${name}: overflow ${info.overflowPx}px`);
      if (info.contexts !== 2) report.failures.push(`${name}: contexts = ${info.contexts} (expected 2)`);
      if (info.attrTier !== 't2') report.failures.push(`${name}: data-wx-tier = ${info.attrTier} (expected t2)`);
      if (info.uniqueSamples <= 1) report.failures.push(`${name}: StageCanvas center sample is blank/uniform!`);
      if (info.h1Opacity !== '1') report.failures.push(`${name}: H1 opacity = ${info.h1Opacity}`);
      if (!info.sairaLoaded) report.failures.push(`${name}: Saira Condensed font not loaded`);
      if (info.smallControls.length) report.failures.push(`${name}: small controls < 44px: ${JSON.stringify(info.smallControls)}`);
      if (info.deadEls > 0) report.failures.push(`${name}: dead mecha DOM elements found: ${info.deadEls}`);
      if (width >= 1024 && (info.triangles < 2200 || info.triangles > 4200)) {
        report.failures.push(`${name}: desktop tris ${info.triangles} outside [2200, 4200]`);
      }
      if (width >= 1024 && info.bloomPasses !== 4) report.failures.push(`${name}: desktop bloomPasses ${info.bloomPasses} !== 4`);
      if (width >= 1024 && info.scaleRatio < 10) report.failures.push(`${name}: scaleRatio ${info.scaleRatio} < 10`);
      if (width < 640 && info.triangles > 2800) report.failures.push(`${name}: mobile tris ${info.triangles} > 2800`);
      if (width < 640 && info.bloomPasses !== 3) report.failures.push(`${name}: mobile bloomPasses ${info.bloomPasses} !== 3`);
      if (width < 640 && info.launchBottom && info.launchBottom > height) {
        report.failures.push(`${name}: mobile welcome-launch bottom ${info.launchBottom} > ${height}`);
      }
      if (width < 640 && info.monolithBottom && info.monolithBottom > height) {
        report.failures.push(`${name}: mobile monolith-canvas bottom ${info.monolithBottom} > ${height}`);
      }

      if (alsoSavePoster && updatePosters) {
        await page.evaluate(async () => {
          await window.__wxStage.stepTo(8);
          for (const sel of ['header', 'main', 'footer', '[data-wx-opening]']) {
            const el = document.querySelector(sel);
            if (el) el.style.visibility = 'hidden';
          }
          await window.__wxStage.stepTo(8);
        });
        const posterPng = path.join(posterArtifactsDir, `poster-${theme}.png`);
        const avifPath = path.join(posterDir, `hero-poster-${theme}.avif`);
        await page.screenshot({ path: posterPng, fullPage: false });
        const encoded = await encodePngToAvif(posterPng, avifPath, {
          repoRoot,
          maxBytes: MAX_AVIF_BYTES,
        });
        report.metrics[`poster_${theme}_kb`] = Number((encoded.bytes / 1024).toFixed(2));
        report.metrics[`poster_${theme}_encoder`] = `${encoded.encoder} (${encoded.setting})`;
      }

      await ctx.close();
    }

    // 1. 01-1440-dark-idle-t04.png
    await captureFrame({
      name: '01-1440-dark-idle-t04',
      width: 1440,
      height: 900,
      theme: 'dark',
      timeSec: 0.4,
      checkDeterminism: true,
      alsoSavePoster: true,
    });

    // 2. 02-1440-dark-habits-t06.png
    await captureFrame({
      name: '02-1440-dark-habits-t06',
      width: 1440,
      height: 900,
      theme: 'dark',
      timeSec: 0.6,
      configure: async () => {
        document.querySelector('[data-testid="core-satellite-habits"]')?.click();
        await new Promise((r) => setTimeout(r, 40));
        window.__wxStage.setState({ isOpen: true, channel: 'habits', charge: 0, igniteAt: null, channelNonce: 1 });
      },
    });

    // 3. 03-1440-dark-level-burst-t12.png
    await captureFrame({
      name: '03-1440-dark-level-burst-t12',
      width: 1440,
      height: 900,
      theme: 'dark',
      timeSec: 1.2,
      configure: async () => {
        const btn = document.querySelector('[data-testid="core-satellite-level"]');
        const prism = document.querySelector('[data-testid="monolith-canvas"]');
        btn?.click();
        await new Promise((r) => setTimeout(r, 40));
        const vw = window.innerWidth || 1440;
        const vh = window.innerHeight || 900;
        const br = btn?.getBoundingClientRect();
        const pr = prism?.getBoundingClientRect();
        const originX = br ? (br.left + br.width * 0.82) / vw : 0.84;
        const originY = br ? 1 - (br.top + 4) / vh : 0.28;
        const targetX = pr ? (pr.left + pr.width * 0.5) / vw : 0.72;
        const targetY = pr ? 1 - (pr.top + pr.height * 0.5) / vh : 0.52;
        const slashEndX = Math.max(0.46, Math.min(0.96, targetX + (targetX - originX) * 0.78));
        const slashEndY = Math.max(0.12, Math.min(0.90, targetY + (targetY - originY) * 0.78));
        window.__wxStage.setState({ isOpen: true, channel: 'level', igniteAt: null, charge: 0, igniteNonce: 0, channelNonce: 2 });
        window.__wxStage.emitImpact?.({ kind: 'shockwave', originX: targetX, originY: targetY, tone: 'ignite', intensity: 0.92 }, 0.98);
        window.__wxStage.emitImpact?.({ kind: 'sparks', originX: targetX, originY: targetY, angle: Math.atan2(targetY - originY, targetX - originX), tone: 'ignite', intensity: 1.0 }, 1.07);
        window.__wxStage.emitImpact?.({ kind: 'slash', originX, originY, targetX: slashEndX, targetY: slashEndY, tone: 'ignite', intensity: 1.0 }, 1.06);
        window.__wxStage.emitImpact?.({ kind: 'impact', originX: targetX, originY: targetY, tone: 'ignite', intensity: 0.60 }, 1.185);
      },
    });

    // 4. 04-1440-light-idle-t04.png
    await captureFrame({
      name: '04-1440-light-idle-t04',
      width: 1440,
      height: 900,
      theme: 'light',
      timeSec: 0.4,
      alsoSavePoster: true,
    });

    // 5. 05-390-dark-idle-t04.png
    await captureFrame({
      name: '05-390-dark-idle-t04',
      width: 390,
      height: 844,
      theme: 'dark',
      timeSec: 0.4,
    });

    // 6. 06-390-light-idle-t04.png
    await captureFrame({
      name: '06-390-light-idle-t04',
      width: 390,
      height: 844,
      theme: 'light',
      timeSec: 0.4,
    });

    // Assert distinct prism formations across 01 / 02 / 03
    const a1 = report.frames['01-1440-dark-idle-t04']?.coreAngleDeg;
    const a2 = report.frames['02-1440-dark-habits-t06']?.coreAngleDeg;
    const a3 = report.frames['03-1440-dark-level-burst-t12']?.coreAngleDeg;
    report.metrics.formationAngles = { idle: a1, habits: a2, level: a3 };
    if (!(a1 < a2 && a2 < a3)) {
      report.failures.push(`Expected strictly increasing coreAngleDeg idle(${a1}) < habits(${a2}) < level(${a3})`);
    }

    // Assert orange pixel coverage on burst frame <= 1.5%
    const burstPng = path.join(snapDir, '03-1440-dark-level-burst-t12.png');
    report.orangeBudget = await measureOrangePercent(burstPng, repoRoot);
    if (report.orangeBudget.orangePct > 1.5) {
      report.failures.push(`Orange pixel share ${report.orangeBudget.orangePct}% exceeds 1.5% limit!`);
    }

    // Strict CSP multi-route smoke across /, /welcome, /about, /pricing
    for (const route of ['/', '/welcome', '/about', '/pricing']) {
      const viewports = [
        { width: 1440, height: 900, theme: 'dark' },
        { width: 1440, height: 900, theme: 'light' },
        { width: 390, height: 844, theme: 'dark' },
        { width: 360, height: 800, theme: 'dark' },
      ];
      for (const vp of viewports) {
        const key = `${route}@${vp.width}-${vp.theme}`;
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: 1,
          colorScheme: vp.theme,
        });
        const page = await ctx.newPage();
        const tr = makePageTracker(page, key);
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        await page.evaluate((m) => {
          if (m === 'dark') document.documentElement.classList.add('dark');
          else document.documentElement.classList.remove('dark');
        }, vp.theme);
        await page.waitForTimeout(300);
        const metrics = await page.evaluate(() => ({
          path: location.pathname,
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          inlineStyles: document.querySelectorAll('style').length,
          hasH1: Boolean(document.querySelector('h1')),
        }));
        report.routes[key] = {
          ...metrics,
          consoleErrors: tr.consoleErrors.length,
          pageErrors: tr.pageErrors.length,
          cspViolations: tr.cspViolations.length,
        };
        if (metrics.overflowPx > 0) report.failures.push(`route ${key}: overflow ${metrics.overflowPx}px`);
        if (metrics.inlineStyles > 0) report.failures.push(`route ${key}: inline <style> = ${metrics.inlineStyles}`);
        if (tr.consoleErrors.length) report.failures.push(`route ${key}: console errors: ${tr.consoleErrors.join(' | ')}`);
        if (tr.pageErrors.length) report.failures.push(`route ${key}: page errors: ${tr.pageErrors.join(' | ')}`);
        if (tr.cspViolations.length) report.failures.push(`route ${key}: CSP violations: ${tr.cspViolations.join(' | ')}`);
        await ctx.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    await staticServer.close();
  }

  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length > 0) {
    process.exitCode = 1;
  }
}

await main();
