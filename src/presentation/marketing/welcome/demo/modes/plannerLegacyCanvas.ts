import type { ConsoleTask } from '../engine/demoEngine';

const turn = Math.PI * 2;

// Each objective owns a sector. Tension pulls the outer filaments into its
// orbit as it locks. Empty sectors keep their silhouette in both themes.
export function drawPlannerPrismScene(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  tasks: readonly ConsoleTask[], progress: readonly number[], sweeps: readonly number[], dark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const r = Math.min(h, w) * .397;
  const step = turn / Math.max(1, tasks.length);
  const gap = Math.min(.065, step * .09);
  const ice = dark ? '#64edff' : '#0046ce';
  ctx.save();
  ctx.translate(w / 2, h / 2);
  const halo = ctx.createRadialGradient(0, 0, r * .62, 0, 0, r * 1.26);
  halo.addColorStop(0, 'transparent');
  halo.addColorStop(.64, dark ? '#227bff38' : '#3b89ff26');
  halo.addColorStop(1, 'transparent');
  ctx.fillStyle = halo;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  for (let i = 0; i < tasks.length; i++) {
    const p = progress[i] ?? Number(tasks[i].done);
    const pulse = sweeps[i] ?? 0;
    const start = step * i - Math.PI / 2;
    const end = start + step - gap;
    const mid = (start + end) / 2;
    const color = ctx.createLinearGradient(r * Math.cos(start), r * Math.sin(start), r * Math.cos(end), r * Math.sin(end));
    color.addColorStop(0, dark ? '#4380ff' : '#5938dc');
    color.addColorStop(.52, ice);
    color.addColorStop(1, dark ? '#e5fcff' : '#028297');
    ctx.beginPath();
    ctx.arc(0, 0, r, start, end);
    ctx.strokeStyle = dark ? '#627c9c' : '#7385a1';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = color;
    // A fan of smooth phase-shifted curves, sampled at constant angular resolution.
    const samples = Math.ceil(100 * step / turn) + 2;
    for (let j = 0; j < 22; j++) {
      const u = j / 21;
      ctx.beginPath();
      for (let k = 0; k <= samples; k++) {
        const t = k / samples;
        const a = start + (end - start) * t;
        const wave = Math.sin(Math.PI * t) * Math.cos(5 * t + u * 3);
        const radius = r * (.91 + u * .14 + wave * (.21 - .11 * p) + pulse * .075);
        ctx.lineTo(radius * Math.cos(a), radius * Math.sin(a));
      }
      ctx.globalAlpha = (.16 + p * .54) * (.5 + u * .5);
      ctx.lineWidth = .9;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (p > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, r, start, start + p * (end - start));
      ctx.lineWidth = 3 + pulse * 3;
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(r * Math.cos(mid), r * Math.sin(mid));
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(r * step * .25, 6 + p * 4 + pulse * 2), 0, turn);
    ctx.fillStyle = p > .5 ? ice : dark ? '#111720' : '#fff';
    ctx.fill();
    ctx.strokeStyle = ice;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (p > .6 && tasks.length < 22) {
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(-1, 3);
      ctx.lineTo(5, -3);
      ctx.strokeStyle = dark ? '#070b14' : '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}
