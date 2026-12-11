import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyPointerGesture,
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
});
