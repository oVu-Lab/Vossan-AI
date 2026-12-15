import type { ParticleBurstOptions } from './ParticleBurst';

export function triggerHudBurst(options: ParticleBurstOptions): void {
  if (options.intensity === 'minimal') return;
  void import('./ParticleBurst').then(({ burst }) => burst(options));
}
