/**
 * Meridian Celestial Insignia System — Geometry, Tier Palette & Dynamic Motion Specification
 *
 * Unites 5 distinct sculpted metallic/crystalline silhouettes with an escalating
 * multi-layer orbital & energy motion language:
 * - T1 (Wayfinder / Steady Hand): Compass Spire — 1 slow orbital ring (24s CW) + needle core pulse
 * - T2 (Builder / Navigator): Winged Chevron Crest — 1 ring (18s CW) + 1 satellite (6s CW) + crystal breathe
 * - T3 (Craftsperson / Architect): Astrolabe Hexagon — 2 counter-rotating rings (16s CW / 12s CCW) + 2 satellites + 7s ping ripple + slow star drift
 * - T4 (Steward / Pathfinder): Cardinal Finial Octagon — 2 counter-rotating rings (10s CW / 16s CCW) + 3 satellites + 6s radar beam sweep + hover bearing lock
 * - T5 (Mentor / Meridian): Crowned Zenith Sunburst — 3 nested rings (9s / 14s / 22s) + 3 satellites + blazing outer comet + 4.8s shockwave ripple + sheen sweep
 */

export type SigilTier = 1 | 2 | 3 | 4 | 5;
export type SigilSize = 144 | 96 | 64 | 52 | 48 | 32;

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
  family: string;
  primary: string;
  primaryLight: string;
  bright: string;
  deep: string;
  track: string;
  aura: string;
  pip: string;
  surfaceTint: string;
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
  coreBehavior: 'glow-pulse' | 'luster' | 'beacon' | 'compass-lock' | 'zenith-float';
  corePeriodSeconds: number;
  ripplePeriodSeconds: number | null;
  rippleKind: 'none' | 'ping' | 'shockwave';
  beamSweepPeriodSeconds: number | null;
  hasSheenSweep: boolean;
  hoverLock: boolean;
  summary: string;
}

export interface TierSpec {
  tier: SigilTier;
  code: string;
  meridianRanks: readonly [string, string];
  levelRange: string;
  totemName: string;
  silhouetteKind: 'spire' | 'chevron-crest' | 'astrolabe-hex' | 'cardinal-octagon' | 'zenith-crown';
  progressArcRadius: number;
  rings: readonly TierOrbitRing[];
  satellites: readonly TierSatellite[];
  motion: TierMotionSpec;
  theme: TierTheme;
}

export const SIGIL_CENTER = 50;
export const SIGIL_VIEWBOX = 100;
export const ASCENSION_BURST_DURATION_MS = 1200;
export const PREVIEW_MORPH_DURATION_MS = 320;

