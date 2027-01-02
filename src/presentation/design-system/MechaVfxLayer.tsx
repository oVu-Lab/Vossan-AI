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
  lastJitterAt: number;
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

/** Midpoint-displacement thin pure-white core + electric-cobalt branching plasma arc. */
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

  if (depth >= 3 && Math.random() > 0.32) {
    const forkAngle = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 0.52 : -0.52);
    const forkLen = len * (0.22 + Math.random() * 0.16);
    buildLightningBolt(
      px,
      py,
      px + Math.cos(forkAngle) * forkLen,
      py + Math.sin(forkAngle) * forkLen,
      displace * 0.34,
      depth - 2,
      Math.max(0.7, width * 0.52),
      out,
    );
  }
}

function generateCeremonyBolts(x: number, y: number, targetX: number, targetY: number): BoltSegment[][] {
  const dist = Math.hypot(targetX - x, targetY - y);
  const displace = Math.max(24, Math.min(68, dist * 0.24));
  const primary: BoltSegment[] = [];
  buildLightningBolt(x, y, targetX, targetY, displace, 4, 1.9, primary);
  const secondary: BoltSegment[] = [];
  buildLightningBolt(
    x + (Math.random() - 0.5) * 14,
    y + (Math.random() - 0.5) * 14,
    targetX,
    targetY,
    displace * 0.85,
    3,
    1.15,
    secondary,
  );
  return [primary, secondary];
}

/** Razor chromatic-split horizontal optical slash / anamorphic flare (3 offset optical planes). */
function drawChromaticSlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  halfSpan: number,
  alpha: number,
  thickness: number,
  isDark: boolean,
) {
  const drawStrip = (dy: number, h: number, cMid: string, cEdge: string, op: number) => {
    const g = ctx.createLinearGradient(x - halfSpan, y + dy, x + halfSpan, y + dy);
    g.addColorStop(0, 'rgba(29, 107, 255, 0)');
    g.addColorStop(0.28, cEdge);
    g.addColorStop(0.5, cMid);
    g.addColorStop(0.72, cEdge);
    g.addColorStop(1, 'rgba(29, 107, 255, 0)');
    ctx.save();
    ctx.globalAlpha = alpha * op;
    ctx.fillStyle = g;
    ctx.fillRect(x - halfSpan, y + dy - h * 0.5, halfSpan * 2, h);
    ctx.restore();
  };

  // Top +1.5px Electric-Cobalt aberration hairline
  drawStrip(-1.5, Math.max(1, thickness * 0.65), isDark ? '#1D6BFF' : '#0F52E8', 'rgba(29, 107, 255, 0.45)', 0.72);
  // Bottom +1.5px Cryo-Blue aberration hairline
  drawStrip(1.5, Math.max(1, thickness * 0.65), isDark ? '#38BDF8' : '#0284C7', 'rgba(56, 189, 248, 0.45)', 0.78);
  // Center pure Ice-White / High-contrast sapphire razor core
  drawStrip(
    0,
    thickness,
    isDark ? '#F4FAFF' : '#06080D',
    isDark ? 'rgba(56, 189, 248, 0.82)' : 'rgba(15, 82, 232, 0.78)',
    0.96,
  );
}

