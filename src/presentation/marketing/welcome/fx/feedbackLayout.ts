import type { Pt } from '../juiceTypes';

export type Rect = Readonly<{ x: number; y: number; w: number; h: number }>;
export type FloatSlotResult =
  | { readonly mode: 'float'; readonly rect: Rect; readonly source: 'above' | 'side' | 'reserved' }
  | { readonly mode: 'hud-only' };
export type ConduitPathResult =
  | { readonly kind: 'bezier' | 'gutter'; readonly p0: Pt; readonly c1: Pt; readonly c2: Pt; readonly p3: Pt }
  | { readonly kind: 'split'; readonly start: readonly [Pt, Pt]; readonly end: readonly [Pt, Pt] };

const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inflate = (r: Rect, pad: number): Rect => ({ x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 });
const sweptRect = (r: Rect): Rect => {
  const dw = r.w * 0.04, dh = r.h * 0.04;
  return { x: r.x - dw, y: r.y - 18 - dh, w: r.w + dw * 2, h: r.h + 18 + dh * 2 };
};
const insideSafe = (r: Rect, vw: number, vh: number, inset: number): boolean =>
  r.x >= inset && r.y >= inset && r.x + r.w <= vw - inset && r.y + r.h <= vh - inset;

export function resolveFloatSlot(
  anchor: Rect,
  obstacles: readonly Rect[],
  viewport: { w: number; h: number; safeInset?: number },
  reservedSlot?: Rect | null,
  opts?: { isHero?: boolean; activeCount?: number },
): FloatSlotResult {
  const active = opts?.activeCount ?? 0;
  if (opts?.isHero ? active >= 1 : active >= 2) return { mode: 'hud-only' };
  const w = viewport.w >= 768 ? 144 : 104, h = viewport.w >= 768 ? 36 : 28;
  const inset = viewport.safeInset ?? 8;
  const cx = anchor.x + (anchor.w - w) / 2, cy = anchor.y + (anchor.h - h) / 2;
  const candidates: Array<{ rect: Rect; source: 'above' | 'side' | 'reserved' }> = [
    { rect: { x: cx, y: anchor.y - h - 12, w, h }, source: 'above' },
    { rect: { x: anchor.x + anchor.w + 12, y: cy, w, h }, source: 'side' },
    { rect: { x: anchor.x - w - 12, y: cy, w, h }, source: 'side' },
    { rect: { x: cx, y: anchor.y + anchor.h + 12, w, h }, source: 'side' },
  ];
  if (reservedSlot) candidates.push({ rect: { x: reservedSlot.x, y: reservedSlot.y, w, h }, source: 'reserved' });
  const paddedObs = obstacles.map((o) => inflate(o, 8));
  for (const cand of candidates) {
    const swept = sweptRect(cand.rect);
    if (insideSafe(swept, viewport.w, viewport.h, inset) && paddedObs.every((o) => !intersects(swept, o))) {
      return { mode: 'float', rect: cand.rect, source: cand.source };
    }
  }
  return { mode: 'hud-only' };
}

export function coalesceFloatDelta(
  prev: { source: string; atMs: number; delta: number } | null,
  next: { source: string; atMs: number; delta: number },
): { merged: boolean; delta: number; atMs: number } {
  if (prev && prev.source === next.source && next.atMs >= prev.atMs && next.atMs - prev.atMs <= 100) {
    return { merged: true, delta: prev.delta + next.delta, atMs: next.atMs };
  }
  return { merged: false, delta: next.delta, atMs: next.atMs };
}

const cubic = (p0: Pt, c1: Pt, c2: Pt, p3: Pt, t: number): Pt => {
  const mt = 1 - t;
  return [
    mt * mt * mt * p0[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t * t * t * p3[0],
    mt * mt * mt * p0[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t * t * t * p3[1],
  ];
};

function curveClear(p0: Pt, c1: Pt, c2: Pt, p3: Pt, obs: readonly Rect[]): boolean {
  for (let i = 1; i <= 12; i++) {
    const [x, y] = cubic(p0, c1, c2, p3, i / 13);
    if (obs.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h)) return false;
  }
  return true;
}

export function computeConduitPath(src: Pt, dst: Pt, obstacles: readonly Rect[], bounds: Rect): ConduitPathResult {
  const dx = dst[0] - src[0], dy = dst[1] - src[1];
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist, ny = dx / dist;
  const off = Math.min(64, 0.18 * dist);
  const obs = obstacles.map((o) => inflate(o, 8));
  const c1: Pt = [src[0] + dx * 0.3 + nx * off, src[1] + dy * 0.3 + ny * off];
  const c2: Pt = [src[0] + dx * 0.7 + nx * off, src[1] + dy * 0.7 + ny * off];
  if (curveClear(src, c1, c2, dst, obs)) return { kind: 'bezier', p0: src, c1, c2, p3: dst };

  const midY = (src[1] + dst[1]) / 2;
  for (const gy of [bounds.y + bounds.h + 10, bounds.y - 10]) {
    const ctrlY = midY + (gy - midY) * 1.45;
    const g1: Pt = [src[0] + dx * 0.15, ctrlY];
    const g2: Pt = [dst[0] - dx * 0.15, ctrlY];
    if (curveClear(src, g1, g2, dst, obs)) return { kind: 'gutter', p0: src, c1: g1, c2: g2, p3: dst };
  }
  return {
    kind: 'split',
    start: [src, [src[0] + dx * 0.22, src[1] + dy * 0.22]],
    end: [[dst[0] - dx * 0.22, dst[1] - dy * 0.22], dst],
  };
}
