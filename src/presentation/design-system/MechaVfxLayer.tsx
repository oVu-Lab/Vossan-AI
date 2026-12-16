import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export const MECHA_VFX_EVENT = 'vossan:mecha-vfx';
export const MECHA_REACTOR_SURGE_EVENT = 'vossan:reactor-surge';

export type MechaVfxTier = 'routine' | 'ceremony';

export interface MechaVfxTrigger {
  x: number;
  y: number;
  color?: string;
  xpLabel?: string;
  sparkCount?: number;
  tier?: MechaVfxTier;
}

interface FloatingBadge {
  id: string;
  x: number;
  y: number;
  label: string;
  color: string;
}

interface BoltSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

interface CanvasShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  wid: number;
  color: string;
  kind: 'diamond' | 'needle';
}

interface CanvasEffect {
  tier: MechaVfxTier;
  x: number;
  y: number;
  color: string;
  bornAt: number;
  duration: number;
  shards: CanvasShard[];
  bolts: BoltSegment[][];
  targetX: number;
  targetY: number;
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

function resolveEnergyTarget(originX: number, originY: number): { x: number; y: number } {
  if (typeof document === 'undefined') return { x: originX + 140, y: originY - 120 };
  const selectors = [
    '[data-vfx-xp-target="true"]',
    '[data-testid="hex-momentum-reactor"]',
    '[data-testid="sidebar-xp-card"]',
  ];
  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
    }
  }
  return { x: originX + 120, y: Math.max(48, originY - 130) };
}

/** Midpoint-displacement branching Electric-Cobalt / Cryo-Ice plasma lightning bolt. */
function buildLightningBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  displace: number,
  depth: number,
  width: number,
  out: BoltSegment[],
): void {
  if (depth === 0 || displace < 3) {
    out.push({ x1, y1, x2, y2, width });
    return;
  }
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const offset = (Math.random() - 0.5) * displace;
  const px = mx + nx * offset;
  const py = my + ny * offset;

  buildLightningBolt(x1, y1, px, py, displace * 0.54, depth - 1, width, out);
  buildLightningBolt(px, py, x2, y2, displace * 0.54, depth - 1, width, out);

  // Subtle branching fork on primary trunk
  if (depth >= 3 && Math.random() > 0.35) {
    const forkAngle = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 0.55 : -0.55);
    const forkLen = len * (0.22 + Math.random() * 0.16);
    buildLightningBolt(
      px,
      py,
      px + Math.cos(forkAngle) * forkLen,
      py + Math.sin(forkAngle) * forkLen,
      displace * 0.35,
      depth - 2,
      Math.max(0.8, width * 0.55),
      out,
    );
  }
}

function drawOctagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = rotation + (i * Math.PI) / 4;
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

/**
 * Tiered Electric-Blue Cyber VFX Layer (portaled to document.body, strict 0fps idle sleep):
 * - Zero ambient .mecha-holo-mote dots
 * - Routine tier: crisp cryo-blue/emerald octagonal micro-reticle + 5 velocity shards + offset floating XP badge
 * - Ceremony tier: midpoint-displacement branching Electric-Cobalt / Cryo-Ice plasma lightning bolts
 *   arcing into [data-vfx-xp-target="true"] + twin counter-rotating octagonal shockwaves +
 *   horizontal anamorphic optical cut + vossan:obsidian-pulse WebGL shockwave
 */
