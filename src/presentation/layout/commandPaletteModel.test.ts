import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PALETTE_ACTIONS,
  buildPaletteNavigationItems,
  parseNavigationChord,
  shouldIgnoreKeyboardShortcut,
} from './commandPaletteModel';

test('palette action list includes the required navigation, utilities and intensity choices', () => {
  assert.deepEqual(PALETTE_ACTIONS.map((action) => action.label), [
    'New task',
    'Start focus 25 min',
    'Start focus 50 min',
    'Ask Coach',
    'Toggle theme',
    'Toggle sound',
    'HUD Intensity: Minimal',
    'HUD Intensity: Standard',
    'HUD Intensity: Max',
    'Customize dashboard',
    'Export data',
  ]);
});

test('navigation palette includes every route with its cluster and description', () => {
  const items = buildPaletteNavigationItems([
    { label: 'Daily Core', items: [{ to: '/', label: 'Dashboard', description: 'Daily overview' }] },
    { label: 'Workspace', items: [{ to: '/settings', label: 'Settings' }] },
  ]);
  assert.deepEqual(items, [
    { to: '/', label: 'Dashboard', description: 'Daily overview', groupLabel: 'Daily Core' },
    { to: '/settings', label: 'Settings', description: undefined, groupLabel: 'Workspace' },
  ]);
});

test('navigation chord parser accepts the five documented g-chords only within 900ms', () => {
  assert.equal(parseNavigationChord('g', 'd', 900), '/');
  assert.equal(parseNavigationChord('G', 'C', 400), '/coach');
  assert.equal(parseNavigationChord('g', 'f', 250), '/focus');
  assert.equal(parseNavigationChord('g', 'h', 700), '/habits');
  assert.equal(parseNavigationChord('g', 'p', 0), '/planner');
  assert.equal(parseNavigationChord('g', 'x', 300), null);
  assert.equal(parseNavigationChord('g', 'd', 901), null);
  assert.equal(parseNavigationChord('x', 'd', 100), null);
});

test('shortcut guard ignores editable fields and contenteditable descendants', () => {
  for (const tagName of ['INPUT', 'textarea', 'select']) {
    assert.equal(shouldIgnoreKeyboardShortcut({ tagName }), true);
  }
  assert.equal(shouldIgnoreKeyboardShortcut({ isContentEditable: true }), true);
  assert.equal(shouldIgnoreKeyboardShortcut({ closest: (selector) => selector === '[contenteditable="true"]' }), true);
  assert.equal(shouldIgnoreKeyboardShortcut({ tagName: 'button' }), false);
  assert.equal(shouldIgnoreKeyboardShortcut(null), false);
});
