/**
 * Shared cross-platform helpers for Welcome v3/v5 visual verification and poster capture.
 *
 * Cross-platform design:
 * - Pure ESM (.mjs) using only Node built-in static imports; optional third-party packages
 *   (playwright / playwright-core / @playwright/test / sharp) are resolved dynamically via
 *   createRequire inside functions so tsc --noEmit, Vite, and dependency-cruiser stay clean.
 * - Zero hardcoded user-home, Homebrew, or machine-specific paths.
 * - Temporary artifacts default outside the git workspace via VOSSAN_ARTIFACTS_DIR or
 *   /tmp/vossan-wave2-artifacts (falling back to os.tmpdir() when /tmp does not exist).
 *
 * Dependency probing order:
 * - Repo root: explicit arg -> --root= CLI flag -> VOSSAN_ROOT -> walk up from import.meta.url to package.json.
 * - Playwright: PLAYWRIGHT_MODULE_PATH -> createRequire(repoRoot) -> createRequire(import.meta.url) ->
 *   standard global node_modules (/usr/local/lib/node_modules, /usr/lib/node_modules, NODE_PATH).
 * - Chromium: explicitPath -> PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH -> playwright.chromium.executablePath() ->
 *   PATH (chromium, chromium-browser, google-chrome, google-chrome-stable).
 * - AVIF encoder: (1) sharp native AVIF -> (2) avifenc (AVIFENC_PATH / PATH) ->
 *   (3) ffmpeg (FFMPEG_PATH / PATH) with libsvtav1 or libaom-av1.
 * - PNG RGB24 decoder: (1) sharp -> (2) ffmpeg (FFMPEG_PATH / PATH).
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PLAYWRIGHT_PACKAGES = ['playwright', 'playwright-core', '@playwright/test'];
const STANDARD_GLOBAL_NODE_MODULES = ['/usr/local/lib/node_modules', '/usr/lib/node_modules'];
const CHROMIUM_PATH_BINARIES = ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'];

export const SWIFTSHADER_LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

export function parseCliFlags(argv = process.argv.slice(2)) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const eqIdx = arg.indexOf('=');
    if (eqIdx !== -1) {
      const key = arg.slice(2, eqIdx);
      const val = arg.slice(eqIdx + 1);
      flags[key] = val;
    } else {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    }
  }
  return { flags, positional };
}

function getRootFlagFromArgv(argv = process.argv.slice(2)) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length).trim();
      if (value) return value;
    } else if (arg === '--root' && argv[i + 1] && !argv[i + 1].startsWith('--')) {
      return argv[i + 1].trim();
    }
  }
  return null;
}

export function resolveRepoRoot(explicitRoot) {
  const override = explicitRoot || getRootFlagFromArgv() || process.env.VOSSAN_ROOT;
  if (override && typeof override === 'string' && override.trim()) {
    return path.resolve(override.trim());
  }

  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (true) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

export function resolveArtifactsDir(subpath = '') {
  const base = process.env.VOSSAN_ARTIFACTS_DIR
    || (fs.existsSync('/tmp') ? '/tmp/vossan-wave2-artifacts' : path.join(os.tmpdir(), 'vossan-wave2-artifacts'));
  return subpath ? path.join(base, subpath) : base;
}

function isExecutableFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function detectCliBinary(name, envVar) {
  const notes = [];
  if (envVar && process.env[envVar]) {
    const raw = process.env[envVar].trim();
    if (raw) {
      if (isExecutableFile(raw)) {
        return { ok: true, path: path.resolve(raw), source: `env:${envVar}`, reason: null };
      }
      notes.push(`${envVar}=${raw} is not an executable file`);
    }
  }

  const pathEnv = process.env.PATH || '';
  const dirs = Array.from(new Set(pathEnv.split(path.delimiter).map((d) => d.trim()).filter(Boolean)));
  const candidates = process.platform === 'win32' && !path.extname(name)
    ? [
        name,
        ...(process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
          .split(';')
          .map((ext) => ext.trim())
          .filter(Boolean)
          .map((ext) => `${name}${ext.toLowerCase()}`),
      ]
    : [name];

  for (const dir of dirs) {
    for (const candidateName of candidates) {
      const fullPath = path.join(dir, candidateName);
      if (isExecutableFile(fullPath)) {
        return { ok: true, path: fullPath, source: 'path', reason: null };
      }
    }
  }

  const suffix = notes.length ? ` (${notes.join('; ')})` : '';
  return {
    ok: false,
    path: null,
    source: null,
    reason: `${name} not found in ${envVar ? `${envVar} or ` : ''}PATH${suffix}`,
  };
}

function getGlobalNodeModulesDirs() {
  const dirs = [...STANDARD_GLOBAL_NODE_MODULES];
  if (process.env.NODE_PATH) {
    for (const entry of process.env.NODE_PATH.split(path.delimiter)) {
      const trimmed = entry.trim();
      if (trimmed) dirs.push(trimmed);
    }
  }
  return Array.from(new Set(dirs));
}

function tryRequire(req, specifier) {
  try {
    return { ok: true, mod: req(specifier), error: null };
  } catch (err) {
    return { ok: false, mod: null, error: err?.message || String(err) };
  }
}

function isPlaywrightModule(mod) {
  return Boolean(mod && mod.chromium && typeof mod.chromium.launch === 'function');
}

export function detectPlaywright(repoRoot) {
  const root = resolveRepoRoot(repoRoot);
  const toolReq = createRequire(import.meta.url);
  const repoReq = createRequire(path.join(root, 'package.json'));
  const notes = [];

  const envModPath = process.env.PLAYWRIGHT_MODULE_PATH?.trim();
  if (envModPath) {
    const direct = tryRequire(toolReq, path.resolve(envModPath));
    if (direct.ok && isPlaywrightModule(direct.mod)) {
      return { ok: true, module: direct.mod, source: 'env:PLAYWRIGHT_MODULE_PATH', reason: null };
    }
    if (fs.existsSync(envModPath) && fs.statSync(envModPath).isDirectory()) {
      for (const pkg of PLAYWRIGHT_PACKAGES) {
        const candidate = path.join(path.resolve(envModPath), pkg);
        if (!fs.existsSync(candidate)) continue;
        const loaded = tryRequire(toolReq, candidate);
        if (loaded.ok && isPlaywrightModule(loaded.mod)) {
          return { ok: true, module: loaded.mod, source: `env:PLAYWRIGHT_MODULE_PATH/${pkg}`, reason: null };
        }
      }
    }
    notes.push(`PLAYWRIGHT_MODULE_PATH (${envModPath}) failed to load Playwright`);
  }

  for (const pkg of PLAYWRIGHT_PACKAGES) {
    const loaded = tryRequire(repoReq, pkg);
    if (loaded.ok && isPlaywrightModule(loaded.mod)) {
      return { ok: true, module: loaded.mod, source: `repo:${pkg}`, reason: null };
    }
  }

  for (const pkg of PLAYWRIGHT_PACKAGES) {
    const loaded = tryRequire(toolReq, pkg);
    if (loaded.ok && isPlaywrightModule(loaded.mod)) {
      return { ok: true, module: loaded.mod, source: `tool:${pkg}`, reason: null };
    }
  }

  for (const globalDir of getGlobalNodeModulesDirs()) {
    if (!fs.existsSync(globalDir)) continue;
    for (const pkg of PLAYWRIGHT_PACKAGES) {
      const candidate = path.join(globalDir, pkg);
      if (!fs.existsSync(candidate)) continue;
      const loaded = tryRequire(toolReq, candidate);
      if (loaded.ok && isPlaywrightModule(loaded.mod)) {
        return { ok: true, module: loaded.mod, source: `global:${candidate}`, reason: null };
      }
    }
  }

  const extra = notes.length ? ` (${notes.join('; ')})` : '';
  return {
    ok: false,
    module: null,
    source: null,
    reason: `Playwright not found across PLAYWRIGHT_MODULE_PATH, repo/tool node_modules, or global node_modules${extra}`,
  };
}

export function detectChromium(playwright, explicitPath) {
  const notes = [];

  if (explicitPath && typeof explicitPath === 'string' && explicitPath.trim()) {
    const resolved = path.resolve(explicitPath.trim());
    if (fs.existsSync(resolved)) {
      return { ok: true, executablePath: resolved, source: 'arg:explicit', reason: null };
    }
    return {
      ok: false,
      executablePath: null,
      source: 'arg:explicit',
      reason: `Explicit Chromium executable not found: ${resolved}`,
    };
  }

  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (envPath) {
    const resolved = path.resolve(envPath);
    if (fs.existsSync(resolved)) {
      return { ok: true, executablePath: resolved, source: 'env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH', reason: null };
    }
    notes.push(`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH missing (${resolved})`);
  }

  if (playwright && playwright.chromium && typeof playwright.chromium.executablePath === 'function') {
    try {
      const bundled = playwright.chromium.executablePath();
      if (bundled && fs.existsSync(bundled)) {
        return { ok: true, executablePath: bundled, source: 'playwright:bundled', reason: null };
      }
      if (bundled) notes.push(`Playwright bundled Chromium missing (${bundled})`);
    } catch (err) {
      notes.push(`playwright.chromium.executablePath() error: ${err?.message || String(err)}`);
    }
  }

  for (const binName of CHROMIUM_PATH_BINARIES) {
    const found = detectCliBinary(binName);
    if (found.ok) {
      return { ok: true, executablePath: found.path, source: `path:${binName}`, reason: null };
    }
  }

  const extra = notes.length ? ` (${notes.join('; ')})` : '';
  return {
    ok: false,
    executablePath: null,
    source: null,
    reason: `No Chromium executable found via PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, Playwright bundled browser, or PATH${extra}`,
  };
}

export function detectSharp(repoRoot) {
  const root = resolveRepoRoot(repoRoot);
  const repoReq = createRequire(path.join(root, 'package.json'));
  const toolReq = createRequire(import.meta.url);
  const sharpName = 'sharp';

  const probes = [
    () => tryRequire(repoReq, sharpName),
    () => tryRequire(toolReq, sharpName),
    ...getGlobalNodeModulesDirs().map((dir) => () => {
      const candidate = path.join(dir, sharpName);
      if (!fs.existsSync(candidate)) return { ok: false, mod: null, error: 'not present' };
      return tryRequire(toolReq, candidate);
    }),
  ];

  for (const probe of probes) {
    const loaded = probe();
    const sharpMod = loaded.ok ? (loaded.mod?.default || loaded.mod) : null;
    if (typeof sharpMod !== 'function') continue;

    const heifOut = sharpMod.format?.heif?.output;
    const avifOut = sharpMod.format?.avif?.output;
    const heifHasOut = Boolean(heifOut && (heifOut.file || heifOut.buffer || heifOut.stream));
    const heifAliases = Array.isArray(heifOut?.alias) ? heifOut.alias : null;
    const heifSupportsAvif = heifHasOut && (!heifAliases || heifAliases.includes('avif'));
    const avifHasOut = Boolean(avifOut && (avifOut.file || avifOut.buffer || avifOut.stream));
    const avifOutput = avifHasOut || heifSupportsAvif;

    const pngIn = sharpMod.format?.png?.input;
    const rawDecode = Boolean(pngIn ? (pngIn.file || pngIn.buffer) : true);
    const version = sharpMod.versions?.sharp || null;

    return {
      ok: true,
      sharp: sharpMod,
      avifOutput,
      rawDecode,
      version,
      reason: avifOutput ? null : 'sharp is installed but format.heif.output does not report AVIF support',
    };
  }

  return {
    ok: false,
    sharp: null,
    avifOutput: false,
    rawDecode: false,
    version: null,
    reason: 'sharp not installed in repo or global node_modules',
  };
}

export function detectFfmpegAvif() {
  const bin = detectCliBinary('ffmpeg', 'FFMPEG_PATH');
  if (!bin.ok) {
    return {
      ok: false,
      path: null,
      codec: null,
      codecs: [],
      source: null,
      reason: bin.reason,
    };
  }

  try {
    const stdout = execFileSync(bin.path, ['-hide_banner', '-encoders'], {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const codecs = [];
    if (/^\s*V\S*\s+libsvtav1\b/m.test(stdout)) codecs.push('libsvtav1');
    if (/^\s*V\S*\s+libaom-av1\b/m.test(stdout)) codecs.push('libaom-av1');
    const codec = codecs[0] || null;
    return {
      ok: Boolean(codec),
      path: bin.path,
      codec,
      codecs,
      source: bin.source,
      reason: codec ? null : 'ffmpeg found but lacks libsvtav1 and libaom-av1 encoders',
    };
  } catch (err) {
    return {
      ok: false,
      path: bin.path,
      codec: null,
      codecs: [],
      source: bin.source,
      reason: `ffmpeg -encoders probe failed: ${err?.message || String(err)}`,
    };
  }
}

export function detectAvifEncoder(repoRoot) {
  const checked = [];

  const sharpInfo = detectSharp(repoRoot);
  checked.push({
    name: 'sharp',
    ok: Boolean(sharpInfo.ok && sharpInfo.avifOutput),
    detail: sharpInfo.ok
      ? { version: sharpInfo.version, avifOutput: sharpInfo.avifOutput }
      : { reason: sharpInfo.reason },
  });
  if (sharpInfo.ok && sharpInfo.avifOutput) {
    return {
      ok: true,
      encoder: 'sharp',
      detail: { version: sharpInfo.version },
      checked,
    };
  }

  const avifenc = detectCliBinary('avifenc', 'AVIFENC_PATH');
  checked.push({
    name: 'avifenc',
    ok: avifenc.ok,
    detail: avifenc.ok
      ? { path: avifenc.path, source: avifenc.source }
      : { reason: avifenc.reason },
  });
  if (avifenc.ok) {
    return {
      ok: true,
      encoder: 'avifenc',
      detail: { path: avifenc.path, source: avifenc.source },
      checked,
    };
  }

  const ffmpeg = detectFfmpegAvif();
  checked.push({
    name: 'ffmpeg',
    ok: ffmpeg.ok,
    detail: ffmpeg.ok
      ? { path: ffmpeg.path, codec: ffmpeg.codec, codecs: ffmpeg.codecs, source: ffmpeg.source }
      : { path: ffmpeg.path, reason: ffmpeg.reason },
  });
  if (ffmpeg.ok) {
    return {
      ok: true,
      encoder: `ffmpeg:${ffmpeg.codec}`,
      detail: { path: ffmpeg.path, codec: ffmpeg.codec, codecs: ffmpeg.codecs, source: ffmpeg.source },
      checked,
    };
  }

  return {
    ok: false,
    encoder: null,
    detail: { reason: 'No AVIF encoder available (checked sharp, avifenc, ffmpeg with libsvtav1/libaom-av1)' },
    checked,
  };
}

export function detectPngDecoder(repoRoot) {
  const checked = [];

  const sharpInfo = detectSharp(repoRoot);
  checked.push({
    name: 'sharp',
    ok: Boolean(sharpInfo.ok && sharpInfo.rawDecode),
    detail: sharpInfo.ok
      ? { version: sharpInfo.version, rawDecode: sharpInfo.rawDecode }
      : { reason: sharpInfo.reason },
  });
  if (sharpInfo.ok && sharpInfo.rawDecode) {
    return {
      ok: true,
      decoder: 'sharp',
      detail: { version: sharpInfo.version },
      checked,
    };
  }

  const ffmpeg = detectCliBinary('ffmpeg', 'FFMPEG_PATH');
  checked.push({
    name: 'ffmpeg',
    ok: ffmpeg.ok,
    detail: ffmpeg.ok
      ? { path: ffmpeg.path, source: ffmpeg.source }
      : { reason: ffmpeg.reason },
  });
  if (ffmpeg.ok) {
    return {
      ok: true,
      decoder: 'ffmpeg',
      detail: { path: ffmpeg.path, source: ffmpeg.source },
      checked,
    };
  }

  return {
    ok: false,
    decoder: null,
    detail: { reason: 'No PNG-to-RGB24 decoder available (checked sharp and ffmpeg)' },
    checked,
  };
}

function cleanupFileQuietly(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup failure
  }
}

export async function encodePngToAvif(pngPath, avifPath, { repoRoot, maxBytes = 61440 } = {}) {
  fs.mkdirSync(path.dirname(avifPath), { recursive: true });
  const tmpPath = `${avifPath}.tmp-${process.pid}-${Date.now()}`;
  const errors = [];

  try {
    const sharpInfo = detectSharp(repoRoot);
    if (sharpInfo.ok && sharpInfo.avifOutput && sharpInfo.sharp) {
      try {
        const qualities = [52, 48, 44, 40, 36];
        let bestBuf = null;
        let usedQuality = qualities[qualities.length - 1];
        for (const quality of qualities) {
          const buf = await sharpInfo.sharp(pngPath)
            .avif({ quality, effort: 6, chromaSubsampling: '4:2:0' })
            .toBuffer();
          bestBuf = buf;
          usedQuality = quality;
          if (buf.length <= maxBytes) break;
        }
        fs.writeFileSync(tmpPath, bestBuf);
        fs.renameSync(tmpPath, avifPath);
        return {
          encoder: 'sharp',
          bytes: bestBuf.length,
          setting: `quality=${usedQuality}`,
          withinBudget: bestBuf.length <= maxBytes,
        };
      } catch (err) {
        cleanupFileQuietly(tmpPath);
        errors.push(`sharp: ${err?.message || String(err)}`);
      }
    }

    const avifenc = detectCliBinary('avifenc', 'AVIFENC_PATH');
    if (avifenc.ok) {
      try {
        const cqLevels = [28, 32, 36, 40, 44];
        let size = Infinity;
        let usedCq = cqLevels[cqLevels.length - 1];
        for (const cq of cqLevels) {
          try {
            execFileSync(
              avifenc.path,
              ['--yuv', '420', '-s', '6', '-a', 'end-usage=q', '-a', `cq-level=${cq}`, pngPath, tmpPath],
              { stdio: 'ignore' },
            );
          } catch {
            execFileSync(
              avifenc.path,
              ['--yuv', '420', '-s', '6', '--min', String(cq), '--max', String(Math.min(63, cq + 6)), pngPath, tmpPath],
              { stdio: 'ignore' },
            );
          }
          size = fs.statSync(tmpPath).size;
          usedCq = cq;
          if (size <= maxBytes) break;
        }
        fs.renameSync(tmpPath, avifPath);
        return {
          encoder: 'avifenc',
          bytes: size,
          setting: `cq-level=${usedCq}`,
          withinBudget: size <= maxBytes,
        };
      } catch (err) {
        cleanupFileQuietly(tmpPath);
        errors.push(`avifenc: ${err?.message || String(err)}`);
      }
    }

    const ffmpeg = detectFfmpegAvif();
    if (ffmpeg.ok && ffmpeg.codec) {
      try {
        let size = Infinity;
        let usedCrf = 40;
        for (let crf = 28; crf <= 40; crf += 2) {
          const args = ffmpeg.codec === 'libsvtav1'
            ? ['-y', '-i', pngPath, '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libsvtav1', '-crf', String(crf), '-f', 'avif', tmpPath]
            : ['-y', '-i', pngPath, '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', String(crf), '-b:v', '0', '-f', 'avif', tmpPath];
          execFileSync(ffmpeg.path, args, { stdio: 'ignore' });
          size = fs.statSync(tmpPath).size;
          usedCrf = crf;
          if (size <= maxBytes) break;
        }
        fs.renameSync(tmpPath, avifPath);
        return {
          encoder: `ffmpeg:${ffmpeg.codec}`,
          bytes: size,
          setting: `crf=${usedCrf}`,
          withinBudget: size <= maxBytes,
        };
      } catch (err) {
        cleanupFileQuietly(tmpPath);
        errors.push(`ffmpeg(${ffmpeg.codec}): ${err?.message || String(err)}`);
      }
    }
  } finally {
    cleanupFileQuietly(tmpPath);
  }

  const detail = errors.length ? ` Failures: ${errors.join(' | ')}` : '';
  throw new Error(
    `Unable to encode AVIF (${avifPath}): no working encoder found (tried sharp, avifenc, ffmpeg libsvtav1/libaom-av1).${detail}`,
  );
}

export async function decodePngToRgb24(pngPath, { repoRoot } = {}) {
  const errors = [];

  const sharpInfo = detectSharp(repoRoot);
  if (sharpInfo.ok && sharpInfo.rawDecode && sharpInfo.sharp) {
    try {
      return await sharpInfo.sharp(pngPath).toColourspace('srgb').removeAlpha().raw().toBuffer();
    } catch (err) {
      errors.push(`sharp: ${err?.message || String(err)}`);
    }
  }

  const ffmpeg = detectCliBinary('ffmpeg', 'FFMPEG_PATH');
  if (ffmpeg.ok) {
    try {
      return execFileSync(
        ffmpeg.path,
        ['-v', 'error', '-i', pngPath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        { maxBuffer: 64 * 1024 * 1024 },
      );
    } catch (err) {
      errors.push(`ffmpeg: ${err?.message || String(err)}`);
    }
  }

  const detail = errors.length ? ` Failures: ${errors.join(' | ')}` : '';
  throw new Error(
    `Unable to decode PNG to RGB24 (${pngPath}): neither sharp nor ffmpeg is available.${detail}`,
  );
}

export function readCspFromHeaders(repoRoot) {
  const root = resolveRepoRoot(repoRoot);
  const headersPath = path.join(root, 'public/_headers');
  if (!fs.existsSync(headersPath)) {
    throw new Error(`Missing public/_headers at ${headersPath}`);
  }
  const raw = fs.readFileSync(headersPath, 'utf8');
  const match = raw.match(/Content-Security-Policy:\s*(.+)/);
  return match ? match[1].trim() : null;
}

export async function startCspStaticServer(repoRoot) {
  const root = resolveRepoRoot(repoRoot);
  const distDir = path.join(root, 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    throw new Error(`Missing dist/index.html at ${indexHtml}. Run "npm run build" first.`);
  }

  const csp = readCspFromHeaders(root);
  const resolvedDist = path.resolve(distDir);

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end('');
      return;
    }

    let decodedPath = reqUrl.pathname;
    try {
      decodedPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      decodedPath = reqUrl.pathname;
    }

    const relPath = decodedPath.replace(/^\/+/, '');
    let filePath = path.resolve(resolvedDist, relPath);
    if (!filePath.startsWith(resolvedDist + path.sep) && filePath !== resolvedDist) {
      filePath = indexHtml;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      const prerendered = path.resolve(resolvedDist, relPath, 'index.html');
      filePath = (prerendered.startsWith(resolvedDist + path.sep) && fs.existsSync(prerendered))
        ? prerendered
        : indexHtml;
    }

    const ext = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' };
    if (ext === '.html' && csp) {
      headers['Content-Security-Policy'] = csp;
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const close = () => new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    server.close(() => resolve());
  });

  return { server, port, baseUrl, csp, distDir: resolvedDist, close };
}

export async function launchSwiftShaderBrowser(playwright, executablePath) {
  if (!playwright || !playwright.chromium || typeof playwright.chromium.launch !== 'function') {
    throw new Error('Invalid Playwright module passed to launchSwiftShaderBrowser().');
  }
  const launchOptions = {
    headless: true,
    args: [...SWIFTSHADER_LAUNCH_ARGS],
  };
  if (executablePath) {
    launchOptions.executablePath = executablePath;
  }
  return playwright.chromium.launch(launchOptions);
}
