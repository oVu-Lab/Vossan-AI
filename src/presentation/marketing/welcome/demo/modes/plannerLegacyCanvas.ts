import type { ConsoleTask } from '../engine/demoEngine';

/** Each quest forms one aerodynamic fin. Position and temperature follow real task state. */
export function drawPlannerPrismScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tasks: readonly ConsoleTask[],
  progress: readonly number[],
  sweeps: readonly number[],
  dark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const ice = dark ? '#50eaff' : '#0046ce';
  const hot = dark ? '#ff8b50' : '#b22c00';
  const ink = dark ? '#f6fbff' : '#070b14';
  const line = dark ? '#3a475a' : '#bdcce0';
  const rows = Math.min(tasks.length, 5);
  const pitch = (h - 34) / rows;
  const blade = (x: number, y: number, width: number, height: number, fill: string | CanvasGradient) => {
    const skew = height * .58;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.lineTo(x + width - skew, y + height);
    ctx.lineTo(x - skew, y + height);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    const x = (i + 1) * w / 10;
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - h * .32, h);
    ctx.stroke();
  }
  for (let i = 0; i < rows; i++) {
    const p = progress[i] ?? 0;
    const sweep = sweeps[i] ?? 0;
    const color = tasks[i].done ? hot : ice;
    const x = 48 + (rows - i - 1) * w * .04;
    const y = 12 + i * pitch + (1 - p) * 6;
    const width = (w - 72) * (.68 + .12 * p);
    const height = pitch * .49;
    const face = ctx.createLinearGradient(x, y, x + width, y);
    face.addColorStop(0, color);
    face.addColorStop(.12, dark ? '#1848ac' : '#a9cbff');
    face.addColorStop(.7, dark ? '#111b30' : '#e3f1ff');
    face.addColorStop(1, color);
    blade(x, y + height * .12, width, height + 4, line);
    blade(x, y, width, height, face);
    blade(x, y, width, 2, color);
    for (let j = 0; j < 5; j++) {
      blade(x + width - 4 - j * 6, y, 2.5, height, j < (tasks[i].done ? 5 : 2) ? color : line);
    }
    if (sweep > 0) blade(x + sweep * width, y, 3, height, ink);
    ctx.fillStyle = ink;
    ctx.font = 'bold 12px monospace';
    ctx.fillText(String(i + 1).padStart(2, '0'), x - 40, y + height * .45);
    ctx.fillText(tasks[i].done ? 'DONE' : tasks[i].block, x + width * .42, y + height * .65);
  }
  ctx.restore();
}
