import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyPointerGesture,
  resolvePointerReleaseGesture,
  triggerMicroHaptic,
  useHorizontalSwipeGesture,
  type GestureThresholds,
  type HorizontalSwipeOptions,
  type MicroHapticKind,
  type PointerGestureKind,
} from './touchSwipeCraft';

export {
  classifyPointerGesture,
  resolvePointerReleaseGesture,
  triggerMicroHaptic,
  useHorizontalSwipeGesture,
  type GestureThresholds,
  type HorizontalSwipeOptions,
  type MicroHapticKind,
  type PointerGestureKind,
};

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
/* 2. Pointer-Captured Discrete Scrub Control (Magnetic Detents + Bailout)    */
/* -------------------------------------------------------------------------- */

/**
 * Prevents double-firing when a pointer-captured control commits on pointerdown
 * and the browser subsequently dispatches a synthetic click on the child button.
 */
export function createPointerClickDeduper() {
  let pointerCommitted = false;
  return {
    markPointerHandled() {
      pointerCommitted = true;
    },
    consumeClick(): boolean {
      if (pointerCommitted) {
        pointerCommitted = false;
        return false;
      }
      return true;
    },
    reset() {
      pointerCommitted = false;
    },
  };
}

export function resolveScrubIndex(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  count: number,
): number {
  if (count <= 1 || rectWidth <= 0) return 0;
  const ratio = (clientX - rectLeft) / rectWidth;
  const clamped = Math.max(0, Math.min(0.999999, ratio));
  return Math.floor(clamped * count);
}

export interface PointerScrubOptions {
  count: number;
  activeIndex: number;
  onSelect: (index: number) => void;
  disabled?: boolean;
  /** Vertical drag-off bailout distance in px (default 72px). */
  bailoutVerticalPx?: number;
}

/**
 * Pointer-captured horizontal scrubbing for discrete magnetic-detent tracks
 * (such as 1–5 TactileRatingControl). Captures pointer on drag so moving
 * outside track bounds keeps smooth detent tracking, and restores the original
 * value on `pointercancel` or vertical drag-off bailout.
 */
