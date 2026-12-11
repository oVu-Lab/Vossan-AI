import { useCallback, useEffect, useRef, useState } from 'react';

/* -------------------------------------------------------------------------- */
/* 1. Interruptible Spring Physics Presets (motion/react compatible)          */
/* -------------------------------------------------------------------------- */
export const MECHA_SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const MECHA_SPRING_DRAWER = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 34,
  mass: 0.85,
};

export const MECHA_SPRING_DETENT = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 28,
  mass: 0.65,
};

/* -------------------------------------------------------------------------- */
/* 2. Touch Slop, Gesture Disambiguation & Axis Locking                       */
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
}

/**
 * Pointer-captured horizontal swipe hook with touch slop (9px), dominant-axis
 * locking (|dx| > |dy| * 1.25), and clean pointercancel bail-out so vertical
 * scrolling and taps are never hijacked.
 */
export function useHorizontalSwipeGesture({
  onSwipeLeft,
  onSwipeRight,
  slopPx = 9,
  axisRatio = 1.25,
  minCommitPx = 44,
  disabled = false,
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
      // Ignore secondary mouse buttons or interactive form inputs
      if (event.pointerType === 'mouse' && event.button !== 0) return;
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
    [disabled],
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

/* -------------------------------------------------------------------------- */
/* 3. Gated Micro-Haptic Feedback                                             */
/* -------------------------------------------------------------------------- */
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

/* -------------------------------------------------------------------------- */
/* 4. Hover Intent (~90ms) + Exit Hysteresis (~120ms)                         */
/* -------------------------------------------------------------------------- */
export interface HoverIntentOptions<T extends string> {
  enterDelayMs?: number;
  exitDelayMs?: number;
  onIntentEnter?: (id: T) => void;
  onIntentLeave?: (id: T) => void;
}

export function useHoverIntent<T extends string>({
  enterDelayMs = 90,
  exitDelayMs = 120,
  onIntentEnter,
  onIntentLeave,
}: HoverIntentOptions<T> = {}) {
  const [activeId, setActiveId] = useState<T | null>(null);
  const enterTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const activeRef = useRef<T | null>(null);

  const clearTimers = useCallback(() => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const scheduleEnter = useCallback(
    (id: T) => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }
      // If already hovering another item in the same corridor, switch faster
      const delay = activeRef.current !== null ? Math.min(45, enterDelayMs) : enterDelayMs;
      enterTimerRef.current = window.setTimeout(() => {
        enterTimerRef.current = null;
        activeRef.current = id;
        setActiveId(id);
        onIntentEnter?.(id);
      }, delay);
    },
    [enterDelayMs, onIntentEnter],
  );

  const scheduleLeave = useCallback(
    (id?: T) => {
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        if (id === undefined || activeRef.current === id) {
          const prev = activeRef.current;
          activeRef.current = null;
          setActiveId(null);
          if (prev !== null) onIntentLeave?.(prev);
        }
      }, exitDelayMs);
    },
    [exitDelayMs, onIntentLeave],
  );

  const cancelAll = useCallback(() => {
    clearTimers();
    activeRef.current = null;
    setActiveId(null);
  }, [clearTimers]);

  return {
    activeId,
    scheduleEnter,
    scheduleLeave,
    cancelAll,
  };
}

/* -------------------------------------------------------------------------- */
/* 5. Roving Tabindex (ArrowLeft/Right/Up/Down + Home/End)                    */
/* -------------------------------------------------------------------------- */
export type RovingOrientation = 'horizontal' | 'vertical' | 'both';

export function resolveNextRovingIndex(
  currentIndex: number,
  key: string,
  count: number,
  orientation: RovingOrientation = 'horizontal',
  loop = true,
): number | null {
  if (count <= 0) return null;
  const safeCurrent = Math.max(0, Math.min(count - 1, currentIndex));

  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;

  const isNext =
    (orientation === 'horizontal' && key === 'ArrowRight') ||
    (orientation === 'vertical' && key === 'ArrowDown') ||
    (orientation === 'both' && (key === 'ArrowRight' || key === 'ArrowDown'));
  const isPrev =
    (orientation === 'horizontal' && key === 'ArrowLeft') ||
    (orientation === 'vertical' && key === 'ArrowUp') ||
    (orientation === 'both' && (key === 'ArrowLeft' || key === 'ArrowUp'));

  if (!isNext && !isPrev) return null;

  if (isNext) {
    return safeCurrent + 1 < count ? safeCurrent + 1 : loop ? 0 : count - 1;
  }
  return safeCurrent - 1 >= 0 ? safeCurrent - 1 : loop ? count - 1 : 0;
}

