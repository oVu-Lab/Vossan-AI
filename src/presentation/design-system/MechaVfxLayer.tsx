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
  badgeX?: number;
  badgeY?: number;
}

interface ShardSpec {
  angle: number;
  speed: number;
  length: number;
  width: number;
  colorIndex: number;
  kind: 'needle' | 'diamond';
}

interface TetherSpec {
  tx: number;
  ty: number;
  cx: number;
  cy: number;
  delayMs: number;
  colorIndex: number;
}

interface CanvasBurst {
  id: string;
  x: number;
  y: number;
  bornAt: number;
  durationMs: number;
  slashAngle: number;
  tier: MechaVfxTier;
  customColor?: string;
  shards: ShardSpec[];
  tethers: TetherSpec[];
}

interface XpPopItem {
  id: string;
  x: number;
  y: number;
  label: string;
  tier: MechaVfxTier;
}

const DARK_PALETTE = ['#2CF6FF', '#0EE89A', '#FF6B1A', '#F4FAFF'];
const LIGHT_PALETTE = ['#0052CC', '#047857', '#D9480F', '#0B1220'];

const VFX_BADGE_CSS = `
.obsidian-vfx-xp-badge {
  position: fixed;
  transform: translate(-50%, 0);
  padding: 2px 8px;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  background: #0b1220;
  color: #ffffff;
  border: 1px solid #0052cc;
  box-shadow: 0 4px 12px rgba(11, 18, 32, 0.28);
  pointer-events: none;
  white-space: nowrap;
  animation: obsidian-xp-float 680ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
.obsidian-vfx-xp-badge[data-tier="ceremony"] {
  padding: 4px 11px;
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: 0.11em;
  border-width: 1.5px;
  border-color: #d9480f;
  box-shadow: 0 6px 18px rgba(11, 18, 32, 0.36);
}
.dark .obsidian-vfx-xp-badge {
  background: #060c16;
  color: #ffffff;
  border-color: #2cf6ff;
  box-shadow: 0 0 12px rgba(44, 246, 255, 0.34);
}
.dark .obsidian-vfx-xp-badge[data-tier="ceremony"] {
  border-color: #ff6b1a;
  box-shadow: 0 0 18px rgba(255, 107, 26, 0.45);
}
@keyframes obsidian-xp-float {
  0% { opacity: 1; transform: translate(-50%, -2px) scale(0.96); }
  16% { opacity: 1; transform: translate(-50%, -10px) scale(1.03); }
  74% { opacity: 1; transform: translate(-50%, -24px) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -36px) scale(0.98); }
}
`;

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

function isDarkMode(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

export function emitMechaVfx(trigger: MechaVfxTrigger): void {
  if (isVfxSuppressed()) return;
  window.dispatchEvent(new CustomEvent<MechaVfxTrigger>(MECHA_VFX_EVENT, { detail: trigger }));
}

function resolveEnergyTargets(originX: number, originY: number): Array<{ tx: number; ty: number }> {
  if (typeof document === 'undefined') return [];
  const selectors = [
    '[data-vfx-xp-target="true"]',
    '[data-testid="hex-momentum-reactor"]',
    '[data-testid="sidebar-xp-card"]',
  ];
  const targets: Array<{ tx: number; ty: number }> = [];
  for (const selector of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (const el of Array.from(nodes)) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      targets.push({
        tx: rect.left + rect.width * 0.5,
        ty: rect.top + rect.height * 0.5,
      });
      break;
    }
    if (targets.length >= 2) break;
  }
  if (targets.length === 0) {
    targets.push({ tx: originX + 140, ty: Math.max(48, originY - 120) });
  }
  return targets;
}

function drawChamferedOctagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotationRad: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = rotationRad + (i * Math.PI) / 4;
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
 * Tiered Cut-Obsidian / Honed Ceramic Impact VFX Engine.
 * - 'routine' tier: crisp micro-reticle pulse + 5 razor shards (fast, restrained, zero clutter).
 * - 'ceremony' tier: dual counter-rotating octagonal shockwaves, diagonal kinetic slash, 16 high-energy
 *   shards, and 3 Bezier energy tethers arcing straight into [data-vfx-xp-target="true"].
 * - Portaled to document.body, sleeps at 0fps when idle, Dark ('lighter') & Light ('source-over') parity.
 */
