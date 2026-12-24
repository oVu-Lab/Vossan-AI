/**
 * Static T0-Poster Canvas2D fallback renderer for monolith-canvas.
 * Draws a single crisp architectural blueprint/monolith frame with zero animation loop.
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
  const spread = isOpen ? 1.18 : 1.0;

  const strokePrimary = isDark ? 'rgba(238, 243, 250, 0.28)' : 'rgba(14, 19, 27, 0.28)';
  const strokeAccent = isDark ? '#4D82FF' : '#1D4FE0';
  const coreFill = isDark ? 'rgba(127, 232, 255, 0.85)' : 'rgba(11, 110, 138, 0.72)';
  const petalFill = isDark ? '#0B0F16' : '#F8F9F6';

  // Outer gimbal circle
  ctx.strokeStyle = strokePrimary;
  ctx.lineWidth = Math.max(1, dpr * 1.25);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
  ctx.stroke();

  // 6 angular armor petals
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const px = cx + Math.cos(a) * r * 0.42 * spread;
    const py = cy + Math.sin(a) * r * 0.42 * spread;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = petalFill;
    ctx.strokeStyle = i % 2 === 0 ? strokeAccent : strokePrimary;
    ctx.lineWidth = Math.max(1, dpr * 1.2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.52);
    ctx.lineTo(r * 0.24, -r * 0.12);
    ctx.lineTo(r * 0.14, r * 0.28);
    ctx.lineTo(-r * 0.14, r * 0.28);
    ctx.lineTo(-r * 0.24, -r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Central truncated obsidian bicone silhouette
  ctx.fillStyle = isDark ? '#07090D' : '#263042';
  ctx.strokeStyle = strokeAccent;
  ctx.lineWidth = Math.max(1, dpr * 1.4);
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.09, cy - r * 0.46);
  ctx.lineTo(cx + r * 0.09, cy - r * 0.46);
  ctx.lineTo(cx + r * 0.28, cy);
  ctx.lineTo(cx + r * 0.09, cy + r * 0.46);
  ctx.lineTo(cx - r * 0.09, cy + r * 0.46);
  ctx.lineTo(cx - r * 0.28, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner reactor core
  ctx.fillStyle = coreFill;
  ctx.beginPath();
  ctx.arc(cx, cy, r * (isOpen ? 0.14 : 0.09), 0, Math.PI * 2);
  ctx.fill();
}
