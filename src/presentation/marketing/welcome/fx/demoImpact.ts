import { welcomeClock } from '../clock';
import { SIGNALS } from './comboEngine';
import type { Tier } from '../juiceTypes';

// The console has its own stacking context. Draw only while a receipt is in flight.
export function drawDemoImpact(source: HTMLElement, meter: Element, tier: Tier, start: number) {
  const canvas = meter.closest('.wx-console')?.querySelector<HTMLCanvasElement>('.wx-demo-impact');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil(box.height * scale);
  ctx.scale(scale, scale);
  const center = (el: Element) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
  };
  const rail = meter.querySelector('.wx-balance svg') ?? meter;
  const [x, y] = center(rail);
  const [sx, sy] = center(source.querySelector('[data-checked]') ?? source);
  const level = tier === 4;
  const dark = document.documentElement.classList.contains('dark');
  const ice = dark ? '#64edff' : '#0046ce';
  const hot = dark ? '#ffce82' : '#ae4100';
  const width = rail.getBoundingClientRect().width;
  const tip = x + width * (level ? .5 : Number(rail.querySelector('rect:last-child')?.getAttribute('width') ?? 100) / 200 - .5);
  const { duration, travel } = SIGNALS[tier];
  const point = (t: number) => [
    sx + (tip - sx) * t * t,
    sy + (y - sy) * (1 - (1 - t) ** 3),
  ] as const;
  let frame = 0;
  let detach: (() => void) | undefined;
  const stop = () => {
    detach?.();
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, box.width, box.height);
  };
  const draw = (now: number) => {
    const ms = now - start;
    if (ms >= duration || !canvas.isConnected || document.hidden) return stop();
    ctx.clearRect(0, 0, box.width, box.height);
    ctx.save();
    ctx.lineCap = 'round';
    const t = Math.min(1, ms / travel);
    const color = level && ms >= travel ? hot : ice;
    if (ms <= travel) {
      ctx.strokeStyle = ice;
      for (let i = 1; i <= 28; i++) {
        const u = t - (28 - i) * .012;
        if (u <= 0) continue;
        ctx.globalAlpha = (i / 28) ** 2;
        ctx.lineWidth = 1 + i / 7;
        ctx.beginPath();
        ctx.moveTo(...point(Math.max(0, u - .013)));
        ctx.lineTo(...point(u));
        ctx.stroke();
      }
    }
    const [px, py] = point(t);
    const age = Math.max(0, (ms - travel) / (duration - travel));
    const radius = (level ? 32 : 18) + age * 32;
    const flare = ctx.createRadialGradient(px, py, 0, px, py, radius);
    flare.addColorStop(0, color);
    flare.addColorStop(.28, color + '99');
    flare.addColorStop(1, color + '00');
    ctx.globalAlpha = (1 - age) ** 2 * (level ? Math.max(0, 1 - age * 6) : 1);
    ctx.fillStyle = flare;
    ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    if (level && ms >= travel) {
      // First return along the full bar, then fan out from the promoted rank.
      const sweep = Math.min(1, (ms - travel) / (580 - travel));
      const front = tip - sweep * width;
      ctx.globalAlpha = (1 - age) ** 2;
      ctx.strokeStyle = hot;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(tip, y);
      ctx.lineTo(front, y);
      ctx.stroke();
      if (ms >= 580) {
        const [cx, cy] = center(meter.querySelector('.wx-rank svg') ?? meter);
        const life = (ms - 580) / (duration - 580);
        const reach = 1 - (1 - life) ** 3;
        ctx.globalAlpha = (1 - life) ** 2;
        for (let i = 0; i < 54; i++) {
          const a = i * 2.4;
          // Keep the label clear on the right and stay inside the canvas on mobile.
          const room = Math.min(110, Math.cos(a) > 0 ? 40 : cx - 2, cy / .65 - 2);
          const d = 23 + reach * (room - 23) * (.46 + i % 9 * .055);
          const tail = Math.min(room, d + 16 * (1 - life));
          ctx.strokeStyle = i % 3 ? hot : ice;
          ctx.lineWidth = i % 4 === 0 ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d * .65);
          ctx.lineTo(cx + Math.cos(a) * tail, cy + Math.sin(a) * tail * .65);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    if (!welcomeClock.isVerifySeeking()) frame = requestAnimationFrame(() => draw(welcomeClock.now()));
  };
  detach = welcomeClock.registerVerifySeekable(draw);
  draw(start);
  return stop;
}
