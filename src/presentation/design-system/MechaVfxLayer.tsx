import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
if (typeof window !== 'undefined') { void import('./MechaVfxLayer.css'); }

export const MECHA_VFX_EVENT = 'vossan:mecha-vfx';
export const MECHA_REACTOR_SURGE_EVENT = 'vossan:reactor-surge';

export interface MechaVfxTrigger {
  x: number;
  y: number;
  color?: string;
  xpLabel?: string;
  sparkCount?: number;
}

interface SparkItem {
  id: string;
  rotDeg: number;
  distPx: number;
  color: string;
}

interface StreakItem {
  id: string;
  dx: number;
  dy: number;
  angleDeg: number;
  delayMs: number;
  color: string;
}

interface ActiveBurst {
  id: string;
  x: number;
  y: number;
  color: string;
  xpLabel?: string;
  sparks: SparkItem[];
  streaks: StreakItem[];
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

function resolveEnergyTargets(originX: number, originY: number): Array<{ dx: number; dy: number; angleDeg: number }> {
  if (typeof document === 'undefined') return [];
  const selectors = [
    '[data-vfx-xp-target="true"]',
    '[data-testid="hex-momentum-reactor"]',
    '[data-testid="sidebar-xp-card"]',
  ];
  const targets: Array<{ dx: number; dy: number; angleDeg: number }> = [];
  for (const selector of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (const el of Array.from(nodes)) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const dx = Math.round(rect.left + rect.width / 2 - originX);
      const dy = Math.round(rect.top + rect.height / 2 - originY);
      const angleDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
      targets.push({ dx, dy, angleDeg });
      break;
    }
    if (targets.length >= 2) break;
  }
  if (targets.length === 0) {
    targets.push({ dx: 120, dy: -110, angleDeg: -42 });
  }
  return targets;
}

const SHARD_PALETTE = ['#00F0FF', '#E8F6FF', '#FF4D00', '#10B981', '#00F0FF'];

/**
 * Zero-dependency, GPU-composited Cyber-Mecha Impact Engine (<= 700ms).
 * - Zero floating ambient dots (purged completely).
 * - 1. 4-Corner Laser Lock-On Reticle (180ms)
 * - 2. Razor Plasma Horizontal Cut + Octagonal Shockwave (240ms)
 * - 3. 12 Sharp Geometric Diamond/Needle Prism Shards (420ms)
 * - 4. 3 Arcing Energy Bolts -> [data-vfx-xp-target="true"] + MECHA_REACTOR_SURGE_EVENT (480ms)
 * - 5. Slanted Obsidian +XP Tactical Chip (520ms)
 * Self-cleans every burst within 680ms with pointer-events: none.
 */
export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = () => {
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const timersRef = useRef<Set<number>>(new Set());
  const counterRef = useRef(0);

  useEffect(() => {
    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const id = `vfx-${++counterRef.current}-${Date.now()}`;
      const baseColor = detail.color ?? '#00F0FF';
      const hasXpPayoff = Boolean(detail.xpLabel);
      const count = hasXpPayoff
        ? Math.max(12, Math.min(12, detail.sparkCount ?? 12))
        : Math.max(8, Math.min(12, detail.sparkCount ?? 10));

      const sparks: SparkItem[] = Array.from({ length: count }, (_, idx) => {
        const angle = (360 / count) * idx + ((idx % 3) - 1) * 6;
        const dist = hasXpPayoff ? 56 + (idx % 4) * 18 : 34 + (idx % 3) * 12;
        return {
          id: `${id}-sp-${idx}`,
          rotDeg: Math.round(angle),
          distPx: dist,
          color: idx % 3 === 0 ? baseColor : SHARD_PALETTE[idx % SHARD_PALETTE.length],
        };
      });

      const streaks: StreakItem[] = hasXpPayoff
        ? (() => {
            const resolvedTargets = resolveEnergyTargets(detail.x, detail.y);
            return Array.from({ length: 3 }, (_, idx) => {
              const target = resolvedTargets[idx % resolvedTargets.length];
              return {
                id: `${id}-st-${idx}`,
                dx: target.dx + (idx - 1) * 14,
                dy: target.dy + (idx - 1) * 10,
                angleDeg: target.angleDeg,
                delayMs: idx * 36,
                color: idx === 1 ? '#E8F6FF' : idx === 2 ? '#FF4D00' : baseColor,
              };
            });
          })()
        : [];

      const burst: ActiveBurst = {
        id,
        x: detail.x,
        y: detail.y,
        color: baseColor,
        xpLabel: detail.xpLabel,
        sparks,
        streaks,
      };

      setBursts((prev) => [...prev.slice(-4), burst]);

      if (hasXpPayoff) {
        const surgeTimer = window.setTimeout(() => {
          timersRef.current.delete(surgeTimer);
          window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
        }, 240);
        timersRef.current.add(surgeTimer);
      }

      const cleanupTimer = window.setTimeout(() => {
        timersRef.current.delete(cleanupTimer);
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, hasXpPayoff ? 680 : 480);
      timersRef.current.add(cleanupTimer);
    };

    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    return () => {
      window.removeEventListener(MECHA_VFX_EVENT, onVfx);
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, []);

  const layer = (
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      className="mecha-vfx-layer pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    >
      {bursts.map((burst) => (
        <React.Fragment key={burst.id}>
          <span
            data-vfx-element="true"
            data-vfx-kind="reticle"
            className="mecha-vfx-reticle"
            style={{
              left: burst.x,
              top: burst.y,
              '--vfx-color': burst.color,
            } as React.CSSProperties}
          >
            <span className="mecha-vfx-reticle-corner tl" />
            <span className="mecha-vfx-reticle-corner tr" />
            <span className="mecha-vfx-reticle-corner bl" />
            <span className="mecha-vfx-reticle-corner br" />
          </span>
          <span
            data-vfx-element="true"
            data-vfx-kind="shockwave"
            className="mecha-vfx-shockwave"
            style={{
              left: burst.x,
              top: burst.y,
              '--vfx-color': burst.color,
            } as React.CSSProperties}
          />
          <span
            data-vfx-element="true"
            data-vfx-kind="slash"
            className="mecha-vfx-slash"
            style={{
              left: burst.x,
              top: burst.y,
              '--vfx-color': burst.color,
            } as React.CSSProperties}
          />
          {burst.sparks.map((spark) => (
            <span
              key={spark.id}
              data-vfx-element="true"
              data-vfx-kind="spark"
              className="mecha-vfx-spark"
              style={{
                left: burst.x,
                top: burst.y,
                '--vfx-rot': `${spark.rotDeg}deg`,
                '--vfx-dist': `${spark.distPx}px`,
                '--vfx-color': spark.color,
              } as React.CSSProperties}
            />
          ))}
          {burst.streaks.map((streak) => (
            <span
              key={streak.id}
              data-vfx-element="true"
              data-vfx-kind="streak"
              className="mecha-vfx-streak"
              style={{
                left: burst.x,
                top: burst.y,
                animationDelay: `${streak.delayMs}ms`,
                '--vfx-dx': `${streak.dx}px`,
                '--vfx-dy': `${streak.dy}px`,
                '--vfx-angle': `${streak.angleDeg}deg`,
                '--vfx-color': streak.color,
              } as React.CSSProperties}
            />
          ))}
          {burst.xpLabel && (
            <span
              data-vfx-element="true"
              data-vfx-kind="xp-pop"
              className="mecha-vfx-xp-pop"
              style={{
                left: burst.x,
                top: burst.y - 16,
              }}
            >
              {burst.xpLabel}
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(layer, document.body);
  }
  return layer;
};
