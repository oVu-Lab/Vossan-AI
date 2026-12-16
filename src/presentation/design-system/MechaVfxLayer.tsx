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
  tier: MechaVfxTier;
}

interface DiamondShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  wid: number;
  color: string;
}

interface LightningSegment {
  points: Array<{ x: number; y: number }>;
  branches: Array<Array<{ x: number; y: number }>>;
}

interface ActiveCanvasEffect {
  tier: MechaVfxTier;
  x: number;
  y: number;
  color: string;
  bornAt: number;
  duration: number;
  shards: DiamondShard[];
  bolts: LightningSegment[];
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

function resolveXpTarget(originX: number, originY: number): { x: number; y: number } {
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
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      };
    }
  }
  return { x: originX + 160, y: Math.max(48, originY - 140) };
}

/** Midpoint-displacement branching plasma lightning generator. */
function buildPlasmaBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  depth: number,
): Array<{ x: number; y: number }> {
  let pts: Array<{ x: number; y: number }> = [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ];
  let disp = jitter;
  for (let d = 0; d < depth; d += 1) {
    const next: Array<{ x: number; y: number }> = [pts[0]];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const offset = (Math.random() - 0.5) * 2 * disp;
      next.push({ x: mx + nx * offset, y: my + ny * offset });
      next.push(b);
    }
    pts = next;
    disp *= 0.55;
  }
  return pts;
}

function drawOctagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotRad: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = rotRad + (i * Math.PI) / 4;
    const px = cx + Math.cos(a) * radius;
    const py = cy + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

/**
 * Tiered Cyber VFX Engine (Monolith Obsidian × Kinetic Hardware).
 * - Portaled to document.body so Hero Core & Cockpit clicks never offset or clip.
 * - Zero ambient `.mecha-holo-mote` dots.
 * - Sleeps strictly at 0fps when no effect is active.
 * - Routine tier: crisp octagonal reticle + 5 directional diamond shards + offset floating XP badge.
 * - Ceremony tier: midpoint-displacement branching plasma lightning bolts arcing into `[data-vfx-xp-target="true"]`
 *   + twin counter-rotating octagonal shockwaves + anamorphic horizontal optical cut + `vossan:obsidian-pulse`.
 */
