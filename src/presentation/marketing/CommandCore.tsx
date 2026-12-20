import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

export type VaultChannelId = 'habits' | 'focus' | 'level';

interface VaultChannel {
  id: VaultChannelId;
  label: string;
  value: string;
  subtitle: string;
  detail: string;
  accent: string;
  accentLight: string;
  coreTint: [number, number, number];
}

const CHANNELS: readonly VaultChannel[] = [
  {
    id: 'habits',
    label: 'HABITS',
    value: '87%',
    subtitle: '21-day streak',
    detail: '5 of 5 daily anchors',
    accent: '#38BDF8',
    accentLight: '#0F52E8',
    coreTint: [56, 189, 248],
  },
  {
    id: 'focus',
    label: 'FOCUS',
    value: '2h 14m',
    subtitle: '4 deep sessions',
    detail: 'Zero distractions',
    accent: '#00E599',
    accentLight: '#047857',
    coreTint: [46, 230, 255],
  },
  {
    id: 'level',
    label: 'LEVEL',
    value: 'LV 12',
    subtitle: 'Wayfinder · 68%',
    detail: '+320 XP this week',
    accent: '#1D6BFF',
    accentLight: '#0F52E8',
    coreTint: [29, 107, 255],
  },
];

type Vec3 = [number, number, number];

interface FaceDef {
  verts: readonly number[];
  kind: 'shell-outer' | 'shell-bevel' | 'shell-inner' | 'core' | 'shard';
}

interface ShellDef {
  verts: readonly Vec3[];
  faces: readonly FaceDef[];
  splitDir: Vec3;
  engraving: readonly [Vec3, Vec3, Vec3];
  tetherAnchor: Vec3;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function computeCentroid(verts: readonly Vec3[]): Vec3 {
  const n = Math.max(1, verts.length);
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const v of verts) {
    sx += v[0];
    sy += v[1];
    sz += v[2];
  }
  return [sx / n, sy / n, sz / n];
}

/**
 * Automatic geometric winding normalizer.
 * Guarantees 100% outward-pointing face normals: dot(N, faceCenter - solidCenter) > 0.
 * Eliminates inside-out backface culling mathematically on both core and shells.
 */
function normalizeOutwardFaces(verts: readonly Vec3[], faces: readonly FaceDef[]): readonly FaceDef[] {
  const solidCenter = computeCentroid(verts);
  return faces.map((face) => {
    const facePts = face.verts.map((i) => verts[i]);
    const faceCenter = computeCentroid(facePts);
    const N = cross(sub(facePts[1], facePts[0]), sub(facePts[2], facePts[0]));
    const outward = sub(faceCenter, solidCenter);
    if (dot(N, outward) < 0) {
      return { ...face, verts: [...face.verts].reverse() };
    }
    return face;
  });
}

// Build one beveled 3D obsidian armor quadrant shell (guaranteed 100% outward normals)
function buildArmorShell(sx: 1 | -1, sy: 1 | -1): ShellDef {
  const ox = sx;
  const oy = sy;
  const outerW = 74;
  const outerH = 104;
  const innerGap = 5;
  const zFront = 40;
  const zMid = 26;
  const zBack = -30;

  const verts: Vec3[] = [
    // 0..4 Front beveled outer crest
    [ox * innerGap, oy * innerGap, zFront],
    [ox * (outerW * 0.72), oy * innerGap, zFront - 6],
    [ox * (outerW * 0.88), oy * (outerH * 0.44), zMid + 4],
    [ox * (outerW * 0.56), oy * (outerH * 0.86), zMid - 2],
    [ox * innerGap, oy * (outerH * 0.94), zFront - 10],
    // 5..8 Outer side chamfer skirt
    [ox * (outerW * 0.98), oy * (innerGap + 10), 4],
    [ox * (outerW * 1.04), oy * (outerH * 0.52), -4],
    [ox * (outerW * 0.68), oy * (outerH * 0.98), -8],
    [ox * innerGap, oy * (outerH * 1.06), -2],
    // 9..13 Back volume cap
    [ox * innerGap, oy * innerGap, zBack],
    [ox * (outerW * 0.78), oy * innerGap, zBack + 6],
    [ox * (outerW * 0.82), oy * (outerH * 0.48), zBack + 4],
    [ox * (outerW * 0.50), oy * (outerH * 0.84), zBack + 4],
    [ox * innerGap, oy * (outerH * 0.90), zBack + 8],
  ];

  const rawFaces: FaceDef[] = [
    { verts: [0, 1, 2, 3, 4], kind: 'shell-outer' },
    { verts: [1, 5, 6, 2], kind: 'shell-bevel' },
    { verts: [2, 6, 7, 3], kind: 'shell-bevel' },
    { verts: [3, 7, 8, 4], kind: 'shell-bevel' },
    { verts: [5, 10, 11, 6], kind: 'shell-outer' },
    { verts: [6, 11, 12, 7], kind: 'shell-outer' },
    { verts: [7, 12, 13, 8], kind: 'shell-outer' },
    { verts: [0, 9, 10, 1], kind: 'shell-inner' },
    { verts: [0, 4, 8, 13, 9], kind: 'shell-inner' },
    { verts: [1, 10, 5], kind: 'shell-bevel' },
    { verts: [9, 13, 12, 11, 10], kind: 'shell-outer' },
  ];

  const faces = normalizeOutwardFaces(verts, rawFaces);
  const splitDir: Vec3 = [ox * 0.82, oy * 0.76, ox * oy > 0 ? 0.36 : -0.22];
  // Engraved recessed cobalt/ice energy channel inlaid on the front obsidian plate
  const engraving: [Vec3, Vec3, Vec3] = [
    [ox * (innerGap + 9), oy * (innerGap + 14), zFront + 0.8],
    [ox * (outerW * 0.52), oy * (outerH * 0.34), zFront - 5.5],
    [ox * (outerW * 0.36), oy * (outerH * 0.70), zMid + 3.2],
  ];
  const tetherAnchor: Vec3 = [ox * (innerGap + 14), oy * (innerGap + 26), 18];
  return { verts, faces, splitDir, engraving, tetherAnchor };
}

