import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Automated DSM (Dependency Structure Matrix) Architecture Verifier.
 * Scans every .ts/.tsx source module under src/, parses static and dynamic imports,
 * enforces strict acyclic layered rules (L0–L4 + L2:server), verifies zero circular
 * dependencies, enforces centralized AI model routing (no hardcoded Gemini model IDs
 * in features/application), and prints the real layer-to-layer dependency matrix.
 */

const SRC_ROOT = path.resolve(process.cwd(), 'src');

type Layer =
  | 'L0:domain'
  | 'L0:config'
  | 'L1:application'
  | 'L2:infrastructure'
  | 'L2:server'
  | 'L3:presentation'
  | 'L4:bootstrap'
  | 'L4:root';

function classifyLayer(relPath: string): Layer {
  if (relPath.startsWith('src/domain/')) return 'L0:domain';
  if (relPath.startsWith('src/config/')) return 'L0:config';
  if (relPath.startsWith('src/application/')) return 'L1:application';
  if (relPath.startsWith('src/infrastructure/')) return 'L2:infrastructure';
  if (relPath.startsWith('src/server/')) return 'L2:server';
  if (relPath.startsWith('src/presentation/')) return 'L3:presentation';
  if (relPath.startsWith('src/bootstrap/')) return 'L4:bootstrap';
  return 'L4:root';
}

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.d.ts')) {
      results.push(full);
    }
  }
  return results;
}

export function extractStaticImports(content: string): string[] {
  const imports = new Set<string>();
  // Static ES imports and re-exports with `from` (supports multiline imports, never crosses `;`)
  const fromRegex = /\b(?:import|export)\s+(?:type\s+)?[^;]*?\sfrom\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = fromRegex.exec(content)) !== null) {
    if (match[1]) imports.add(match[1]);
  }
  // Side-effect static imports: import './foo.css';
  const sideEffectRegex = /\bimport\s+['"]([^'"]+)['"]/g;
  while ((match = sideEffectRegex.exec(content)) !== null) {
    if (match[1]) imports.add(match[1]);
  }
  return Array.from(imports);
}

export function extractDynamicImports(content: string): string[] {
  const imports = new Set<string>();
  // Dynamic import('...')
  const dynamicRegex = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = dynamicRegex.exec(content)) !== null) {
    if (match[1]) imports.add(match[1]);
  }
  return Array.from(imports);
}

export function extractImports(content: string): string[] {
  return Array.from(new Set([...extractStaticImports(content), ...extractDynamicImports(content)]));
}

export interface WelcomeBoundaryViolation {
  rule: string;
  from: string;
  to: string;
  message: string;
}

export function checkWelcomeStaticBoundaries(
  fromRel: string,
  staticSpecifiers: string[],
  resolveSpecifier: (specifier: string) => string | null,
): WelcomeBoundaryViolation[] {
  const out: WelcomeBoundaryViolation[] = [];
  const isWelcomeEager = /^src\/presentation\/(?:pages\/WelcomePage\.tsx|marketing\/welcome\/sections\/)/.test(fromRel);
  const isWelcomeStage = /^src\/presentation\/marketing\/welcome\/stage\//.test(fromRel);

  for (const spec of staticSpecifiers) {
    if ((spec === 'ogl' || spec.startsWith('ogl/')) && !isWelcomeStage) {
      out.push({
        rule: 'ogl-stage-only',
        from: fromRel,
        to: spec,
        message: 'ogl may only be statically imported inside src/presentation/marketing/welcome/stage/.',
      });
    }
    const resolved = resolveSpecifier(spec);
    if (
      resolved &&
      isWelcomeEager &&
      /^src\/presentation\/marketing\/welcome\/(?:stage|demo|fx|blueprints)\//.test(resolved)
    ) {
      out.push({
        rule: 'welcome-lazy-boundary',
        from: fromRel,
        to: resolved,
        message: 'WelcomePage and eager welcome/sections must use dynamic import() for stage/demo/fx/blueprints.',
      });
    }
  }
  return out;
}

