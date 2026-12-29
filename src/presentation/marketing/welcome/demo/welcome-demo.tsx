/**
 * Lazy entry module for the /welcome interactive demo and Hero Make Room engine.
 * Keeps board solver, ledger, hints, and demo UI strictly out of the initial closure.
 */
import { welcomeClock } from '../clock';
import type { HeroBoardCommand, HeroBoardSnapshot } from '../demoSeed';
import { project, type Board } from './engine/board';
import { getBoardFeedback, projectCounterfactual } from './engine/hints';
import { demoSession, type DemoSession } from './engine/demoSession';
import {
  getLevelFromXp,
  getRankForLevel,
  getXpPctFromXp,
  inLevel,
  runKind,
} from './engine/demoEngine';

export { DemoConsole, type ConsoleTabId } from './DemoConsole';
export { default } from './DemoConsole';

export function getDemoSession(): DemoSession {
  return demoSession;
}

function boardToCells(b: Board): HeroBoardSnapshot['a'] {
  return b.a;
}

export function buildHeroSnapshot(rejection?: string | null): HeroBoardSnapshot {
  const s = demoSession.getState();
  const proj = project(s.draft.board);
  const fb = getBoardFeedback(s.draft, rejection);
  const kind = runKind(s.draft);
  return {
    epoch: s.epoch,
    revision: s.revision,
    mode: s.draft.mode,
    cut: s.draft.board.cut,
    active: s.draft.board.active,
    a: boardToCells(s.draft.board),
    b: s.draft.board.b,
    mask: proj.mask,
    left: proj.left,
    form: proj.form,
    runKind: kind,
    status: s.focus.status,
    canUndo: s.undo.length > 0,
    level: getLevelFromXp(s.totalXp),
    inLevel: inLevel(s.totalXp),
    xpPct: getXpPctFromXp(s.totalXp),
    rank: getRankForLevel(getLevelFromXp(s.totalXp)),
    headline: fb.primary,
    subline: fb.secondary,
    keptLabel: s.kept?.ctaLabel ?? null,
    keptToolTitle: s.kept?.toolTitle ?? null,
    runningKind: s.focus.kind,
    remainingMs: s.focus.remainingMs,
    piecePreviewMasks: {
      P: projectCounterfactual(s.draft, 'P')?.addedMask ?? 0,
      F: projectCounterfactual(s.draft, 'F')?.addedMask ?? 0,
      R: projectCounterfactual(s.draft, 'R')?.addedMask ?? 0,
      C: projectCounterfactual(s.draft, 'C')?.addedMask ?? 0,
    },
  };
}

export function applyHeroCommand(cmd: HeroBoardCommand): HeroBoardSnapshot {
  const s = demoSession.getState();
  if (cmd.epoch !== s.epoch) {
    return buildHeroSnapshot(null);
  }
  const now = welcomeClock.now();
  let tx;
  switch (cmd.type) {
    case 'piece':
      tx = demoSession.dispatch({ type: 'EDIT_PIECE', piece: cmd.piece });
      break;
    case 'window':
      tx = demoSession.dispatch({ type: 'SELECT_WINDOW', windowId: cmd.windowId });
      break;
    case 'snap':
      tx = demoSession.dispatch({ type: 'TOGGLE_SNAP' });
      break;
    case 'swap':
      tx = demoSession.dispatch({ type: 'SWAP_WINDOWS' });
      break;
    case 'undo':
      tx = demoSession.dispatch(
        s.focus.status === 'running' || s.focus.status === 'paused'
          ? { type: 'CANCEL_DRAFT_RUN' }
          : { type: 'UNDO_DRAFT' },
      );
      break;
    case 'run':
      if (s.focus.status === 'running' || s.focus.status === 'paused') {
        tx = demoSession.dispatch({ type: 'TOGGLE_FOCUS', now });
      } else {
        tx = demoSession.dispatch({ type: 'RUN_DRAFT', now });
      }
      break;
    case 'reset':
      demoSession.resetSession();
      return buildHeroSnapshot(null);
  }
  return buildHeroSnapshot(tx?.result?.rejected ?? null);
}
