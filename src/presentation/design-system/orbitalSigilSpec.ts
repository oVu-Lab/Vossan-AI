/**
 * Meridian Precision Crest System — Pure Geometry, Tier Theme & Motion Specification
 *
 * A unified architectural progression system of 5 distinct emblem silhouettes:
 * - Tier 1 (Wayfinder / Steady Hand): Vertical Kite — Meridian Needle
 * - Tier 2 (Builder / Navigator): Broad-Shouldered Pentagon Shield — Twin-Bevel Chevron
 * - Tier 3 (Craftsperson / Architect): Precision Hexagon — Astrolabe Star
 * - Tier 4 (Steward / Pathfinder): Spear-Finial Octagon — Eight-Point Meridian Compass
 * - Tier 5 (Mentor / Meridian): Crowned Zenith Star-Crest — Radiant Solar Sovereign
 *
 * Authored in a 100x100 SVG coordinate space centered at (50, 50) with verified
 * non-self-intersecting crest silhouettes, 100% distinct tier palettes, and
 * adaptive light/dark theme contrast.
 */

export type SigilTier = 1 | 2 | 3 | 4 | 5;
export type SigilSize = 96 | 64 | 32;

export const SIGIL_TIERS: readonly SigilTier[] = [1, 2, 3, 4, 5] as const;

export interface Point2D {
  x: number;
  y: number;
}

