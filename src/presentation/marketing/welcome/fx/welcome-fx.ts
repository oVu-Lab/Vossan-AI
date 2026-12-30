import { isSoundEnabled } from '../../../design-system/sound';
import { welcomeAudioPort } from '../audioPort';
import { welcomeClock } from '../clock';
import type { Tier } from '../juiceTypes';
import { emitStageImpact, isStageReady, subscribeStageReady, setStageSceneState, type UV } from '../stageBridge';
import { playCue } from './audioLadder';
import { createPulseGate, samplePulse, SIGNALS } from './comboEngine';
import { dampedShakeOffset } from './microChoreography';

const admit = createPulseGate();
let raf = 0;
let unseek: (() => void) | undefined;
let unready: (() => void) | undefined;
let shake: Animation | undefined;

export function clear() {
  cancelAnimationFrame(raf);
  unseek?.();
  unseek = undefined;
  unready?.();
  unready = undefined;
  shake?.cancel();
  setStageSceneState({ heat: 0, charge: 0, winEnvelope: 0, activeNodeUv: [-1, -1] });
}

function center(el: Element): UV {
  const { left, top, width, height } = el.getBoundingClientRect();
  return [(left + width / 2) / window.innerWidth, 1 - (top + height / 2) / window.innerHeight];
}

export function play(tier: Tier, source: HTMLElement) {
  if (document.hidden) return;
  const at = welcomeClock.now();
  const pref = document.documentElement?.dataset.wxVfx;
  const lite = pref === 'lite';
  const gain = lite ? .25 : pref === 'overdrive' ? 1 : .76;
  if (isSoundEnabled() && !lite) playCue(welcomeAudioPort, tier, at);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('vfx') === 'off') return;
  const demo = source.closest('#demo');
  const target = demo ? demo.querySelector('[data-vfx-xp-target="true"]') : source.closest('.wx-hero')?.querySelector('.wx-gate');
  if (!target || !admit(tier, at)) return;
  clear();
  const { hold, travel, duration, tone } = SIGNALS[tier];
  const srcUv = center(source), dstUv = center(target);
  setStageSceneState({ activeNodeUv: srcUv });
  const fire = () => {
    if (lite) return;
    emitStageImpact({ kind: 'slash', tone, srcUv, dstUv, durationMs: travel, isT3: tier >= 3, intensity: tier });
    if (tier >= 3) {
      emitStageImpact({ kind: 'shockwave', tone, dstUv, intensity: tier });
      emitStageImpact({ kind: 'sparks', tone, dstUv, intensity: tier });
    }
  };
  if (!isStageReady() && document.querySelector?.('.wx-root')) {
    // A first touch may beat shader compilation. Keep only this live pulse,
    // without replaying its sound or resuming a completed effect.
    unready = subscribeStageReady(ready => {
      if (!ready) return;
      unready?.();
      unready = undefined;
      if (source.isConnected && welcomeClock.now() - at < duration) fire();
    });
  } else fire();
  if (!lite && tier > 1 && source.animate) {
    const mobile = window.innerWidth < 768;
    const frames = Array.from({ length: 17 }, (_, i) => ({
      translate: `${dampedShakeOffset(i * 8, tier * 1.8 * gain, { mobile })}px 0`,
    }));
    shake = source.animate(frames, { delay: hold, duration: 128, composite: 'add' });
  }

  const draw = (now: number) => {
    const elapsed = now - at;
    if (elapsed >= (lite ? 190 : duration) || elapsed < 0 || document.hidden) { clear(); return; }
    const value = samplePulse(tier, elapsed);
    setStageSceneState({ heat: value.heat * gain, charge: value.charge * gain, winEnvelope: lite ? 0 : value.winEnvelope * gain });
    if (!welcomeClock.isVerifySeeking()) raf = requestAnimationFrame(() => draw(welcomeClock.now()));
  };
  unseek = welcomeClock.registerVerifySeekable(draw);
  draw(at);
}
