import React, { useEffect, useRef } from 'react';

/**
 * Desktop-only obsidian neural-circuit / data-node field (Canvas 2D, zero deps, low GPU/CPU).
 * Budgets: <= 120 nodes, DPR <= 1.5, 30fps on <= 4 cores, paused when document.hidden or offscreen.
 */
interface DataNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colorIndex: 0 | 1 | 2;
}

const ParticleField: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    const frameBudget = lowEnd ? 1000 / 18 : 1000 / 24;
    let width = 0;
    let height = 0;
    let raf = 0;
    let last = 0;
    let visible = true;
    const pointer = { x: -9999, y: -9999, active: false };

    const count = lowEnd ? 32 : 48;
    const nodes: DataNode[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.24,
      vy: (Math.random() - 0.5) * 0.24,
      r: idx % 7 === 0 ? 1.8 : 1.15,
      colorIndex: (idx % 9 === 0 ? 1 : idx % 11 === 0 ? 2 : 0) as 0 | 1 | 2,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const n of nodes) {
        if (n.x <= 1 && n.y <= 1) {
          n.x *= width;
          n.y *= height;
        }
      }
    };
    resize();

    const styles = getComputedStyle(document.documentElement);
    const cobalt = styles.getPropertyValue('--accent-primary').trim() || '#2E8BFF';
    const bioJade = styles.getPropertyValue('--signal-emerald').trim() || '#10E89A';
    const tactical = styles.getPropertyValue('--signal-tactical').trim() || '#FF6B2C';
    const iceBlue = '#8CC5FF';
    const palette = [iceBlue, cobalt, bioJade] as const;

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) {
        pointer.x = x;
        pointer.y = y;
        pointer.active = true;
      } else {
        pointer.active = false;
      }
    };

    const draw = (t: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      if (t - last < frameBudget) {
        raf = requestAnimationFrame(draw);
        return;
      }
      last = t;
      ctx.clearRect(0, 0, width, height);

      const linkDist = 66;
      const linkDistSq = linkDist * linkDist;
      const snapDistSq = 105 * 105;

      // Update positions & snap slightly toward pointer
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 6 || n.x > width - 6) n.vx *= -1;
        if (n.y < 6 || n.y > height - 6) n.vy *= -1;

        if (pointer.active) {
          const dx = pointer.x - n.x;
          const dy = pointer.y - n.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < snapDistSq && d2 > 36) {
            n.x += dx * 0.008;
            n.y += dy * 0.008;
          }
        }
      }

      // Draw crisp orthogonal / angular data filaments between nearby nodes
      ctx.lineWidth = 0.75;
      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < linkDistSq) {
            const alpha = (1 - Math.sqrt(d2) / linkDist) * 0.24;
            ctx.strokeStyle = a.colorIndex === 1 || b.colorIndex === 1 ? cobalt : a.colorIndex === 2 ? bioJade : iceBlue;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            // Crisp 90-degree circuit bend
            ctx.lineTo(b.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        if (pointer.active) {
          const dx = pointer.x - a.x;
          const dy = pointer.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < snapDistSq) {
            ctx.strokeStyle = cobalt;
            ctx.globalAlpha = (1 - Math.sqrt(d2) / 105) * 0.42;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // Draw crisp square micro-nodes (ice-blue, cobalt, cyber-jade & rare 5% tactical orange)
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        ctx.fillStyle = i % 19 === 0 ? tactical : palette[n.colorIndex];
        ctx.globalAlpha = n.colorIndex === 0 ? 0.48 : 0.85;
        const s = n.r * 2;
        ctx.fillRect(n.x - n.r, n.y - n.r, s, s);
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
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', resize);
    start();

    return () => {
      stop();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full" data-testid="welcome-particles" />;
};

export default ParticleField;
