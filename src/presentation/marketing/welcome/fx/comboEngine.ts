import type { Target } from '../demoSeed';
import type { Tier, Tone } from '../juiceTypes';

export const SIGNALS = {
  1: { tone: 'ice', heat: .36, win: 0, hold: 12, duration: 410, travel: 240 },
  2: { tone: 'ignite', heat: .62, win: 0, hold: 22, duration: 570, travel: 290 },
  3: { tone: 'ignite', heat: .88, win: 1, hold: 34, duration: 990, travel: 330 },
  4: { tone: 'gold', heat: 1, win: 1, hold: 46, duration: 1440, travel: 400 },
} as const satisfies Record<Tier, { tone: Tone; heat: number; win: number; hold: number; duration: number; travel: number }>;

// Local feedback is never a reward. Only a confirmed tier 3/4 event can spread a wave.
export function createPulseGate() {
  const limits = {
    hero: { waves: [-Infinity, -Infinity, -Infinity], last: -Infinity, protectedUntil: -Infinity },
    demo: { waves: [-Infinity], last: -Infinity, protectedUntil: -Infinity },
  };

  return (tier: Tier, atMs: number, area: keyof typeof limits = 'hero', route: Target = 0) => {
    const gate = limits[area];
    if (!Number.isFinite(atMs) || atMs < gate.last) return false;
    if (tier >= 3) {
      // Route discoveries are independent. The WebGL impact gate still caps
      // physical flashes across all routes, even on rapid rebuilds.
      const key = area === 'hero' ? route : 0;
      if (atMs - gate.waves[key] < 1800) return false;
      gate.waves[key] = atMs;
      gate.protectedUntil = atMs + SIGNALS[tier].duration;
    } else if (atMs < gate.protectedUntil || atMs - gate.last < 80) return false;
    gate.last = atMs;
    return true;
  };
}

export function samplePulse(tier: Tier, elapsed: number) {
  const sig = SIGNALS[tier];
  // Hold the first-match highlight for 260ms after its 90ms rise. The wider
  // level wave lives longer, without increasing peak luminance.
  const peakEnd = sig.win ? sig.hold + 90 + 260 : 0;
  const t = Math.min(1, Math.max(0, (elapsed - peakEnd) / (sig.duration - peakEnd)));
  const fade = (1 - t) ** 2 * (1 + 2 * t);
  const release = Math.max(0, elapsed - sig.hold);
  return {
    heat: sig.heat * fade,
    charge: fade * Math.min(1, release / sig.travel),
    winEnvelope: sig.win * fade * Math.min(1, release / 90),
  };
}
