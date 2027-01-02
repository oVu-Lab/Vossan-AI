#!/usr/bin/env node
/**
 * 10-second remote/local environment preflight for Welcome v3/v5 visual & poster tasks.
 *
 * Guarantees:
 * - ZERO network calls and ZERO package installations.
 * - Probes Node/npm, dist/index.html + public/_headers, Playwright, Chromium, SwiftShader WebGL2
 *   offscreen rendering (8s hard timeout), AVIF encoders (sharp -> avifenc -> ffmpeg), and PNG decoders.
 * - Emits a single clean JSON report classifying the environment into:
 *     FULL_VISUAL_AND_POSTER | VISUAL_ONLY_NO_AVIF | CODE_AND_CI_ONLY
 * - Exits 0 by default; exits 2 only when --strict is passed and mode !== FULL_VISUAL_AND_POSTER.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  detectAvifEncoder,
  detectChromium,
  detectCliBinary,
  detectPlaywright,
  detectPngDecoder,
  launchSwiftShaderBrowser,
  parseCliFlags,
  resolveArtifactsDir,
  resolveRepoRoot,
} from './_shared.mjs';

const WEBGL_PROBE_TIMEOUT_MS = 8000;

function checkNodeVersion() {
  const raw = process.versions.node || '0.0.0';
  const [major = 0, minor = 0, patch = 0] = raw.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const ok = major >= 22;
  return {
    ok,
    version: raw,
    required: '>=22.0.0',
    major,
    minor,
    patch,
    reason: ok ? null : `Node ${raw} is older than required >=22.0.0`,
  };
}

function checkRepoFiles(repoRoot) {
  const distIndexPath = path.join(repoRoot, 'dist/index.html');
  const headersPath = path.join(repoRoot, 'public/_headers');
  const distOk = fs.existsSync(distIndexPath);
  const headersOk = fs.existsSync(headersPath);
  let hasCsp = false;
  if (headersOk) {
    try {
      const content = fs.readFileSync(headersPath, 'utf8');
      hasCsp = /Content-Security-Policy:\s*.+/.test(content);
    } catch {
      hasCsp = false;
    }
  }
  return {
    dist: {
      ok: distOk,
      path: distIndexPath,
      reason: distOk ? null : 'dist/index.html missing; run "npm run build" before visual checks',
    },
    headers: {
      ok: headersOk && hasCsp,
      exists: headersOk,
      hasCsp,
      path: headersPath,
      reason: !headersOk
        ? 'public/_headers missing'
        : (!hasCsp ? 'Content-Security-Policy line not found in public/_headers' : null),
    },
  };
}

async function probeSwiftShaderWebgl2(playwrightMod, executablePath) {
  const startedAt = Date.now();
  let browser = null;
  let timer = null;
  let timedOut = false;

  const runProbe = async () => {
    browser = await launchSwiftShaderBrowser(playwrightMod, executablePath);
    const context = await browser.newContext({ viewport: { width: 128, height: 128 } });
    const page = await context.newPage();
    await page.setContent('<!doctype html><html><body><canvas id="c" width="16" height="16"></canvas></body></html>');

    const result = await page.evaluate(() => {
      const canvas = document.getElementById('c');
      const gl = canvas ? canvas.getContext('webgl2', { preserveDrawingBuffer: true }) : null;
      if (!gl) {
        return {
          ok: false,
          hasWebgl2: false,
          renderer: null,
          unmaskedRenderer: null,
          redPixel: null,
          redPixelVerified: false,
          reason: 'canvas.getContext("webgl2") returned null',
        };
      }

      const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = gl.getParameter(gl.RENDERER) || null;
      const unmaskedRenderer = debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) : null;

      gl.viewport(0, 0, 16, 16);
      gl.clearColor(1, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.finish();

      const px = new Uint8Array(4);
      gl.readPixels(8, 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const redPixel = Array.from(px);
      const redPixelVerified = px[0] >= 250 && px[1] <= 5 && px[2] <= 5 && px[3] >= 250;

      return {
        ok: redPixelVerified,
        hasWebgl2: true,
        renderer,
        unmaskedRenderer,
        redPixel,
        redPixelVerified,
        reason: redPixelVerified ? null : `Unexpected readPixels RGBA [${redPixel.join(', ')}]`,
      };
    });

    await context.close();
    return result;
  };

  try {
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new Error(`SwiftShader WebGL2 probe timed out after ${WEBGL_PROBE_TIMEOUT_MS}ms`));
      }, WEBGL_PROBE_TIMEOUT_MS);
    });

    const probeResult = await Promise.race([runProbe(), timeoutPromise]);
    return {
      ...probeResult,
      skipped: false,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      hasWebgl2: false,
      renderer: null,
      unmaskedRenderer: null,
      redPixel: null,
      redPixelVerified: false,
      durationMs: Date.now() - startedAt,
      reason: err?.message || String(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
    if (browser) {
      try {
        await Promise.race([
          browser.close(),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      } catch {
        // ignore close error
      }
      if (timedOut) {
        try {
          browser.process?.()?.kill('SIGKILL');
        } catch {
          // ignore kill error
        }
      }
    }
  }
}

async function main() {
  const startedAt = Date.now();
  const { flags } = parseCliFlags();
  const strict = Boolean(flags.strict);
  const explicitRoot = typeof flags.root === 'string' ? flags.root : undefined;
  const explicitChromium = typeof flags.chromium === 'string' ? flags.chromium : undefined;

  const repoRoot = resolveRepoRoot(explicitRoot);
  const artifactsDir = resolveArtifactsDir();

  const nodeCheck = checkNodeVersion();
  const npmCheck = detectCliBinary('npm');
  const repoFiles = checkRepoFiles(repoRoot);
  const pwCheck = detectPlaywright(repoRoot);
  const chromiumCheck = detectChromium(pwCheck.module, explicitChromium);
  const avifEncoder = detectAvifEncoder(repoRoot);
  const pngDecoder = detectPngDecoder(repoRoot);

  const webgl2Check = (pwCheck.ok && chromiumCheck.ok)
    ? await probeSwiftShaderWebgl2(pwCheck.module, chromiumCheck.executablePath)
    : {
        ok: false,
        skipped: true,
        hasWebgl2: false,
        renderer: null,
        unmaskedRenderer: null,
        redPixel: null,
        redPixelVerified: false,
        durationMs: 0,
        reason: !pwCheck.ok ? 'Skipped: Playwright module unavailable' : 'Skipped: Chromium executable unavailable',
      };

  const visualReady = Boolean(pwCheck.ok && chromiumCheck.ok && webgl2Check.ok);
  let mode = 'CODE_AND_CI_ONLY';
  let guidance = 'Playwright, Chromium, or SwiftShader WebGL2 is unavailable. Skip browser/poster tasks, never install-loop, and record [PENDING_LOCAL_VISUAL_AND_POSTER] in WAVE2_HANDOFF.md.';

  if (visualReady && avifEncoder.ok) {
    mode = 'FULL_VISUAL_AND_POSTER';
    guidance = 'Playwright, Chromium SwiftShader WebGL2, and AVIF encoding are ready for full visual verification and poster generation.';
  } else if (visualReady && !avifEncoder.ok) {
    mode = 'VISUAL_ONLY_NO_AVIF';
    guidance = 'Playwright and SwiftShader WebGL2 are ready for visual checks and PNG captures (--png-only), but AVIF poster encoding requires sharp, avifenc, or ffmpeg (libsvtav1/libaom-av1).';
  }

  const report = {
    mode,
    guidance,
    strict,
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    platform: process.platform,
    arch: process.arch,
    repoRoot,
    artifactsDir,
    checks: {
      node: nodeCheck,
      npm: npmCheck,
      dist: repoFiles.dist,
      headers: repoFiles.headers,
      playwright: {
        ok: pwCheck.ok,
        source: pwCheck.source,
        reason: pwCheck.reason,
      },
      chromium: chromiumCheck,
      webgl2: webgl2Check,
      avifEncoder,
      pngDecoder,
    },
  };

  console.log(JSON.stringify(report, null, 2));

  if (strict && mode !== 'FULL_VISUAL_AND_POSTER') {
    process.exitCode = 2;
  }
}

await main();
