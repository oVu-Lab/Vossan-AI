import type { HudIntensityLevel } from '../design-system/useHudIntensity';

export interface ParticleBurstOptions {
  x: number;
  y: number;
  color?: string;
  count?: number;
  intensity: HudIntensityLevel;
}

export function particleCapForIntensity(level: HudIntensityLevel): number {
  if (level === 'minimal') return 0;
  return level === 'standard' ? 80 : 160;
}

/**
 * Legacy particle canvas burst intentionally purged in favor of crisp
 * GPU-composited geometric lock-on reticles and optical sweeps in MechaVfxLayer.
 * Export preserved as a clean no-op for caller and test compatibility.
 */
export function burst(_options: ParticleBurstOptions): void {
  // Zero scattered canvas particle dots.
}
