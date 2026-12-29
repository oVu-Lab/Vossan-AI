/**
 * Static Canvas2D fallback renderer for monolith-canvas (§5.4 same-source geometry).
 * Draws the dual-window 12° folded relay ribbon with 5 notch ticks and zero animation loop.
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
  const cssW = Math.max(1, rect.width || 460);
  const cssH = Math.max(1, rect.height || 184);
  const w = Math.max(1, Math.round(cssW * dpr));
  const h = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const isSmall = typeof window !== 'undefined' && window.innerWidth < 768;
  const gap = isSmall ? 16 : 28;
  const cut = 3;
  const pitch = (cssW - gap) / 5;
  const baseline = isSmall ? 0.643 : 0.565;
  const amp = isSmall ? 0.36 : 1;
  const bend = isOpen ? 0.088 : 0.048;

  const centerAt = (side: 0 | 1, s: number): number => {
    const signY = side === 0 ? 1 : -1;
    const crest = Math.sin(Math.PI * s);
    const tip = (s - 0.5) * 2;
    return cssH * (baseline + amp * (signY * (0.055 - bend * crest) - 0.078 * tip));
  };

  const faceHAt = (s: number): number =>
    cssH * (0.176 + 0.062 * Math.sin(Math.PI * s)) * (isSmall ? 0.78 : 1);

  const fill = isDark ? '#2D5BFF' : '#2339C2';
  const underFill = isDark ? '#18339E' : '#16288F';
  const notchStroke = isDark ? '#FFF9EB' : '#12143F';

  const drawWing = (side: 0 | 1, startCell: number, count: number) => {
    const x0 = startCell * pitch + (side === 1 ? gap : 0);
    const span = count * pitch;
    const steps = 24;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const x = x0 + s * span;
      const y = centerAt(side, s) - faceHAt(s);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const s = i / steps;
      const x = x0 + s * span;
      ctx.lineTo(x, centerAt(side, s) + faceHAt(s));
    }
    ctx.closePath();
    ctx.fillStyle = side === 0 ? fill : underFill;
    ctx.fill();
  };

  drawWing(0, 0, cut);
  drawWing(1, cut, 5 - cut);

  ctx.strokeStyle = notchStroke;
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const side: 0 | 1 = i < cut ? 0 : 1;
    const s = side === 0 ? (i + 0.5) / cut : (i + 0.5 - cut) / (5 - cut);
    const cx = (i + 0.5) * pitch + (side === 1 ? gap : 0);
    const cy = centerAt(side, s) - faceHAt(s);
    ctx.beginPath();
    ctx.moveTo(cx, cy + 1);
    ctx.lineTo(cx, cy + 7);
    ctx.stroke();
  }
}
