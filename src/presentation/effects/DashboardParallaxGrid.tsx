import React, { type RefObject } from 'react';
import type { HudIntensityLevel } from '../design-system/useHudIntensity';
import { useParallax } from './useParallax';

export const DashboardParallaxBinder: React.FC<{
  intensityLevel: HudIntensityLevel;
  paused: boolean;
  gridRef: RefObject<HTMLDivElement | null>;
}> = ({ intensityLevel, paused, gridRef }) => {
  useParallax(gridRef, intensityLevel, paused);
  return null;
};
