import type { Level, LinkMask, Policy } from '../juiceTypes';

export const EDIT_PRESS_EASE = 'cubic-bezier(.2,0,.15,1)';
export const EDIT_SETTLE_EASE = 'cubic-bezier(.16,1,.30,1)';

export const TIER_TIMINGS = {
  t1: { hold: 16, hit: 196, lead: 316, tail: 576, floatClear: 480 },
  t2: { hold: 24, hit: 184, lead: 304, tail: 564, floatClear: 640 },
  t3: { hold: 32, hit: 250, stamp: 370, badge: 450, fill: 590, tail: 850, clear: 940 },
  t4: { start: 120, full: 720, cancel: 120, sprint: 3000 },
} as const;

export type EdgeName = 'prime' | 'retrieve' | 'pace';

export interface EditFeedbackOpts {
  muted: boolean;
  level: Level;
  reduced: boolean;
  nowMs: number;
  lastM2Ms: number;
  recentPulseMs: readonly number[];
  isChip?: boolean;
}

export interface EditFeedback {
  kind: 'm1' | 'm2';
  addedMask: LinkMask;
  edge: EdgeName | null;
  staticOnly: boolean;
  pressScale: number;
  reboundScale: number;
  pressMs: number;
  reboundMs: number;
  settleMs: number;
  tailLagMs: number;
  tailHoldMs: number;
  extraBrightness: boolean;
  haptic: boolean;
  durationMs: number;
}

export function pickHighestEdge(mask: LinkMask): EdgeName | null {
  if (mask & 4) return 'pace';
  if (mask & 2) return 'retrieve';
  if (mask & 1) return 'prime';
  return null;
}

export function computeEditFeedback(prevMask: LinkMask, nextMask: LinkMask, opts: EditFeedbackOpts): EditFeedback {
  const addedMask = (nextMask & ~prevMask) as LinkMask;
  const edge = pickHighestEdge(addedMask);
  const kind: 'm1' | 'm2' = edge ? 'm2' : 'm1';

  if (opts.reduced) {
    return {
      kind, addedMask, edge, staticOnly: true, pressScale: 1, reboundScale: 1,
      pressMs: 0, reboundMs: 0, settleMs: 0, tailLagMs: 0, tailHoldMs: 0,
      extraBrightness: false, haptic: false, durationMs: 0,
    };
  }
  if (opts.level === 'minimal') {
    return {
      kind, addedMask, edge, staticOnly: true, pressScale: 1, reboundScale: 1,
      pressMs: 0, reboundMs: 0, settleMs: 80, tailLagMs: 0, tailHoldMs: 0,
      extraBrightness: false, haptic: false, durationMs: 80,
    };
  }

  const recentIn1s = opts.recentPulseMs.filter((t) => opts.nowMs - t < 1000).length;
  const m2Blocked = kind === 'm2' && (opts.nowMs - opts.lastM2Ms < 358 || recentIn1s >= 2);
  const isChip = opts.isChip !== false;
  const mutedComp = opts.muted;

  const pressScale = isChip ? (mutedComp ? 0.96 : 0.968) : (mutedComp ? 0.963 : 0.972);
  const reboundScale = isChip ? (mutedComp ? 1.02 : 1.012) : (mutedComp ? 1.026 : 1.018);

  return {
    kind, addedMask, edge, staticOnly: m2Blocked,
    pressScale, reboundScale,
    pressMs: isChip ? 28 : 38,
    reboundMs: isChip ? 52 : 72,
    settleMs: kind === 'm2' ? 176 : 112,
    tailLagMs: isChip && mutedComp ? 24 : 0,
    tailHoldMs: !isChip && mutedComp ? 28 : 0,
    extraBrightness: false,
    haptic: mutedComp,
    durationMs: m2Blocked ? 0 : kind === 'm2' ? 176 : 120,
  };
}

export function pathProgress(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return Math.pow(c, 0.62);
}

export function tailSpringProgress(elapsedMs: number, tTailMs: number, mutedHoldMs = 0): number {
  const raw = elapsedMs - tTailMs;
  if (raw <= 0) return 0;
  if (raw >= 260) return 1;
  const hold = Math.max(0, Math.min(259, mutedHoldMs));
  if (raw < hold) return 0;
  const d = ((raw - hold) / (260 - hold)) * 0.26;
  const z = 0.62;
  const w = 24;
  const b = w * Math.sqrt(1 - z * z);
  const val = 1 - Math.exp(-z * w * d) * (Math.cos(b * d) + ((z * w) / b) * Math.sin(b * d));
  return Math.max(0, Math.min(1, val));
}

export function dampedShakeOffset(
  elapsedSinceHitMs: number,
  amplitudePx: number,
  opts?: { mobile?: boolean; reduced?: boolean; level?: Level },
): number {
  if (opts?.reduced || opts?.level === 'minimal' || elapsedSinceHitMs < 0 || elapsedSinceHitMs >= 128) return 0;
  const d = elapsedSinceHitMs / 1000;
  const scale = opts?.mobile ? 0.5 : 1;
  return scale * amplitudePx * Math.exp(-32 * d) * Math.sin(2 * Math.PI * 13 * d);
}

export function sampleSpringKeyframes(steps = 16): number[] {
  const n = Math.max(2, steps);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(tailSpringProgress((i / (n - 1)) * 260, 0, 0));
  return out;
}

export function canTriggerDetentHaptic(policy: Readonly<Policy>, nowMs: number, lastHapticMs: number): boolean {
  return !policy.sound && policy.allowHaptic && !policy.reduced && policy.effective !== 'minimal' && nowMs - lastHapticMs >= 180;
}