/** Faceted 8-point chamfered crystal shockwave ring (never a generic smooth circle). */
function drawFacetedShockwave(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  isDark: boolean,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = isDark ? '#38BDF8' : '#0F52E8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  const inner = radius * 0.78;
  for (let i = 0; i < 4; i += 1) {
    const a = (Math.PI * 2 * i) / 4;
    const px = x + Math.cos(a) * inner;
    const py = y + Math.sin(a) * inner;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = isDark ? '#F4FAFF' : '#0284C7';
  ctx.lineWidth = 1.0;
  ctx.stroke();
  ctx.restore();
}

export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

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
      const cryoAura = isDark ? '#38BDF8' : '#0284C7';
      const hotCore = isDark ? '#F4FAFF' : '#06080D';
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
          // 320ms razor chromatic-split optical slash
          const cutAlpha = Math.sin(t * Math.PI);
          const halfSpan = 28 + easeOut * 58;
          drawChromaticSlash(ctx, fx.x, fx.y, halfSpan, cutAlpha, 2.0, isDark);
        } else {
          // 620ms Ceremony: Live re-jittering high-voltage plasma arcs (re-jitter every ~45ms during first 440ms)
          if (age < 440 && now - fx.lastJitterAt >= 45) {
            fx.bolts = generateCeremonyBolts(fx.x, fx.y, fx.targetX, fx.targetY);
            fx.lastJitterAt = now;
          }

          // Chromatic-aberration horizontal anamorphic lens flare
          if (t < 0.68) {
            const cutAlpha = Math.sin((t / 0.68) * Math.PI);
            const halfSpan = 72 + easeOut * 210;
            drawChromaticSlash(ctx, fx.x, fx.y, halfSpan, cutAlpha, 2.8, isDark);
          }

          // Faceted crystal shockwave burst at origin
          if (t < 0.64) {
            const waveAlpha = (1 - t / 0.64) * 0.85;
            drawFacetedShockwave(ctx, fx.x, fx.y, 14 + easeOut * 52, waveAlpha, isDark);
          }

          // Live crackling plasma arcs into [data-vfx-xp-target="true"]
          if (t < 0.82) {
            const boltAlpha = Math.pow(1 - t / 0.82, 0.72);
            const flicker = 0.82 + 0.18 * Math.sin(age * 0.16);
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            for (const bolt of fx.bolts) {
              ctx.globalAlpha = boltAlpha * 0.44 * flicker;
              ctx.strokeStyle = cobaltCore;
              for (const seg of bolt) {
                ctx.lineWidth = seg.width * 4.5;
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.stroke();
              }
              ctx.globalAlpha = boltAlpha * 0.86 * flicker;
              ctx.strokeStyle = cryoAura;
              for (const seg of bolt) {
                ctx.lineWidth = seg.width * 2.1;
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.stroke();
              }
              ctx.globalAlpha = boltAlpha * 0.98;
              ctx.strokeStyle = hotCore;
              for (const seg of bolt) {
                ctx.lineWidth = Math.max(0.85, seg.width * 0.85);
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.stroke();
              }
            }

            // Arrival implosion flare ring + optical crosshair at XP target
            const impR = Math.max(4, (1 - easeOut) * 26 + 4);
            ctx.globalAlpha = boltAlpha * 0.88;
            ctx.strokeStyle = cryoAura;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(fx.targetX, fx.targetY, impR, 0, Math.PI * 2);
            ctx.stroke();

            const cr = 7 + easeOut * 14;
            ctx.strokeStyle = hotCore;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(fx.targetX - cr, fx.targetY);
            ctx.lineTo(fx.targetX + cr, fx.targetY);
            ctx.moveTo(fx.targetX, fx.targetY - cr);
            ctx.lineTo(fx.targetX, fx.targetY + cr);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Geometric diamond & needle prism shards
        for (const s of fx.shards) {
          const sx = fx.x + s.vx * easeOut * 14;
          const sy = fx.y + s.vy * easeOut * 14 + t * t * 14;
          const ang = Math.atan2(s.vy, s.vx);
          const sc = 1 - t * 0.48;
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
      const baseColor = detail.color ?? (isDark ? '#38BDF8' : '#0F52E8');
      const shardCount = tier === 'ceremony' ? 14 : 6;
      const palette = isDark
        ? ['#F4FAFF', '#38BDF8', '#1D6BFF', baseColor]
        : ['#0F52E8', '#0284C7', '#06080D', baseColor];

      const shards: CanvasShard[] = Array.from({ length: shardCount }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / shardCount + (Math.random() - 0.5) * 0.35;
        const speed = tier === 'ceremony' ? 4.2 + Math.random() * 5.0 : 2.2 + Math.random() * 2.2;
        const isAmberSpark = tier === 'ceremony' && idx === shardCount - 1;
        return {
          x: detail.x,
          y: detail.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          len: tier === 'ceremony' ? 6.8 + Math.random() * 5.5 : 4.2 + Math.random() * 2.5,
          wid: tier === 'ceremony' ? 1.5 + Math.random() * 1.2 : 1.25,
          color: isAmberSpark ? 'amber' : palette[idx % palette.length],
          kind: idx % 2 === 0 ? 'needle' : 'diamond',
        };
      });

      const target = resolveEnergyTarget(detail.x, detail.y);
      const now = performance.now();
      const bolts: BoltSegment[][] =
        tier === 'ceremony' ? generateCeremonyBolts(detail.x, detail.y, target.x, target.y) : [];

      if (tier === 'ceremony') {
        window.dispatchEvent(
          new CustomEvent('vossan:obsidian-pulse', { detail: { clientX: detail.x, clientY: detail.y } }),
        );
      }

      effectsRef.current.push({
        tier,
        x: detail.x,
        y: detail.y,
        color: baseColor,
        bornAt: now,
        duration: tier === 'ceremony' ? 620 : 320,
        lastJitterAt: now,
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
        const clampedX = Math.max(24, Math.min(Math.max(24, window.innerWidth - 132), detail.x + 12));
        const clampedY = Math.max(24, Math.min(Math.max(24, window.innerHeight - 48), detail.y - 18));
        setBadges((prev) => [
          ...prev.slice(-4),
          {
            id: badgeId,
            x: clampedX,
            y: clampedY,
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
          className="obs-vfx-badge"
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