export function getSigilStrokeScale(size: SigilSize): number {
  if (size === 32) return 1.38;
  if (size === 48) return 1.2;
  if (size === 52) return 1.18;
  if (size === 64) return 1.1;
  if (size === 144) return 0.92;
  return 1.0;
}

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
    totemName: 'Meridian Spire',
    silhouetteKind: 'spire',
    progressArcRadius: 44.5,
    rings: [
      {
        id: 't1-ring-outer',
        radius: 40.5,
        dashed: true,
        dashArray: '16 6 4 6',
        strokeWidth: 1.05,
        periodSeconds: 24,
        direction: 'cw',
      },
    ],
    satellites: [],
    motion: {
      coreBehavior: 'glow-pulse',
      corePeriodSeconds: 2.8,
      ripplePeriodSeconds: null,
      rippleKind: 'none',
      beamSweepPeriodSeconds: null,
      hasSheenSweep: false,
      hoverLock: false,
      summary: 'Orbit 24s CW · Upright needle prism glow 2.8s',
    },
    theme: {
      family: 'Aerospace Cobalt',
      primary: '#2E8BFF',
      primaryLight: '#1456C6',
      bright: '#BFDBFE',
      deep: '#0B1D3A',
      track: 'rgba(140, 197, 255, 0.28)',
      aura: '#2E8BFF',
      pip: '#8CC5FF',
      surfaceTint: 'rgba(46, 139, 255, 0.12)',
      auraOpacity: 0.22,
    },
  },
  2: {
    tier: 2,
    code: 'T2',
    meridianRanks: ['Builder', 'Navigator'],
    levelRange: 'LV 5–8',
    totemName: 'Chevron Crest',
    silhouetteKind: 'chevron-crest',
    progressArcRadius: 45.0,
    rings: [
      {
        id: 't2-ring-outer',
        radius: 41.5,
        dashed: false,
        strokeWidth: 1.1,
        periodSeconds: 18,
        direction: 'cw',
      },
    ],
    satellites: [
      {
        id: 't2-sat-1',
        orbitRadius: 41.5,
        bodyRadius: 2.4,
        periodSeconds: 6,
        direction: 'cw',
        startAngleDeg: -50,
      },
    ],
    motion: {
      coreBehavior: 'luster',
      corePeriodSeconds: 3.4,
      ripplePeriodSeconds: null,
      rippleKind: 'none',
      beamSweepPeriodSeconds: null,
      hasSheenSweep: true,
      hoverLock: false,
      summary: 'Ring 18s CW · 1 Satellite 6s · Crystal luster + sheen',
    },
    theme: {
      family: 'Cyber-Jade',
      primary: '#10E89A',
      primaryLight: '#047857',
      bright: '#A7F3D0',
      deep: '#064E3B',
      track: 'rgba(16, 232, 154, 0.24)',
      aura: '#10E89A',
      pip: '#34D399',
      surfaceTint: 'rgba(16, 232, 154, 0.10)',
      auraOpacity: 0.22,
    },
  },
  3: {
    tier: 3,
    code: 'T3',
    meridianRanks: ['Craftsperson', 'Architect'],
    levelRange: 'LV 9–12',
    totemName: 'Astrolabe Hex',
    silhouetteKind: 'astrolabe-hex',
    progressArcRadius: 46.0,
    rings: [
      {
        id: 't3-ring-inner',
        radius: 38.5,
        dashed: false,
        strokeWidth: 1.05,
        periodSeconds: 16,
        direction: 'cw',
      },
      {
        id: 't3-ring-outer',
        radius: 43.2,
        dashed: true,
        dashArray: '5 4',
        strokeWidth: 1.1,
        periodSeconds: 12,
        direction: 'ccw',
      },
    ],
    satellites: [
      {
        id: 't3-sat-inner',
        orbitRadius: 38.5,
        bodyRadius: 2.0,
        periodSeconds: 4.5,
        direction: 'cw',
        startAngleDeg: -30,
      },
      {
        id: 't3-sat-outer',
        orbitRadius: 43.2,
        bodyRadius: 2.2,
        periodSeconds: 7.5,
        direction: 'ccw',
        startAngleDeg: 135,
      },
    ],
    motion: {
      coreBehavior: 'beacon',
      corePeriodSeconds: 3.0,
      ripplePeriodSeconds: 7,
      rippleKind: 'ping',
      beamSweepPeriodSeconds: null,
      hasSheenSweep: true,
      hoverLock: false,
      summary: 'Counter-rings 16s/12s · 2 Satellites · Ping 7s · Beacon core',
    },
    theme: {
      family: 'Cold Tungsten',
      primary: '#93A4BD',
      primaryLight: '#334155',
      bright: '#E2E8F0',
      deep: '#0F172A',
      track: 'rgba(147, 164, 189, 0.25)',
      aura: '#93A4BD',
      pip: '#64748B',
      surfaceTint: 'rgba(147, 164, 189, 0.10)',
      auraOpacity: 0.24,
    },
  },
  4: {
    tier: 4,
    code: 'T4',
    meridianRanks: ['Steward', 'Pathfinder'],
    levelRange: 'LV 13–16',
    totemName: 'Cardinal Compass',
    silhouetteKind: 'cardinal-octagon',
    progressArcRadius: 46.5,
    rings: [
      {
        id: 't4-ring-inner',
        radius: 38.5,
        dashed: false,
        strokeWidth: 1.1,
        periodSeconds: 10,
        direction: 'cw',
      },
      {
        id: 't4-ring-outer',
        radius: 43.8,
        dashed: true,
        dashArray: '8 3 2 3',
        strokeWidth: 1.15,
        periodSeconds: 16,
        direction: 'ccw',
      },
    ],
    satellites: [
      {
        id: 't4-sat-1',
        orbitRadius: 38.5,
        bodyRadius: 1.9,
        periodSeconds: 6,
        direction: 'cw',
        startAngleDeg: -90,
      },
      {
        id: 't4-sat-2',
        orbitRadius: 38.5,
        bodyRadius: 1.9,
        periodSeconds: 6,
        direction: 'cw',
        startAngleDeg: 90,
      },
      {
        id: 't4-sat-3',
        orbitRadius: 43.8,
        bodyRadius: 2.1,
        periodSeconds: 11,
        direction: 'ccw',
        startAngleDeg: 35,
      },
    ],
    motion: {
      coreBehavior: 'compass-lock',
      corePeriodSeconds: 3.2,
      ripplePeriodSeconds: null,
      rippleKind: 'none',
      beamSweepPeriodSeconds: 6,
      hasSheenSweep: true,
      hoverLock: true,
      summary: 'Rings 10s/16s · 3 Satellites · Beam 6s · Hover Lock',
    },
    theme: {
      family: 'Signal Amber',
      primary: '#F5B731',
      primaryLight: '#B45309',
      bright: '#FEF3C7',
      deep: '#78350F',
      track: 'rgba(245, 183, 49, 0.26)',
      aura: '#F5B731',
      pip: '#FBBF24',
      surfaceTint: 'rgba(245, 183, 49, 0.11)',
      auraOpacity: 0.28,
    },
  },
  5: {
    tier: 5,
    code: 'T5',
    meridianRanks: ['Mentor', 'Meridian'],
    levelRange: 'LV 17+',
    totemName: 'Zenith Sovereign',
    silhouetteKind: 'zenith-crown',
    progressArcRadius: 47.0,
    rings: [
      {
        id: 't5-ring-inner',
        radius: 36.8,
        dashed: false,
        strokeWidth: 1.05,
        periodSeconds: 9,
        direction: 'cw',
      },
      {
        id: 't5-ring-mid',
        radius: 41.2,
        dashed: true,
        dashArray: '5 3',
        strokeWidth: 1.1,
        periodSeconds: 14,
        direction: 'ccw',
      },
      {
        id: 't5-ring-outer',
        radius: 45.2,
        dashed: false,
        strokeWidth: 1.05,
        periodSeconds: 22,
        direction: 'cw',
      },
    ],
    satellites: [
      {
        id: 't5-sat-inner-a',
        orbitRadius: 36.8,
        bodyRadius: 1.7,
        periodSeconds: 5,
        direction: 'cw',
        startAngleDeg: -45,
      },
      {
        id: 't5-sat-inner-b',
        orbitRadius: 36.8,
        bodyRadius: 1.7,
        periodSeconds: 5,
        direction: 'cw',
        startAngleDeg: 135,
      },
      {
        id: 't5-sat-mid',
        orbitRadius: 41.2,
        bodyRadius: 1.8,
        periodSeconds: 10,
        direction: 'ccw',
        startAngleDeg: 25,
      },
      {
        id: 't5-comet-outer',
        orbitRadius: 45.2,
        bodyRadius: 2.1,
        periodSeconds: 7.5,
        direction: 'cw',
        startAngleDeg: -110,
        isComet: true,
        trailArcDeg: 58,
      },
    ],
    motion: {
      coreBehavior: 'zenith-float',
      corePeriodSeconds: 3.2,
      ripplePeriodSeconds: 4.8,
      rippleKind: 'shockwave',
      beamSweepPeriodSeconds: null,
      hasSheenSweep: true,
      hoverLock: false,
      summary: '3 Rings · 3 Satellites + Solar Comet · Shockwave 4.8s · Zenith Levitation',
    },
    theme: {
      family: 'Tactical Sovereign',
      primary: '#FF6B2C',
      primaryLight: '#C2410C',
      bright: '#FFEDD5',
      deep: '#7C2D12',
      track: 'rgba(255, 107, 44, 0.28)',
      aura: '#FF6B2C',
      pip: '#FB923C',
      surfaceTint: 'rgba(255, 107, 44, 0.12)',
      auraOpacity: 0.32,
    },
  },
};

