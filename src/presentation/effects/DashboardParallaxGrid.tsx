import React, { type RefObject, type UIEventHandler } from 'react';
import type { HudIntensityLevel } from '../design-system/useHudIntensity';
import { useParallax } from './useParallax';

export const DashboardParallaxGrid: React.FC<{
  intensityLevel: HudIntensityLevel;
  paused: boolean;
  gridRef: RefObject<HTMLDivElement | null>;
  onScroll: UIEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}> = ({ intensityLevel, paused, gridRef, onScroll, children }) => {
  useParallax(gridRef, intensityLevel, paused);
  return (
    <div ref={gridRef} className="dashboard-widget-grid" onScroll={onScroll}>
      {children}
    </div>
  );
};