const ARMOR_SHELLS: readonly ShellDef[] = [
  buildArmorShell(-1, -1), // 0 Upper-Left
  buildArmorShell(1, -1),  // 1 Upper-Right (dynamic leader-line anchor)
  buildArmorShell(-1, 1),  // 2 Lower-Left
  buildArmorShell(1, 1),   // 3 Lower-Right
];

// 4 secondary floating obsidian micro-stabilizer shards orbiting at 1.35x split parallax
interface StabilizerShardDef {
  verts: readonly Vec3[];
  faces: readonly FaceDef[];
  splitDir: Vec3;
}

function buildStabilizerShard(sx: 1 | -1, sy: 1 | -1): StabilizerShardDef {
  const isUpperRight = sx === 1 && sy === -1;
  const bx = isUpperRight ? 92 : sx * 88;
  const by = isUpperRight ? -10 : sy * 60;
  const bz = sx * sy > 0 ? 18 : -16;
  const verts: Vec3[] = [
    [bx, by - 13, bz + 5],
    [bx + sx * 9, by, bz + 8],
    [bx, by + 13, bz + 3],
    [bx - sx * 7, by, bz - 6],
    [bx, by, bz - 10],
  ];
  const rawFaces: FaceDef[] = [
    { verts: [0, 1, 2], kind: 'shard' },
    { verts: [0, 2, 3], kind: 'shard' },
    { verts: [0, 3, 4], kind: 'shard' },
    { verts: [0, 4, 1], kind: 'shard' },
    { verts: [2, 1, 4], kind: 'shard' },
    { verts: [2, 4, 3], kind: 'shard' },
  ];
  return {
    verts,
    faces: normalizeOutwardFaces(verts, rawFaces),
    splitDir: isUpperRight ? [0.76, 0.14, -0.32] : [sx * 1.08, sy * 0.96, sx * sy > 0 ? 0.52 : -0.36],
  };
}

const STABILIZER_SHARDS: readonly StabilizerShardDef[] = [
  buildStabilizerShard(-1, -1),
  buildStabilizerShard(1, -1),
  buildStabilizerShard(-1, 1),
  buildStabilizerShard(1, 1),
];

// Inner faceted Electric-Cobalt / Ice-White Energy Prism Core (100% outward-normalized winding!)
const CORE_VERTS: readonly Vec3[] = [
  [0, -56, 0],   // 0 top apex
  [0, 56, 0],    // 1 bottom apex
  [30, -10, 16], // 2 upper ring
  [16, -10, -30],
  [-30, -10, -16],
  [-16, -10, 30],
  [30, 10, -16], // 6 lower ring
  [-16, 10, -30],
  [-30, 10, 16],
  [16, 10, 30],
];

