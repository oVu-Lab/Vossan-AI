import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import type { HudIntensity } from './ParticleBurst';

/**
 * Triggers crisp tactical impact choreography (lock-on reticle + optical slash + chip)
 * without creating any canvas or particle scatter.
 */
export function triggerHudBurst(opts: {
  x: number;
  y: number;
  color?: string;
  count?: number;
  intensity?: HudIntensity;
  xpLabel?: string;
}): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const intensity = opts.intensity ?? (document.documentElement.dataset.hudIntensity as HudIntensity | undefined) ?? 'standard';
  if (intensity === 'minimal') return;
  emitMechaVfx({
    x: opts.x,
    y: opts.y,
    color: opts.color,
    xpLabel: opts.xpLabel,
  });
}
