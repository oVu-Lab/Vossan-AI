import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, Flame, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';
import { DEMO_HABITS, DEMO_HEATMAP, type DemoHabitItem } from './demoData';

export type ConsoleTabId = 'planner' | 'focus' | 'habits';

interface ConsoleTask {
  id: string;
  title: string;
  block: string;
  slot: string;
  loadPct: number;
  done: boolean;
}

const CONSOLE_TABS: readonly { id: ConsoleTabId; code: string; label: string }[] = [
  { id: 'planner', code: '01', label: 'Planner' },
  { id: 'focus', code: '02', label: 'Focus' },
  { id: 'habits', code: '03', label: 'Habits' },
];

const INITIAL_TASKS: readonly ConsoleTask[] = [
  { id: 't1', title: 'Draft Q1 learning roadmap', block: '25m', slot: '09:00', loadPct: 78, done: false },
  { id: 't2', title: 'Review architecture RFC notes', block: '25m', slot: '11:30', loadPct: 68, done: false },
  { id: 't3', title: 'Evening shutdown checklist', block: '15m', slot: '17:00', loadPct: 44, done: true },
];

/** Deterministic 6-day prior cadence per habit (7th bar reflects live `done` state). */
const HABIT_SPARK_HISTORY: Record<string, readonly number[]> = {
  stretch: [1, 1, 1, 1, 1, 1],
  read: [1, 1, 0, 1, 1, 1],
  hydrate: [1, 1, 1, 1, 0, 1],
  run: [0, 1, 0, 0, 1, 1],
  journal: [1, 0, 1, 1, 1, 1],
};

const BASE_TOTAL_XP = 12 * 100 + 68; // Starts LV 12 · WAYFINDER at 68%

const LEVEL_RANKS: Record<number, string> = {
  12: 'WAYFINDER',
  13: 'VANGUARD',
  14: 'ARCHITECT',
  15: 'SENTINEL',
  16: 'APEX',
};

function getRankForLevel(level: number): string {
  return LEVEL_RANKS[level] ?? 'OVERDRIVE';
}

/* ========================================================================== */
/* Unified 3D Cut-Obsidian Perspective + Blinn-Phong Studio Lighting Engine   */
/* Shared across Planner Prisms, Focus Armor Jaws, and Habits Crystal Matrix  */
/* ========================================================================== */

type Vec3 = [number, number, number];
type Rgb = readonly [number, number, number];

interface Face3D {
  verts: readonly number[];
  kind: 'top' | 'bevel' | 'side' | 'core' | 'rail';
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function easeOutExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3.2);
}

