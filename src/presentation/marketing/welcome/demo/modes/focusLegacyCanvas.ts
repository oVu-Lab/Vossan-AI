/** Open timer dial. The DOM owns the digits and the session owns elapsed time. */
export function drawFocusDial(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  split: number,
  tSec: number,
  running: boolean,
  remainingRatio: number,
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  ctx.translate(w / 2, h / 2);
  const radius = Math.min(w, h) * 0.42;
  const start = Math.PI * 0.74;
  const sweep = Math.PI * 1.52;
  const end = start + sweep * remainingRatio;
  const accent = isDark ? '#ff5928' : '#aa2a00';
  const ink = isDark ? '#f8f9fa' : '#101010';
  const muted = isDark ? '#484848' : '#bdbcb8';

  ctx.lineCap = 'round';
  ctx.lineWidth = 2;
  ctx.strokeStyle = muted;
  ctx.beginPath();
  ctx.arc(0, 0, radius, start, start + sweep);
  ctx.stroke();

  for (let i = 0; i <= 60; i++) {
    const angle = start + i / 60 * sweep;
    const major = i % 5 === 0;
    const inner = radius + 6;
    const outer = inner + (major ? 7 + split * 2 : 2);
    ctx.lineWidth = major ? 1.5 : 1;
    ctx.strokeStyle = angle <= end ? ink : muted;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    ctx.stroke();
  }

  ctx.strokeStyle = accent;
  ctx.lineWidth = 3 + split;
  ctx.beginPath();
  ctx.arc(0, 0, radius, start, end);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = running ? 8 + 3 * Math.sin(tSec * 3) : 0;
  ctx.beginPath();
  ctx.arc(radius * Math.cos(end), radius * Math.sin(end), 4 + split, 0, Math.PI * 2);
  ctx.fill();
}