const RAW_CORE_FACES: readonly FaceDef[] = [
  { verts: [0, 5, 2], kind: 'core' },
  { verts: [0, 2, 3], kind: 'core' },
  { verts: [0, 3, 4], kind: 'core' },
  { verts: [0, 4, 5], kind: 'core' },
  { verts: [2, 5, 9], kind: 'core' },
  { verts: [2, 9, 6], kind: 'core' },
  { verts: [3, 2, 6], kind: 'core' },
  { verts: [3, 6, 7], kind: 'core' },
  { verts: [4, 3, 7], kind: 'core' },
  { verts: [4, 7, 8], kind: 'core' },
  { verts: [5, 4, 8], kind: 'core' },
  { verts: [5, 8, 9], kind: 'core' },
  { verts: [1, 9, 8], kind: 'core' },
  { verts: [1, 8, 7], kind: 'core' },
  { verts: [1, 7, 6], kind: 'core' },
  { verts: [1, 6, 9], kind: 'core' },
];

const CORE_FACES: readonly FaceDef[] = normalizeOutwardFaces(CORE_VERTS, RAW_CORE_FACES);

// Runtime self-verification that 100% of core & shell faces point outward
export const MONOLITH_NORMALS_OUTWARD = (() => {
  const verifySolid = (verts: readonly Vec3[], faces: readonly FaceDef[]) => {
    const c = computeCentroid(verts);
    return faces.every((f) => {
      const pts = f.verts.map((i) => verts[i]);
      const N = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
      return dot(N, sub(computeCentroid(pts), c)) > 0;
    });
  };
  return (
    verifySolid(CORE_VERTS, CORE_FACES) &&
    ARMOR_SHELLS.every((s) => verifySolid(s.verts, s.faces)) &&
    STABILIZER_SHARDS.every((s) => verifySolid(s.verts, s.faces))
  );
})();

function rotVec(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = v[0] * cz - v[1] * sz;
  const y1 = v[0] * sz + v[1] * cz;
  const z1 = v[2];

  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;

  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x3 = x1 * cy + z2 * sy;
  const z3 = -x1 * sy + z2 * cy;
  return [x3, y2, z3];
}

