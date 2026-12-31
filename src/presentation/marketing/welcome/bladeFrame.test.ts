import assert from 'node:assert/strict';
import test from 'node:test';
import { bladeFrame } from './bladeFrame';

test('poster cover preserves blade angles and hit coordinates while scrolling', () => {
  for (const [width, height] of [[1440,836],[1024,704],[1280,656],[2520,1016],[390,788],[360,744]]) {
    const small = width <= 760;
    const { art: [x,y,w,h], apex, radius } = bladeFrame({ left: 0, top: -35, width, height });
    assert.ok(w >= width - 1e-6 && h >= height * (small ? .365 : 1) - 1e-6);
    assert.ok(Math.abs(w / h - 1440 / 836) < 1e-6);
    assert.ok(Math.abs((apex[0] - x) / h - 1.046) < 1e-6);
    assert.ok(Math.abs((apex[1] - y) / h - .701) < 1e-6);
    assert.ok(apex[0] > 0 && apex[0] < width && radius >= 12);
  }
});
