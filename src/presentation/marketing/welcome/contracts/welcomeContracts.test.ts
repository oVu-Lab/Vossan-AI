import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import WelcomePage from '../../../pages/WelcomePage';
import {
  ALL_BASELINE_TEST_IDS,
  ALL_BASELINE_TEST_ID_PREFIXES,
  DEMO_TEST_IDS,
  HERO_TEST_IDS,
  MARKETING_CHROME_PHASE2_TEST_IDS,
  MARKETING_CHROME_TEST_IDS,
  SECTIONS_TEST_IDS,
  SHARED_PROTECTED_TEST_IDS,
  WELCOME_ADDITIONAL_TEST_IDS,
  WELCOME_ANCHOR_IDS,
} from './welcomeTestIds';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const MARKETING_DIR = path.join(REPO_ROOT, 'src/presentation/marketing');
const WELCOME_SUBTREE_DIR = path.join(MARKETING_DIR, 'welcome');
const WELCOME_PAGE_PATH = path.join(REPO_ROOT, 'src/presentation/pages/WelcomePage.tsx');

const SHARED_OWNER_FILES = [
  'src/presentation/design-system/MechaVfxLayer.tsx',
  'src/presentation/design-system/hud.tsx',
  'src/presentation/layout/AppShell.tsx',
  'src/presentation/layout/LegacyNavigation.tsx',
  'src/presentation/marketing/WelcomeConsentDialog.tsx',
].map((rel) => path.join(REPO_ROOT, rel));

const BANNED_CLAIM_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'flight software claim', pattern: new RegExp(['tested ', 'like flight software'].join(''), 'i') },
  { label: 'avionics claim', pattern: new RegExp(['MK-IV ', 'AVIONICS'].join(''), 'i') },
  { label: 'telemetry claim', pattern: new RegExp(['ZERO ', 'TELEMETRY'].join(''), 'i') },
  { label: 'ad-free pricing claim', pattern: new RegExp(['go ad-free ', 'for \\$0\\.99/month'].join(''), 'i') },
];

