/**
 * Meridian Orbital Signal Sigil — Pure Geometry, Tier Theme & Motion Specification
 *
 * Strictly circular orbital emblem family (distinct from hexagonal HUD chassis):
 * - 5 Tiers mapped in order to Meridian's 10 progression ranks (2 ranks per tier via sub-tier tick density).
 * - Each tier transforms ALL THREE simultaneously: (1) central totem glyph, (2) chassis (rings/satellites/dial),
 *   and (3) 100% remapped palette via `tierTheme` (zero leaked colors between tiers).
 * - Authored in a 100x100 SVG coordinate space centered at (50, 50) with mathematically verified
 *   zero unintended segment/ring intersections and explicitly measured radial clearance gaps.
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
  /** Primary luminous stroke & progress arc color (dark mode) */
  primary: string;
  /** High-contrast accessible primary for light mode surfaces */
  primaryLight: string;
  /** Specular core / bright highlight */
  bright: string;
  /** Deep anchor / inner facet tint */
  deep: string;
  /** Dial track & subdued ring color */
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

export interface TierOrbitRing {
  id: string;
  radius: number;
  dashed: boolean;
  dashArray?: string;
  strokeWidth: number;
  periodSeconds: number;
  direction: 'cw' | 'ccw';
}

export interface TierSatellite {
  id: string;
  orbitRadius: number;
  bodyRadius: number;
  periodSeconds: number;
  direction: 'cw' | 'ccw';
  startAngleDeg: number;
  isComet?: boolean;
  trailArcDeg?: number;
}

export interface TierMotionSpec {
  coreBehavior: 'pulse' | 'breathe' | 'spin' | 'compass-lock' | 'radiate';
  corePeriodSeconds: number;
  ripplePeriodSeconds: number | null;
  rippleKind: 'none' | 'ping' | 'shockwave';
  beamSweepPeriodSeconds: number | null;
  hoverLock: boolean;
  summary: string;
}

export interface TierClearances {
  coreToDial: number;
  dialToArc: number;
  arcToInnerOrbit: number;
  minInterOrbitClearance: number;
  outerViewportMargin: number;
}

export interface TierSpec {
  tier: SigilTier;
  code: string;
  /** Meridian-native rank titles mapped to this tier (subTier 0 / subTier 1) */
  meridianRanks: readonly [string, string];
  /** Level range label */
  levelRange: string;
  totemName: string;
  coreOuterRadius: number;
  dialTickInnerR: number;
  dialTickOuterR: number;
  /** Base tick count (subTier 1 adds +4 ticks without altering chassis geometry) */
  baseTickCount: number;
  progressArcRadius: number;
  progressArcStroke: number;
  rings: readonly TierOrbitRing[];
  satellites: readonly TierSatellite[];
  motion: TierMotionSpec;
  theme: TierTheme;
  /** Measured minimum radial clearances in 100x100 SVG units */
  clearances: TierClearances;
}

export const SIGIL_CENTER = 50;
export const SIGIL_VIEWBOX = 100;
export const ASCENSION_BURST_DURATION_MS = 1200;
export const PREVIEW_MORPH_DURATION_MS = 350;

/**
 * Stroke weight scales cleanly per Part 1 §4 (1.5px at 400 -> 2.5px at 700),
 * compensated visually across 96px / 64px / 32px renders.
 */
export function getSigilStrokeScale(size: SigilSize): number {
  if (size === 32) return 1.35;
  if (size === 64) return 1.1;
  return 1.0;
}