export interface Segment2D {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TierTheme {
  /** Family descriptor */
  family: string;
  /** Primary luminous stroke & progress accent (dark mode) */
  primary: string;
  /** High-contrast accessible primary for light mode surfaces */
  primaryLight: string;
  /** Specular core / bright highlight */
  bright: string;
  /** Deep anchor / inner chamber tint */
  deep: string;
  /** Track & subdued ring color */
  track: string;
  /** Core radial aura color (hex, opacity controlled separately) */
  aura: string;
  /** Lit tier pip color */
  pip: string;
  /** Subtle badge plate background */
  surfaceTint: string;
  /** Aura peak opacity (scales gently T1 -> T5) */
  auraOpacity: number;
}

export interface TierMotionSpec {
  coreBehavior: 'pulse' | 'breathe' | 'spin' | 'compass-lock' | 'radiate';
  corePeriodSeconds: number;
  hoverLock: boolean;
  summary: string;
}

export interface TierSpec {
  tier: SigilTier;
  code: string;
  /** Meridian-native rank titles mapped to this tier (subTier 0 / subTier 1) */
  meridianRanks: readonly [string, string];
  /** Level range label */
  levelRange: string;
  /** Distinct silhouette & emblem name */
  totemName: string;
  /** Silhouette geometry family label */
  silhouetteKind: 'kite' | 'shield' | 'hexagon' | 'octagon-finial' | 'zenith-crown';
  motion: TierMotionSpec;
  theme: TierTheme;
}

export const SIGIL_CENTER = 50;
export const SIGIL_VIEWBOX = 100;
export const ASCENSION_BURST_DURATION_MS = 1200;
export const PREVIEW_MORPH_DURATION_MS = 320;

/**
 * Stroke weight scales cleanly across 96px hero, 64px profile, and 32px mini
 * so crisp metallic bevels stay legible at small sidebar sizes.
 */
export function getSigilStrokeScale(size: SigilSize): number {
  if (size === 32) return 1.45;
  if (size === 64) return 1.12;
  return 1.0;
}

/**
 * Maps Meridian's existing level progression (Levels 1..20+) onto the 5 Profile Level tiers
 * in order, using sub-tiers (0 | 1) for subtle crest rank detail without inventing a 6th tier.
 */
export function mapLevelToSigilTier(level: number): { tier: SigilTier; subTier: 0 | 1 } {
  const safe = Math.max(1, Math.floor(level));
  if (safe <= 2) return { tier: 1, subTier: 0 };
  if (safe <= 4) return { tier: 1, subTier: 1 };
  if (safe <= 6) return { tier: 2, subTier: 0 };
  if (safe <= 8) return { tier: 2, subTier: 1 };
  if (safe <= 10) return { tier: 3, subTier: 0 };
  if (safe <= 12) return { tier: 3, subTier: 1 };
  if (safe <= 14) return { tier: 4, subTier: 0 };
  if (safe <= 16) return { tier: 4, subTier: 1 };
  if (safe <= 18) return { tier: 5, subTier: 0 };
  return { tier: 5, subTier: 1 };
}

export const ORBITAL_SIGIL_SPECS: Record<SigilTier, TierSpec> = {
  1: {
    tier: 1,
    code: 'T1',
    meridianRanks: ['Wayfinder', 'Steady Hand'],
    levelRange: 'LV 1–4',
    totemName: 'Meridian Needle',
    silhouetteKind: 'kite',
    motion: {
      coreBehavior: 'pulse',
      corePeriodSeconds: 2.8,
      hoverLock: false,
      summary: 'Vertical kite crest · Subtle core pulse',
    },
    theme: {
      family: 'Glacier Mist',
      primary: '#38BDF8',
      primaryLight: '#0284C7',
      bright: '#E0F2FE',
      deep: '#0C4A6E',
      track: 'rgba(56, 189, 248, 0.24)',
      aura: '#38BDF8',
      pip: '#38BDF8',
      surfaceTint: 'rgba(56, 189, 248, 0.10)',
      auraOpacity: 0.14,
    },
  },
  2: {
    tier: 2,
    code: 'T2',
    meridianRanks: ['Builder', 'Navigator'],
    levelRange: 'LV 5–8',
    totemName: 'Chevron Shield',
    silhouetteKind: 'shield',
    motion: {
      coreBehavior: 'breathe',
      corePeriodSeconds: 3.6,
      hoverLock: false,
      summary: 'Architectural shield · Twin chevron ascent',
    },
    theme: {
      family: 'Seafoam Lagoon',
      primary: '#2DD4BF',
      primaryLight: '#0D9488',
      bright: '#CCFBF1',
      deep: '#115E59',
      track: 'rgba(45, 212, 191, 0.24)',
      aura: '#2DD4BF',
      pip: '#14B8A6',
      surfaceTint: 'rgba(45, 212, 191, 0.10)',
      auraOpacity: 0.18,
    },
  },
  3: {
    tier: 3,
    code: 'T3',
    meridianRanks: ['Craftsperson', 'Architect'],
    levelRange: 'LV 9–12',
    totemName: 'Astrolabe Hexagon',
    silhouetteKind: 'hexagon',
    motion: {
      coreBehavior: 'spin',
      corePeriodSeconds: 22,
      hoverLock: false,
      summary: 'Chamfered hexagon · 4-point astrolabe star',
    },
    theme: {
      family: 'Indigo Ion',
      primary: '#818CF8',
      primaryLight: '#4F46E5',
      bright: '#E0E7FF',
      deep: '#312E81',
      track: 'rgba(129, 140, 248, 0.25)',
      aura: '#818CF8',
      pip: '#6366F1',
      surfaceTint: 'rgba(129, 140, 248, 0.11)',
      auraOpacity: 0.22,
    },
  },
  4: {
    tier: 4,
    code: 'T4',
    meridianRanks: ['Steward', 'Pathfinder'],
    levelRange: 'LV 13–16',
    totemName: 'Cardinal Octagon',
    silhouetteKind: 'octagon-finial',
    motion: {
      coreBehavior: 'compass-lock',
      corePeriodSeconds: 20,
      hoverLock: true,
      summary: 'Finial octagon · 8-point compass · Hover lock',
    },
    theme: {
      family: 'Orchid Pulse',
      primary: '#E879F9',
      primaryLight: '#A21CAF',
      bright: '#FAE8FF',
      deep: '#701A75',
      track: 'rgba(232, 121, 249, 0.26)',
      aura: '#E879F9',
      pip: '#D946EF',
      surfaceTint: 'rgba(232, 121, 249, 0.11)',
      auraOpacity: 0.26,
    },
  },
  5: {
    tier: 5,
    code: 'T5',
    meridianRanks: ['Mentor', 'Meridian'],
    levelRange: 'LV 17+',
    totemName: 'Zenith Crown',
    silhouetteKind: 'zenith-crown',
    motion: {
      coreBehavior: 'radiate',
      corePeriodSeconds: 18,
      hoverLock: false,
      summary: 'Crowned zenith crest · Sovereign sunburst',
    },
    theme: {
      family: 'Solar Ember',
      primary: '#FB923C',
      primaryLight: '#C2410C',
      bright: '#FFEDD5',
      deep: '#7C2D12',
      track: 'rgba(251, 146, 60, 0.28)',
      aura: '#FB923C',
      pip: '#F97316',
      surfaceTint: 'rgba(251, 146, 60, 0.12)',
      auraOpacity: 0.30,
    },
  },
};

/* -------------------------------------------------------------------------- */
/* Authored Silhouette & Emblem Polygon Generators                            */
/* -------------------------------------------------------------------------- */

/**
 * Returns the distinct outer crest silhouette polygon for each of the 5 tiers.
 * Every polygon is strictly simple (zero self-intersections) and stays inside [3..97].
 */
export function buildCrestOuterPolygon(tier: SigilTier): Point2D[] {
  if (tier === 1) {
    // Tall slender Meridian Kite
    return [
      { x: 50, y: 6 },
      { x: 80, y: 42 },
      { x: 50, y: 94 },
      { x: 20, y: 42 },
    ];
  }
  if (tier === 2) {
    // Broad-shouldered Architectural Shield Pentagon
    return [
      { x: 50, y: 8 },
      { x: 84, y: 18 },
      { x: 84, y: 56 },
      { x: 50, y: 92 },
      { x: 16, y: 56 },
      { x: 16, y: 18 },
    ];
  }
  if (tier === 3) {
    // Precision Chamfered Hexagon
    return [
      { x: 50, y: 6 },
      { x: 88, y: 28 },
      { x: 88, y: 72 },
      { x: 50, y: 94 },
      { x: 12, y: 72 },
      { x: 12, y: 28 },
    ];
  }
  if (tier === 4) {
    // Octagonal Crest with 4 Protruding Cardinal Spear Finials (N, E, S, W)
    return [
      { x: 50, y: 4 },
      { x: 60, y: 18 },
      { x: 80, y: 20 },
      { x: 82, y: 40 },
      { x: 96, y: 50 },
      { x: 82, y: 60 },
      { x: 80, y: 80 },
      { x: 60, y: 82 },
      { x: 50, y: 96 },
      { x: 40, y: 82 },
      { x: 20, y: 80 },
      { x: 18, y: 60 },
      { x: 4, y: 50 },
      { x: 18, y: 40 },
      { x: 20, y: 20 },
      { x: 40, y: 18 },
    ];
  }
  // Tier 5: Crowned Zenith Sovereign Star-Crest (tall zenith spire, winged crown shoulders, radial facets)
  return [
    { x: 50, y: 3 },
    { x: 59, y: 16 },
    { x: 78, y: 10 },
    { x: 77, y: 28 },
    { x: 95, y: 38 },
    { x: 84, y: 54 },
    { x: 92, y: 72 },
    { x: 72, y: 78 },
    { x: 64, y: 91 },
    { x: 50, y: 96 },
    { x: 36, y: 91 },
    { x: 28, y: 78 },
    { x: 8, y: 72 },
    { x: 16, y: 54 },
    { x: 5, y: 38 },
    { x: 23, y: 28 },
    { x: 22, y: 10 },
    { x: 41, y: 16 },
  ];
}

/**
 * Returns the inner recessed chamber polygon inset from the outer crest silhouette.
 */
export function buildCrestInnerPolygon(tier: SigilTier): Point2D[] {
  const outer = buildCrestOuterPolygon(tier);
  const scale = tier === 1 ? 0.72 : tier === 2 ? 0.78 : tier === 3 ? 0.78 : tier === 4 ? 0.72 : 0.70;
  return outer.map((p) => ({
    x: Number((SIGIL_CENTER + (p.x - SIGIL_CENTER) * scale).toFixed(2)),
    y: Number((SIGIL_CENTER + (p.y - SIGIL_CENTER) * scale).toFixed(2)),
  }));
}

/**
 * Returns the primary central emblem polygon for each tier.
 */
export function buildTotemPolygonPoints(tier: SigilTier): Point2D[] {
  const c = SIGIL_CENTER;
  if (tier === 1) {
    // Sharp Meridian Compass Needle
    return [
      { x: c, y: 22 },
      { x: 59, y: 45 },
      { x: c, y: 76 },
      { x: 41, y: 45 },
    ];
  }
  if (tier === 2) {
    // Faceted Builder Keystone Diamond
    return [
      { x: c, y: 30 },
      { x: 63, y: 48 },
      { x: c, y: 66 },
      { x: 37, y: 48 },
    ];
  }
  if (tier === 3) {
    // Bold 4-Point Astrolabe Star
    const pts: Point2D[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 25 : 8.5;
      pts.push({
        x: Number((c + Math.cos(angle) * r).toFixed(2)),
        y: Number((c + Math.sin(angle) * r).toFixed(2)),
      });
    }
    return pts;
  }
  if (tier === 4) {
    // 8-Point Meridian Compass Rose
    const pts: Point2D[] = [];
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 - Math.PI / 2;
      let r = 7.5;
      if (i % 4 === 0) r = 25;
      else if (i % 2 === 0) r = 16;
      pts.push({
        x: Number((c + Math.cos(angle) * r).toFixed(2)),
        y: Number((c + Math.sin(angle) * r).toFixed(2)),
      });
    }
    return pts;
  }
  // Tier 5: 12-Ray Sovereign Sunburst
  const pts: Point2D[] = [];
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2 - Math.PI / 2;
    let r = 10.5;
    if (i % 4 === 0) r = 26;
    else if (i % 2 === 0) r = 18.5;
    pts.push({
      x: Number((c + Math.cos(angle) * r).toFixed(2)),
      y: Number((c + Math.sin(angle) * r).toFixed(2)),
    });
  }
  return pts;
}