export interface RovingTabindexOptions {
  count: number;
  activeIndex: number;
  onSelect?: (index: number) => void;
  orientation?: RovingOrientation;
  loop?: boolean;
  /** When true (default), arrow keys activate the newly focused item immediately. */
  activateOnFocus?: boolean;
}

export function useRovingTabindex({
  count,
  activeIndex,
  onSelect,
  orientation = 'horizontal',
  loop = true,
  activateOnFocus = true,
}: RovingTabindexOptions) {
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const clampedActive = count > 0 ? Math.max(0, Math.min(count - 1, activeIndex)) : 0;

  const registerRef = useCallback(
    (index: number) => (node: HTMLElement | null) => {
      itemRefs.current[index] = node;
    },
    [],
  );

  const handleKeyDown = useCallback(
    (index: number) => (event: React.KeyboardEvent<HTMLElement>) => {
      const next = resolveNextRovingIndex(index, event.key, count, orientation, loop);
      if (next === null) return;
      event.preventDefault();
      itemRefs.current[next]?.focus();
      if (activateOnFocus && next !== index) {
        onSelect?.(next);
      }
    },
    [count, orientation, loop, activateOnFocus, onSelect],
  );

  const getItemProps = useCallback(
    (index: number) => ({
      ref: registerRef(index),
      tabIndex: index === clampedActive ? 0 : -1,
      onKeyDown: handleKeyDown(index),
    }),
    [clampedActive, registerRef, handleKeyDown],
  );

  return { getItemProps };
}

/* -------------------------------------------------------------------------- */
/* 6. Session Draft Persistence & Scroll Position Restoration                 */
/* -------------------------------------------------------------------------- */
export function readSessionStorageValue<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeSessionStorageValue<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (value === '' || value === null || value === undefined) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    }
    return true;
  } catch {
    return false;
  }
}

export function useSessionDraft<T>(
  storageKey: string,
  initialValue: T,
): [T, React.Dispatch<React.SetStateAction<T>>, () => void] {
  const [value, setValue] = useState<T>(() => readSessionStorageValue(storageKey, initialValue));

  useEffect(() => {
    writeSessionStorageValue(storageKey, value);
  }, [storageKey, value]);

  const clear = useCallback(() => {
    setValue(initialValue);
    writeSessionStorageValue(storageKey, null);
  }, [initialValue, storageKey]);

  return [value, setValue, clear];
}

const SCROLL_STORAGE_PREFIX = 'vossan:scroll:v1:';

export function saveScrollPosition(routeKey: string, scrollTop: number): void {
  if (!Number.isFinite(scrollTop) || scrollTop < 0) return;
  writeSessionStorageValue(`${SCROLL_STORAGE_PREFIX}${routeKey}`, Math.round(scrollTop));
}

export function readScrollPosition(routeKey: string): number {
  const val = readSessionStorageValue<number>(`${SCROLL_STORAGE_PREFIX}${routeKey}`, 0);
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
}

/**
 * Persists and restores scrollTop for a scrollable route container (e.g. /habits, /goals)
 * so navigating into a detail route and returning lands at the exact previous scroll offset.
 */
export function useScrollRestoration(
  routeKey: string,
  containerRef: React.RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const saved = readScrollPosition(routeKey);
    if (saved > 0) {
      const raf = window.requestAnimationFrame(() => {
        if (containerRef.current) {
          containerRef.current.scrollTop = saved;
        }
      });
      const onScroll = () => saveScrollPosition(routeKey, node.scrollTop);
      node.addEventListener('scroll', onScroll, { passive: true });
      return () => {
        window.cancelAnimationFrame(raf);
        saveScrollPosition(routeKey, node.scrollTop);
        node.removeEventListener('scroll', onScroll);
      };
    }

    const onScroll = () => saveScrollPosition(routeKey, node.scrollTop);
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      saveScrollPosition(routeKey, node.scrollTop);
      node.removeEventListener('scroll', onScroll);
    };
  }, [routeKey, containerRef]);
}
