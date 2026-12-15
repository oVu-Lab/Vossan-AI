import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export const MECHA_VFX_EVENT = 'vossan:mecha-vfx';
export const MECHA_REACTOR_SURGE_EVENT = 'vossan:reactor-surge';
const OBSIDIAN_PULSE_EVENT = 'vossan:obsidian-pulse';

export interface MechaVfxTrigger {
  x: number;
  y: number;
  color?: string;
  xpLabel?: string;
  sparkCount?: number;
}

interface PrismShard {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  length: number;
  width: number;
  color: string;
}

interface LightningBolt {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  seed: number;
  hasFork: boolean;
}

interface CanvasBurst {
  id: string;
  bornAt: number;
  durationMs: number;
  x: number;
  y: number;
  color: string;
  shards: PrismShard[];
  bolts: LightningBolt[];
  hasXpPayoff: boolean;
  surgeFired: boolean;
}

interface XpChipItem {
  id: string;
  x: number;
  y: number;
  label: string;
  color: string;
}

function isVfxSuppressed(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (window.location.pathname.startsWith('/breathing')) return true;
  if (document.hidden) return true;
  if (document.documentElement.dataset.hudIntensity === 'minimal') return true;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }
  return false;
}

export function emitMechaVfx(trigger: MechaVfxTrigger): void {
  if (isVfxSuppressed()) return;
  window.dispatchEvent(new CustomEvent<MechaVfxTrigger>(MECHA_VFX_EVENT, { detail: trigger }));
}

function resolveEnergyTargets(originX: number, originY: number): Array<{ x: number; y: number }> {
  if (typeof document === 'undefined') return [];
  const selectors = [
    '[data-vfx-xp-target="true"]',
    '[data-testid="hex-momentum-reactor"]',
    '[data-testid="sidebar-xp-card"]',
  ];
  const targets: Array<{ x: number; y: number }> = [];
  for (const selector of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (const el of Array.from(nodes)) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      targets.push({
        x: Math.round(rect.left + rect.width * 0.5),
        y: Math.round(rect.top + rect.height * 0.5),
      });
      break;
    }
    if (targets.length >= 2) break;
  }
  if (targets.length === 0) {
    targets.push({ x: originX + 120, y: Math.max(48, originY - 110) });
  }
  return targets;
}

