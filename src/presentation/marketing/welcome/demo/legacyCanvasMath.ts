export type Vec3 = [number, number, number];
export type Rgb = readonly [number, number, number];

export interface Face3D {
  verts: readonly number[];
  kind: 'top' | 'bevel' | 'side' | 'core' | 'rail';
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function norm3(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

export function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function easeOutExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3.2);
}

export function rotatePoint(p: Vec3, rx: number, ry: number): Vec3 {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x1 = p[0] * cy + p[2] * sy;
  const z1 = -p[0] * sy + p[2] * cy;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y2 = p[1] * cx - z1 * sx;
  const z2 = p[1] * sx + z1 * cx;
  return [x1, y2, z2];
}

export function projectPoint(p: Vec3, cx: number, cy: number, focal: number, camZ: number): [number, number, number] {
  const dz = Math.max(60, camZ - p[2]);
  const s = focal / dz;
  return [cx + p[0] * s, cy + p[1] * s, p[2]];
}

export const STUDIO_KEY_LIGHT: Vec3 = norm3([-0.58, -0.72, 0.68]);
export const STUDIO_RIM_LIGHT: Vec3 = norm3([0.66, 0.24, 0.62]);
export const STUDIO_VIEW_DIR: Vec3 = [0, 0, 1];
export const STUDIO_HALF_KEY: Vec3 = norm3([
  STUDIO_KEY_LIGHT[0] + STUDIO_VIEW_DIR[0],
  STUDIO_KEY_LIGHT[1] + STUDIO_VIEW_DIR[1],
  STUDIO_KEY_LIGHT[2] + STUDIO_VIEW_DIR[2],
]);

/** Outward-normal winding normalizer (matches CommandCore 3D engine). */
export function normalizeOutward(verts: readonly Vec3[], faces: readonly Face3D[]): readonly Face3D[] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const v of verts) {
    sx += v[0];
    sy += v[1];
    sz += v[2];
  }
  const c: Vec3 = [sx / verts.length, sy / verts.length, sz / verts.length];
  return faces.map((f) => {
    const p0 = verts[f.verts[0]];
    const p1 = verts[f.verts[1]];
    const p2 = verts[f.verts[2]];
    const n = cross3(sub3(p1, p0), sub3(p2, p0));
    let fx = 0;
    let fy = 0;
    let fz = 0;
    for (const i of f.verts) {
      fx += verts[i][0];
      fy += verts[i][1];
      fz += verts[i][2];
    }
    const fc: Vec3 = [fx / f.verts.length, fy / f.verts.length, fz / f.verts.length];
    return dot3(n, sub3(fc, c)) < 0 ? { ...f, verts: [...f.verts].reverse() } : f;
  });
}

/** Build a true 3D beveled obsidian prism resting at y = baseY rising to y = baseY - height. */
export function buildBeveledPrism(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  baseY: number,
  height: number,
  bevel = 3.2,
): { verts: Vec3[]; faces: readonly Face3D[] } {
  const b = Math.min(bevel, halfW * 0.32, halfD * 0.32, height * 0.32);
  const topY = baseY - height;
  const shoulderY = topY + b;
  const iw = halfW - b;
  const id = halfD - b;

  const verts: Vec3[] = [
    // 0..3 Inner beveled top cap
    [cx - iw, topY, cz - id],
    [cx + iw, topY, cz - id],
    [cx + iw, topY, cz + id],
    [cx - iw, topY, cz + id],
    // 4..7 Outer shoulder ring
    [cx - halfW, shoulderY, cz - halfD],
    [cx + halfW, shoulderY, cz - halfD],
    [cx + halfW, shoulderY, cz + halfD],
    [cx - halfW, shoulderY, cz + halfD],
    // 8..11 Base ring
    [cx - halfW, baseY, cz - halfD],
    [cx + halfW, baseY, cz - halfD],
    [cx + halfW, baseY, cz + halfD],
    [cx - halfW, baseY, cz + halfD],
  ];

  const rawFaces: Face3D[] = [
    { verts: [0, 1, 2, 3], kind: 'top' },
    { verts: [0, 4, 5, 1], kind: 'bevel' },
    { verts: [1, 5, 6, 2], kind: 'bevel' },
    { verts: [2, 6, 7, 3], kind: 'bevel' },
    { verts: [3, 7, 4, 0], kind: 'bevel' },
    { verts: [4, 8, 9, 5], kind: 'side' },
    { verts: [5, 9, 10, 6], kind: 'side' },
    { verts: [6, 10, 11, 7], kind: 'side' },
    { verts: [7, 11, 8, 4], kind: 'side' },
  ];

  return { verts, faces: normalizeOutward(verts, rawFaces) };
}