function rotatePoint(p: Vec3, rx: number, ry: number): Vec3 {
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

function projectPoint(p: Vec3, cx: number, cy: number, focal: number, camZ: number): [number, number, number] {
  const dz = Math.max(60, camZ - p[2]);
  const s = focal / dz;
  return [cx + p[0] * s, cy + p[1] * s, p[2]];
}

const STUDIO_KEY_LIGHT: Vec3 = norm3([-0.58, -0.72, 0.68]);
const STUDIO_RIM_LIGHT: Vec3 = norm3([0.66, 0.24, 0.62]);
const STUDIO_VIEW_DIR: Vec3 = [0, 0, 1];
const STUDIO_HALF_KEY: Vec3 = norm3([
  STUDIO_KEY_LIGHT[0] + STUDIO_VIEW_DIR[0],
  STUDIO_KEY_LIGHT[1] + STUDIO_VIEW_DIR[1],
  STUDIO_KEY_LIGHT[2] + STUDIO_VIEW_DIR[2],
]);

/** Outward-normal winding normalizer (matches CommandCore 3D engine). */
function normalizeOutward(verts: readonly Vec3[], faces: readonly Face3D[]): readonly Face3D[] {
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
function buildBeveledPrism(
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

function shadeObsidianFace(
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

interface DrawablePoly {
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

function drawPlannerPrismScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tasks: readonly ConsoleTask[],
  progressArr: readonly number[],
  sweepArr: readonly number[],
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  // Negative rx looks cleanly DOWN from above onto the beveled top caps & plinth
  const rx = -0.38;
  const ry = -0.48;
  const focal = Math.min(w, h) * 2.35;
  const camZ = 420;
  const cx = w * 0.48;
  const cy = h * 0.62;
  const baseY = 48;

  // Engraved perspective floor plinth grid
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(15, 82, 232, 0.16)';
  ctx.lineWidth = 0.8;
  const gridHalfX = 114;
  const gridHalfZ = 60;
  for (let gx = -gridHalfX; gx <= gridHalfX; gx += 28.5) {
    const a = projectPoint(rotatePoint([gx, baseY + 1.5, -gridHalfZ], rx, ry), cx, cy, focal, camZ);
    const b = projectPoint(rotatePoint([gx, baseY + 1.5, gridHalfZ], rx, ry), cx, cy, focal, camZ);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  for (let gz = -gridHalfZ; gz <= gridHalfZ; gz += 30) {
    const a = projectPoint(rotatePoint([-gridHalfX, baseY + 1.5, gz], rx, ry), cx, cy, focal, camZ);
    const b = projectPoint(rotatePoint([gridHalfX, baseY + 1.5, gz], rx, ry), cx, cy, focal, camZ);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  ctx.restore();

  const visibleCount = Math.min(tasks.length, 5);
  const spacingX = visibleCount <= 3 ? 64 : 48;
  const startX = -((visibleCount - 1) * spacingX) / 2;
  const accent: Rgb = isDark ? [56, 189, 248] : [15, 82, 232];

  // Build prism descriptors and sort objects back-to-front for artifact-free occlusion
  const items = Array.from({ length: visibleCount }, (_, i) => {
    const task = tasks[i];
    const p = Math.max(0, Math.min(1, progressArr[i] ?? (task.done ? 1 : 0)));
    const sw = Math.max(0, Math.min(1, sweepArr[i] ?? 0));
    const px = startX + i * spacingX;
    const pz = (i - (visibleCount - 1) * 0.5) * 20;
    const baseH = 38 + (task.loadPct / 100) * 18;
    const height = baseH + p * 68;
    const halfW = visibleCount <= 3 ? 20 : 16;
    const halfD = 18;
    const rotBase = rotatePoint([px, baseY, pz], rx, ry);
    return { i, px, pz, height, halfW, halfD, p, sw, depthZ: rotBase[2] };
  }).sort((a, b) => a.depthZ - b.depthZ);

  let leaderTarget: { x: number; y: number; lit: boolean; score: number } | null = null;

  for (const item of items) {
    const { px, pz, height, halfW, halfD, p, sw } = item;

    // Grounded contact shadow & cobalt floor reflection under each prism
    const shPts = [
      [-halfW - 5, baseY + 1.5, -halfD - 5],
      [halfW + 7, baseY + 1.5, -halfD - 4],
      [halfW + 7, baseY + 1.5, halfD + 6],
      [-halfW - 5, baseY + 1.5, halfD + 6],
    ].map((o) => projectPoint(rotatePoint([px + o[0], o[1], pz + o[2]], rx, ry), cx, cy, focal, camZ));

    ctx.save();
    ctx.beginPath();
    shPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
    ctx.closePath();
    ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.62)' : 'rgba(6, 8, 13, 0.22)';
    ctx.fill();
    if (p > 0.05) {
      ctx.fillStyle = isDark
        ? `rgba(29, 107, 255, ${(0.28 * p).toFixed(2)})`
        : `rgba(15, 82, 232, ${(0.20 * p).toFixed(2)})`;
      ctx.fill();
    }
    ctx.restore();

    const { verts, faces } = buildBeveledPrism(px, pz, halfW, halfD, baseY, height, 3.8);
    const rotVerts = verts.map((v) => rotatePoint(v, rx, ry));
    const projVerts = rotVerts.map((v) => projectPoint(v, cx, cy, focal, camZ));

    const crownPt = projectPoint(rotatePoint([px, baseY - height, pz], rx, ry), cx, cy, focal, camZ);
    const score = (p > 0.35 ? 1000 : 0) + height;
    if (!leaderTarget || score > leaderTarget.score) {
      leaderTarget = { x: crownPt[0], y: crownPt[1], lit: p > 0.35, score };
    }

    const polys: DrawablePoly[] = [];
    for (const face of faces) {
      const rv0 = rotVerts[face.verts[0]];
      const rv1 = rotVerts[face.verts[1]];
      const rv2 = rotVerts[face.verts[2]];
      const N = norm3(cross3(sub3(rv1, rv0), sub3(rv2, rv0)));
      if (N[2] < -0.04) continue;
      let avgZ = 0;
      const pts: [number, number][] = [];
      for (const idx of face.verts) {
        avgZ += rotVerts[idx][2];
        pts.push([projVerts[idx][0], projVerts[idx][1]]);
      }
      avgZ /= face.verts.length;
      const shaded = shadeObsidianFace(N, face.kind, isDark, p * 0.72 + sw * 0.28, accent);
      polys.push({ pts, z: avgZ, kind: face.kind, ...shaded });
    }

    polys.sort((a, b) => {
      if (a.kind === 'top' && b.kind !== 'top') return 1;
      if (b.kind === 'top' && a.kind !== 'top') return -1;
      return a.z - b.z;
    });

    for (const poly of polys) {
      ctx.beginPath();
      poly.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
      ctx.closePath();
      ctx.fillStyle = poly.fill;
      ctx.fill();
      ctx.strokeStyle = poly.stroke;
      ctx.lineWidth = poly.lineWidth;
      ctx.stroke();
    }

    // Internal Electric-Cobalt -> Ice-White refraction core stripe along front-left vertical seam
    if (p > 0.03) {
      const topSeam = rotatePoint([px - halfW + 2.5, baseY - height + 7, pz + halfD + 0.6], rx, ry);
      const botSeam = rotatePoint([px - halfW + 2.5, baseY - 5, pz + halfD + 0.6], rx, ry);
      const pa = projectPoint(topSeam, cx, cy, focal, camZ);
      const pb = projectPoint(botSeam, cx, cy, focal, camZ);
      ctx.save();
      const grad = ctx.createLinearGradient(pa[0], pa[1], pb[0], pb[1]);
      grad.addColorStop(0, '#F4FAFF');
      grad.addColorStop(0.38, '#38BDF8');
      grad.addColorStop(1, isDark ? '#1D6BFF' : '#0F52E8');

      ctx.strokeStyle = isDark
        ? `rgba(56, 189, 248, ${(0.48 * p).toFixed(2)})`
        : `rgba(15, 82, 232, ${(0.36 * p).toFixed(2)})`;
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();

      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();

      if (sw > 0.02) {
        const sy = pa[1] + (pb[1] - pa[1]) * (1 - sw);
        const sx = pa[0] + (pb[0] - pa[0]) * (1 - sw);
        ctx.fillStyle = '#F4FAFF';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2 * sw, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Dynamic 1px optical leader line locked onto the highest lit 3D prism crown
  if (leaderTarget) {
    const anchorX = w - 14;
    const anchorY = 14;
    const elbowX = Math.min(anchorX - 18, leaderTarget.x + 26);
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(15, 82, 232, 0.78)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leaderTarget.x, leaderTarget.y - 3);
    ctx.lineTo(elbowX, anchorY);
    ctx.lineTo(anchorX, anchorY);
    ctx.stroke();

    ctx.fillStyle = leaderTarget.lit ? (isDark ? '#F4FAFF' : '#0F52E8') : '#38BDF8';
    ctx.translate(leaderTarget.x, leaderTarget.y - 3);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }
}

/* ========================================================================== */
/* Tab 2 Canvas: Unified 3D Splitting Obsidian Armor Jaws + Chromatic Horizon */
/* ========================================================================== */

function drawFocus3DChamber(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  split: number, // 0 = standby (20.5% / 79.5%), 1 = overdrive open (9% / 91%)
  tSec: number,
  running: boolean,
  remainingRatio: number,
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const railTopY = 12;
  const railBotY = h - 12;
  const horizonH = 44;
  const horizonTopY = railBotY - horizonH - 4;
  const padX = 10;
  const innerFrac = 0.205 - split * 0.115;

  // 1. Subtle radial cobalt depth halo behind center clock during Overdrive
  if (split > 0.02) {
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.42, Math.max(w * 0.44, 150));
    glow.addColorStop(
      0,
      isDark
        ? `rgba(29, 107, 255, ${(0.24 * split).toFixed(3)})`
        : `rgba(15, 82, 232, ${(0.14 * split).toFixed(3)})`,
    );
    glow.addColorStop(
      0.52,
      isDark
        ? `rgba(56, 189, 248, ${(0.08 * split).toFixed(3)})`
        : `rgba(56, 189, 248, ${(0.05 * split).toFixed(3)})`,
    );
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Top & Bottom 3D-Lit CNC Guide Rails (mathematically flush with jaws: 0px gap!)
  const drawRail = (ry: number, isTop: boolean) => {
    const railH = 7;
    const y0 = ry - railH * 0.5;
    const grad = ctx.createLinearGradient(padX, y0, padX, y0 + railH);
    if (isDark) {
      grad.addColorStop(0, '#27364F');
      grad.addColorStop(0.35, '#0B0F17');
      grad.addColorStop(1, '#030407');
    } else {
      grad.addColorStop(0, '#334155');
      grad.addColorStop(0.45, '#0F172A');
      grad.addColorStop(1, '#06080D');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(padX, y0, w - padX * 2, railH);

    ctx.fillStyle = isDark ? 'rgba(244, 250, 255, 0.42)' : 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(padX, y0, w - padX * 2, 1);

    const step = 14;
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.36)' : 'rgba(56, 189, 248, 0.48)';
    ctx.lineWidth = 0.85;
    for (let x = padX + 12; x < w - padX - 12; x += step) {
      const major = Math.round((x - padX) / step) % 4 === 0;
      ctx.beginPath();
      ctx.moveTo(x, isTop ? y0 + railH : y0);
      ctx.lineTo(x, isTop ? y0 + railH - (major ? 5 : 3) : y0 + (major ? 5 : 3));
      ctx.stroke();
    }

    const ledColor = split > 0.35 ? '#FF5A1F' : '#38BDF8';
    ctx.fillStyle = ledColor;
    ctx.fillRect(padX + 2, y0 + 2, 7, 3);
    ctx.fillRect(w - padX - 9, y0 + 2, 7, 3);
  };
  drawRail(railTopY, true);
  drawRail(railBotY, false);

  // 3. Lower 44px Chromatic-Split Caustic Horizon clamped cleanly INSIDE the jaw aperture
  const horPadX = Math.max(20, w * innerFrac + 8);
  const span = Math.max(80, w - horPadX * 2);
  const midY = horizonTopY + horizonH * 0.44;
  const tickCount = 28;
  for (let i = 0; i <= tickCount; i += 1) {
    const frac = i / tickCount;
    const x = horPadX + frac * span;
    const major = i % 7 === 0;
    const lit = frac <= remainingRatio;
    ctx.strokeStyle = lit
      ? isDark
        ? 'rgba(56, 189, 248, 0.78)'
        : 'rgba(15, 82, 232, 0.78)'
      : isDark
        ? 'rgba(244, 250, 255, 0.14)'
        : 'rgba(6, 8, 13, 0.18)';
    ctx.lineWidth = major ? 1.25 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x, horizonTopY + horizonH - 2);
    ctx.lineTo(x, horizonTopY + horizonH - (major ? 9 : 5));
    ctx.stroke();
  }

  ctx.strokeStyle = isDark ? 'rgba(244, 250, 255, 0.14)' : 'rgba(6, 8, 13, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(horPadX, midY);
  ctx.lineTo(horPadX + span, midY);
  ctx.stroke();

  const activeSpan = span * Math.max(0.02, Math.min(1, remainingRatio));
  const steps = 68;
  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';
  const hGrad = ctx.createLinearGradient(horPadX, midY, horPadX + activeSpan, midY);
  hGrad.addColorStop(0, isDark ? '#1D6BFF' : '#0F52E8');
  hGrad.addColorStop(0.65, isDark ? '#38BDF8' : '#0284C7');
  hGrad.addColorStop(1, isDark ? '#F4FAFF' : '#06080D');

  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const x = horPadX + frac * activeSpan;
    const env = Math.sin(frac * Math.PI);
    const wave = running
      ? (Math.cos(frac * 24 + tSec * 9.2) * 4.0 + Math.sin(frac * 43 - tSec * 13.0) * 1.8) * env
      : Math.cos(frac * 14) * 1.1 * env;
    const y = midY + 2 + wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.54)' : 'rgba(2, 132, 199, 0.38)';
  ctx.lineWidth = running ? 1.6 : 1.0;
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const x = horPadX + frac * activeSpan;
    const env = Math.sin(frac * Math.PI);
    const wave = running
      ? (Math.sin(frac * 18 - tSec * 7.8) * 5.6 + Math.sin(frac * 37 + tSec * 11.4) * 2.2) * env
      : Math.sin(frac * 10) * 1.2 * env;
    const y = midY + wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? 'rgba(29, 107, 255, 0.54)' : 'rgba(15, 82, 232, 0.28)';
  ctx.lineWidth = running ? 7.0 : 3.4;
  ctx.stroke();
  ctx.strokeStyle = hGrad;
  ctx.lineWidth = running ? 2.1 : 1.4;
  ctx.stroke();

  const tipX = horPadX + activeSpan;
  ctx.fillStyle = running ? '#FF5A1F' : isDark ? '#F4FAFF' : '#0F52E8';
  ctx.fillRect(tipX - 1.5, midY - 6, 3, 12);
  ctx.restore();

  // 4. Left & Right True 3D Faceted Obsidian Armor Jaws riding flush on top/bottom CNC rails
  const jawTopY = railTopY + 3.5;
  const jawBotY = railBotY - 3.5;
  const jawH = jawBotY - jawTopY;

  const drawArmorJaw = (side: -1 | 1) => {
    const innerX = side === -1 ? w * innerFrac : w * (1 - innerFrac);
    const jawW = Math.min(54, Math.max(30, w * 0.105));
    const outerX = innerX + side * jawW;
    const bevelX = innerX + side * 12;
    const chamY = Math.min(24, jawH * 0.13);

    const shoeX = side === -1 ? outerX + 2 : innerX + 6;
    const shoeW = Math.max(18, jawW - 10);
    ctx.fillStyle = split > 0.35 ? '#38BDF8' : '#1D6BFF';
    ctx.fillRect(shoeX, railTopY - 2, shoeW, 5.5);
    ctx.fillRect(shoeX, railBotY - 3.5, shoeW, 5.5);

    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(6, 8, 13, 0.20)';
    ctx.beginPath();
    ctx.moveTo(outerX, jawTopY + 4);
    ctx.lineTo(bevelX - side * 5, jawTopY + 4);
    ctx.lineTo(innerX - side * 7, jawTopY + chamY + 4);
    ctx.lineTo(innerX - side * 7, jawBotY - chamY + 4);
    ctx.lineTo(bevelX - side * 5, jawBotY + 4);
    ctx.lineTo(outerX, jawBotY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const bodyGrad = ctx.createLinearGradient(outerX, jawTopY, innerX, jawBotY);
    if (isDark) {
      bodyGrad.addColorStop(0, '#182234');
      bodyGrad.addColorStop(0.42, '#0A0E16');
      bodyGrad.addColorStop(1, '#030407');
    } else {
      bodyGrad.addColorStop(0, '#1E293B');
      bodyGrad.addColorStop(0.48, '#0B101A');
      bodyGrad.addColorStop(1, '#05070C');
    }

    ctx.beginPath();
    ctx.moveTo(outerX, jawTopY);
    ctx.lineTo(bevelX, jawTopY);
    ctx.lineTo(innerX, jawTopY + chamY);
    ctx.lineTo(innerX, jawBotY - chamY);
    ctx.lineTo(bevelX, jawBotY);
    ctx.lineTo(outerX, jawBotY);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    const facetGrad = ctx.createLinearGradient(bevelX, jawTopY, innerX, jawBotY);
    facetGrad.addColorStop(0, 'rgba(244, 250, 255, 0.42)');
    facetGrad.addColorStop(0.32, 'rgba(56, 189, 248, 0.26)');
    facetGrad.addColorStop(0.7, 'rgba(29, 107, 255, 0.14)');
    facetGrad.addColorStop(1, 'rgba(3, 4, 7, 0.55)');

    ctx.beginPath();
    ctx.moveTo(bevelX, jawTopY);
    ctx.lineTo(innerX, jawTopY + chamY);
    ctx.lineTo(innerX, jawBotY - chamY);
    ctx.lineTo(bevelX, jawBotY);
    ctx.lineTo(bevelX + side * 4, jawBotY - chamY * 0.7);
    ctx.lineTo(bevelX + side * 4, jawTopY + chamY * 0.7);
    ctx.closePath();
    ctx.fillStyle = facetGrad;
    ctx.fill();

    const rimGrad = ctx.createLinearGradient(0, jawTopY, 0, jawBotY);
    rimGrad.addColorStop(0, '#F4FAFF');
    rimGrad.addColorStop(0.45, '#38BDF8');
    rimGrad.addColorStop(1, 'rgba(29, 107, 255, 0.52)');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(outerX, jawTopY);
    ctx.lineTo(bevelX, jawTopY);
    ctx.lineTo(innerX, jawTopY + chamY);
    ctx.lineTo(innerX, jawBotY - chamY);
    ctx.lineTo(bevelX, jawBotY);
    ctx.lineTo(outerX, jawBotY);
    ctx.stroke();

    const ventX = side === -1 ? outerX + 6 : innerX + 14;
    const ventW = Math.max(8, jawW * 0.32);
    const ventYs = [jawTopY + jawH * 0.22, jawTopY + jawH * 0.28, jawTopY + jawH * 0.70, jawTopY + jawH * 0.76];
    for (const vy of ventYs) {
      ctx.fillStyle = '#020306';
      ctx.fillRect(ventX, vy, ventW, 3.5);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(ventX, vy + 3.5, ventW, 0.8);
    }

    const hydX = side === -1 ? innerX - 6.5 : innerX + 3.0;
    const hydY = jawTopY + jawH * 0.34;
    const hydH = jawH * 0.32;
    ctx.save();
    ctx.fillStyle = split > 0.35 ? '#FF5A1F' : '#1D6BFF';
    ctx.shadowColor = split > 0.35 ? 'rgba(255, 90, 31, 0.75)' : 'rgba(56, 189, 248, 0.65)';
    ctx.shadowBlur = 8;
    ctx.fillRect(hydX, hydY, 3.5, hydH);
    ctx.restore();
  };

  drawArmorJaw(-1);
  drawArmorJaw(1);
}

/* ========================================================================== */
/* Tab 3 Canvas: 35-Pillar True 3D Extruded Cut-Obsidian Crystal Matrix       */
/* ========================================================================== */

const HEAT_HEIGHTS = [5, 11, 19, 29, 41] as const;

function drawHabitsCrystalMatrix(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  todayHeight: number,
  todayHeatFloat: number,
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const cols = 7;
  const rows = 5;
  // Negative rx looks cleanly DOWN from above onto the 35 extruded obsidian crystal towers
  const rx = -0.52;
  const ry = -0.56;
  const focal = Math.min(w, h) * 2.75;
  const camZ = 395;
  const cx = w * 0.50;
  const cy = h * 0.52;
  const baseY = 26;
  const stepX = 24;
  const stepZ = 24;
  const halfW = 8.4;
  const halfD = 8.4;

  // Engraved perspective architectural grid plane beneath the 35 crystal towers
  ctx.save();
  const minX = -((cols - 1) * stepX) / 2 - 15;
  const maxX = ((cols - 1) * stepX) / 2 + 15;
  const minZ = -((rows - 1) * stepZ) / 2 - 15;
  const maxZ = ((rows - 1) * stepZ) / 2 + 15;
  const plateCorners = [
    [minX, baseY + 1.5, minZ],
    [maxX, baseY + 1.5, minZ],
    [maxX, baseY + 1.5, maxZ],
    [minX, baseY + 1.5, maxZ],
  ].map((p) => projectPoint(rotatePoint(p as Vec3, rx, ry), cx, cy, focal, camZ));

  ctx.beginPath();
  plateCorners.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
  ctx.closePath();
  ctx.fillStyle = isDark ? 'rgba(4, 6, 11, 0.78)' : 'rgba(15, 23, 42, 0.08)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(15, 82, 232, 0.30)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Per-pillar back-to-front sorting guarantees 100% artifact-free occlusion across all 35 towers
  const pillars: {
    px: number;
    pz: number;
    height: number;
    energy: number;
    isToday: boolean;
    depthZ: number;
  }[] = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const isToday = idx === DEMO_HEATMAP.length - 1;
      const heat = isToday ? todayHeatFloat : DEMO_HEATMAP[idx];
      const height = isToday ? todayHeight : HEAT_HEIGHTS[Math.min(4, Math.max(0, Math.round(heat)))];
      const energy = Math.max(0, Math.min(1, heat / 4));
      const px = (c - (cols - 1) * 0.5) * stepX;
      const pz = (r - (rows - 1) * 0.5) * stepZ;
      const rotBase = rotatePoint([px, baseY, pz], rx, ry);
      pillars.push({ px, pz, height, energy, isToday, depthZ: rotBase[2] });
    }
  }
  pillars.sort((a, b) => a.depthZ - b.depthZ);

  let todayCrown: [number, number] | null = null;

  for (const pil of pillars) {
    const { px, pz, height, energy, isToday } = pil;
    const { verts, faces } = buildBeveledPrism(px, pz, halfW, halfD, baseY, height, 2.2);
    const rotVerts = verts.map((v) => rotatePoint(v, rx, ry));
    const projVerts = rotVerts.map((v) => projectPoint(v, cx, cy, focal, camZ));

    const accent: Rgb =
      energy > 0.78
        ? isDark
          ? [176, 236, 255]
          : [15, 82, 232]
        : energy > 0.45
          ? isDark
            ? [56, 189, 248]
            : [29, 107, 255]
          : isDark
            ? [29, 107, 255]
            : [37, 99, 235];

    if (isToday) {
      const crown = projectPoint(rotatePoint([px, baseY - height, pz], rx, ry), cx, cy, focal, camZ);
      todayCrown = [crown[0], crown[1]];
    }

    const polys: DrawablePoly[] = [];
    for (const face of faces) {
      const rv0 = rotVerts[face.verts[0]];
      const rv1 = rotVerts[face.verts[1]];
      const rv2 = rotVerts[face.verts[2]];
      const N = norm3(cross3(sub3(rv1, rv0), sub3(rv2, rv0)));
      if (N[2] < -0.04) continue;
      let avgZ = 0;
      const pts: [number, number][] = [];
      for (const vi of face.verts) {
        avgZ += rotVerts[vi][2];
        pts.push([projVerts[vi][0], projVerts[vi][1]]);
      }
      avgZ /= face.verts.length;
      const shaded = shadeObsidianFace(N, face.kind, isDark, energy * (isToday ? 1.15 : 0.90), accent);
      polys.push({ pts, z: avgZ, kind: face.kind, ...shaded });
    }

    polys.sort((a, b) => {
      if (a.kind === 'top' && b.kind !== 'top') return 1;
      if (b.kind === 'top' && a.kind !== 'top') return -1;
      return a.z - b.z;
    });

    for (const poly of polys) {
      ctx.beginPath();
      poly.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
      ctx.closePath();
      ctx.fillStyle = poly.fill;
      ctx.fill();
      ctx.strokeStyle = poly.stroke;
      ctx.lineWidth = poly.lineWidth;
      ctx.stroke();
    }
  }

  // Cold-white optical crown reticle + vertical beacon on TODAY tower
  if (todayCrown) {
    const [tx, ty] = todayCrown;
    ctx.save();
    ctx.strokeStyle = isDark ? '#F4FAFF' : '#0F52E8';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 4);
    ctx.lineTo(tx, Math.max(12, ty - 24));
    ctx.stroke();

    ctx.translate(tx, ty - 4);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = isDark ? '#F4FAFF' : '#0F52E8';
    ctx.fillRect(-3.5, -3.5, 7, 7);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1;
    ctx.strokeRect(-6.5, -6.5, 13, 13);
    ctx.restore();
  }
}

/* ========================================================================== */
/* Main Interactive Live Demo Component                                       */
/* ========================================================================== */

export const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const xpTargetRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<ConsoleTabId, HTMLButtonElement | null>>({
    planner: null,
    focus: null,
    habits: null,
  });
  const addInputRef = useRef<HTMLInputElement>(null);
  const plannerCanvasRef = useRef<HTMLCanvasElement>(null);
  const focusCanvasRef = useRef<HTMLCanvasElement>(null);
  const habitsCanvasRef = useRef<HTMLCanvasElement>(null);

  const [activeTab, setActiveTab] = useState<ConsoleTabId>('planner');
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [interacted, setInteracted] = useState(false);

  // Monotonic XP progression (no infinite XP farming on toggle/untoggle)
  const totalXpRef = useRef(BASE_TOTAL_XP);
  const awardedItemXpRef = useRef<Map<string, number>>(new Map());
  const [level, setLevel] = useState(12);
  const [xpPct, setXpPct] = useState(68);
  const [trailPct, setTrailPct] = useState(68);
  const [wrapping, setWrapping] = useState(false);
  const xpTimersRef = useRef<Set<number>>(new Set());

  // Planner state
  const [tasks, setTasks] = useState<ConsoleTask[]>(() => INITIAL_TASKS.map((t) => ({ ...t })));
  const [addingTask, setAddingTask] = useState(false);
  const [draftTask, setDraftTask] = useState('');
  const prismProgressRef = useRef<number[]>(INITIAL_TASKS.map((t) => (t.done ? 1 : 0)));
  const prismSweepRef = useRef<number[]>(INITIAL_TASKS.map(() => 0));

  // Focus state
  const [focusTaskTitle, setFocusTaskTitle] = useState('Draft Q1 learning roadmap');
  const [focusPresetMin, setFocusPresetMin] = useState<25 | 50>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const focusEndAtRef = useRef<number | null>(null);
  const focusSplitRef = useRef<number>(0);
  const [focusTodayMin, setFocusTodayMin] = useState(110);
  const [focusSessions, setFocusSessions] = useState(3);
  const [focusJustCompleted, setFocusJustCompleted] = useState(false);

  // Habits state
  const [habits, setHabits] = useState<DemoHabitItem[]>(() => DEMO_HABITS.map((h) => ({ ...h })));
  const initialDoneHabits = DEMO_HABITS.filter((h) => h.done).length;
  const initialTodayHeat = Math.min(4, Math.max(0, initialDoneHabits - 1));
  const todayHeightRef = useRef<number>(HEAT_HEIGHTS[initialTodayHeat]);
  const todayHeatRef = useRef<number>(initialTodayHeat);

  useEffect(() => {
    return () => {
      for (const t of xpTimersRef.current) window.clearTimeout(t);
      xpTimersRef.current.clear();
    };
  }, []);

  const scheduleXpTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      xpTimersRef.current.delete(id);
      fn();
    }, ms);
    xpTimersRef.current.add(id);
  }, []);

  const applyXpDelta = useCallback(
    (delta: number, originEl: HTMLElement | null, forceCeremony = false, color = '#38BDF8') => {
      setInteracted(true);
      const prevTotal = totalXpRef.current;
      const nextTotal = Math.max(BASE_TOTAL_XP, prevTotal + delta);
      totalXpRef.current = nextTotal;

      const prevLvl = Math.floor(prevTotal / 100);
      const nextLvl = Math.floor(nextTotal / 100);
      const nextPct = nextTotal % 100;

      if (delta < 0) {
        for (const t of xpTimersRef.current) window.clearTimeout(t);
        xpTimersRef.current.clear();
        setWrapping(false);
        setLevel(nextLvl);
        setXpPct(nextPct);
        setTrailPct(nextPct);
        playInterfaceSound('toggle');
        return;
      }

      const rect = originEl?.getBoundingClientRect() ?? xpTargetRef.current?.getBoundingClientRect();
      const ox = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
      const oy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;

      if (nextLvl > prevLvl) {
        setTrailPct(100);
        setXpPct(100);
        playInterfaceSound('burst');
        emitMechaVfx({
          x: ox,
          y: oy,
          color: '#38BDF8',
          xpLabel: `LEVEL UP · LV ${nextLvl}`,
          tier: 'ceremony',
        });

        scheduleXpTimer(() => {
          setWrapping(true);
          setLevel(nextLvl);
          setXpPct(0);
          setTrailPct(0);
          scheduleXpTimer(() => {
            setWrapping(false);
            setTrailPct(nextPct);
            setXpPct(nextPct);
          }, 40);
        }, 260);
      } else {
        setTrailPct(nextPct);
        if (reducedMotion) {
          setXpPct(nextPct);
        } else {
          scheduleXpTimer(() => {
            setXpPct(nextPct);
          }, 120);
        }
        playInterfaceSound(forceCeremony ? 'burst' : 'confirm');
        emitMechaVfx({
          x: ox,
          y: oy,
          color,
          xpLabel: `+${delta} XP`,
          tier: forceCeremony ? 'ceremony' : 'routine',
        });
      }
    },
    [reducedMotion, scheduleXpTimer],
  );

  // Wall-clock focus countdown tick (zero drift; completion handled cleanly outside setState)
  useEffect(() => {
    if (!focusRunning) {
      focusEndAtRef.current = null;
      return;
    }
    if (focusEndAtRef.current === null) {
      focusEndAtRef.current = Date.now() + focusRemainingSec * 1000;
    }
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const endAt = focusEndAtRef.current;
      if (endAt === null) return;
      const remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setFocusRemainingSec(remaining);
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRunning]);

  // Deterministic 00:00 completion
  useEffect(() => {
    if (!focusRunning || focusRemainingSec > 0) return;
    focusEndAtRef.current = null;
    setFocusRunning(false);
    setFocusJustCompleted(true);
    setFocusTodayMin((prev) => prev + focusPresetMin);
    setFocusSessions((prev) => prev + 1);
    setFocusRemainingSec(focusPresetMin * 60);
    applyXpDelta(35, focusCanvasRef.current, true, '#38BDF8');
  }, [applyXpDelta, focusPresetMin, focusRemainingSec, focusRunning]);

  const doneTasks = useMemo(() => tasks.filter((t) => t.done).length, [tasks]);
  const taskRatioPct = Math.round((doneTasks / Math.max(1, tasks.length)) * 100);
  const nextArmedTask = useMemo(() => tasks.find((t) => !t.done) ?? tasks[0], [tasks]);

  const doneHabits = useMemo(() => habits.filter((h) => h.done).length, [habits]);
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));

  const totalFocusSec = focusPresetMin * 60;
  const remainingRatio = Math.max(0, Math.min(1, focusRemainingSec / totalFocusSec));

  // Tab 1: 3D Stepped Cut-Obsidian Prism Monolith Array (360ms transition -> 0fps idle)
  useEffect(() => {
    if (activeTab !== 'planner') return;
    const canvas = plannerCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetProg = tasks.map((t) => (t.done ? 1 : 0));
    const startProg = tasks.map((t, i) => {
      const prev = prismProgressRef.current[i];
      return typeof prev === 'number' ? prev : t.done ? 1 : 0;
    });
    const animating = startProg.some((v, i) => Math.abs(v - targetProg[i]) > 0.005);

    let rafId = 0;
    const t0 = performance.now();
    const dur = reducedMotion || !animating ? 0 : 360;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width || 320));
      const cssH = Math.max(168, Math.round(rect.height || 184));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = easeOutExpo(rawT);
      const curProg = targetProg.map((tp, i) => startProg[i] + (tp - startProg[i]) * e);
      const curSweep = targetProg.map((tp, i) => (tp > startProg[i] && rawT < 1 ? Math.sin(rawT * Math.PI) : 0));
      prismProgressRef.current = curProg;
      prismSweepRef.current = curSweep;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPlannerPrismScene(ctx, cssW, cssH, tasks, curProg, curSweep, isDark);
      ctx.restore();

      if (rawT < 1 && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    const onResize = () => {
      if (!rafId) renderFrame(performance.now());
    };
    const observer = new MutationObserver(() => {
      if (!rafId) renderFrame(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [activeTab, tasks, reducedMotion]);

  // Tab 2: Unified 3D Splitting Obsidian Armor Jaws + Chromatic Horizon (0fps idle when paused)
  useEffect(() => {
    if (activeTab !== 'focus') return;
    const canvas = focusCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const startSplit = focusSplitRef.current;
    const targetSplit = focusRunning ? 1 : 0;
    const startT = performance.now();
    const splitDur = reducedMotion ? 0 : 360;
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 480));
      const cssH = Math.max(236, Math.round(rect.height || 248));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = splitDur <= 0 ? 1 : Math.min(1, (now - startT) / splitDur);
      const curSplit = startSplit + (targetSplit - startSplit) * easeOutExpo(rawT);
      focusSplitRef.current = curSplit;

      const isDark = document.documentElement.classList.contains('dark');
      const tSec = reducedMotion ? 0.8 : (now - startT) / 1000;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFocus3DChamber(ctx, cssW, cssH, curSplit, tSec, focusRunning, remainingRatio, isDark);
      ctx.restore();

      const stillSplitting = Math.abs(curSplit - targetSplit) > 0.005;
      if ((stillSplitting || focusRunning) && !reducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    const onResize = () => {
      if (!rafId) renderFrame(performance.now());
    };
    const observer = new MutationObserver(() => {
      if (!rafId) renderFrame(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [activeTab, focusRunning, remainingRatio, reducedMotion]);

  // Tab 3: 35-Pillar True 3D Extruded Cut-Obsidian Crystal Matrix (340ms transition -> 0fps idle)
  useEffect(() => {
    if (activeTab !== 'habits') return;
    const canvas = habitsCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const startH = todayHeightRef.current;
    const targetH = HEAT_HEIGHTS[todayHeat];
    const startHeat = todayHeatRef.current;
    const targetHeat = todayHeat;
    const animating = Math.abs(startH - targetH) > 0.25;

    let rafId = 0;
    const t0 = performance.now();
    const dur = reducedMotion || !animating ? 0 : 340;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width || 320));
      const cssH = Math.max(196, Math.round(rect.height || 214));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = easeOutExpo(rawT);
      const curH = startH + (targetH - startH) * e;
      const curHeat = startHeat + (targetHeat - startHeat) * e;
      todayHeightRef.current = curH;
      todayHeatRef.current = curHeat;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHabitsCrystalMatrix(ctx, cssW, cssH, curH, curHeat, isDark);
      ctx.restore();

      if (rawT < 1 && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    const onResize = () => {
      if (!rafId) renderFrame(performance.now());
    };
    const observer = new MutationObserver(() => {
      if (!rafId) renderFrame(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [activeTab, todayHeat, reducedMotion]);

  useEffect(() => {
    if (addingTask) {
      addInputRef.current?.focus();
    }
  }, [addingTask]);

  const selectTab = (id: ConsoleTabId, focusEl = false) => {
    const curIdx = CONSOLE_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = CONSOLE_TABS.findIndex((t) => t.id === id);
    setTabDir(nextIdx >= curIdx ? 1 : -1);
    setActiveTab(id);
    playInterfaceSound('toggle');
    if (focusEl) tabRefs.current[id]?.focus();
  };

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const idx = CONSOLE_TABS.findIndex((t) => t.id === activeTab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % CONSOLE_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + CONSOLE_TABS.length) % CONSOLE_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = CONSOLE_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      selectTab(CONSOLE_TABS[next].id, true);
    }
  };

  const handleToggleTask = (taskId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const turningOn = !target.done;
    const nextTasks = tasks.map((t) => (t.id === taskId ? { ...t, done: turningOn } : t));
    setTasks(nextTasks);
    setInteracted(true);
    const key = `task:${taskId}`;
    if (turningOn) {
      const allCleared = nextTasks.every((t) => t.done);
      const delta = allCleared ? 25 : 15;
      awardedItemXpRef.current.set(key, delta);
      applyXpDelta(delta, e.currentTarget, allCleared, allCleared ? '#38BDF8' : '#00E599');
    } else {
      const prevAward = awardedItemXpRef.current.get(key) ?? 0;
      awardedItemXpRef.current.delete(key);
      if (prevAward > 0) {
        applyXpDelta(-prevAward, e.currentTarget);
      } else {
        playInterfaceSound('toggle');
      }
    }
  };

  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTask.trim();
    if (!trimmed) {
      setAddingTask(false);
      return;
    }
    setTasks((prev) => [
      { id: `t-${Date.now()}`, title: trimmed, block: '25m', slot: '19:00', loadPct: 64, done: false },
      ...prev,
    ]);
    prismProgressRef.current = [0, ...prismProgressRef.current];
    setDraftTask('');
    setAddingTask(false);
    setInteracted(true);
    playInterfaceSound('confirm');
  };

  const handleFocusHandoff = (task: ConsoleTask, e: React.MouseEvent<HTMLButtonElement>) => {
    setFocusTaskTitle(task.title);
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
    setFocusJustCompleted(false);
    setInteracted(true);
    selectTab('focus');
    const rect = e.currentTarget.getBoundingClientRect();
    emitMechaVfx({
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
      color: '#1D6BFF',
      tier: 'routine',
    });
  };

  const handleToggleFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    const starting = !focusRunning;
    setFocusJustCompleted(false);
    setFocusRunning(starting);
    setInteracted(true);
    playInterfaceSound(starting ? 'burst' : 'toggle');
    const rect = e.currentTarget.getBoundingClientRect();
    emitMechaVfx({
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
      color: starting ? '#38BDF8' : '#1D6BFF',
      tier: starting ? 'ceremony' : 'routine',
    });
  };

  const handleToggleHabit = (habitId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const turningOn = !target.done;
    const nextHabits = habits.map((h) =>
      h.id === habitId
        ? { ...h, done: turningOn, streak: turningOn ? h.streak + 1 : Math.max(0, h.streak - 1) }
        : h,
    );
    setHabits(nextHabits);
    setInteracted(true);
    const key = `habit:${habitId}`;
    if (turningOn) {
      const allDone = nextHabits.every((h) => h.done);
      const delta = allDone ? 25 : 15;
      awardedItemXpRef.current.set(key, delta);
      applyXpDelta(delta, e.currentTarget, allDone, allDone ? '#38BDF8' : '#00E599');
    } else {
      const prevAward = awardedItemXpRef.current.get(key) ?? 0;
      awardedItemXpRef.current.delete(key);
      if (prevAward > 0) {
        applyXpDelta(-prevAward, e.currentTarget);
      } else {
        playInterfaceSound('toggle');
      }
    }
  };

  const handleResetDemo = () => {
    for (const t of xpTimersRef.current) window.clearTimeout(t);
    xpTimersRef.current.clear();
    totalXpRef.current = BASE_TOTAL_XP;
    awardedItemXpRef.current.clear();
    setLevel(12);
    setXpPct(68);
    setTrailPct(68);
    setWrapping(false);
    setTasks(INITIAL_TASKS.map((t) => ({ ...t })));
    prismProgressRef.current = INITIAL_TASKS.map((t) => (t.done ? 1 : 0));
    setAddingTask(false);
    setDraftTask('');
    setFocusTaskTitle('Draft Q1 learning roadmap');
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
    focusSplitRef.current = 0;
    setFocusTodayMin(110);
    setFocusSessions(3);
    setFocusJustCompleted(false);
    setHabits(DEMO_HABITS.map((h) => ({ ...h })));
    setInteracted(false);
    playInterfaceSound('toggle');
  };

  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');

  return (
    <div className="relative mt-8 w-full">
      {/* Protruding Chamfered CNC Armored Header Fin (outside glass deck so backdrop-filter stays unblocked) */}
      <div className="flex items-end justify-between">
        <span aria-hidden="true" className="obs-shoulder-fin">
          <span className="obs-index-code">SYS.01</span>
          <span>LIVE COMMAND CONSOLE</span>
        </span>
        <span aria-hidden="true" className="hidden sm:inline-block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--obs-ink-muted)] pb-1.5">
          LOCAL ENGINE · 0 BYTES SENT
        </span>
      </div>

      <div
        data-testid="live-demo-deck"
        data-focus-engaged={focusRunning ? 'true' : 'false'}
        className="obs-demo-deck obs-pointer-reactive relative w-full flex flex-col"
      >

        {/* Integrated Flush Top Command Strip */}
        <div className="obs-group-pad sm:px-8 sm:py-5 border-b border-[var(--obs-hairline)] flex flex-wrap items-center justify-between">
          <div className="obs-stack-group flex flex-wrap items-center min-w-0">
            <span
              data-testid="demo-level-slab"
              className="obs-index-blade font-mono text-xs font-bold uppercase tracking-[0.14em]"
            >
              <span className="obs-index-code">LV {level}</span>
              <span aria-hidden="true" className="opacity-40">·</span>
              <span>{getRankForLevel(level)}</span>
            </span>

          {/* Precision 10px Recessed Optical XP Conduit with 10% Calibration Ticks */}
          <div
            ref={xpTargetRef}
            data-vfx-xp-target="true"
            className="obs-stack-tight flex items-center min-w-[200px] sm:min-w-[250px]"
          >
            <div className="obs-xp-conduit relative h-2.5 w-36 sm:w-48 overflow-hidden">
              {/* #FF5A1F -> #F4FAFF RPG ghost trail (diffPx === 0 at rest) */}
              <div
                data-testid="demo-xp-trail"
                className="obs-xp-trail absolute inset-y-0 left-0"
                style={{
                  width: `${trailPct}%`,
                  transition: wrapping || reducedMotion ? 'none' : 'width 160ms ease-out',
                }}
              />
              {/* Primary Cobalt -> Cryo-Blue -> Ice-White optical energy fill + leading razor flare */}
              <div
                data-testid="demo-xp-fill"
                className="absolute inset-y-0 left-0"
                style={{
                  width: `${xpPct}%`,
                  background: 'linear-gradient(90deg, #1D6BFF 0%, #2563EB 55%, #38BDF8 100%)',
                  transition: wrapping || reducedMotion ? 'none' : 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 inset-y-0 w-[2px] bg-[#7DD3FC] shadow-[0_0_6px_#38BDF8]"
                />
              </div>
              {/* Etched vertical 10% calibration ticks */}
              <span aria-hidden="true" className="obs-xp-ticks pointer-events-none absolute inset-0" />
            </div>
            <span
              data-testid="demo-xp-pct"
              className="font-mono text-xs font-bold tabular-nums text-[var(--obs-cryo)]"
            >
              {xpPct}%
            </span>
          </div>
        </div>

        <div className="obs-stack-group flex items-center">
          {/* Flush Open Typographic Channel Tabs */}
          <div
            role="tablist"
            aria-label="Interactive console views"
            onKeyDown={onTabKeyDown}
            className="obs-stack-tight inline-flex items-center"
          >
            {CONSOLE_TABS.map((t) => {
              const selected = t.id === activeTab;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  role="tab"
                  type="button"
                  id={`${baseId}-tab-${t.id}`}
                  data-testid={`demo-tab-${t.id}`}
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(t.id)}
                  className="obs-flush-tab obs-stack-micro relative inline-flex items-center min-h-[36px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors"
                >
                  {selected && (
                    <motion.span
                      layoutId="obs-demo-tab-indicator"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] bg-[var(--obs-cryo)] shadow-[0_0_8px_rgba(56,189,248,0.65)]"
                    />
                  )}
                  <span className="text-[10px] text-[var(--obs-accent)] opacity-85">{t.code}</span>
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {interacted && activeTab !== 'focus' && (
            <button
              type="button"
              data-testid="demo-reset-btn"
              onClick={handleResetDemo}
              className="obs-stack-micro inline-flex items-center min-h-[36px] px-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-cryo)] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Monolithic Z-1 Workspace Body with Overhanging Z-2 3D Instrument Pods */}
      <div className="p-6 sm:px-8 sm:py-7 flex flex-col gap-6">
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          className="relative min-h-[296px]"
        >
          <AnimatePresence initial={false} custom={tabDir}>
            <motion.div
              key={activeTab}
              initial={reducedMotion ? false : { opacity: 0, x: tabDir * 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: tabDir * -20, position: 'absolute', inset: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              {activeTab === 'planner' && (
                <div className="obs-stack-module grid lg:grid-cols-12 items-stretch">
                  {/* Left (7 cols): High-Craft Aerospace Chrono Runway */}
                  <div className="obs-stack-group lg:col-span-7 flex flex-col">
                    <div className="obs-stack-group flex items-center justify-between">
                      <div className="obs-stack-tight flex items-baseline">
                        <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Today&apos;s Plan</h3>
                        <span className="font-mono text-xs tabular-nums text-[var(--obs-ink-muted)]">
                          {doneTasks}/{tasks.length} done
                        </span>
                      </div>

                      {!addingTask && (
                        <button
                          type="button"
                          data-testid="demo-add-task-trigger"
                          onClick={() => setAddingTask(true)}
                          className="obs-stack-micro inline-flex items-center min-h-[36px] px-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Add task</span>
                        </button>
                      )}
                    </div>

                    {addingTask && (
                      <form
                        onSubmit={handleAddTaskSubmit}
                        className="obs-stack-tight pb-2 border-b-2 border-[var(--obs-cryo)] flex items-center"
                      >
                        <label htmlFor={`${baseId}-new-task`} className="sr-only">
                          New task title
                        </label>
                        <input
                          ref={addInputRef}
                          id={`${baseId}-new-task`}
                          data-testid="demo-add-task-input"
                          type="text"
                          value={draftTask}
                          onChange={(e) => setDraftTask(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setDraftTask('');
                              setAddingTask(false);
                            }
                          }}
                          onBlur={() => {
                            if (!draftTask.trim()) setAddingTask(false);
                          }}
                          placeholder="Write a task and press Enter…"
                          className="flex-1 min-h-[36px] bg-transparent px-1 text-sm text-[var(--obs-ink)] placeholder:text-[var(--obs-ink-muted)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="obs-cta-sm px-4 min-h-[36px] font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer"
                        >
                          <span>Add</span>
                        </button>
                      </form>
                    )}

                    <ul className="obs-runway-spine flex flex-col">
                      {tasks.map((task) => (
                        <li
                          key={task.id}
                          data-testid={`demo-task-row-${task.id}`}
                          data-done={task.done ? 'true' : 'false'}
                          className="obs-runway-row flex items-center justify-between gap-3 py-3 pl-7 pr-2"
                        >
                          {/* Diamond lock-on pip anchored on calibrated millimeter ruler */}
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute left-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 ${
                              task.done ? 'bg-[#00E599] shadow-[0_0_8px_rgba(0,229,153,0.65)]' : 'bg-[var(--obs-cobalt)]'
                            }`}
                          />

                          <button
                            type="button"
                            data-testid={`demo-task-${task.id}`}
                            aria-pressed={task.done}
                            onClick={(e) => handleToggleTask(task.id, e)}
                            className="obs-runway-inner flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                          >
                            <span className="hidden sm:inline-block w-11 shrink-0 font-mono text-[11px] tabular-nums text-[var(--obs-ink-muted)]">
                              {task.slot}
                            </span>

                            {/* Machined Recessed Beveled Obsidian Latch */}
                            <span
                              aria-hidden="true"
                              data-checked={task.done ? 'true' : 'false'}
                              className="obs-latch w-5 h-5 shrink-0 inline-flex items-center justify-center"
                            >
                              {task.done && <Check className="w-3.5 h-3.5 stroke-[2.8] text-[#F4FAFF]" />}
                            </span>

                            <span className="flex flex-col min-w-0 flex-1 gap-1.5">
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`text-sm sm:text-base font-medium truncate transition-colors ${
                                    task.done
                                      ? 'text-[var(--obs-ink-muted)] line-through decoration-[#00E599]/60'
                                      : 'text-[var(--obs-ink)]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <span className="font-mono text-xs text-[var(--obs-ink-muted)] shrink-0">
                                  {task.block}
                                </span>
                              </span>
                              {/* Sleek hairline duration-load micro-bar */}
                              <span aria-hidden="true" className="block h-[2px] w-full max-w-[160px] bg-[var(--obs-hairline)] overflow-hidden">
                                <span
                                  className="block h-full transition-all duration-300"
                                  style={{
                                    width: `${task.loadPct}%`,
                                    background: task.done ? 'var(--obs-emerald)' : 'var(--obs-cobalt)',
                                  }}
                                />
                              </span>
                            </span>
                          </button>

                          <button
                            type="button"
                            data-testid={`demo-task-focus-${task.id}`}
                            onClick={(e) => handleFocusHandoff(task, e)}
                            className="obs-runway-focus obs-stack-micro inline-flex items-center min-h-[32px] px-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-accent)] hover:bg-[var(--obs-cobalt)]/15 cursor-pointer shrink-0"
                          >
                            <span>Focus</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Right (5 cols): Overhanging Z-2 Sculptural Pod with Live 3D Stepped Obsidian Prisms */}
                  <aside
                    aria-label="Daily plan 3D prism telemetry"
                    className="obs-demo-pod obs-pointer-reactive relative lg:col-span-5 lg:-my-3 lg:-mr-3 p-5 flex flex-col justify-between gap-3"
                  >
                    <span aria-hidden="true" className="obs-reg-mark top-2 left-2.5">+</span>
                    <span aria-hidden="true" className="obs-reg-mark top-2 right-2.5">+</span>
                    <span aria-hidden="true" className="obs-reg-mark bottom-2 left-2.5">+</span>
                    <span aria-hidden="true" className="obs-reg-mark bottom-2 right-2.5">+</span>

                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
                        OBSIDIAN PRISM ARRAY
                      </span>
                      <span
                        data-testid="demo-planner-ratio"
                        className="font-mono text-xs font-bold tabular-nums text-[var(--obs-ink)]"
                      >
                        {doneTasks}/{tasks.length} · {taskRatioPct}% CLEAR
                      </span>
                    </div>

                    <div className="relative w-full h-[184px]">
                      <canvas
                        ref={plannerCanvasRef}
                        data-testid="planner-prism-canvas"
                        aria-label={`3D stepped obsidian prism array showing ${doneTasks} of ${tasks.length} tasks elevated`}
                        className="block w-full h-full"
                      />
                    </div>

                    <div className="obs-stack-micro pt-3 border-t border-[var(--obs-hairline)] flex flex-col">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                        ARMED FOCUS BLOCK
                      </span>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--obs-ink)] truncate">
                          {nextArmedTask?.title ?? focusTaskTitle}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[var(--obs-accent)] shrink-0">
                          {nextArmedTask?.block ?? '25m'} · READY
                        </span>
                      </div>
                    </div>
                  </aside>
                </div>
              )}

              {activeTab === 'focus' && (
                <div className="obs-stack-module grid lg:grid-cols-12 items-center">
                  {/* Left/Center (7 cols): Single Unified 3D Kinetic Aperture Canvas (Zero Stretched SVGs!) */}
                  <div
                    data-testid="focus-overdrive-chamber"
                    data-running={focusRunning ? 'true' : 'false'}
                    className="obs-focus-stage relative lg:col-span-7 flex flex-col items-center justify-center min-h-[252px]"
                  >
                    <canvas
                      ref={focusCanvasRef}
                      aria-hidden="true"
                      data-testid="focus-chamber-canvas"
                      className="pointer-events-none absolute inset-0 block w-full h-full"
                    />

                    {/* Centered Crisp Tabular Countdown — Guaranteed >= 16px clearance on 1440px AND 390px mobile */}
                    <div className="relative z-20 flex flex-col items-center justify-center pb-10 text-center">
                      <span
                        data-testid="demo-focus-readout"
                        className="font-mono text-4xl sm:text-6xl lg:text-7xl font-extrabold tabular-nums tracking-tighter text-[var(--obs-ink)] leading-none"
                      >
                        {focusMm}:{focusSs}
                      </span>
                      <span
                        data-testid="demo-focus-status"
                        className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.18em]"
                        style={{ color: focusRunning ? 'var(--obs-cryo)' : 'var(--obs-ink-muted)' }}
                      >
                        {focusRunning ? 'APERTURE OPEN · OVERDRIVE' : focusJustCompleted ? 'COMPLETE · +35 XP' : 'OPTICAL STANDBY'}
                      </span>
                    </div>
                  </div>

                  {/* Right (5 cols): Recessed Hardware Control Bay */}
                  <div className="obs-recessed-well obs-stack-group lg:col-span-5 p-5 flex flex-col justify-between">
                    <div className="obs-stack-micro flex flex-col">
                      <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)]">
                        Active Focus Block
                      </span>
                      <h3 className="font-display text-xl font-bold text-[var(--obs-ink)]">
                        {focusTaskTitle}
                      </h3>
                      <p
                        data-testid="demo-focus-stats"
                        className="font-mono text-xs tabular-nums text-[var(--obs-ink-secondary)]"
                      >
                        Today: {Math.floor(focusTodayMin / 60)}h {String(focusTodayMin % 60).padStart(2, '0')}m ·{' '}
                        {focusSessions} sessions
                      </p>
                    </div>

                    {/* Flush Typographic 25m / 50m Selector Blades */}
                    <div className="obs-focus-dim obs-stack-group flex items-center border-b border-[var(--obs-hairline)]">
                      {([25, 50] as const).map((min) => {
                        const active = focusPresetMin === min;
                        return (
                          <button
                            key={min}
                            type="button"
                            data-testid={`demo-focus-preset-${min}`}
                            data-active={active ? 'true' : 'false'}
                            aria-pressed={active}
                            onClick={() => {
                              setFocusPresetMin(min);
                              setFocusRemainingSec(min * 60);
                              setFocusRunning(false);
                              setFocusJustCompleted(false);
                              setInteracted(true);
                              playInterfaceSound('toggle');
                            }}
                            className={`relative min-h-[40px] px-3 font-mono text-xs font-bold uppercase tracking-[0.14em] cursor-pointer transition-colors ${
                              active
                                ? 'text-[var(--obs-ink)]'
                                : 'text-[var(--obs-ink-muted)] hover:text-[var(--obs-ink)]'
                            }`}
                          >
                            <span>{min}m</span>
                            {active && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--obs-cryo)]"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="obs-stack-group flex flex-wrap items-center pt-2">
                      <button
                        type="button"
                        data-testid="demo-focus-toggle"
                        onClick={handleToggleFocus}
                        className="obs-cta-sm obs-stack-tight inline-flex items-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
                      >
                        {focusRunning ? (
                          <>
                            <Pause className="w-4 h-4" aria-hidden="true" />
                            <span>Pause Focus</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" aria-hidden="true" />
                            <span>Start Focus</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid="demo-focus-reset"
                        onClick={() => {
                          setFocusRunning(false);
                          setFocusRemainingSec(focusPresetMin * 60);
                          setFocusJustCompleted(false);
                          playInterfaceSound('toggle');
                        }}
                        className="obs-focus-dim obs-stack-micro inline-flex items-center min-h-[44px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'habits' && (
                <div className="obs-stack-module grid lg:grid-cols-12 items-stretch">
                  {/* Left (7 cols): High-Craft Habit Runway with 7-Day Micro-Spark Cadence Strips */}
                  <div className="obs-stack-group lg:col-span-7 flex flex-col">
                    <div className="obs-stack-tight flex items-center justify-between">
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Daily Habits</h3>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-emerald)]">
                        {doneHabits}/{habits.length} complete
                      </span>
                    </div>

                    <ul className="obs-runway-spine flex flex-col">
                      {habits.map((h) => {
                        const prior = HABIT_SPARK_HISTORY[h.id] ?? [1, 1, 0, 1, 1, 1];
                        const sparks = [...prior, h.done ? 1 : 0];
                        return (
                          <li
                            key={h.id}
                            data-done={h.done ? 'true' : 'false'}
                            className="obs-runway-row"
                          >
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute left-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 ${
                                h.done ? 'bg-[#00E599] shadow-[0_0_8px_rgba(0,229,153,0.65)]' : 'bg-[var(--obs-cobalt)]'
                              }`}
                            />
                            <button
                              type="button"
                              data-testid={`demo-habit-${h.id}`}
                              aria-pressed={h.done}
                              onClick={(e) => handleToggleHabit(h.id, e)}
                              className="obs-runway-inner w-full flex items-center justify-between gap-3 py-3 pl-7 pr-2 text-left cursor-pointer"
                            >
                              <span className="flex items-center gap-3 min-w-0">
                                <span
                                  aria-hidden="true"
                                  data-checked={h.done ? 'true' : 'false'}
                                  className="obs-latch w-5 h-5 shrink-0 inline-flex items-center justify-center"
                                >
                                  {h.done && <Check className="w-3.5 h-3.5 stroke-[2.8] text-[#F4FAFF]" />}
                                </span>
                                <span className="text-sm sm:text-base font-medium text-[var(--obs-ink)] truncate">
                                  {h.name}
                                </span>
                              </span>

                              <span className="flex items-center gap-3 shrink-0">
                                {/* 7-Day Razor Optical Micro-Spark Strip (7 x 3x10px) */}
                                <span aria-hidden="true" className="hidden sm:inline-flex items-center gap-[3px]">
                                  {sparks.map((on, si) => {
                                    const isLatest = si === 6;
                                    return (
                                      <span
                                        key={si}
                                        className="block w-[3px] h-[10px]"
                                        style={{
                                          background: on
                                            ? isLatest
                                              ? 'var(--obs-emerald)'
                                              : 'var(--obs-cobalt)'
                                            : 'var(--obs-hairline)',
                                        }}
                                      />
                                    );
                                  })}
                                </span>

                                <span className="obs-stack-micro inline-flex items-center font-mono text-xs font-bold tabular-nums text-[var(--obs-accent)] min-w-[48px] justify-end">
                                  <span aria-hidden="true" className="h-2.5 w-[3px] bg-[var(--obs-cobalt)]" />
                                  <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Right (5 cols): Overhanging Z-2 Sculptural Pod with 35-Pillar 3D Crystal Matrix */}
                  <div className="obs-demo-pod obs-pointer-reactive relative lg:col-span-5 lg:-my-3 lg:-mr-3 p-5 flex flex-col justify-between gap-3">
                    <span aria-hidden="true" className="obs-reg-mark top-2 left-2.5">+</span>
                    <span aria-hidden="true" className="obs-reg-mark top-2 right-2.5">+</span>
                    <span aria-hidden="true" className="obs-reg-mark bottom-2 left-2.5">+</span>
                    <span aria-hidden="true" className="obs-reg-mark bottom-2 right-2.5">+</span>

                    <div className="obs-stack-tight flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
                        35-DAY CRYSTAL MATRIX
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-ink)]">
                        TODAY · {doneHabits}/{habits.length}
                      </span>
                    </div>

                    <div
                      className="relative w-full h-[214px]"
                      role="img"
                      aria-label={`Five-week 3D obsidian crystal heatmap, today intensity level ${todayHeat} of 4`}
                    >
                      <canvas
                        ref={habitsCanvasRef}
                        data-testid="habits-crystal-canvas"
                        className="block w-full h-full"
                      />
                      {/* Accessible & test hook synced live with the 3D TODAY crystal tower */}
                      <span
                        data-testid="demo-heatmap-today"
                        data-heat={todayHeat}
                        data-today="true"
                        className="sr-only"
                      >
                        Today intensity {todayHeat} of 4
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Persistent Flush Bottom Rail — Single 1px Top Hairline */}
        <div className="obs-stack-group flex flex-wrap items-center justify-between pt-4 border-t border-[var(--obs-hairline)]">
          <span className="obs-focus-dim font-mono text-xs text-[var(--obs-ink-muted)]">
            Local-first preview
          </span>
          <button
            type="button"
            data-testid="demo-enter-workspace"
            onClick={onLaunch}
            className="obs-cta-sm obs-stack-tight inline-flex items-center justify-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
          >
            <span>ENTER FULL WORKSPACE</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
    </div>
  );
};

export default WelcomeLiveDemo;
