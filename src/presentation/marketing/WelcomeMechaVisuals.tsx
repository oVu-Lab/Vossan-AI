import React, { useEffect, useRef } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import type { FeatureIconKey } from './featuresData';

/* -------------------------------------------------------------------------- */
/* Focal 3: Volumetric 3D-Lit Cut-Obsidian Architectural Observatory          */
/* 8 distinct 3D-projected obsidian sculptures, studio floor reflection,      */
/* smooth 420ms easeOutExpo transitions, zero idle GPU burn when off-screen.  */
/* -------------------------------------------------------------------------- */

interface OpticalPreset {
  tag: string;
  accentHex: string;
  accentLightHex: string;
  metrics: readonly [{ k: string; v: string }, { k: string; v: string }, { k: string; v: string }];
}

const OPTICAL_PRESETS: Record<FeatureIconKey, OpticalPreset> = {
  coach: {
    tag: 'NEURAL PRISM // BROWSER-DIRECT',
    accentHex: '#38BDF8',
    accentLightHex: '#0284C7',
    metrics: [
      { k: 'Routing', v: 'Browser-direct' },
      { k: 'Context', v: 'Opt-in slices' },
      { k: 'Writes', v: 'Explicit approval' },
    ],
  },
  habits: {
    tag: 'STREAK MONOLITH // 91-DAY MATRIX',
    accentHex: '#10B981',
    accentLightHex: '#059669',
    metrics: [
      { k: 'Horizon', v: '91-day heatmap' },
      { k: 'Cadence', v: 'Daily & weekly' },
      { k: 'Storage', v: 'Local IndexedDB' },
    ],
  },
  goals: {
    tag: 'HORIZON GIMBAL // VECTOR LOCK',
    accentHex: '#3B82F6',
    accentLightHex: '#1D4ED8',
    metrics: [
      { k: 'Structure', v: 'Milestones' },
      { k: 'Linking', v: 'Habits & tasks' },
      { k: 'Progress', v: 'Auto-calculated' },
    ],
  },
  planner: {
    tag: 'CHRONO ASTROLABE // TIME BLOCKS',
    accentHex: '#38BDF8',
    accentLightHex: '#0284C7',
    metrics: [
      { k: 'Scheduling', v: 'Time blocks' },
      { k: 'Offline', v: '100% local' },
      { k: 'Priority', v: 'Next-action sort' },
    ],
  },
  focus: {
    tag: 'BLAST APERTURE // DEEP WORK',
    accentHex: '#F97316',
    accentLightHex: '#EA580C',
    metrics: [
      { k: 'Blocks', v: '25m / 50m / custom' },
      { k: 'Audio', v: 'Ambient sound' },
      { k: 'XP reward', v: 'On completion' },
    ],
  },
  workouts: {
    tag: 'KINETIC TORQUE // LOAD TELEMETRY',
    accentHex: '#3B82F6',
    accentLightHex: '#2563EB',
    metrics: [
      { k: 'Tracking', v: 'Sets & volume' },
      { k: 'History', v: 'Personal records' },
      { k: 'Hardware', v: 'No wearable needed' },
    ],
  },
  nutrition: {
    tag: 'OPTICAL MACRO SCAN // SPECTRAL',
    accentHex: '#10B981',
    accentLightHex: '#059669',
    metrics: [
      { k: 'Input', v: 'Photo or quick log' },
      { k: 'Targets', v: 'Calories & macros' },
      { k: 'Privacy', v: 'Saved locally' },
    ],
  },
  breathing: {
    tag: 'RESONANCE SHELLS // AUTONOMIC',
    accentHex: '#38BDF8',
    accentLightHex: '#0284C7',
    metrics: [
      { k: 'Patterns', v: 'Box, 4-7-8 & calm' },
      { k: 'Session', v: '1-5 minute resets' },
      { k: 'Logs', v: 'Saved on device' },
    ],
  },
};

type Vec3 = [number, number, number];

