import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTaskId } from './demoEngine';
import { createDemoSession } from './demoSession';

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
