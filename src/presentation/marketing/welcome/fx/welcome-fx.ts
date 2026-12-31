import { getHeroBoardSnapshot } from '../heroSnapshot';
import { bladeFrame } from '../bladeFrame';
import { isSoundEnabled } from '../../../design-system/sound';
import { welcomeAudioPort } from '../audioPort';
import { welcomeClock } from '../clock';
import type { Tier } from '../juiceTypes';
import { emitStageImpact, isStageReady, subscribeStageReady, setStageSceneState, type UV } from '../stageBridge';
import { drawDemoImpact } from './demoImpact';
import { playCue } from './audioLadder';
import { createPulseGate, samplePulse, SIGNALS } from './comboEngine';
import { dampedShakeOffset } from './microChoreography';

const admit = createPulseGate();
let raf = 0;
let unseek: (() => void) | undefined;
let unready: (() => void) | undefined;
let shake: Animation | undefined;

let stopDemo: (() => void) | undefined;

export function clearDemo() {
  stopDemo?.();
  stopDemo = undefined;
}

export function clear() {
  clearDemo();
  clearHero();
}

function clearHero() {
  cancelAnimationFrame(raf);
  unseek?.();
  unseek = undefined;
  unready?.();
  unready = undefined;
  shake?.cancel();
  setStageSceneState({ heat: 0, winEnvelope: 0 });
}

function center(el: Element): UV {
  const { left, top, width, height } = el.getBoundingClientRect();
  return [(left + width / 2) / window.innerWidth, 1 - (top + height / 2) / window.innerHeight];
}

function hitPoint(hero: Element): UV {
  const { apex: [x, y] } = bladeFrame(hero.getBoundingClientRect());
  return [x / window.innerWidth, 1 - y / window.innerHeight];
}

export function play(tier: Tier, source: HTMLElement, blocked = false) {
  if (document.hidden) return;
  const at = welcomeClock.now();
  const pref = document.documentElement?.dataset.wxVfx;
  const lite = pref === 'lite';
  const gain = lite ? .25 : pref === 'overdrive' ? 1 : .76;
  if (isSoundEnabled() && !lite) playCue(welcomeAudioPort, tier, at, blocked);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('vfx') === 'off') return;
  if (blocked) {
    if (!lite) source.animate?.([0, -4, 3, -2, 1, 0].map((x, i) => ({
      translate: x + 'px 0',
      boxShadow: i === 5 ? 'inset 0 0 transparent' : 'inset 0 0 0 2px #ff4a32',
    })), { duration: 120, composite: 'add' });
    return;
  }
  const hero = source.closest('.wx-field');
  const meter = source.closest('#demo')?.querySelector('[data-vfx-xp-target="true"]');
  if (meter && tier > 1) {
    if (!lite && admit(tier, at, 'demo')) {
      stopDemo?.();
      stopDemo = drawDemoImpact(source, meter, tier, at);
    }
    return;
  }
  if (!hero) {
    // Local confirmation must not interrupt a pending reward on the main stage.
    if (!lite) source.animate?.([
      { scale: '.97', boxShadow: 'inset 0 -3px currentColor' },
      { scale: '1.018', boxShadow: 'inset 0 -1px currentColor' },
      { scale: '1', boxShadow: 'inset 0 0 transparent' },
    ], { duration: 210, easing: 'ease-out' });
    return;
  }
  if (!admit(tier, at, 'hero', getHeroBoardSnapshot().target)) return;
  clearHero();
  const { hold, travel, duration, tone } = SIGNALS[tier];
  const srcUv = center(source.querySelector?.('i') ?? source);
  const dstUv = hitPoint(hero);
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
    if (elapsed >= (lite ? 190 : duration) || elapsed < 0 || document.hidden) { clearHero(); return; }
    const value = samplePulse(tier, elapsed);
    setStageSceneState({ heat: value.heat * gain, winEnvelope: lite ? 0 : value.winEnvelope * gain });
    if (!welcomeClock.isVerifySeeking()) raf = requestAnimationFrame(() => draw(welcomeClock.now()));
  };
  unseek = welcomeClock.registerVerifySeekable(draw);
  draw(at);
}
