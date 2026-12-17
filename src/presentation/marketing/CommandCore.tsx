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
  kind: 'shell-outer' | 'shell-bevel' | 'shell-inner' | 'core';
}

interface ShellDef {
  verts: readonly Vec3[];
  faces: readonly FaceDef[];
  splitDir: Vec3;
}

// Build one beveled 3D obsidian armor quadrant shell (closed solid volume with outer, bevel & inner faces)
function buildArmorShell(sx: 1 | -1, sy: 1 | -1): ShellDef {
  const ox = sx;
  const oy = sy;
  // Asymmetric sculptural silhouette: taller along vertical axis, sharp chamfered outer corners
  const outerW = 74;
  const outerH = 104;
  const innerGap = 5;
  const zFront = 40;
  const zMid = 26;
  const zBack = -30;

  const verts: Vec3[] = [
    // 0..4 Front beveled outer crest (5 points forming chamfered armor plate)
    [ox * innerGap, oy * innerGap, zFront],
    [ox * (outerW * 0.72), oy * innerGap, zFront - 6],
    [ox * (outerW * 0.88), oy * (outerH * 0.44), zMid + 4],
    [ox * (outerW * 0.56), oy * (outerH * 0.86), zMid - 2],
    [ox * innerGap, oy * (outerH * 0.94), zFront - 10],
    // 5..9 Outer side chamfer skirt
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

  // Ensure outward CCW winding regardless of quadrant reflection (ox * oy)
  const flip = ox * oy < 0;
  const f = (idxs: number[], kind: FaceDef['kind']): FaceDef => ({
    verts: flip ? [...idxs].reverse() : idxs,
    kind,
  });

  const faces: FaceDef[] = [
    // Sculpted front crown faces
    f([0, 1, 2, 3, 4], 'shell-outer'),
    // Sharp 45-deg CNC bevel facets catching studio strip speculars
    f([1, 5, 6, 2], 'shell-bevel'),
    f([2, 6, 7, 3], 'shell-bevel'),
    f([3, 7, 8, 4], 'shell-bevel'),
    // Side walls to back
    f([5, 10, 11, 6], 'shell-outer'),
    f([6, 11, 12, 7], 'shell-outer'),
    f([7, 12, 13, 8], 'shell-outer'),
    // Inner seam walls facing the cobalt core
    f([0, 9, 10, 1], 'shell-inner'),
    f([0, 4, 8, 13, 9], 'shell-inner'),
    f([1, 10, 5], 'shell-bevel'),
    // Back face
    f([9, 13, 12, 11, 10], 'shell-outer'),
  ];

  const splitDir: Vec3 = [ox * 0.82, oy * 0.76, ox * oy > 0 ? 0.36 : -0.22];
  return { verts, faces, splitDir };
}

const ARMOR_SHELLS: readonly ShellDef[] = [
  buildArmorShell(-1, -1), // Upper-Left
  buildArmorShell(1, -1),  // Upper-Right
  buildArmorShell(-1, 1),  // Lower-Left
  buildArmorShell(1, 1),   // Lower-Right
];

// Inner faceted Electric-Cobalt / Ice-White Energy Prism Core (elongated bipyramid crystal)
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

const CORE_FACES: readonly number[][] = [
  [0, 5, 2],
  [0, 2, 3],
  [0, 3, 4],
  [0, 4, 5],
  [2, 5, 9],
  [2, 9, 6],
  [3, 2, 6],
  [3, 6, 7],
  [4, 3, 7],
  [4, 7, 8],
  [5, 4, 8],
  [5, 8, 9],
  [1, 9, 8],
  [1, 8, 7],
  [1, 7, 6],
  [1, 6, 9],
];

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
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.43;
  const cy = h * 0.50;
  const scaleFactor = Math.min(w, h) / 410;
  const fov = 560 * scaleFactor;
  const camZ = 420;

  // Soft grounded obsidian ambient floor shadow below the floating sculpture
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

  // Internal cobalt energy aura peeking through seams (intensifies cleanly when split open)
  const auraR = (54 + split * 62) * scaleFactor;
  const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraR);
  const [tr, tg, tb] = coreTint;
  aura.addColorStop(0, `rgba(244, 250, 255, ${(0.24 + split * 0.42).toFixed(3)})`);
  aura.addColorStop(0.36, `rgba(${tr}, ${tg}, ${tb}, ${(0.22 + split * 0.36).toFixed(3)})`);
  aura.addColorStop(0.72, `rgba(29, 107, 255, ${(0.08 + split * 0.14).toFixed(3)})`);
  aura.addColorStop(1, 'rgba(29, 107, 255, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
  ctx.fill();

  // Studio lights
  const Lkey = norm([-0.58, -0.66, 0.72]);
  const Lrim = norm([0.64, 0.24, 0.62]);
  const V: Vec3 = [0, 0, 1];
  const Hkey = norm([Lkey[0] + V[0], Lkey[1] + V[1], Lkey[2] + V[2]]);
  const Hrim = norm([Lrim[0] + V[0], Lrim[1] + V[1], Lrim[2] + V[2]]);

  interface DrawPoly {
    pts: [number, number][];
    zAvg: number;
    fill: string;
    stroke: string;
    strokeWidth: number;
  }
  const polys: DrawPoly[] = [];

  const project = (p3: Vec3): { x: number; y: number; z: number } => {
    const z = p3[2] * scaleFactor;
    const persp = fov / Math.max(120, camZ - z);
    return {
      x: cx + p3[0] * scaleFactor * persp,
      y: cy + p3[1] * scaleFactor * persp,
      z,
    };
  };

  // 1. Inner faceted Electric-Cobalt / Ice-White Crystal Core
  const coreWorld = CORE_VERTS.map((v) => {
    const spun = rotVec(v, 0.18, coreSpin, 0.12);
    return rotVec(spun, rx, ry, 0.08);
  });

  for (const idxs of CORE_FACES) {
    const p0 = coreWorld[idxs[0]];
    const p1 = coreWorld[idxs[1]];
    const p2 = coreWorld[idxs[2]];
    const N = norm(cross(sub(p1, p0), sub(p2, p0)));
    if (N[2] < -0.15) continue;

    const ndl = Math.max(0, dot(N, Lkey));
    const spec = Math.pow(Math.max(0, dot(N, Hkey)), 24);
    const k = Math.min(1, 0.35 + ndl * 0.55 + split * 0.25);

    const r = clampByte(24 + tr * k * 0.85 + spec * 180);
    const g = clampByte(82 + tg * k * 0.85 + spec * 165);
    const b = clampByte(196 + tb * k * 0.45 + spec * 90);

    const projected = idxs.map((i) => project(coreWorld[i]));
    const zAvg = projected.reduce((acc, q) => acc + q.z, 0) / projected.length;
    polys.push({
      pts: projected.map((q) => [q.x, q.y]),
      zAvg,
      fill: `rgb(${r}, ${g}, ${b})`,
      stroke: `rgba(244, 250, 255, ${(0.55 + spec * 0.45).toFixed(3)})`,
      strokeWidth: 1.0,
    });
  }

  // 2. Four Interlocking 3D Cut-Obsidian Armor Shells (gleaming jet-black glass in BOTH Dark & Light!)
  const splitDist = split * 30;
  for (const shell of ARMOR_SHELLS) {
    const offset: Vec3 = [
      shell.splitDir[0] * splitDist,
      shell.splitDir[1] * splitDist,
      shell.splitDir[2] * splitDist,
    ];
    const worldVerts = shell.verts.map((v) => {
      const shifted: Vec3 = [v[0] + offset[0], v[1] + offset[1], v[2] + offset[2]];
      return rotVec(shifted, rx, ry, -0.06);
    });

    for (const face of shell.faces) {
      const p0 = worldVerts[face.verts[0]];
      const p1 = worldVerts[face.verts[1]];
      const p2 = worldVerts[face.verts[2]];
      const N = norm(cross(sub(p1, p0), sub(p2, p0)));
      // Backface cull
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
        // Inner seam wall catches vivid cobalt/cryo bounce light from the crystal core
        const bounce = 0.25 + split * 0.55 + ndlRim * 0.2;
        r = clampByte(7 + 28 * bounce + specRim * 60);
        g = clampByte(16 + 112 * bounce + specRim * 95);
        b = clampByte(34 + 210 * bounce + specRim * 110);
      } else if (face.kind === 'shell-bevel') {
        // Sharp 45-deg CNC bevel catches high-contrast studio strip reflection
        r = clampByte(10 + ndlKey * 28 + specKey * 232 + fresnel * 20);
        g = clampByte(14 + ndlKey * 40 + specKey * 242 + specRim * 64 + fresnel * 54);
        b = clampByte(22 + ndlKey * 66 + specKey * 250 + specRim * 124 + fresnel * 110);
      } else {
        // Primary volcanic jet-black cut-obsidian glass face (low saturation, razor studio specular)
        r = clampByte(4 + ndlKey * 12 + specKey * 210 + fresnel * 10);
        g = clampByte(5 + ndlKey * 16 + specKey * 224 + specRim * 32 + fresnel * 22);
        b = clampByte(8 + ndlKey * 24 + specKey * 245 + specRim * 76 + fresnel * 48);
      }

      const projected = face.verts.map((i) => project(worldVerts[i]));
      const zAvg = projected.reduce((acc, q) => acc + q.z, 0) / projected.length;

      // Crisp cold-white / cobalt specular knife-edge on bevels & light-facing silhouettes
      const edgeHighlight = face.kind === 'shell-bevel' ? 0.55 + ndlKey * 0.42 : 0.18 + fresnel * 0.52;
      const stroke =
        face.kind === 'shell-inner'
          ? `rgba(46, 230, 255, ${(0.45 + split * 0.45).toFixed(3)})`
          : face.kind === 'shell-bevel'
            ? `rgba(244, 250, 255, ${Math.min(0.95, edgeHighlight).toFixed(3)})`
            : isDark
              ? `rgba(56, 189, 248, ${(0.22 + edgeHighlight * 0.35).toFixed(3)})`
              : `rgba(15, 82, 232, ${(0.34 + edgeHighlight * 0.4).toFixed(3)})`;

      polys.push({
        pts: projected.map((q) => [q.x, q.y]),
        zAvg,
        fill: `rgb(${r}, ${g}, ${b})`,
        stroke,
        strokeWidth: face.kind === 'shell-bevel' ? 1.25 : 0.9,
      });
    }
  }

  // Painter's algorithm sort (back to front)
  polys.sort((a, b) => a.zAvg - b.zAvg);

  ctx.lineJoin = 'round';
  for (const poly of polys) {
    ctx.beginPath();
    poly.pts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = poly.fill;
    ctx.fill();
    ctx.strokeStyle = poly.stroke;
    ctx.lineWidth = poly.strokeWidth;
    ctx.stroke();
  }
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

  // Mutable animation state inside refs so pointer/split/spin run smoothly & sleep at 0fps idle
  const animRef = useRef({
    rx: -0.22,
    ry: 0.34,
    tgtRx: -0.22,
    tgtRy: 0.34,
    split: 0,
    tgtSplit: 0,
    coreSpin: 0.4,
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
      renderMonolithFrame(
        ctx,
        cssW,
        cssH,
        state.rx,
        state.ry,
        state.split,
        state.coreSpin,
        darkNow,
        state.coreTint,
      );
      ctx.restore();

      if (needsMore && !document.hidden) {
        state.rafId = requestAnimationFrame(tick);
      } else {
        state.lastTs = 0;
      }
    };

    state.rafId = requestAnimationFrame(tick);
  }, [reducedMotion]);

  // Sync theme & initial draw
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

  // Sync open/channel state to 3D monolith animation
  useEffect(() => {
    const state = animRef.current;
    state.tgtSplit = isOpen ? 1 : 0;
    state.coreTint = activeChannel.coreTint;
    if (isOpen && !reducedMotion) {
      state.spinUntil = performance.now() + 3500;
    }
    scheduleDraw();
  }, [isOpen, activeChannel, reducedMotion, scheduleDraw]);

  // Fine-pointer 3D rotation tracking (zero React setState, sleeps at 0fps when settled)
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
      className={`relative mx-auto w-full max-w-md select-none transition-opacity duration-300 ${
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
          {/* Subtle open-space axis hairlines */}
          <line x1="28" y1="206" x2="420" y2="206" stroke="var(--obs-hairline)" strokeWidth="1" strokeDasharray="3 6" />
          <line x1="224" y1="24" x2="224" y2="388" stroke="var(--obs-hairline)" strokeWidth="1" strokeDasharray="3 6" />

          {/* Open corner + optical registration crosshairs */}
          {[
            [24, 24],
            [426, 24],
            [24, 384],
            [426, 384],
          ].map(([cx, cy], idx) => (
            <g key={idx} stroke="var(--obs-rim-muted)" strokeWidth="1.2">
              <line x1={cx - 6} y1={cy} x2={cx + 6} y2={cy} />
              <line x1={cx} y1={cy - 6} x2={cx} y2={cy + 6} />
            </g>
          ))}

          {/* Calibrated vertical millimeter vernier rail along outer right margin */}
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

          {/* Bent 1px optical leader line connecting upper-right telemetry callout to monolith edge */}
          <polyline
            points="244,126 286,74 328,74"
            fill="none"
            stroke="var(--obs-accent)"
            strokeOpacity={isOpen ? '0.88' : '0.45'}
            strokeWidth="1.1"
          />
          <circle cx="244" cy="126" r="2.5" fill="var(--obs-accent)" />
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

        {/* Z-Plane 2A: Floating Upper-Right Optical Telemetry Callout (Never Blocks Core) */}
        <div
          data-testid="armor-vault-readout"
          className="pointer-events-none absolute top-4 right-4 z-20 flex flex-col items-end text-right"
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

        {/* Z-Plane 2B: Overlapping Machined Obsidian Blade Switchgear (Breaking Lower-Left Stage Edge) */}
        <div className="obs-stack-tight relative sm:absolute sm:bottom-2 sm:-left-4 z-30 mt-4 sm:mt-0 grid grid-cols-3 w-full sm:w-80">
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
                className="obs-blade-switch p-3 text-left cursor-pointer"
              >
                <div className="obs-stack-micro flex items-center justify-between">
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
                </div>
                <p className="mt-2 font-display text-sm sm:text-base font-extrabold tabular-nums leading-none">
                  {ch.value}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default CommandCore;