function rotY(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
function rotX(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}
function rotZ(p: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
}
function proj(p: Vec3, cx: number, cy: number, fov: number, camZ = 4.4): [number, number, number] {
  const z = camZ - p[2];
  const sc = fov / Math.max(0.8, z);
  return [cx + p[0] * sc, cy - p[1] * sc, p[2]];
}

interface Face3D {
  pts: Vec3[];
  zAvg: number;
  normal: Vec3;
  emissive?: number;
  tint?: string;
}

function makeNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function drawObsidianMesh(
  ctx: CanvasRenderingContext2D,
  faces: Face3D[],
  cx: number,
  cy: number,
  fov: number,
  isDark: boolean,
  accentHex: string,
) {
  const sorted = [...faces].sort((a, b) => a.zAvg - b.zAvg);
  const keyLight: Vec3 = [-0.52, 0.72, 0.46];
  const rimLight: Vec3 = [0.68, -0.24, 0.69];

  for (const f of sorted) {
    const p2d = f.pts.map((pt) => proj(pt, cx, cy, fov));
    const n = f.normal;
    // Backface cull gentle check
    if (n[2] < -0.25 && !f.emissive) continue;

    const kDot = Math.max(0, n[0] * keyLight[0] + n[1] * keyLight[1] + n[2] * keyLight[2]);
    const rDot = Math.max(0, n[0] * rimLight[0] + n[1] * rimLight[1] + n[2] * rimLight[2]);
    const spec = Math.pow(Math.max(0, n[2] * 0.75 + kDot * 0.45), 6);

    ctx.beginPath();
    ctx.moveTo(p2d[0][0], p2d[0][1]);
    for (let i = 1; i < p2d.length; i++) ctx.lineTo(p2d[i][0], p2d[i][1]);
    ctx.closePath();

    if (f.emissive && f.emissive > 0) {
      ctx.fillStyle = f.tint ?? accentHex;
      ctx.globalAlpha = Math.min(1, f.emissive);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isDark ? 'rgba(224,242,254,0.85)' : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
      continue;
    }

    // Mirror-black cut-obsidian glass shading with linear specular gradient (Dark) vs Honed volcanic basalt-obsidian (Light)
    const baseR = isDark ? 5 + kDot * 28 + spec * 92 : 14 + kDot * 48 + spec * 96;
    const baseG = isDark ? 9 + kDot * 44 + rDot * 24 + spec * 136 : 24 + kDot * 68 + rDot * 32 + spec * 124;
    const baseB = isDark ? 18 + kDot * 76 + rDot * 62 + spec * 195 : 44 + kDot * 108 + rDot * 68 + spec * 178;
    const hiR = Math.min(255, Math.round(baseR + 36 * kDot + 48 * spec));
    const hiG = Math.min(255, Math.round(baseG + 54 * kDot + 64 * spec));
    const hiB = Math.min(255, Math.round(baseB + 84 * kDot + 82 * spec));
    const loR = Math.max(0, Math.round(baseR * 0.42));
    const loG = Math.max(0, Math.round(baseG * 0.46));
    const loB = Math.max(0, Math.round(baseB * 0.56));
    const fGrad = ctx.createLinearGradient(p2d[0][0], p2d[0][1], p2d[2][0], p2d[2][1]);
    fGrad.addColorStop(0, `rgb(${hiR},${hiG},${hiB})`);
    fGrad.addColorStop(0.52, `rgb(${Math.min(255, Math.round(baseR))},${Math.min(255, Math.round(baseG))},${Math.min(255, Math.round(baseB))})`);
    fGrad.addColorStop(1, `rgb(${loR},${loG},${loB})`);
    ctx.fillStyle = fGrad;
    ctx.fill();

    // Razor bevel specular edge
    const edgeAlpha = isDark ? 0.24 + kDot * 0.42 + rDot * 0.26 : 0.22 + kDot * 0.36;
    ctx.strokeStyle =
      rDot > 0.45
        ? isDark
          ? `rgba(56,189,248,${Math.min(0.9, edgeAlpha + 0.15)})`
          : `rgba(37,99,235,${Math.min(0.85, edgeAlpha + 0.15)})`
        : isDark
          ? `rgba(191,219,254,${Math.min(0.75, edgeAlpha)})`
          : `rgba(148,163,184,${Math.min(0.7, edgeAlpha)})`;
    ctx.lineWidth = spec > 0.35 ? 1.35 : 0.9;
    ctx.stroke();
  }
}

function drawStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  isDark: boolean,
  accentHex: string,
  code: string,
  tag: string,
) {
  ctx.clearRect(0, 0, w, h);

  // 1. Studio chamber depth gradient (obsidian abyss in Dark / honed ceramic-titanium gallery in Light)
  const bg = ctx.createRadialGradient(cx, cy * 0.88, 12, cx, cy, Math.max(w, h) * 0.72);
  if (isDark) {
    bg.addColorStop(0, 'rgba(20, 44, 88, 0.48)');
    bg.addColorStop(0.45, 'rgba(7, 13, 26, 0.88)');
    bg.addColorStop(1, 'rgba(3, 6, 13, 0.98)');
  } else {
    bg.addColorStop(0, 'rgba(219, 234, 254, 0.75)');
    bg.addColorStop(0.5, 'rgba(241, 245, 252, 0.92)');
    bg.addColorStop(1, 'rgba(226, 234, 246, 0.98)');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 2. Volumetric diagonal architectural light shafts
  ctx.save();
  const shaft = ctx.createLinearGradient(w * 0.12, 0, w * 0.78, h);
  if (isDark) {
    shaft.addColorStop(0, 'rgba(56, 189, 248, 0)');
    shaft.addColorStop(0.38, 'rgba(37, 99, 235, 0.11)');
    shaft.addColorStop(0.52, 'rgba(56, 189, 248, 0.14)');
    shaft.addColorStop(0.7, 'rgba(37, 99, 235, 0)');
  } else {
    shaft.addColorStop(0, 'rgba(37, 99, 235, 0)');
    shaft.addColorStop(0.45, 'rgba(37, 99, 235, 0.07)');
    shaft.addColorStop(0.65, 'rgba(56, 189, 248, 0)');
  }
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, 0);
  ctx.lineTo(w * 0.56, 0);
  ctx.lineTo(w * 0.88, h);
  ctx.lineTo(w * 0.36, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. 3D perspective architectural floor plane + specular floor reflection pool
  const horizonY = h * 0.69;
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.11)' : 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1;
  // Horizon line
  ctx.beginPath();
  ctx.moveTo(16, horizonY);
  ctx.lineTo(w - 16, horizonY);
  ctx.stroke();

  // Perspective radial rays on floor
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * (w * 0.045), horizonY);
    ctx.lineTo(cx + i * (w * 0.18), h);
    ctx.stroke();
  }
  // Perspective depth crossbars
  for (let r = 1; r <= 3; r++) {
    const t = r / 3.4;
    const yy = horizonY + (h - horizonY) * (t * t);
    ctx.beginPath();
    ctx.moveTo(16, yy);
    ctx.lineTo(w - 16, yy);
    ctx.stroke();
  }

  // Specular floor reflection ellipse right under the hovering sculpture
  const floorPool = ctx.createRadialGradient(cx, h * 0.82, 6, cx, h * 0.82, w * 0.28);
  if (isDark) {
    floorPool.addColorStop(0, `${accentHex}44`);
    floorPool.addColorStop(0.55, 'rgba(37, 99, 235, 0.12)');
    floorPool.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    floorPool.addColorStop(0, 'rgba(37, 99, 235, 0.18)');
    floorPool.addColorStop(0.55, 'rgba(15, 23, 42, 0.07)');
    floorPool.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }
  ctx.fillStyle = floorPool;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.82, w * 0.28, h * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4. Precision observatory corner brackets & telemetry stamps
  const bLen = 14;
  const pad = 12;
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.42)' : 'rgba(29, 78, 216, 0.34)';
  ctx.lineWidth = 1.2;
  const corners: [number, number, number, number][] = [
    [pad, pad, 1, 1],
    [w - pad, pad, -1, 1],
    [pad, h - pad, 1, -1],
    [w - pad, h - pad, -1, -1],
  ];
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x + dx * bLen, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * bLen);
    ctx.stroke();
  }

  ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.78)' : 'rgba(51, 65, 85, 0.78)';
  ctx.textAlign = 'left';
  ctx.fillText(w < 420 ? `${code}` : `${code} · ${tag.replace(' // ', ' · ')}`, pad + 10, pad + 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.82)' : 'rgba(29, 78, 216, 0.82)';
  ctx.fillText('ON-DEVICE · LOCAL', w - pad - 10, h - pad - 6);
  ctx.textAlign = 'left';
}

