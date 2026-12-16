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
  spin: number;
  color: string;
  coreColor: string;
  bornAt: number;
  lifetime: number;
  length: number;
  width: number;
  kind: 'diamond' | 'needle';
}

const MAX_LIFETIME = 920;
const particles: ShardParticle[] = [];
let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let animationFrame: number | null = null;

const DARK_SHARD_PALETTE = ['#2CF6FF', '#0EE89A', '#FF6B1A', '#E6FBFF'];
const LIGHT_SHARD_PALETTE = ['#0052CC', '#047857', '#D9480F', '#0B1220'];

export function particleCapForIntensity(level: HudIntensityLevel): number {
  if (level === 'minimal') return 0;
  return level === 'standard' ? 80 : 160;
}

function isDarkMode(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

function isReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  canvas.setAttribute('data-testid', 'particle-burst-canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9990';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
  const dark = isDarkMode();
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  context.globalCompositeOperation = dark ? 'lighter' : 'source-over';

  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const p = particles[index];
    const age = now - p.bornAt;
    if (age >= p.lifetime) {
      particles.splice(index, 1);
      continue;
    }
    const progress = age / p.lifetime;
    const easeOut = 1 - progress * progress;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.945;
    p.vy = p.vy * 0.945 + 0.04;
    p.angle += p.spin;

    const scale = 1 - progress * 0.45;
    const halfL = p.length * scale * 0.5;
    const halfW = p.width * scale * 0.5;

    context.save();
    context.translate(p.x, p.y);
    context.rotate(p.kind === 'needle' ? Math.atan2(p.vy, p.vx) : p.angle);
    context.globalAlpha = Math.max(0, easeOut * (dark ? 0.96 : 0.92));

    // Razor-sharp angular diamond or velocity needle (zero round dots)
    context.fillStyle = p.color;
    context.beginPath();
    if (p.kind === 'needle') {
      context.moveTo(halfL * 1.4, 0);
      context.lineTo(-halfL * 0.4, halfW * 0.85);
      context.lineTo(-halfL * 1.5, 0);
      context.lineTo(-halfL * 0.4, -halfW * 0.85);
    } else {
      context.moveTo(halfL, 0);
      context.lineTo(0, halfW);
      context.lineTo(-halfL, 0);
      context.lineTo(0, -halfW);
    }
    context.closePath();
    context.fill();

    // Crisp specular core highlight
    context.fillStyle = p.coreColor;
    context.globalAlpha = Math.max(0, easeOut * 0.72);
    context.beginPath();
    context.moveTo(halfL * 0.5, 0);
    context.lineTo(0, halfW * 0.42);
    context.lineTo(-halfL * 0.5, 0);
    context.lineTo(0, -halfW * 0.42);
    context.closePath();
    context.fill();
    context.restore();
  }

  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;

  if (particles.length === 0) {
    stopBurst();
    return;
  }
  animationFrame = requestAnimationFrame((next) => drawFrame(next));
}

export function burst({ x, y, color, count = 20, intensity }: ParticleBurstOptions): void {
  const cap = particleCapForIntensity(intensity);
  if (!cap || typeof document === 'undefined' || document.hidden || isReducedMotion()) return;
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/breathing')) return;
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  const spawnCount = Math.min(Math.max(0, Math.floor(count)), cap - particles.length);
  if (spawnCount === 0) return;
  if (!ensureCanvas()) return;

  const dark = isDarkMode();
  const palette = dark ? DARK_SHARD_PALETTE : LIGHT_SHARD_PALETTE;
  const resolvedPrimary = color ?? (dark ? '#2CF6FF' : '#0052CC');
  const coreColor = dark ? '#FFFFFF' : '#F8FAFC';
  const now = performance.now();

  for (let index = 0; index < spawnCount; index += 1) {
    const angle = (Math.PI * 2 * index) / Math.max(spawnCount, 1) + (Math.random() - 0.5) * 0.24;
    const speed = 2.4 + Math.random() * 4.4;
    const isNeedle = index % 2 === 0;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.5,
      angle,
      spin: (Math.random() - 0.5) * 0.16,
      color: index % 3 === 0 ? resolvedPrimary : palette[index % palette.length],
      coreColor,
      bornAt: now,
      lifetime: 520 + Math.random() * (MAX_LIFETIME - 520),
      length: isNeedle ? 11 + Math.random() * 8 : 6 + Math.random() * 5,
      width: isNeedle ? 2.4 + Math.random() * 1.4 : 4.2 + Math.random() * 2.5,
      kind: isNeedle ? 'needle' : 'diamond',
    });
  }

  if (animationFrame === null && particles.length > 0) {
    animationFrame = requestAnimationFrame(drawFrame);
  }
}
