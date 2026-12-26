import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  FAST_SCROLL_THRESHOLD,
  FastScrollTracker,
  SETTLE_DELAY_MS,
  collectContrastElementsFromRoot,
  computeContrastRects,
  computeContrastRectsWithCount,
  computePhysicalScissor,
  type DocRect,
} from './viewRegistry.ts';

describe('computePhysicalScissor', () => {
  it('inverts Y to GL bottom-left origin and aligns integers at DPR 1', () => {
    const rect: DocRect = {
      id: 'hero-core',
      docLeft: 100,
      docTop: 150,
      width: 300,
      height: 200,
    };

    const vp = computePhysicalScissor(rect, 0, 1200, 800, 1, 64);
    assert.equal(vp.id, 'hero-core');
    assert.equal(vp.visible, true);
    assert.equal(vp.vx, 100);
    // GL bottom-left Y = innerH - top - height = 800 - 150 - 200 = 450
    assert.equal(vp.vy, 450);
    assert.equal(vp.vw, 300);
    assert.equal(vp.vh, 200);
    // 64px padding around [100..400, 450..650] -> [36..464, 386..714]
    assert.equal(vp.sx, 36);
    assert.equal(vp.sy, 386);
    assert.equal(vp.sw, 428);
    assert.equal(vp.sh, 328);

    assert.ok(Math.abs(vp.uvMinX - 100 / 1200) < 1e-6);
    assert.ok(Math.abs(vp.uvMinY - 450 / 800) < 1e-6);
    assert.ok(Math.abs(vp.uvMaxX - 400 / 1200) < 1e-6);
    assert.ok(Math.abs(vp.uvMaxY - 650 / 800) < 1e-6);
  });

  it('accounts for scrollY and integer rounding at DPR 1.5', () => {
    const rect: DocRect = {
      id: 'scrolled-core',
      docLeft: 20.4,
      docTop: 500,
      width: 100.3,
      height: 80.2,
    };

    // scrollY = 300 -> top = 200
    // innerW = 1000, innerH = 600, dpr = 1.5 -> bufW = 1500, bufH = 900
    const vp = computePhysicalScissor(rect, 300, 1000, 600, 1.5, 64);
    assert.equal(vp.visible, true);
    assert.equal(vp.vx, Math.round(20.4 * 1.5)); // 31
    assert.equal(vp.vy, Math.round((600 - 200 - 80.2) * 1.5)); // round(479.7) = 480
    assert.equal(vp.vw, Math.round(100.3 * 1.5)); // 150
    assert.equal(vp.vh, Math.round(80.2 * 1.5)); // 120
    assert.equal(Number.isInteger(vp.vx), true);
    assert.equal(Number.isInteger(vp.vy), true);
    assert.equal(Number.isInteger(vp.vw), true);
    assert.equal(Number.isInteger(vp.vh), true);
    assert.equal(Number.isInteger(vp.sx), true);
    assert.equal(Number.isInteger(vp.sy), true);
    assert.equal(Number.isInteger(vp.sw), true);
    assert.equal(Number.isInteger(vp.sh), true);
    // padPhys = round(64 * 1.5) = 96; vx - 96 < 0 -> clamped to 0
    assert.equal(vp.sx, 0);
    assert.equal(vp.sw, 31 + 150 + 96);
  });

  it('clamps 64px scissor padding to viewport buffer edges', () => {
    const rect: DocRect = {
      id: 'corner',
      docLeft: 950,
      docTop: 10,
      width: 50,
      height: 40,
    };

    const vp = computePhysicalScissor(rect, 0, 1000, 500, 1, 64);
    assert.equal(vp.visible, true);
    assert.equal(vp.vx, 950);
    assert.equal(vp.vy, 450);
    assert.equal(vp.sx, 950 - 64);
    assert.equal(vp.sy, 450 - 64);
    assert.equal(vp.sx + vp.sw, 1000);
    assert.equal(vp.sy + vp.sh, 500);
  });

  it('culls offscreen and zero-area rects cleanly', () => {
    const farAbove: DocRect = {
      id: 'above',
      docLeft: 100,
      docTop: 0,
      width: 200,
      height: 100,
    };
    // scrollY = 300 -> top = -300 -> vy = 600 - (-300) - 100 = 800 (above bufH 600 + pad 64)
    const vpAbove = computePhysicalScissor(farAbove, 300, 1000, 600, 1, 64);
    assert.equal(vpAbove.visible, false);
    assert.equal(vpAbove.sh, 0);

    const farBelow: DocRect = {
      id: 'below',
      docLeft: 100,
      docTop: 800,
      width: 200,
      height: 100,
    };
    // top = 800 -> vy = 600 - 800 - 100 = -300 -> vy + vh + 64 = -136 < 0
    const vpBelow = computePhysicalScissor(farBelow, 0, 1000, 600, 1, 64);
    assert.equal(vpBelow.visible, false);
    assert.equal(vpBelow.sh, 0);

    const zeroBuf = computePhysicalScissor(farAbove, 0, 0, 0, 1, 64);
    assert.equal(zeroBuf.visible, false);
    assert.equal(zeroBuf.uvMinX, 0);
    assert.equal(zeroBuf.uvMaxY, 0);
  });
});

