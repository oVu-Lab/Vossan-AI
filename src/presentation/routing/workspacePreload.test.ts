import assert from 'node:assert/strict';
import test from 'node:test';
import {
  __resetWorkspacePreloadStateForTests,
  normalizeRouteKey,
  preloadCommandPalette,
  preloadWorkspaceRoute,
  registerCommandPalettePreloader,
  registerWorkspaceRoutePreloader,
} from './workspacePreload';

test('workspacePreload deduplicates concurrent and repeated preloads for the same route', async () => {
  __resetWorkspacePreloadStateForTests();
  let calls = 0;
  registerWorkspaceRoutePreloader('/planner', async () => {
    calls += 1;
  });

  await Promise.all([
    preloadWorkspaceRoute('/planner'),
    preloadWorkspaceRoute('/planner?tab=today'),
  ]);
  await preloadWorkspaceRoute('/planner');

  assert.equal(calls, 1);
});

test('workspacePreload normalizes nested paths to their registered parent route', () => {
  __resetWorkspacePreloadStateForTests();
  registerWorkspaceRoutePreloader('/habits', async () => {});

  assert.equal(normalizeRouteKey('/habits/abc-123'), '/habits');
  assert.equal(normalizeRouteKey('/?customize=1'), '/');
});

test('workspacePreload skips speculative preloads when Save-Data is enabled unless forced', async () => {
  __resetWorkspacePreloadStateForTests();
  const originalNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', {
    value: { connection: { saveData: true } },
    configurable: true,
  });

  try {
    let routeCalls = 0;
    let paletteCalls = 0;
    registerWorkspaceRoutePreloader('/habits', async () => {
      routeCalls += 1;
    });
    registerCommandPalettePreloader(async () => {
      paletteCalls += 1;
    });

    await preloadWorkspaceRoute('/habits');
    await preloadCommandPalette();
    assert.equal(routeCalls, 0);
    assert.equal(paletteCalls, 0);

    await preloadWorkspaceRoute('/habits', { force: true });
    await preloadCommandPalette({ force: true });
    assert.equal(routeCalls, 1);
    assert.equal(paletteCalls, 1);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
  }
});