export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = () => {
  const [badges, setBadges] = useState<FloatingBadge[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const effectsRef = useRef<ActiveCanvasEffect[]>([]);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const counterRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const render = (now: number) => {
      rafRef.current = null;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || document.hidden) {
        effectsRef.current.length = 0;
        if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        return;
      }

      const w = window.innerWidth;
      const h = window.innerHeight;
      const isDark = document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

      for (let i = effectsRef.current.length - 1; i >= 0; i -= 1) {
        const fx = effectsRef.current[i];
        const age = now - fx.bornAt;
        if (age >= fx.duration) {
          effectsRef.current.splice(i, 1);
          continue;
        }
        const t = Math.max(0, Math.min(1, age / fx.duration));
        const easeOut = 1 - Math.pow(1 - t, 3);
        const alpha = Math.max(0, 1 - t);

        if (fx.tier === 'routine') {
          // Snappy octagonal micro-reticle
          ctx.save();
          ctx.globalAlpha = alpha * 0.9;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.2;
          drawOctagon(ctx, fx.x, fx.y, 14 + easeOut * 28, t * 0.7);
          ctx.stroke();
          ctx.restore();
        } else {
          // Ceremony: Twin counter-rotating octagonal shockwaves
          ctx.save();
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.2 * (1 - t * 0.5);
          ctx.globalAlpha = alpha * 0.92;
          drawOctagon(ctx, fx.x, fx.y, 16 + easeOut * 66, t * 1.1);
          ctx.stroke();

          ctx.strokeStyle = isDark ? '#E8F7FF' : '#07090D';
          ctx.lineWidth = 1.2;
          ctx.globalAlpha = alpha * 0.7;
          drawOctagon(ctx, fx.x, fx.y, 12 + easeOut * 46, -t * 1.45);
          ctx.stroke();

          // Anamorphic horizontal optical cut
          if (t < 0.55) {
            const cutAlpha = (1 - t / 0.55) * 0.92;
            const cutHalfW = 44 + easeOut * 170;
            const grad = ctx.createLinearGradient(fx.x - cutHalfW, fx.y, fx.x + cutHalfW, fx.y);
            grad.addColorStop(0, 'rgba(255,59,29,0)');
            grad.addColorStop(0.28, fx.color);
            grad.addColorStop(0.5, isDark ? '#FFFFFF' : fx.color);
            grad.addColorStop(0.72, fx.color);
            grad.addColorStop(1, 'rgba(255,59,29,0)');
            ctx.globalAlpha = cutAlpha;
            ctx.fillStyle = grad;
            ctx.fillRect(fx.x - cutHalfW, fx.y - 1.5, cutHalfW * 2, 3);
          }

          // Midpoint-displacement branching plasma lightning bolts
          if (t < 0.72) {
            const boltAlpha = Math.max(0, 1 - t / 0.72);
            for (const bolt of fx.bolts) {
              const drawPath = (pts: Array<{ x: number; y: number }>) => {
                ctx.beginPath();
                pts.forEach((pt, idx) => {
                  if (idx === 0) ctx.moveTo(pt.x, pt.y);
                  else ctx.lineTo(pt.x, pt.y);
                });
                ctx.stroke();
              };

              // Outer Hyper-Vermilion plasma edge
              ctx.globalAlpha = boltAlpha * 0.85;
              ctx.strokeStyle = isDark ? '#FF3B1D' : '#E02B00';
              ctx.lineWidth = isDark ? 5.2 : 4.2;
              ctx.lineJoin = 'miter';
              drawPath(bolt.points);

              // Pure white hot core
              ctx.globalAlpha = boltAlpha;
              ctx.strokeStyle = isDark ? '#FFFFFF' : '#FFF4F0';
              ctx.lineWidth = 1.8;
              drawPath(bolt.points);

              // Branches
              ctx.globalAlpha = boltAlpha * 0.72;
              ctx.strokeStyle = isDark ? '#FF3B1D' : '#E02B00';
              ctx.lineWidth = 1.6;
              for (const branch of bolt.branches) {
                drawPath(branch);
              }
            }
          }
          ctx.restore();
        }

        // Sharp directional diamond shards
        for (const s of fx.shards) {
          const sx = s.x + s.vx * easeOut;
          const sy = s.y + s.vy * easeOut;
          const angle = Math.atan2(s.vy, s.vx);
          const len = s.len * (1 - t * 0.45);
          const wid = s.wid * (1 - t * 0.45);
          ctx.save();
          ctx.translate(sx, sy);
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
          ctx.restore();
        }
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      if (effectsRef.current.length > 0) {
        rafRef.current = requestAnimationFrame(render);
      }
    };

    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const isDark = document.documentElement.classList.contains('dark');
      const tier: MechaVfxTier = detail.tier ?? (detail.xpLabel && (detail.sparkCount ?? 0) >= 12 ? 'ceremony' : 'routine');
      const defaultColor = isDark ? '#FF3B1D' : '#E02B00';
      const baseColor = detail.color ?? defaultColor;
      const shardCount = tier === 'ceremony' ? Math.max(10, Math.min(16, detail.sparkCount ?? 12)) : 5;

      const shards: DiamondShard[] = Array.from({ length: shardCount }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / shardCount + ((idx % 2) * 0.25 - 0.12);
        const dist = tier === 'ceremony' ? 48 + (idx % 4) * 20 : 24 + (idx % 3) * 10;
        return {
          x: detail.x,
          y: detail.y,
          vx: Math.cos(angle) * dist,
          vy: Math.sin(angle) * dist,
          len: tier === 'ceremony' ? 8 + (idx % 3) * 2.5 : 5.5 + (idx % 2) * 2,
          wid: tier === 'ceremony' ? 2.1 : 1.5,
          color: idx % 3 === 0 ? (isDark ? '#E8F7FF' : '#07090D') : baseColor,
        };
      });

      const bolts: LightningSegment[] = [];
      if (tier === 'ceremony') {
        const target = resolveXpTarget(detail.x, detail.y);
        for (let b = 0; b < 2; b += 1) {
          const pts = buildPlasmaBolt(
            detail.x,
            detail.y,
            target.x + (b === 0 ? 0 : 12),
            target.y + (b === 0 ? 0 : -6),
            b === 0 ? 28 : 20,
            4,
          );
          const branches: Array<Array<{ x: number; y: number }>> = [];
          const midIdx = Math.floor(pts.length * 0.45);
          const fork = pts[midIdx];
          if (fork) {
            branches.push(
              buildPlasmaBolt(
                fork.x,
                fork.y,
                fork.x + (b === 0 ? 44 : -42),
                fork.y + (b === 0 ? -36 : 30),
                12,
                3,
              ),
            );
          }
          bolts.push({ points: pts, branches });
        }
        window.dispatchEvent(
          new CustomEvent('vossan:obsidian-pulse', {
            detail: { x: detail.x, y: detail.y, strength: 1.0 },
          }),
        );
      }

      effectsRef.current.push({
        tier,
        x: detail.x,
        y: detail.y,
        color: baseColor,
        bornAt: performance.now(),
        duration: tier === 'ceremony' ? 560 : 380,
        shards,
        bolts,
      });

      if (rafRef.current === null) {
        render(performance.now());
      }

      if (detail.xpLabel) {
        const id = `vfx-${++counterRef.current}-${Date.now()}`;
        // Anchor floating XP badge offset away from task text
        const bx = Math.min(window.innerWidth - 92, Math.max(18, detail.x + 26));
        const by = Math.max(24, detail.y - 20);
        setBadges((prev) => [...prev.slice(-4), { id, x: bx, y: by, label: detail.xpLabel!, color: baseColor, tier }]);

        const surgeTimer = window.setTimeout(() => {
          timersRef.current.delete(surgeTimer);
          window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
        }, 180);
        timersRef.current.add(surgeTimer);

        const cleanupTimer = window.setTimeout(() => {
          timersRef.current.delete(cleanupTimer);
          setBadges((prev) => prev.filter((item) => item.id !== id));
        }, tier === 'ceremony' ? 760 : 580);
        timersRef.current.add(cleanupTimer);
      }
    };

    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener(MECHA_VFX_EVENT, onVfx);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      className="pointer-events-none fixed inset-0 z-[95] overflow-hidden"
    >
      <canvas ref={canvasRef} data-testid="mecha-vfx-canvas" className="block h-full w-full" />
      {badges.map((badge) => (
        <span
          key={badge.id}
          data-vfx-element="true"
          data-vfx-kind="xp-pop"
          data-vfx-tier={badge.tier}
          className="mo-vfx-xp-pop"
          style={{
            left: badge.x,
            top: badge.y,
            '--vfx-color': badge.color,
          } as React.CSSProperties}
        >
          {badge.label}
        </span>
      ))}
    </div>,
    document.body,
  );
};

export default MechaVfxLayer;