export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstsRef = useRef<CanvasBurst[]>([]);
  const rafRef = useRef<number>(0);
  const timersRef = useRef<Set<number>>(new Set());
  const counterRef = useRef(0);
  const [xpPops, setXpPops] = useState<XpPopItem[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const stopLoop = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      ctx.clearRect(0, 0, vw, vh);
    };

    const renderFrame = (now: number) => {
      rafRef.current = 0;
      if (document.hidden || isVfxSuppressed()) {
        burstsRef.current = [];
        ctx.clearRect(0, 0, vw, vh);
        return;
      }

      const active = burstsRef.current;
      ctx.clearRect(0, 0, vw, vh);

      const dark = isDarkMode();
      const palette = dark ? DARK_PALETTE : LIGHT_PALETTE;
      const coreInk = dark ? '#FFFFFF' : '#0B1220';
      const innerFlash = dark ? '#E6FBFF' : '#FFFFFF';
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      for (let i = active.length - 1; i >= 0; i -= 1) {
        const b = active[i];
        const age = Math.max(0, now - b.bornAt);
        if (age >= b.durationMs) {
          active.splice(i, 1);
          continue;
        }

        const isCeremony = b.tier === 'ceremony';
        const primary = b.customColor
          ? dark
            ? b.customColor
            : b.customColor === '#2CF6FF'
              ? '#0052CC'
              : b.customColor === '#0EE89A'
                ? '#047857'
                : b.customColor === '#FF6B1A'
                  ? '#D9480F'
                  : b.customColor
          : palette[0];

        // 1. Shockwave ring: compact single reticle for routine; dual counter-rotating shockwaves for ceremony
        const ringDur = isCeremony ? 380 : 300;
        if (age < ringDur) {
          const p = age / ringDur;
          const ease = 1 - Math.pow(1 - p, 3);
          const radius = Math.max(1, (isCeremony ? 12 : 9) + ease * (isCeremony ? 82 : 34));
          const alpha = (1 - p) * (dark ? 0.92 : 0.94);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = primary;
          ctx.lineWidth = Math.max(dark ? 1.4 : 1.8, (1 - p) * (isCeremony ? (dark ? 3.6 : 4.2) : (dark ? 2.5 : 2.9)));
          drawChamferedOctagon(ctx, b.x, b.y, radius, Math.PI / 8 + p * (isCeremony ? 0.28 : 0.14));
          ctx.stroke();

          if (isCeremony) {
            ctx.globalAlpha = alpha * (dark ? 0.78 : 0.88);
            ctx.strokeStyle = dark ? palette[2] : '#C2410C';
            ctx.lineWidth = Math.max(dark ? 1.2 : 1.7, (1 - p) * (dark ? 2.6 : 3.2));
            drawChamferedOctagon(ctx, b.x, b.y, radius * 0.72, -p * 0.38);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2. High-velocity diagonal kinetic plasma slash (CEREMONY ONLY)
        if (isCeremony && age < 280) {
          const p = age / 280;
          const ease = 1 - Math.pow(1 - p, 2);
          const halfLen = 68 * (0.35 + ease * 0.78);
          const thick = (1 - p) * 5.6;
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.slashAngle);
          ctx.globalAlpha = (1 - p) * (dark ? 0.96 : 0.92);
          ctx.fillStyle = primary;
          ctx.beginPath();
          ctx.moveTo(halfLen, 0);
          ctx.lineTo(0, thick);
          ctx.lineTo(-halfLen, 0);
          ctx.lineTo(0, -thick);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = innerFlash;
          ctx.globalAlpha = (1 - p) * 0.88;
          ctx.beginPath();
          ctx.moveTo(halfLen * 0.74, 0);
          ctx.lineTo(0, thick * 0.44);
          ctx.lineTo(-halfLen * 0.74, 0);
          ctx.lineTo(0, -thick * 0.44);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 3. Angular obsidian-cyber shards (5 crisp micro-shards for routine; 16 wide shards for ceremony)
        const shardDur = isCeremony ? 560 : 380;
        if (age < shardDur) {
          const p = age / shardDur;
          const distEase = 1 - Math.pow(1 - p, 2.4);
          const fade = 1 - p * p;
          const maxDist = isCeremony ? 98 : 46;
          for (let sIdx = 0; sIdx < b.shards.length; sIdx += 1) {
            const s = b.shards[sIdx];
            const dist = distEase * s.speed * maxDist;
            const sx = b.x + Math.cos(s.angle) * dist;
            const sy = b.y + Math.sin(s.angle) * dist + p * p * (isCeremony ? 14 : 5);
            const scale = 1 - p * 0.45;
            const hL = s.length * scale * 0.5;
            const hW = s.width * scale * 0.5;

            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(s.angle);
            ctx.globalAlpha = fade * (dark ? 0.96 : 0.95);
            ctx.fillStyle = s.colorIndex === 0 ? primary : palette[s.colorIndex % palette.length];
            ctx.beginPath();
            if (s.kind === 'needle') {
              ctx.moveTo(hL * 1.5, 0);
              ctx.lineTo(-hL * 0.3, hW);
              ctx.lineTo(-hL * 1.6, 0);
              ctx.lineTo(-hL * 0.3, -hW);
            } else {
              ctx.moveTo(hL, 0);
              ctx.lineTo(0, hW);
              ctx.lineTo(-hL, 0);
              ctx.lineTo(0, -hW);
            }
            ctx.closePath();
            ctx.fill();

            if (!dark) {
              ctx.strokeStyle = coreInk;
              ctx.lineWidth = 0.85;
              ctx.globalAlpha = fade * 0.68;
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // 4. Bezier energy tether ribbons arcing to XP target (CEREMONY ONLY)
        for (let tIdx = 0; tIdx < b.tethers.length; tIdx += 1) {
          const tether = b.tethers[tIdx];
          const localAge = age - tether.delayMs;
          if (localAge <= 0 || localAge >= 480) continue;
          const tp = localAge / 480;
          const head = Math.min(1, tp * 1.25);
          const tail = Math.max(0, head - 0.36);
          const tetherColor = tether.colorIndex === 0 ? primary : palette[tether.colorIndex % palette.length];

          ctx.save();
          ctx.strokeStyle = tetherColor;
          ctx.lineWidth = dark ? 2.6 : 2.8;
          ctx.lineCap = 'butt';
          ctx.globalAlpha = (1 - tp * 0.72) * (dark ? 0.96 : 0.9);
          ctx.beginPath();
          const steps = 10;
          for (let k = 0; k <= steps; k += 1) {
            const u = tail + ((head - tail) * k) / steps;
            const inv = 1 - u;
            const px = inv * inv * b.x + 2 * inv * u * tether.cx + u * u * tether.tx;
            const py = inv * inv * b.y + 2 * inv * u * tether.cy + u * u * tether.ty;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();

          const invH = 1 - head;
          const hx = invH * invH * b.x + 2 * invH * head * tether.cx + head * head * tether.tx;
          const hy = invH * invH * b.y + 2 * invH * head * tether.cy + head * head * tether.ty;
          ctx.fillStyle = dark ? '#FFFFFF' : '#0B1220';
          ctx.beginPath();
          ctx.moveTo(hx + 5.5, hy);
          ctx.lineTo(hx, hy + 3.4);
          ctx.lineTo(hx - 5.5, hy);
          ctx.lineTo(hx, hy - 3.4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      if (active.length > 0) {
        rafRef.current = requestAnimationFrame(renderFrame);
      }
    };

    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const id = `vfx-${++counterRef.current}-${Date.now()}`;
      const tier: MechaVfxTier = detail.tier ?? 'routine';
      const isCeremony = tier === 'ceremony';
      const count = isCeremony
        ? Math.max(14, Math.min(18, detail.sparkCount ?? 16))
        : Math.max(4, Math.min(6, detail.sparkCount ?? 5));

      const shards: ShardSpec[] = Array.from({ length: count }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / count + ((idx % 3) - 1) * 0.14;
        return {
          angle,
          speed: isCeremony ? 0.76 + (idx % 4) * 0.24 : 0.7 + (idx % 3) * 0.2,
          length: isCeremony
            ? idx % 2 === 0
              ? 16 + (idx % 3) * 4
              : 9 + (idx % 3) * 2.5
            : idx % 2 === 0
              ? 12 + (idx % 2) * 3
              : 8.5,
          width: isCeremony ? (idx % 2 === 0 ? 3.4 : 5.4) : idx % 2 === 0 ? 2.8 : 4.2,
          colorIndex: isCeremony ? idx % 4 : idx % 2 === 0 ? 0 : 1,
          kind: idx % 2 === 0 ? 'needle' : 'diamond',
        };
      });

      const tethers: TetherSpec[] = isCeremony
        ? (() => {
            const targets = resolveEnergyTargets(detail.x, detail.y);
            return Array.from({ length: 3 }, (_, idx) => {
              const target = targets[idx % targets.length];
              const midX = (detail.x + target.tx) * 0.5;
              const midY = (detail.y + target.ty) * 0.5;
              const bend = (idx - 1) * 48;
              return {
                tx: target.tx + (idx - 1) * 10,
                ty: target.ty + (idx - 1) * 6,
                cx: midX + bend,
                cy: midY - 40 - Math.abs(bend) * 0.4,
                delayMs: idx * 32,
                colorIndex: idx,
              };
            });
          })()
        : [];

      const burstItem: CanvasBurst = {
        id,
        x: detail.x,
        y: detail.y,
        bornAt: performance.now(),
        durationMs: isCeremony ? 680 : 400,
        slashAngle: -0.56 + (counterRef.current % 3) * 0.18,
        tier,
        customColor: detail.color,
        shards,
        tethers,
      };

      burstsRef.current = [...burstsRef.current.slice(-4), burstItem];

      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(renderFrame);
      }

      if (detail.xpLabel) {
        const pop: XpPopItem = {
          id,
          x: detail.badgeX ?? detail.x,
          y: Math.max(24, (detail.badgeY ?? detail.y) - (isCeremony ? 40 : 22)),
          label: detail.xpLabel,
          tier,
        };
        setXpPops((prev) => [...prev.slice(-3), pop]);

        if (isCeremony) {
          const surgeTimer = window.setTimeout(() => {
            timersRef.current.delete(surgeTimer);
            window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
          }, 200);
          timersRef.current.add(surgeTimer);
        }

        const cleanupTimer = window.setTimeout(() => {
          timersRef.current.delete(cleanupTimer);
          setXpPops((prev) => prev.filter((item) => item.id !== id));
        }, 700);
        timersRef.current.add(cleanupTimer);
      }
    };

    const onVisibility = () => {
      if (document.hidden) stopLoop();
    };

    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener(MECHA_VFX_EVENT, onVfx);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      stopLoop();
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, [mounted]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      className="pointer-events-none fixed inset-0 z-[10050] overflow-hidden"
    >
      <style id="vossan-vfx-badge-css">{VFX_BADGE_CSS}</style>
      <canvas
        ref={canvasRef}
        data-testid="mecha-vfx-canvas"
        className="pointer-events-none fixed inset-0 w-full h-full z-0"
      />
      {xpPops.map((pop) => (
        <span
          key={pop.id}
          data-vfx-element="true"
          data-vfx-kind="xp-pop"
          data-tier={pop.tier}
          className="obsidian-vfx-xp-badge z-20"
          style={{
            left: pop.x,
            top: pop.y,
          }}
        >
          {pop.label}
        </span>
      ))}
    </div>,
    document.body,
  );
};

export default MechaVfxLayer;
