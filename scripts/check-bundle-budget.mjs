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
  files.push(`${file}: ${(size / 1024).toFixed(2)} KB gzip`);
}
const kib = bytes / 1024;
console.log(`/welcome initial JS: ${kib.toFixed(2)} KB gzip (budget: 180 KB)`);
if (process.env.BUNDLE_BUDGET_VERBOSE === 'true') console.log(files.join('\n'));
if (bytes > 180 * 1024) process.exitCode = 1;
