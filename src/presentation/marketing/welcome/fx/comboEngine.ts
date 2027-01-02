import type { Tier } from '../juiceTypes';

export const SIGNALS = {
  1: { duration: 410, travel: 240 },
  2: { duration: 570, travel: 290 },
  3: { duration: 990, travel: 330 },
  4: { duration: 1440, travel: 410 },
} as const;

export function createPulseGate() {
  let last = -Infinity;
  let wave = -Infinity;
  let protectedUntil = -Infinity;
  return (tier: Tier, at: number) => {
    if (!Number.isFinite(at) || at < last) return false;
    if (tier >= 3) {
      if (at - wave < 1800) return false;
      wave = at;
      protectedUntil = at + SIGNALS[tier].duration;
    } else if (at < protectedUntil || at - last < 80) return false;
    last = at;
    return true;
  };
}
