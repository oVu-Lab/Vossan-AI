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
}

const MAX_LIFETIME = 680;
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

function drawDiamondShard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  color: string,
  alpha: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;

  // Sharp elongated geometric diamond/needle plasma shard (zero round dots)
  ctx.beginPath();
  ctx.moveTo(length * 0.65, 0);
  ctx.lineTo(0, -width);
  ctx.lineTo(-length * 0.35, 0);
  ctx.lineTo(0, width);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  // Razor cold-white specular core
  ctx.beginPath();
  ctx.moveTo(length * 0.45, 0);
  ctx.lineTo(0, -width * 0.38);
  ctx.lineTo(-length * 0.2, 0);
  ctx.lineTo(0, width * 0.38);
  ctx.closePath();
  ctx.fillStyle = '#E8F6FF';
  ctx.fill();

  ctx.restore();
}

function drawFrame(now: number) {
  if (!canvas || !context || document.hidden) {
    stopBurst();
    return;
  }
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const particle = particles[index];
    const age = now - particle.bornAt;
    if (age >= particle.lifetime) {
      particles.splice(index, 1);
      continue;
    }
    const progress = age / particle.lifetime;
    const easeOut = 1 - progress;
    particle.x += particle.vx * (0.45 + easeOut * 0.55);
    particle.y += particle.vy * (0.45 + easeOut * 0.55);
    const angle = Math.atan2(particle.vy, particle.vx);
    const scale = Math.max(0.25, 1 - progress * 0.55);

    drawDiamondShard(
      context,
      particle.x,
      particle.y,
      angle,
      particle.length * scale,
      particle.width * scale,
      particle.color,
      Math.max(0, easeOut),
    );
  }
  context.globalAlpha = 1;
  if (particles.length === 0) {
    stopBurst();
    return;
  }
  animationFrame = requestAnimationFrame((next) => drawFrame(next));
}

const SHARD_COLORS = ['#00F0FF', '#E8F6FF', '#FF4D00'];

export function burst({ x, y, color = '#00F0FF', count = 16, intensity }: ParticleBurstOptions): void {
  const cap = particleCapForIntensity(intensity);
  if (!cap || typeof document === 'undefined' || document.hidden) return;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  const spawnCount = Math.min(Math.max(0, Math.floor(count)), cap - particles.length);
  if (spawnCount === 0) return;
  if (!ensureCanvas()) return;
  const now = performance.now();
  for (let index = 0; index < spawnCount; index += 1) {
    const angle = (Math.PI * 2 * index) / Math.max(spawnCount, 1) + (Math.random() - 0.5) * 0.14;
    const speed = 2.6 + Math.random() * 3.8;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: index % 3 === 0 ? color : SHARD_COLORS[index % SHARD_COLORS.length],
      bornAt: now,
      lifetime: 380 + Math.random() * (MAX_LIFETIME - 380),
      length: 10 + Math.random() * 8,
      width: 1.6 + Math.random() * 1.4,
    });
  }
  if (animationFrame === null && particles.length > 0) {
    animationFrame = requestAnimationFrame(drawFrame);
  }
}
