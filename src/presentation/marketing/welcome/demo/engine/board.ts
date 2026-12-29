import type { Axes, Form, LinkMask } from '../../juiceTypes';
import type { Piece, WindowId } from '../../demoSeed';

export type { Piece, WindowId };

export type Board = Readonly<{
  cut: 2 | 3;
  a: readonly Piece[];
  b: readonly Piece[];
  active: WindowId;
}>;

export type Projection = {
  mask: LinkMask;
  left: number;
  axes: Axes;
  form: Form;
  playable: boolean;
};

export type Draft =
  | { mode: 'snap'; picks: readonly Piece[]; board: Board }
  | { mode: 'manual'; board: Board };

export type RunKind = 'run' | 'practice' | 'check';

const VALID_PIECES: ReadonlySet<string> = new Set(['P', 'F', 'C', 'R']);

export const slots = (xs: readonly Piece[]): number =>
  xs.reduce((n, x) => n + (x === 'F' ? 2 : 1), 0);

export const start: Board = { cut: 3, a: [], b: [], active: 'a' };

export function project(b: Board): Projection {
  if (!b || !Array.isArray(b.a) || !Array.isArray(b.b)) {
    throw new RangeError('invalid draft');
  }
  const all = [...b.a, ...b.b];
  if (
    (b.cut !== 2 && b.cut !== 3) ||
    (b.active !== 'a' && b.active !== 'b') ||
    all.some((v) => !VALID_PIECES.has(v)) ||
    new Set(all).size !== all.length ||
    slots(b.a) > b.cut ||
    slots(b.b) > 5 - b.cut
  ) {
    throw new RangeError('invalid draft');
  }
  const a = b.a.join('');
  const z = b.b.join('');
  const seq = a + z;
  const p = seq.includes('PF');
  const c = a.includes('F') && z.startsWith('C');
  const hasRest = (s: string) => s.includes('RF') || s.includes('FR');
  const r = hasRest(a) || hasRest(z);
  const m = Number(p) + 2 * Number(c) + 4 * Number(r);
  if (m === 7) throw new RangeError('invalid edges');
  const left = 5 - slots(all);
  const form: Form =
    left < 1 ? 'none' : m === 3 ? 'echo' : m === 6 ? 'rhythm' : m === 5 ? 'return' : 'none';
  return {
    mask: m as LinkMask,
    left,
    form,
    playable: seq.includes('F'),
    axes: [
      Number(seq.includes('P')),
      2 * Number(seq.includes('F')),
      Number(seq.includes('C')),
      Number(seq.includes('R')),
    ],
  };
}

export function safeProject(b: Board): Projection | null {
  try {
    return project(b);
  } catch {
    return null;
  }
}

export function place(b: Board, k: Piece): Board {
  const loc: WindowId | null = b.a.includes(k) ? 'a' : b.b.includes(k) ? 'b' : null;
  if (loc) {
    return { ...b, [loc]: b[loc].filter((x) => x !== k), active: loc };
  }
  const v = b.active;
  const other: WindowId = v === 'a' ? 'b' : 'a';
  const t = [...b[v], k];
  const n = v === 'a' ? b.cut : 5 - b.cut;
  if (slots(t) > n) return b;
  return { ...b, [v]: t, active: slots(t) === n && slots(b[other]) < 5 - n ? other : v };
}

export function swap(b: Board): Board {
  return { cut: b.cut === 3 ? 2 : 3, a: [...b.b], b: [...b.a], active: b.active === 'a' ? 'b' : 'a' };
}

export function snap(picks: readonly Piece[], active: WindowId = 'a'): Draft {
  if (
    picks.length > 4 ||
    new Set(picks).size !== picks.length ||
    picks.some((k) => !VALID_PIECES.has(k))
  ) {
    throw new Error('bad selection');
  }
  const [near, extra] = picks.filter((k) => k === 'P' || k === 'R');
  const a: Piece[] = picks.filter((k) => k === 'F' || k === near);
  if (a[0] === 'F' && a[1] === 'P') a.reverse();
  const b: Piece[] = picks.includes('C') ? ['C'] : [];
  if (extra) b.push(extra);
  return { mode: 'snap', picks: [...picks], board: { cut: 3, a, b, active } };
}

export function edit(d: Draft, k: Piece): Draft {
  if (d.mode === 'manual') return { mode: 'manual', board: place(d.board, k) };
  const p = d.picks;
  return snap(p.includes(k) ? p.filter((x) => x !== k) : [...p, k], d.board.active);
}

export function toggleSnap(d: Draft): Draft {
  return d.mode === 'snap'
    ? { mode: 'manual', board: cloneBoard(d.board) }
    : snap([...d.board.a, ...d.board.b], d.board.active);
}

export function runKind(d: Draft): RunKind {
  const p = project(d.board);
  if (p.form !== 'none') return 'run';
  return d.mode === 'manual' && p.playable ? 'practice' : 'check';
}

export function cloneBoard(b: Board): Board {
  return { cut: b.cut, a: [...b.a], b: [...b.b], active: b.active };
}

export function cloneDraft(d: Draft): Draft {
  return d.mode === 'snap'
    ? { mode: 'snap', picks: [...d.picks], board: cloneBoard(d.board) }
    : { mode: 'manual', board: cloneBoard(d.board) };
}

export function createInitialDraft(): Draft {
  return snap([]);
}

const PIECE_CODE: Readonly<Record<Piece, number>> = { P: 1, F: 2, C: 3, R: 4 };

/**
 * Encodes a normalized Board into a 15-bit integer (5 cells x 3 bits, low index left).
 * Example: PF / C -> [1, 2, 2, 3, 0] -> 1681.
 */
export function encodeActionMask(b: Board): number {
  const cells = [0, 0, 0, 0, 0];
  let idx = 0;
  for (const p of b.a) {
    const code = PIECE_CODE[p];
    cells[idx++] = code;
    if (p === 'F') cells[idx++] = code;
  }
  idx = b.cut;
  for (const p of b.b) {
    const code = PIECE_CODE[p];
    cells[idx++] = code;
    if (p === 'F') cells[idx++] = code;
  }
  let mask = 0;
  for (let i = 0; i < 5; i++) mask |= cells[i] << (3 * i);
  return mask;
}
