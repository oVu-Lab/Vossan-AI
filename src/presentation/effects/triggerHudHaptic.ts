import type { HapticKind } from './haptics';

export function triggerHudHaptic(kind: HapticKind): void {
  void import('./haptics').then(({ haptic }) => haptic(kind));
}
