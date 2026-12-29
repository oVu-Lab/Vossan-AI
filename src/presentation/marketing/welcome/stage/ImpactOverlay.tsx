import React, { useEffect, useState } from 'react';

export interface FloatingCallout {
  id: number;
  text: string;
  x: number;
  y: number;
  tone: 'cobalt' | 'ice' | 'ignite' | 'emerald' | 'gold';
}

export interface ImpactOverlayHandle {
  showCallout(text: string, x: number, y: number, tone?: FloatingCallout['tone']): void;
  clear(): void;
}

export interface ImpactOverlayProps {
  callout: FloatingCallout | null;
  contrastRects?: Float32Array;
  contrastCount?: number;
  fallbackText?: string;
}

function overlapsContrast(
  x: number,
  y: number,
  rects?: Float32Array,
  count = 0,
): boolean {
  if (!rects || count <= 0) return false;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    if (x >= rects[o] && x <= rects[o + 2] && y >= rects[o + 1] && y <= rects[o + 3]) {
      return true;
    }
  }
  return false;
}

/**
 * DOM-only floating callout & coordination layer (z=35).
 * Second WebGL2 context is permanently removed; GL impacts composite inside the single stage FBO.
 */
export const ImpactOverlay: React.FC<ImpactOverlayProps> = ({
  callout,
  contrastRects,
  contrastCount = 0,
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!callout) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const t = window.setTimeout(() => setVisible(false), 900);
    return () => window.clearTimeout(t);
  }, [callout]);

  if (!callout || !visible) return null;
  if (overlapsContrast(callout.x, callout.y, contrastRects, contrastCount)) {
    return (
      <div
        data-wx-impact="true"
        data-wx-impact-fallback="true"
        aria-live="off"
        className="wx-impact-canvas pointer-events-none"
      />
    );
  }

  return (
    <div
      data-wx-impact="true"
      aria-hidden="true"
      className="wx-impact-canvas pointer-events-none"
    >
      <span
        style={{ position: 'fixed', left: `${callout.x}px`, top: `${callout.y}px` }}
        className="font-mono text-xs font-bold tracking-[0.08em]"
      >
        {callout.text}
      </span>
    </div>
  );
};

export default ImpactOverlay;
