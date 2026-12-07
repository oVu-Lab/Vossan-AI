import type { ParticleBurstOptions } from './ParticleBurst';

export function triggerHudBurst(options: ParticleBurstOptions): void {
  void import('./ParticleBurst').then(({ burst }) => burst(options));
}
