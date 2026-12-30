#!/usr/bin/env node
/**
 * Welcome v7 bundle gates. Keep the original W2 modes for historical comparisons.
 * Reads dist/.vite/manifest.json, computes gzip-9 exact bytes for /welcome static closure
 * and lazy subpackages, scans for static leakage & eval/new Function, and enforces gate limits.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const BASELINE_INITIAL_B = 164997;
const RESERVE_B = 768;
const INTERNAL_CONTROL_B = 164352;
const MIN_MARGIN_B = 1536;

const GATES = {
  V7: { bareMax: Math.floor(161.80 * 1024) },
  'W2-A': { bareMax: 161413, reserveMax: 162181 },
  'W2-B1': { bareMax: 161317, reserveMax: 162085 },
  'W2-B2': { bareMax: 161701, reserveMax: 162469 },
};

const args = process.argv.slice(2);
const gateArg = args.find((a) => a.startsWith('--gate='))?.slice(7) ?? 'V7';
const v7 = gateArg === 'V7';
const prevArg = args.find((a) => a.startsWith('--prev-bytes='))?.slice(13);
const prevBytes = prevArg ? Number(prevArg) : null;
const parentArg = args.find((a) => a.startsWith('--parent-manifest='))?.slice(18);
const gate = GATES[gateArg];
if (!gate) throw new Error(`Unknown gate "${gateArg}". Expected V7, W2-A, W2-B1, or W2-B2.`);

function readManifest(file) {
  if (!fs.existsSync(file)) throw new Error(`Manifest missing: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function gzipBytes(relFile) {
  const full = path.join(DIST, relFile);
  if (!fs.existsSync(full)) throw Error('Missing asset ' + relFile);
  return gzipSync(fs.readFileSync(full), { level: 9 }).length;
}

function staticClosure(manifest) {
  const entry = Object.values(manifest).find((i) => i.isEntry && i.src === 'index.html');
  const welcome = Object.values(manifest).find((i) => i.src?.endsWith('/WelcomePage.tsx'));
  if (!entry || !welcome) throw new Error('Could not find index.html or WelcomePage.tsx in manifest.');
  const seen = new Set();
  const visit = (item) => {
    if (!item || seen.has(item.file)) return;
    seen.add(item.file);
    for (const imp of item.imports ?? []) visit(manifest[imp]);
  };
  visit(entry);
  visit(welcome);
  const files = [...seen].filter((f) => f.endsWith('.js')).map((file) => ({ file, bytes: gzipBytes(file) }));
  files.sort((a, b) => b.bytes - a.bytes);
  return { files, total: files.reduce((s, f) => s + f.bytes, 0), entry, visited: seen };
}

const manifest = readManifest(path.join(DIST, '.vite/manifest.json'));
const cur = staticClosure(manifest);
const failures = [];

const LEAK_RE = /(?:welcome-(?:stage|demo|fx|blueprints)|WelcomeLiveDemo|WelcomeMechaVisuals|MechaVfxLayer|WelcomeHeroParts|featureIcons|heroTrackData|demoSession|demoEngine|comboEngine|microChoreography|audioLadder|feedbackLayout|holdCharge)/i;
const leaked = cur.files.filter((f) => LEAK_RE.test(f.file));
if (leaked.length) failures.push(`Initial closure leaked lazy/excluded chunk(s): ${leaked.map((f) => f.file).join(', ')}`);

for (const item of Object.values(manifest)) {
  if (cur.visited.has(item.file) && /\/welcome\/(?:demo|fx)\//.test(item.src ?? '')) {
    failures.push(`Initial closure leaked lazy module: ${item.src} -> ${item.file}`);
  }
}

for (const f of cur.files) {
  const text = fs.readFileSync(path.join(DIST, f.file), 'utf8');
  if (/\bnew\s+Function\s*\(|\beval\s*\(/.test(text)) failures.push(`CSP scan hit eval/new Function in ${f.file}`);
}

const lazyChecks = [
  { label: 'welcome-stage', match: /welcome-stage/i, maxBytes: (v7 ? 34 : 42) * 1024 },
  { label: 'welcome-fx', match: /welcome-fx/i, maxBytes: 6 * 1024 },
  { label: 'welcome-demo', match: /(?:welcome-demo|WelcomeLiveDemo)/i, maxBytes: 28 * 1024 },
  { label: 'welcome-blueprints', match: /(?:welcome-blueprints|WelcomeMechaVisuals)/i, maxBytes: 14 * 1024 },
];
const lazyReport = [];
for (const item of Object.values(manifest)) {
  if (!item.file?.endsWith('.js') || cur.visited.has(item.file)) continue;
  const spec = lazyChecks.find((c) => c.match.test(`${item.file} ${item.src ?? ''}`));
  if (!spec) continue;
  const bytes = gzipBytes(item.file);
  const text = fs.readFileSync(path.join(DIST, item.file), 'utf8');
  if (/\bnew\s+Function\s*\(|\beval\s*\(/.test(text)) failures.push(`CSP scan hit eval/new Function in lazy ${item.file}`);
  lazyReport.push({ label: spec.label, file: item.file, bytes, maxBytes: spec.maxBytes });
  if (bytes > spec.maxBytes) failures.push(`Lazy chunk ${item.file} (${bytes} B) exceeds ${spec.maxBytes} B`);
}
if (gateArg === 'W2-B2' && !lazyReport.some((l) => l.label === 'welcome-fx')) {
  failures.push('W2-B2 requires lazy welcome-fx chunk to exist in manifest');
}

const globalCssBytes = [...new Set(cur.entry.css ?? [])].reduce((s, f) => s + gzipBytes(f), 0);
const routeCssFiles = [...new Set(Object.values(manifest).filter((i) => i.file?.endsWith('.css') && /welcome/i.test(i.file)).map((i) => i.file))];
const routeCssBytes = routeCssFiles.reduce((s, f) => s + gzipBytes(f), 0);

const withReserve = cur.total + RESERVE_B;
const marginBare = INTERNAL_CONTROL_B - cur.total;
const marginReserve = INTERNAL_CONTROL_B - withReserve;
const deltaBaseline = cur.total - BASELINE_INITIAL_B;

if (cur.total > gate.bareMax) failures.push(`${gateArg} bare initial JS ${cur.total} B > ${gate.bareMax} B`);
if (!v7 && withReserve > gate.reserveMax) failures.push(`${gateArg} initial JS + 768B reserve ${withReserve} B > ${gate.reserveMax} B`);
if (gateArg === 'W2-B1' && Number.isFinite(prevBytes) && prevBytes !== null && cur.total > prevBytes - 96) {
  failures.push(`W2-B1 initial JS ${cur.total} B did not reduce >= 96 B from prev ${prevBytes} B (need <= ${prevBytes - 96} B)`);
}
if (gateArg === 'W2-B2' && Number.isFinite(prevBytes) && prevBytes !== null && cur.total > prevBytes + 384) {
  failures.push(`W2-B2 initial JS ${cur.total} B exceeded +384 B from prev ${prevBytes} B (limit <= ${prevBytes + 384} B)`);
}
if (!v7 && marginBare < MIN_MARGIN_B) failures.push(`${gateArg} bare margin ${marginBare} B < ${MIN_MARGIN_B} B`);
if (!v7 && marginReserve < MIN_MARGIN_B) failures.push(`${gateArg} reserve margin ${marginReserve} B < ${MIN_MARGIN_B} B`);
const globalLimit = (v7 ? 52.5 : 55) * 1024;
const routeLimit = (v7 ? 12 : 14) * 1024;
if (!globalCssBytes || globalCssBytes > globalLimit) failures.push(`Global CSS ${globalCssBytes} B outside (0,${globalLimit}]`);
if (!routeCssBytes || routeCssBytes > routeLimit) failures.push(`Route CSS ${routeCssBytes} B outside (0,${routeLimit}]`);
if (v7) {
  for (const spec of lazyChecks) {
    const bytes = lazyReport.filter(row => row.label === spec.label).reduce((total, row) => total + row.bytes, 0);
    if (!bytes || bytes > spec.maxBytes) failures.push(`${spec.label} total ${bytes} B outside (0,${spec.maxBytes}]`);
  }
  for (const theme of ['dark', 'light']) {
    const file = path.join(ROOT, 'src/presentation/marketing/welcome/fallback', `hero-poster-${theme}.avif`);
    const bytes = fs.statSync(file).size;
    if (!bytes || bytes > 60000) failures.push(`${theme} poster ${bytes} B outside (0,60000]`);
    console.log(`  poster ${theme}: ${bytes} B`);
  }
}

console.log(`[welcome-v5-budget] gate=${gateArg}`);
console.log(`  initial JS (bare):    ${cur.total} B (${(cur.total / 1024).toFixed(2)} KB) | delta vs ${BASELINE_INITIAL_B} B: ${deltaBaseline >= 0 ? '+' : ''}${deltaBaseline} B | limit <= ${gate.bareMax} B`);
if (!v7) console.log(`  initial JS (+768 B):  ${withReserve} B (${(withReserve / 1024).toFixed(2)} KB) | limit <= ${gate.reserveMax} B`);
if (!v7) console.log(`  margin to 164352 B:   bare=${marginBare} B, reserve=${marginReserve} B (min ${MIN_MARGIN_B} B)`);
console.log(`  global CSS:           ${globalCssBytes} B (${(globalCssBytes / 1024).toFixed(2)} KB)`);
console.log(`  route CSS:            ${routeCssBytes} B (${(routeCssBytes / 1024).toFixed(2)} KB) [${routeCssFiles.join(', ')}]`);
for (const f of cur.files) console.log(`    - ${f.file}: ${f.bytes} B (${(f.bytes / 1024).toFixed(2)} KB)`);
console.log('  lazy chunks:');
for (const l of lazyReport) console.log(`    - [${l.label}] ${l.file}: ${l.bytes} B (${(l.bytes / 1024).toFixed(2)} KB, max ${(l.maxBytes / 1024).toFixed(2)} KB)`);
if (parentArg && fs.existsSync(parentArg)) {
  const pm = readManifest(parentArg);
  const pEntry = Object.values(pm).find((i) => i.isEntry && i.src === 'index.html');
  const pWelcome = Object.values(pm).find((i) => i.src?.endsWith('/WelcomePage.tsx'));
  console.log(`  parent manifest loaded: ${parentArg} (main=${pEntry?.file ?? 'n/a'}, welcome=${pWelcome?.file ?? 'n/a'})`);
}

if (failures.length) {
  console.error('BUDGET_GATE_FAIL:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
console.log('BUDGET_GATE_PASS');
