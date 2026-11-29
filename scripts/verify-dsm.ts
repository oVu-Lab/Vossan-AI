import fs from 'node:fs';
import path from 'node:path';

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

function extractImports(content: string): string[] {
  const imports = new Set<string>();
  // Static ES imports and re-exports (supports multiline imports)
  const staticRegex = /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = staticRegex.exec(content)) !== null) {
    if (match[1]) imports.add(match[1]);
  }
  // Dynamic import('...')
  const dynamicRegex = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((match = dynamicRegex.exec(content)) !== null) {
    if (match[1]) imports.add(match[1]);
  }
  return Array.from(imports);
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

const files = collectFiles(SRC_ROOT);
const violations: Violation[] = [];
const localGraph = new Map<string, string[]>();
const layerMatrix = new Map<string, number>();

let totalEdges = 0;

for (const absFile of files) {
  const fromRel = path.relative(process.cwd(), absFile).split(path.sep).join('/');
  const fromLayer = classifyLayer(fromRel);
  const content = fs.readFileSync(absFile, 'utf8');
  const specifiers = extractImports(content);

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

console.log('\nPASS: 0 circular dependencies, 0 layer violations, 0 hardcoded feature Gemini models.');
