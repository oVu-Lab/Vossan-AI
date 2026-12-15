import type { HudIntensityLevel } from '../design-system/useHudIntensity';

export interface ParticleBurstOptions {
  x: number;
  y: number;
  color?: string;
  count?: number;
  intensity: HudIntensityLevel;
}

interface ShardParticle {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  color: string;
  bornAt: number;
  lifetime: number;
  length: number;
  width: number;
}

const MAX_LIFETIME = 760;
const particles: ShardParticle[] = [];
let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let animationFrame: number | null = null;

export function particleCapForIntensity(level: HudIntensityLevel): number {
  if (level === 'minimal') return 0;
  return level === 'standard' ? 80 : 160;
}

function stopBurst() {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  particles.length = 0;
  canvas?.remove();
  canvas = null;
  context = null;
}

function ensureCanvas(): boolean {
  if (canvas && context) return true;
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999';
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  context = canvas.getContext('2d');
  if (!context) {
    canvas = null;
    return false;
  }
  context.scale(dpr, dpr);
  document.body.append(canvas);
  return true;
}

function drawFrame(now: number) {
  if (!canvas || !context || document.hidden) {
    stopBurst();
    return;
  }
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  context.save();
  context.globalCompositeOperation = 'lighter';

  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const p = particles[index];
    const age = now - p.bornAt;
    if (age >= p.lifetime) {
      particles.splice(index, 1);
      continue;
    }
    const progress = age / p.lifetime;
    const alpha = Math.pow(1 - progress, 1.45);
    p.prevX = p.x;
    p.prevY = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.93;
    p.vy = p.vy * 0.93 + 0.04;

    const angle = Math.atan2(p.vy, p.vx);
    const len = p.length * (1 - progress * 0.45);
    const wid = p.width * (1 - progress * 0.5);

    // Motion trail line
    context.globalAlpha = alpha * 0.45;
    context.strokeStyle = p.color;
    context.lineWidth = Math.max(1, wid * 0.7);
    context.beginPath();
    context.moveTo(p.prevX, p.prevY);
    context.lineTo(p.x, p.y);
    context.stroke();

    // Tapered diamond/needle plasma shard
    context.save();
    context.translate(p.x, p.y);
    context.rotate(angle);
    context.globalAlpha = alpha;
    context.fillStyle = p.color;
    context.beginPath();
    context.moveTo(len, 0);
    context.lineTo(0, wid);
    context.lineTo(-len * 0.55, 0);
    context.lineTo(0, -wid);
    context.closePath();
    context.fill();

    // Hot white core
    context.globalAlpha = alpha * 0.85;
    context.fillStyle = '#FFFFFF';
    context.beginPath();
    context.moveTo(len * 0.6, 0);
    context.lineTo(0, wid * 0.42);
    context.lineTo(-len * 0.28, 0);
    context.lineTo(0, -wid * 0.42);
    context.closePath();
    context.fill();
    context.restore();
  }

  context.restore();
  context.globalAlpha = 1;
  if (particles.length === 0) {
    stopBurst();
    return;
  }
  animationFrame = requestAnimationFrame((next) => drawFrame(next));
}

export function burst({ x, y, color = '#00F0FF', count = 14, intensity }: ParticleBurstOptions): void {
  const cap = particleCapForIntensity(intensity);
  if (!cap || typeof document === 'undefined' || document.hidden) return;
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  const spawnCount = Math.min(Math.max(0, Math.floor(count)), cap - particles.length);
  if (spawnCount === 0) return;
  if (!ensureCanvas()) return;
  const now = performance.now();
  for (let index = 0; index < spawnCount; index += 1) {
    const angle = (Math.PI * 2 * index) / Math.max(spawnCount, 1) + (Math.random() - 0.5) * 0.24;
    const speed = 3.2 + Math.random() * 4.4;
    particles.push({
      x,
      y,
      prevX: x,
      prevY: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      bornAt: now,
      lifetime: 380 + Math.random() * (MAX_LIFETIME - 380),
      length: 7 + Math.random() * 6,
      width: 1.5 + Math.random() * 1.1,
    });
  }
  if (animationFrame === null && particles.length > 0) {
    animationFrame = requestAnimationFrame(drawFrame);
  }
}
