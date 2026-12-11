import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyPointerGesture,
  createPointerClickDeduper,
  isPointInHoverTriangle,
  resolveRouteDirection,
  resolveScrubIndex,
  resolveNextRovingIndex,
  resolvePointerReleaseGesture,
  readScrollPosition,
  readSessionStorageValue,
  saveScrollPosition,
  writeSessionStorageValue,
} from './interactionCraft';
import { resolveSyncedParamValue } from '../hooks/useUrlSyncedState';

describe('Interaction Craft & State Continuity Utilities', () => {
  it('1. Gesture slop & dominant-axis locking disambiguates tap, long-press, horizontal swipe, and vertical scroll', () => {
    // Within 9px touch slop -> pending or long-press
    assert.equal(classifyPointerGesture(3, 4, 80), 'pending');
    assert.equal(classifyPointerGesture(4, 2, 500), 'long-press');

    // Dominant horizontal motion (|dx| > |dy| * 1.25) -> swipe-x
    assert.equal(classifyPointerGesture(30, 8, 120), 'swipe-x');
    assert.equal(classifyPointerGesture(-48, 15, 140), 'swipe-x');

    // Dominant vertical motion -> swipe-y (never hijacks scroll)
    assert.equal(classifyPointerGesture(8, 30, 120), 'swipe-y');

    // Release resolution requires >= 44px horizontal travel to commit swipe
    assert.equal(resolvePointerReleaseGesture(4, 3, 90), 'tap');
    assert.equal(resolvePointerReleaseGesture(-60, 10, 150), 'swipe-left');
    assert.equal(resolvePointerReleaseGesture(58, -12, 150), 'swipe-right');
    assert.equal(resolvePointerReleaseGesture(22, 4, 150), 'cancel');
    assert.equal(resolvePointerReleaseGesture(6, 55, 150), 'cancel');
  });

  it('2. Roving tabindex resolves Arrow keys, Home, and End with wrap-around and orientation', () => {
    // Horizontal wrap-around
    assert.equal(resolveNextRovingIndex(0, 'ArrowRight', 4, 'horizontal'), 1);
    assert.equal(resolveNextRovingIndex(3, 'ArrowRight', 4, 'horizontal'), 0);
    assert.equal(resolveNextRovingIndex(0, 'ArrowLeft', 4, 'horizontal'), 3);
    assert.equal(resolveNextRovingIndex(2, 'Home', 4, 'horizontal'), 0);
    assert.equal(resolveNextRovingIndex(1, 'End', 4, 'horizontal'), 3);
    assert.equal(resolveNextRovingIndex(1, 'ArrowDown', 4, 'horizontal'), null);

    // Vertical without loop
    assert.equal(resolveNextRovingIndex(0, 'ArrowUp', 3, 'vertical', false), 0);
    assert.equal(resolveNextRovingIndex(2, 'ArrowDown', 3, 'vertical', false), 2);
    assert.equal(resolveNextRovingIndex(1, 'ArrowDown', 3, 'vertical', false), 2);

    // Both axes
    assert.equal(resolveNextRovingIndex(1, 'ArrowDown', 4, 'both'), 2);
    assert.equal(resolveNextRovingIndex(1, 'ArrowLeft', 4, 'both'), 0);

    // Unrelated keys ignored
    assert.equal(resolveNextRovingIndex(0, 'Enter', 4, 'both'), null);
    assert.equal(resolveNextRovingIndex(0, 'ArrowRight', 0, 'horizontal'), null);
  });

  it('3. URL synced param validator accepts allowed values and safely falls back on unknown params', () => {
    const allowed = ['7d', '30d', '90d', 'custom'] as const;
    assert.equal(resolveSyncedParamValue('7d', allowed, '30d'), '7d');
    assert.equal(resolveSyncedParamValue('90d', allowed, '30d'), '90d');
    assert.equal(resolveSyncedParamValue('invalid', allowed, '30d'), '30d');
    assert.equal(resolveSyncedParamValue(null, allowed, '30d'), '30d');
  });

  it('4. Session storage draft & scroll restoration helpers round-trip cleanly with a mock sessionStorage', () => {
    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };

    try {
      assert.equal(readSessionStorageValue('vossan:test-draft', 'empty'), 'empty');
      assert.equal(writeSessionStorageValue('vossan:test-draft', 'Draft note'), true);
      assert.equal(readSessionStorageValue('vossan:test-draft', 'empty'), 'Draft note');

      // Clearing empty string removes key
      assert.equal(writeSessionStorageValue('vossan:test-draft', ''), true);
      assert.equal(readSessionStorageValue('vossan:test-draft', 'empty'), 'empty');

      // Scroll restoration round-trip
      saveScrollPosition('/habits', 248.7);
      assert.equal(readScrollPosition('/habits'), 249);
      assert.equal(readScrollPosition('/goals'), 0);
    } finally {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  });

  it('5. Pointer scrub index resolves discrete magnetic detents and clamps cleanly outside track bounds', () => {
    // 5-segment track from x=100 to x=350 (width=250 -> 50px per detent)
    assert.equal(resolveScrubIndex(50, 100, 250, 5), 0);
    assert.equal(resolveScrubIndex(100, 100, 250, 5), 0);
    assert.equal(resolveScrubIndex(149, 100, 250, 5), 0);
    assert.equal(resolveScrubIndex(151, 100, 250, 5), 1);
    assert.equal(resolveScrubIndex(225, 100, 250, 5), 2);
    assert.equal(resolveScrubIndex(349, 100, 250, 5), 4);
    assert.equal(resolveScrubIndex(500, 100, 250, 5), 4);
    assert.equal(resolveScrubIndex(120, 100, 0, 5), 0);
  });

  it('6. Safe-triangle hover corridor keeps diagonal motion toward popover/tooltip alive and rejects away motion', () => {
    // Popover below trigger: rect [100..300, 200..320], cursor leaves trigger at (200, 160)
    const targetBelow = { left: 100, right: 300, top: 200, bottom: 320 };
    const originAbove = { x: 200, y: 160 };
    // Moving diagonally down-left toward popover -> inside safe triangle
    assert.equal(isPointInHoverTriangle({ x: 170, y: 185 }, originAbove, targetBelow), true);
    // Inside target rect -> true
    assert.equal(isPointInHoverTriangle({ x: 220, y: 240 }, originAbove, targetBelow), true);
    // Moving far sideways away from popover -> outside safe triangle
    assert.equal(isPointInHoverTriangle({ x: 20, y: 170 }, originAbove, targetBelow), false);

    // Tooltip above dock trigger: rect [120..240, 400..440], cursor leaves dock at (180, 480)
    const targetAbove = { left: 120, right: 240, top: 400, bottom: 440 };
    const originBelow = { x: 180, y: 480 };
    assert.equal(isPointInHoverTriangle({ x: 165, y: 455 }, originBelow, targetAbove), true);
    assert.equal(isPointInHoverTriangle({ x: 40, y: 475 }, originBelow, targetAbove), false);
  });

  it('7. TactileRatingControl pointer+click deduper fires onChange exactly once on pointer press+release+click and once on keyboard click', () => {
    const deduper = createPointerClickDeduper();
    let commits = 0;

    // Simulate pointerdown -> scrub commits once, then synthetic button click fires
    deduper.markPointerHandled();
    commits += 1; // pointerdown scrub commit
    if (deduper.consumeClick()) {
      commits += 1; // should NOT fire!
    }
    assert.equal(commits, 1, 'Pointer press + release + synthetic click must fire onChange exactly once');

    // Subsequent keyboard activation (Enter/Space -> click without pointerdown) must commit once
    if (deduper.consumeClick()) {
      commits += 1;
    }
    assert.equal(commits, 2, 'Keyboard/non-pointer click must still fire onChange once');

    // Pointer cancel resets state cleanly so a following click still works
    deduper.markPointerHandled();
    deduper.reset();
    if (deduper.consumeClick()) {
      commits += 1;
    }
    assert.equal(commits, 3);
  });

  it('8. resolveRouteDirection maps dock index delta to directional slide sign (-1, 0, 1)', () => {
    assert.equal(resolveRouteDirection(0, 2), 1);
    assert.equal(resolveRouteDirection(3, 1), -1);
    assert.equal(resolveRouteDirection(2, 2), 0);
    assert.equal(resolveRouteDirection(-1, 2), 0);
    assert.equal(resolveRouteDirection(2, -1), 0);
  });

  it('9. Drag across 1..5 without synthetic click resets cleanly on pointerup tick so next keyboard Enter/Space is never swallowed', async () => {
    const deduper = createPointerClickDeduper();
    // Simulate pointerdown + drag across detents -> pointerup schedules tick reset (no synthetic click fires when pointerup lands off original button)
    deduper.markPointerHandled();
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        deduper.reset();
        resolve();
      }, 0);
    });
    // Next keyboard Enter/Space fires onClick -> MUST be consumed as a valid activation
    assert.equal(deduper.consumeClick(), true, 'Keyboard activation after pointer drag must never be swallowed');
  });
});
