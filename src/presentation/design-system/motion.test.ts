import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFilledSegments, MOTION_DURATIONS } from './motion';

test('calculateFilledSegments clamps edge percentages cleanly', () => {
  assert.equal(calculateFilledSegments(0, 16), 0);
  assert.equal(calculateFilledSegments(-25, 16), 0);
  assert.equal(calculateFilledSegments(100, 16), 16);
  assert.equal(calculateFilledSegments(145, 16), 16);
  assert.equal(calculateFilledSegments(50, 0), 0);
});

test('calculateFilledSegments guarantees at least 1 lit cell for positive non-zero progress', () => {
  assert.equal(calculateFilledSegments(1, 20), 1);
  assert.equal(calculateFilledSegments(4, 16), 1);
});

test('calculateFilledSegments rounds proportional segment counts accurately', () => {
  assert.equal(calculateFilledSegments(50, 20), 10);
  assert.equal(calculateFilledSegments(25, 16), 4);
  assert.equal(calculateFilledSegments(75, 12), 9);
  assert.equal(calculateFilledSegments(99, 20), 20);
});

test('MOTION_DURATIONS stay crisp and within restrained UI bounds', () => {
  assert.ok(MOTION_DURATIONS.fast > 0 && MOTION_DURATIONS.fast <= 0.15);
  assert.ok(MOTION_DURATIONS.fast < MOTION_DURATIONS.standard);
  assert.ok(MOTION_DURATIONS.standard < MOTION_DURATIONS.panel);
  assert.ok(MOTION_DURATIONS.panel < MOTION_DURATIONS.progress);
  assert.ok(MOTION_DURATIONS.reward <= 0.75);
});
