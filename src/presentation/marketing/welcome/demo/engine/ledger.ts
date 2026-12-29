import type { LinkMask } from '../../juiceTypes';
import { BASE_TOTAL_XP, XP_PER_LEVEL } from '../../demoSeed';

export const AWARDS = {
  'task:t1': 15,
  'task:t2': 15,
  'habit:run': 15,
  'habit:journal': 15,
  'focus:slot': 35,
  'plan:fit': 40,
} as const;

export type AwardKey = keyof typeof AWARDS;
export type Mutation = readonly [AwardKey, boolean];

export interface Ledger {
  totalXp: number;
  awardedItemXp: Record<string, number>;
  ever: Partial<Record<AwardKey, true>>;
  shown13: boolean;
  seenEdges: number;
}

export interface SettleResult {
  ledger: Ledger;
  actual: number;
  ceremony: boolean;
  firstFit: boolean;
  qualified: boolean;
  fresh: LinkMask;
}

const RANK_BY_LEVEL: Readonly<Record<number, string>> = {
  12: 'WAYFINDER',
  13: 'PATHMAKER',
  14: 'ARCHITECT',
  15: 'STEWARD',
  16: 'MENTOR',
};

export const getLevelFromXp = (x: number): number => Math.floor(x / XP_PER_LEVEL);
export const inLevel = (x: number): number => ((x % XP_PER_LEVEL) + XP_PER_LEVEL) % XP_PER_LEVEL;
export const getXpPctFromXp = (x: number): number => (inLevel(x) * 100) / XP_PER_LEVEL;
export const getRankForLevel = (level: number): string => RANK_BY_LEVEL[level] ?? 'LUMINARY';

export function settle(s: Ledger, changes: readonly Mutation[], mask: LinkMask): SettleResult {
  const next: Record<string, number> = { ...s.awardedItemXp };
  const ever: Partial<Record<AwardKey, true>> = { ...s.ever };
  const first: AwardKey[] = [];
  let delta = 0;

  for (const [key, on] of changes) {
    if (!Object.hasOwn(AWARDS, key)) continue;
    const exists = Object.hasOwn(next, key);
    if (on === exists || (!on && key === 'focus:slot')) continue;
    if (on) {
      if (key === 'plan:fit' && !Object.hasOwn(next, 'focus:slot')) {
        throw new Error('bad order');
      }
      next[key] = AWARDS[key];
      delta += next[key];
      if (!ever[key]) first.push(key);
      ever[key] = true;
    } else {
      delta -= next[key];
      delete next[key];
    }
  }

  const totalXp = Math.max(BASE_TOTAL_XP, s.totalXp + delta);
  const actual = totalXp - s.totalXp;
  const crosses = getLevelFromXp(s.totalXp) < getLevelFromXp(totalXp);
  const ceremony = crosses && !s.shown13 && first.length > 0;
  const fresh = (mask & ~s.seenEdges) as LinkMask;

  return {
    ledger: {
      totalXp,
      awardedItemXp: next,
      ever,
      shown13: s.shown13 || crosses,
      seenEdges: s.seenEdges | mask,
    },
    actual,
    ceremony,
    firstFit: first.includes('plan:fit'),
    qualified: first.length > 0,
    fresh: (first.length > 0 ? fresh : 0) as LinkMask,
  };
}