describe('computeContrastRectsWithCount', () => {
  it('maps rects to clamped GL bottom-left UVs and skips offscreen rects', () => {
    const rects: DocRect[] = [
      // Fully visible: CSS x=[200..600], y=[100..300] on 1000x800 -> GL y=[500..700]
      { id: 'visible-1', docLeft: 200, docTop: 100, width: 400, height: 200 },
      // Offscreen above
      { id: 'offscreen-top', docLeft: 0, docTop: -200, width: 100, height: 150 },
      // Partially clipped on left and bottom
      { id: 'clipped', docLeft: -50, docTop: 700, width: 250, height: 200 },
      // Zero area
      { id: 'empty', docLeft: 10, docTop: 10, width: 0, height: 50 },
    ];

    const res = computeContrastRectsWithCount(rects, 0, 1000, 800, 8);
    assert.equal(res.count, 2);
    assert.equal(res.data.length, 32);

    // Rect 0
    assert.ok(Math.abs(res.data[0] - 0.2) < 1e-6);
    assert.ok(Math.abs(res.data[1] - 500 / 800) < 1e-6);
    assert.ok(Math.abs(res.data[2] - 0.6) < 1e-6);
    assert.ok(Math.abs(res.data[3] - 700 / 800) < 1e-6);

    // Rect 1 (clipped): x=[-50..200] -> [0..0.2], top=[700..900] -> GL y=[-100..100] -> [0..0.125]
    assert.ok(Math.abs(res.data[4] - 0) < 1e-6);
    assert.ok(Math.abs(res.data[5] - 0) < 1e-6);
    assert.ok(Math.abs(res.data[6] - 0.2) < 1e-6);
    assert.ok(Math.abs(res.data[7] - 100 / 800) < 1e-6);

    const raw = computeContrastRects(rects, 0, 1000, 800, 8);
    assert.deepEqual(Array.from(raw), Array.from(res.data));
  });

  it('caps output at maxRects (8 by default)', () => {
    const rects: DocRect[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `r-${idx}`,
      docLeft: idx * 20,
      docTop: 100,
      width: 50,
      height: 50,
    }));

    const res = computeContrastRectsWithCount(rects, 0, 1000, 800);
    assert.equal(res.count, 8);
    assert.equal(res.data.length, 32);
  });
});

describe('FastScrollTracker', () => {
  it('stays false for slow scrolls <= 80 px/s', () => {
    const tracker = new FastScrollTracker();
    assert.equal(FAST_SCROLL_THRESHOLD, 80);
    assert.equal(SETTLE_DELAY_MS, 150);

    assert.equal(tracker.onScroll(0, 0), false);
    // 40px over 1000ms = 40 px/s
    assert.equal(tracker.onScroll(40, 1000), false);
    // 80px over 1000ms = exactly 80 px/s (must be > 80)
    assert.equal(tracker.onScroll(120, 2000), false);
    assert.equal(tracker.tick(2500), false);
  });

  it('flips true above 80 px/s, holds before 150ms, and settles after 150ms', () => {
    const tracker = new FastScrollTracker();

    assert.equal(tracker.onScroll(0, 100), false);
    // 50px over 100ms = 500 px/s -> fast
    assert.equal(tracker.onScroll(50, 200), true);
    assert.equal(tracker.isFastScrolling(), true);

    // Still true before 150ms settle window
    assert.equal(tracker.tick(300), true);
    assert.equal(tracker.tick(349), true);

    // Resets to false at >= 150ms after last fast/move event
    assert.equal(tracker.tick(350), false);
    assert.equal(tracker.isFastScrolling(), false);
  });

  it('extends settle window on slow deceleration movement and settles once still', () => {
    const tracker = new FastScrollTracker();
    tracker.onScroll(0, 0);
    assert.equal(tracker.onScroll(100, 100), true); // 1000 px/s

    // Slow follow-up movement at t=200ms (2px over 100ms = 20 px/s)
    assert.equal(tracker.onScroll(102, 200), true);
    assert.equal(tracker.tick(300), true); // 100ms after move
    assert.equal(tracker.tick(350), false); // 150ms after move
  });
});

describe('collectContrastElementsFromRoot', () => {
  it('collects [data-wx-contrast="true"], [data-wx-section], and unmasked direct SECTION children without duplicates', () => {
    const heroCopy = { tagName: 'DIV', id: 'hero-copy', querySelector: () => null } as unknown as HTMLElement;
    const heroSection = {
      tagName: 'SECTION',
      id: 'hero-section',
      querySelector: (sel: string) => (sel === '[data-wx-contrast]' ? heroCopy : null),
    } as unknown as HTMLElement;
    const markedAndContrast = {
      tagName: 'SECTION',
      id: 'dual-marked',
      querySelector: () => null,
    } as unknown as HTMLElement;
    const plainSection = {
      tagName: 'SECTION',
      id: 'plain-section',
      querySelector: () => null,
    } as unknown as HTMLElement;
    const plainDiv = {
      tagName: 'DIV',
      id: 'plain-div',
      querySelector: () => null,
    } as unknown as HTMLElement;

    const mockRoot = {
      children: [heroSection, markedAndContrast, plainSection, plainDiv],
      querySelectorAll: (sel: string) => {
        if (sel === '[data-wx-section]') return [markedAndContrast];
        if (sel === '[data-wx-contrast]') return [heroCopy, markedAndContrast];
        return [];
      },
    } as unknown as ParentNode;

    const collected = collectContrastElementsFromRoot(mockRoot);
    assert.equal(collected.length, 3);
    assert.equal(collected.includes(markedAndContrast), true);
    assert.equal(collected.includes(heroCopy), true);
    assert.equal(collected.includes(plainSection), true);
    assert.equal(collected.includes(heroSection), false);
    assert.equal(collected.includes(plainDiv), false);
  });
});
