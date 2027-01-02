import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'dist/.vite/manifest.json');
if (!fs.existsSync(manifestPath)) throw new Error('Vite manifest missing; build the app before checking its bundle budget.');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const entry = Object.values(manifest).find((item) => item.isEntry && item.src === 'index.html');
const welcome = Object.values(manifest).find((item) => item.src?.endsWith('/WelcomePage.tsx'));
if (!entry || !welcome) throw new Error('Could not resolve the main and /welcome entries from the Vite manifest.');

const visited = new Set();
function visit(item) {
  if (!item || visited.has(item.file)) return;
  visited.add(item.file);
  for (const imported of item.imports ?? []) visit(manifest[imported]);
}
visit(entry);
visit(welcome);

let bytes = 0;
const files = [];
for (const file of visited) {
  if (!file.endsWith('.js')) continue;
  const content = fs.readFileSync(path.join(root, 'dist', file));
  const size = gzipSync(content, { level: 9 }).length;
  bytes += size;
  files.push({ file, size });
}
files.sort((a, b) => b.size - a.size);
const kib = bytes / 1024;
console.log(`/welcome initial JS: ${kib.toFixed(2)} KB gzip (target: 162.5 KB, hard budget: 180 KB)`);
if (process.env.BUNDLE_BUDGET_VERBOSE === 'true') {
  console.log(files.map((f) => `  ${f.file}: ${(f.size / 1024).toFixed(2)} KB gzip`).join('\n'));
}

// Report-only diagnostics (non-blocking in Wave 1)
function gzipSizeOf(relFile) {
  const full = path.join(root, 'dist', relFile);
  if (!fs.existsSync(full)) return null;
  return gzipSync(fs.readFileSync(full), { level: 9 }).length;
}

const globalCssFiles = Array.from(new Set(entry.css ?? []));
let globalCssBytes = 0;
for (const cssFile of globalCssFiles) {
  const sz = gzipSizeOf(cssFile);
  if (sz !== null) globalCssBytes += sz;
}
console.log(`[report] global CSS: ${(globalCssBytes / 1024).toFixed(2)} KB gzip (target: 52.5 KB, hard cap: 55.0 KB) [${globalCssFiles.join(', ') || 'none'}]`);

const routeCssFiles = new Set();
for (const item of Object.values(manifest)) {
  if (item.file?.endsWith('.css') && /welcome/i.test(item.file)) routeCssFiles.add(item.file);
  for (const cssFile of item.css ?? []) {
    if (/welcome/i.test(cssFile)) routeCssFiles.add(cssFile);
  }
}
for (const cssFile of routeCssFiles) {
  const sz = gzipSizeOf(cssFile);
  if (sz !== null) {
    console.log(`[report] route CSS ${cssFile}: ${(sz / 1024).toFixed(2)} KB gzip (target: 12.0 KB, hard cap: 14.0 KB)`);
  }
}

const lazyMatcher = /(?:welcome-(?:stage|demo|fx|blueprints)|WelcomeLiveDemo|WelcomeMechaVisuals|Obsidian)/i;
const seenLazy = new Set();
const evalHits = [];
for (const item of Object.values(manifest)) {
  const file = item.file;
  if (!file || !file.endsWith('.js') || seenLazy.has(file)) continue;
  const label = `${file} ${item.src ?? ''}`;
  if (lazyMatcher.test(label) || /^welcome-/i.test(item.name ?? '')) {
    seenLazy.add(file);
    const full = path.join(root, 'dist', file);
    if (fs.existsSync(full)) {
      const content = fs.readFileSync(full);
      const sz = gzipSync(content, { level: 9 }).length;
      console.log(`[report] lazy chunk ${file}: ${(sz / 1024).toFixed(2)} KB gzip`);
      if (/welcome-/i.test(file) || /welcome-/i.test(item.name ?? '')) {
        const text = content.toString('utf8');
        if (/\bnew\s+Function\s*\(/.test(text) || /\beval\s*\(/.test(text)) {
          evalHits.push(file);
        }
      }
    }
  }
}
console.log(`[report] welcome-* eval/new Function scan: ${evalHits.length} hit(s)${evalHits.length ? ` [${evalHits.join(', ')}]` : ''}`);

const displayFontPath = path.join(root, 'dist/fonts/saira-condensed-latin-700-normal.woff2');
if (fs.existsSync(displayFontPath)) {
  const raw = fs.statSync(displayFontPath).size;
  console.log(`[report] display font saira-condensed-latin-700-normal.woff2: ${(raw / 1024).toFixed(2)} KB raw (limit: 25.0 KB)`);
}

if (bytes > 180 * 1024) process.exitCode = 1;