export function runDsmSelfTest(): void {
  const sample = `
    import React from 'react';
    import './side-effect.css';
    export { Foo } from './bar';
    const LazyStage = () => import('../stage/StageCanvas');
    const dynOgl = () => import('ogl');
  `;
  const stat = extractStaticImports(sample);
  const dyn = extractDynamicImports(sample);
  const union = extractImports(sample);
  if (!stat.includes('react') || !stat.includes('./side-effect.css') || !stat.includes('./bar')) {
    throw new Error(`verify-dsm self-test failed: missing static imports in ${JSON.stringify(stat)}`);
  }
  if (stat.includes('../stage/StageCanvas') || stat.includes('ogl')) {
    throw new Error(`verify-dsm self-test failed: dynamic import leaked into static set ${JSON.stringify(stat)}`);
  }
  if (!dyn.includes('../stage/StageCanvas') || !dyn.includes('ogl')) {
    throw new Error(`verify-dsm self-test failed: missing dynamic imports in ${JSON.stringify(dyn)}`);
  }
  if (union.length !== new Set([...stat, ...dyn]).size) {
    throw new Error('verify-dsm self-test failed: union mismatch');
  }
  const badWelcome = checkWelcomeStaticBoundaries(
    'src/presentation/pages/WelcomePage.tsx',
    ['../marketing/welcome/stage/StageCanvas', 'ogl'],
    (s) => (s.startsWith('..') ? 'src/presentation/marketing/welcome/stage/StageCanvas.ts' : null),
  );
  if (badWelcome.length !== 2) {
    throw new Error(`verify-dsm self-test failed: expected 2 welcome boundary violations, got ${badWelcome.length}`);
  }
  const goodStage = checkWelcomeStaticBoundaries(
    'src/presentation/marketing/welcome/stage/vxCore.ts',
    ['ogl'],
    () => null,
  );
  if (goodStage.length !== 0) {
    throw new Error(`verify-dsm self-test failed: stage must be allowed to import ogl`);
  }
}

function resolveLocalImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return path.relative(process.cwd(), cand).split(path.sep).join('/');
    }
  }
  return null;
}

interface Violation {
  rule: string;
  from: string;
  to: string;
  message: string;
}

