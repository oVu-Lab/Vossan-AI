/**
 * Lazy scroll-progress observer for [data-wx-scroll] elements.
 * Uses passive scroll listeners and rAF coalescing; zero static import from initial bundle.
 */
export function attachScrollProgress(root: HTMLElement): () => void {
  if (typeof window === 'undefined') return () => {};

  const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-wx-scroll]'));
  if (targets.length === 0) return () => {};

  let rafId = 0;
  let disposed = false;

  const update = (): void => {
    rafId = 0;
    if (disposed) return;
    const vh = Math.max(1, window.innerHeight);
    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      const span = Math.max(1, vh + rect.height);
      const progress = Math.max(0, Math.min(1, (vh - rect.top) / span));
      el.style.setProperty('--wx-scroll-progress', progress.toFixed(4));
    }
  };

  const schedule = (): void => {
    if (disposed || rafId !== 0) return;
    rafId = requestAnimationFrame(update);
  };

  update();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });

  return () => {
    disposed = true;
    if (rafId !== 0) cancelAnimationFrame(rafId);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
  };
}