const STRICT_CSP_FORBIDDEN_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'new Function(', pattern: /\bnew\s+Function\s*\(/ },
  { label: 'eval(', pattern: /\beval\s*\(/ },
  { label: "createElement('style')", pattern: /createElement\s*\(\s*['"]style['"]\s*\)/ },
  { label: '.insertRule(', pattern: /\.insertRule\s*\(/ },
];

function collectSourceFiles(dir: string, excludeContracts = true): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeContracts && entry.name === 'contracts') continue;
      results.push(...collectSourceFiles(fullPath, excludeContracts));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function extractTestIds(files: readonly string[]): { exact: Set<string>; prefixes: Set<string> } {
  const exact = new Set<string>();
  const prefixes = new Set<string>();
  const attrRe = /\b(?:data-testid|testId)\s*=\s*(?:["']([^"']+)["']|\{\s*["']([^"']+)["']\s*\}|\{\s*`([^`$]+)\$\{[^}]+\}[^`]*`\s*\}|\{[^}]*\?[^:]*["']([^"']+)["'][^:]*:[^}]*["']([^"']+)["'])/g;
  const tplRe = /`([a-z0-9-]+-)\$\{/g;
  for (const file of files) {
    const src = stripComments(fs.readFileSync(file, 'utf8'));
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(src)) !== null) {
      for (const grp of [m[1], m[2], m[4], m[5]]) if (grp) exact.add(grp);
      if (m[3]) prefixes.add(m[3]);
    }
    while ((m = tplRe.exec(src)) !== null) {
      if (m[1]) prefixes.add(m[1]);
    }
  }
  return { exact, prefixes };
}

test('real JSX data-testid contracts (50 fixed + 8 prefixes + 9 anchors) exist outside contracts/', () => {
  const marketingFiles = [...collectSourceFiles(MARKETING_DIR, true), WELCOME_PAGE_PATH];
  const { exact, prefixes } = extractTestIds(marketingFiles);

  assert.equal(ALL_BASELINE_TEST_IDS.length, 45, 'Expected 45 baseline fixed IDs');
  assert.equal(MARKETING_CHROME_PHASE2_TEST_IDS.length, 3, 'Expected 3 phase-2 fixed IDs');
  assert.equal(WELCOME_ADDITIONAL_TEST_IDS.length, 2, 'Expected 2 additional fixed IDs');
  assert.equal(ALL_BASELINE_TEST_ID_PREFIXES.length, 8, 'Expected 8 dynamic prefixes');
  assert.equal(WELCOME_ANCHOR_IDS.length, 9, 'Expected 9 anchor IDs');

  const allFixed = [
    ...ALL_BASELINE_TEST_IDS,
    ...MARKETING_CHROME_PHASE2_TEST_IDS,
    ...WELCOME_ADDITIONAL_TEST_IDS,
  ];
  assert.equal(new Set(allFixed).size, 50, 'Expected 50 unique fixed TestIDs');

  const marketingIds = [
    ...MARKETING_CHROME_TEST_IDS,
    ...MARKETING_CHROME_PHASE2_TEST_IDS,
    ...HERO_TEST_IDS,
    ...DEMO_TEST_IDS,
    ...SECTIONS_TEST_IDS,
    ...WELCOME_ADDITIONAL_TEST_IDS,
  ];
  const missingMarketing = marketingIds.filter((id) => !exact.has(id));
  assert.deepEqual(missingMarketing, [], `Missing JSX marketing data-testid values: ${missingMarketing.join(', ')}`);

  // Longest-prefix-first matching guarantees overlapping prefixes (demo-task- vs demo-task-row-) resolve unambiguously
  const sortedPrefixes = [...ALL_BASELINE_TEST_ID_PREFIXES].sort((a, b) => b.length - a.length);
  const missingPrefixes = sortedPrefixes.filter((p) => !prefixes.has(p));
  assert.deepEqual(missingPrefixes, [], `Missing JSX data-testid prefixes: ${missingPrefixes.join(', ')}`);

  const sharedParsed = extractTestIds(SHARED_OWNER_FILES);
  const missingShared = SHARED_PROTECTED_TEST_IDS.filter((id) => !sharedParsed.exact.has(id));
  assert.deepEqual(missingShared, [], `Missing shared owner data-testid values: ${missingShared.join(', ')}`);

  const marketingCorpus = marketingFiles.map((f) => stripComments(fs.readFileSync(f, 'utf8'))).join('\n');
  assert.ok(marketingCorpus.includes('data-vfx-xp-target="true"'), 'Expected data-vfx-xp-target="true" in marketing JSX');

  const missingAnchors = WELCOME_ANCHOR_IDS.filter((id) => !new RegExp(`\\bid\\s*=\\s*["']${id}["']`).test(marketingCorpus));
  assert.deepEqual(missingAnchors, [], `Missing anchor ids: ${missingAnchors.join(', ')}`);

});

test('welcome subtree and WelcomePage contain zero banned marketing claims', () => {
  const files = [...collectSourceFiles(WELCOME_SUBTREE_DIR, true), WELCOME_PAGE_PATH];
  const welcomeCopyPath = path.join(MARKETING_DIR, 'welcomeCopy.ts');
  if (fs.existsSync(welcomeCopyPath)) files.push(welcomeCopyPath);
  const violations: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    for (const rule of BANNED_CLAIM_PATTERNS) {
      if (rule.pattern.test(content)) violations.push(`${rel}: matched banned ${rule.label}`);
    }
  }
  assert.deepEqual(violations, [], `Banned marketing claims found:\n${violations.join('\n')}`);
});

test('marketing sources and WelcomePage satisfy strict CSP static rules', () => {
  const files = [...collectSourceFiles(MARKETING_DIR, true), WELCOME_PAGE_PATH];
  const violations: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    for (const rule of STRICT_CSP_FORBIDDEN_PATTERNS) {
      if (rule.pattern.test(content)) violations.push(`${rel}: forbidden ${rule.label}`);
    }
  }
  assert.deepEqual(violations, [], `Strict CSP violations found:\n${violations.join('\n')}`);
});

