import React, { useEffect, useRef } from 'react';

/**
 * z-index: 36 Cyber-OS optical ignition layer.
 * SSR outputs the transparent end-state so the Hero H1 is immediately
 * visible at opacity: 1 on frame 0 with zero covering shutters.
 * In W2-A, lazy-loads `../fx/welcome-fx` only in deterministic verify mode (`?wxverify=1`)
 * so cold initial page loads trigger zero lazy JS fetches.
 */
export const OpeningSequence: React.FC = () => {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('wxverify') !== '1') return;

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