export function usePointerScrub({
  count,
  activeIndex,
  onSelect,
  disabled = false,
  bailoutVerticalPx = 72,
}: PointerScrubOptions) {
  const [scrubbing, setScrubbing] = useState(false);
  const stateRef = useRef<{
    pointerId: number | null;
    initialIndex: number;
    lastIndex: number;
    captured: boolean;
    bailedOut: boolean;
  }>({
    pointerId: null,
    initialIndex: activeIndex,
    lastIndex: activeIndex,
    captured: false,
    bailedOut: false,
  });

  const release = useCallback((target?: HTMLElement | null) => {
    const st = stateRef.current;
    if (st.captured && st.pointerId !== null && target) {
      try {
        if (target.hasPointerCapture?.(st.pointerId)) {
          target.releasePointerCapture(st.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
    st.pointerId = null;
    st.captured = false;
    st.bailedOut = false;
    setScrubbing(false);
  }, []);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (disabled || count <= 1) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      const rect = event.currentTarget.getBoundingClientRect();
      const idx = resolveScrubIndex(event.clientX, rect.left, rect.width, count);
      stateRef.current = {
        pointerId: event.pointerId,
        initialIndex: activeIndex,
        lastIndex: idx,
        captured: false,
        bailedOut: false,
      };
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        stateRef.current.captured = true;
      } catch {
        // Synthetic pointer environments
      }
      setScrubbing(true);
      if (idx !== activeIndex) {
        triggerMicroHaptic('detent');
        onSelect(idx);
      }
    },
    [disabled, count, activeIndex, onSelect],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const st = stateRef.current;
      if (disabled || st.pointerId !== event.pointerId) return;

      const rect = event.currentTarget.getBoundingClientRect();
      const verticalDelta =
        event.clientY < rect.top
          ? rect.top - event.clientY
          : event.clientY > rect.bottom
            ? event.clientY - rect.bottom
            : 0;

      if (verticalDelta > bailoutVerticalPx) {
        if (!st.bailedOut) {
          st.bailedOut = true;
          if (st.lastIndex !== st.initialIndex) {
            st.lastIndex = st.initialIndex;
            triggerMicroHaptic('cancel');
            onSelect(st.initialIndex);
          }
        }
        return;
      }

      st.bailedOut = false;
      const idx = resolveScrubIndex(event.clientX, rect.left, rect.width, count);
      if (idx !== st.lastIndex) {
        st.lastIndex = idx;
        triggerMicroHaptic('detent');
        onSelect(idx);
      }
    },
    [disabled, count, bailoutVerticalPx, onSelect],
  );

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (stateRef.current.pointerId !== event.pointerId) return;
      release(event.currentTarget);
    },
    [release],
  );

  const onPointerCancel = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const st = stateRef.current;
      if (st.pointerId !== event.pointerId) return;
      if (st.lastIndex !== st.initialIndex) {
        triggerMicroHaptic('cancel');
        onSelect(st.initialIndex);
      }
      release(event.currentTarget);
    },
    [onSelect, release],
  );

  return {
    scrubbing,
    scrubProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Hover Intent (~90ms), Exit Hysteresis (~120ms) & Safe Triangle          */
/* -------------------------------------------------------------------------- */
export interface Point2D {
  x: number;
  y: number;
}

export interface RectBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function triangleAreaSign(p1: Point2D, p2: Point2D, p3: Point2D): number {
  return (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
}

function isPointInTriangle(pt: Point2D, v1: Point2D, v2: Point2D, v3: Point2D): boolean {
  const d1 = triangleAreaSign(pt, v1, v2);
  const d2 = triangleAreaSign(pt, v2, v3);
  const d3 = triangleAreaSign(pt, v3, v1);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Safe-triangle hover corridor check: returns true when `point` lies inside
 * the directional triangle formed between the pointer's `origin` and the near
 * edge of `targetRect` (expanded by `padding`), preventing diagonal mouse
 * movement toward a tooltip or popover from collapsing it prematurely.
 */
export function isPointInHoverTriangle(
  point: Point2D,
  origin: Point2D,
  targetRect: RectBounds,
  padding = 8,
): boolean {
  const left = targetRect.left - padding;
  const right = targetRect.right + padding;
  const top = targetRect.top - padding;
  const bottom = targetRect.bottom + padding;

  if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) {
    return true;
  }

  // Target is above origin (e.g. bottom HudCommandDock tooltip)
  if (origin.y > bottom) {
    return isPointInTriangle(point, origin, { x: left, y: bottom }, { x: right, y: bottom });
  }
  // Target is below origin (e.g. top-bar Deck Config popover)
  if (origin.y < top) {
    return isPointInTriangle(point, origin, { x: left, y: top }, { x: right, y: top });
  }
  // Target is to the right of origin
  if (origin.x < left) {
    return isPointInTriangle(point, origin, { x: left, y: top }, { x: left, y: bottom });
  }
  // Target is to the left of origin
  if (origin.x > right) {
    return isPointInTriangle(point, origin, { x: right, y: top }, { x: right, y: bottom });
  }
  return false;
}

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
    (id?: T, customExitDelayMs?: number) => {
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
      }, customExitDelayMs ?? exitDelayMs);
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
/* 4. Roving Tabindex (ArrowLeft/Right/Up/Down + Home/End)                    */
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
/* 5. Session Draft Persistence & Scroll Position Restoration                 */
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
 * Persists and restores scrollTop for a scrollable route container (e.g. AppShell main, /habits, /goals)
 * so navigating into a detail route and returning lands at the exact previous scroll offset.
 */
export function useScrollRestoration(
  routeKey: string,
  containerRef: React.RefObject<HTMLElement | null>,
): void {
  const activeRouteKeyRef = useRef(routeKey);
  activeRouteKeyRef.current = routeKey;

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const saved = readScrollPosition(routeKey);
    let cancelled = false;
    let restoring = saved > 0;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let stopTimer: number | null = null;
    let attempts = 0;

    const applySaved = () => {
      if (cancelled || !restoring) return;
      const el = containerRef.current;
      if (!el) return;
      el.scrollTop = saved;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (Math.abs(el.scrollTop - saved) <= 2 && maxScroll >= saved - 2) {
        restoring = false;
        resizeObserver?.disconnect();
        resizeObserver = null;
        return;
      }
      attempts += 1;
      if (attempts < 10) {
        rafId = window.requestAnimationFrame(applySaved);
      }
    };

    if (saved > 0) {
      rafId = window.requestAnimationFrame(applySaved);
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          if (restoring) applySaved();
        });
        resizeObserver.observe(node);
        if (node.firstElementChild) {
          resizeObserver.observe(node.firstElementChild);
        }
      }
      stopTimer = window.setTimeout(() => {
        restoring = false;
        resizeObserver?.disconnect();
        resizeObserver = null;
      }, 450);
    } else {
      node.scrollTop = 0;
    }

    const onUserInterrupt = () => {
      restoring = false;
      resizeObserver?.disconnect();
      resizeObserver = null;
    };

    const onScroll = () => {
      if (!restoring && activeRouteKeyRef.current === routeKey) {
        saveScrollPosition(routeKey, node.scrollTop);
      }
    };

    node.addEventListener('scroll', onScroll, { passive: true });
    node.addEventListener('wheel', onUserInterrupt, { passive: true });
    node.addEventListener('touchstart', onUserInterrupt, { passive: true });
    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (stopTimer !== null) window.clearTimeout(stopTimer);
      resizeObserver?.disconnect();
      // Do NOT read node.scrollTop in cleanup: React commits the next route's DOM
      // before running cleanup, so a shorter incoming route clamps node.scrollTop
      // and would overwrite the already-persisted scroll position from onScroll.
      node.removeEventListener('scroll', onScroll);
      node.removeEventListener('wheel', onUserInterrupt);
      node.removeEventListener('touchstart', onUserInterrupt);
    };
  }, [routeKey, containerRef]);
}

