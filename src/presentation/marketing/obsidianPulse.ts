export const OBSIDIAN_PULSE_EVENT = 'vossan:obsidian-pulse';

export interface ObsidianPulseDetail {
  x?: number;
  y?: number;
  clientX?: number;
  clientY?: number;
}

export function emitObsidianPulse(detail?: ObsidianPulseDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ObsidianPulseDetail>(OBSIDIAN_PULSE_EVENT, { detail }));
}
