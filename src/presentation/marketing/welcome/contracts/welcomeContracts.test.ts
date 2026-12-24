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
} from './welcomeTestIds';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const MARKETING_DIR = path.join(REPO_ROOT, 'src/presentation/marketing');
const WELCOME_SUBTREE_DIR = path.join(MARKETING_DIR, 'welcome');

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

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      entry.isFile() &&
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.test\.(ts|tsx)$/.test(entry.name)
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function readCorpus(files: readonly string[]): string {
  return files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
}

test('all baseline data-testid contracts and data-vfx-xp-target exist in source corpus', () => {
  const files = [
    ...collectSourceFiles(MARKETING_DIR),
    path.join(REPO_ROOT, 'src/presentation/pages/WelcomePage.tsx'),
    path.join(REPO_ROOT, 'src/presentation/design-system/MechaVfxLayer.tsx'),
  ];
  const corpus = readCorpus(files);

  const missingIds = ALL_BASELINE_TEST_IDS.filter((id) => !corpus.includes(id));
  assert.deepEqual(missingIds, [], `Missing baseline data-testid values: ${missingIds.join(', ')}`);

  const missingPrefixes = ALL_BASELINE_TEST_ID_PREFIXES.filter((prefix) => !corpus.includes(prefix));
  assert.deepEqual(missingPrefixes, [], `Missing baseline data-testid prefixes: ${missingPrefixes.join(', ')}`);

  assert.ok(
    corpus.includes('data-vfx-xp-target="true"'),
    'Expected data-vfx-xp-target="true" to exist in source corpus',
  );
});

test('welcome subtree contains zero banned marketing claims', () => {
  const files = collectSourceFiles(WELCOME_SUBTREE_DIR);
  const welcomeCopyPath = path.join(MARKETING_DIR, 'welcomeCopy.ts');
  if (fs.existsSync(welcomeCopyPath)) {
    files.push(welcomeCopyPath);
  }

  const violations: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    for (const rule of BANNED_CLAIM_PATTERNS) {
      if (rule.pattern.test(content)) {
        violations.push(`${rel}: matched banned ${rule.label}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Banned marketing claims found:\n${violations.join('\n')}`);
});

test('marketing sources satisfy strict CSP static rules', () => {
  const files = collectSourceFiles(MARKETING_DIR);
  const violations: string[] = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    for (const rule of STRICT_CSP_FORBIDDEN_PATTERNS) {
      if (rule.pattern.test(content)) {
        violations.push(`${rel}: forbidden ${rule.label}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Strict CSP violations found:\n${violations.join('\n')}`);
});

test('WelcomePage renders cleanly under SSR renderToString', () => {
  const html = renderToString(
    React.createElement(
      StaticRouter,
      { location: '/welcome' },
      React.createElement(WelcomePage),
    ),
  );

  assert.ok(html.includes('welcome-launch'), 'Expected SSR output to include welcome-launch');
  assert.ok(html.includes('<h1'), 'Expected SSR output to include an <h1> element');
});
