/** Eager playable keys, ordered routes and the XP origin of the isolated demo. */
export const XP_PER_LEVEL = 500;
export const BASE_TOTAL_XP = 6400;
export const INITIAL_LEVEL = Math.floor(BASE_TOTAL_XP / XP_PER_LEVEL);
export const INITIAL_IN_LEVEL = BASE_TOTAL_XP % XP_PER_LEVEL;
export const INITIAL_PCT = INITIAL_IN_LEVEL * 100 / XP_PER_LEVEL;

// Suffixes remain the public control IDs across visual revisions.
export const HERO_CHIP_SEEDS = [
  { suffix: 'level', label: 'Goal' },
  { suffix: 'focus', label: 'Focus' },
  { suffix: 'habits', label: 'Streak' },
  { suffix: 'rest', label: 'Surge' },
] as const;

export type Skill = typeof HERO_CHIP_SEEDS[number]['suffix'];
export type Target = 0 | 1 | 2;
export const TARGETS = [
  { label: 'Launch', mode: 'planner', steps: ['level', 'focus', 'rest'] },
  { label: 'Overdrive', mode: 'focus', steps: ['focus', 'habits', 'rest'] },
  { label: 'Momentum', mode: 'habits', steps: ['habits', 'level', 'rest'] },
] as const;

export interface Build {
  target: Target;
  selected: readonly Skill[];
  matched: boolean;
  broken: boolean;
}
