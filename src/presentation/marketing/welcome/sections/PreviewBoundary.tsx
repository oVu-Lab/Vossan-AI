import React, { useCallback, useEffect, useRef, useState } from 'react';

/** Suspense covers pending imports. This boundary handles rejection and render errors. */
export class LocalBoundary extends React.Component<React.PropsWithChildren<{ fallback: React.ReactNode }>> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export interface PreviewBoundaryProps {
  anchorId: string;
  minHeightClass?: string;
  fallback: React.ReactNode;
  failed?: React.ReactNode;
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
  fallback, failed,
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
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      const check = () => {
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight && r.bottom > 0) activate();
      };
      check();
      window.addEventListener('scroll', check, { passive: true });
      return () => window.removeEventListener('scroll', check);
    }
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
  }, [active, anchorId, activate]);

  return (
    <div
      ref={ref}
      className={minHeightClass}
      onPointerDown={active ? undefined : activate}
      onFocus={active ? undefined : activate}
      onClick={active ? undefined : activate}
    >
      {active ? <LocalBoundary fallback={failed ?? fallback}>{renderActive()}</LocalBoundary> : fallback}
    </div>
  );
};

export default PreviewBoundary;
