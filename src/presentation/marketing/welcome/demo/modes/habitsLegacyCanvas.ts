import { DEMO_HEATMAP } from '../../../demoData';

export const MATRIX_COLORS = {
  dark: ['#8295b3', '#629bff', '#5eb7ff', '#56d9ff', '#88f8ff'],
  light: ['#687995', '#5469ae', '#375aca', '#0046ce', '#002980'],
};

// Read left to right in weeks. The open ring distinguishes today even without colour.
export function drawHabitsCrystalMatrix(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  todayHeight: number, todayHeat: number, dark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const dx = w / 7;
  const dy = h / 5;
  const unit = Math.min(dx, dy);
  const palette = MATRIX_COLORS[dark ? 'dark' : 'light'];
  DEMO_HEATMAP.forEach((sample, i) => {
    const today = i === DEMO_HEATMAP.length - 1;
    const heat = today ? todayHeat : sample;
    const x = (i % 7 + .5) * dx;
    const y = (Math.floor(i / 7) + .5) * dy;
    const radius = unit * (.072 + heat * .052);
    const color = palette[Math.round(heat)];
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    if (heat > 0) {
      ctx.beginPath();
      ctx.arc(x, y, radius * .68, Math.PI, Math.PI * 1.6);
      ctx.strokeStyle = dark ? '#ffffffbd' : '#ffffff80';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (today) {
      ctx.beginPath();
      ctx.arc(x, y, unit * (.31 + todayHeight * .003), 0, 2 * Math.PI);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  });
}
