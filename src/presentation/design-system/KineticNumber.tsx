import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from './motion';

interface KineticNumberProps {
  value: number;
  durationMs?: number;
  format?: (val: number) => string;
  className?: string;
}

/**
 * Smooth requestAnimationFrame rolling numeral (260ms ease-out).
 * Snaps immediately under prefers-reduced-motion or minimal HUD intensity.
 */
export const KineticNumber: React.FC<KineticNumberProps> = ({
  value,
  durationMs = 260,
  format = (n) => Math.round(n).toLocaleString(),
  className,
}) => {
  const reducedMotion = useReducedMotionSafe();
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    const from = currentRef.current;
    if (from === value) return;
    const isMinimal =
      typeof document !== 'undefined' && document.documentElement.dataset.hudIntensity === 'minimal';
    if (reducedMotion || isMinimal || typeof window === 'undefined') {
      currentRef.current = value;
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (value - from) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = value;
        setDisplay(value);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs, reducedMotion]);

  return <span className={className}>{format(display)}</span>;
};

interface RpgTrailingXpBarProps {
  percent: number;
  className?: string;
  label?: string;
}

/**
 * RPG Trailing XP Bar:
 * Instant bright leading fill + white/accent trailing ghost bar that catches up over 320ms ease-out.
 */
export const RpgTrailingXpBar: React.FC<RpgTrailingXpBarProps> = ({
  percent,
  className = '',
  label = 'XP progress',
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const [trail, setTrail] = useState(clamped);
  const prevRef = useRef(clamped);

  useEffect(() => {
    if (clamped > prevRef.current) {
      // Hold ghost slightly ahead of previous value then catch up cleanly
      const timer = window.setTimeout(() => setTrail(clamped), 110);
      prevRef.current = clamped;
      return () => window.clearTimeout(timer);
    }
    prevRef.current = clamped;
    setTrail(clamped);
    return undefined;
  }, [clamped]);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`vossan-xp-trail-track ${className}`}
    >
      <span
        aria-hidden="true"
        className="vossan-xp-trail-ghost"
        style={{ width: `${Math.max(clamped, trail)}%` }}
      />
      <span
        aria-hidden="true"
        className="vossan-xp-trail-lead"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};