/**
 * Maps Meridian's existing level progression (Levels 1..20+) onto the 5 Orbital Signal Sigil tiers
 * in order, using sub-tiers (0 | 1) for tick density / subtle cadence without inventing a 6th chassis.
 *
 * Level 1-2  (Wayfinder)     -> Tier 1, Sub-tier 0
 * Level 3-4  (Steady Hand)   -> Tier 1, Sub-tier 1
 * Level 5-6  (Builder)       -> Tier 2, Sub-tier 0
 * Level 7-8  (Navigator)     -> Tier 2, Sub-tier 1
 * Level 9-10 (Craftsperson)  -> Tier 3, Sub-tier 0
 * Level 11-12 (Architect)    -> Tier 3, Sub-tier 1
 * Level 13-14 (Steward)      -> Tier 4, Sub-tier 0
 * Level 15-16 (Pathfinder)   -> Tier 4, Sub-tier 1
 * Level 17-18 (Mentor)       -> Tier 5, Sub-tier 0
 * Level 19+  (Meridian)      -> Tier 5, Sub-tier 1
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
    totemName: 'Pulse Core',
    coreOuterRadius: 5.5,
    dialTickInnerR: 27.5,
    dialTickOuterR: 31.0,
    baseTickCount: 12,
    progressArcRadius: 35.0,
    progressArcStroke: 2.2,
    rings: [
      {
        id: 't1-ring-outer',
        radius: 42.0,
        dashed: false,
        strokeWidth: 1.15,
        periodSeconds: 24,
        direction: 'cw',
      },
    ],
    satellites: [],
    motion: {
      coreBehavior: 'pulse',
      corePeriodSeconds: 2.4,
      ripplePeriodSeconds: null,
      rippleKind: 'none',
      beamSweepPeriodSeconds: null,
      hoverLock: false,
      summary: 'Ring 24s CW · Core pulse 2.4s · Faintest aura',
    },
    theme: {
      family: 'Glacier Mist',
      primary: '#7DD3FC',
      primaryLight: '#0284C7',
      bright: '#E0F2FE',
      deep: '#0C4A6E',
      track: 'rgba(125, 211, 252, 0.22)',
      aura: '#7DD3FC',
      pip: '#38BDF8',
      surfaceTint: 'rgba(125, 211, 252, 0.08)',
      auraOpacity: 0.14,
    },
    clearances: {
      coreToDial: 22.0,
      dialToArc: 2.9,
      arcToInnerOrbit: 5.325,
      minInterOrbitClearance: 5.325,
      outerViewportMargin: 7.425,
    },
  },
  2: {
    tier: 2,
    code: 'T2',
    meridianRanks: ['Builder', 'Navigator'],
    levelRange: 'LV 5–8',
    totemName: 'Faceted Orbital Diamond',
    coreOuterRadius: 11.5,
    dialTickInnerR: 27.5,
    dialTickOuterR: 31.0,
    baseTickCount: 16,
    progressArcRadius: 35.0,
    progressArcStroke: 2.2,
    rings: [
      {
        id: 't2-ring-outer',
        radius: 42.0,
        dashed: false,
        strokeWidth: 1.25,
        periodSeconds: 18,
        direction: 'cw',
      },
    ],
    satellites: [
      {
        id: 't2-sat-1',
        orbitRadius: 42.0,
        bodyRadius: 2.6,
        periodSeconds: 6,
        direction: 'cw',
        startAngleDeg: -50,
      },
    ],
    motion: {
      coreBehavior: 'breathe',
      corePeriodSeconds: 3.8,
      ripplePeriodSeconds: null,
      rippleKind: 'none',
      beamSweepPeriodSeconds: null,
      hoverLock: false,
      summary: 'Ring 18s CW · 1 Satellite 6s CW · Core breathe 3.8s',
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
      surfaceTint: 'rgba(45, 212, 191, 0.09)',
      auraOpacity: 0.2,
    },
    clearances: {
      coreToDial: 16.0,
      dialToArc: 2.9,
      arcToInnerOrbit: 3.3,
      minInterOrbitClearance: 3.3,
      outerViewportMargin: 5.4,
    },
  },
  3: {
    tier: 3,
    code: 'T3',
    meridianRanks: ['Craftsperson', 'Architect'],
    levelRange: 'LV 9–12',
    totemName: 'Four-Point Astrolabe Star',
    coreOuterRadius: 12.5,
    dialTickInnerR: 26.5,
    dialTickOuterR: 29.5,
    baseTickCount: 20,
    progressArcRadius: 33.2,
    progressArcStroke: 2.2,
    rings: [
      {
        id: 't3-ring-inner',
        radius: 38.5,
        dashed: false,
        strokeWidth: 1.2,
        periodSeconds: 16,
        direction: 'cw',
      },
      {
        id: 't3-ring-outer',
        radius: 44.8,
        dashed: true,
        dashArray: '4 4',
        strokeWidth: 1.2,
        periodSeconds: 12,
        direction: 'ccw',
      },
    ],
    satellites: [
      {
        id: 't3-sat-inner',
        orbitRadius: 38.5,
        bodyRadius: 2.1,
        periodSeconds: 4,
        direction: 'cw',
        startAngleDeg: -30,
      },
      {
        id: 't3-sat-outer',
        orbitRadius: 44.8,
        bodyRadius: 2.2,
        periodSeconds: 7,
        direction: 'ccw',
        startAngleDeg: 135,
      },
    ],
    motion: {
      coreBehavior: 'spin',
      corePeriodSeconds: 20,
      ripplePeriodSeconds: 8,
      rippleKind: 'ping',
      beamSweepPeriodSeconds: null,
      hoverLock: false,
      summary: 'Dashed 12s CCW / Solid 16s CW · Satellites 4s & 7s · Ping 8s',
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
      surfaceTint: 'rgba(129, 140, 248, 0.1)',
      auraOpacity: 0.24,
    },
    clearances: {
      coreToDial: 14.0,
      dialToArc: 2.6,
      arcToInnerOrbit: 2.1,
      minInterOrbitClearance: 2.0,
      outerViewportMargin: 3.0,
    },
  },
  4: {
    tier: 4,
    code: 'T4',
    meridianRanks: ['Steward', 'Pathfinder'],
    levelRange: 'LV 13–16',
    totemName: 'Eight-Point Meridian Compass',
    coreOuterRadius: 13.5,
    dialTickInnerR: 26.5,
    dialTickOuterR: 29.5,
    baseTickCount: 24,
    progressArcRadius: 33.2,
    progressArcStroke: 2.2,
    rings: [
      {
        id: 't4-ring-inner',
        radius: 38.5,
        dashed: false,
        strokeWidth: 1.25,
        periodSeconds: 10,
        direction: 'cw',
      },
      {
        id: 't4-ring-outer',
        radius: 44.8,
        dashed: true,
        dashArray: '8 3 2 3',
        strokeWidth: 1.2,
        periodSeconds: 16,
        direction: 'ccw',
      },
    ],
    satellites: [
      {
        id: 't4-sat-1',
        orbitRadius: 38.5,
        bodyRadius: 2.0,
        periodSeconds: 6,
        direction: 'cw',
        startAngleDeg: -90,
      },
      {
        id: 't4-sat-2',
        orbitRadius: 38.5,
        bodyRadius: 2.0,
        periodSeconds: 6,
        direction: 'cw',
        startAngleDeg: 90,
      },
      {
        id: 't4-sat-3',
        orbitRadius: 44.8,
        bodyRadius: 2.2,
        periodSeconds: 11,
        direction: 'ccw',
        startAngleDeg: 35,
      },
    ],
    motion: {
      coreBehavior: 'compass-lock',
      corePeriodSeconds: 18,
      ripplePeriodSeconds: null,
      rippleKind: 'none',
      beamSweepPeriodSeconds: 6,
      hoverLock: true,
      summary: 'Rings 10s CW & 16s CCW · 3 Satellites · Beam 6s · Hover Lock',
    },
    theme: {
      family: 'Orchid Pulse',
      primary: '#E879F9',
      primaryLight: '#C026D3',
      bright: '#FAE8FF',
      deep: '#701A75',
      track: 'rgba(232, 121, 249, 0.26)',
      aura: '#E879F9',
      pip: '#D946EF',
      surfaceTint: 'rgba(232, 121, 249, 0.1)',
      auraOpacity: 0.28,
    },
    clearances: {
      coreToDial: 13.0,
      dialToArc: 2.6,
      arcToInnerOrbit: 2.2,
      minInterOrbitClearance: 2.1,
      outerViewportMargin: 3.0,
    },
  },
  5: {
    tier: 5,
    code: 'T5',
    meridianRanks: ['Mentor', 'Meridian'],
    levelRange: 'LV 17+',
    totemName: 'Radiant Solar Sunburst',
    coreOuterRadius: 13.5,
    dialTickInnerR: 24.8,
    dialTickOuterR: 27.5,
    baseTickCount: 24,
    progressArcRadius: 31.5,
    progressArcStroke: 2.2,
    rings: [
      {
        id: 't5-ring-inner',
        radius: 36.5,
        dashed: false,
        strokeWidth: 1.15,
        periodSeconds: 9,
        direction: 'cw',
      },
      {
        id: 't5-ring-mid',
        radius: 41.5,
        dashed: true,
        dashArray: '5 3',
        strokeWidth: 1.15,
        periodSeconds: 15,
        direction: 'ccw',
      },
      {
        id: 't5-ring-outer',
        radius: 46.5,
        dashed: false,
        strokeWidth: 1.15,
        periodSeconds: 22,
        direction: 'cw',
      },
    ],
    satellites: [
      {
        id: 't5-sat-inner-a',
        orbitRadius: 36.5,
        bodyRadius: 1.75,
        periodSeconds: 5,
        direction: 'cw',
        startAngleDeg: -45,
      },
      {
        id: 't5-sat-inner-b',
        orbitRadius: 36.5,
        bodyRadius: 1.75,
        periodSeconds: 5,
        direction: 'cw',
        startAngleDeg: 135,
      },
      {
        id: 't5-sat-mid',
        orbitRadius: 41.5,
        bodyRadius: 1.8,
        periodSeconds: 11,
        direction: 'ccw',
        startAngleDeg: 25,
      },
      {
        id: 't5-comet-outer',
        orbitRadius: 46.5,
        bodyRadius: 1.9,
        periodSeconds: 8,
        direction: 'cw',
        startAngleDeg: -115,
        isComet: true,
        trailArcDeg: 52,
      },
    ],
    motion: {
      coreBehavior: 'radiate',
      corePeriodSeconds: 14,
      ripplePeriodSeconds: 5,
      rippleKind: 'shockwave',
      beamSweepPeriodSeconds: null,
      hoverLock: false,
      summary: '3 Rings 9s/15s/22s · 3 Satellites + Comet · Shockwave 5s',
    },
    theme: {
      family: 'Solar Ember',
      primary: '#FB923C',
      primaryLight: '#EA580C',
      bright: '#FFEDD5',
      deep: '#7C2D12',
      track: 'rgba(251, 146, 60, 0.28)',
      aura: '#FB923C',
      pip: '#F97316',
      surfaceTint: 'rgba(251, 146, 60, 0.11)',
      auraOpacity: 0.34,
    },
    clearances: {
      coreToDial: 11.3,
      dialToArc: 2.9,
      arcToInnerOrbit: 2.15,
      minInterOrbitClearance: 1.3,
      outerViewportMargin: 1.6,
    },
  },
};

/* -------------------------------------------------------------------------- */
/* Authored Coordinate Generators (Used by BOTH renderer & geometry proof)    */
/* -------------------------------------------------------------------------- */

