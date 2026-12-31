import assert from 'node:assert/strict';
import test from 'node:test';
import { welcomeClock } from '../clock';
import { getStageSceneState, subscribeStageImpact, type StageImpactEvent } from '../stageBridge';
import { bladeFrame } from '../bladeFrame';
import { clear, play } from './welcome-fx';

test('a skill selection drives one conduit + wave + burst, clears and respects reduced motion', () => {
  const events: StageImpactEvent[] = [];
  const stop = subscribeStageImpact(e => events.push(e));
  const reduced = { matches: false };
  const env = {
    window: { innerWidth: 1000, innerHeight: 800, matchMedia: () => reduced },
    document: { hidden: false },
    location: { search: '' },
    cancelAnimationFrame() {},
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  const rect = { left: 0, width: 1000, top: 64, height: 736 };
  const { apex } = bladeFrame(rect);
  const source = {
    closest: (selector: string) => selector === '.wx-field' ? { getBoundingClientRect: () => rect } : null,
    getBoundingClientRect: () => ({ left: 700, width: 100, top: 170, height: 60 }),
  } as unknown as HTMLElement;
  try {
    Object.assign(globalThis, env);
    welcomeClock.resetVerifyClock();
    play(3, source);
    assert.deepEqual(events.map(e => e.kind), ['slash', 'shockwave', 'sparks']);
    assert.deepEqual(events[0].srcUv, [.75, .75]);
    for (const e of events) assert.deepEqual(e.dstUv, [apex[0] / 1000, 1 - apex[1] / 800]);
    welcomeClock.seekVerify(220);
    assert.ok(getStageSceneState().winEnvelope > .5);
    welcomeClock.seekVerify(1100);
    assert.equal(getStageSceneState().heat, 0);
    let confirmations = 0;
    play(1, { closest: () => null, animate: () => confirmations++ } as unknown as HTMLElement);
    assert.equal(confirmations, 1);
    assert.equal(events.length, 3);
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
    assert.equal(events.length, 3);
    assert.equal(getStageSceneState().heat, 0);
  } finally {
    stop();
    clear();
    for (const k of Object.keys(env)) {
      if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
      else Reflect.deleteProperty(globalThis, k);
    }
  }
});
