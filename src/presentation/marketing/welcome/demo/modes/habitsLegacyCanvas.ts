import { DEMO_HEATMAP } from '../../../demoData';

/** Seven days by five weeks, ordered from the top left. The final cell tracks today. */
export function drawHabitsCrystalMatrix(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  todayHeight: number,
  todayHeat: number,
  dark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const cellW = (w - 34) / 7;
  const cellH = (h - 28) / 5;
  const palette = dark
    ? ['#182334', '#193b78', '#155de0', '#168fe5', '#50eaff']
    : ['#dde9f6', '#a8d6ff', '#649cff', '#245fff', '#0046ce'];
  const hot = dark ? '#ff8b50' : '#ff7133';
  ctx.save();
  for (let i = 0; i < DEMO_HEATMAP.length; i++) {
    const col = i % 7;
    const row = Math.floor(i / 7);
    const today = i === DEMO_HEATMAP.length - 1;
    const heat = today ? todayHeat : DEMO_HEATMAP[i];
    const x = 22 + cellW * col - row * 4;
    const y = 12 + cellH * row;
    const width = cellW - 5;
    const height = cellH - 6;
    const lift = Math.min(6, today ? todayHeight / 10 : heat * 1.4);
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(1, 0, -.1, 1, 0, 0);
    ctx.fillStyle = dark ? '#122148' : '#9ab8df';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = today ? hot : palette[Math.round(heat)];
    ctx.fillRect(0, -lift, width, height);
    ctx.fillStyle = dark ? '#ffffff80' : '#ffffffba';
    ctx.fillRect(0, -lift, width, 1.5);
    ctx.fillStyle = '#06112845';
    ctx.fillRect(width - 3, 1.5 - lift, 3, height - 1.5);
    ctx.fillRect(0, height - lift - 3, width, 3);
    if (today) {
      ctx.fillStyle = '#070b14';
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('NOW', width / 2, height * .5 - lift + 4, width - 4);
    }
    ctx.restore();
  }
  ctx.restore();
}
