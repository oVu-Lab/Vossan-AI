import React, { useEffect, useRef } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import type { FeatureIconKey } from './featuresData';

/* -------------------------------------------------------------------------- */
/* Focal 3: Parametric Optical Prism & Wave-Interference Viewport (<canvas>)  */
/* Smoothly morphs over 380ms (easeOutExpo) across all 8 modules, 0fps idle.  */
/* -------------------------------------------------------------------------- */

interface OpticalPreset {
  arcSpread: number;
  ringScale: number;
  waveFreq: number;
  waveAmp: number;
  axisTilt: number;
  nodeCount: number;
  prismAngle: number;
  shapeMode: number;
  metrics: readonly [{ k: string; v: string }, { k: string; v: string }, { k: string; v: string }];
}

const OPTICAL_PRESETS: Record<FeatureIconKey, OpticalPreset> = {
  coach: {
    arcSpread: 1.85,
    ringScale: 0.88,
    waveFreq: 3.4,
    waveAmp: 22,
    axisTilt: -0.28,
    nodeCount: 5,
    prismAngle: 0.42,
    shapeMode: 0,
    metrics: [
      { k: 'Routing', v: 'Browser-direct' },
      { k: 'Context', v: 'Opt-in slices' },
      { k: 'Writes', v: 'Explicit approval' },
    ],
  },
  habits: {
    arcSpread: 2.35,
    ringScale: 0.96,
    waveFreq: 5.2,
    waveAmp: 15,
    axisTilt: 0.14,
    nodeCount: 7,
    prismAngle: 0.78,
    shapeMode: 2,
    metrics: [
      { k: 'Horizon', v: '91-day heatmap' },
      { k: 'Cadence', v: 'Daily & weekly' },
      { k: 'Storage', v: 'Local IndexedDB' },
    ],
  },
  goals: {
    arcSpread: 1.45,
    ringScale: 0.82,
    waveFreq: 2.2,
    waveAmp: 26,
    axisTilt: -0.44,
    nodeCount: 4,
    prismAngle: 1.05,
    shapeMode: 0,
    metrics: [
      { k: 'Structure', v: 'Milestones' },
      { k: 'Linking', v: 'Habits & tasks' },
      { k: 'Progress', v: 'Auto-calculated' },
    ],
  },
  planner: {
    arcSpread: 2.05,
    ringScale: 0.92,
    waveFreq: 4.1,
    waveAmp: 18,
    axisTilt: 0.0,
    nodeCount: 6,
    prismAngle: 0.22,
    shapeMode: 1,
    metrics: [
      { k: 'Scheduling', v: 'Time blocks' },
      { k: 'Offline', v: '100% local' },
      { k: 'Priority', v: 'Next-action sort' },
    ],
  },
  focus: {
    arcSpread: 2.75,
    ringScale: 1.0,
    waveFreq: 2.8,
    waveAmp: 14,
    axisTilt: 0.34,
    nodeCount: 3,
    prismAngle: 1.32,
    shapeMode: 3,
    metrics: [
      { k: 'Blocks', v: '25m / 50m / custom' },
      { k: 'Audio', v: 'Ambient sound' },
      { k: 'XP reward', v: 'On completion' },
    ],
  },
  workouts: {
    arcSpread: 1.65,
    ringScale: 0.86,
    waveFreq: 4.8,
    waveAmp: 24,
    axisTilt: -0.18,
    nodeCount: 6,
    prismAngle: 0.64,
    shapeMode: 1,
    metrics: [
      { k: 'Tracking', v: 'Sets & volume' },
      { k: 'History', v: 'Personal records' },
      { k: 'Hardware', v: 'No wearable needed' },
    ],
  },
  nutrition: {
    arcSpread: 2.20,
    ringScale: 0.90,
    waveFreq: 3.8,
    waveAmp: 19,
    axisTilt: 0.26,
    nodeCount: 5,
    prismAngle: 0.92,
    shapeMode: 2,
    metrics: [
      { k: 'Macros', v: 'Protein · Carbs · Fat' },
      { k: 'Entry', v: 'Photo or manual' },
      { k: 'Control', v: 'Review before save' },
    ],
  },
  breathing: {
    arcSpread: 2.90,
    ringScale: 0.98,
    waveFreq: 1.8,
    waveAmp: 28,
    axisTilt: 0.06,
    nodeCount: 4,
    prismAngle: 1.57,
    shapeMode: 3,
    metrics: [
      { k: 'Patterns', v: 'Box & 4-7-8' },
      { k: 'Reset', v: '90-second cycle' },
      { k: 'Privacy', v: 'Device only' },
    ],
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3.4);
}

function drawOpticalScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: {
    arcSpread: number;
    ringScale: number;
    waveFreq: number;
    waveAmp: number;
    axisTilt: number;
    nodeCount: number;
    prismAngle: number;
    shapeMode: number;
  },
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const baseR = Math.min(w * 0.34, h * 0.45) * s.ringScale;

  // 1. Subtle studio optical wash behind focal prism
  const wash = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseR * 1.9);
  if (isDark) {
    wash.addColorStop(0, 'rgba(29, 107, 255, 0.22)');
    wash.addColorStop(0.55, 'rgba(56, 189, 248, 0.06)');
    wash.addColorStop(1, 'rgba(4, 6, 10, 0)');
  } else {
    wash.addColorStop(0, 'rgba(15, 82, 232, 0.12)');
    wash.addColorStop(0.55, 'rgba(56, 189, 248, 0.04)');
    wash.addColorStop(1, 'rgba(244, 247, 252, 0)');
  }
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // 2. Calibrated horizontal & tilted optical datum axes
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(237, 247, 255, 0.10)' : 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(18, cy);
  ctx.lineTo(w - 18, cy);
  ctx.stroke();

  ctx.translate(cx, cy);
  ctx.rotate(s.axisTilt);
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(15, 82, 232, 0.20)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, 0);
  ctx.lineTo(w * 0.42, 0);
  ctx.stroke();
  ctx.restore();

  // 3. Caustic cobalt-to-ice interference filaments spanning full width
  const spanX = w - 40;
  const x0 = 20;
  const steps = 96;
  const waveGrad = ctx.createLinearGradient(x0, cy, x0 + spanX, cy);
  if (isDark) {
    waveGrad.addColorStop(0, 'rgba(29, 107, 255, 0.05)');
    waveGrad.addColorStop(0.28, 'rgba(29, 107, 255, 0.72)');
    waveGrad.addColorStop(0.50, 'rgba(237, 247, 255, 0.92)');
    waveGrad.addColorStop(0.72, 'rgba(56, 189, 248, 0.76)');
    waveGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
  } else {
    waveGrad.addColorStop(0, 'rgba(15, 82, 232, 0.05)');
    waveGrad.addColorStop(0.28, 'rgba(15, 82, 232, 0.65)');
    waveGrad.addColorStop(0.50, 'rgba(7, 9, 14, 0.86)');
    waveGrad.addColorStop(0.72, 'rgba(15, 82, 232, 0.65)');
    waveGrad.addColorStop(1, 'rgba(15, 82, 232, 0.05)');
  }

  for (let layer = 0; layer < 3; layer += 1) {
    const freqMul = 1 + layer * 0.45;
    const ampMul = layer === 0 ? 1 : layer === 1 ? 0.62 : 0.34;
    const phase = s.prismAngle * (layer + 1);
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps;
      const x = x0 + f * spanX;
      const env = Math.sin(f * Math.PI);
      const y = cy + Math.sin(f * Math.PI * 2 * s.waveFreq * freqMul + phase) * s.waveAmp * ampMul * env;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = layer === 0 ? waveGrad : isDark ? 'rgba(56, 189, 248, 0.30)' : 'rgba(15, 82, 232, 0.24)';
    ctx.lineWidth = layer === 0 ? 1.8 : 1.0;
    ctx.stroke();
  }

  // 4. Precision Vernier Tick Ring
  const outerR = baseR * 1.18;
  const ticks = 48;
  for (let i = 0; i < ticks; i += 1) {
    const ang = (i / ticks) * Math.PI * 2 + s.prismAngle * 0.25;
    const major = i % 6 === 0;
    const r0 = outerR;
    const r1 = outerR + (major ? 7 : 3.5);
    ctx.strokeStyle = major
      ? isDark
        ? 'rgba(56, 189, 248, 0.68)'
        : 'rgba(15, 82, 232, 0.64)'
      : isDark
        ? 'rgba(237, 247, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = major ? 1.2 : 0.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  // 5. Calibrated Refraction Arcs
  ctx.save();
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = isDark ? '#38BDF8' : '#0F52E8';
  ctx.beginPath();
  ctx.arc(cx, cy, baseR, s.prismAngle - s.arcSpread * 0.5, s.prismAngle + s.arcSpread * 0.5);
  ctx.stroke();

  ctx.lineWidth = 1.4;
  ctx.strokeStyle = isDark ? 'rgba(237, 247, 255, 0.72)' : 'rgba(7, 9, 14, 0.68)';
  ctx.beginPath();
  ctx.arc(
    cx,
    cy,
    baseR * 0.74,
    s.prismAngle + Math.PI - s.arcSpread * 0.42,
    s.prismAngle + Math.PI + s.arcSpread * 0.42,
  );
  ctx.stroke();

  ctx.lineWidth = 1;
  ctx.strokeStyle = isDark ? 'rgba(29, 107, 255, 0.46)' : 'rgba(15, 82, 232, 0.34)';
  ctx.beginPath();
  ctx.arc(cx, cy, baseR * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 6. Real-Time 3D-Projected Module-Specific Architectural Geometry (Blinn-Phong studio key/rim)
  const coreR = baseR * 0.58;
  const modeIdx = Math.round(s.shapeMode);
  if (modeIdx === 1) {
    // 3D Cantilevered Time-Block Obsidian Slabs (Planner / Workouts)
    for (let si = -1; si <= 1; si += 1) {
      const yOff = si * coreR * 0.56;
      const xShift = si * coreR * 0.34;
      const slabW = coreR * (1.28 - Math.abs(si) * 0.16);
      const slabH = coreR * 0.24;
      ctx.save();
      ctx.translate(cx + xShift, cy + yOff);
      ctx.transform(1, -0.14, -0.28, 0.92, 0, 0);
      const sg = ctx.createLinearGradient(-slabW, -slabH, slabW, slabH);
      if (isDark) {
        sg.addColorStop(0, si === 0 ? 'rgba(56, 189, 248, 0.42)' : 'rgba(29, 107, 255, 0.28)');
        sg.addColorStop(0.55, 'rgba(10, 16, 28, 0.92)');
        sg.addColorStop(1, 'rgba(4, 7, 13, 0.96)');
      } else {
        sg.addColorStop(0, si === 0 ? 'rgba(15, 82, 232, 0.26)' : 'rgba(255, 255, 255, 0.94)');
        sg.addColorStop(1, 'rgba(212, 224, 240, 0.92)');
      }
      ctx.fillStyle = sg;
      ctx.fillRect(-slabW, -slabH, slabW * 2, slabH * 2);
      ctx.strokeStyle = si === 0 ? (isDark ? '#EDF7FF' : '#0F52E8') : (isDark ? 'rgba(56, 189, 248, 0.65)' : 'rgba(15, 82, 232, 0.45)');
      ctx.lineWidth = si === 0 ? 1.5 : 1.1;
      ctx.strokeRect(-slabW, -slabH, slabW * 2, slabH * 2);
      ctx.restore();
    }
  } else if (modeIdx === 2) {
    // 3D Hexagonal Crystal Lattice Cluster (Habits / Nutrition)
    const hexR = coreR * 0.96;
    ctx.save();
    ctx.translate(cx, cy);
    for (let ring = 0; ring < 2; ring += 1) {
      const r = ring === 0 ? hexR : hexR * 0.56;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + s.prismAngle * 0.5;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r * 0.72;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = ring === 0 ? (isDark ? 'rgba(10, 18, 34, 0.76)' : 'rgba(226, 236, 248, 0.84)') : (isDark ? 'rgba(29, 107, 255, 0.34)' : 'rgba(15, 82, 232, 0.18)');
      ctx.fill();
      ctx.strokeStyle = ring === 0 ? (isDark ? 'rgba(56, 189, 248, 0.72)' : 'rgba(15, 82, 232, 0.58)') : (isDark ? '#EDF7FF' : '#0F52E8');
      ctx.lineWidth = ring === 0 ? 1.2 : 1.5;
      ctx.stroke();
    }
    ctx.restore();
  } else if (modeIdx === 3) {
    // 3D Dual-Gimbal Chronometer Aperture (Focus / Breathing)
    ctx.save();
    ctx.translate(cx, cy);
    for (let g = 0; g < 2; g += 1) {
      ctx.save();
      ctx.rotate(g === 0 ? s.prismAngle * 0.6 : -s.prismAngle * 0.5 + 0.9);
      ctx.scale(1, g === 0 ? 0.44 : 0.68);
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 1.18, 0, Math.PI * 2);
      ctx.strokeStyle = g === 0 ? (isDark ? '#38BDF8' : '#0F52E8') : (isDark ? 'rgba(237, 247, 255, 0.72)' : 'rgba(15, 23, 42, 0.55)');
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  if (modeIdx === 0 || modeIdx === 3) {
  const prismScale = modeIdx === 3 ? 0.55 : 1.0;
  const rotY = s.prismAngle * 1.15;
  const rotX = 0.38 + s.axisTilt * 0.7;
  const verts3D: [number, number, number][] = [
    [0, -coreR * 1.28 * prismScale, 0],
    [coreR * 0.86, -coreR * 0.08, coreR * 0.56],
    [-coreR * 0.78, -coreR * 0.12, coreR * 0.64],
    [-coreR * 0.84, coreR * 0.08, -coreR * 0.56],
    [coreR * 0.78, coreR * 0.12, -coreR * 0.64],
    [0, coreR * 1.28 * prismScale, 0],
  ];
  const cyR = Math.cos(rotY);
  const syR = Math.sin(rotY);
  const cxR = Math.cos(rotX);
  const sxR = Math.sin(rotX);
  const proj = verts3D.map(([x, y, z]) => {
    const x1 = x * cyR + z * syR;
    const z1 = -x * syR + z * cyR;
    const y2 = y * cxR - z1 * sxR;
    const z2 = y * sxR + z1 * cxR;
    const sc = 420 / Math.max(120, 420 - z2);
    return [cx + x1 * sc, cy + y2 * sc, z2, x1, y2] as const;
  });
  const faces: [number, number, number][] = [
    [0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4],
    [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1],
  ];
  const sortedFaces = faces
    .map((f) => {
      const a = proj[f[0]];
      const b = proj[f[1]];
      const c = proj[f[2]];
      const ux = b[3] - a[3], uy = b[4] - a[4], uz = b[2] - a[2];
      const vx = c[3] - a[3], vy = c[4] - a[4], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const avgZ = (a[2] + b[2] + c[2]) / 3;
      return { a, b, c, nx, ny, nz, avgZ };
    })
    .filter((f) => f.nz > -0.15)
    .sort((p1, p2) => p1.avgZ - p2.avgZ);

  for (const f of sortedFaces) {
    const ndl = Math.max(0, f.nx * -0.55 + f.ny * -0.68 + f.nz * 0.48);
    const spec = Math.pow(Math.max(0, f.nx * -0.35 + f.ny * -0.45 + f.nz * 0.82), 14);
    ctx.beginPath();
    ctx.moveTo(f.a[0], f.a[1]);
    ctx.lineTo(f.b[0], f.b[1]);
    ctx.lineTo(f.c[0], f.c[1]);
    ctx.closePath();
    if (isDark) {
      const r = Math.min(255, Math.round(8 + ndl * 24 + spec * 155));
      const g = Math.min(255, Math.round(14 + ndl * 52 + spec * 195));
      const b = Math.min(255, Math.round(28 + ndl * 110 + spec * 235));
      ctx.fillStyle = `rgba(${r},${g},${b},0.92)`;
      ctx.strokeStyle = ndl > 0.4 ? 'rgba(237, 247, 255, 0.85)' : 'rgba(56, 189, 248, 0.48)';
    } else {
      const r = Math.min(255, Math.round(206 + ndl * 44 + spec * 20));
      const g = Math.min(255, Math.round(218 + ndl * 34 + spec * 20));
      const b = Math.min(255, Math.round(236 + ndl * 18 + spec * 16));
      ctx.fillStyle = `rgba(${r},${g},${b},0.94)`;
      ctx.strokeStyle = ndl > 0.4 ? 'rgba(15, 82, 232, 0.72)' : 'rgba(15, 23, 42, 0.28)';
    }
    ctx.fill();
    ctx.lineWidth = 1.15;
    ctx.stroke();
  }
  }

  // 7. Harmonic Load Vectors & Lock-On Focal Nodes
  const nNodes = Math.max(3, Math.round(s.nodeCount));
  for (let i = 0; i < nNodes; i += 1) {
    const f = (i + 0.5) / nNodes;
    const ang = s.prismAngle + f * Math.PI * 2;
    const rad = i % 2 === 0 ? baseR : baseR * 0.74;
    const nx = cx + Math.cos(ang) * rad;
    const ny = cy + Math.sin(ang) * rad;

    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(15, 82, 232, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * (coreR * 1.15), cy + Math.sin(ang) * (coreR * 1.15));
    ctx.lineTo(nx, ny);
    ctx.stroke();

    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i === 0 ? (isDark ? '#EDF7FF' : '#07090E') : isDark ? '#38BDF8' : '#0F52E8';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }
}

export const ModuleArmamentSchematic: React.FC<{ icon: FeatureIconKey; code: string }> = ({ icon }) => {
  const reducedMotion = useReducedMotionSafe();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const preset = OPTICAL_PRESETS[icon] ?? OPTICAL_PRESETS.coach;

  const stateRef = useRef({
    arcSpread: preset.arcSpread,
    ringScale: preset.ringScale,
    waveFreq: preset.waveFreq,
    waveAmp: preset.waveAmp,
    axisTilt: preset.axisTilt,
    nodeCount: preset.nodeCount,
    prismAngle: preset.prismAngle,
    shapeMode: preset.shapeMode,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const start = { ...stateRef.current };
    const target = OPTICAL_PRESETS[icon] ?? OPTICAL_PRESETS.coach;
    const dur = reducedMotion ? 0 : 380;
    const t0 = performance.now();
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 520));
      const cssH = Math.max(240, Math.round(rect.height || 360));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = easeOutExpo(rawT);
      const cur = {
        arcSpread: lerp(start.arcSpread, target.arcSpread, e),
        ringScale: lerp(start.ringScale, target.ringScale, e),
        waveFreq: lerp(start.waveFreq, target.waveFreq, e),
        waveAmp: lerp(start.waveAmp, target.waveAmp, e),
        axisTilt: lerp(start.axisTilt, target.axisTilt, e),
        nodeCount: lerp(start.nodeCount, target.nodeCount, e),
        prismAngle: lerp(start.prismAngle, target.prismAngle, e),
        shapeMode: lerp(start.shapeMode, target.shapeMode, e),
      };
      stateRef.current = cur;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawOpticalScene(ctx, cssW, cssH, cur, isDark);
      ctx.restore();

      if (rawT < 1 && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    const onResize = () => {
      if (!rafId) renderFrame(performance.now());
    };
    const obs = new MutationObserver(() => {
      if (!rafId) renderFrame(performance.now());
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      obs.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [icon, reducedMotion]);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative w-full h-[248px] lg:h-[344px]">
        <canvas
          ref={canvasRef}
          data-testid="modules-optical-canvas"
          aria-hidden="true"
          className="block w-full h-full"
        />
      </div>

      {/* 3 Ultra-Clean Open-Air Metric Columns */}
      <div className="pt-4 border-t border-[var(--obs-hairline)] grid grid-cols-3 gap-4">
        {preset.metrics.map((m) => (
          <div key={m.k} className="flex flex-col gap-0.5">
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
/* Clean Architectural Air-Gap Schematic for #privacy (Zero Box Clutter!)     */
/* -------------------------------------------------------------------------- */
export const PrivacyVaultSchematic: React.FC<{
  mode: 'local' | 'e2ee';
  reducedMotion: boolean;
}> = ({ mode, reducedMotion }) => {
  const e2eeActive = mode === 'e2ee';
  return (
    <svg
      viewBox="0 0 640 260"
      data-testid="privacy-airgap-svg"
      className="w-full h-auto"
      role="img"
      aria-labelledby="privacy-diagram-desc"
    >
      <desc id="privacy-diagram-desc">
        Architectural fault-line air-gap diagram showing your local device vault with a direct upper BYOK path to your AI provider and an angled air-gap boundary separating optional encrypted sync.
      </desc>

      {/* Left: Cleaved Obsidian Device Monolith (x=8..224 -> leaves wide 208px clear center gutter!) */}
      <polygon
        points="24,36 224,36 224,208 206,226 8,226 8,54"
        fill="var(--obs-l1)"
        stroke="#38BDF8"
        strokeWidth="1.4"
      />
      <line x1="24" y1="36" x2="224" y2="36" stroke="#EDF7FF" strokeWidth="1" opacity="0.65" />
      <rect x="16" y="66" width="3" height="126" fill="#1D6BFF" />

      {/* Upper-Right: Your AI Provider (x=432..632) */}
      <polygon
        points="446,32 632,32 632,86 618,100 432,100 432,46"
        fill="var(--obs-l1)"
        stroke="var(--obs-rim-muted)"
        strokeWidth="1.2"
      />

      {/* Lower-Right: Optional Encrypted Sync (x=432..632) */}
      <polygon
        points="446,150 632,150 632,212 618,226 432,226 432,164"
        fill="var(--obs-l1)"
        stroke={e2eeActive ? '#00E599' : 'var(--obs-hairline)'}
        strokeWidth="1.3"
        strokeDasharray={e2eeActive ? undefined : '5 5'}
        opacity={e2eeActive ? 1 : 0.72}
      />

      {/* Upper Direct BYOK Conduit (strictly above fault line: y = 66, spans wide 208px clear gutter!) */}
      <path d="M224 66 L432 66" fill="none" stroke="#1D6BFF" strokeWidth="1.6" strokeOpacity="0.48" />
      <path
        d="M224 66 L432 66"
        fill="none"
        stroke="#38BDF8"
        strokeWidth="2.2"
        strokeDasharray="18 110"
        className={reducedMotion ? undefined : 'mecha-packet-flow'}
      />

      {/* Angled Fault-Line Air-Gap Boundary: solid closed barrier in local mode, opens clean 44px aperture in E2EE mode (0 intersections!) */}
      {e2eeActive ? (
        <>
          <line x1="348" y1="114" x2="333" y2="164" stroke="#00E599" strokeWidth="1.6" opacity="0.72" />
          <line x1="320" y1="208" x2="308" y2="246" stroke="#00E599" strokeWidth="1.6" opacity="0.72" />
          <circle cx="333" cy="164" r="2.5" fill="#00E599" />
          <circle cx="320" cy="208" r="2.5" fill="#00E599" />
        </>
      ) : (
        <>
          <line x1="348" y1="114" x2="308" y2="246" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="6 5" opacity="0.88" />
          <circle cx="348" cy="114" r="2.5" fill="#38BDF8" opacity="0.85" />
          <circle cx="308" cy="246" r="2.5" fill="#38BDF8" opacity="0.85" />
        </>
      )}

      {/* Lower Optional Sync Conduit (Continuous glowing bridge through open aperture in E2EE, severed stub in Local mode) */}
      {e2eeActive ? (
        <>
          <path d="M224 188 L432 188" fill="none" stroke="#00E599" strokeWidth="2" strokeOpacity="0.45" />
          <path
            d="M224 188 L432 188"
            fill="none"
            stroke="#34F5B4"
            strokeWidth="2.6"
            strokeDasharray="22 74"
            className={reducedMotion ? undefined : 'mecha-packet-flow'}
          />
          <circle cx="306" cy="188" r="3.5" fill="#00E599" />
          <circle cx="350" cy="188" r="3.5" fill="#00E599" />
        </>
      ) : (
        <>
          <path d="M224 188 L308 188" fill="none" stroke="var(--obs-rim-muted)" strokeWidth="1.5" strokeDasharray="4 5" />
        <g>
          <circle cx="308" cy="188" r="8" fill="var(--obs-l0)" stroke="#FF5A1F" strokeWidth="1.5" />
          <path d="M304 184 L312 192" fill="none" stroke="#FF5A1F" strokeWidth="1.8" />
          <path d="M312 184 L304 192" fill="none" stroke="#FF5A1F" strokeWidth="1.8" />
        </g>
        </>
      )}

      {/* All Typography Rendered LAST (Guaranteed Zero Clipping!) */}
      <text x="328" y="52" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fontWeight="700" letterSpacing="1.1" fill="var(--obs-accent)">
        DIRECT BYOK · ZERO PROXY
      </text>
      <text x="328" y="106" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fontWeight="700" letterSpacing="1.2" fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-accent)'}>
        {e2eeActive ? 'ENCRYPTED BRIDGE' : 'FAULT-LINE AIR-GAP'}
      </text>

      <text x="118" y="110" textAnchor="middle" fontFamily="var(--font-display)" fontSize="15.5" fontWeight="700" fill="var(--obs-ink)">
        Your Device
      </text>
      <text x="118" y="134" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="10" fill="var(--obs-accent)">
        IndexedDB · All 8 Modules
      </text>
      <text x="118" y="160" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fill="var(--obs-ink-muted)">
        Key never leaves browser
      </text>

      <text x="532" y="62" textAnchor="middle" fontFamily="var(--font-display)" fontSize="13.5" fontWeight="700" fill="var(--obs-ink)">
        Your AI Provider
      </text>
      <text x="532" y="81" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--obs-ink-secondary)">
        Browser-direct · BYOK
      </text>

      <text x="532" y="182" textAnchor="middle" fontFamily="var(--font-display)" fontSize="13.5" fontWeight="700" fill="var(--obs-ink)">
        Optional Encrypted Sync
      </text>
      <text x="532" y="202" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9.5" fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-ink-muted)'}>
        {e2eeActive ? 'AES-256-GCM active' : 'Disconnected · 0 bytes uploaded'}
      </text>
    </svg>
  );
};
