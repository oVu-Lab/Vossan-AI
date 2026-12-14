import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from './motion';

export interface KineticNumberProps {
  value: number;
  durationMs?: number;
  format?: (value: number) => string;
  className?: string;
}

/**
 * Lightweight rAF ease-out numeric roll (240ms default) for live XP & telemetry readouts.
 * Renders instantaneously when prefers-reduced-motion is active or HUD intensity is minimal.
 */
export const KineticNumber: React.FC<KineticNumberProps> = ({
  value,
  durationMs = 240,
  format,
  className = '',
}) => {
  const reducedMotion = useReducedMotionSafe();
  const [displayed, setDisplayed] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const minimalHud =
      typeof document !== 'undefined' &&
      document.documentElement.dataset.hudIntensity === 'minimal';

    if (reducedMotion || minimalHud || fromRef.current === value) {
      fromRef.current = value;
      setDisplayed(value);
      return;
    }

    const startVal = fromRef.current;
    const delta = value - startVal;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + delta * eased);
      setDisplayed(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      fromRef.current = value;
    };
  }, [value, durationMs, reducedMotion]);

  const text = format ? format(displayed) : String(displayed);
  return <span className={`tabular-nums ${className}`}>{text}</span>;
};
