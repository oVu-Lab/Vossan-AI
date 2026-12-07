import { useEffect, type RefObject } from 'react';
import type { HudIntensityLevel } from '../design-system/useHudIntensity';

export function useParallax(
  target: RefObject<HTMLElement | null>,
  intensityLevel: HudIntensityLevel,
  paused = false,
): void {
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const reset = () => {
      element.style.setProperty('--px', '0px');
      element.style.setProperty('--py', '0px');
      element.style.setProperty('--pr', '0deg');
    };
    if (
      intensityLevel !== 'max' ||
      paused ||
      window.matchMedia('(pointer: coarse)').matches ||
      window.matchMedia('(pointer: fine)').matches === false
    ) {
      reset();
      return;
    }

    let visible = false;
    let frame: number | null = null;
    let pointerX = 0;
    let pointerY = 0;
    let x = 0;
    let y = 0;
    const observer = typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
        if (!visible) {
          if (frame !== null) cancelAnimationFrame(frame);
            frame = null;
          pointerX = 0;
          pointerY = 0;
          x = 0;
          y = 0;
          reset();
        } else if (visible && frame === null && !document.hidden) {
          frame = requestAnimationFrame(animate);
          }
        }, { threshold: 0.05 });
    const animate = () => {
      if (!visible || document.hidden) {
        frame = null;
        return;
      }
      x += (pointerX - x) * 0.08;
      y += (pointerY - y) * 0.08;
      element.style.setProperty('--px', `${(x * 3).toFixed(2)}px`);
      element.style.setProperty('--py', `${(y * 3).toFixed(2)}px`);
      element.style.setProperty('--pr', `${(x * 0.6).toFixed(2)}deg`);
      if (Math.abs(pointerX - x) + Math.abs(pointerY - y) < 0.01) {
        frame = null;
        return;
      }
      frame = requestAnimationFrame(animate);
    };
    const onPointerMove = (event: PointerEvent) => {
      const bounds = element.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return;
      pointerX = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - 0.5) * 2));
      pointerY = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - 0.5) * 2));
      if (visible && frame === null && !document.hidden) frame = requestAnimationFrame(animate);
    };
    const onPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
      if (visible && frame === null && !document.hidden) frame = requestAnimationFrame(animate);
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        pointerX = 0;
        pointerY = 0;
        x = 0;
        y = 0;
        reset();
      } else if (!document.hidden && visible && frame === null) {
        frame = requestAnimationFrame(animate);
      }
    };
    visible = observer === null;
    observer?.observe(element);
    element.addEventListener('pointermove', onPointerMove, { passive: true });
    element.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (visible && !document.hidden) frame = requestAnimationFrame(animate);
    return () => {
      observer?.disconnect();
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (frame !== null) cancelAnimationFrame(frame);
      reset();
    };
  }, [target, intensityLevel, paused]);
}
