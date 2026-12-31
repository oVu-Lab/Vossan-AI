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

// AudioContext startup must stay on the trusted event stack.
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

type Pulse = [Tier, HTMLElement, boolean?];
export function strongestPulse(previous: Pulse | undefined, next: Pulse): Pulse {
  return previous && previous[0] > next[0] && previous[1].isConnected ? previous : next;
}

const load = () => import('./fx/welcome-fx');
let sink: Awaited<ReturnType<typeof load>> | undefined;
let loading: ReturnType<typeof load> | undefined;
let pending: Pulse | undefined;

export function preparePulses() {
  if (loading || sink) return;
  const request = loading = load();
  void request.then(fx => {
    if (loading !== request) return;
    loading = undefined;
    sink = fx;
    if (pending?.[1].isConnected) sink.play(...pending);
    pending = undefined;
  }, () => {
    if (loading === request) loading = pending = undefined;
  });
}

export function mountPulses() {
  const clear = () => {
    pending = undefined;
    sink?.clear();
    welcomeAudioPort.mute();
  };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduced.addEventListener('change', clear);
  window.addEventListener('blur', clear);
  return () => {
    reduced.removeEventListener('change', clear);
    window.removeEventListener('blur', clear);
    clear();
    loading = sink = undefined;
    welcomeAudioPort.dispose();
  };
}

export function pulse(tier: Tier, source: HTMLElement, blocked = false) {
  if (sink) sink.play(tier, source, blocked);
  else {
    pending = strongestPulse(pending, [tier, source, blocked]);
    preparePulses();
  }
}
