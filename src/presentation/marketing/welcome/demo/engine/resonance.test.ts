import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_CHIP_SEEDS } from '../../demoSeed';
import { createInitialDemoState, demoReducer, reduceDemoWithEffect } from './demoEngine';
import { emptyBuild, link } from './resonance';

const pick = (suffix: string) => ({ type: 'PICK_SKILL', suffix } as const);

test('only the three legal orders out of 64 three-key paths fire a chain and select the right tab', () => {
  const paths = new Map([
    ['level/focus/rest', 'planner'],
    ['focus/habits/rest', 'focus'],
    ['habits/level/rest', 'habits'],
  ]);
  let wins = 0;
  for (const a of HERO_CHIP_SEEDS) for (const b of HERO_CHIP_SEEDS) for (const c of HERO_CHIP_SEEDS) {
    const pre = demoReducer(demoReducer(createInitialDemoState(), pick(a.suffix)), pick(b.suffix));
    assert.equal(pre.totalXp, 6400);
    const { state, xpEffect, firstMatch } = reduceDemoWithEffect(pre, pick(c.suffix));
    const tab = paths.get([a.suffix, b.suffix, c.suffix].join('/'));
    assert.equal(state.build.matched, !!tab);
    assert.equal(firstMatch, !!tab);
    assert.equal(xpEffect?.delta ?? 0, tab ? 65 : 0);
    assert.equal(state.activeMode, tab ?? 'planner');
    if (tab) wins++;
  }
  assert.equal(wins, 3);
});

test('premature surge breaks, a different lead redirects, rewind releases XP and a rebuild cannot farm', () => {
  const initial = emptyBuild();
  assert.equal(link(initial, pick('unknown')), initial);
  let state = demoReducer(createInitialDemoState(), pick('level'));
  state = demoReducer(state, pick('rest'));
  assert.deepEqual(state.build.selected, []);
  assert.ok(state.build.broken);
  state = demoReducer(state, pick('level'));
  state = demoReducer(state, pick('habits'));
  assert.deepEqual(state.build.selected, ['habits']);
  state = demoReducer(state, pick('level'));
  state = demoReducer(state, pick('rest'));
  assert.equal(state.totalXp, 6465);
  state = demoReducer(state, pick('level'));
  assert.deepEqual(state.build.selected, ['habits']);
  assert.equal(state.totalXp, 6400);
  state = demoReducer(state, pick('level'));
  const second = reduceDemoWithEffect(state, pick('rest'));
  assert.equal(second.firstMatch, false);
  assert.equal(second.state.totalXp, 6465);
  const cycle = reduceDemoWithEffect(second.state, { type: 'CYCLE_TARGET' });
  assert.equal(cycle.xpEffect?.delta, -65);
  assert.equal(cycle.state.totalXp, 6400);
  assert.deepEqual(cycle.state.build, emptyBuild(0));
});