export function shadeObsidianFace(
  N: Vec3,
  kind: Face3D['kind'],
  isDark: boolean,
  energy: number,
  accent: Rgb,
): { fill: string; stroke: string; lineWidth: number } {
  const nDotKey = Math.max(0, dot3(N, STUDIO_KEY_LIGHT));
  const nDotRim = Math.max(0, dot3(N, STUDIO_RIM_LIGHT));
  const nDotV = Math.max(0, dot3(N, STUDIO_VIEW_DIR));
  const spec = Math.pow(Math.max(0, dot3(N, STUDIO_HALF_KEY)), kind === 'bevel' ? 18 : 32);
  const fresnel = Math.pow(1 - nDotV, 2.5);

  // Dark: honed volcanic obsidian; Light: Endfield anodized titanium-slate (zero flat white cap blowout)
  let r = isDark ? 6 : 38;
  let g = isDark ? 9 : 48;
  let b = isDark ? 16 : 68;

  const diffScale = kind === 'bevel' ? 22 : kind === 'top' ? 18 : 12;
  r += nDotKey * diffScale + nDotRim * 4;
  g += nDotKey * (diffScale + 3) + nDotRim * 8;
  b += nDotKey * (diffScale + 8) + nDotRim * 16;

  // Controlled luminous cobalt energy on top cap & bevels — never washes out to flat white
  const eBoost = kind === 'top' ? 0.36 : kind === 'bevel' ? 0.46 : 0.14;
  r += accent[0] * energy * eBoost;
  g += accent[1] * energy * eBoost;
  b += accent[2] * energy * eBoost;

  // Calibrated anisotropic specular + Fresnel grazing sheen
  const specMul = kind === 'bevel' ? 92 : 52;
  r += spec * specMul + fresnel * (accent[0] * (0.14 + energy * 0.30));
  g += spec * (specMul + 14) + fresnel * (accent[1] * (0.18 + energy * 0.34));
  b += spec * (specMul + 26) + fresnel * (accent[2] * (0.24 + energy * 0.38));

  const rimAlpha = Math.min(
    0.96,
    (kind === 'bevel' ? 0.50 : kind === 'top' ? 0.36 : 0.20) + spec * 0.65 + energy * 0.42,
  );
  const strokeRgb: Rgb =
    spec > 0.28 || (energy > 0.75 && (kind === 'bevel' || kind === 'top'))
      ? [244, 250, 255]
      : energy > 0.22
        ? accent
        : isDark
          ? [120, 165, 220]
          : [15, 82, 232];

  return {
    fill: `rgb(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)})`,
    stroke: `rgba(${strokeRgb[0]}, ${strokeRgb[1]}, ${strokeRgb[2]}, ${rimAlpha.toFixed(2)})`,
    lineWidth: kind === 'bevel' ? 1.15 : 0.85,
  };
}

export interface DrawablePoly {
  pts: [number, number][];
  z: number;
  kind: Face3D['kind'];
  fill: string;
  stroke: string;
  lineWidth: number;
}

/* ========================================================================== */
/* Tab 1 Canvas: 3D Stepped Cut-Obsidian Prism Monolith Array + Leader Line   */
/* ========================================================================== */
