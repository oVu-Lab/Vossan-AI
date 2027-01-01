import assert from 'node:assert/strict';
import test from 'node:test';
import { welcomeClock } from '../clock';
import { clear, play } from './welcome-fx';

test('field feedback leaves the DOM still and local controls respect reduced motion', () => {
  const reduced = { matches: false };
  const env = {
    window: { innerWidth: 1000, innerHeight: 800, matchMedia: () => reduced },
    document: { hidden: false },
    location: { search: '' },
    cancelAnimationFrame() {},
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  const source = { matches: () => true, closest: () => null, animate() { assert.fail('hero DOM animated'); } } as unknown as HTMLElement;
  try {
    Object.assign(globalThis, env);
    welcomeClock.resetVerifyClock();
    play(3, source);
    let confirmations = 0;
    play(1, { closest: () => null, animate: () => confirmations++ } as unknown as HTMLElement);
    assert.equal(confirmations, 1);
    const shake: Keyframe[][] = [];
    const button = { animate(frames: Keyframe[], opts: KeyframeAnimationOptions) {
      assert.equal(opts.duration, 120);
      shake.push(frames);
    }} as unknown as HTMLElement;
    play(1, button, true);
    assert.equal(shake.length, 1);
    assert.equal(shake[0].at(-1)?.translate, '0px 0');
    assert.match(String(shake[0][1].boxShadow), /#ff4a32/);
    Object.assign(env.document, { documentElement: { dataset: { wxVfx: 'lite' } } });
    play(1, button, true);
    assert.equal(shake.length, 1);
    Object.assign(env.document, { documentElement: { dataset: { wxVfx: 'standard' } } });
    welcomeClock.seekVerify(2300);
    reduced.matches = true;
    play(1, button, true);
    assert.equal(shake.length, 1);
    play(4, source);
  } finally {
    clear();
    for (const k of Object.keys(env)) {
      if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
      else Reflect.deleteProperty(globalThis, k);
    }
  }
});
