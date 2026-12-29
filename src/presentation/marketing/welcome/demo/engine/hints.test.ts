import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialDraft, edit, snap } from './board';
import {
  FOUR_SOLUTIONS,
  computeManualSuggestion,
  countEdges,
  getBoardFeedback,
  projectCounterfactual,
  resolveKeptToolInfo,
} from './hints';

test('FOUR_SOLUTIONS matches exact canonical tuples and countEdges counts bits', () => {
  assert.deepEqual(FOUR_SOLUTIONS, [
    [3, 'PF', 'C'],
    [3, 'FR', 'C'],
    [3, 'RF', 'C'],
    [2, 'P', 'FR'],
  ]);
  assert.equal(countEdges(0), 0);
  assert.equal(countEdges(1), 1);
  assert.equal(countEdges(3), 2);
  assert.equal(countEdges(6), 2);
});

test('projectCounterfactual computes delta mask without mutating draft', () => {
  const d0 = createInitialDraft();
  const dF = edit(d0, 'F');
  const cfP = projectCounterfactual(dF, 'P');
  assert.ok(cfP);
  assert.equal(cfP.addedMask, 1);
  assert.equal(cfP.left, 2);
  assert.equal(dF.board.a.join(''), 'F');

  const dPF = edit(dF, 'P');
  const cfC = projectCounterfactual(dPF, 'C');
  assert.ok(cfC);
  assert.equal(cfC.addedMask, 2);
  assert.equal(cfC.form, 'echo');
});

test('computeManualSuggestion suggests valid edits and never demands C on cut=2', () => {
  const sEmpty2 = computeManualSuggestion({ cut: 2, a: [], b: [], active: 'a' });
  assert.ok(sEmpty2);
  assert.equal(sEmpty2.goalId, 'return-pfr');
  assert.notEqual(sEmpty2.piece, 'C');

  const fbCut2 = getBoardFeedback({ mode: 'manual', board: { cut: 2, a: [], b: ['F'], active: 'a' } });
  assert.equal(fbCut2.primary, 'Add Plan before Focus.');
  assert.equal(fbCut2.secondary, '0/2 links · 15m free');

  const fbCut3 = getBoardFeedback(edit(edit(createInitialDraft(), 'F'), 'P'));
  assert.equal(fbCut3.primary, 'What comes after the call?');

  const fbFull = getBoardFeedback(snap(['P', 'F', 'R', 'C']));
  assert.equal(fbFull.primary, 'Keep Plan or Rest?');
  assert.equal(fbFull.secondary, '2/2 links · 0m free');

  const fbSolved = getBoardFeedback(snap(['P', 'F', 'C']));
  assert.equal(fbSolved.primary, 'Ready · 5m protected');
  assert.equal(fbSolved.secondary, '2/2 links · 5m free');
});

test('resolveKeptToolInfo maps all 4 solutions and rejects form none', () => {
  assert.equal(resolveKeptToolInfo({ cut: 3, a: ['P', 'F'], b: ['C'], active: 'a' }, 'echo')?.toolTitle, 'Recall first');
  assert.equal(resolveKeptToolInfo({ cut: 3, a: ['F', 'R'], b: ['C'], active: 'a' }, 'rhythm')?.toolTitle, 'Pause after');
  assert.equal(resolveKeptToolInfo({ cut: 3, a: ['R', 'F'], b: ['C'], active: 'a' }, 'rhythm')?.toolTitle, 'Pause first');
  assert.equal(resolveKeptToolInfo({ cut: 2, a: ['P'], b: ['F', 'R'], active: 'a' }, 'return')?.toolTitle, 'Resume with cue');
  assert.equal(resolveKeptToolInfo({ cut: 3, a: ['F'], b: [], active: 'a' }, 'none'), null);
});
