import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialDraft,
  edit,
  encodeActionMask,
  project,
  runKind,
  slots,
  snap,
  start,
  swap,
  toggleSnap,
  type Board,
  type Piece,
} from './board';

const PIECES: readonly Piece[] = ['P', 'F', 'C', 'R'];

function permutations<T>(arr: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const tail of permutations(rest, k - 1)) out.push([arr[i], ...tail]);
  }
  return out;
}

function enumerateManualBoards(): Board[] {
  const seen = new Set<string>();
  const boards: Board[] = [];
  for (const cut of [2, 3] as const) {
    for (let k = 0; k <= 4; k++) {
      for (const perm of permutations(PIECES, k)) {
        for (let split = 0; split <= perm.length; split++) {
          const a = perm.slice(0, split);
          const b = perm.slice(split);
          if (slots(a) > cut || slots(b) > 5 - cut) continue;
          const key = `${cut}|${a.join('')}|${b.join('')}`;
          if (seen.has(key)) continue;
          seen.add(key);
          boards.push({ cut, a, b, active: 'a' });
        }
      }
    }
  }
  return boards;
}

test('independently enumerates all 198 manual boards and exact 4 solutions', () => {
  const boards = enumerateManualBoards();
  assert.equal(boards.length, 198);

  const byCut = { 2: { noF: 0, withF: 0 }, 3: { noF: 0, withF: 0 } };
  let playable = 0;
  let left1WithF = 0;
  const solutions: string[] = [];
  const fullTwoEdge: string[] = [];

  for (const b of boards) {
    const p = project(b);
    const hasF = b.a.includes('F') || b.b.includes('F');
    byCut[b.cut][hasF ? 'withF' : 'noF']++;
    if (p.playable) playable++;
    if (p.left === 1 && hasF) left1WithF++;
    const edgeCount = (p.mask & 1) + ((p.mask >> 1) & 1) + ((p.mask >> 2) & 1);
    if (p.form !== 'none') solutions.push(`${b.cut}:${b.a.join('')}/${b.b.join('')}`);
    else if (edgeCount === 2 && p.left === 0) fullTwoEdge.push(`${b.cut}:${b.a.join('')}/${b.b.join('')}`);
  }

  assert.deepEqual(byCut, { 2: { noF: 43, withF: 56 }, 3: { noF: 43, withF: 56 } });
  assert.equal(playable, 112);
  assert.equal(left1WithF, 48);
  assert.deepEqual(solutions.sort(), ['2:P/FR', '3:FR/C', '3:PF/C', '3:RF/C']);
  assert.equal(fullTwoEdge.length, 4);
});

test('24 three-chip sequences: 3/24 manual vs 12/24 Snap', () => {
  const seqs = permutations(PIECES, 3);
  assert.equal(seqs.length, 24);
  let manualOk = 0;
  let snapOk = 0;
  let snapPf = 0;
  let snapFr = 0;
  let snapRf = 0;

  for (const seq of seqs) {
    let dm = { mode: 'manual' as const, board: start };
    let ds = createInitialDraft();
    for (const p of seq) {
      dm = edit(dm, p) as typeof dm;
      ds = edit(ds, p);
    }
    if (project(dm.board).form !== 'none') manualOk++;
    if (project(ds.board).form !== 'none') {
      snapOk++;
      const sig = `${ds.board.a.join('')}/${ds.board.b.join('')}`;
      if (sig === 'PF/C') snapPf++;
      else if (sig === 'FR/C') snapFr++;
      else if (sig === 'RF/C') snapRf++;
    }
  }
  assert.equal(manualOk, 3);
  assert.equal(snapOk, 12);
  assert.equal(snapPf, 6);
  assert.equal(snapFr, 3);
  assert.equal(snapRf, 3);
});

test('65 Snap histories collapse to 24 layouts with 3 solutions in 198', () => {
  const manualSet = new Set(enumerateManualBoards().map((b) => `${b.cut}:${b.a.join('')}/${b.b.join('')}`));
  const histByLen = [0, 0, 0, 0, 0];
  const layoutsByLen = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
  const allLayouts = new Set<string>();
  const solutions = new Set<string>();

  for (let k = 0; k <= 4; k++) {
    const perms = permutations(PIECES, k);
    histByLen[k] = perms.length;
    for (const perm of perms) {
      const d = snap(perm);
      const sig = `${d.board.cut}:${d.board.a.join('')}/${d.board.b.join('')}`;
      assert.ok(manualSet.has(sig));
      layoutsByLen[k].add(sig);
      allLayouts.add(sig);
      if (project(d.board).form !== 'none') solutions.add(sig);
    }
  }
  assert.deepEqual(histByLen, [1, 4, 12, 24, 24]);
  assert.deepEqual(layoutsByLen.map((s) => s.size), [1, 4, 8, 8, 3]);
  assert.equal(allLayouts.size, 24);
  assert.deepEqual([...solutions].sort(), ['3:FR/C', '3:PF/C', '3:RF/C']);
});

test('96 four-chip + remove paths yield 48 valid Snap solutions', () => {
  const perms4 = permutations(PIECES, 4);
  assert.equal(perms4.length, 24);
  let total = 0;
  let valid = 0;
  for (const perm of perms4) {
    const full = snap(perm);
    assert.equal(project(full.board).form, 'none');
    assert.equal(project(full.board).left, 0);
    for (const rem of PIECES) {
      total++;
      const after = edit(full, rem);
      if (project(after.board).form !== 'none') valid++;
    }
  }
  assert.equal(total, 96);
  assert.equal(valid, 48);
});

test('encodeActionMask, 6-step blind spot, reverse removal, swap involution, toggleSnap', () => {
  assert.equal(encodeActionMask({ cut: 3, a: ['P', 'F'], b: ['C'], active: 'a' }), 1681);

  // 6-step blind spot under Snap: F, P, R, C (full, Check), -R (PF/C, Run)
  let d = createInitialDraft();
  for (const p of ['F', 'P', 'R', 'C'] as const) d = edit(d, p);
  assert.equal(project(d.board).left, 0);
  assert.equal(runKind(d), 'check');
  const solved = edit(d, 'R');
  assert.equal(`${solved.board.a.join('')}/${solved.board.b.join('')}`, 'PF/C');
  assert.equal(runKind(solved), 'run');

  // Reverse removal (-P instead of -R) promotes R to front window -> FR/C
  const alt = edit(d, 'P');
  assert.equal(`${alt.board.a.join('')}/${alt.board.b.join('')}`, 'FR/C');
  assert.equal(project(alt.board).form, 'rhythm');

  // Swap involution restores board identically
  const sample: Board = { cut: 3, a: ['P', 'F'], b: ['C'], active: 'a' };
  const s1 = swap(sample);
  assert.deepEqual({ cut: s1.cut, a: s1.a, b: s1.b, active: s1.active }, { cut: 2, a: ['C'], b: ['P', 'F'], active: 'b' });
  assert.deepEqual(swap(s1), sample);

  // toggleSnap preserves piece set
  const man = toggleSnap(solved);
  assert.equal(man.mode, 'manual');
  assert.deepEqual([...man.board.a, ...man.board.b].sort(), ['C', 'F', 'P']);
  const back = toggleSnap(man);
  assert.equal(back.mode, 'snap');
  assert.deepEqual([...back.board.a, ...back.board.b].sort(), ['C', 'F', 'P']);

  assert.throws(() => project({ cut: 3, a: ['P', 'F', 'R'], b: ['C'], active: 'a' }), RangeError);
  assert.throws(() => snap(['P', 'P']), Error);
});
