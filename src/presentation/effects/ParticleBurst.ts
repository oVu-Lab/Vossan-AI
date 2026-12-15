import { emitMechaVfx } from '../design-system/MechaVfxLayer';
export type HudIntensity = 'minimal' | 'standard' | 'max';

export interface BurstOptions {
  x: number;
  y: number;
  color?: string;
  count?: number;
  intensity?: HudIntensity;
}

/**
 * Retained for intensity capability contract & unit tests.
 * Visual particle scatter is intentionally replaced by crisp GPU tactical lock-on choreography.
 */
export function particleCapForIntensity(intensity: HudIntensity): number {
  if (intensity === 'minimal') return 0;
  if (intensity === 'max') return 160;
  return 80;
}

/**
 * Canvas-free tactical burst engine: delegates to GPU-composited lock-on reticle + optical slash.
 */
export class ParticleBurstEngine {
  burst(opts: BurstOptions): void {
    const intensity = opts.intensity ?? 'standard';
    if (intensity === 'minimal') return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    emitMechaVfx({
      x: opts.x,
      y: opts.y,
      color: opts.color,
    });
  }

  destroy(): void {
    // No canvas or RAF resources to release.
  }
}

let sharedEngine: ParticleBurstEngine | null = null;

export function getParticleBurstEngine(): ParticleBurstEngine {
  if (!sharedEngine) sharedEngine = new ParticleBurstEngine();
  return sharedEngine;
}
