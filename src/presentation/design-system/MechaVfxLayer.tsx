import React, { useEffect, useRef, useState } from 'react';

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
  if (document.hidden) return true;
  if (window.location.pathname.startsWith('/breathing')) return true;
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
    '[data-testid="hex-momentum-reactor"]',
    '[data-vfx-xp-target="true"]',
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

const SPARK_PALETTE = ['#2CF6FF', '#A3FF12', '#FF6B1A', '#F4FAFF', '#22FF9B'];

/**
 * Zero-dependency, GPU-composited AAA Anime-Mecha VFX Feedback & Ambient Conduit Layer.
 * Mounted exclusively inside workspace AppShell (never loaded on /welcome).
 * - Ambient: subtle gliding perimeter optical conduits + holo dust motes (suppressed on /breathing, minimal HUD, or reduced motion).
 * - Interactive: shockwave ring (280ms), diagonal impact slash (260ms), 14 geometric shards (480ms),
 *   arcing energy streaks to DAILY CORE / XP bar (520ms), and kinetic +XP readout (650ms).
 * Self-cleans every burst within 740ms (< 1000ms) with pointer-events: none.
 */
export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = ({ suppressAmbient = false }) => {
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const [ambientEnabled, setAmbientEnabled] = useState(false);
  const timersRef = useRef<Set<number>>(new Set());
  const counterRef = useRef(0);

  useEffect(() => {
    const syncAmbient = () => {
      const suppressed = suppressAmbient || isVfxSuppressed() || window.location.pathname.startsWith('/breathing');
      setAmbientEnabled(!suppressed);
    };
    syncAmbient();
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    mq?.addEventListener?.('change', syncAmbient);
    window.addEventListener('popstate', syncAmbient);
    document.addEventListener('visibilitychange', syncAmbient);
    return () => {
      mq?.removeEventListener?.('change', syncAmbient);
      window.removeEventListener('popstate', syncAmbient);
      document.removeEventListener('visibilitychange', syncAmbient);
    };
  }, [suppressAmbient]);

  useEffect(() => {
    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const id = `vfx-${++counterRef.current}-${Date.now()}`;
      const baseColor = detail.color ?? '#2CF6FF';
      const hasXpPayoff = Boolean(detail.xpLabel);
      const defaultCount = hasXpPayoff ? 14 : 8;
      const count = Math.max(6, Math.min(16, detail.sparkCount ?? defaultCount));
      const sparks: SparkItem[] = Array.from({ length: count }, (_, idx) => {
        const angle = (360 / count) * idx + ((idx % 3) - 1) * 8;
        const dist = (hasXpPayoff ? 52 : 34) + (idx % 4) * (hasXpPayoff ? 20 : 12);
        return {
          id: `${id}-sp-${idx}`,
          rotDeg: Math.round(angle),
          distPx: dist,
          color: idx % 3 === 0 ? baseColor : SPARK_PALETTE[idx % SPARK_PALETTE.length],
        };
      });

      // Only XP-earning actions launch energy streaks toward the XP ledger / Daily Core
      const streaks: StreakItem[] = hasXpPayoff
        ? (() => {
            const resolvedTargets = resolveEnergyTargets(detail.x, detail.y);
            return Array.from({ length: 3 }, (_, idx) => {
              const target = resolvedTargets[idx % resolvedTargets.length];
              return {
                id: `${id}-st-${idx}`,
                dx: target.dx + (idx - 1) * 16,
                dy: target.dy + (idx - 1) * 12,
                angleDeg: target.angleDeg,
                delayMs: idx * 40,
                color: idx === 1 ? '#A3FF12' : idx === 2 ? '#FF6B1A' : baseColor,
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
        }, 210);
        timersRef.current.add(surgeTimer);
      }

      const cleanupTimer = window.setTimeout(() => {
        timersRef.current.delete(cleanupTimer);
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, 740);
      timersRef.current.add(cleanupTimer);
    };

    window.addEventListener(MECHA_VFX_EVENT, onVfx);
    return () => {
      window.removeEventListener(MECHA_VFX_EVENT, onVfx);
      for (const timer of timersRef.current) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="mecha-vfx-layer"
      className="pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    >
      {ambientEnabled && (
        <>
          <span className="mecha-holo-mote" style={{ left: '11%', top: '26%', animationDelay: '0s' }} />
          <span className="mecha-holo-mote" style={{ left: '86%', top: '20%', animationDelay: '-3.1s' }} />
          <span className="mecha-holo-mote" style={{ left: '70%', top: '66%', animationDelay: '-6.2s' }} />
          <span className="mecha-holo-mote" style={{ left: '24%', top: '76%', animationDelay: '-1.7s' }} />
        </>
      )}
      {bursts.map((burst) => (
        <React.Fragment key={burst.id}>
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
                top: burst.y - 14,
              }}
            >
              {burst.xpLabel}
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};