export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const effectsRef = useRef<CanvasEffect[]>([]);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const counterRef = useRef(0);
  const [badges, setBadges] = useState<FloatingBadge[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const renderLoop = (now: number) => {
      rafRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas || document.hidden) {
        effectsRef.current = [];
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cssW = window.innerWidth;
      const cssH = window.innerHeight;
      const reqW = Math.round(cssW * dpr);
      const reqH = Math.round(cssH * dpr);
      if (canvas.width !== reqW || canvas.height !== reqH) {
        canvas.width = reqW;
        canvas.height = reqH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const isDark = document.documentElement.classList.contains('dark');
      const blendMode: GlobalCompositeOperation = isDark ? 'lighter' : 'source-over';
      const cobaltCore = isDark ? '#1D6BFF' : '#0F52E8';
      const cryoAura = isDark ? '#2EE6FF' : '#0284C7';
      const hotCore = isDark ? '#EDF9FF' : '#FFFFFF';
      const amberSpark = '#FF5A1F';

      const active = effectsRef.current;
      for (let i = active.length - 1; i >= 0; i -= 1) {
        const fx = active[i];
        const age = now - fx.bornAt;
        if (age >= fx.duration) {
          active.splice(i, 1);
          continue;
        }
        const t = Math.max(0, Math.min(1, age / fx.duration));
        const easeOut = 1 - Math.pow(1 - t, 3);
        const fade = 1 - t;

        ctx.globalCompositeOperation = blendMode;

        if (fx.tier === 'routine') {
          // Crisp octagonal micro-reticle
          const r = 10 + easeOut * 28;
          ctx.save();
          ctx.globalAlpha = fade * 0.92;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 1.6;
          drawOctagon(ctx, fx.x, fx.y, r, t * 0.65);
          ctx.stroke();

          // Inner cryo glint
          ctx.strokeStyle = hotCore;
          ctx.globalAlpha = Math.max(0, (1 - t * 1.6) * 0.85);
          ctx.lineWidth = 1;
          drawOctagon(ctx, fx.x, fx.y, r * 0.56, -t * 0.9);
          ctx.stroke();
          ctx.restore();
        } else {
          // Ceremony Tier:
          // 1. Twin counter-rotating octagonal shockwaves
          const rOuter = 16 + easeOut * 110;
          const rInner = 10 + easeOut * 74;
          ctx.save();
          ctx.globalAlpha = fade * 0.95;
          ctx.strokeStyle = cryoAura;
          ctx.lineWidth = 2.2 * (1 - t * 0.4);
          drawOctagon(ctx, fx.x, fx.y, rOuter, t * 1.25);
          ctx.stroke();

          ctx.strokeStyle = cobaltCore;
          ctx.lineWidth = 1.8 * (1 - t * 0.35);
          drawOctagon(ctx, fx.x, fx.y, rInner, -t * 1.65 + Math.PI / 8);
          ctx.stroke();
          ctx.restore();

          // 2. Horizontal anamorphic optical cut
          if (t < 0.62) {
            const cutAlpha = Math.sin((t / 0.62) * Math.PI);
            const halfSpan = 56 + easeOut * 165;
            const grad = ctx.createLinearGradient(fx.x - halfSpan, fx.y, fx.x + halfSpan, fx.y);
            grad.addColorStop(0, 'rgba(29, 107, 255, 0)');
            grad.addColorStop(0.28, isDark ? 'rgba(46, 230, 255, 0.72)' : 'rgba(15, 82, 232, 0.65)');
            grad.addColorStop(0.5, isDark ? 'rgba(237, 249, 255, 0.98)' : 'rgba(255, 255, 255, 0.95)');
            grad.addColorStop(0.72, isDark ? 'rgba(46, 230, 255, 0.72)' : 'rgba(15, 82, 232, 0.65)');
            grad.addColorStop(1, 'rgba(29, 107, 255, 0)');
            ctx.save();
            ctx.globalAlpha = cutAlpha * 0.95;
            ctx.fillStyle = grad;
            ctx.fillRect(fx.x - halfSpan, fx.y - 1.5, halfSpan * 2, 3);
            ctx.restore();
          }

          // 3. Midpoint-displacement branching Electric-Cobalt / Cryo-Ice plasma lightning bolts
          if (t < 0.78) {
            const boltAlpha = Math.pow(1 - t / 0.78, 0.7);
            const flicker = 0.78 + 0.22 * Math.sin(age * 0.14);
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            for (const bolt of fx.bolts) {
              // Outer Electric-Cobalt optical aura
              ctx.globalAlpha = boltAlpha * 0.45 * flicker;
              ctx.strokeStyle = cobaltCore;
              for (const seg of bolt) {
                ctx.lineWidth = seg.width * 5.2;
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.stroke();
              }
              // Mid Cryo-Blue glow
              ctx.globalAlpha = boltAlpha * 0.85 * flicker;
              ctx.strokeStyle = cryoAura;
              for (const seg of bolt) {
                ctx.lineWidth = seg.width * 2.4;
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.stroke();
              }
              // Pure ice-white hot plasma core
              ctx.globalAlpha = boltAlpha * 0.98;
              ctx.strokeStyle = hotCore;
              for (const seg of bolt) {
                ctx.lineWidth = Math.max(0.9, seg.width * 0.95);
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.stroke();
              }
            }

            // Impact flash at XP target
            const impR = 8 + easeOut * 20;
            ctx.globalAlpha = boltAlpha * 0.8;
            ctx.strokeStyle = cryoAura;
            ctx.lineWidth = 1.6;
            drawOctagon(ctx, fx.targetX, fx.targetY, impR, -t * 2.1);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Velocity shards (5 for routine, 14 for ceremony including subtle amber sparks)
        for (const s of fx.shards) {
          const sx = fx.x + s.vx * easeOut * 14;
          const sy = fx.y + s.vy * easeOut * 14 + t * t * 18;
          const ang = Math.atan2(s.vy, s.vx);
          const sc = 1 - t * 0.5;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(ang);
          ctx.globalAlpha = fade * 0.95;
          ctx.fillStyle = s.color === 'amber' ? amberSpark : s.color;
          ctx.beginPath();
          if (s.kind === 'needle') {
            ctx.moveTo(s.len * sc, 0);
            ctx.lineTo(-s.len * 0.6 * sc, s.wid * sc);
            ctx.lineTo(-s.len * 0.25 * sc, 0);
            ctx.lineTo(-s.len * 0.6 * sc, -s.wid * sc);
          } else {
            ctx.moveTo(s.len * 0.65 * sc, 0);
            ctx.lineTo(0, s.wid * 1.15 * sc);
            ctx.lineTo(-s.len * 0.65 * sc, 0);
            ctx.lineTo(0, -s.wid * 1.15 * sc);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();

      if (effectsRef.current.length > 0 && !document.hidden) {
        rafRef.current = requestAnimationFrame(renderLoop);
      }
    };

    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const isDark = document.documentElement.classList.contains('dark');
      const tier: MechaVfxTier = detail.tier ?? 'routine';
      const baseColor = detail.color ?? (isDark ? '#2EE6FF' : '#0F52E8');
      const shardCount = tier === 'ceremony' ? 14 : 5;
      const palette = isDark
        ? [baseColor, '#2EE6FF', '#1D6BFF', '#EDF9FF', '#00E599']
        : [baseColor, '#0F52E8', '#0284C7', '#00A870', '#0F52E8'];

      const shards: CanvasShard[] = Array.from({ length: shardCount }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / shardCount + (Math.random() - 0.5) * 0.35;
        const speed = tier === 'ceremony' ? 4.2 + Math.random() * 5.2 : 2.1 + Math.random() * 2.2;
        const isAmberSpark = tier === 'ceremony' && idx === shardCount - 1;
        return {
          x: detail.x,
          y: detail.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          len: tier === 'ceremony' ? 7 + Math.random() * 6 : 4.5 + Math.random() * 3,
          wid: tier === 'ceremony' ? 1.8 + Math.random() * 1.4 : 1.4,
          color: isAmberSpark ? 'amber' : palette[idx % palette.length],
          kind: idx % 2 === 0 ? 'needle' : 'diamond',
        };
      });

      const target = resolveEnergyTarget(detail.x, detail.y);
      const bolts: BoltSegment[][] = [];
      if (tier === 'ceremony') {
        const dist = Math.hypot(target.x - detail.x, target.y - detail.y);
        const displace = Math.max(26, Math.min(72, dist * 0.24));
        const primary: BoltSegment[] = [];
        buildLightningBolt(detail.x, detail.y, target.x, target.y, displace, 4, 2.2, primary);
        bolts.push(primary);
        const secondary: BoltSegment[] = [];
        buildLightningBolt(
          detail.x + (Math.random() - 0.5) * 14,
          detail.y + (Math.random() - 0.5) * 14,
          target.x,
          target.y,
          displace * 0.85,
          3,
          1.35,
          secondary,
        );
        bolts.push(secondary);

        // Ripple WebGL Cut-Obsidian backdrop
        window.dispatchEvent(new CustomEvent('vossan:obsidian-pulse', { detail: { clientX: detail.x, clientY: detail.y } }));
      }

      effectsRef.current.push({
        tier,
        x: detail.x,
        y: detail.y,
        color: baseColor,
        bornAt: performance.now(),
        duration: tier === 'ceremony' ? 620 : 380,
        shards,
        bolts,
        targetX: target.x,
        targetY: target.y,
      });

      if (effectsRef.current.length > 6) {
        effectsRef.current.splice(0, effectsRef.current.length - 6);
      }

      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(renderLoop);
      }

      if (detail.xpLabel) {
        const badgeId = `xp-${++counterRef.current}-${Date.now()}`;
        setBadges((prev) => [
          ...prev.slice(-4),
          {
            id: badgeId,
            x: detail.x + 12,
            y: detail.y - 18,
            label: detail.xpLabel!,
            color: baseColor,
          },
        ]);
        const surgeTimer = window.setTimeout(() => {
          timersRef.current.delete(surgeTimer);
          window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
        }, 180);
        timersRef.current.add(surgeTimer);

        const cleanupTimer = window.setTimeout(() => {
          timersRef.current.delete(cleanupTimer);
          setBadges((prev) => prev.filter((b) => b.id !== badgeId));
        }, 680);
        timersRef.current.add(cleanupTimer);
      }
    };

    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    return () => {
      window.removeEventListener(MECHA_VFX_EVENT, onVfx);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      effectsRef.current = [];
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, [mounted]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      className="pointer-events-none fixed inset-0 z-[95] overflow-hidden"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {badges.map((badge) => (
        <span
          key={badge.id}
          data-vfx-element="true"
          data-vfx-kind="xp-pop"
          className="mecha-vfx-xp-pop"
          style={{
            left: badge.x,
            top: badge.y,
          }}
        >
          {badge.label}
        </span>
      ))}
    </div>,
    document.body,
  );
};

export default MechaVfxLayer;
