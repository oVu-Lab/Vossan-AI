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
  vx: number;
  vy: number;
  angle: number;
  color: string;
  bornAt: number;
  lifetime: number;
  length: number;
  width: number;
}

const MAX_LIFETIME = 720;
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
  const isDark = document.documentElement.classList.contains('dark');
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  context.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const p = particles[index];
    const age = now - p.bornAt;
    if (age >= p.lifetime) {
      particles.splice(index, 1);
      continue;
    }
    const progress = age / p.lifetime;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.96;
    p.vy = p.vy * 0.96 + 0.04;
    p.angle = Math.atan2(p.vy, p.vx);

    const len = p.length * (1 - progress * 0.45);
    const wid = p.width * (1 - progress * 0.5);

    context.save();
    context.translate(p.x, p.y);
    context.rotate(p.angle);
    context.globalAlpha = Math.max(0, 1 - progress);
    context.fillStyle = p.color;
    // Sharp geometric diamond/needle shard (zero round confetti dots)
    context.beginPath();
    context.moveTo(len, 0);
    context.lineTo(0, wid);
    context.lineTo(-len * 0.65, 0);
    context.lineTo(0, -wid);
    context.closePath();
    context.fill();
    context.restore();
  }

  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';

  if (particles.length === 0) {
    stopBurst();
    return;
  }
  animationFrame = requestAnimationFrame((next) => drawFrame(next));
}

export function burst({ x, y, color = '#FF3B1D', count = 16, intensity }: ParticleBurstOptions): void {
  const cap = particleCapForIntensity(intensity);
  if (!cap || typeof document === 'undefined' || document.hidden) return;
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  const spawnCount = Math.min(Math.max(0, Math.floor(count)), cap - particles.length);
  if (spawnCount === 0) return;
  if (!ensureCanvas()) return;
  const now = performance.now();
  for (let index = 0; index < spawnCount; index += 1) {
    const angle = (Math.PI * 2 * index) / Math.max(spawnCount, 1) + (Math.random() - 0.5) * 0.24;
    const speed = 2.2 + Math.random() * 3.8;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      color,
      bornAt: now,
      lifetime: 420 + Math.random() * (MAX_LIFETIME - 420),
      length: 5.5 + Math.random() * 5.5,
      width: 1.4 + Math.random() * 1.4,
    });
  }
  if (animationFrame === null && particles.length > 0) {
    animationFrame = requestAnimationFrame(drawFrame);
  }
}
