/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'DSM Rule: Zero circular dependencies allowed across modules.',
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: 'domain-pure-no-outer-layers',
      severity: 'error',
      comment: 'DSM Rule L0: Domain must not depend on Application, Infrastructure, Presentation, or Bootstrap.',
      from: { path: '^src/domain' },
      to: { path: '^src/(application|infrastructure|presentation|bootstrap)' },
    },
    {
      name: 'domain-no-framework-or-db-or-ai',
      severity: 'error',
      comment: 'DSM Rule L0: Domain must remain pure TypeScript with no React, Dexie, or Gemini SDK dependencies.',
      from: { path: '^src/domain' },
      to: { path: 'node_modules/(react|react-dom|react-router|dexie|@google/genai|recharts|motion)' },
    },
    {
      name: 'application-no-infrastructure-or-presentation',
      severity: 'error',
      comment: 'DSM Rule L1: Application may depend only on Domain and Config, never Infrastructure, Presentation, or Bootstrap.',
      from: { path: '^src/application' },
      to: { path: '^src/(infrastructure|presentation|bootstrap)' },
    },
    {
      name: 'application-no-ui-frameworks',
      severity: 'error',
      comment: 'DSM Rule L1: Application must not import React or UI rendering libraries.',
      from: { path: '^src/application' },
      to: { path: 'node_modules/(react|react-dom|react-router|dexie|@google/genai|recharts|motion)' },
    },
    {
      name: 'infrastructure-no-presentation',
      severity: 'error',
      comment: 'DSM Rule L2: Infrastructure adapters must never import Presentation or Bootstrap.',
      from: { path: '^src/infrastructure' },
      to: { path: '^src/(presentation|bootstrap)' },
    },
    {
      name: 'presentation-no-raw-infrastructure',
      severity: 'error',
      comment: 'DSM Rule L3: Presentation components must use Application services via DI context, never import raw Infrastructure implementations directly.',
      from: { path: '^src/presentation' },
      to: { path: '^src/infrastructure' },
    },
    {
      name: 'presentation-no-raw-db-or-gemini',
      severity: 'error',
      comment: 'DSM Rule L3: Presentation must never call Dexie or @google/genai directly.',
      from: { path: '^src/presentation' },
      to: { path: 'node_modules/(dexie|@google/genai)' },
    },
    {
      name: 'ads-isolated',
      severity: 'error',
      comment: 'DSM Rule: Advertisement module must stay isolated; core Domain and Application must never depend on ads.',
      from: { path: '^src/(domain|application)' },
      to: { path: '^src/infrastructure/ads' },
    },
    {
      name: 'client-no-server-ai',
      severity: 'error',
      comment: 'DSM Rule: Client layers must never import server-only AI credential vault, quota manager, or provider pipeline.',
      from: { path: '^src/(domain|application|infrastructure|presentation|bootstrap)' },
      to: { path: '^src/server' },
    },
    {
      name: 'server-isolated-from-client-layers',
      severity: 'error',
      comment: 'DSM Rule L2 Server: Server AI modules may depend only on L0 Config/Domain and Node libraries.',
      from: { path: '^src/server' },
      to: { path: '^src/(infrastructure|presentation|bootstrap)' },
    },
    {
      name: 'welcome-lazy-boundary',
      severity: 'error',
      comment: 'Welcome Refactor Rule: WelcomePage and eager welcome/sections must not statically import lazy welcome subpackages.',
      from: { path: '^src/presentation/(pages/WelcomePage\\.tsx|marketing/welcome/sections/)' },
      to: {
        path: '^src/presentation/marketing/welcome/(stage|demo|fx|blueprints)/',
        dependencyTypesNot: ['dynamic-import'],
      },
    },
    {
      name: 'ogl-stage-only',
      severity: 'error',
      comment: 'Welcome Refactor Rule: ogl may only be statically imported inside welcome/stage/.',
      from: { pathNot: '^src/presentation/marketing/welcome/stage/' },
      to: {
        path: '^node_modules/ogl(/|$)',
        dependencyTypesNot: ['dynamic-import'],
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    exclude: {
      path: '\\.test\\.ts$',
    },
  },
};
