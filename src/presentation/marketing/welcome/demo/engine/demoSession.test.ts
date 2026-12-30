import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandCore } from '../../../CommandCore';
import { welcomeClock } from '../../clock';
import { getHeroBoardSnapshot, pickSkill, subscribeHeroBoard } from '../../heroSessionState';
import { nextTaskId } from './demoEngine';
import { createDemoSession, demoSession } from './demoSession';

test('cold skill picks drain in order, direct demo changes sync, and reset cancels stale settlement', async () => {
  const seen: number[] = [];
  const unsubscribe = subscribeHeroBoard(() => seen.push(getHeroBoardSnapshot().xp));
  welcomeClock.seekVerify(0);
  try {
    pickSkill('focus');
    pickSkill('rest');
    await import('../welcome-demo');
    assert.deepEqual(seen, [6400, 6465]);
    assert.equal(getHeroBoardSnapshot().firstMatch, true);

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
  const render = () => renderToStaticMarkup(createElement(CommandCore));
  demoSession.resetSession();
  try {
    handleSkill('focus');
    handleSkill('rest');
    assert.match(render(), /<strong>Flow linked \+65 XP<\/strong>/);
    demoSession.dispatch({ type: 'TOGGLE_TASK', taskId: 't1' });
    const html = render();
    assert.match(html, /<strong>Flow linked<\/strong>/);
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
