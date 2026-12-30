import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_CHIP_SEEDS } from '../../demoSeed';
import { createInitialDemoState, demoReducer, reduceDemoWithEffect } from './demoEngine';
import { emptyBuild, link } from './resonance';

const pick = (suffix: string) => ({ type: 'PICK_SKILL', suffix } as const);

test('all 36 ordered pairs across three targets give exactly the intended builds and handoffs', () => {
  const recipes = [
    ['focus+rest', 'habits+level'],
    ['focus+level'],
    ['habits+rest'],
  ];
  let base = createInitialDemoState();
  for (const [index, solutions] of recipes.entries()) {
    assert.equal(base.build.target, index);
    for (const a of HERO_CHIP_SEEDS) {
      for (const b of HERO_CHIP_SEEDS) {
        if (a === b) continue;
        const first = demoReducer(base, pick(a.suffix));
        const { state, xpEffect, firstMatch } = reduceDemoWithEffect(first, pick(b.suffix));
        const win = solutions.includes([a.suffix, b.suffix].sort().join('+'));
        assert.equal(state.build.drive + state.build.calm, 6);
        assert.equal(state.build.matched, win);
        assert.equal(firstMatch, win);
        assert.equal(xpEffect?.delta ?? 0, win ? 65 : 0);
        assert.equal(state.activeMode, win ? ['planner', 'focus', 'habits'][index] : base.activeMode);
      }
    }
    base = demoReducer(base, { type: 'CYCLE_TARGET' });
  }
  assert.equal(base.build.target, 0);
});

test('tapping again removes, third pick replaces oldest, changing target clears and revokes', () => {
  const initial = emptyBuild();
  assert.equal(link(initial, pick('unknown')), initial);
  let state = demoReducer(createInitialDemoState(), pick('rest'));
  state = demoReducer(state, pick('focus'));
  assert.equal(state.totalXp, 6465);
  state = demoReducer(state, pick('habits'));
  assert.deepEqual(state.build.selected, ['focus', 'habits']);
  assert.equal(state.totalXp, 6400);
  state = demoReducer(state, pick('focus'));
  assert.deepEqual(state.build.selected, ['habits']);
  const second = reduceDemoWithEffect(state, pick('level'));
  assert.equal(second.firstMatch, false);
  assert.equal(second.state.totalXp, 6465);
  const cycle = reduceDemoWithEffect(second.state, { type: 'CYCLE_TARGET' });
  assert.equal(cycle.xpEffect?.delta, -65);
  assert.equal(cycle.state.totalXp, 6400);
  assert.deepEqual(cycle.state.build, emptyBuild(1));
});