/* -------------------------------------------------------------------------- */
/* 6. Directional Route Continuity & Zero-Rerender Hardware Surface Light     */
/* -------------------------------------------------------------------------- */
export function resolveRouteDirection(prevIndex: number, nextIndex: number): -1 | 0 | 1 {
  if (prevIndex < 0 || nextIndex < 0 || prevIndex === nextIndex) return 0;
  return nextIndex > prevIndex ? 1 : -1;
}

export const HARDWARE_SURFACE_SELECTOR =
  '.vossan-bay-hero, .vossan-cartridge, .vossan-focal-cta, .vossan-sortie-strip, .vossan-protocol-strip, .vossan-loadout-strip, .vossan-freq-channel, .vossan-hw-interactive, .vossan-dossier-deck, .vossan-hw-container';

const HARDWARE_CONTAINER_ONLY_CLASSES = [
  'vossan-bay-hero',
  'vossan-dossier-deck',
  'vossan-hw-container',
] as const;

export function isHardwareContainerOnly(el: Element | null): boolean {
  if (!el) return false;
  return HARDWARE_CONTAINER_ONLY_CLASSES.some((cls) => el.classList.contains(cls));
}

/**
 * Delegated, zero-React-rerender pointer-follow specular sheen (--mx/--my) and
 * tactile press recoil with pointer-cancel bailout across Mecha hardware surfaces.
 */
export function useDelegatedHardwareSurface(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') return;
    let litEl: HTMLElement | null = null;
    let pressedEl: HTMLElement | null = null;
    let rafId: number | null = null;
    let pendingEvent: { el: HTMLElement; x: number; y: number } | null = null;

    const clearLit = () => {
      if (litEl) {
        litEl.removeAttribute('data-pointer-lit');
        litEl.style.setProperty('--mx', '-999px');
        litEl.style.setProperty('--my', '-999px');
        litEl = null;
      }
    };

    const clearPressed = () => {
      if (pressedEl) {
        pressedEl.removeAttribute('data-pressed');
        pressedEl = null;
      }
    };

    const flushMove = () => {
      rafId = null;
      if (!pendingEvent) return;
      const { el, x, y } = pendingEvent;
      pendingEvent = null;
      if (litEl && litEl !== el) {
        litEl.removeAttribute('data-pointer-lit');
      }
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${Math.round(x - rect.left)}px`);
      el.style.setProperty('--my', `${Math.round(y - rect.top)}px`);
      el.setAttribute('data-pointer-lit', 'true');
      litEl = el;
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>(HARDWARE_SURFACE_SELECTOR) : null;
      if (pressedEl && target !== pressedEl) {
        // Pointer-cancel bailout when sliding off a pressed hardware surface
        clearPressed();
      }
      if (e.pointerType !== 'mouse') return;
      if (!target) {
        clearLit();
        return;
      }
      pendingEvent = { el: target, x: e.clientX, y: e.clientY };
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushMove);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const rawTarget = e.target instanceof Element ? e.target : null;
      const target = rawTarget ? rawTarget.closest<HTMLElement>(HARDWARE_SURFACE_SELECTOR) : null;
      if (!target || isHardwareContainerOnly(target)) return;
      const nestedInteractive = rawTarget?.closest('button, a, input, select, textarea, summary, [role="button"]');
      if (nestedInteractive && nestedInteractive !== target) return;
      clearPressed();
      target.setAttribute('data-pressed', 'true');
      pressedEl = target;
    };

    const onPointerRelease = () => {
      clearPressed();
    };

    const onWindowBlur = () => {
      clearPressed();
      clearLit();
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointerup', onPointerRelease, { passive: true });
    document.addEventListener('pointercancel', onPointerRelease, { passive: true });
    document.addEventListener('pointerleave', onWindowBlur, { passive: true });
    window.addEventListener('blur', onWindowBlur);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      clearPressed();
      clearLit();
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerRelease);
      document.removeEventListener('pointercancel', onPointerRelease);
      document.removeEventListener('pointerleave', onWindowBlur);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [enabled]);
}