test('static HUD components keep Motion in the lazy previews', () => {
  for (const file of ['sections/HeroHangar.tsx', 'sections/MarketingLayout.tsx', 'HudTrigger.tsx', '../WelcomeSections.tsx']) {
    const source = fs.readFileSync(path.join(WELCOME_SUBTREE_DIR, file), 'utf8');
    assert.doesNotMatch(source, /['"]motion\/react['"]|\bLaunchCta\b/);
  }
});

test('WelcomePage renders cleanly under SSR renderToString', () => {
  const html = renderToString(
    React.createElement(StaticRouter, { location: '/welcome' }, React.createElement(WelcomePage)),
  );
  for (const id of ['welcome-launch', 'hero-focal-beam', 'hero-try-live', 'marketing-header-launch', 'pricing-local-launch']) {
    assert.equal(html.split(`data-testid="${id}"`).length, 2, `Expected one ${id} in SSR`);
  }
  assert.equal(html.match(/class="wx-trigger wx-start"/g)?.length, 3);
  assert.doesNotMatch(html, /<style\b/);
  assert.ok(html.includes('<h1'), 'Expected SSR output to include an <h1> element');
});

test('welcome.css starts with @layer wx-fallback, wx; and scopes all style rules under .wx-root', () => {
  const cssPath = path.join(WELCOME_SUBTREE_DIR, 'welcome.css');
  const raw = fs.readFileSync(cssPath, 'utf8');
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  assert.ok(stripped.startsWith('@layer wx-fallback, wx;'), 'welcome.css must start with @layer wx-fallback, wx;');
  assert.ok(stripped.includes('@layer wx {'), 'welcome.css must wrap style rules in @layer wx { ... }');

  const violations: string[] = [];
  let inLayerWx = false;
  let depth = 0;
  let skipBlockDepth = 0;
  const body = stripped.replace(/^@layer\s+wx-fallback,\s*wx;\s*/, '');
  const tokens = body.match(/([^{}]+)\{|\}/g) ?? [];
  for (const tok of tokens) {
    if (tok === '}') {
      if (skipBlockDepth > 0 && depth === skipBlockDepth) skipBlockDepth = 0;
      depth -= 1;
      if (inLayerWx && depth === 0) inLayerWx = false;
      continue;
    }
    const header = tok.slice(0, -1).trim();
    depth += 1;
    if (skipBlockDepth > 0) continue;
    if (header === '@layer wx') { inLayerWx = true; continue; }
    if (/^@(?:font-face|keyframes|property)\b/.test(header)) { skipBlockDepth = depth; continue; }
    if (/^@(?:media|supports|container)\b/.test(header)) continue;
    if (!inLayerWx) { violations.push(`Unlayered rule outside @layer wx: ${header}`); continue; }
    for (const sel of header.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!/(?:^|\s)\.wx-root(?=$|[\s.:#\[>+~])/.test(sel)) {
        violations.push(`Unscoped selector in welcome.css: ${sel}`);
      }
    }
  }
  assert.deepEqual(violations, [], `welcome.css scope violations:\n${violations.join('\n')}`);
});

test('channels isolate exiting controls and project a single position-only rail', () => {
  const read = (file: string) => fs.readFileSync(path.join(WELCOME_SUBTREE_DIR, file), 'utf8');
  const panel = read('demo/DemoConsole.tsx');
  assert.match(panel, /<AnimatePresence/);
  assert.match(panel, /inert=\{!present\}/);
  assert.doesNotMatch(panel, /popLayout|createPortal/);
  assert.match(read('LockRail.tsx'), /layout="position" layoutId=/);
  assert.match(read('demo/modes/FocusMode.tsx'), /data-testid="focus-timer-dial"/);
  assert.doesNotMatch(read('blueprints/welcome-blueprints.tsx'), /onPointerEnter|LockRail/);
  assert.doesNotMatch(read('welcome.css'), /--ticks|wx-crest|wx-slash|wx-lock-rail::/);
});
