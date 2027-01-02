import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkWelcomeStaticBoundaries,
  extractDynamicImports,
  extractImports,
  extractStaticImports,
  runDsmSelfTest,
} from './verify-dsm.ts';

describe('verify-dsm import splitting and welcome lazy boundaries', () => {
  it('passes built-in self-test', () => {
    assert.doesNotThrow(() => runDsmSelfTest());
  });

  it('splits static and dynamic imports cleanly', () => {
    const src = [
      "import React from 'react';",
      "import './styles.css';",
      "export type { Foo } from './types';",
      "const lazyDemo = () => import('../demo/DemoConsole');",
      "const lazyOgl = () => import('ogl/src/core/Renderer');",
    ].join('\n');

    assert.deepEqual(extractStaticImports(src).sort(), ['./styles.css', './types', 'react']);
    assert.deepEqual(extractDynamicImports(src).sort(), ['../demo/DemoConsole', 'ogl/src/core/Renderer']);
    assert.equal(extractImports(src).length, 5);
  });

  it('flags static imports of lazy welcome modules and non-stage ogl', () => {
    const violations = checkWelcomeStaticBoundaries(
      'src/presentation/marketing/welcome/sections/HeroHangar.tsx',
      ['../stage/StageCanvas', '../fx/opening', 'ogl'],
      (spec) => {
        if (spec === '../stage/StageCanvas') return 'src/presentation/marketing/welcome/stage/StageCanvas.tsx';
        if (spec === '../fx/opening') return 'src/presentation/marketing/welcome/fx/opening.ts';
        return null;
      },
    );
    assert.deepEqual(
      violations.map((v) => v.rule).sort(),
      ['ogl-stage-only', 'welcome-lazy-boundary', 'welcome-lazy-boundary'],
    );
  });
});
