import React, { useEffect, useRef } from 'react';

/**
 * Desktop-only ambient particle field (Canvas 2D, same-origin, no dependencies, no CSP change).
 * Budgets: ≤ 1,200 particles (spec cap 4k), DPR ≤ 1.5, 30fps on ≤4-core devices,
 * paused while the tab is hidden or the canvas is off-screen. Decorative: aria-hidden.
 */
const MAX_PARTICLES = 1200;

const ParticleField: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    const frameBudget = lowEnd ? 1000 / 30 : 0;
    let width = 0;
    let height = 0;
    let raf = 0;
    let last = 0;
    let visible = true;

    const count = Math.min(MAX_PARTICLES, lowEnd ? 500 : 900);
    const particles = Array.from({ length: count }, () => ({
      a: Math.random() * Math.PI * 2,
      r: 0.18 + Math.random() * 0.34,
      s: (Math.random() * 0.6 + 0.2) * (Math.random() < 0.5 ? -1 : 1) * 0.0012,
      z: Math.random(),
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue('--accent-primary').trim() || '#22D3EE';

    const draw = (t: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      if (frameBudget && t - last < frameBudget) {
        raf = requestAnimationFrame(draw);
        return;
      }
      last = t;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = accent;
      const cx = width / 2;
      const cy = height / 2;
      const base = Math.min(width, height);
      for (const p of particles) {
        p.a += p.s;
        const rr = p.r * base;
        const x = cx + Math.cos(p.a) * rr;
        const y = cy + Math.sin(p.a) * rr * 0.62;
        ctx.globalAlpha = 0.12 + p.z * 0.4;
        const size = 0.6 + p.z * 1.2;
        ctx.fillRect(x, y, size, size);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    const start = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', resize);
    start();

    return () => {
      stop();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full" data-testid="welcome-particles" />;
};

export default ParticleField;
