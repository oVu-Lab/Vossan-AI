import assert from 'node:assert/strict';
import test from 'node:test';
import { welcomeClock } from '../clock';
import { getStageSceneState, subscribeStageImpact, type StageImpactEvent } from '../stageBridge';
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
  const dial = { getBoundingClientRect: () => ({ left: 440, width: 120, top: 340, height: 120 }) };
  const source = {
    closest: (selector: string) => selector === '.wx-hero' ? { querySelector: () => dial } : null,
    getBoundingClientRect: () => ({ left: 700, width: 100, top: 170, height: 60 }),
  } as unknown as HTMLElement;
  try {
    Object.assign(globalThis, env);
    welcomeClock.resetVerifyClock();
    play(3, source);
    assert.deepEqual(events.map(e => e.kind), ['slash', 'shockwave', 'sparks']);
    assert.deepEqual(events[0].srcUv, [.75, .75]);
    assert.deepEqual(events[0].dstUv, [.5, .5]);
    welcomeClock.seekVerify(220);
    assert.ok(getStageSceneState().winEnvelope > .5);
    welcomeClock.seekVerify(1100);
    assert.equal(getStageSceneState().heat, 0);
    assert.deepEqual(getStageSceneState().activeNodeUv, [-1, -1]);
    welcomeClock.seekVerify(2300);
    reduced.matches = true;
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
