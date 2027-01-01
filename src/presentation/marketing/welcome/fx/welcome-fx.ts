import { isSoundEnabled } from '../../../design-system/sound';
import { welcomeAudioPort } from '../audioPort';
import { welcomeClock } from '../clock';
import type { Tier } from '../juiceTypes';
import { drawDemoImpact } from './demoImpact';
import { playCue } from './audioLadder';
import { createPulseGate } from './comboEngine';

const admit = createPulseGate();
let stopDemo: (() => void) | undefined;

export function clearDemo() {
  stopDemo?.();
  stopDemo = undefined;
}

export const clear = clearDemo;

export function play(tier: Tier, source: HTMLElement, blocked = false) {
  if (document.hidden) return;
  const at = welcomeClock.now();
  const pref = document.documentElement?.dataset.wxVfx;
  const lite = pref === 'lite';
  if (isSoundEnabled() && !lite) playCue(welcomeAudioPort, tier, at, blocked);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('vfx') === 'off') return;
  if (blocked) {
    if (!lite) source.animate?.([0, -4, 3, -2, 1, 0].map((x, i) => ({
      translate: x + 'px 0',
      boxShadow: i === 5 ? 'inset 0 0 transparent' : 'inset 0 0 0 2px #ff4a32',
    })), { duration: 120, composite: 'add' });
    return;
  }
  const meter = source.closest('#demo')?.querySelector('[data-vfx-xp-target="true"]');
  if (meter && tier > 1) {
    if (!lite && admit(tier, at)) {
      stopDemo?.();
      stopDemo = drawDemoImpact(source, meter, tier, at);
    }
    return;
  }
  if (!lite && !source.matches?.('.wx-hero')) source.animate?.([
    { scale: '.97', boxShadow: 'inset 0 -3px currentColor' },
    { scale: '1.018', boxShadow: 'inset 0 -1px currentColor' },
    { scale: '1', boxShadow: 'inset 0 0 transparent' },
  ], { duration: 210, easing: 'ease-out' });
}
