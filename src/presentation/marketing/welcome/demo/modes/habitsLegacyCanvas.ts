import { DEMO_HEATMAP } from '../../../demoData';
import { HEAT_HEIGHTS } from '../engine/demoEngine';
import {
  buildBeveledPrism,
  clampByte,
  cross3,
  norm3,
  projectPoint,
  rotatePoint,
  shadeObsidianFace,
  sub3,
  type DrawablePoly,
  type Rgb,
  type Vec3,
} from '../legacyCanvasMath';

export function drawHabitsCrystalMatrix(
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
  const focal = Math.min(w, h) * 2.22;
  const camZ = 445;
  const cx = w * 0.50;
  const cy = h * 0.48;
  const baseY = 20;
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
isToday
        ? (isDark ? [0, 229, 153] : [4, 120, 87])
        :       energy > 0.78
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

  // Unmistakable blazing emerald TODAY overdrive surge halo, radial ripple & laser beacon
  if (todayCrown) {
    const [tx, ty] = todayCrown;
    const surgeNorm = Math.max(0.25, Math.min(1, todayHeatFloat / 4));
    ctx.save();

    // Volumetric emerald-cyan radial ground surge illuminating adjacent spires
    const surgeGrad = ctx.createRadialGradient(tx, ty + 16, 4, tx, ty + 16, 56 + surgeNorm * 32);
    surgeGrad.addColorStop(0, isDark ? `rgba(0, 229, 153, ${(0.45 * surgeNorm).toFixed(3)})` : `rgba(4, 120, 87, ${(0.28 * surgeNorm).toFixed(3)})`);
    surgeGrad.addColorStop(0.45, isDark ? `rgba(56, 189, 248, ${(0.22 * surgeNorm).toFixed(3)})` : `rgba(15, 82, 232, ${(0.12 * surgeNorm).toFixed(3)})`);
    surgeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = surgeGrad;
    ctx.beginPath();
    ctx.arc(tx, ty + 16, 56 + surgeNorm * 32, 0, Math.PI * 2);
    ctx.fill();

    // Isometric elliptical shockwave ripple ring around TODAY spire base
    ctx.strokeStyle = isDark ? 'rgba(0, 229, 153, 0.78)' : 'rgba(4, 120, 87, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(tx, ty + 20, 22 + surgeNorm * 14, 10 + surgeNorm * 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Vertical plasma overdrive beam shooting upward from TODAY crown
    const beamGrad = ctx.createLinearGradient(tx, ty - 2, tx, Math.max(8, ty - 42));
    beamGrad.addColorStop(0, isDark ? '#EDF7FF' : '#047857');
    beamGrad.addColorStop(0.45, isDark ? '#00E599' : '#10B981');
    beamGrad.addColorStop(1, 'rgba(0, 229, 153, 0)');
    ctx.strokeStyle = beamGrad;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 2);
    ctx.lineTo(tx, Math.max(8, ty - 42));
    ctx.stroke();

    // Diamond lock-on reticle crown
    ctx.save();
    ctx.translate(tx, ty - 5);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#EDF7FF';
    ctx.shadowColor = '#00E599';
    ctx.shadowBlur = 12;
    ctx.fillRect(-4, -4, 8, 8);
    ctx.strokeStyle = '#00E599';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();

    // Crisp TODAY LIVE pill readout above spire
    ctx.font = '800 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isDark ? '#00E599' : '#047857';
    ctx.fillText('TODAY · SURGE', tx, Math.max(14, ty - 26));
    ctx.restore();
  }
}

/* ========================================================================== */
/* Main Interactive Live Demo Component                                       */
/* ========================================================================== */
