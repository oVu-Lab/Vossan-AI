import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export const MECHA_VFX_EVENT = 'vossan:mecha-vfx';
export const MECHA_REACTOR_SURGE_EVENT = 'vossan:reactor-surge';

export interface MechaVfxTrigger {
  x: number;
  y: number;
  color?: string;
  xpLabel?: string;
  sparkCount?: number;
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
  hasXpPayoff: boolean;
  customColor?: string;
  shards: ShardSpec[];
  tethers: TetherSpec[];
}

interface XpPopItem {
  id: string;
  x: number;
  y: number;
  label: string;
}

const DARK_PALETTE = ['#2CF6FF', '#0EE89A', '#FF6B1A', '#F4FAFF'];
const LIGHT_PALETTE = ['#0052CC', '#047857', '#D9480F', '#0B1220'];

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
 * High-Craft Cut-Obsidian / Honed Ceramic-Titanium Impact VFX Engine.
 * - Portaled directly to document.body so content-visibility: auto never offsets fixed coordinates.
 * - Zero floating holo-mote dots, zero round confetti, zero 60fps idle GPU loop (sleeps at 0fps when idle).
 * - Theme-aware optical parity: additive ('lighter') cryo-cyan/jade/signal plasma in Dark Mode;
 *   crisp 'source-over' deep cobalt/obsidian/vermilion/emerald in Light Mode (never washes out to white).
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
        const age = now - b.bornAt;
        if (age >= b.durationMs) {
          active.splice(i, 1);
          continue;
        }
        const t = Math.max(0, Math.min(1, age / b.durationMs));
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

        // 1. Primary chamfered-octagon shockwave ring (0 -> 340ms)
        if (age < 340) {
          const p = age / 340;
          const ease = 1 - Math.pow(1 - p, 3);
          const radius = 10 + ease * (b.hasXpPayoff ? 76 : 50);
          const alpha = (1 - p) * (dark ? 0.94 : 0.96);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = primary;
          ctx.lineWidth = Math.max(dark ? 1.4 : 2.0, (1 - p) * (dark ? 3.4 : 4.2));
          drawChamferedOctagon(ctx, b.x, b.y, radius, Math.PI / 8 + p * 0.25);
          ctx.stroke();

          // Secondary counter-rotated harmonic ring
          ctx.globalAlpha = alpha * (dark ? 0.72 : 0.86);
          ctx.strokeStyle = dark ? palette[2] : '#C2410C';
          ctx.lineWidth = Math.max(dark ? 1.1 : 1.6, (1 - p) * (dark ? 2.2 : 3.0));
          drawChamferedOctagon(ctx, b.x, b.y, radius * 0.72, -p * 0.35);
          ctx.stroke();
          ctx.restore();
        }

        // 2. High-velocity diagonal kinetic slash (0 -> 260ms)
        if (age < 260) {
          const p = age / 260;
          const ease = 1 - Math.pow(1 - p, 2);
          const halfLen = (b.hasXpPayoff ? 62 : 42) * (0.35 + ease * 0.75);
          const thick = (1 - p) * 5.2;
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
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.beginPath();
          ctx.moveTo(halfLen * 0.72, 0);
          ctx.lineTo(0, thick * 0.42);
          ctx.lineTo(-halfLen * 0.72, 0);
          ctx.lineTo(0, -thick * 0.42);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 3. Angular obsidian-cyber shards & velocity needles (0 -> 540ms)
        if (age < 540) {
          const p = age / 540;
          const distEase = 1 - Math.pow(1 - p, 2.4);
          const fade = 1 - p * p;
          for (let sIdx = 0; sIdx < b.shards.length; sIdx += 1) {
            const s = b.shards[sIdx];
            const dist = distEase * s.speed * (b.hasXpPayoff ? 94 : 62);
            const sx = b.x + Math.cos(s.angle) * dist;
            const sy = b.y + Math.sin(s.angle) * dist + p * p * 12;
            const scale = 1 - p * 0.45;
            const hL = s.length * scale * 0.5;
            const hW = s.width * scale * 0.5;

            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(s.angle);
            ctx.globalAlpha = fade * (dark ? 0.96 : 0.92);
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
              ctx.lineWidth = 0.65;
              ctx.globalAlpha = fade * 0.45;
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // 4. Bezier energy tether ribbons arcing to XP / Reactor target
        for (let tIdx = 0; tIdx < b.tethers.length; tIdx += 1) {
          const tether = b.tethers[tIdx];
          const localAge = age - tether.delayMs;
          if (localAge <= 0 || localAge >= 460) continue;
          const tp = localAge / 460;
          const head = Math.min(1, tp * 1.25);
          const tail = Math.max(0, head - 0.34);
          const tetherColor = tether.colorIndex === 0 ? primary : palette[tether.colorIndex % palette.length];

          ctx.save();
          ctx.strokeStyle = tetherColor;
          ctx.lineWidth = dark ? 2.4 : 2.6;
          ctx.lineCap = 'butt';
          ctx.globalAlpha = (1 - tp * 0.75) * (dark ? 0.94 : 0.88);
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

          // Sharp diamond head spark at leading tip
          const invH = 1 - head;
          const hx = invH * invH * b.x + 2 * invH * head * tether.cx + head * head * tether.tx;
          const hy = invH * invH * b.y + 2 * invH * head * tether.cy + head * head * tether.ty;
          ctx.fillStyle = dark ? '#FFFFFF' : '#0B1220';
          ctx.beginPath();
          ctx.moveTo(hx + 5, hy);
          ctx.lineTo(hx, hy + 3.2);
          ctx.lineTo(hx - 5, hy);
          ctx.lineTo(hx, hy - 3.2);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Prevent unused variable warning
        void t;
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
      const hasXpPayoff = Boolean(detail.xpLabel);
      const count = hasXpPayoff
        ? Math.max(12, Math.min(18, detail.sparkCount ?? 16))
        : Math.max(8, Math.min(12, detail.sparkCount ?? 10));

      const shards: ShardSpec[] = Array.from({ length: count }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / count + ((idx % 3) - 1) * 0.14;
        return {
          angle,
          speed: 0.72 + (idx % 4) * 0.24,
          length: idx % 2 === 0 ? 15 + (idx % 3) * 4 : 8 + (idx % 3) * 2.5,
          width: idx % 2 === 0 ? 3.2 : 5.2,
          colorIndex: idx % 4,
          kind: idx % 2 === 0 ? 'needle' : 'diamond',
        };
      });

      const tethers: TetherSpec[] = hasXpPayoff
        ? (() => {
            const targets = resolveEnergyTargets(detail.x, detail.y);
            return Array.from({ length: 3 }, (_, idx) => {
              const target = targets[idx % targets.length];
              const midX = (detail.x + target.tx) * 0.5;
              const midY = (detail.y + target.ty) * 0.5;
              const bend = (idx - 1) * 44;
              return {
                tx: target.tx + (idx - 1) * 10,
                ty: target.ty + (idx - 1) * 6,
                cx: midX + bend,
                cy: midY - 36 - Math.abs(bend) * 0.4,
                delayMs: idx * 35,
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
        durationMs: hasXpPayoff ? 660 : 480,
        slashAngle: -0.58 + (counterRef.current % 3) * 0.18,
        hasXpPayoff,
        customColor: detail.color,
        shards,
        tethers,
      };

      burstsRef.current = [...burstsRef.current.slice(-4), burstItem];

      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(renderFrame);
      }

      if (hasXpPayoff && detail.xpLabel) {
        const pop: XpPopItem = {
          id,
          x: detail.x,
          y: Math.max(24, detail.y - 36),
          label: detail.xpLabel,
        };
        setXpPops((prev) => [...prev.slice(-3), pop]);

        const surgeTimer = window.setTimeout(() => {
          timersRef.current.delete(surgeTimer);
          window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
        }, 210);
        timersRef.current.add(surgeTimer);

        const cleanupTimer = window.setTimeout(() => {
          timersRef.current.delete(cleanupTimer);
          setXpPops((prev) => prev.filter((item) => item.id !== id));
        }, 720);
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
