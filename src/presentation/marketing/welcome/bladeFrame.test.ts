import assert from 'node:assert/strict';
import test from 'node:test';
import { bladeFrame } from './bladeFrame';

test('field junction stays registered to the 680,200 SVG port on desktop, portrait and short screens', () => {
  for (const [width,height] of [[1250,436],[708,560],[320,232],[2260,478]]) {
    const { apex, radius } = bladeFrame({ left: 24, top: -35, width, height });
    assert.ok(Math.abs(apex[0] - 24 - width * 680/1000) < .01);
    assert.equal(apex[1], height / 2 - 35);
    assert.ok(apex[0] + radius < width + 24 && radius >= 12);
  }
});
