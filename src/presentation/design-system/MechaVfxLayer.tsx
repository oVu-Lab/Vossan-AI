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

interface ActiveLockOn {
  id: string;
  x: number;
  y: number;
  color: string;
  xpLabel?: string;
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

/**
 * Zero-particle, GPU-composited Anime-Mecha Geometric Lock-On Choreography Layer.
 * Mounted inside workspace AppShell (never loaded on /welcome).
 * - 4-corner geometric tactical reticle snapping inward (scale 1.45 -> 1.0, 180ms)
 * - 2px symmetric horizontal optical confirmation sweep (scaleX 0 -> 1, 260ms)
 * - Stark inverted/chamfered +XP tactical chip gliding up 16px (420ms) + reactor surge event
 * Strictly honors /breathing serenity, minimal HUD intensity, and prefers-reduced-motion.
 */
export interface MechaVfxLayerProps {
  suppressAmbient?: boolean;
}

export const MechaVfxLayer: React.FC<MechaVfxLayerProps> = () => {
  const [locks, setLocks] = useState<ActiveLockOn[]>([]);
  const timersRef = useRef<Set<number>>(new Set());
  const counterRef = useRef(0);

  useEffect(() => {
    const onVfx = (event: Event) => {
      if (isVfxSuppressed()) return;
      const detail = (event as CustomEvent<MechaVfxTrigger>).detail;
      if (!detail) return;

      const id = `lock-${++counterRef.current}-${Date.now()}`;
      const baseColor = detail.color ?? 'var(--endfield-accent)';
      const hasXpPayoff = Boolean(detail.xpLabel);

      const lock: ActiveLockOn = {
        id,
        x: detail.x,
        y: detail.y,
        color: baseColor,
        xpLabel: detail.xpLabel,
      };

      setLocks((prev) => [...prev.slice(-4), lock]);

      if (hasXpPayoff) {
        const surgeTimer = window.setTimeout(() => {
          timersRef.current.delete(surgeTimer);
          window.dispatchEvent(new CustomEvent(MECHA_REACTOR_SURGE_EVENT));
        }, 160);
        timersRef.current.add(surgeTimer);
      }

      const cleanupTimer = window.setTimeout(() => {
        timersRef.current.delete(cleanupTimer);
        setLocks((prev) => prev.filter((item) => item.id !== id));
      }, hasXpPayoff ? 460 : 320);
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
      {locks.map((lock) => (
        <React.Fragment key={lock.id}>
          <span
            data-vfx-element="true"
            data-vfx-kind="reticle"
            className="mecha-vfx-reticle"
            style={{
              left: lock.x,
              top: lock.y,
              '--vfx-color': lock.color,
            } as React.CSSProperties}
          >
            <span className="mecha-reticle-corner tl" />
            <span className="mecha-reticle-corner tr" />
            <span className="mecha-reticle-corner bl" />
            <span className="mecha-reticle-corner br" />
          </span>
          <span
            data-vfx-element="true"
            data-vfx-kind="sweep"
            className="mecha-vfx-sweep"
            style={{
              left: lock.x,
              top: lock.y,
              '--vfx-color': lock.color,
            } as React.CSSProperties}
          />
          {lock.xpLabel && (
            <span
              data-vfx-element="true"
              data-vfx-kind="xp-chip"
              className="mecha-vfx-xp-pop mecha-vfx-xp-glide"
              style={{
                left: lock.x,
                top: lock.y - 14,
              } as React.CSSProperties}
            >
              {lock.xpLabel}
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};
