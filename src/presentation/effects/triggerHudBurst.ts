import type { ParticleBurstOptions } from './ParticleBurst';

/**
 * Legacy particle burst hook retained as a zero-overhead no-op.
 * Completion feedback is rendered via geometric reticle lock-on choreography in MechaVfxLayer.
 */
export function triggerHudBurst(_options: ParticleBurstOptions): void {
  // Zero scattered particle bursts.
}
