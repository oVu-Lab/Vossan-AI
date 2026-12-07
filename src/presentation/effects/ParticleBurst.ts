import type { HudIntensityLevel } from '../design-system/useHudIntensity';

export interface ParticleBurstOptions {
  x: number;
  y: number;
  color?: string;
  count?: number;
  intensity: HudIntensityLevel;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bornAt: number;
  lifetime: number;
  size: number;
}

const MAX_LIFETIME = 1200;
const particles: Particle[] = [];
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

function drawFrame(now: number, color: string) {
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
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.vy += 0.035;
    context.globalAlpha = 1 - progress;
    context.fillStyle = color;
    context.beginPath();
    context.arc(particle.x, particle.y, particle.size * (1 - progress * 0.35), 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  if (particles.length === 0) {
    stopBurst();
    return;
  }
  animationFrame = requestAnimationFrame((next) => drawFrame(next, color));
}

export function burst({ x, y, color = '#67E8F9', count = 24, intensity }: ParticleBurstOptions): void {
  const cap = particleCapForIntensity(intensity);
  if (!cap || typeof document === 'undefined' || document.hidden) return;
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  const spawnCount = Math.min(Math.max(0, Math.floor(count)), cap - particles.length);
  if (spawnCount === 0) return;
  if (!ensureCanvas()) return;
  const now = performance.now();
  for (let index = 0; index < spawnCount; index += 1) {
    const angle = (Math.PI * 2 * index) / Math.max(spawnCount, 1) + Math.random() * 0.18;
    const speed = 1.2 + Math.random() * 2.8;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      bornAt: now,
      lifetime: 650 + Math.random() * (MAX_LIFETIME - 650),
      size: 1.5 + Math.random() * 2,
    });
  }
  if (animationFrame === null && particles.length > 0) {
    animationFrame = requestAnimationFrame((next) => drawFrame(next, color));
  }
}