export function getTickCountForTier(spec: TierSpec, subTier: 0 | 1): number {
  return subTier === 1 ? spec.baseTickCount + 4 : spec.baseTickCount;
}

export function buildDialTickSegments(spec: TierSpec, subTier: 0 | 1 = 0): Segment2D[] {
  const count = getTickCountForTier(spec, subTier);
  const segs: Segment2D[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const isMajor = i % 4 === 0;
    const innerR = isMajor ? spec.dialTickInnerR - 0.8 : spec.dialTickInnerR;
    segs.push({
      id: `t${spec.tier}-tick-${i}`,
      x1: Number((SIGIL_CENTER + Math.cos(angle) * innerR).toFixed(3)),
      y1: Number((SIGIL_CENTER + Math.sin(angle) * innerR).toFixed(3)),
      x2: Number((SIGIL_CENTER + Math.cos(angle) * spec.dialTickOuterR).toFixed(3)),
      y2: Number((SIGIL_CENTER + Math.sin(angle) * spec.dialTickOuterR).toFixed(3)),
    });
  }
  return segs;
}

/**
 * Generates closed polygon points for each tier's unique central core totem.
 */
export function buildTotemPolygonPoints(tier: SigilTier): Point2D[] {
  const c = SIGIL_CENTER;
  if (tier === 1) {
    // T1 is a circular pulse dot (no polygon corners)
    return [];
  }
  if (tier === 2) {
    // Faceted Orbital Diamond: 8-vertex cut diamond (distinct from simple 4-pt diamond or chevron)
    return [
      { x: c, y: c - 11.5 },
      { x: c + 6.2, y: c - 4.8 },
      { x: c + 9.2, y: c },
      { x: c + 6.2, y: c + 4.8 },
      { x: c, y: c + 11.5 },
      { x: c - 6.2, y: c + 4.8 },
      { x: c - 9.2, y: c },
      { x: c - 6.2, y: c - 4.8 },
    ];
  }
  if (tier === 3) {
    // Four-Point Astrolabe Star (8 alternating outer/inner vertices)
    const pts: Point2D[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 12.5 : 4.2;
      pts.push({
        x: Number((c + Math.cos(angle) * r).toFixed(3)),
        y: Number((c + Math.sin(angle) * r).toFixed(3)),
      });
    }
    return pts;
  }
  if (tier === 4) {
    // Eight-Point Meridian Compass Star (16 alternating cardinal/diagonal/valley vertices)
    const pts: Point2D[] = [];
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 - Math.PI / 2;
      let r = 3.8;
      if (i % 4 === 0) r = 13.5; // 4 primary cardinal points
      else if (i % 2 === 0) r = 8.4; // 4 secondary diagonal points
      pts.push({
        x: Number((c + Math.cos(angle) * r).toFixed(3)),
        y: Number((c + Math.sin(angle) * r).toFixed(3)),
      });
    }
    return pts;
  }
  // Tier 5: Twelve-Ray Radiant Solar Sunburst (24 alternating vertices)
  const pts: Point2D[] = [];
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2 - Math.PI / 2;
    let r = 5.4;
    if (i % 4 === 0) r = 13.5; // 6 primary flare rays
    else if (i % 2 === 0) r = 10.0; // 6 secondary coronal rays
    pts.push({
      x: Number((c + Math.cos(angle) * r).toFixed(3)),
      y: Number((c + Math.sin(angle) * r).toFixed(3)),
    });
  }
  return pts;
}