const HARDCODED_GEMINI_MODEL_PATTERN = /['"`]gemini-(?:1\.5|2\.0|2\.5|3|3\.0|3\.1|3\.5|3\.6|3\.8|4)-[\w.-]+['"`]/;
const DIRECT_PROVIDER_URL_PATTERN = /https?:\/\/(?:generativelanguage\.googleapis\.com|api\.openai\.com)/i;

function runDsmVerification(): void {
  runDsmSelfTest();
  const files = collectFiles(SRC_ROOT);
  const violations: Violation[] = [];
  const localGraph = new Map<string, string[]>();
  const layerMatrix = new Map<string, number>();

  let totalEdges = 0;

  for (const absFile of files) {
    const fromRel = path.relative(process.cwd(), absFile).split(path.sep).join('/');
    const fromLayer = classifyLayer(fromRel);
    const content = fs.readFileSync(absFile, 'utf8');
    const staticSpecifiers = extractStaticImports(content);
    const dynamicSpecifiers = extractDynamicImports(content);
    const specifiers = Array.from(new Set([...staticSpecifiers, ...dynamicSpecifiers]));

    // Welcome lazy boundary & ogl isolation rules (static imports only)
    for (const v of checkWelcomeStaticBoundaries(fromRel, staticSpecifiers, (s) => resolveLocalImport(absFile, s))) {
      violations.push(v);
    }

  // Content-level governance checks
  if (/^src\/(application|presentation)\//.test(fromRel)) {
    const modelMatch = content.match(HARDCODED_GEMINI_MODEL_PATTERN);
    if (modelMatch) {
      violations.push({
        rule: 'features-no-hardcoded-gemini-models',
        from: fromRel,
        to: modelMatch[0],
        message: 'Feature/application modules must route by capabilityId, never hardcode Gemini model IDs.',
      });
    }
  }

  if (
    /^src\/(domain|application|infrastructure|presentation|bootstrap)\//.test(fromRel) &&
    fromRel !== 'src/infrastructure/ai/directBrowserAIProvider.ts'
  ) {
    const urlMatch = content.match(DIRECT_PROVIDER_URL_PATTERN);
    if (urlMatch) {
      violations.push({
        rule: 'no-direct-provider-urls-in-client',
        from: fromRel,
        to: urlMatch[0],
        message: 'Direct provider URLs are permitted only inside src/infrastructure/ai/directBrowserAIProvider.ts (L2 Free BYOK adapter).',
      });
    }
  }

  const localTargets: string[] = [];

  for (const spec of specifiers) {
    totalEdges += 1;
    const resolved = resolveLocalImport(absFile, spec);

    if (resolved) {
      localTargets.push(resolved);
      const toLayer = classifyLayer(resolved);
      const cellKey = `${fromLayer} -> ${toLayer}`;
      layerMatrix.set(cellKey, (layerMatrix.get(cellKey) ?? 0) + 1);

      // DSM Layer Rules
      if (fromRel.startsWith('src/domain/') && /^src\/(application|infrastructure|server|presentation|bootstrap)\//.test(resolved)) {
        violations.push({
          rule: 'domain-pure-no-outer-layers',
          from: fromRel,
          to: resolved,
          message: 'L0 Domain must not depend on Application, Infrastructure, Server, Presentation, or Bootstrap.',
        });
      }
      if (fromRel.startsWith('src/application/') && /^src\/(infrastructure|server|presentation|bootstrap)\//.test(resolved)) {
        violations.push({
          rule: 'application-no-infrastructure-or-presentation',
          from: fromRel,
          to: resolved,
          message: 'L1 Application must not depend on Infrastructure, Server, Presentation, or Bootstrap.',
        });
      }
      if (fromRel.startsWith('src/infrastructure/') && /^src\/(server|presentation|bootstrap)\//.test(resolved)) {
        violations.push({
          rule: 'infrastructure-no-presentation',
          from: fromRel,
          to: resolved,
          message: 'L2 Infrastructure must not depend on Server, Presentation, or Bootstrap.',
        });
      }
      if (fromRel.startsWith('src/server/') && /^src\/(infrastructure|presentation|bootstrap)\//.test(resolved)) {
        violations.push({
          rule: 'server-isolated-from-client-layers',
          from: fromRel,
          to: resolved,
          message: 'L2 Server AI modules must depend only on L0 Config/Domain and Node/server libraries.',
        });
      }
      if (fromRel.startsWith('src/presentation/') && /^src\/(infrastructure|server|bootstrap)\//.test(resolved)) {
        violations.push({
          rule: 'presentation-no-raw-infrastructure',
          from: fromRel,
          to: resolved,
          message: 'L3 Presentation must use Application ports via DI, never raw Infrastructure, Server, or Bootstrap.',
        });
      }
      if (fromRel.startsWith('src/bootstrap/') && resolved.startsWith('src/server/')) {
        violations.push({
          rule: 'client-no-server-ai',
          from: fromRel,
          to: resolved,
          message: 'Client composition root must never import server-only AI infrastructure.',
        });
      }
      if (/^src\/(domain|application)\//.test(fromRel) && resolved.startsWith('src/infrastructure/ads/')) {
        violations.push({
          rule: 'ads-isolated',
          from: fromRel,
          to: resolved,
          message: 'Core Domain and Application must never depend on Advertisement infrastructure.',
        });
      }
    } else {
      // External package boundary rules
      if (
        fromRel.startsWith('src/domain/') &&
        /^(react|react-dom|react-router|dexie|@google\/genai|recharts|motion)/.test(spec)
      ) {
        violations.push({
          rule: 'domain-no-framework-or-db-or-ai',
          from: fromRel,
          to: spec,
          message: 'L0 Domain must remain pure TypeScript without UI, DB, or AI SDK packages.',
        });
      }
      if (
        fromRel.startsWith('src/application/') &&
        /^(react|react-dom|react-router|dexie|@google\/genai|recharts|motion)/.test(spec)
      ) {
        violations.push({
          rule: 'application-no-ui-frameworks',
          from: fromRel,
          to: spec,
          message: 'L1 Application must not depend on UI frameworks, Dexie, or Gemini SDK.',
        });
      }
      if (fromRel.startsWith('src/presentation/') && /^(dexie|@google\/genai)/.test(spec)) {
        violations.push({
          rule: 'presentation-no-raw-db-or-gemini',
          from: fromRel,
          to: spec,
          message: 'L3 Presentation must never call Dexie or @google/genai directly.',
        });
      }
      if (fromRel.startsWith('src/infrastructure/') && /^@google\/genai/.test(spec)) {
        violations.push({
          rule: 'client-infra-no-direct-gemini-sdk',
          from: fromRel,
          to: spec,
          message: 'Client infrastructure must call /api/ai/* proxy routes, never @google/genai directly.',
        });
      }
    }
  }

  localGraph.set(fromRel, localTargets);
}

// Detect circular dependencies via DFS
const visiting = new Set<string>();
const visited = new Set<string>();

function dfs(node: string, stack: string[]) {
  visiting.add(node);
  stack.push(node);
  for (const next of localGraph.get(node) ?? []) {
    if (visiting.has(next)) {
      const cycleStart = stack.indexOf(next);
      const cycle = [...stack.slice(cycleStart), next].join(' -> ');
      violations.push({
        rule: 'no-circular',
        from: node,
        to: next,
        message: `Circular dependency detected: ${cycle}`,
      });
    } else if (!visited.has(next)) {
      dfs(next, stack);
    }
  }
  stack.pop();
  visiting.delete(node);
  visited.add(node);
}

for (const node of localGraph.keys()) {
  if (!visited.has(node)) {
    dfs(node, []);
  }
}

console.log(`DSM Architecture Check: scanned ${files.length} source modules and ${totalEdges} import edges.`);
console.log('Layer-to-Layer Local Edges:');
for (const [edge, count] of Array.from(layerMatrix.entries()).sort()) {
  console.log(`  ${edge}: ${count}`);
}

if (violations.length > 0) {
  console.error(`\nFAILED: ${violations.length} DSM architecture violation(s) found:`);
  for (const v of violations) {
    console.error(`  [${v.rule}] ${v.from} -> ${v.to}: ${v.message}`);
  }
  process.exit(1);
}

console.log('\nPASS: 0 circular dependencies, 0 layer violations, 0 hardcoded feature Gemini models, welcome lazy boundary verified.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runDsmVerification();
}