/* -------------------------------------------------------------------------- */
/* Sculpted Metallic/Crystalline Silhouette & Facet Geometry                  */
/* -------------------------------------------------------------------------- */

/**
 * Distinct sculpted outer silhouette for each tier, proportioned cleanly inside
 * the orbiting energy rings so silhouettes AND orbital rings coexist harmoniously.
 */
export function buildCrestOuterPolygon(tier: SigilTier): Point2D[] {
  if (tier === 1) {
    // Sleek Winged Compass Spire (tall vertical kite with crisp shoulder bevels)
    return [
      { x: 50, y: 12 },
      { x: 64, y: 34 },
      { x: 74, y: 45 },
      { x: 63, y: 58 },
      { x: 50, y: 88 },
      { x: 37, y: 58 },
      { x: 26, y: 45 },
      { x: 36, y: 34 },
    ];
  }
  if (tier === 2) {
    // Winged Chevron Crest (broad architectural crown shoulders tapering to sharp keel)
    return [
      { x: 50, y: 14 },
      { x: 78, y: 24 },
      { x: 82, y: 46 },
      { x: 73, y: 65 },
      { x: 50, y: 86 },
      { x: 27, y: 65 },
      { x: 18, y: 46 },
      { x: 22, y: 24 },
    ];
  }
  if (tier === 3) {
    // Precision Notched Astrolabe Hexagon
    return [
      { x: 50, y: 14 },
      { x: 81, y: 32 },
      { x: 81, y: 68 },
      { x: 50, y: 86 },
      { x: 19, y: 68 },
      { x: 19, y: 32 },
    ];
  }
  if (tier === 4) {
    // Cardinal Spear-Octagon (4 prominent N/E/S/W spear tips breaking through octagonal chassis)
    return [
      { x: 50, y: 11 },
      { x: 58, y: 24 },
      { x: 74, y: 26 },
      { x: 76, y: 42 },
      { x: 89, y: 50 },
      { x: 76, y: 58 },
      { x: 74, y: 74 },
      { x: 58, y: 76 },
      { x: 50, y: 89 },
      { x: 42, y: 76 },
      { x: 26, y: 74 },
      { x: 24, y: 58 },
      { x: 11, y: 50 },
      { x: 24, y: 42 },
      { x: 26, y: 26 },
      { x: 42, y: 24 },
    ];
  }
  // Tier 5: Crowned Sovereign Medallion (architectural 3-peak crown + swept shoulders + tapered sovereign keel)
  return [
    { x: 50, y: 10 },
    { x: 60, y: 21 },
    { x: 75, y: 17 },
    { x: 84, y: 36 },
    { x: 82, y: 60 },
    { x: 66, y: 78 },
    { x: 50, y: 89 },
    { x: 34, y: 78 },
    { x: 18, y: 60 },
    { x: 16, y: 36 },
    { x: 25, y: 17 },
    { x: 40, y: 21 },
  ];
}

