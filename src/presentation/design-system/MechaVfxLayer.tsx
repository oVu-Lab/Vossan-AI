import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useReducedMotionSafe } from './motion';
export type HudIntensity = 'minimal' | 'standard' | 'max';

export const MECHA_VFX_EVENT = 'vossan:mecha-vfx';
export const MECHA_REACTOR_SURGE_EVENT = 'vossan:reactor-surge';

export interface MechaVfxDetail {
  x?: number;
  y?: number;
  color?: string;
  xpLabel?: string;
  sparkCount?: number;
}

interface ReticleItem {
  id: number;
  x: number;
  y: number;
  color: string;
}

interface SlashItem {
  id: number;
  x: number;
  y: number;
  color: string;
}

interface ChipItem {
  id: number;
  x: number;
  y: number;
  label: string;
  color: string;
}

export function emitMechaVfx(detail: MechaVfxDetail = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<MechaVfxDetail>(MECHA_VFX_EVENT, { detail }));
  window.dispatchEvent(new Event(MECHA_REACTOR_SURGE_EVENT));
}

let nextVfxId = 1;

/**
 * AAA Tactical Impact Choreography Layer (Zero Particle Scatter):
 * - 1) 4-corner geometric lock-on reticle snapping inward (180ms)
 * - 2) Razor 2px symmetric horizontal optical slash (240ms)
 * - 3) Stark slanted/chamfered +XP / LOCKED tactical chip rising cleanly (400ms)
 * - Zero canvas particles, zero floating ambient motes, strict <= 420ms GPU transform/opacity
 */
export const MechaVfxLayer: React.FC<{ intensity?: HudIntensity; suppressAmbient?: boolean }> = ({ intensity, suppressAmbient }) => {
  const location = useLocation();
  const reducedMotion = useReducedMotionSafe();
  const resolvedIntensity = intensity ?? ((typeof document !== 'undefined' ? document.documentElement.dataset.hudIntensity : undefined) as HudIntensity | undefined) ?? 'standard';
  const serene = Boolean(suppressAmbient) || location.pathname.startsWith('/breathing');
  const enabled = !reducedMotion && resolvedIntensity !== 'minimal' && !serene;

  const [reticles, setReticles] = useState<ReticleItem[]>([]);
  const [slashes, setSlashes] = useState<SlashItem[]>([]);
  const [chips, setChips] = useState<ChipItem[]>([]);

  useEffect(() => {
    if (!enabled) return;

    const onVfx = (event: Event) => {
      const detail = (event as CustomEvent<MechaVfxDetail>).detail ?? {};
      const x = typeof detail.x === 'number' && Number.isFinite(detail.x) ? detail.x : window.innerWidth * 0.5;
      const y = typeof detail.y === 'number' && Number.isFinite(detail.y) ? detail.y : window.innerHeight * 0.45;
      const color = detail.color ?? 'var(--endfield-accent)';
      const id = nextVfxId++;

      setReticles((prev) => [...prev.slice(-3), { id, x, y, color }]);
      setSlashes((prev) => [...prev.slice(-3), { id, x, y, color }]);

      const label = detail.xpLabel || 'LOCKED';
      setChips((prev) => [...prev.slice(-3), { id, x, y: Math.max(48, y - 14), label, color }]);

      window.setTimeout(() => {
        setReticles((prev) => prev.filter((item) => item.id !== id));
      }, 200);

      window.setTimeout(() => {
        setSlashes((prev) => prev.filter((item) => item.id !== id));
      }, 260);

      window.setTimeout(() => {
        setChips((prev) => prev.filter((item) => item.id !== id));
      }, 420);
    };

    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    return () => window.removeEventListener(MECHA_VFX_EVENT, onVfx);
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      {/* 1. Fast 4-Corner Geometric Lock-On Reticle (180ms) */}
      {reticles.map((r) => (
        <svg
          key={`ret-${r.id}`}
          viewBox="0 0 44 44"
          className="mecha-vfx-reticle"
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
        >
          <path
            d="M2 12 V2 H12 M32 2 H42 V12 M42 32 V42 H32 M12 42 H2 V32"
            fill="none"
            stroke={r.color}
            strokeWidth="2.2"
            strokeLinecap="square"
          />
          <rect x="20" y="20" width="4" height="4" fill="var(--endfield-signal)" />
        </svg>
      ))}

      {/* 2. Razor 2px Symmetric Horizontal Optical Slash (240ms) */}
      {slashes.map((s) => (
        <span
          key={`sl-${s.id}`}
          className="mecha-vfx-slash"
          style={
            {
              left: `${s.x}px`,
              top: `${s.y}px`,
              '--vfx-color': s.color,
            } as React.CSSProperties
          }
        />
      ))}

      {/* 3. Stark Slanted/Chamfered Tactical Chip (+XP / LOCKED, 400ms) */}
      {chips.map((c) => (
        <span
          key={`xp-${c.id}`}
          className="mecha-vfx-xp"
          style={
            {
              left: `${c.x}px`,
              top: `${c.y}px`,
              '--vfx-color': c.color,
            } as React.CSSProperties
          }
        >
          {c.label}
        </span>
      ))}
    </div>
  );
};
