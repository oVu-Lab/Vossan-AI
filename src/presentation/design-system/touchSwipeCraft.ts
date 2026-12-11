import { useCallback, useRef } from 'react';

/* -------------------------------------------------------------------------- */
/* Lightweight Touch/Pen Swipe Disambiguation & Gated Micro-Haptics           */
/* Kept decoupled from workspace-only hooks so /welcome stays ultra-lean.     */
/* -------------------------------------------------------------------------- */

export type PointerGestureKind =
  | 'pending'
  | 'tap'
  | 'long-press'
  | 'swipe-x'
  | 'swipe-y';

export interface GestureThresholds {
  /** Minimum movement in CSS pixels before leaving tap slop (default 9px). */
  slopPx?: number;
  /** Dominant axis ratio required to lock onto X vs Y (default 1.25). */
  axisRatio?: number;
  /** Minimum elapsed ms to classify a stationary hold as long-press (default 420ms). */
  longPressMs?: number;
}

export function classifyPointerGesture(
  dx: number,
  dy: number,
  elapsedMs: number,
  thresholds: GestureThresholds = {},
): PointerGestureKind {
  const slopPx = thresholds.slopPx ?? 9;
  const axisRatio = thresholds.axisRatio ?? 1.25;
  const longPressMs = thresholds.longPressMs ?? 420;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const dist = Math.hypot(absX, absY);

  if (dist < slopPx) {
    return elapsedMs >= longPressMs ? 'long-press' : 'pending';
  }
  if (absX > absY * axisRatio) {
    return 'swipe-x';
  }
  if (absY > absX * axisRatio) {
    return 'swipe-y';
  }
  return absX >= absY ? 'swipe-x' : 'swipe-y';
}

export function resolvePointerReleaseGesture(
  dx: number,
  dy: number,
  elapsedMs: number,
  minSwipeCommitPx = 44,
  thresholds: GestureThresholds = {},
): 'tap' | 'long-press' | 'swipe-left' | 'swipe-right' | 'cancel' {
  const kind = classifyPointerGesture(dx, dy, elapsedMs, thresholds);
  if (kind === 'pending') return 'tap';
  if (kind === 'long-press') return 'long-press';
  if (kind === 'swipe-x' && Math.abs(dx) >= minSwipeCommitPx) {
    return dx < 0 ? 'swipe-left' : 'swipe-right';
  }
  return 'cancel';
}

export interface HorizontalSwipeOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  slopPx?: number;
  axisRatio?: number;
  minCommitPx?: number;
  disabled?: boolean;
  /** Default false so desktop mouse users can freely drag-select text. */
  allowMouse?: boolean;
}

/**
 * Pointer-captured horizontal swipe hook with touch slop (9px), dominant-axis
 * locking (|dx| > |dy| * 1.25), and clean pointercancel bail-out so vertical
 * scrolling, taps, and desktop mouse text-selection are never hijacked.
 */
export function useHorizontalSwipeGesture({
  onSwipeLeft,
  onSwipeRight,
  slopPx = 9,
  axisRatio = 1.25,
  minCommitPx = 44,
  disabled = false,
  allowMouse = false,
}: HorizontalSwipeOptions) {
  const stateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startedAt: number;
    lockedAxis: 'none' | 'x' | 'y';
    captured: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startedAt: 0,
    lockedAxis: 'none',
    captured: false,
  });

  const reset = useCallback((target?: HTMLElement | null) => {
    const st = stateRef.current;
    if (st.captured && st.pointerId !== null && target) {
      try {
        if (target.hasPointerCapture?.(st.pointerId)) {
          target.releasePointerCapture(st.pointerId);
        }
      } catch {
        // Ignore release errors on detached nodes
      }
    }
    st.pointerId = null;
    st.lockedAxis = 'none';
    st.captured = false;
  }, []);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      // Preserve desktop mouse text selection unless explicitly enabled
      if (event.pointerType === 'mouse' && (!allowMouse || event.button !== 0)) return;
      const targetEl = event.target as HTMLElement | null;
      if (targetEl?.closest('input, textarea, select, [data-no-swipe="true"]')) return;

      stateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startedAt: Date.now(),
        lockedAxis: 'none',
        captured: false,
      };
    },
    [disabled, allowMouse],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const st = stateRef.current;
      if (disabled || st.pointerId !== event.pointerId) return;
      if (st.lockedAxis === 'y') return;

      const dx = event.clientX - st.startX;
      const dy = event.clientY - st.startY;
      const kind = classifyPointerGesture(dx, dy, Date.now() - st.startedAt, {
        slopPx,
        axisRatio,
      });

      if (kind === 'swipe-y') {
        st.lockedAxis = 'y';
        return;
      }

      if (kind === 'swipe-x' && st.lockedAxis === 'none') {
        st.lockedAxis = 'x';
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          st.captured = true;
        } catch {
          // Pointer capture unsupported in synthetic environments
        }
      }
    },
    [disabled, slopPx, axisRatio],
  );

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const st = stateRef.current;
      if (st.pointerId !== event.pointerId) return;
      const dx = event.clientX - st.startX;
      const dy = event.clientY - st.startY;
      const elapsed = Date.now() - st.startedAt;
      const lockedX = st.lockedAxis === 'x';
      reset(event.currentTarget);

      if (disabled || !lockedX) return;
      const resolved = resolvePointerReleaseGesture(dx, dy, elapsed, minCommitPx, {
        slopPx,
        axisRatio,
      });
      if (resolved === 'swipe-left') onSwipeLeft?.();
      if (resolved === 'swipe-right') onSwipeRight?.();
    },
    [disabled, minCommitPx, slopPx, axisRatio, onSwipeLeft, onSwipeRight, reset],
  );

  const onPointerCancel = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (stateRef.current.pointerId === event.pointerId) {
        reset(event.currentTarget);
      }
    },
    [reset],
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  };
}

export type MicroHapticKind = 'tap' | 'detent' | 'confirm' | 'cancel';

const HAPTIC_PATTERNS: Record<MicroHapticKind, number | number[]> = {
  tap: 6,
  detent: 10,
  confirm: [10, 24, 14],
  cancel: 4,
};

export function triggerMicroHaptic(
  kind: MicroHapticKind,
  options: { soundMuted?: boolean; reducedMotion?: boolean } = {},
): boolean {
  if (options.soundMuted || options.reducedMotion) return false;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (typeof navigator.vibrate !== 'function') return false;
  try {
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return false;
    return navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    return false;
  }
}