function draw3DPlasmaTether(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  seed: number,
  alpha: number,
  isDark: boolean,
) {
  const segs = 6;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  const pts: [number, number][] = [[ax, ay]];
  for (let i = 1; i < segs; i += 1) {
    const f = i / segs;
    const env = Math.sin(f * Math.PI);
    const jitter = Math.sin(seed * 13.7 + i * 5.3) * 9.5 * env;
    pts.push([ax + dx * f + nx * jitter, ay + dy * f + ny * jitter]);
  }
  pts.push([bx, by]);

  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Electric-cobalt outer glow
  ctx.beginPath();
  pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.strokeStyle = isDark ? `rgba(29, 107, 255, ${(alpha * 0.55).toFixed(3)})` : `rgba(15, 82, 232, ${(alpha * 0.52).toFixed(3)})`;
  ctx.lineWidth = 4.6;
  ctx.stroke();

  // Cryo-blue inner sheath
  ctx.strokeStyle = isDark ? `rgba(56, 189, 248, ${(alpha * 0.85).toFixed(3)})` : `rgba(2, 132, 199, ${(alpha * 0.78).toFixed(3)})`;
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // Pure ice-white plasma filament
  ctx.strokeStyle = isDark ? `rgba(244, 250, 255, ${(alpha * 0.96).toFixed(3)})` : `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.restore();
}

interface RenderMeta {
  leaderAnchorX: number;
  leaderAnchorY: number;
}

function renderMonolithFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rx: number,
  ry: number,
  split: number,
  coreSpin: number,
  isDark: boolean,
  coreTint: [number, number, number],
  tetherPhase: number,
): RenderMeta {
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.43;
  const cy = h * 0.50;
  const scaleFactor = Math.min(w, h) / 410;
  const fov = 560 * scaleFactor;
  const camZ = 420;

  // Grounded ambient floor shadow below the floating obsidian sculpture
  const floorGrad = ctx.createRadialGradient(cx, cy + 128 * scaleFactor, 6, cx, cy + 128 * scaleFactor, 118 * scaleFactor);
  floorGrad.addColorStop(0, isDark ? 'rgba(0, 0, 0, 0.85)' : 'rgba(6, 8, 13, 0.22)');
  floorGrad.addColorStop(0.55, isDark ? 'rgba(29, 107, 255, 0.14)' : 'rgba(15, 82, 232, 0.08)');
  floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.scale(1, 0.34);
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.arc(cx, (cy + 128 * scaleFactor) / 0.34, 118 * scaleFactor, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Internal cobalt energy aura peeking through seams
  const auraR = (54 + split * 66) * scaleFactor;
  const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraR);
  const [tr, tg, tb] = coreTint;
  aura.addColorStop(0, `rgba(244, 250, 255, ${(0.24 + split * 0.44).toFixed(3)})`);
  aura.addColorStop(0.36, `rgba(${tr}, ${tg}, ${tb}, ${(0.22 + split * 0.38).toFixed(3)})`);
  aura.addColorStop(0.72, `rgba(29, 107, 255, ${(0.08 + split * 0.16).toFixed(3)})`);
  aura.addColorStop(1, 'rgba(29, 107, 255, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
  ctx.fill();

  const Lkey = norm([-0.58, -0.66, 0.72]);
  const Lrim = norm([0.64, 0.24, 0.62]);
  const V: Vec3 = [0, 0, 1];
  const Hkey = norm([Lkey[0] + V[0], Lkey[1] + V[1], Lkey[2] + V[2]]);
  const Hrim = norm([Lrim[0] + V[0], Lrim[1] + V[1], Lrim[2] + V[2]]);

  interface DrawItem {
    zAvg: number;
    draw: () => void;
  }
  const items: DrawItem[] = [];

  const project = (p3: Vec3): { x: number; y: number; z: number } => {
    const z = p3[2] * scaleFactor;
    const persp = fov / Math.max(120, camZ - z);
    return {
      x: cx + p3[0] * scaleFactor * persp,
      y: cy + p3[1] * scaleFactor * persp,
      z,
    };
  };

  // 1. Inner faceted Electric-Cobalt / Ice-White Crystal Core (100% outward normals)
  const coreWorld = CORE_VERTS.map((v) => {
    const spun = rotVec(v, 0.18, coreSpin, 0.12);
    return rotVec(spun, rx, ry, 0.08);
  });

  for (const face of CORE_FACES) {
    const p0 = coreWorld[face.verts[0]];
    const p1 = coreWorld[face.verts[1]];
    const p2 = coreWorld[face.verts[2]];
    const N = norm(cross(sub(p1, p0), sub(p2, p0)));
    if (N[2] <= -0.02) continue;

    const ndl = Math.max(0, dot(N, Lkey));
    const spec = Math.pow(Math.max(0, dot(N, Hkey)), 22);
    const fres = Math.pow(1 - Math.max(0, N[2]), 2.2);
    const k = Math.min(1, 0.38 + ndl * 0.56 + split * 0.22);

    const r = clampByte(20 + tr * k * 0.88 + spec * 200 + fres * 35);
    const g = clampByte(78 + tg * k * 0.88 + spec * 185 + fres * 65);
    const b = clampByte(202 + tb * k * 0.45 + spec * 90);

    const projected = face.verts.map((i) => project(coreWorld[i]));
    const zAvg = projected.reduce((acc, q) => acc + q.z, 0) / projected.length;
    const fill = `rgb(${r}, ${g}, ${b})`;
    const stroke = `rgba(244, 250, 255, ${(0.58 + spec * 0.42).toFixed(3)})`;
    items.push({
      zAvg,
      draw: () => {
        ctx.beginPath();
        projected.forEach((q, idx) => (idx === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.05;
        ctx.stroke();
      },
    });
  }

  // 2. Four Interlocking 3D Cut-Obsidian Armor Shells + Engraved Channels + Plasma Tethers
  const splitDist = split * 30;
  let leaderAnchorX = cx + 62 * scaleFactor;
  let leaderAnchorY = cy - 42 * scaleFactor;

  ARMOR_SHELLS.forEach((shell, sIdx) => {
    const offset: Vec3 = [
      shell.splitDir[0] * splitDist,
      shell.splitDir[1] * splitDist,
      shell.splitDir[2] * splitDist,
    ];
    const worldVerts = shell.verts.map((v) => {
      const shifted: Vec3 = [v[0] + offset[0], v[1] + offset[1], v[2] + offset[2]];
      return rotVec(shifted, rx, ry, -0.06);
    });

    // Track upper-right shell (index 1) outer bevel vertex 2 for dynamic 3D leader line
    if (sIdx === 1) {
      const anchorProj = project(worldVerts[2]);
      leaderAnchorX = anchorProj.x;
      leaderAnchorY = anchorProj.y;
    }

    // Live depth-sorted 3D plasma tether arc from core center to separated inner shell wall
    if (split > 0.08) {
      const anchorWorld = rotVec(
        [
          shell.tetherAnchor[0] + offset[0],
          shell.tetherAnchor[1] + offset[1],
          shell.tetherAnchor[2] + offset[2],
        ],
        rx,
        ry,
        -0.06,
      );
      const pCore = project([0, 0, 0]);
      const pWall = project(anchorWorld);
      const tetherAlpha = Math.min(1, (split - 0.08) / 0.55);
      const zAvg = (pCore.z + pWall.z) * 0.5 + 2;
      items.push({
        zAvg,
        draw: () => {
          draw3DPlasmaTether(
            ctx,
            pCore.x,
            pCore.y,
            pWall.x,
            pWall.y,
            tetherPhase + sIdx * 2.1,
            tetherAlpha,
            isDark,
          );
        },
      });
    }

    for (const face of shell.faces) {
      const p0 = worldVerts[face.verts[0]];
      const p1 = worldVerts[face.verts[1]];
      const p2 = worldVerts[face.verts[2]];
      const N = norm(cross(sub(p1, p0), sub(p2, p0)));
      if (N[2] <= -0.04) continue;

      const ndlKey = Math.max(0, dot(N, Lkey));
      const ndlRim = Math.max(0, dot(N, Lrim));
      const specKey = Math.pow(Math.max(0, dot(N, Hkey)), 36);
      const specRim = Math.pow(Math.max(0, dot(N, Hrim)), 22);
      const fresnel = Math.pow(1 - Math.max(0, N[2]), 2.6);

      let r = 6;
      let g = 8;
      let b = 13;

      if (face.kind === 'shell-inner') {
        const bounce = 0.28 + split * 0.58 + ndlRim * 0.2;
        r = clampByte(7 + 28 * bounce + specRim * 60);
        g = clampByte(16 + 116 * bounce + specRim * 95);
        b = clampByte(34 + 215 * bounce + specRim * 110);
      } else if (face.kind === 'shell-bevel') {
        r = clampByte(10 + ndlKey * 28 + specKey * 234 + fresnel * 20);
        g = clampByte(14 + ndlKey * 42 + specKey * 244 + specRim * 64 + fresnel * 56);
        b = clampByte(22 + ndlKey * 68 + specKey * 252 + specRim * 124 + fresnel * 114);
      } else {
        r = clampByte(4 + ndlKey * 12 + specKey * 212 + fresnel * 10);
        g = clampByte(5 + ndlKey * 16 + specKey * 226 + specRim * 32 + fresnel * 22);
        b = clampByte(8 + ndlKey * 24 + specKey * 246 + specRim * 76 + fresnel * 48);
      }

      const projected = face.verts.map((i) => project(worldVerts[i]));
      const zAvg = projected.reduce((acc, q) => acc + q.z, 0) / projected.length;
      const edgeHighlight = face.kind === 'shell-bevel' ? 0.56 + ndlKey * 0.42 : 0.18 + fresnel * 0.52;
      const stroke =
        face.kind === 'shell-inner'
          ? `rgba(46, 230, 255, ${(0.48 + split * 0.45).toFixed(3)})`
          : face.kind === 'shell-bevel'
            ? `rgba(244, 250, 255, ${Math.min(0.95, edgeHighlight).toFixed(3)})`
            : isDark
              ? `rgba(56, 189, 248, ${(0.22 + edgeHighlight * 0.35).toFixed(3)})`
              : `rgba(15, 82, 232, ${(0.36 + edgeHighlight * 0.4).toFixed(3)})`;
      const fill = `rgb(${r}, ${g}, ${b})`;
      const lw = face.kind === 'shell-bevel' ? 1.25 : 0.9;

      items.push({
        zAvg,
        draw: () => {
          ctx.beginPath();
          projected.forEach((q, idx) => (idx === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.stroke();
        },
      });
    }

    // Engraved recessed cobalt/ice energy channel inlaid on the front obsidian face
    const engPts = shell.engraving.map((pt) =>
      project(rotVec([pt[0] + offset[0], pt[1] + offset[1], pt[2] + offset[2]], rx, ry, -0.06)),
    );
    const engZ = engPts.reduce((acc, q) => acc + q.z, 0) / engPts.length + 1.5;
    items.push({
      zAvg: engZ,
      draw: () => {
        ctx.save();
        ctx.beginPath();
        engPts.forEach((q, idx) => (idx === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
        ctx.strokeStyle = isDark
          ? `rgba(56, 189, 248, ${(0.42 + split * 0.46).toFixed(3)})`
          : `rgba(15, 82, 232, ${(0.55 + split * 0.35).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = isDark
          ? `rgba(244, 250, 255, ${(0.45 + split * 0.48).toFixed(3)})`
          : `rgba(56, 189, 248, ${(0.45 + split * 0.4).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.restore();
      },
    });
  });

  // 3. Four Secondary Floating Obsidian Micro-Stabilizer Shards (1.35x split parallax)
  const shardDist = split * 30 * 1.35;
  for (const shard of STABILIZER_SHARDS) {
    const offset: Vec3 = [
      shard.splitDir[0] * shardDist,
      shard.splitDir[1] * shardDist,
      shard.splitDir[2] * shardDist,
    ];
    const worldVerts = shard.verts.map((v) =>
      rotVec([v[0] + offset[0], v[1] + offset[1], v[2] + offset[2]], rx * 1.12, ry * 1.12, 0.04),
    );
    for (const face of shard.faces) {
      const p0 = worldVerts[face.verts[0]];
      const p1 = worldVerts[face.verts[1]];
      const p2 = worldVerts[face.verts[2]];
      const N = norm(cross(sub(p1, p0), sub(p2, p0)));
      if (N[2] <= -0.04) continue;
      const ndlKey = Math.max(0, dot(N, Lkey));
      const specKey = Math.pow(Math.max(0, dot(N, Hkey)), 30);
      const r = clampByte(7 + ndlKey * 20 + specKey * 220);
      const g = clampByte(10 + ndlKey * 28 + specKey * 235);
      const b = clampByte(16 + ndlKey * 46 + specKey * 250);
      const projected = face.verts.map((i) => project(worldVerts[i]));
      const zAvg = projected.reduce((acc, q) => acc + q.z, 0) / projected.length;
      const fill = `rgb(${r}, ${g}, ${b})`;
      const stroke = isDark ? 'rgba(56, 189, 248, 0.55)' : 'rgba(15, 82, 232, 0.55)';
      items.push({
        zAvg,
        draw: () => {
          ctx.beginPath();
          projected.forEach((q, idx) => (idx === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        },
      });
    }
  }

  // Painter's algorithm sort (back to front)
  items.sort((a, b) => a.zAvg - b.zAvg);
  ctx.lineJoin = 'round';
  for (const item of items) {
    item.draw();
  }

  // 4. Live 3D-Tracked Razor 1px Bent Optical Leader Line + Precision Reticle Pin
  const isCompact = w < 390;
  const calloutX = isCompact ? Math.min(w - 22, leaderAnchorX + 58) : Math.max(leaderAnchorX + 36, w - 142);
  const calloutY = isCompact ? 104 : 68;
  const elbowX = leaderAnchorX + (calloutX - leaderAnchorX) * 0.44;
  const elbowY = calloutY;

  ctx.save();
  ctx.strokeStyle = isDark
    ? `rgba(56, 189, 248, ${(0.55 + split * 0.4).toFixed(3)})`
    : `rgba(15, 82, 232, ${(0.62 + split * 0.34).toFixed(3)})`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(leaderAnchorX, leaderAnchorY);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(calloutX, calloutY);
  ctx.stroke();

  // Dual-ring optical target reticle pin locked onto the moving 3D armor vertex
  ctx.beginPath();
  ctx.arc(leaderAnchorX, leaderAnchorY, 5.5, 0, Math.PI * 2);
  ctx.strokeStyle = isDark ? 'rgba(244, 250, 255, 0.82)' : 'rgba(15, 82, 232, 0.82)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(leaderAnchorX, leaderAnchorY, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = split > 0.25 ? '#FF5A1F' : isDark ? '#38BDF8' : '#0F52E8';
  ctx.fill();
  ctx.restore();

  return { leaderAnchorX, leaderAnchorY };
}

const VERNIER_MARKS = Array.from({ length: 17 }, (_, i) => ({
  y: 36 + i * 18,
  major: i % 4 === 0,
}));

export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [activeId, setActiveId] = useState<VaultChannelId>('habits');
  const activeChannel = CHANNELS.find((c) => c.id === activeId) ?? CHANNELS[0];

  const animRef = useRef({
    rx: -0.22,
    ry: 0.34,
    tgtRx: -0.22,
    tgtRy: 0.34,
    split: 0,
    tgtSplit: 0,
    coreSpin: 0.4,
    tetherPhase: 0,
    spinUntil: 0,
    rafId: 0,
    lastTs: 0,
    coreTint: CHANNELS[0].coreTint as [number, number, number],
  });

  const scheduleDraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const state = animRef.current;
    if (state.rafId) return;

    const tick = (now: number) => {
      state.rafId = 0;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dt = state.lastTs ? Math.min(0.05, (now - state.lastTs) / 1000) : 0.016;
      state.lastTs = now;

      let needsMore = false;
      if (reducedMotion) {
        state.rx = state.tgtRx;
        state.ry = state.tgtRy;
        state.split = state.tgtSplit;
      } else {
        const dRx = state.tgtRx - state.rx;
        const dRy = state.tgtRy - state.ry;
        const dSplit = state.tgtSplit - state.split;

        if (Math.abs(dRx) + Math.abs(dRy) > 0.0012) {
          state.rx += dRx * Math.min(1, dt * 10);
          state.ry += dRy * Math.min(1, dt * 10);
          needsMore = true;
        } else {
          state.rx = state.tgtRx;
          state.ry = state.tgtRy;
        }

        if (Math.abs(dSplit) > 0.002) {
          state.split += dSplit * Math.min(1, dt * 9.5);
          needsMore = true;
        } else {
          state.split = state.tgtSplit;
        }

        if (now < state.spinUntil) {
          state.coreSpin += dt * 1.15;
          state.tetherPhase += dt * 18;
          needsMore = true;
        }
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 400));
      const cssH = Math.max(260, Math.round(rect.height || 360));
      const reqW = Math.round(cssW * dpr);
      const reqH = Math.round(cssH * dpr);
      if (canvas.width !== reqW || canvas.height !== reqH) {
        canvas.width = reqW;
        canvas.height = reqH;
      }

      const darkNow = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const meta = renderMonolithFrame(
        ctx,
        cssW,
        cssH,
        state.rx,
        state.ry,
        state.split,
        state.coreSpin,
        darkNow,
        state.coreTint,
        state.tetherPhase,
      );
      ctx.restore();

      canvas.dataset.leaderAnchor = `${meta.leaderAnchorX.toFixed(1)},${meta.leaderAnchorY.toFixed(1)}`;
      canvas.dataset.normalsOutward = MONOLITH_NORMALS_OUTWARD ? 'true' : 'false';

      if (needsMore && !document.hidden) {
        state.rafId = requestAnimationFrame(tick);
      } else {
        state.lastTs = 0;
      }
    };

    state.rafId = requestAnimationFrame(tick);
  }, [reducedMotion]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
      scheduleDraw();
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', scheduleDraw, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', scheduleDraw);
      if (animRef.current.rafId) cancelAnimationFrame(animRef.current.rafId);
    };
  }, [scheduleDraw]);

  useEffect(() => {
    const state = animRef.current;
    state.tgtSplit = isOpen ? 1 : 0;
    state.coreTint = activeChannel.coreTint;
    if (isOpen && !reducedMotion) {
      state.spinUntil = performance.now() + 3500;
    }
    scheduleDraw();
  }, [isOpen, activeChannel, reducedMotion, scheduleDraw]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || reducedMotion || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
      animRef.current.tgtRy = 0.34 + nx * 0.28;
      animRef.current.tgtRx = -0.22 - ny * 0.22;
      scheduleDraw();
    };

    const onLeave = () => {
      animRef.current.tgtRy = 0.34;
      animRef.current.tgtRx = -0.22;
      scheduleDraw();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [reducedMotion, scheduleDraw]);

  const fireVaultVfx = useCallback((el: HTMLElement | null, tier: 'routine' | 'ceremony', color: string) => {
    const rect = el?.getBoundingClientRect() ?? stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    window.dispatchEvent(
      new CustomEvent('vossan:mecha-vfx', {
        detail: {
          x: rect.left + rect.width * 0.5,
          y: rect.top + rect.height * 0.5,
          color,
          tier,
        },
      }),
    );
  }, []);

  const handleToggleMonolith = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    playInterfaceSound(nextOpen ? 'burst' : 'toggle');
    fireVaultVfx(e.currentTarget, nextOpen ? 'ceremony' : 'routine', isDark ? '#38BDF8' : '#0F52E8');
  };

  const handleSelectChannel = (ch: VaultChannel, e: React.MouseEvent<HTMLButtonElement>) => {
    const wasClosed = !isOpen;
    setActiveId(ch.id);
    setIsOpen(true);
    playInterfaceSound(wasClosed ? 'burst' : 'confirm');
    fireVaultVfx(e.currentTarget, wasClosed ? 'ceremony' : 'routine', isDark ? ch.accent : ch.accentLight);
  };

  return (
    <div
      ref={stageRef}
      data-testid="welcome-command-core"
      data-vault-open={isOpen ? 'true' : 'false'}
      className={`relative mx-auto w-full max-w-md lg:max-w-[540px] select-none transition-opacity duration-300 ${
        poweredOn ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Z-Plane 0: Open-Air Architectural Drafting Underlay (Zero Outer Card Box) */}
      <div className="relative w-full obs-monolith-stage">
        <svg
          aria-hidden="true"
          viewBox="0 0 460 420"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        >
          <line x1="28" y1="206" x2="420" y2="206" stroke="var(--obs-hairline)" strokeWidth="1" strokeDasharray="3 6" />
          <line x1="224" y1="24" x2="224" y2="388" stroke="var(--obs-hairline)" strokeWidth="1" strokeDasharray="3 6" />

          {[
            [24, 24],
            [24, 384],
            [426, 384],
          ].map(([cxPos, cyPos], idx) => (
            <g key={idx} stroke="var(--obs-rim-muted)" strokeWidth="1.2">
              <line x1={cxPos - 6} y1={cyPos} x2={cxPos + 6} y2={cyPos} />
              <line x1={cxPos} y1={cyPos - 6} x2={cxPos} y2={cyPos + 6} />
            </g>
          ))}

          <g>
            <line x1="444" y1="36" x2="444" y2="324" stroke="var(--obs-hairline)" strokeWidth="1" />
            {VERNIER_MARKS.map((m, idx) => (
              <line
                key={idx}
                x1={m.major ? '434' : '439'}
                y1={m.y}
                x2="444"
                y2={m.y}
                stroke={m.major ? 'var(--obs-accent)' : 'var(--obs-rim-muted)'}
                strokeOpacity={m.major ? '0.78' : '0.45'}
                strokeWidth={m.major ? '1.3' : '0.9'}
              />
            ))}
          </g>
        </svg>

        {/* Z-Plane 1: Interactive Unboxed 3D Faceted Splitting Cut-Obsidian Monolith */}
        <button
          type="button"
          data-testid="armor-vault-trigger"
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Seal 3D obsidian monolith' : 'Unlock 3D obsidian monolith'}
          onClick={handleToggleMonolith}
          className="relative z-10 block h-full w-full cursor-pointer bg-transparent focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
        >
          <canvas
            ref={canvasRef}
            data-testid="monolith-canvas"
            aria-hidden="true"
            className="pointer-events-none block h-full w-full"
          />
        </button>

        {/* Z-Plane 2A: Floating Upper-Right Optical Telemetry Callout */}
        <div
          data-testid="armor-vault-readout"
          className="pointer-events-none absolute top-2 right-2 sm:top-4 sm:right-6 z-20 flex flex-col items-end text-right"
        >
          <span className="obs-stack-tight inline-flex items-center font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: isOpen ? (isDark ? activeChannel.accent : activeChannel.accentLight) : 'var(--obs-cobalt)',
                boxShadow: `0 0 8px ${isOpen ? (isDark ? activeChannel.accent : activeChannel.accentLight) : 'var(--obs-cobalt)'}`,
              }}
            />
            <span>{isOpen ? `${activeChannel.label} · UNLOCKED` : 'MONOLITH · STANDBY'}</span>
          </span>
          <span className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none">
            {activeChannel.value}
          </span>
          <span className="mt-1 font-mono text-[11px] font-semibold text-[var(--obs-ink-secondary)]">
            {isOpen ? activeChannel.subtitle : 'CLICK TO UNLOCK'}
          </span>
          {isOpen && (
            <span className="font-mono text-[10px] text-[var(--obs-ink-muted)]">
              {activeChannel.detail}
            </span>
          )}
        </div>

      </div>

      {/* Dedicated Horizontal Telemetry Blade Dock Beneath Monolith (Zero Overlap!) */}
      <div className="obs-stack-tight relative z-30 mt-4 grid grid-cols-3 w-full">
          {CHANNELS.map((ch) => {
            const locked = isOpen && activeId === ch.id;
            const indicatorColor = locked ? '#F4FAFF' : isDark ? ch.accent : ch.accentLight;
            return (
              <button
                key={ch.id}
                type="button"
                data-testid={`core-satellite-${ch.id}`}
                data-locked={locked ? 'true' : 'false'}
                data-active={locked ? 'true' : 'false'}
                aria-pressed={locked}
                onClick={(e) => handleSelectChannel(ch, e)}
                className="obs-blade-wrap text-left cursor-pointer"
              >
                <span className="obs-blade-bevel obs-pointer-reactive">
                  <span className="obs-blade-face p-3">
                    <span className="obs-stack-micro flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold tracking-[0.14em] uppercase">
                        {ch.label}
                      </span>
                      <span
                        aria-hidden="true"
                        data-testid={`core-switch-led-${ch.id}`}
                        className="h-2 w-2 shrink-0"
                        style={{
                          backgroundColor: indicatorColor,
                          boxShadow: locked ? '0 0 8px #F4FAFF' : `0 0 6px ${indicatorColor}`,
                        }}
                      />
                    </span>
                    <span className="block mt-2 font-display text-sm sm:text-base font-extrabold tabular-nums leading-none">
                      {ch.value}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
      </div>
    </div>
  );
};

export default CommandCore;
