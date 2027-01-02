import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_TOTAL_XP,
  CONSOLE_TABS,
  HABIT_SPARK_HISTORY,
  HEAT_HEIGHTS,
  INITIAL_FOCUS_SESSIONS,
  INITIAL_FOCUS_TASK_TITLE,
  INITIAL_FOCUS_TODAY_MIN,
  XP_PER_LEVEL,
  createInitialDemoState,
  demoReducer,
  getLevelFromXp,
  getRankForLevel,
  getXpPctFromXp,
  inLevel,
  reduceDemoWithEffect,
} from './demoEngine';

test('initial state matches 6400/500 baseline constants and rank helpers', () => {
  const state = createInitialDemoState();
  assert.equal(state.totalXp, BASE_TOTAL_XP);
  assert.equal(BASE_TOTAL_XP, 6400);
  assert.equal(XP_PER_LEVEL, 500);
  assert.equal(getLevelFromXp(state.totalXp), 12);
  assert.equal(getXpPctFromXp(state.totalXp), 80);
  assert.equal(getRankForLevel(12), 'WAYFINDER');
  assert.equal(getRankForLevel(13), 'PATHMAKER');
  assert.equal(getRankForLevel(14), 'ARCHITECT');
  assert.equal(getRankForLevel(15), 'STEWARD');
  assert.equal(getRankForLevel(16), 'MENTOR');
  assert.equal(getRankForLevel(99), 'LUMINARY');
  assert.equal(getLevelFromXp(6499), 12);
  assert.equal(getXpPctFromXp(6499), 99.8);
  assert.equal(getLevelFromXp(6500), 13);
  assert.equal(getXpPctFromXp(6500), 0);
  assert.equal(getLevelFromXp(6535), 13);
  assert.equal(getXpPctFromXp(6535), 7);
  assert.equal(inLevel(6419), 419);
  assert.equal(getXpPctFromXp(6419), 83.8);
  assert.equal(state.activeMode, 'planner');
  assert.equal(state.interacted, false);
  assert.deepEqual(state.awardedItemXp, {});
  assert.equal(state.tasks.length, 3);
  assert.equal(state.habits.length, 5);
  assert.equal(state.focus.taskTitle, INITIAL_FOCUS_TASK_TITLE);
  assert.equal(state.focus.presetMin, 25);
  assert.equal(state.focus.remainingSec, 1500);
  assert.equal(state.focus.remainingMs, 1_500_000);
  assert.equal(state.focus.focusEndAt, null);
  assert.equal(state.focus.status, 'idle');
  assert.equal(state.focus.todayMin, INITIAL_FOCUS_TODAY_MIN);
  assert.equal(state.focus.sessions, INITIAL_FOCUS_SESSIONS);
  assert.equal(CONSOLE_TABS.length, 3);
  assert.deepEqual(Object.keys(HABIT_SPARK_HISTORY), ['build', 'read', 'sprint', 'run', 'journal']);
  assert.deepEqual(HEAT_HEIGHTS, [5, 11, 19, 29, 41]);
});

test('unchecking initially-done t3 and historical habits grants zero XP', () => {
  const initial = createInitialDemoState();
  const res = reduceDemoWithEffect(initial, { type: 'TOGGLE_TASK', taskId: 't3' });
  assert.equal(res.state.tasks.find((t) => t.id === 't3')?.done, false);
  assert.equal(res.state.totalXp, BASE_TOTAL_XP);
  assert.equal(res.xpEffect, null);
  assert.equal(res.state.interacted, true);

  const back = reduceDemoWithEffect(res.state, { type: 'TOGGLE_TASK', taskId: 't3' });
  assert.equal(back.state.totalXp, BASE_TOTAL_XP);
  assert.equal(back.xpEffect, null);

  for (const id of ['build', 'read', 'sprint']) {
    const off = reduceDemoWithEffect(initial, { type: 'TOGGLE_HABIT', habitId: id });
    assert.equal(off.state.totalXp, BASE_TOTAL_XP);
    const on = reduceDemoWithEffect(off.state, { type: 'TOGGLE_HABIT', habitId: id });
    assert.equal(on.state.totalXp, BASE_TOTAL_XP);
    assert.equal(on.xpEffect, null);
  }
});