export function buildCrestInnerPolygon(tier: SigilTier): Point2D[] {
  const outer = buildCrestOuterPolygon(tier);
  const scale = tier === 1 ? 0.72 : tier === 2 ? 0.77 : tier === 3 ? 0.78 : tier === 4 ? 0.72 : 0.74;
  return outer.map((p) => ({
    x: Number((SIGIL_CENTER + (p.x - SIGIL_CENTER) * scale).toFixed(2)),
    y: Number((SIGIL_CENTER + (p.y - SIGIL_CENTER) * scale).toFixed(2)),
  }));
}

export function buildTotemPolygonPoints(tier: SigilTier): Point2D[] {
  const c = SIGIL_CENTER;
  if (tier === 1) {
    // Razor-sharp Meridian Needle
    return [
      { x: c, y: 24 },
      { x: 57.5, y: 46 },
      { x: c, y: 74 },
      { x: 42.5, y: 46 },
    ];
  }
  if (tier === 2) {
    // 4-Facet Emerald Keystone Crystal
    return [
      { x: c, y: 33 },
      { x: 62, y: 50 },
      { x: c, y: 67 },
      { x: 38, y: 50 },
    ];
  }
  if (tier === 3) {
    // 4-Point Precision Astrolabe Cross
    const pts: Point2D[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 22 : 7.2;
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
      let r = 6.5;
      if (i % 4 === 0) r = 22.5;
      else if (i % 2 === 0) r = 14.5;
      pts.push({
        x: Number((c + Math.cos(angle) * r).toFixed(2)),
        y: Number((c + Math.sin(angle) * r).toFixed(2)),
      });
    }
    return pts;
  }
  // Tier 5: Sculpted Sovereign Meridian Obelisk (architectural evolution of T1's Spire)
  return [
    { x: c, y: 26 },
    { x: 57, y: 46 },
    { x: 54.5, y: 67 },
    { x: c, y: 76 },
    { x: 45.5, y: 67 },
    { x: 43, y: 46 },
  ];
}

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
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function polygonToSegments(prefix: string, pts: Point2D[]): Segment2D[] {
  if (pts.length < 3) return [];
  const segs: Segment2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    segs.push({ id: `${prefix}-edge-${i}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
  return segs;
}

export function pointsToSvgString(points: Point2D[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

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

  const spec = ORBITAL_SIGIL_SPECS[tier];
  let minMargin = SIGIL_VIEWBOX;
  for (const p of [...outer, ...inner, ...totem]) {
    const m = Math.min(p.x, p.y, SIGIL_VIEWBOX - p.x, SIGIL_VIEWBOX - p.y);
    if (m < minMargin) minMargin = m;
  }
  for (const r of spec.rings) {
    const m = SIGIL_VIEWBOX / 2 - r.radius;
    if (m < minMargin) minMargin = m;
  }
  if (minMargin < 2) {
    violations.push(`Geometry too close to viewBox edge (margin=${minMargin})`);
  }

  return {
    valid: violations.length === 0,
    violations,
    minViewportMargin: Number(minMargin.toFixed(2)),
  };
}
