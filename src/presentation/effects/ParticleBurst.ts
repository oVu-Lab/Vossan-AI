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
  color: string;
  bornAt: number;
  lifetime: number;
  length: number;
  width: number;
  kind: 'diamond' | 'needle';
}

const MAX_LIFETIME = 920;
const SHARD_PALETTE = ['#2EE6FF', '#1D6BFF', '#EDF9FF', '#00E599', '#FF5A1F'] as const;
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
    p.vy = p.vy * 0.96 + 0.045;

    const angle = Math.atan2(p.vy, p.vx);
    const scale = 1 - progress * 0.45;
    const len = p.length * scale;
    const wid = p.width * scale;

    context.save();
    context.translate(p.x, p.y);
    context.rotate(angle);
    context.globalAlpha = Math.max(0, 1 - progress);
    context.fillStyle = p.color;
    context.beginPath();
    if (p.kind === 'needle') {
      context.moveTo(len, 0);
      context.lineTo(-len * 0.6, wid);
      context.lineTo(-len * 0.3, 0);
      context.lineTo(-len * 0.6, -wid);
    } else {
      context.moveTo(len * 0.7, 0);
      context.lineTo(0, wid * 1.15);
      context.lineTo(-len * 0.7, 0);
      context.lineTo(0, -wid * 1.15);
    }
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

export function burst({ x, y, color = '#2EE6FF', count = 16, intensity }: ParticleBurstOptions): void {
  const cap = particleCapForIntensity(intensity);
  if (!cap || typeof document === 'undefined' || document.hidden) return;
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  const spawnCount = Math.min(Math.max(0, Math.floor(count)), cap - particles.length);
  if (spawnCount === 0) return;
  if (!ensureCanvas()) return;
  const now = performance.now();
  for (let index = 0; index < spawnCount; index += 1) {
    const angle = (Math.PI * 2 * index) / Math.max(spawnCount, 1) + (Math.random() - 0.5) * 0.24;
    const speed = 2.2 + Math.random() * 4.2;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: index % 2 === 0 ? color : SHARD_PALETTE[index % SHARD_PALETTE.length],
      bornAt: now,
      lifetime: 460 + Math.random() * (MAX_LIFETIME - 460),
      length: 5 + Math.random() * 6,
      width: 1.5 + Math.random() * 1.6,
      kind: index % 3 === 0 ? 'diamond' : 'needle',
    });
  }
  if (animationFrame === null && particles.length > 0) {
    animationFrame = requestAnimationFrame(drawFrame);
  }
}
