import React, { useEffect, useRef } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';

/**
 * Interactive 2D <canvas> tactical perspective/refraction grid for the /welcome Hero.
 * - Zero floating dots (strictly architectural grid lines + crisp cursor-proximal vector crosshairs)
 * - Instant off under prefers-reduced-motion: reduce
 * - Lazy-loaded after idle so /welcome initial JS stays minimal
 */
const ObsidianHorizonGrid: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let dirty = true;
    let width = 0;
    let height = 0;
    let pointerX = -9999;
    let pointerY = -9999;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty = true;
    };

    const draw = () => {
      rafId = 0;
      if (!dirty || document.hidden) return;
      dirty = false;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, width, height);

      const spacing = 56;
      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;
      const radius = 210;

      // Subtle architectural base grid lines
      ctx.lineWidth = 1;
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.065)' : 'rgba(15, 23, 42, 0.065)';
      ctx.beginPath();
      for (let c = 0; c <= cols; c += 1) {
        const x = c * spacing + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let r = 0; r <= rows; r += 1) {
        const y = r * spacing + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Diagonal hangar refraction sightlines
      ctx.strokeStyle = isDark ? 'rgba(0, 240, 255, 0.055)' : 'rgba(20, 86, 198, 0.065)';
      ctx.beginPath();
      ctx.moveTo(width * 0.58, 0);
      ctx.lineTo(width, height * 0.82);
      ctx.moveTo(width * 0.64, 0);
      ctx.lineTo(width, height * 0.72);
      ctx.stroke();

      // Cursor-proximal illuminated sharp vector intersections (crosshairs, zero dots)
      if (pointerX > -1000 && pointerY > -1000) {
        const minC = Math.max(0, Math.floor((pointerX - radius) / spacing));
        const maxC = Math.min(cols, Math.ceil((pointerX + radius) / spacing));
        const minR = Math.max(0, Math.floor((pointerY - radius) / spacing));
        const maxR = Math.min(rows, Math.ceil((pointerY + radius) / spacing));

        for (let c = minC; c <= maxC; c += 1) {
          for (let r = minR; r <= maxR; r += 1) {
            const ix = c * spacing + 0.5;
            const iy = r * spacing + 0.5;
            const dist = Math.hypot(ix - pointerX, iy - pointerY);
            if (dist > radius) continue;
            const intensity = 1 - dist / radius;
            const arm = 4 + intensity * 7;

            ctx.strokeStyle = isDark
              ? `rgba(0, 240, 255, ${(intensity * 0.55).toFixed(3)})`
              : `rgba(20, 86, 198, ${(intensity * 0.48).toFixed(3)})`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(ix - arm, iy);
            ctx.lineTo(ix + arm, iy);
            ctx.moveTo(ix, iy - arm);
            ctx.lineTo(ix, iy + arm);
            ctx.stroke();
          }
        }
      }
    };

    const schedule = () => {
      dirty = true;
      if (!rafId) rafId = requestAnimationFrame(draw);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = e.clientX - rect.left;
      pointerY = e.clientY - rect.top;
      schedule();
    };

    const onLeave = () => {
      pointerX = -9999;
      pointerY = -9999;
      schedule();
    };

    const mo = new MutationObserver(schedule);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    resize();
    schedule();
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      mo.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, [reducedMotion]);

  if (reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="obsidian-horizon-grid"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
    />
  );
};

export default ObsidianHorizonGrid;