/* --- 8 Sculptural 3D-Lit Cut-Obsidian Module Renderers --- */

function drawCoachPrism(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
  accent: string,
) {
  const fov = Math.min(w, h) * (w < 420 ? 1.02 : 1.18);
  const scY = cy + (w < 420 ? h * 0.05 : -h * 0.01);

  // Volumetric side optical data conduits sweeping into the neural prism
  ctx.save();
  for (let s = -2; s <= 2; s++) {
    const yOff = s * 14;
    const grad = ctx.createLinearGradient(w * 0.05, scY, w * 0.95, scY);
    grad.addColorStop(0, 'rgba(56,189,248,0)');
    grad.addColorStop(0.26, isDark ? 'rgba(37,99,235,0.38)' : 'rgba(29,78,216,0.28)');
    grad.addColorStop(0.5, isDark ? 'rgba(125,211,252,0.85)' : 'rgba(37,99,235,0.68)');
    grad.addColorStop(0.74, isDark ? 'rgba(37,99,235,0.38)' : 'rgba(29,78,216,0.28)');
    grad.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = s === 0 ? 1.8 : 0.9;
    ctx.beginPath();
    for (let x = w * 0.04; x <= w * 0.96; x += 6) {
      const u = (x - cx) / (w * 0.46);
      const env = Math.exp(-u * u * 1.8);
      const y = scY + yOff * (1 - env * 0.72) + Math.sin(u * 5.2 + t * 2.2 + s * 0.9) * (10 - Math.abs(s) * 1.6) * env;
      if (x === w * 0.04) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Back 3D orbital telemetry ring
  const drawOrbitRing = (radius: number, tiltX: number, tiltZ: number, phase: number, frontOnly: boolean) => {
    const segs = 48;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segs; i++) {
      const ang = (i / segs) * Math.PI * 2 + phase;
      let p: Vec3 = [Math.cos(ang) * radius, 0, Math.sin(ang) * radius];
      p = rotX(p, tiltX);
      p = rotZ(p, tiltZ);
      const isFront = p[2] >= 0;
      if (isFront !== frontOnly) {
        started = false;
        continue;
      }
      const [sx, sy] = proj(p, cx, scY, fov);
      if (!started) {
        ctx.moveTo(sx, sy);
        started = true;
      } else {
        ctx.lineTo(sx, sy);
      }
    }
    ctx.strokeStyle = frontOnly
      ? isDark
        ? 'rgba(125, 211, 252, 0.78)'
        : 'rgba(29, 78, 216, 0.72)'
      : isDark
        ? 'rgba(56, 189, 248, 0.24)'
        : 'rgba(37, 99, 235, 0.22)';
    ctx.lineWidth = frontOnly ? 1.7 : 1.0;
    ctx.stroke();

    // Glowing synaptic relay node on ring
    const nAng = phase * 1.6 + 0.8;
    let np: Vec3 = [Math.cos(nAng) * radius, 0, Math.sin(nAng) * radius];
    np = rotX(np, tiltX);
    np = rotZ(np, tiltZ);
    if ((np[2] >= 0) === frontOnly) {
      const [nx, ny] = proj(np, cx, scY, fov);
      ctx.save();
      ctx.fillStyle = isDark ? '#E0F2FE' : '#1D4ED8';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(nx, ny, frontOnly ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  drawOrbitRing(1.55, 0.42, -0.32, t * 0.4, false);
  drawOrbitRing(1.22, -0.58, 0.44, -t * 0.55 + 1.1, false);

  // Volumetric core glow behind cleaved halves
  const coreGlow = ctx.createRadialGradient(cx, scY, 4, cx, scY, Math.min(w, h) * 0.28);
  coreGlow.addColorStop(0, isDark ? 'rgba(224,242,254,0.92)' : 'rgba(37,99,235,0.45)');
  coreGlow.addColorStop(0.32, isDark ? 'rgba(56,189,248,0.55)' : 'rgba(56,189,248,0.22)');
  coreGlow.addColorStop(1, 'rgba(37,99,235,0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(cx, scY, Math.min(w, h) * 0.28, 0, Math.PI * 2);
  ctx.fill();

  // Cleaved 3D Obsidian Octahedron (upper & lower halves parted to reveal incandescent sapphire core)
  const yaw = 0.55 + t * 0.35;
  const pitch = 0.24;
  const gap = 0.14;
  const r = 0.82;
  const hTop = 1.18;
  const xf = (v: Vec3): Vec3 => rotX(rotY(v, yaw), pitch);

  const faces: Face3D[] = [];
  // Inner sapphire-plasma crystal core (4 small bright diamond faces)
  const coreR = 0.34;
  const cTop = xf([0, 0.42, 0]);
  const cBot = xf([0, -0.42, 0]);
  for (let i = 0; i < 4; i++) {
    const a1 = (i * Math.PI) / 2 + Math.PI / 4;
    const a2 = ((i + 1) * Math.PI) / 2 + Math.PI / 4;
    const v1 = xf([Math.cos(a1) * coreR, 0, Math.sin(a1) * coreR]);
    const v2 = xf([Math.cos(a2) * coreR, 0, Math.sin(a2) * coreR]);
    for (const tri of [
      [cTop, v1, v2],
      [cBot, v2, v1],
    ]) {
      const zAvg = (tri[0][2] + tri[1][2] + tri[2][2]) / 3;
      faces.push({
        pts: tri,
        zAvg,
        normal: makeNormal(tri[0], tri[1], tri[2]),
        emissive: 0.92,
        tint: isDark ? '#7DD3FC' : '#2563EB',
      });
    }
  }

  // Outer cleaved mirror-black obsidian armor shells (top pyramid & bottom pyramid shifted by +/- gap)
  const apexT = xf([0, hTop + gap, 0]);
  const apexB = xf([0, -hTop - gap, 0]);
  for (let i = 0; i < 4; i++) {
    const a1 = (i * Math.PI) / 2;
    const a2 = ((i + 1) * Math.PI) / 2;
    const t1 = xf([Math.cos(a1) * r, gap, Math.sin(a1) * r]);
    const t2 = xf([Math.cos(a2) * r, gap, Math.sin(a2) * r]);
    const b1 = xf([Math.cos(a1) * r, -gap, Math.sin(a1) * r]);
    const b2 = xf([Math.cos(a2) * r, -gap, Math.sin(a2) * r]);

    faces.push({
      pts: [apexT, t1, t2],
      zAvg: (apexT[2] + t1[2] + t2[2]) / 3,
      normal: makeNormal(apexT, t1, t2),
    });
    faces.push({
      pts: [apexB, b2, b1],
      zAvg: (apexB[2] + b2[2] + b1[2]) / 3,
      normal: makeNormal(apexB, b2, b1),
    });
  }

  drawObsidianMesh(ctx, faces, cx, scY, fov, isDark, accent);
  drawOrbitRing(1.55, 0.42, -0.32, t * 0.4, true);
  drawOrbitRing(1.22, -0.58, 0.44, -t * 0.55 + 1.1, true);
}

function drawIsometricPrism(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isDark: boolean,
  lit: number,
  isSurge: boolean,
) {
  const hw = w * 0.5;
  const hh = w * 0.28;
  // Top face
  ctx.beginPath();
  ctx.moveTo(x, y - h - hh);
  ctx.lineTo(x + hw, y - h);
  ctx.lineTo(x, y - h + hh);
  ctx.lineTo(x - hw, y - h);
  ctx.closePath();
  ctx.fillStyle = isSurge
    ? '#6EE7B7'
    : lit > 0.6
      ? isDark
        ? '#38BDF8'
        : '#2563EB'
      : isDark
        ? '#14243E'
        : '#334155';
  ctx.fill();

  // Left face
  ctx.beginPath();
  ctx.moveTo(x - hw, y - h);
  ctx.lineTo(x, y - h + hh);
  ctx.lineTo(x, y + hh);
  ctx.lineTo(x - hw, y);
  ctx.closePath();
  ctx.fillStyle = isSurge
    ? '#10B981'
    : lit > 0.6
      ? isDark
        ? '#1D4ED8'
        : '#1E40AF'
      : isDark
        ? '#08101E'
        : '#1E293B';
  ctx.fill();

  // Right face
  ctx.beginPath();
  ctx.moveTo(x + hw, y - h);
  ctx.lineTo(x, y - h + hh);
  ctx.lineTo(x, y + hh);
  ctx.lineTo(x + hw, y);
  ctx.closePath();
  ctx.fillStyle = isSurge
    ? '#059669'
    : lit > 0.6
      ? isDark
        ? '#0E2E68'
        : '#1E3A8A'
      : isDark
        ? '#050A14'
        : '#0F172A';
  ctx.fill();

  ctx.strokeStyle = isSurge
    ? '#A7F3D0'
    : lit > 0.6
      ? isDark
        ? 'rgba(186,230,253,0.72)'
        : 'rgba(147,197,253,0.65)'
      : isDark
        ? 'rgba(56,189,248,0.2)'
        : 'rgba(148,163,184,0.28)';
  ctx.lineWidth = isSurge ? 1.3 : 0.8;
  ctx.stroke();
}

function drawHabitsSpireField(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
) {
  const cols = 7;
  const rows = 4;
  const cellW = Math.min(w * 0.068, 42);
  const originY = cy + h * 0.14;
  const heights = [
    [16, 22, 28, 34, 24, 42, 30],
    [20, 32, 46, 54, 40, 62, 48],
    [18, 28, 52, 68, 58, 86, 74],
    [24, 38, 48, 72, 66, 94, 122],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ix = cx + (c - r - 1.5) * (cellW * 0.68);
      const iy = originY + (c + r - 4.2) * (cellW * 0.34);
      const isSurge = r === 3 && c === 6;
      const baseH = (heights[r]?.[c] ?? 24) * (h / 320);
      const pulse = isSurge ? Math.sin(t * 2.4) * 4 : 0;
      const lit = baseH / (h * 0.34);
      if (isSurge) {
        const beam = ctx.createLinearGradient(ix, iy - baseH - 60, ix, iy);
        beam.addColorStop(0, 'rgba(16,185,129,0)');
        beam.addColorStop(0.55, 'rgba(16,185,129,0.28)');
        beam.addColorStop(1, 'rgba(52,211,153,0.52)');
        ctx.fillStyle = beam;
        ctx.fillRect(ix - cellW * 0.45, iy - baseH - 60, cellW * 0.9, baseH + 60);
      }
      drawIsometricPrism(ctx, ix, iy, cellW * 0.86, baseH + pulse, isDark, lit, isSurge);
    }
  }
}

function drawGoalsGimbal(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
  accent: string,
) {
  const scY = cy - h * 0.03;
  const maxR = Math.min(w, h) * 0.34;
  // Precision crosshair laser axes
  ctx.strokeStyle = isDark ? 'rgba(56,189,248,0.22)' : 'rgba(29,78,216,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - maxR * 1.45, scY);
  ctx.lineTo(cx + maxR * 1.45, scY);
  ctx.moveTo(cx, scY - maxR * 1.15);
  ctx.lineTo(cx, scY + maxR * 1.15);
  ctx.stroke();

  // 3 Concentric beveled obsidian targeting rings
  const rings = [
    { r: maxR, w: 9, start: -0.7 + t * 0.3, span: 4.5, col: isDark ? '#1E3A8A' : '#1E40AF' },
    { r: maxR * 0.72, w: 7, start: 1.2 - t * 0.45, span: 3.9, col: isDark ? '#38BDF8' : '#2563EB' },
    { r: maxR * 0.46, w: 5, start: 0.4 + t * 0.6, span: 5.1, col: isDark ? '#93C5FD' : '#1D4ED8' },
  ];
  for (const rg of rings) {
    ctx.beginPath();
    ctx.arc(cx, scY, rg.r, rg.start, rg.start + rg.span);
    ctx.strokeStyle = rg.col;
    ctx.lineWidth = rg.w;
    ctx.lineCap = 'butt';
    ctx.stroke();
  }

  // Central milestone crystal
  const d = maxR * 0.24;
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(cx, scY - d);
  ctx.lineTo(cx + d * 0.78, scY);
  ctx.lineTo(cx, scY + d);
  ctx.lineTo(cx - d * 0.78, scY);
  ctx.closePath();
  ctx.fillStyle = isDark ? '#7DD3FC' : '#2563EB';
  ctx.fill();
  ctx.restore();
}

function drawPlannerAstrolabe(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
) {
  const scY = cy - h * 0.03;
  const r = Math.min(w, h) * 0.34;
  const blocks = [
    { rad: r, a0: -2.3, a1: -0.6, col: '#38BDF8', w: 12 },
    { rad: r * 0.78, a0: -0.4, a1: 1.4, col: '#3B82F6', w: 11 },
    { rad: r * 0.56, a0: 1.6, a1: 3.2, col: '#10B981', w: 10 },
  ];
  // Outer dial ticks
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.34)' : 'rgba(51,65,85,0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const len = i % 3 === 0 ? 10 : 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r + 10), scY + Math.sin(a) * (r + 10));
    ctx.lineTo(cx + Math.cos(a) * (r + 10 + len), scY + Math.sin(a) * (r + 10 + len));
    ctx.stroke();
  }
  for (const b of blocks) {
    ctx.beginPath();
    ctx.arc(cx, scY, b.rad, b.a0 + t * 0.12, b.a1 + t * 0.12);
    ctx.strokeStyle = b.col;
    ctx.lineWidth = b.w;
    ctx.stroke();
  }
  // Obsidian center hub
  ctx.beginPath();
  ctx.arc(cx, scY, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? '#071122' : '#1E293B';
  ctx.fill();
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawFocusAperture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
) {
  const scY = cy - h * 0.03;
  const r = Math.min(w, h) * 0.35;
  // Volumetric ember-cobalt core glow
  const g = ctx.createRadialGradient(cx, scY, 4, cx, scY, r * 0.9);
  g.addColorStop(0, 'rgba(251,146,60,0.85)');
  g.addColorStop(0.42, 'rgba(37,99,235,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, scY, r * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // 6 Armored obsidian aperture blades
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + t * 0.18;
    ctx.save();
    ctx.translate(cx, scY);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(r * 0.34, -r * 0.14);
    ctx.lineTo(r * 0.98, -r * 0.32);
    ctx.lineTo(r * 0.88, r * 0.24);
    ctx.lineTo(r * 0.36, r * 0.12);
    ctx.closePath();
    ctx.fillStyle = isDark ? '#091121' : '#1E293B';
    ctx.fill();
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(251,146,60,0.72)' : 'rgba(56,189,248,0.62)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }
}

function drawWorkoutsKinetic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
) {
  const scY = cy;
  const plates = [-3, -2, -1, 1, 2, 3];
  for (const idx of plates) {
    const x = cx + idx * (w * 0.062);
    const ph = (115 - Math.abs(idx) * 20) * (h / 320);
    const pw = w * 0.032;
    ctx.fillStyle = isDark ? '#0B1528' : '#1E293B';
    ctx.fillRect(x - pw / 2, scY - ph / 2, pw, ph);
    ctx.strokeStyle = Math.abs(idx) === 1 ? '#38BDF8' : isDark ? 'rgba(59,130,246,0.55)' : 'rgba(37,99,235,0.5)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x - pw / 2, scY - ph / 2, pw, ph);
  }
  // Luminous torque wave connecting plates
  ctx.beginPath();
  for (let x = cx - w * 0.28; x <= cx + w * 0.28; x += 5) {
    const u = (x - cx) / (w * 0.28);
    const y = scY - Math.cos(u * Math.PI * 1.5) * 42 * (h / 320) * Math.cos(t * 0.8);
    if (x === cx - w * 0.28) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2.2;
  ctx.stroke();
}

function drawNutritionPrism(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
) {
  const scY = cy - h * 0.02;
  const s = Math.min(w, h) * 0.3;
  // 3 luminous internal macro strata
  const strata = [
    { y: -s * 0.42, w: s * 0.72, col: '#10B981' },
    { y: 0, w: s * 1.05, col: '#38BDF8' },
    { y: s * 0.42, w: s * 0.84, col: '#3B82F6' },
  ];
  for (const st of strata) {
    ctx.fillStyle = st.col;
    ctx.globalAlpha = isDark ? 0.42 : 0.34;
    ctx.fillRect(cx - st.w / 2, scY + st.y - 10, st.w, 20);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = st.col;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx - st.w / 2, scY + st.y - 10, st.w, 20);
  }
  // Sweeping cryo laser scan sheet
  const scanY = scY + Math.sin(t * 1.6) * s * 0.72;
  ctx.strokeStyle = '#6EE7B7';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - s * 1.35, scanY);
  ctx.lineTo(cx + s * 1.35, scanY);
  ctx.stroke();
}

