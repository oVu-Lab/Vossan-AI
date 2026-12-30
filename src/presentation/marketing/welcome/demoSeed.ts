/** Eager constants shared by the playable hero and the lazy demo engine. */
export const XP_PER_LEVEL = 500;
export const BASE_TOTAL_XP = 6400;
export const INITIAL_LEVEL = Math.floor(BASE_TOTAL_XP / XP_PER_LEVEL);
export const INITIAL_IN_LEVEL = BASE_TOTAL_XP % XP_PER_LEVEL;
export const INITIAL_PCT = INITIAL_IN_LEVEL * 100 / XP_PER_LEVEL;

export const HERO_CHIP_SEEDS = [
  { suffix: 'focus', label: 'Focus', drive: 3, calm: 0 },
  { suffix: 'habits', label: 'Habits', drive: 1, calm: 2 },
  { suffix: 'level', label: 'Goals', drive: 2, calm: 1 },
  { suffix: 'rest', label: 'Rest', drive: 0, calm: 3 },
] as const;

export const TARGETS = [
  { label: 'Flow', drive: 3, calm: 3, mode: 'planner' },
  { label: 'Sprint', drive: 5, calm: 1, mode: 'focus' },
  { label: 'Sustain', drive: 1, calm: 5, mode: 'habits' },
] as const;

export type Target = 0 | 1 | 2;
export type Skill = typeof HERO_CHIP_SEEDS[number]['suffix'];
