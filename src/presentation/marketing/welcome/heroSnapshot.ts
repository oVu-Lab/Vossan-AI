import { BASE_TOTAL_XP, INITIAL_IN_LEVEL, INITIAL_LEVEL, INITIAL_PCT, type Target } from './demoSeed';

export interface HeroBoardSnapshot {
  target: Target;
  selected: readonly string[];
  drive: number;
  calm: number;
  matched: boolean;
  xp: number;
  level: number;
  inLevel: number;
  xpPct: number;
  rank: string;
  delta: number;
  firstMatch: boolean;
  levelUp: boolean;
  revision: number;
  source: 'hero' | 'demo';
}

let snapshot: HeroBoardSnapshot = {
  target: 0, selected: [], drive: 0, calm: 0, matched: false,
  xp: BASE_TOTAL_XP, level: INITIAL_LEVEL, inLevel: INITIAL_IN_LEVEL, xpPct: INITIAL_PCT,
  rank: 'WAYFINDER', delta: 0, firstMatch: false, levelUp: false, revision: 0, source: 'hero',
};
const listeners = new Set<() => void>();
export const getHeroBoardSnapshot = () => snapshot;
export function subscribeHeroBoard(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publishHeroSnapshot(next: Omit<HeroBoardSnapshot, 'revision'>) {
  snapshot = { ...next, revision: snapshot.revision + 1 };
  for (const notify of listeners) notify();
}
