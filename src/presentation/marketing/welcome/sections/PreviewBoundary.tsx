import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface PreviewBoundaryProps {
  anchorId: string;
  minHeightClass?: string;
  fallback: React.ReactNode;
  renderActive: () => React.ReactNode;
}

/**
 * Deferred mount boundary for lower-fold interactive regions (#demo, #modules, #privacy).
 * Never mounts lazy subpackages on SSR or cold initial paint; activates only on
 * IntersectionObserver >= 0.25, matching location hash, or explicit user intent.
 */
export const PreviewBoundary: React.FC<PreviewBoundaryProps> = ({
  anchorId,
  minHeightClass,
  fallback,
  renderActive,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  const activate = useCallback(() => {
    setActive(true);
  }, []);

  useEffect(() => {
    if (active || typeof window === 'undefined') return;
    if (window.location.hash === `#${anchorId}`) {
      setActive(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.25) {
            setActive(true);
            io.disconnect();
            break;
          }
        }
      },
      { threshold: [0.25] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [active, anchorId]);

  return (
    <div
      ref={ref}
      className={minHeightClass}
      onPointerDown={active ? undefined : activate}
      onFocus={active ? undefined : activate}
      onClick={active ? undefined : activate}
    >
      {active ? renderActive() : fallback}
    </div>
  );
};

export default PreviewBoundary;
