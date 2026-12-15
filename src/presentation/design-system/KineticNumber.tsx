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
 * On XP gain, the bright white/signal ghost bar jumps immediately to the new target%
 * while the primary fill bar catches up from prev% -> target% over 320ms ease-out.
 */
export const RpgTrailingXpBar: React.FC<RpgTrailingXpBarProps> = ({
  percent,
  className = '',
  label = 'XP progress',
}) => {
  const reducedMotion = useReducedMotionSafe();
  const clamped = Math.max(0, Math.min(100, percent));
  const [fillPct, setFillPct] = useState(clamped);
  const prevRef = useRef(clamped);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = clamped;
    const isMinimal =
      typeof document !== 'undefined' && document.documentElement.dataset.hudIntensity === 'minimal';

    if (reducedMotion || isMinimal || typeof window === 'undefined') {
      setFillPct(clamped);
      return undefined;
    }

    if (clamped > prev) {
      // Ghost jumps immediately to `clamped`; primary fill holds at `prev` briefly then surges smoothly.
      setFillPct(prev);
      const timer = window.setTimeout(() => setFillPct(clamped), 110);
      return () => window.clearTimeout(timer);
    }

    // XP decrease / reset: snap immediately
    setFillPct(clamped);
    return undefined;
  }, [clamped, reducedMotion]);

  const isSurging = fillPct < clamped;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      data-surging={isSurging ? 'true' : 'false'}
      className={`vossan-xp-trail-track ${className}`}
    >
      <span
        aria-hidden="true"
        className="vossan-xp-trail-ghost"
        style={{ width: `${Math.max(clamped, fillPct)}%` }}
      />
      <span
        aria-hidden="true"
        className="vossan-xp-trail-lead"
        style={{ width: `${fillPct}%` }}
      />
    </div>
  );
};
