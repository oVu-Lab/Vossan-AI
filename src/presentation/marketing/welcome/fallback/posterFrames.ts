/**
 * Static T0-Poster Canvas2D fallback renderer for monolith-canvas.
 * Draws the v3 4-layer suspended fractured obsidian energy prism with zero animation loop:
 * dual open tapered optical arcs, central faceted crystal core, 4 beveled obsidian shards,
 * and 6 orbiting micro-crystal diamond shards.
 */
export function drawCorePosterFrame(
  canvas: HTMLCanvasElement,
  isDark: boolean,
  isOpen: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const w = Math.max(1, Math.round((rect.width || 460) * dpr));
  const h = Math.max(1, Math.round((rect.height || 420) * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = Math.min(w, h) * 0.34;
  const spread = isOpen ? 0.24 : 0.08;

  const accent = isDark ? (isOpen ? '#48F0C8' : '#4D82FF') : '#1D4FE0';
  const accentIce = isDark ? '#7FE8FF' : '#0B7A75';
  const rimHighlight = isDark ? 'rgba(232, 244, 255, 0.88)' : 'rgba(255, 255, 255, 0.72)';
  const seamColor = isDark ? (isOpen ? '#48F0C8' : '#7FE8FF') : isOpen ? '#0B7A75' : '#1D4FE0';
  const shardBase = isDark ? '#060A14' : '#141D2E';
  const shardMid = isDark ? '#121C30' : '#233049';

  const drawTaperedArc = (
    rx: number,
    ry: number,
    tiltDeg: number,
    startDeg: number,
    spanDeg: number,
    colorA: string,
    colorB: string,
    maxWidth: number,
  ): void => {
    const tilt = (tiltDeg * Math.PI) / 180;
    const steps = 42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.lineCap = 'round';
    for (let i = 0; i < steps; i++) {
      const u0 = i / steps;
      const u1 = (i + 1) / steps;
      const uMid = (u0 + u1) * 0.5;
      const taper = Math.sin(uMid * Math.PI);
      const a0 = ((startDeg + u0 * spanDeg) * Math.PI) / 180;
      const a1 = ((startDeg + u1 * spanDeg) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * rx, Math.sin(a0) * ry);
      ctx.lineTo(Math.cos(a1) * rx, Math.sin(a1) * ry);
      ctx.strokeStyle = uMid > 0.5 ? colorB : colorA;
      ctx.globalAlpha = 0.08 + Math.pow(taper, 0.8) * (isDark ? 0.82 : 0.72);
      ctx.lineWidth = Math.max(0.75 * dpr, maxWidth * taper);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Layer 1: Dual tilted open tapered optical arcs (~250° and ~242°, zero full gimbal circles)
  drawTaperedArc(r * 1.18, r * 0.56, -20, -148, 250, accent, accentIce, Math.max(1.8, dpr * 2.2));
  drawTaperedArc(r * 0.98, r * 0.44, 24, 34, 242, accentIce, accent, Math.max(1.5, dpr * 1.8));

  // Soft core glow halo
  const glow = ctx.createRadialGradient(cx, cy, r * 0.04, cx, cy, r * (isOpen ? 0.56 : 0.36));
  if (isDark) {
    glow.addColorStop(0, isOpen ? 'rgba(72, 240, 200, 0.82)' : 'rgba(127, 232, 255, 0.64)');
    glow.addColorStop(0.45, 'rgba(77, 130, 255, 0.24)');
    glow.addColorStop(1, 'rgba(5, 7, 11, 0)');
  } else {
    glow.addColorStop(0, isOpen ? 'rgba(11, 122, 117, 0.52)' : 'rgba(29, 79, 224, 0.42)');
    glow.addColorStop(0.5, 'rgba(29, 79, 224, 0.14)');
    glow.addColorStop(1, 'rgba(238, 240, 236, 0)');
  }
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * (isOpen ? 0.56 : 0.36), 0, Math.PI * 2);
  ctx.fill();

  // Layer 2: Central faceted dual crystal core (inner diamond + rotated outer octahedron wireframe)
  const coreR = r * (isOpen ? 0.28 : 0.19);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = isDark ? 'rgba(200, 244, 255, 0.72)' : 'rgba(29, 79, 224, 0.62)';
  ctx.lineWidth = Math.max(1, dpr * 1.1);
  ctx.beginPath();
  const octR = coreR * 1.48;
  ctx.moveTo(0, -octR);
  ctx.lineTo(octR * 0.78, -octR * 0.14);
  ctx.lineTo(0, octR);
  ctx.lineTo(-octR * 0.78, octR * 0.14);
  ctx.closePath();
  ctx.moveTo(-octR * 0.78, octR * 0.14);
  ctx.lineTo(octR * 0.78, -octR * 0.14);
  ctx.stroke();

  const innerGrad = ctx.createLinearGradient(-coreR, -coreR, coreR, coreR);
  innerGrad.addColorStop(0, '#FFFFFF');
  innerGrad.addColorStop(0.45, seamColor);
  innerGrad.addColorStop(1, accent);
  ctx.fillStyle = innerGrad;
  ctx.beginPath();
  ctx.moveTo(0, -coreR);
  ctx.lineTo(coreR * 0.62, 0);
  ctx.lineTo(0, coreR);
  ctx.lineTo(-coreR * 0.62, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Layer 3: Four asymmetrically beveled floating obsidian prism shards
  const quadrants = [
    { angleDeg: -45, dx: 1, dy: -1, flip: false },
    { angleDeg: 45, dx: 1, dy: 1, flip: true },
    { angleDeg: 135, dx: -1, dy: 1, flip: false },
    { angleDeg: -135, dx: -1, dy: -1, flip: true },
  ];

  for (const q of quadrants) {
    const sx = cx + q.dx * r * spread;
    const sy = cy + q.dy * r * spread * 0.86;
    const sxSign = q.dx;
    const sySign = q.dy;

    const tipY = sy + sySign * r * 0.86;
    const innerEdgeX = sx + sxSign * r * 0.05;
    const innerEdgeY = sy + sySign * r * 0.08;
    const midOuterX = sx + sxSign * r * (q.flip ? 0.56 : 0.62);
    const midOuterY = sy + sySign * r * 0.16;
    const shoulderX = sx + sxSign * r * 0.42;
    const shoulderY = sy + sySign * r * 0.46;
    const bevelX = sx + sxSign * r * 0.24;
    const bevelY = sy + sySign * r * 0.28;

    const grad = ctx.createLinearGradient(innerEdgeX, innerEdgeY, midOuterX, tipY);
    grad.addColorStop(0, shardMid);
    grad.addColorStop(0.55, shardBase);
    grad.addColorStop(1, isDark ? '#0B1324' : '#1E2A40');

    // Main outer obsidian facet
    ctx.beginPath();
    ctx.moveTo(innerEdgeX, innerEdgeY);
    ctx.lineTo(midOuterX, midOuterY);
    ctx.lineTo(shoulderX, shoulderY);
    ctx.lineTo(innerEdgeX + sxSign * r * 0.04, tipY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner beveled facet highlight
    ctx.beginPath();
    ctx.moveTo(innerEdgeX, innerEdgeY);
    ctx.lineTo(bevelX, bevelY);
    ctx.lineTo(innerEdgeX + sxSign * r * 0.04, tipY);
    ctx.closePath();
    ctx.fillStyle = isDark ? 'rgba(26, 44, 78, 0.72)' : 'rgba(54, 76, 114, 0.56)';
    ctx.fill();

    // Sharp specular outer edge
    ctx.strokeStyle = rimHighlight;
    ctx.lineWidth = Math.max(0.9, dpr * 1.15);
    ctx.globalAlpha = isDark ? 0.54 : 0.48;
    ctx.beginPath();
    ctx.moveTo(midOuterX, midOuterY);
    ctx.lineTo(shoulderX, shoulderY);
    ctx.lineTo(innerEdgeX + sxSign * r * 0.04, tipY);
    ctx.stroke();

    // Bright glowing inner energy seam edge
    ctx.strokeStyle = seamColor;
    ctx.lineWidth = Math.max(1.2, dpr * 1.65);
    ctx.globalAlpha = isOpen ? 0.96 : 0.74;
    ctx.beginPath();
    ctx.moveTo(innerEdgeX, innerEdgeY);
    ctx.lineTo(innerEdgeX + sxSign * r * 0.04, tipY);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Layer 4: Six tiny orbiting micro-crystal diamond shards along tilted ellipses
  const shards = [
    { rx: 1.24, ry: 0.58, tilt: -20, deg: -135, size: 0.085 },
    { rx: 1.16, ry: 0.55, tilt: -20, deg: -24, size: 0.068 },
    { rx: 1.22, ry: 0.54, tilt: -20, deg: 76, size: 0.075 },
    { rx: 1.02, ry: 0.48, tilt: 24, deg: 148, size: 0.064 },
    { rx: 0.96, ry: 0.44, tilt: 24, deg: -72, size: 0.072 },
    { rx: 1.04, ry: 0.46, tilt: 24, deg: 22, size: 0.060 },
  ];
  for (const s of shards) {
    const tilt = (s.tilt * Math.PI) / 180;
    const ang = (s.deg * Math.PI) / 180;
    const lx = Math.cos(ang) * r * s.rx;
    const ly = Math.sin(ang) * r * s.ry;
    const px = cx + lx * Math.cos(tilt) - ly * Math.sin(tilt);
    const py = cy + lx * Math.sin(tilt) + ly * Math.cos(tilt);
    const sz = r * s.size;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt + ang * 0.25);
    ctx.beginPath();
    ctx.moveTo(0, -sz);
    ctx.lineTo(sz * 0.44, 0);
    ctx.lineTo(0, sz);
    ctx.lineTo(-sz * 0.44, 0);
    ctx.closePath();
    ctx.fillStyle = shardMid;
    ctx.fill();
    ctx.strokeStyle = seamColor;
    ctx.lineWidth = Math.max(0.8, dpr * 1.0);
    ctx.stroke();
    ctx.restore();
  }
}
