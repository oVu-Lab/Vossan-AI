import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { welcomeClock } from '../clock';
import { installVerifyDriver, isVerifyMode } from './verifyDriver';

describe('verifyDriver (§7.1)', () => {
  it('activates only when ?wxverify=1 is present', () => {
    assert.equal(isVerifyMode(''), false);
    assert.equal(isVerifyMode('?wxverify=0'), false);
    assert.equal(isVerifyMode('?foo=bar&wxverify=1'), true);
  });

  it('seeks welcomeClock deterministically with double-replay parity and reset()', async () => {
    const prevWin = (globalThis as { window?: unknown }).window;
    const mockWin = { location: { search: '?wxverify=1' } } as unknown as Window & typeof globalThis;
    (globalThis as { window?: unknown }).window = mockWin;

    const rendered: number[] = [];
    const seenSeekMs: number[] = [];
    const unsubSeek = welcomeClock.registerVerifySeekable((ms) => seenSeekMs.push(ms));
    let resets = 0;

    const uninstall = installVerifyDriver({
      root: { ownerDocument: null, contains: () => false } as unknown as HTMLElement,
      ready: Promise.resolve(),
      getTier: () => 't2',
      getContexts: () => 1,
      renderAt: (s) => rendered.push(s),
      resetState: () => { resets += 1; },
      setState: () => {},
      getStats: () => ({ triangles: 6, hdrFormat: 'rgba16f', bloomPasses: 5, contrastCount: 2, lastTime: rendered.at(-1) ?? 0, phase: 0 }),
    });

    try {
      const h = mockWin.__wxStage!;
      assert.ok(h);
      assert.equal(h.contexts, 1);

      await h.stepTo(1.2);
      const firstNow = welcomeClock.now();
      assert.equal(firstNow, 1200);

      h.reset();
      assert.equal(resets, 1);
      assert.equal(welcomeClock.now(), 0);

      await h.stepTo(1.2);
      assert.equal(welcomeClock.now(), firstNow);
      assert.deepEqual(rendered, [1.2, 1.2]);
      assert.ok(seenSeekMs.includes(0) && seenSeekMs.includes(1200));
    } finally {
      uninstall();
      unsubSeek();
      (globalThis as { window?: unknown }).window = prevWin;
    }
  });
});