test('task toggle awards exact 20 XP without allDone bonus, prevents farming, deducts cleanly', () => {
  let state = createInitialDemoState();
  const first = reduceDemoWithEffect(state, { type: 'TOGGLE_TASK', taskId: 't1' });
  state = first.state;
  assert.equal(state.totalXp, 6420);
  assert.equal(state.awardedItemXp['task:t1'], 20);
  assert.equal(first.xpEffect?.delta, 20);
  assert.equal(first.xpEffect?.forceCeremony, false);

  const second = reduceDemoWithEffect(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  state = second.state;
  assert.equal(state.totalXp, 6440);
  assert.equal(getLevelFromXp(state.totalXp), 12);
  assert.equal(getXpPctFromXp(state.totalXp), 88);
  assert.equal(getRankForLevel(getLevelFromXp(state.totalXp)), 'WAYFINDER');
  assert.equal(state.awardedItemXp['task:t2'], 20);
  assert.equal(second.xpEffect?.delta, 20);
  assert.equal(second.xpEffect?.forceCeremony, false);

  const undone = reduceDemoWithEffect(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  state = undone.state;
  assert.equal(state.totalXp, 6420);
  assert.equal(state.awardedItemXp['task:t2'], undefined);
  assert.equal(undone.xpEffect?.delta, -20);

  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  assert.equal(state.totalXp, 6440);
  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  assert.equal(state.totalXp, 6440);

  const guarded = { ...createInitialDemoState(), awardedItemXp: { 'task:t1': 20 } };
  const noFarm = reduceDemoWithEffect(guarded, { type: 'TOGGLE_TASK', taskId: 't1' });
  assert.equal(noFarm.state.totalXp, BASE_TOTAL_XP);
  assert.equal(noFarm.xpEffect, null);
});

test('habit toggle updates streak, awards 15 XP without allDone bonus, and prevents farming', () => {
  let state = createInitialDemoState();
  const runBefore = state.habits.find((h) => h.id === 'run')!;

  const on1 = reduceDemoWithEffect(state, { type: 'TOGGLE_HABIT', habitId: 'run' });
  state = on1.state;
  assert.equal(state.habits.find((h) => h.id === 'run')?.done, true);
  assert.equal(state.habits.find((h) => h.id === 'run')?.streak, runBefore.streak + 1);
  assert.equal(state.totalXp, BASE_TOTAL_XP + 15);
  assert.equal(on1.xpEffect?.source, 'habit');

  const on2 = reduceDemoWithEffect(state, { type: 'TOGGLE_HABIT', habitId: 'journal' });
  state = on2.state;
  assert.equal(state.totalXp, BASE_TOTAL_XP + 30);
  assert.equal(on2.xpEffect?.delta, 15);
  assert.equal(on2.xpEffect?.forceCeremony, false);
  assert.equal(state.habits.find((h) => h.id === 'journal')?.streak, 6);

  const off = reduceDemoWithEffect(state, { type: 'TOGGLE_HABIT', habitId: 'run' });
  state = off.state;
  assert.equal(state.habits.find((h) => h.id === 'run')?.streak, runBefore.streak);
  assert.equal(state.totalXp, BASE_TOTAL_XP + 15);
  assert.equal(off.xpEffect?.delta, -15);

  const guarded = { ...createInitialDemoState(), awardedItemXp: { 'habit:run': 15 } };
  const noFarm = reduceDemoWithEffect(guarded, { type: 'TOGGLE_HABIT', habitId: 'run' });
  assert.equal(noFarm.state.totalXp, BASE_TOTAL_XP);
  assert.equal(noFarm.xpEffect, null);
});

test('ADD_TASK validates blanks, duplicates, reserved IDs, and grants 0 XP even for duplicate title', () => {
  const initial = createInitialDemoState();
  const blank = demoReducer(initial, { type: 'ADD_TASK', id: 't-blank', title: '   ' });
  assert.equal(blank.tasks.length, 3);
  assert.equal(blank.interacted, false);

  const reserved = demoReducer(initial, { type: 'ADD_TASK', id: 't1', title: 'Spoofed' });
  assert.equal(reserved.tasks.length, 3);

  const added = demoReducer(initial, { type: 'ADD_TASK', id: 't-new', title: '  Ship contract tests  ' });
  assert.equal(added.tasks.length, 4);
  assert.equal(added.tasks[0].id, 't-new');
  assert.equal(added.tasks[0].title, 'Ship contract tests');
  assert.equal(added.tasks[0].block, '25m');
  assert.equal(added.tasks[0].slot, '19:00');
  assert.equal(added.tasks[0].loadPct, 64);
  assert.equal(added.tasks[0].done, false);
  assert.equal(added.interacted, true);

  const dup = demoReducer(added, { type: 'ADD_TASK', id: 't-new', title: 'Duplicate ID' });
  assert.equal(dup.tasks.length, 4);

  const sameTitle = demoReducer(added, { type: 'ADD_TASK', id: 't-spoof', title: INITIAL_FOCUS_TASK_TITLE });
  const toggled = reduceDemoWithEffect(sameTitle, { type: 'TOGGLE_TASK', taskId: 't-spoof' });
  assert.equal(toggled.state.totalXp, BASE_TOTAL_XP);
  assert.equal(toggled.xpEffect, null);
});

test('FOCUS_HANDOFF, SET_FOCUS_PRESET, millisecond pause (1275->1725ms), and tab switching', () => {
  let state = createInitialDemoState();
  state = demoReducer(state, { type: 'SET_FOCUS_PRESET', presetMin: 50 });
  assert.equal(state.focus.presetMin, 50);
  assert.equal(state.focus.remainingSec, 3000);
  state = demoReducer(state, { type: 'FOCUS_HANDOFF', taskTitle: 'Review architecture RFC notes' });
  assert.equal(state.activeMode, 'focus');
  assert.equal(state.focus.taskTitle, 'Review architecture RFC notes');
  assert.equal(state.focus.presetMin, 25);

  // Start sprint and pause at 1275ms -> exactly 1725ms remaining
  const s0 = 10_000;
  let sp = demoReducer(createInitialDemoState(), { type: 'START_SPRINT', now: s0 });
  assert.equal(sp.focus.remainingMs, 3000);
  assert.equal(sp.focus.focusEndAt, s0 + 3000);
  // Abrupt handoff/preset blocked while running without confirmAbandon
  assert.equal(demoReducer(sp, { type: 'SET_FOCUS_PRESET', presetMin: 50 }).focus.status, 'running');
  // 0, 1, 2999ms never settle
  assert.equal(demoReducer(sp, { type: 'TICK_FOCUS', now: s0 + 2999 }).focus.status, 'running');
  sp = demoReducer(sp, { type: 'TOGGLE_FOCUS', now: s0 + 1275 });
  assert.equal(sp.focus.status, 'paused');
  assert.equal(sp.focus.remainingMs, 1725);
  assert.equal(sp.focus.remainingSec, 2);

  // Tab switch preserves running timer
  const t0 = 1_000_000;
  state = demoReducer(state, { type: 'TOGGLE_FOCUS', now: t0 });
  state = demoReducer(state, { type: 'SELECT_TAB', tab: 'habits' });
  assert.equal(state.focus.status, 'running');
  state = demoReducer(state, { type: 'TICK_FOCUS', now: t0 + 60_000 });
  assert.ok(Math.abs(state.focus.remainingSec - 1440) <= 1);
  state = demoReducer(state, { type: 'RESET_FOCUS' });
  assert.equal(state.focus.status, 'idle');
  assert.equal(state.focus.remainingSec, 1500);
});

test('strict clock settlement ignores bare FOCUS_DONE and stale epochs', () => {
  const t0 = 2_000_000;
  let state = createInitialDemoState();
  state = demoReducer(state, { type: 'TOGGLE_FOCUS', now: t0 });

  // Bare FOCUS_DONE without epoch/runId/revision/now is a strict no-op
  const bare = reduceDemoWithEffect(state, { type: 'FOCUS_DONE' });
  assert.equal(bare.state.focus.status, 'running');
  assert.equal(bare.state.totalXp, BASE_TOTAL_XP);

  // Stale epoch/runId ignored
  const stale = reduceDemoWithEffect(state, {
    type: 'TICK_FOCUS',
    now: t0 + 1_500_000,
    epoch: state.epoch + 9,
  });
  assert.equal(stale.state.focus.status, 'running');

  const done = reduceDemoWithEffect(state, { type: 'TICK_FOCUS', now: t0 + 1_500_000 });
  state = done.state;
  assert.equal(state.focus.status, 'done');
  assert.equal(state.focus.todayMin, INITIAL_FOCUS_TODAY_MIN + 25);
  assert.equal(state.focus.sessions, INITIAL_FOCUS_SESSIONS + 1);
  assert.equal(state.totalXp, BASE_TOTAL_XP + 35);
  assert.equal(state.awardedItemXp['focus:slot'], 35);
  assert.deepEqual(done.xpEffect, {
    delta: 35,
    forceCeremony: false,
    source: 'focus',
  });
});

test('quests, habits and first sprint reach LV 13 without manufacturing minutes or extra XP', () => {
  let state = createInitialDemoState();
  for (const taskId of ['t1', 't2']) state = demoReducer(state, { type: 'TOGGLE_TASK', taskId });
  for (const habitId of ['run', 'journal']) state = demoReducer(state, { type: 'TOGGLE_HABIT', habitId });
  assert.equal(state.totalXp, 6470);
  state = demoReducer(state, { type: 'START_SPRINT', now: 5000 });
  const done = {
    type: 'FOCUS_DONE', epoch: state.epoch, runId: state.focus.runId!, revision: state.revision, now: 8000,
  } as const;
  assert.equal(demoReducer(state, { ...done, now: 7999 }), state);
  assert.equal(demoReducer(state, { ...done, revision: 0 }), state);
  assert.equal(demoReducer(state, { ...done, runId: 99 }), state);
  const settled = reduceDemoWithEffect(state, done);
  assert.equal(settled.xpEffect?.forceCeremony, true);
  assert.equal(settled.state.totalXp, 6505);
  assert.equal(settled.state.focus.sprintCount, 1);
  assert.equal(settled.state.focus.todayMin, INITIAL_FOCUS_TODAY_MIN);
  assert.equal(settled.state.focus.sessions, INITIAL_FOCUS_SESSIONS);
  assert.equal(demoReducer(settled.state, done), settled.state);
  const restart = demoReducer(settled.state, { type: 'START_SPRINT', now: 9000 });
  const repeated = reduceDemoWithEffect(restart, { type: 'TICK_FOCUS', now: 12000 });
  assert.equal(repeated.xpEffect, null);
  assert.equal(repeated.state.totalXp, 6505);
  const reset = demoReducer(restart, { type: 'RESET' });
  assert.equal(reset.epoch, restart.epoch + 1);
  assert.equal(reset.totalXp, BASE_TOTAL_XP);
  assert.deepEqual(reset.awardedItemXp, {});
  assert.equal(demoReducer(reset, done), reset);
});
