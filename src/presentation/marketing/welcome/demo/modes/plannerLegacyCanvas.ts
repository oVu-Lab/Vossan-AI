import type { ConsoleTask } from '../engine/demoEngine';
import {
  buildBeveledPrism,
  clampByte,
  projectPoint,
  rotatePoint,
  shadeObsidianFace,
  type DrawablePoly,
  type Vec3,
} from '../legacyCanvasMath';

export function drawPlannerPrismScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tasks: readonly ConsoleTask[],
  progressArr: readonly number[],
  sweepArr: readonly number[],
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.50;
  const maxR = Math.min(w, h) * 0.42;
  const visibleCount = Math.min(3, tasks.length);
  const doneCount = progressArr.slice(0, visibleCount).reduce((acc, p) => acc + (p > 0.5 ? 1 : 0), 0);

  // 1. Volumetric cobalt-cryo studio backlight inside astrolabe
  const bgGlow = ctx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR * 1.18);
  if (isDark) {
    bgGlow.addColorStop(0, `rgba(56, 189, 248, ${(0.24 + doneCount * 0.06).toFixed(3)})`);
    bgGlow.addColorStop(0.42, `rgba(29, 107, 255, ${(0.16 + doneCount * 0.04).toFixed(3)})`);
    bgGlow.addColorStop(0.80, 'rgba(5, 10, 22, 0.32)');
    bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    bgGlow.addColorStop(0, 'rgba(15, 82, 232, 0.16)');
    bgGlow.addColorStop(0.55, 'rgba(56, 189, 248, 0.07)');
    bgGlow.addColorStop(1, 'rgba(15, 82, 232, 0)');
  }
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  // 2. Machined outer obsidian bezel ring + 48 polar vernier ticks
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 1.05, 0, Math.PI * 2);
  ctx.strokeStyle = isDark ? 'rgba(148, 179, 219, 0.22)' : 'rgba(15, 23, 42, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = maxR * (major ? 0.96 : 1.0);
    const r1 = maxR * 1.05;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.strokeStyle = major
      ? (isDark ? 'rgba(56, 189, 248, 0.68)' : 'rgba(15, 82, 232, 0.62)')
      : (isDark ? 'rgba(148, 179, 219, 0.24)' : 'rgba(15, 23, 42, 0.18)');
    ctx.lineWidth = major ? 1.5 : 0.8;
    ctx.stroke();
  }

  // Subtle orthogonal optical crosshairs
  ctx.setLineDash([3, 6]);
  ctx.strokeStyle = isDark ? 'rgba(148, 179, 219, 0.15)' : 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - maxR * 1.12, cy);
  ctx.lineTo(cx + maxR * 1.12, cy);
  ctx.moveTo(cx, cy - maxR * 1.10);
  ctx.lineTo(cx, cy + maxR * 1.10);
  ctx.stroke();
  ctx.setLineDash([]);

  // 3. Three Concentric Orbital Mission Vector Tracks (zero PowerPoint bars!)
  const ringRadii = [maxR * 0.49, maxR * 0.70, maxR * 0.90];
  const baseAngles = [-Math.PI * 0.76, -Math.PI * 0.16, Math.PI * 0.42];
  for (let i = 0; i < visibleCount; i++) {
    const r = ringRadii[i];
    const p = Math.max(0, Math.min(1, progressArr[i] ?? 0));
    const sw = sweepArr[i] ?? 0;
    const startAng = baseAngles[i];
    const span = Math.PI * (0.50 + p * 0.98);

    // Recessed obsidian track
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = isDark ? 'rgba(12, 20, 36, 0.90)' : 'rgba(191, 205, 226, 0.78)';
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = isDark ? 'rgba(148, 179, 219, 0.18)' : 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Energized orbital plasma vector arc
    const arcColor = p > 0.5
      ? (isDark ? '#00E599' : '#047857')
      : (isDark ? '#38BDF8' : '#0F52E8');

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAng, startAng + span);
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = p > 0.5 ? 4.4 : 2.4;
    ctx.shadowColor = arcColor;
    ctx.shadowBlur = p > 0.5 ? 14 : 6;
    ctx.stroke();
    ctx.restore();

    if (sw > 0.01 && sw < 0.99) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng + span * sw - 0.35, startAng + span * sw + 0.15);
      ctx.strokeStyle = '#EDF7FF';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    // Orbiting sculpted diamond lock-on beacon + radial laser tether to core
    const headAng = startAng + span;
    const nx = cx + Math.cos(headAng) * r;
    const ny = cy + Math.sin(headAng) * r;

    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(headAng) * (maxR * 0.25), cy + Math.sin(headAng) * (maxR * 0.25));
    ctx.lineTo(nx, ny);
    ctx.strokeStyle = p > 0.5
      ? (isDark ? 'rgba(0, 229, 153, 0.52)' : 'rgba(4, 120, 87, 0.44)')
      : (isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(15, 82, 232, 0.26)');
    ctx.lineWidth = p > 0.5 ? 1.5 : 0.95;
    ctx.stroke();

    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(headAng + Math.PI * 0.25);
    const dSz = p > 0.5 ? 5.6 : 4.0;
    ctx.fillStyle = p > 0.5 ? '#EDF7FF' : arcColor;
    ctx.shadowColor = arcColor;
    ctx.shadowBlur = p > 0.5 ? 12 : 5;
    ctx.fillRect(-dSz, -dSz, dSz * 2, dSz * 2);
    ctx.restore();
  }

  // 4. Central Cleaved Hexagonal Obsidian Reactor Hub
  const hubR = maxR * 0.27;
  const drawHex = (rad: number, rotOff: number) => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = rotOff + (k / 6) * Math.PI * 2;
      const hx = cx + Math.cos(a) * rad;
      const hy = cy + Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
  };

  drawHex(hubR, Math.PI / 6);
  const hubGrad = ctx.createLinearGradient(cx - hubR, cy - hubR, cx + hubR, cy + hubR);
  hubGrad.addColorStop(0, isDark ? '#18243A' : '#1E293B');
  hubGrad.addColorStop(0.5, isDark ? '#070B14' : '#0F172A');
  hubGrad.addColorStop(1, '#030509');
  ctx.fillStyle = hubGrad;
  ctx.fill();
  ctx.strokeStyle = doneCount === visibleCount ? '#00E599' : '#38BDF8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  drawHex(hubR * 0.48, Math.PI / 6);
  const coreGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, hubR * 0.52);
  coreGrad.addColorStop(0, '#EDF7FF');
  coreGrad.addColorStop(0.52, doneCount === visibleCount ? '#00E599' : '#38BDF8');
  coreGrad.addColorStop(1, '#1D6BFF');
  ctx.fillStyle = coreGrad;
  ctx.fill();

  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillStyle = isDark ? 'rgba(189, 201, 220, 0.88)' : 'rgba(15, 23, 42, 0.82)';
  ctx.textAlign = 'left';
  ctx.fillText(`ORBITAL ASTROLABE · ${doneCount}/${visibleCount} LOCKED`, 14, h - 10);
  ctx.restore();
}

/* ========================================================================== */
/* B. FOCUS 3D CHAMFERED BLAST-GATE CHAMBER + VOLUMETRIC OVERDRIVE INTERIOR   */
/* ========================================================================== */