// Deterministic pseudo-random for clean 5-frame lightning flicker
function hashFloat(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function buildMidpointPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  seed: number,
  displace: number,
  depth: number,
): Array<[number, number]> {
  let pts: Array<[number, number]> = [
    [x0, y0],
    [x1, y1],
  ];
  let amp = displace;
  for (let d = 0; d < depth; d++) {
    const next: Array<[number, number]> = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const jitter = (hashFloat(seed + d * 31.7 + i * 13.3) - 0.5) * 2 * amp;
      next.push([mx + nx * jitter, my + ny * jitter]);
      next.push([bx, by]);
    }
    pts = next;
    amp *= 0.54;
  }
  return pts;
}

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  bolt: LightningBolt,
  progress: number,
  frameIdx: number,
): void {
  const alpha = progress < 0.2 ? progress / 0.2 : Math.pow(1 - (progress - 0.2) / 0.8, 1.3);
  if (alpha <= 0.01) return;

  const dist = Math.hypot(bolt.toX - bolt.fromX, bolt.toY - bolt.fromY);
  const displace = Math.min(34, Math.max(12, dist * 0.085));
  const frameSeed = bolt.seed + frameIdx * 19.37;
  const pts = buildMidpointPath(bolt.fromX, bolt.fromY, bolt.toX, bolt.toY, frameSeed, displace, 4);

  const trace = (points: Array<[number, number]>, width: number, strokeStyle: string, opacity: number) => {
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
    ctx.restore();
  };

  // Thin colored plasma aura + razor 1.4px pure white hot core
  trace(pts, 5.2, bolt.color, alpha * 0.34);
  trace(pts, 2.4, bolt.color, alpha * 0.78);
  trace(pts, 1.4, '#FFFFFF', alpha * 0.98);

  // Subtle 1-2 micro-forks branching off mid-segment
  if (bolt.hasFork && pts.length > 8) {
    const forkIdx = Math.floor(pts.length * 0.42);
    const [fx, fy] = pts[forkIdx];
    const dirX = bolt.toX - bolt.fromX;
    const dirY = bolt.toY - bolt.fromY;
    const forkAngle = Math.atan2(dirY, dirX) + (hashFloat(frameSeed + 5.1) > 0.5 ? 0.52 : -0.52);
    const forkLen = Math.min(44, dist * 0.22);
    const forkPts = buildMidpointPath(
      fx,
      fy,
      fx + Math.cos(forkAngle) * forkLen,
      fy + Math.sin(forkAngle) * forkLen,
      frameSeed + 71.1,
      8,
      2,
    );
    trace(forkPts, 2.6, bolt.color, alpha * 0.45);
    trace(forkPts, 1.0, '#FFFFFF', alpha * 0.82);
  }

  // Arrival flare dot at XP target
  ctx.save();
  ctx.globalAlpha = alpha * 0.9;
  const rad = 6 + (1 - progress) * 10;
  const grad = ctx.createRadialGradient(bolt.toX, bolt.toY, 0, bolt.toX, bolt.toY, rad);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.35, bolt.color);
  grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(bolt.toX, bolt.toY, rad, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawReticleAndFlare(ctx: CanvasRenderingContext2D, burst: CanvasBurst, ageMs: number): void {
  if (ageMs > 200) return;
  const t = ageMs / 200;
  const ease = 1 - Math.pow(1 - t, 3);
  const alpha = t < 0.72 ? 1 : (1 - t) / 0.28;

  // 1a. Contracting 4-corner right-angle laser reticle
  const half = 36 - ease * 22;
  const arm = 8;
  ctx.save();
  ctx.globalAlpha = alpha * 0.95;
  ctx.strokeStyle = burst.color;
  ctx.lineWidth = 1.6;
  const corners: Array<[number, number, number, number]> = [
    [-1, -1, 1, 1],
    [1, -1, -1, 1],
    [-1, 1, 1, -1],
    [1, 1, -1, -1],
  ];
  for (const [sx, sy, dx, dy] of corners) {
    const cx = burst.x + sx * half;
    const cy = burst.y + sy * half;
    ctx.beginPath();
    ctx.moveTo(cx + dx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * arm);
    ctx.stroke();
  }

  // 1b. Anamorphic knife-thin horizontal white-core lens flare cut
  const flareHalfW = 16 + ease * 72;
  const grad = ctx.createLinearGradient(burst.x - flareHalfW, burst.y, burst.x + flareHalfW, burst.y);
  grad.addColorStop(0, 'rgba(0, 240, 255, 0)');
  grad.addColorStop(0.32, burst.color);
  grad.addColorStop(0.5, '#FFFFFF');
  grad.addColorStop(0.68, burst.color);
  grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
  ctx.globalAlpha = alpha * 0.95;
  ctx.fillStyle = grad;
  ctx.fillRect(burst.x - flareHalfW, burst.y - 1.1, flareHalfW * 2, 2.2);
  ctx.restore();
}

function drawShards(ctx: CanvasRenderingContext2D, burst: CanvasBurst, ageMs: number): void {
  if (ageMs > 380) return;
  const progress = ageMs / 380;
  const alpha = Math.pow(1 - progress, 1.35);

  for (const s of burst.shards) {
    s.prevX = s.x;
    s.prevY = s.y;
    s.x += s.vx;
    s.y += s.vy;
    s.vx *= 0.92;
    s.vy = s.vy * 0.92 + 0.04;

    const angle = Math.atan2(s.vy, s.vx);
    const len = s.length * (1 - progress * 0.45);
    const wid = s.width * (1 - progress * 0.48);

    // Velocity motion trail
    ctx.save();
    ctx.globalAlpha = alpha * 0.5;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = Math.max(1, wid * 0.75);
    ctx.beginPath();
    ctx.moveTo(s.prevX - s.vx * 1.4, s.prevY - s.vy * 1.4);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
    ctx.restore();

    // Tapered needle prism shard
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(0, wid);
    ctx.lineTo(-len * 0.65, 0);
    ctx.lineTo(0, -wid);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(len * 0.55, 0);
    ctx.lineTo(0, wid * 0.42);
    ctx.lineTo(-len * 0.3, 0);
    ctx.lineTo(0, -wid * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

const SHARD_PALETTE = ['#00F0FF', '#E8F6FF', '#FF4D00', '#0EE89A'];

/**
 * Surgical Additive-Blended (`lighter`) Canvas 2D Plasma Impact Engine.
 * Portaled to document.body with pointer-events: none and zero ambient dot clutter.
 * Renders:
 * 1. Contracting 4-corner laser reticle + knife-thin horizontal white-core lens flare (200ms)
 * 2. 10 velocity-trailed tapered prism shards with air-drag deceleration (380ms)
 * 3. 1-2 surgical midpoint-displacement plasma lightning bolts into [data-vfx-xp-target="true"] (360ms)
 * 4. Slanted obsidian +XP chip gliding smoothly upward (480ms)
 */
export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const burstsRef = useRef<CanvasBurst[]>([]);
  const rafRef = useRef<number>(0);
  const counterRef = useRef(0);
  const timersRef = useRef<Set<number>>(new Set());

  const [activeCount, setActiveCount] = useState(0);
  const [xpChips, setXpChips] = useState<XpChipItem[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (!mounted || typeof window === 'undefined') return;

    const resizeCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    };

    const render = (now: number) => {
      rafRef.current = 0;
      const canvas = canvasRef.current;
      if (!canvas || document.hidden) {
        burstsRef.current = [];
        setActiveCount(0);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const remaining: CanvasBurst[] = [];
      for (const burst of burstsRef.current) {
        const age = now - burst.bornAt;
        if (age >= burst.durationMs) continue;

        drawReticleAndFlare(ctx, burst, age);
        drawShards(ctx, burst, age);

        if (burst.bolts.length > 0 && age <= 360) {
          const boltProgress = age / 360;
          const frameIdx = Math.min(4, Math.floor(age / 72));
          for (const bolt of burst.bolts) {
            drawLightningBolt(ctx, bolt, boltProgress, frameIdx);
          }
          if (!burst.surgeFired && age >= 120) {
            burst.surgeFired = true;
            window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
            const primaryTarget = burst.bolts[0];
            window.dispatchEvent(
              new CustomEvent(OBSIDIAN_PULSE_EVENT, {
                detail: { x: primaryTarget.toX, y: primaryTarget.toY },
              }),
            );
          }
        }

        remaining.push(burst);
      }

      ctx.restore();
      burstsRef.current = remaining;
      setActiveCount(remaining.length);

      if (remaining.length > 0) {
        rafRef.current = requestAnimationFrame(render);
      }
    };

    const startLoop = () => {
      if (!rafRef.current) {
        resizeCanvas();
        rafRef.current = requestAnimationFrame(render);
      }
    };

    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const id = `vfx-${++counterRef.current}-${Date.now()}`;
      const baseColor = detail.color ?? '#00F0FF';
      const hasXpPayoff = Boolean(detail.xpLabel);
      const shardCount = Math.max(8, Math.min(12, detail.sparkCount ?? 10));

      const shards: PrismShard[] = Array.from({ length: shardCount }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / shardCount + ((idx % 3) - 1) * 0.16;
        const speed = (hasXpPayoff ? 5.2 : 3.8) + (idx % 4) * 1.4;
        return {
          x: detail.x,
          y: detail.y,
          prevX: detail.x,
          prevY: detail.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          length: 9 + (idx % 3) * 3.5,
          width: 1.6 + (idx % 2) * 0.6,
          color: idx % 2 === 0 ? baseColor : SHARD_PALETTE[idx % SHARD_PALETTE.length],
        };
      });

      const bolts: LightningBolt[] = hasXpPayoff
        ? (() => {
            const targets = resolveEnergyTargets(detail.x, detail.y);
            const primary = targets[0];
            const list: LightningBolt[] = [
              {
                fromX: detail.x,
                fromY: detail.y,
                toX: primary.x,
                toY: primary.y,
                color: baseColor,
                seed: counterRef.current * 17.3 + 1.1,
                hasFork: true,
              },
            ];
            if (targets[1]) {
              list.push({
                fromX: detail.x,
                fromY: detail.y,
                toX: targets[1].x,
                toY: targets[1].y,
                color: '#FF4D00',
                seed: counterRef.current * 29.7 + 4.3,
                hasFork: false,
              });
            }
            return list;
          })()
        : [];

      const newBurst: CanvasBurst = {
        id,
        bornAt: performance.now(),
        durationMs: hasXpPayoff ? 580 : 420,
        x: detail.x,
        y: detail.y,
        color: baseColor,
        shards,
        bolts,
        hasXpPayoff,
        surgeFired: false,
      };

      // Immediately dispatch obsidian pulse at click impact origin
      window.dispatchEvent(
        new CustomEvent(OBSIDIAN_PULSE_EVENT, { detail: { x: detail.x, y: detail.y } }),
      );

      burstsRef.current = [...burstsRef.current.slice(-4), newBurst];
      setActiveCount(burstsRef.current.length);
      startLoop();

      if (detail.xpLabel) {
        const chip: XpChipItem = {
          id,
          x: detail.x,
          y: detail.y,
          label: detail.xpLabel,
          color: baseColor,
        };
        setXpChips((prev) => [...prev.slice(-4), chip]);
        const chipTimer = window.setTimeout(() => {
          timersRef.current.delete(chipTimer);
          setXpChips((prev) => prev.filter((item) => item.id !== id));
        }, 500);
        timersRef.current.add(chipTimer);
      }
    };

    resizeCanvas();
    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    window.addEventListener('resize', resizeCanvas, { passive: true });
    return () => {
      window.removeEventListener(MECHA_VFX_EVENT, onVfx);
      window.removeEventListener('resize', resizeCanvas);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, [mounted]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      data-active-bursts={activeCount}
      className="pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      {xpChips.map((chip) => (
        <span
          key={chip.id}
          data-vfx-element="true"
          data-vfx-kind="xp-pop"
          className="vossan-vfx-xp-chip fixed pointer-events-none select-none font-mono text-[11px] font-bold uppercase tracking-[0.14em]"
          style={{
            left: chip.x,
            top: chip.y - 16,
            borderColor: chip.color,
          }}
        >
          <span className="inline-block skew-x-[12deg]">{chip.label}</span>
        </span>
      ))}
    </div>,
    document.body,
  );
};