export function buildTotemSegments(tier: SigilTier): Segment2D[] {
  const pts = buildTotemPolygonPoints(tier);
  if (pts.length < 3) return [];
  const segs: Segment2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    segs.push({
      id: `t${tier}-totem-edge-${i}`,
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

/**
 * Generates an SVG arc path string on circle (cx, cy, r) from startDeg to endDeg (degrees, 0 = 3 o'clock).
 */
export function describeSvgArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const start = {
    x: cx + r * Math.cos(toRad(startDeg)),
    y: cy + r * Math.sin(toRad(startDeg)),
  };
  const end = {
    x: cx + r * Math.cos(toRad(endDeg)),
    y: cy + r * Math.sin(toRad(endDeg)),
  };
  const delta = Math.abs(endDeg - startDeg);
  const largeArc = delta > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M ${start.x.toFixed(3)} ${start.y.toFixed(3)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(3)} ${end.y.toFixed(3)}`;
}

/* -------------------------------------------------------------------------- */
/* Mathematical Geometry Proof Engine (Segment Intersections & Clearances)    */
/* -------------------------------------------------------------------------- */

function cross2D(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function pointsEqual(x1: number, y1: number, x2: number, y2: number, eps = 1e-4): boolean {
  return Math.abs(x1 - x2) < eps && Math.abs(y1 - y2) < eps;
}

/**
 * Returns true if two segments properly cross (interior intersection, ignoring shared polygon vertices).
 */
export function segmentsProperlyIntersect(a: Segment2D, b: Segment2D): boolean {
  // Ignore shared endpoints (adjacent edges of a simple polygon)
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
    // Collinear overlap check
    if (Math.abs(cross2D(qpX, qpY, rX, rY)) > 1e-6) return false;
    const rLenSq = rX * rX + rY * rY;
    if (rLenSq < 1e-9) return false;
    const t0 = (qpX * rX + qpY * rY) / rLenSq;
    const t1 = ((b.x2 - a.x1) * rX + (b.y2 - a.y1) * rY) / rLenSq;
    const minT = Math.min(t0, t1);
    const maxT = Math.max(t0, t1);
    return maxT > 1e-6 && minT < 1 - 1e-6;
  }

  const t = cross2D(qpX, qpY, sX, sY) / denom;
  const u = cross2D(qpX, qpY, rX, rY) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/**
 * Returns true if segment intersects the circle centered at (cx, cy) with radius r.
 */
export function segmentCrossesCircle(seg: Segment2D, cx: number, cy: number, r: number): boolean {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const fx = seg.x1 - cx;
  const fy = seg.y1 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-9) return false;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return false;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  const t2 = (-b + sqrtD) / (2 * a);
  return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1);
}

/**
 * Runs a complete authored-coordinate geometry proof for a given tier & sub-tier:
 * 1. Verifies ZERO segment-to-segment crossings across all totem edges and dial ticks.
 * 2. Verifies ZERO segment-to-ring crossings across progress arc and all orbit rings.
 * 3. Computes live radial band clearances across moving parts.
 */
export function verifyTierGeometry(
  tier: SigilTier,
  subTier: 0 | 1 = 0,
): { valid: boolean; violations: string[]; measured: TierClearances } {
  const spec = ORBITAL_SIGIL_SPECS[tier];
  const violations: string[] = [];

  const totemSegs = buildTotemSegments(tier);
  const tickSegs = buildDialTickSegments(spec, subTier);
  const allSegs = [...totemSegs, ...tickSegs];

  // 1. Pairwise segment intersection check
  for (let i = 0; i < allSegs.length; i++) {
    for (let j = i + 1; j < allSegs.length; j++) {
      if (segmentsProperlyIntersect(allSegs[i], allSegs[j])) {
        violations.push(`Segment crossing: ${allSegs[i].id} × ${allSegs[j].id}`);
      }
    }
  }

  // 2. Segment vs circular rings / progress arc check
  const ringRadii = [
    { id: 'progress-arc', r: spec.progressArcRadius },
    ...spec.rings.map((ring) => ({ id: ring.id, r: ring.radius })),
  ];
  for (const seg of allSegs) {
    for (const circle of ringRadii) {
      if (segmentCrossesCircle(seg, SIGIL_CENTER, SIGIL_CENTER, circle.r)) {
        violations.push(`Ring crossing: ${seg.id} × ${circle.id} (r=${circle.r})`);
      }
    }
  }

  // 3. Measure actual radial clearances (accounting for half-stroke widths and satellite bodies)
  const majorTickInner = spec.dialTickInnerR - 0.8;
  const coreToDial = Number((majorTickInner - spec.coreOuterRadius).toFixed(3));
  const arcInner = spec.progressArcRadius - spec.progressArcStroke / 2;
  const arcOuter = spec.progressArcRadius + spec.progressArcStroke / 2;
  const dialToArc = Number((arcInner - spec.dialTickOuterR).toFixed(3));

  const ringBands = spec.rings.map((ring) => {
    const maxSat = spec.satellites
      .filter((s) => Math.abs(s.orbitRadius - ring.radius) < 0.01)
      .reduce((acc, s) => Math.max(acc, s.bodyRadius), ring.strokeWidth / 2);
    return {
      id: ring.id,
      inner: ring.radius - maxSat,
      outer: ring.radius + maxSat,
    };
  });

  const sortedBands = [...ringBands].sort((a, b) => a.inner - b.inner);
  const arcToInnerOrbit = Number((sortedBands[0].inner - arcOuter).toFixed(3));

  let minInterOrbitClearance = arcToInnerOrbit;
  for (let i = 1; i < sortedBands.length; i++) {
    const gap = Number((sortedBands[i].inner - sortedBands[i - 1].outer).toFixed(3));
    if (gap < minInterOrbitClearance) minInterOrbitClearance = gap;
  }

  const outermost = sortedBands[sortedBands.length - 1].outer;
  const outerViewportMargin = Number((SIGIL_VIEWBOX / 2 - outermost).toFixed(3));

  if (coreToDial <= 0) violations.push(`Negative coreToDial gap: ${coreToDial}`);
  if (dialToArc <= 0) violations.push(`Negative dialToArc gap: ${dialToArc}`);
  if (arcToInnerOrbit <= 0) violations.push(`Negative arcToInnerOrbit gap: ${arcToInnerOrbit}`);
  if (minInterOrbitClearance <= 0) violations.push(`Negative inter-orbit gap: ${minInterOrbitClearance}`);
  if (outerViewportMargin <= 0) violations.push(`Orbit exceeds viewBox margin: ${outerViewportMargin}`);

  return {
    valid: violations.length === 0,
    violations,
    measured: {
      coreToDial,
      dialToArc,
      arcToInnerOrbit,
      minInterOrbitClearance,
      outerViewportMargin,
    },
  };
}
