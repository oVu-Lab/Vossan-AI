import { isSoundEnabled, setSoundEnabled } from '../../design-system/sound';
import { welcomeAudioPort } from './audioPort';
import type { Tier } from './juiceTypes';

export const getSound = isSoundEnabled;

export function subscribeSound(cb: () => void) {
  window.addEventListener('meridian:sound-pref-change', cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener('meridian:sound-pref-change', cb);
    window.removeEventListener('storage', cb);
  };
}

// Only unlocking the AudioContext needs to happen in the trusted event stack.
export function armPulse(e: Event) {
  welcomeAudioPort.arm(e);
}

export function toggleSound(e: Event) {
  setSoundEnabled(!getSound());
  if (getSound()) {
    armPulse(e);
    welcomeAudioPort.tap(performance.now());
  } else welcomeAudioPort.mute();
}

const load = () => import('./fx/welcome-fx');
let sink: Awaited<ReturnType<typeof load>> | undefined;
let pending: [Tier, HTMLElement] | undefined;

export function mountPulses() {
  let active = true;
  void load().then(fx => {
    if (!active) return;
    sink = fx;
    if (pending?.[1].isConnected) sink.play(...pending);
    pending = undefined;
  }).catch(() => { pending = undefined; }); // Local decisions never depend on FX.
  const clear = () => {
    pending = undefined;
    sink?.clear();
    welcomeAudioPort.mute();
  };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduced.addEventListener('change', clear);
  window.addEventListener('blur', clear);
  return () => {
    active = false;
    reduced.removeEventListener('change', clear);
    window.removeEventListener('blur', clear);
    clear();
    sink = undefined;
    welcomeAudioPort.dispose();
  };
}

export function pulse(tier: Tier, source: HTMLElement) {
  if (sink) sink.play(tier, source);
  else pending = [tier, source];
}
