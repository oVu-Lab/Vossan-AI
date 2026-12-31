/** The DOM owns the digits. Twin banks of timing marks drain as the deadline approaches. */
export function drawFocusGauge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  split: number,
  tSec: number,
  running: boolean,
  remainingRatio: number,
  dark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const ice = dark ? '#50eaff' : '#0046ce';
  const hot = dark ? '#ff8b50' : '#b22c00';
  const seam = dark ? '#3a475a' : '#bdcce0';
  const count = 60;
  const pitch = (w - 54) / count;
  const remaining = Math.min(1, Math.max(0, remainingRatio));
  const active = Math.ceil(remaining * count);
  const signal = remaining <= .2 ? hot : ice;
  for (const edge of [-1, 1]) {
    const y = h * .5 + edge * (h * .32 + split * 6);
    ctx.strokeStyle = seam;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(w - 12, y);
    ctx.stroke();
    for (let i = 0; i < count; i++) {
      const x = 23 + i * pitch;
      const major = i % 5 === 0;
      const len = edge * (major ? 16 : 7);
      ctx.strokeStyle = i < active ? signal : seam;
      ctx.lineWidth = pitch * .65;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * .45, y + len);
      ctx.stroke();
    }
    if (running) {
      const x = Math.max(23, 23 + remaining * count * pitch - 18);
      ctx.fillStyle = signal;
      ctx.shadowColor = signal;
      ctx.shadowBlur = 6 + Math.sin(tSec * 3) * 2;
      ctx.fillRect(x, y - 2, 20, 4);
      ctx.shadowBlur = 0;
    }
  }
  for (const edge of [-1, 1]) {
    const tip = edge < 0 ? 15 : w - 15;
    for (let i = 0; i < 3; i++) {
      const x = tip - edge * (i * 10 + split * 4);
      ctx.strokeStyle = i === 2 ? signal : seam;
      ctx.lineWidth = i === 2 ? 3 : 1;
      ctx.beginPath();
      ctx.moveTo(x, h * .37);
      ctx.lineTo(x - edge * 14, h * .5);
      ctx.lineTo(x, h * .63);
      ctx.stroke();
    }
  }
}