function drawBreathingResonance(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  t: number,
  isDark: boolean,
) {
  const scY = cy - h * 0.03;
  const maxR = Math.min(w, h) * 0.34;
  const breath = 0.86 + 0.14 * Math.sin(t * 1.2);
  for (let i = 4; i >= 1; i--) {
    const r = (maxR * i) / 4 * breath;
    ctx.beginPath();
    ctx.arc(cx, scY, r, 0, Math.PI * 2);
    ctx.fillStyle = isDark
      ? `rgba(56, 189, 248, ${0.06 + (5 - i) * 0.04})`
      : `rgba(37, 99, 235, ${0.05 + (5 - i) * 0.035})`;
    ctx.fill();
    ctx.strokeStyle = isDark
      ? `rgba(125, 211, 252, ${0.25 + (5 - i) * 0.15})`
      : `rgba(29, 78, 216, ${0.22 + (5 - i) * 0.14})`;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
}

export const ModuleArmamentSchematic: React.FC<{ icon: FeatureIconKey; code: string }> = ({ icon, code }) => {
  const reducedMotion = useReducedMotionSafe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const preset = OPTICAL_PRESETS[icon];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let inView = true;
    const tStart = performance.now();

    const draw = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(300, Math.round(rect.width || 620));
      const cssH = Math.max(220, Math.round(rect.height || 344));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const isDark = document.documentElement.classList.contains('dark');
      const accent = isDark ? preset.accentHex : preset.accentLightHex;
      const elapsed = reducedMotion ? 0 : (now - tStart) / 1000;
      const cx = cssW * 0.5;
      const cy = cssH * 0.5;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawStudioBackdrop(ctx, cssW, cssH, cx, cy, isDark, accent, code, preset.tag);

      switch (icon) {
        case 'coach':
          drawCoachPrism(ctx, cssW, cssH, cx, cy, elapsed, isDark, accent);
          break;
        case 'habits':
          drawHabitsSpireField(ctx, cssW, cssH, cx, cy, elapsed, isDark);
          break;
        case 'goals':
          drawGoalsGimbal(ctx, cssW, cssH, cx, cy, elapsed, isDark, accent);
          break;
        case 'planner':
          drawPlannerAstrolabe(ctx, cssW, cssH, cx, cy, elapsed, isDark);
          break;
        case 'focus':
          drawFocusAperture(ctx, cssW, cssH, cx, cy, elapsed, isDark);
          break;
        case 'workouts':
          drawWorkoutsKinetic(ctx, cssW, cssH, cx, cy, elapsed, isDark);
          break;
        case 'nutrition':
          drawNutritionPrism(ctx, cssW, cssH, cx, cy, elapsed, isDark);
          break;
        case 'breathing':
          drawBreathingResonance(ctx, cssW, cssH, cx, cy, elapsed, isDark);
          break;
      }
      ctx.restore();

      if (!reducedMotion && inView && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = 0;
      }
    };

    const start = () => {
      if (!rafId && inView && !document.hidden) rafId = requestAnimationFrame(draw);
    };
    const stop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              inView = entries[0]?.isIntersecting ?? true;
              if (inView) start();
              else stop();
            },
            { threshold: 0.05 },
          )
        : null;
    io?.observe(canvas);

    draw(performance.now());

    const onResize = () => { stop(); draw(performance.now()); };
    const onVis = () => (document.hidden ? stop() : start());
    const mo = new MutationObserver(() => { stop(); draw(performance.now()); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stop();
      io?.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [icon, code, preset, reducedMotion]);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative w-full h-[256px] lg:h-[344px] border border-[var(--obs-hairline)] overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="modules-optical-canvas"
          aria-hidden="true"
          className="block w-full h-full"
        />
      </div>

      {/* 3 Recessed Obsidian Instrument Telemetry Bays */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        {preset.metrics.map((m, idx) => (
          <div
            key={m.k}
            className="relative flex flex-col gap-1 px-3 py-2.5 border border-[var(--obs-hairline)] bg-[var(--obs-void)]/60"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-0 h-[2px] ${
                idx === 0
                  ? 'w-10 bg-[var(--obs-cryo)]'
                  : idx === 1
                    ? 'w-8 bg-[var(--obs-accent)]'
                    : 'w-8 bg-[var(--obs-emerald)]'
              }`}
            />
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
              {m.k}
            </span>
            <span className="font-mono text-xs sm:text-sm font-bold text-[var(--obs-ink)]">
              {m.v}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Architectural Cut-Obsidian Vault & Volumetric Air-Gap Schematic (#privacy) */
/* -------------------------------------------------------------------------- */
export const PrivacyVaultSchematic: React.FC<{
  mode: 'local' | 'e2ee';
  reducedMotion: boolean;
}> = ({ mode, reducedMotion }) => {
  const e2eeActive = mode === 'e2ee';
  return (
    <svg
      viewBox="0 0 640 272"
      data-testid="privacy-airgap-svg"
      className="w-full h-auto"
      role="img"
      aria-labelledby="privacy-diagram-desc"
    >
      <desc id="privacy-diagram-desc">
        Architectural cut-obsidian vault and volumetric air-gap schematic showing your local device IndexedDB silicon matrix, direct upper BYOK optical conduit to your AI provider, and a physical air-gap barrier that parts for an AES-256-GCM encrypted bridge when optional sync is enabled.
      </desc>

      <defs>
        <linearGradient id="obsVaultGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--obs-l1)" />
          <stop offset="100%" stopColor="var(--obs-l0)" />
        </linearGradient>
        <linearGradient id="obsSheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
          <stop offset="45%" stopColor="#BAE6FD" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="airgapField" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.02" />
          <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="e2eeBridge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
        <radialGradient id="vaultAura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={e2eeActive ? '#10B981' : '#2563EB'} stopOpacity="0.22" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <pattern id="vaultGrid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="10" cy="10" r="0.8" fill="var(--obs-rim-muted)" opacity="0.35" />
        </pattern>
      </defs>

      {/* Recessed Blueprint Chamber & Ambient Studio Aura */}
      <rect x="2" y="2" width="636" height="268" fill="url(#vaultGrid)" rx="2" />
      <ellipse cx="122" cy="138" rx="125" ry="96" fill="url(#vaultAura)" />
      {e2eeActive && <ellipse cx="526" cy="196" rx="108" ry="62" fill="url(#vaultAura)" />}

      {/* Corner Registration Brackets */}
      <g stroke="var(--obs-accent)" strokeWidth="1.2" opacity="0.45" fill="none">
        <path d="M8 20 L8 8 L20 8" />
        <path d="M620 8 L632 8 L632 20" />
        <path d="M8 252 L8 264 L20 264" />
        <path d="M620 264 L632 264 L632 252" />
      </g>

      {/* LEFT: Armored Cut-Obsidian Local Device Monolith (x=12..232) */}
      <g>
        {/* Outer Chamfered Bevel */}
        <polygon
          points="30,30 232,30 232,216 212,236 12,236 12,48"
          fill="url(#obsVaultGrad)"
          stroke="#38BDF8"
          strokeWidth="1.5"
        />
        {/* Inner Recessed Core Plate */}
        <polygon
          points="36,38 224,38 224,210 208,226 20,226 20,54"
          fill="none"
          stroke="var(--obs-hairline)"
          strokeWidth="1"
        />
        {/* Top Specular Glass Sheen */}
        <line x1="30" y1="30" x2="232" y2="30" stroke="url(#obsSheen)" strokeWidth="1.8" />
        {/* Left High-Voltage Power Bar */}
        <rect x="19" y="58" width="4" height="148" fill="#1D6BFF" />
        <rect x="19" y="58" width="4" height="52" fill="#38BDF8" />

        {/* 8-Module IndexedDB Silicon Matrix (Visualizing all 8 local modules!) */}
        <g transform="translate(46, 174)">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <g key={i} transform={`translate(${i * 20}, 0)`}>
              <rect
                x="0"
                y="0"
                width="14"
                height="12"
                fill={i % 3 === 0 ? '#1D6BFF' : '#38BDF8'}
                fillOpacity={i === 0 ? 0.85 : 0.32 + (i % 3) * 0.16}
                stroke="#38BDF8"
                strokeWidth="0.7"
              />
              <rect x="3" y="3" width="8" height="2" fill="#E0F2FE" opacity="0.8" />
            </g>
          ))}
        </g>
        <text
          x="126"
          y="206"
          textAnchor="middle"
          fontFamily="var(--font-mono)"
          fontSize="8.5"
          letterSpacing="0.8"
          fill="var(--obs-ink-muted)"
        >
          8 LOCAL MODULES · ZERO ACCOUNT
        </text>
      </g>

      {/* UPPER-RIGHT: Your AI Provider Hardware Bay (x=428..628) */}
      <g>
        <polygon
          points="444,28 628,28 628,92 612,108 428,108 428,44"
          fill="url(#obsVaultGrad)"
          stroke="var(--obs-accent)"
          strokeOpacity="0.65"
          strokeWidth="1.3"
        />
        <line x1="444" y1="28" x2="628" y2="28" stroke="url(#obsSheen)" strokeWidth="1.4" />
        <circle cx="444" cy="46" r="3" fill="#38BDF8" />
        <rect x="614" y="42" width="4" height="40" fill="#1D6BFF" opacity="0.75" />
      </g>

      {/* LOWER-RIGHT: Optional Encrypted Sync Vault Bay (x=428..628) */}
      <g opacity={e2eeActive ? 1 : 0.72}>
        <polygon
          points="444,154 628,154 628,220 612,236 428,236 428,170"
          fill="url(#obsVaultGrad)"
          stroke={e2eeActive ? '#10B981' : 'var(--obs-rim-muted)'}
          strokeWidth={e2eeActive ? '1.6' : '1.2'}
          strokeDasharray={e2eeActive ? undefined : '5 4'}
        />
        {e2eeActive && (
          <line x1="444" y1="154" x2="628" y2="154" stroke="#6EE7B7" strokeWidth="1.5" opacity="0.85" />
        )}
        <circle cx="444" cy="172" r="3" fill={e2eeActive ? '#10B981' : 'var(--obs-rim-muted)'} />
        <rect
          x="614"
          y="168"
          width="4"
          height="42"
          fill={e2eeActive ? '#10B981' : 'var(--obs-hairline)'}
        />
      </g>

      {/* UPPER CONDUIT: Direct BYOK Optical Bus (y=68, strictly above air-gap) */}
      <g>
        <path d="M232 68 L428 68" fill="none" stroke="#1D6BFF" strokeWidth="4" strokeOpacity="0.22" />
        <path d="M232 68 L428 68" fill="none" stroke="#38BDF8" strokeWidth="1.6" strokeOpacity="0.65" />
        <path
          d="M232 68 L428 68"
          fill="none"
          stroke="#E0F2FE"
          strokeWidth="2.4"
          strokeDasharray="18 96"
          className={reducedMotion ? undefined : 'mecha-packet-flow'}
        />
        <circle cx="232" cy="68" r="3.5" fill="#38BDF8" />
        <circle cx="428" cy="68" r="3.5" fill="#38BDF8" />
      </g>

      {/* CENTER: Volumetric Energy Air-Gap Shield (Local) OR Parted Aperture + AES-256 Bridge (E2EE) */}
      {e2eeActive ? (
        <g>
          {/* Upper & Lower Parted Containment Pylons */}
          <line x1="330" y1="112" x2="330" y2="162" stroke="#10B981" strokeWidth="2.4" opacity="0.85" />
          <line x1="330" y1="226" x2="330" y2="256" stroke="#10B981" strokeWidth="2.4" opacity="0.85" />
          <polygon points="324,162 336,162 330,170" fill="#10B981" />
          <polygon points="324,226 336,226 330,218" fill="#10B981" />

          {/* Blazing Double-Rail Encrypted Optical Bridge */}
          <path d="M232 194 L428 194" fill="none" stroke="#10B981" strokeWidth="7" strokeOpacity="0.18" />
          <path d="M232 194 L428 194" fill="none" stroke="url(#e2eeBridge)" strokeWidth="2.2" />
          <path
            d="M232 194 L428 194"
            fill="none"
            stroke="#A7F3D0"
            strokeWidth="2.6"
            strokeDasharray="22 68"
            className={reducedMotion ? undefined : 'mecha-packet-flow'}
          />
          <circle cx="232" cy="194" r="3.5" fill="#10B981" />
          <circle cx="428" cy="194" r="3.5" fill="#10B981" />

          {/* Central Diamond AES-256 Cipher Gate Emblem */}
          <polygon
            points="330,176 352,194 330,212 308,194"
            fill="var(--obs-l0)"
            stroke="#34D399"
            strokeWidth="1.6"
          />
          <text
            x="330"
            y="197"
            textAnchor="middle"
            fontFamily="var(--font-mono)"
            fontSize="7.5"
            fontWeight="700"
            fill="#34D399"
          >
            GCM
          </text>
        </g>
      ) : (
        <g>
          {/* Volumetric Containment Energy Curtain */}
          <rect x="312" y="114" width="36" height="142" fill="url(#airgapField)" />
          <line x1="330" y1="114" x2="330" y2="256" stroke="#38BDF8" strokeWidth="2" strokeDasharray="7 5" />
          <line x1="322" y1="126" x2="322" y2="244" stroke="#38BDF8" strokeWidth="0.8" opacity="0.4" />
          <line x1="338" y1="126" x2="338" y2="244" stroke="#38BDF8" strokeWidth="0.8" opacity="0.4" />
          <polygon points="325,114 335,114 330,122" fill="#38BDF8" />
          <polygon points="325,256 335,256 330,248" fill="#38BDF8" />

          {/* Severed Local-Only Stub with Physical Ember Interlock */}
          <path d="M232 194 L314 194" fill="none" stroke="var(--obs-rim-muted)" strokeWidth="1.6" strokeDasharray="4 4" />
          <polygon
            points="330,178 346,194 330,210 314,194"
            fill="var(--obs-l0)"
            stroke="#F97316"
            strokeWidth="1.8"
          />
          <path d="M325 189 L335 199 M335 189 L325 199" fill="none" stroke="#F97316" strokeWidth="2" />
        </g>
      )}

      {/* ALL TYPOGRAPHY RENDERED LAST (Zero Clipping!) */}
      <text x="330" y="54" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fontWeight="700" letterSpacing="1.1" fill="var(--obs-accent)">
        DIRECT BYOK · ZERO PROXY
      </text>
      <text
        x="330"
        y="104"
        textAnchor="middle"
        fontFamily="var(--font-mono)"
        fontSize="9"
        fontWeight="700"
        letterSpacing="1.2"
        fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-accent)'}
      >
        {e2eeActive ? 'AES-256-GCM BRIDGE OPEN' : 'HARDWARE AIR-GAP SEALED'}
      </text>

      <text x="126" y="88" textAnchor="middle" fontFamily="var(--font-display)" fontSize="16" fontWeight="700" fill="var(--obs-ink)">
        Your Device
      </text>
      <text x="126" y="112" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="10" fontWeight="600" fill="var(--obs-accent)">
        IndexedDB Local Vault
      </text>
      <text x="126" y="134" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fill="var(--obs-ink-secondary)">
        Keys never leave browser
      </text>

      <text x="520" y="64" textAnchor="middle" fontFamily="var(--font-display)" fontSize="13.5" fontWeight="700" fill="var(--obs-ink)">
        Your AI Provider
      </text>
      <text x="520" y="84" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--obs-ink-secondary)">
        Browser-direct · BYOK
      </text>

      <text x="520" y="190" textAnchor="middle" fontFamily="var(--font-display)" fontSize="12" fontWeight="700" fill="var(--obs-ink)">
        Optional Encrypted Sync
      </text>
      <text
        x="520"
        y="210"
        textAnchor="middle"
        fontFamily="var(--font-mono)"
        fontSize="9.5"
        fontWeight="600"
        fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-ink-muted)'}
      >
        {e2eeActive ? 'AES-256-GCM active' : 'Disconnected · 0 bytes uploaded'}
      </text>
    </svg>
  );
};