export function polygonToSegments(prefix: string, pts: Point2D[]): Segment2D[] {
  if (pts.length < 3) return [];
  const segs: Segment2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    segs.push({
      id: `${prefix}-edge-${i}`,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
    });
  }
  return segs;
}

export function pointsToSvgString(points: Point2D[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

export function computePolygonPerimeter(points: Point2D[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return Number(total.toFixed(2));
}

/* -------------------------------------------------------------------------- */
/* Mathematical Geometry Proof Engine (Zero Self-Intersections & Viewport Fit)*/
/* -------------------------------------------------------------------------- */

function cross2D(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function pointsEqual(x1: number, y1: number, x2: number, y2: number, eps = 1e-4): boolean {
  return Math.abs(x1 - x2) < eps && Math.abs(y1 - y2) < eps;
}

export function segmentsProperlyIntersect(a: Segment2D, b: Segment2D): boolean {
  if (
    pointsEqual(a.x1, a.y1, b.x1, b.y1) ||
    pointsEqual(a.x1, a.y1, b.x2, b.y2) ||
    pointsEqual(a.x2, a.y2, b.x1, b.y1) ||
    pointsEqual(a.x2, a.y2, b.x2, b.y2)
  ) {
    return false;
  }

  const rX = a.x2 - a.x1;
  const rY = a.y2 - a.y1;
  const sX = b.x2 - b.x1;
  const sY = b.y2 - b.y1;
  const denom = cross2D(rX, rY, sX, sY);
  const qpX = b.x1 - a.x1;
  const qpY = b.y1 - a.y1;

  if (Math.abs(denom) < 1e-9) {
    if (Math.abs(cross2D(qpX, qpY, rX, rY)) > 1e-6) return false;
    const rLenSq = rX * rX + rY * rY;
    if (rLenSq < 1e-9) return false;
    const t0 = (qpX * rX + qpY * rY) / rLenSq;
    const t1 = ((b.x2 - a.x1) * rX + (b.y2 - a.y1) * rY) / rLenSq;
    return Math.max(t0, t1) > 1e-6 && Math.min(t0, t1) < 1 - 1e-6;
  }

  const t = cross2D(qpX, qpY, sX, sY) / denom;
  const u = cross2D(qpX, qpY, rX, rY) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export function verifyTierGeometry(tier: SigilTier): {
  valid: boolean;
  violations: string[];
  minViewportMargin: number;
} {
  const violations: string[] = [];
  const outer = buildCrestOuterPolygon(tier);
  const inner = buildCrestInnerPolygon(tier);
  const totem = buildTotemPolygonPoints(tier);

  const checkSimple = (label: string, pts: Point2D[]) => {
    const segs = polygonToSegments(label, pts);
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        if (segmentsProperlyIntersect(segs[i], segs[j])) {
          violations.push(`Self-intersection in ${label}: ${segs[i].id} × ${segs[j].id}`);
        }
      }
    }
  };

  checkSimple(`t${tier}-outer`, outer);
  checkSimple(`t${tier}-inner`, inner);
  checkSimple(`t${tier}-totem`, totem);

  let minMargin = SIGIL_VIEWBOX;
  for (const p of [...outer, ...inner, ...totem]) {
    const m = Math.min(p.x, p.y, SIGIL_VIEWBOX - p.x, SIGIL_VIEWBOX - p.y);
    if (m < minMargin) minMargin = m;
    if (m < 2) {
      violations.push(`Vertex (${p.x}, ${p.y}) too close to viewBox edge (margin=${m})`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    minViewportMargin: Number(minMargin.toFixed(2)),
  };
}
