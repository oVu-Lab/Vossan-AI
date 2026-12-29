import type { Form, LinkMask } from '../../juiceTypes';
import { HERO_SOLUTIONS, type SolutionMeta } from '../../heroTrackData';
import { edit, project, safeProject, type Board, type Draft, type Piece } from './board';

export const FOUR_SOLUTIONS = [
  [3, 'PF', 'C'],
  [3, 'FR', 'C'],
  [3, 'RF', 'C'],
  [2, 'P', 'FR'],
] as const;

export function countEdges(mask: LinkMask): number {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
}

export function projectCounterfactual(draft: Draft, piece: Piece): { addedMask: LinkMask; left: number; form: Form } | null {
  const cur = safeProject(draft.board);
  const nextDraft = edit(draft, piece);
  const next = safeProject(nextDraft.board);
  if (!cur || !next) return null;
  return {
    addedMask: (next.mask & ~cur.mask) as LinkMask,
    left: next.left,
    form: next.form,
  };
}

function lcpSubseqLen(now: string, goal: string): number {
  let j = 0;
  for (let i = 0; i < now.length && j < goal.length; i++) {
    if (now[i] === goal[j]) j++;
  }
  return j;
}

export interface ManualSuggestion {
  goalId: SolutionMeta['id'];
  action: 'add' | 'remove';
  piece: Piece;
  cost: number;
}

export function computeManualSuggestion(board: Board): ManualSuggestion | null {
  const candidates = HERO_SOLUTIONS.filter((s) => s.cut === board.cut);
  const curA = board.a.join('');
  const curB = board.b.join('');
  let best: { meta: SolutionMeta; cost: number; keepF: number; jA: number; jB: number } | null = null;

  for (const meta of candidates) {
    const jA = lcpSubseqLen(curA, meta.a);
    const jB = lcpSubseqLen(curB, meta.b);
    const cost = curA.length + meta.a.length - 2 * jA + (curB.length + meta.b.length - 2 * jB);
    const keepF = curA.includes('F') || curB.includes('F') ? 1 : 0;
    if (!best || cost < best.cost || (cost === best.cost && keepF > best.keepF)) {
      best = { meta, cost, keepF, jA, jB };
    }
  }
  if (!best || best.cost === 0) return null;
  const { meta, jA, jB, cost } = best;
  if (curA.length > jA) {
    const bad = [...board.a].find((p) => !meta.a.includes(p)) ?? board.a[board.a.length - 1];
    if (bad) return { goalId: meta.id, action: 'remove', piece: bad, cost };
  }
  if (curB.length > jB) {
    const bad = [...board.b].find((p) => !meta.b.includes(p)) ?? board.b[board.b.length - 1];
    if (bad) return { goalId: meta.id, action: 'remove', piece: bad, cost };
  }
  if (jA < meta.a.length) return { goalId: meta.id, action: 'add', piece: meta.a[jA] as Piece, cost };
  if (jB < meta.b.length) return { goalId: meta.id, action: 'add', piece: meta.b[jB] as Piece, cost };
  return null;
}

export function getBoardFeedback(draft: Draft, rejection?: string | null): { primary: string; secondary: string } {
  const proj = project(draft.board);
  const edges = countEdges(proj.mask);
  const secondary = `${edges}/2 links · ${proj.left * 5}m free`;
  if (rejection) return { primary: rejection, secondary };
  if (proj.left === 0) return { primary: 'Keep Plan or Rest?', secondary };
  if (!proj.playable) return { primary: 'Focus needs 10m together.', secondary };
  if (proj.form === 'none') {
    if (draft.board.cut === 2 && !draft.board.a.includes('P')) return { primary: 'Add Plan before Focus.', secondary };
    if (draft.board.cut === 3 && !draft.board.b.includes('C')) return { primary: 'What comes after the call?', secondary };
    return { primary: 'Keep Plan or Rest?', secondary };
  }
  return { primary: 'Ready · 5m protected', secondary };
}

export function resolveKeptToolInfo(board: Board, form: Form): SolutionMeta | null {
  if (form === 'none') return null;
  const a = board.a.join('');
  const b = board.b.join('');
  return HERO_SOLUTIONS.find((s) => s.cut === board.cut && s.a === a && s.b === b) ?? null;
}
