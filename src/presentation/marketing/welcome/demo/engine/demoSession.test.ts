import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HeroHangar } from '../../sections/HeroHangar';
import { welcomeClock } from '../../clock';
import { cycleTarget, getHeroBoardSnapshot, pickSkill, resumeRoute, subscribeHeroBoard } from '../../heroSessionState';
import { nextTaskId } from './demoEngine';
import { createDemoSession, demoSession } from './demoSession';

test('cold skill picks drain in order, direct demo changes sync, and reset cancels stale settlement', async () => {
  const seen: number[] = [];
  const unsubscribe = subscribeHeroBoard(() => seen.push(getHeroBoardSnapshot().xp));
  welcomeClock.seekVerify(0);
  try {
    const hits: string[] = [];
    for (const skill of ['focus', 'habits', 'rest', 'level', 'rest']) {
      pickSkill(skill, tier => hits.push(skill + tier));
    }
    await import('../welcome-demo');
    assert.deepEqual(seen, [6400, 6400, 6465]);
    assert.deepEqual(hits, ['focus1', 'habits2', 'rest3']);
    assert.equal(getHeroBoardSnapshot().firstMatch, true);
    assert.equal(getHeroBoardSnapshot().matched, true);
    demoSession.dispatch({ type: 'SELECT_TAB', tab: 'planner' });
    resumeRoute();
    assert.equal(demoSession.getState().activeMode, 'focus');
    assert.equal(demoSession.getState().totalXp, 6465);

    demoSession.dispatch({ type: 'START_SPRINT', now: 0 });
    welcomeClock.seekVerify(3000);
    assert.equal(getHeroBoardSnapshot().xp, 6500);
    assert.equal(getHeroBoardSnapshot().levelUp, true);
    assert.equal(getHeroBoardSnapshot().source, 'demo');
    pickSkill('rest');
    assert.equal(getHeroBoardSnapshot().delta, -65);
    assert.equal(getHeroBoardSnapshot().levelUp, false);

    demoSession.dispatch({ type: 'START_SPRINT', now: 3000 });
    demoSession.resetSession();
    welcomeClock.seekVerify(6000);
    assert.equal(getHeroBoardSnapshot().xp, 6400);
    assert.deepEqual(getHeroBoardSnapshot().selected, []);
    demoSession.dispatch({ type: 'TOGGLE_TASK', taskId: 't1' });
    assert.equal(getHeroBoardSnapshot().xp, 6415);
    assert.equal(getHeroBoardSnapshot().xp, demoSession.getState().totalXp);
  } finally {
    unsubscribe();
    demoSession.resetSession();
    welcomeClock.resetVerifyClock();
  }
});

test('linked hero shows the shared XP total without claiming a quest reward as a link bonus', async () => {
  const { handleSkill } = await import('../welcome-demo');
  const render = () => renderToStaticMarkup(createElement(HeroHangar, { onLaunch: () => {} }));
  demoSession.resetSession();
  try {
    handleSkill('focus');
    handleSkill('habits');
    handleSkill('rest');
    assert.match(render(), /<strong class="wx-hint">Overdrive \+65 XP<\/strong>/);
    demoSession.dispatch({ type: 'TOGGLE_TASK', taskId: 't1' });
    const html = render();
    assert.match(html, /<strong class="wx-hint">Overdrive linked<\/strong>/);
    assert.match(html, /6480 XP/);
  } finally {
    demoSession.resetSession();
  }
});

test('new quests retain unique IDs across console subscriptions to the same session', () => {
  const session = createDemoSession();
  const initial = session.getState();
  function addFromFreshConsole(title: string) {
    let state = session.getState();
    const unsubscribe = session.subscribe(() => { state = session.getState(); });
    try {
      const id = nextTaskId(state);
      assert.equal(session.dispatch({ type: 'ADD_TASK', title, id }).rejected, undefined);
      assert.ok(state.tasks.some(task => task.id === id && task.title === title));
      return id;
    } finally {
      unsubscribe();
    }
  }
  const first = addFromFreshConsole('Before navigation');
  const second = addFromFreshConsole('After return');
  assert.notEqual(first, second);
  assert.equal(session.getState().tasks.length, initial.tasks.length + 2);
  assert.equal(session.getState().totalXp, initial.totalXp);
});

test('switching leads is neutral while premature release and rewind are blocked', async () => {
  await import('../welcome-demo');
  demoSession.resetSession();
  try {
    const result: Array<[number, boolean]> = [];
    for (const key of ['rest', 'focus', 'level', 'focus', 'rest', 'rest']) {
      await new Promise<void>(resolve => pickSkill(key, (tier, blocked) => {
        result.push([tier, blocked]);
        resolve();
      }));
    }
    assert.deepEqual(result, [[1, true], [1, false], [1, false], [2, false], [3, false], [1, true]]);
  } finally {
    demoSession.resetSession();
  }
});

test('all three first clears signal tier 3, while rebuilding only restores the same slot', async () => {
  await import('../welcome-demo');
  demoSession.resetSession();
  const pick = (skill: string) => new Promise<number>(resolve => pickSkill(skill, resolve));
  try {
    for (const [lead, next] of [['focus','habits'], ['habits','level'], ['level','focus']]) {
      await pick(lead);
      await pick(next);
      assert.equal(await pick('rest'), 3);
      assert.equal(getHeroBoardSnapshot().xp, 6465);
      await pick('rest');
      assert.equal(await pick('rest'), 2);
      assert.equal(getHeroBoardSnapshot().xp, 6465);
      cycleTarget();
      assert.equal(getHeroBoardSnapshot().xp, 6400);
    }
  } finally {
    demoSession.resetSession();
  }
});
