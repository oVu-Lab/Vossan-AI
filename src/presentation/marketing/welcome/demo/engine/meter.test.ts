import test from 'node:test';
import assert from 'node:assert/strict';
import { meterFrame } from './meter';

test('credit shows a hot lead while rollback and replay never fake a second peak', () => {
  const start = meterFrame(6400, 6470, false, 0);
  assert.equal(start.trail, 94);
  assert.equal(start.fill, 80);
  assert.ok(meterFrame(6400, 6470, false, 200).fill > start.fill);
  assert.equal(meterFrame(6400, 6470, false, 540).fill, 94);
  assert.equal(meterFrame(6470, 6400, false, 0).fill, 80);
  assert.equal(meterFrame(6470, 6505, false, 0).done, true);
});

test('first crossing fills to 100%, holds, then changes level before landing', () => {
  const at = (ms: number) => meterFrame(6470, 6505, true, ms);
  assert.deepEqual(at(420), { level: 12, fill: 100, trail: 100, peak: true, done: false });
  assert.equal(at(590).level, 13);
  assert.equal(at(580).fill, 0);
  assert.ok(at(620).fill > 0 && at(620).fill < 1);
  assert.equal(at(620).done, false);
  assert.equal(at(960).fill, 1);
  assert.equal(meterFrame(6495, 6510, true, 960).fill, 2);
});

test('both legs are monotonic and never advance beyond their credited percentage', () => {
  for (const [from, to, first, last, start, end] of [
    [6400, 6470, 0, 540, 80, 94],
    [6495, 6510, 0, 579, 99, 100],
    [6495, 6510, 580, 940, 0, 2],
  ]) {
    let previous = start;
    assert.equal(meterFrame(from, to, true, first).fill, start);
    for (let ms = first; ms <= last; ms++) {
      const { fill, trail } = meterFrame(from, to, true, ms);
      assert.equal(trail, end);
      assert.ok(previous <= fill && fill <= trail, 'invalid progress at ' + ms);
      previous = fill;
    }
    assert.equal(previous, end);
  }
});
