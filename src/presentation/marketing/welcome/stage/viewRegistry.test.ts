import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRAST_INFLATE_PX,
  FastScrollTracker,
  collectContrastElementsFromRoot,
  computeContrastRectsWithCount,
  computePhysicalScissor,
  computeVisibleRects6,
  type DocRect,
} from './viewRegistry';

describe('computePhysicalScissor', () => {
  it('inverts Y to GL bottom-left origin and clamps 64px padding', () => {
    const rect: DocRect = { id: 'hero', docLeft: 100, docTop: 150, width: 300, height: 200 };
    const vp = computePhysicalScissor(rect, 0, 1200, 800, 1, 64);
    assert.equal(vp.visible, true);
    assert.equal(vp.vx, 100);
    assert.equal(vp.vy, 450);
    assert.equal(vp.sx, 36);
    assert.equal(vp.sy, 386);
    assert.equal(vp.sw, 428);
    assert.equal(vp.sh, 328);
    assert.deepEqual(vp.clipRect, [100, 150, 400, 350]);

    const corner = computePhysicalScissor({ id: 'c', docLeft: 950, docTop: 10, width: 50, height: 40 }, 0, 1000, 500, 1, 64);
    assert.equal(corner.sx + corner.sw, 1000);
    assert.equal(corner.sy + corner.sh, 500);
  });

  it('culls offscreen and zero-area rects', () => {
    assert.equal(computePhysicalScissor({ id: 'off', docLeft: 0, docTop: -500, width: 100, height: 100 }, 0, 1000, 600, 1, 64).visible, false);
    assert.equal(computePhysicalScissor({ id: 'zero', docLeft: 10, docTop: 10, width: 0, height: 50 }, 0, 1000, 600, 1, 64).visible, false);
  });
});

describe('contrast rects CSS px & priority (§5.5)', () => {
  it('outputs CSS-px rects inflated by 6px and pins highest-priority focus readout beyond 8 rects', () => {
    const rects: DocRect[] = [
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `big-${i}`, docLeft: 10 + i * 110, docTop: 20 + i * 60, width: 90, height: 40, priority: 1,
      })),
      { id: 'demo-focus-readout', docLeft: 500, docTop: 300, width: 40, height: 20, priority: 4 },
    ];
    const res = computeContrastRectsWithCount(rects, 0, 1200, 800, 8);
    assert.equal(res.count, 8);
    // Slot 0 MUST be demo-focus-readout inflated by CONTRAST_INFLATE_PX (6px)
    assert.equal(res.data[0], 500 - CONTRAST_INFLATE_PX);
    assert.equal(res.data[1], 300 - CONTRAST_INFLATE_PX);
    assert.equal(res.data[2], 540 + CONTRAST_INFLATE_PX);
    assert.equal(res.data[3], 320 + CONTRAST_INFLATE_PX);
  });

  it('treats <section> strictly as search scope and collects only [data-wx-contrast="true"]', () => {
    const copy = { tagName: 'DIV', id: 'copy' } as unknown as HTMLElement;
    const section = { tagName: 'SECTION', id: 'sec' } as unknown as HTMLElement;
    const root = {
      children: [section],
      querySelectorAll: (sel: string) => (sel === '[data-wx-contrast="true"]' ? [copy, section] : []),
    } as unknown as ParentNode;
    const out = collectContrastElementsFromRoot(root);
    assert.deepEqual(out, [copy]);
  });
});

describe('computeVisibleRects6 seam clipping', () => {
  it('packs 6 view slots and clips overlapping vertical edges at midpoint seam', () => {
    const data = computeVisibleRects6([
      { slot: 0, rect: { id: 'a', docLeft: 0, docTop: 0, width: 400, height: 220 } },
      { slot: 1, rect: { id: 'b', docLeft: 0, docTop: 180, width: 400, height: 200 } },
    ], 0, 1000, 800);
    // overlap [180, 220] -> midpoint 200
    assert.equal(data[3], 200);
    assert.equal(data[5], 200);
    assert.equal(data[20], 0);
  });
});

describe('FastScrollTracker', () => {
  it('tracks velocity threshold and settles after 150ms', () => {
    const tracker = new FastScrollTracker();
    tracker.onScroll(0, 0);
    assert.equal(tracker.onScroll(100, 100), true);
    assert.equal(tracker.tick(200), true);
    assert.equal(tracker.tick(350), false);
  });
});
