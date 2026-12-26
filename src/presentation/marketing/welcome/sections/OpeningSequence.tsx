import React, { useEffect, useRef } from 'react';

/**
 * z-index: 36 Cyber-OS optical ignition layer.
 * SSR outputs the transparent end-state so the Hero H1 is immediately
 * visible at opacity: 1 on frame 0 with zero covering shutters.
 * Client lazily imports `../fx/welcome-fx` to play the <= 700ms WAAPI ignition.
 */
export const OpeningSequence: React.FC = () => {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    void import('../fx/welcome-fx')
      .then((mod) => {
        if (cancelled) return;
        cleanup = mod.initOpeningSequence(el);
      })
      .catch(() => {
        /* Opening sequence is purely progressive enhancement */
      });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return (
    <div ref={rootRef} data-wx-opening="true" aria-hidden="true" className="wx-opening-layer">
      <div data-wx-scanline="true" className="wx-opening-scanline" />
      <div data-wx-sweep="true" className="wx-opening-sweep" />
    </div>
  );
};

export default OpeningSequence;
