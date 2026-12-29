/**
 * Eager-safe Hero board state proxy. Zero static imports from demo/, stage/, fx/, or OGL.
 * Queues at most 8 user intents until lazy welcome-demo chunk arrives, tagged by (epoch, seq).
 */
import {
  DEFAULT_HEADLINE,
  DEFAULT_SUBLINE,
  INITIAL_IN_LEVEL,
  INITIAL_LEVEL,
  INITIAL_PCT,
  INITIAL_RANK,
  type HeroBoardCommand,
  type HeroBoardSnapshot,
  type Piece,
  type WindowId,
} from './demoSeed';

export type { HeroBoardCommand, HeroBoardSnapshot };

const MAX_QUEUE = 8;
const INITIAL_SNAPSHOT: HeroBoardSnapshot = {
  epoch: 1, revision: 0, mode: 'snap', cut: 3, active: 'a', a: [], b: [],
  mask: 0, left: 5, form: 'none', runKind: 'check', status: 'idle', canUndo: false,
  level: INITIAL_LEVEL, inLevel: INITIAL_IN_LEVEL, xpPct: INITIAL_PCT, rank: INITIAL_RANK,
  headline: DEFAULT_HEADLINE, subline: DEFAULT_SUBLINE, keptLabel: null, keptToolTitle: null,
  runningKind: 'timer', remainingMs: 1_500_000, piecePreviewMasks: { P: 0, F: 0, R: 0, C: 0 },
};

let snapshot: HeroBoardSnapshot = INITIAL_SNAPSHOT;
let nextSeq = 1;
let pending: HeroBoardCommand[] = [];
const listeners = new Set<() => void>();
let demoModPromise: Promise<typeof import('./demo/welcome-demo')> | null = null;
let loadedMod: typeof import('./demo/welcome-demo') | null = null;

function notify(next: HeroBoardSnapshot): void {
  snapshot = next;
  for (const l of listeners) l();
}

export function getHeroBoardSnapshot(): HeroBoardSnapshot { return snapshot; }
export function subscribeHeroBoard(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function ensureDemoLoaded(): Promise<typeof import('./demo/welcome-demo')> {
  if (!demoModPromise) {
    demoModPromise = import('./demo/welcome-demo').then((mod) => {
      loadedMod = mod;
      const queued = pending;
      pending = [];
      for (const cmd of queued) {
        if (cmd.epoch === mod.getDemoSession().getState().epoch) mod.applyHeroCommand(cmd);
      }
      mod.getDemoSession().subscribe(() => notify(mod.buildHeroSnapshot(null)));
      notify(mod.buildHeroSnapshot(null));
      return mod;
    });
  }
  return demoModPromise;
}

export function sendHeroCommand(
  cmd: { type: 'piece'; piece: Piece } | { type: 'window'; windowId: WindowId } | { type: 'snap' | 'swap' | 'undo' | 'run' | 'reset' },
): void {
  const epoch = snapshot.epoch;
  const full = { ...cmd, epoch, seq: nextSeq++ } as HeroBoardCommand;

  if (cmd.type === 'reset') {
    pending = [];
    notify(loadedMod ? loadedMod.applyHeroCommand(full) : { ...INITIAL_SNAPSHOT, epoch: epoch + 1 });
    return;
  }
  if (loadedMod) {
    notify(loadedMod.applyHeroCommand(full));
    return;
  }
  if (pending.length < MAX_QUEUE) pending.push(full);
  void ensureDemoLoaded();
}
