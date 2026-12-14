import { useEffect, useState } from 'react';

/**
 * Centralized Meridian Motion System
 * Mechanical, instrument-like long-tail ease-out curves. Never bouncy springs.
 * Strictly animates compositor-only properties (transform, opacity, clip-path).
 */
export const INSTRUMENT_EASE = [0.16, 1, 0.3, 1] as const;

export const MOTION_DURATIONS = {
  fast: 0.12,
  standard: 0.18,
  panel: 0.2,
  progress: 0.45,
  reward: 0.42,
  sweep: 7.4,
} as const;

export const MOTION_TRANSITIONS = {
  fast: { duration: MOTION_DURATIONS.fast, ease: INSTRUMENT_EASE },
  standard: { duration: MOTION_DURATIONS.standard, ease: INSTRUMENT_EASE },
  panel: { duration: MOTION_DURATIONS.panel, ease: INSTRUMENT_EASE },
  progress: { duration: MOTION_DURATIONS.progress, ease: INSTRUMENT_EASE },
  reward: { duration: MOTION_DURATIONS.reward, ease: INSTRUMENT_EASE },
} as const;

export const PAGE_TRANSITION_VARIANTS = {
  initial: { opacity: 0, y: 5 },
  animate: { opacity: 1, y: 0, transition: MOTION_TRANSITIONS.standard },
  exit: { opacity: 0, y: -4, transition: MOTION_TRANSITIONS.fast },
};

export const PANEL_REVEAL_VARIANTS = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: MOTION_TRANSITIONS.panel },
};

export const STAGGER_CONTAINER_VARIANTS = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.015,
    },
  },
};

/**
 * Mechanical tactical shutter unfurl for Dialog & ConfirmDialog:
 * sharp vertical clip-path reveal + 6px lift (180ms, cubic-bezier(0.16, 1, 0.3, 1)).
 */
export const DIALOG_VARIANTS = {
  hidden: {
    opacity: 0,
    y: 6,
    clipPath: 'inset(0% 0% 18% 0%)',
  },
  visible: {
    opacity: 1,
    y: 0,
    clipPath: 'inset(0% 0% 0% 0%)',
    transition: { duration: 0.18, ease: INSTRUMENT_EASE },
    transitionEnd: { clipPath: 'none' },
  },
  exit: {
    opacity: 0,
    y: 4,
    clipPath: 'inset(0% 0% 12% 0%)',
    transition: { duration: 0.12, ease: INSTRUMENT_EASE },
  },
};

export const TOAST_VARIANTS = {
  hidden: { opacity: 0, x: 18, scale: 0.98 },
  visible: { opacity: 1, x: 0, scale: 1, transition: MOTION_TRANSITIONS.standard },
  exit: { opacity: 0, x: 18, transition: MOTION_TRANSITIONS.fast },
};

export function useReducedMotionSafe(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * Pure helper to calculate discrete filled segment count for precision HUD gauges.
 */
export function calculateFilledSegments(percent: number, totalSegments: number): number {
  if (!Number.isFinite(totalSegments) || totalSegments <= 0) return 0;
  const safeTotal = Math.floor(totalSegments);
  const clamped = Math.max(0, Math.min(100, percent));
  if (clamped === 0) return 0;
  if (clamped >= 100) return safeTotal;
  return Math.max(1, Math.round((clamped / 100) * safeTotal));
}
