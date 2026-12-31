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
  const [x, y] = center(meter.querySelector('svg') ?? meter);
  const [sx, sy] = center(source);
  const dark = document.documentElement.classList.contains('dark');
  const ice = dark ? '#42eaff' : '#0046ce';
  const hot = dark ? '#ff8938' : '#ed4200';
  const level = tier === 4;
  const color = level ? hot : ice;
  const gain = document.documentElement.dataset.wxVfx === 'overdrive' ? 1.23 : 1;
  const { travel, duration } = SIGNALS[tier];
  const bend = Math.min(box.width * .25, 145) * (sx < x ? -1 : 1);
  const path = (t: number): [number, number] => [
    sx + (x - sx) * t + bend * 4 * t * (1 - t),
    sy + (y - sy) * (1 - (1 - t) ** 1.6),
  ];
  const blade = (ax: number, ay: number, bx: number, by: number, width: number, tint: string) => {
    const dx = bx - ax, dy = by - ay;
    const k = width / Math.max(Math.hypot(dx, dy), 1);
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + dx * .21 + dy * k, ay + dy * .21 - dx * k);
    ctx.lineTo(bx, by);
    ctx.lineTo(ax + dx * .21 - dy * k, ay + dy * .21 + dx * k);
    ctx.fill();
  };
  let raf = 0;
  let unseek: (() => void) | undefined;
  const stop = () => {
    cancelAnimationFrame(raf);
    unseek?.();
    // Release the backing store instead of retaining a page-sized transparent texture.
    canvas.width = canvas.height = 1;
  };
  const draw = (now: number) => {
    const ms = now - start;
    if (ms < 0 || ms >= duration || document.hidden || !canvas.isConnected ||
        document.documentElement.dataset.wxVfx === 'lite') return stop();
    ctx.clearRect(0, 0, box.width, box.height);
    const progress = ms / travel;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8 * gain;
    if (progress < 1.42) {
      const end = Math.min(1, progress);
      ctx.globalAlpha = Math.min(1, (1.42 - progress) / .42);
      for (const offset of [8, 0]) {
        ctx.beginPath();
        for (let i = 0; i <= 32; i++) {
          const t = Math.max(0, end - (1 - i / 32) * .64);
          const [px, py] = path(t);
          ctx.lineTo(px + offset * Math.sin(t * Math.PI), py);
        }
        ctx.strokeStyle = offset ? (level ? ice : hot) : color;
        ctx.lineWidth = (offset ? 1.6 : 4.5) * gain;
        ctx.stroke();
      }
      const [px, py] = path(end);
      blade(...path(Math.max(0, end - .18)), px, py, 4 * gain, dark ? '#fff' : '#082161');
    }
    if (progress >= .88) {
      const age = (ms - travel * .88) / (duration - travel * .88);
      const radius = 1 - (1 - age) ** 3;
      const spread = Math.min(box.width * .52, level ? 535 : 135) * gain;
      ctx.globalAlpha = (1 - age) ** 1.5;
      ctx.shadowBlur = 11 * gain;
      // Leave the digits and tab labels unobstructed. The fan travels below the meter.
      for (let i = 0; i < (level ? 26 : 9); i++) {
        const angle = .15 + (i * 2.4) % 2.88;
        const dx = Math.cos(angle), dy = Math.sin(angle) * .56;
        const r = radius * spread * (.36 + (i * .618) % .64);
        const tail = r * (.26 + age * .64);
        blade(x + dx * tail, y + dy * tail, x + dx * r, y + dy * r,
          (i % 4 === 0 ? 3.6 : 1.5) * gain, i % 3 ? color : level ? ice : hot);
      }
      const length = spread * (.23 + radius);
      blade(x - length * .45, y + 16, x + length, y + 16, 5 * gain, color);
      blade(x - length * .24, y + 16, x + length * .81, y + 16, 1.8, dark ? '#fff' : '#401407');
    }
    if (!welcomeClock.isVerifySeeking()) raf = requestAnimationFrame(() => draw(welcomeClock.now()));
  };
  unseek = welcomeClock.registerVerifySeekable(draw);
  draw(start);
  return stop;
}
