import assert from 'node:assert/strict';
import test from 'node:test';
import { coalesceFloatDelta, computeConduitPath, resolveFloatSlot, type Rect } from './feedbackLayout';

const VP_DESKTOP = { w: 1440, h: 900, safeInset: 8 };
const VP_MOBILE = { w: 390, h: 844, safeInset: 8 };

test('resolveFloatSlot enforces sizes, concurrency limits, swept collision, and hud-only fallback', () => {
  const anchor: Rect = { x: 400, y: 300, w: 120, h: 48 };
  const d = resolveFloatSlot(anchor, [], VP_DESKTOP);
  assert.equal(d.mode, 'float');
  if (d.mode === 'float') {
    assert.equal(d.source, 'above');
    assert.equal(d.rect.w, 144);
    assert.equal(d.rect.h, 36);
  }

  const m = resolveFloatSlot({ x: 140, y: 300, w: 100, h: 44 }, [], VP_MOBILE);
  assert.equal(m.mode, 'float');
  if (m.mode === 'float') {
    assert.equal(m.rect.w, 104);
    assert.equal(m.rect.h, 28);
  }

  assert.equal(resolveFloatSlot(anchor, [], VP_DESKTOP, null, { isHero: true, activeCount: 1 }).mode, 'hud-only');
  assert.equal(resolveFloatSlot(anchor, [], VP_DESKTOP, null, { activeCount: 2 }).mode, 'hud-only');

  const blockAbove: Rect = { x: 350, y: 220, w: 220, h: 70 };
  const side = resolveFloatSlot(anchor, [blockAbove], VP_DESKTOP);
  assert.equal(side.mode, 'float');
  if (side.mode === 'float') assert.equal(side.source, 'side');

  const blockAll: Rect = { x: 0, y: 0, w: 1440, h: 900 };
  assert.equal(resolveFloatSlot(anchor, [blockAll], VP_DESKTOP).mode, 'hud-only');

  const reserved: Rect = { x: 1100, y: 120, w: 144, h: 36 };
  const blockNear: Rect = { x: 200, y: 160, w: 520, h: 320 };
  const res = resolveFloatSlot(anchor, [blockNear], VP_DESKTOP, reserved);
  assert.equal(res.mode, 'float');
  if (res.mode === 'float') assert.equal(res.source, 'reserved');
});

test('coalesceFloatDelta merges same source within 100ms only', () => {
  const m = coalesceFloatDelta({ source: 't1', atMs: 100, delta: 15 }, { source: 't1', atMs: 180, delta: 15 });
  assert.deepEqual(m, { merged: true, delta: 30, atMs: 180 });
  const late = coalesceFloatDelta({ source: 't1', atMs: 100, delta: 15 }, { source: 't1', atMs: 250, delta: 15 });
  assert.deepEqual(late, { merged: false, delta: 15, atMs: 250 });
  const diff = coalesceFloatDelta({ source: 't1', atMs: 100, delta: 15 }, { source: 'run', atMs: 120, delta: 15 });
  assert.deepEqual(diff, { merged: false, delta: 15, atMs: 120 });
});

test('computeConduitPath routes bezier -> gutter -> split around obstacles', () => {
  const bounds: Rect = { x: 100, y: 100, w: 500, h: 200 };
  const clear = computeConduitPath([120, 200], [560, 200], [], bounds);
  assert.equal(clear.kind, 'bezier');

  const midBlock: Rect = { x: 280, y: 110, w: 120, h: 170 };
  const gutter = computeConduitPath([120, 200], [560, 200], [midBlock], bounds);
  assert.equal(gutter.kind, 'gutter');

  const hugeBlock: Rect = { x: 100, y: 0, w: 500, h: 500 };
  const split = computeConduitPath([120, 200], [560, 200], [hugeBlock], bounds);
  assert.equal(split.kind, 'split');
});
