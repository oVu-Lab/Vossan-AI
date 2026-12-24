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
  createInitialDemoState,
  demoReducer,
  getLevelFromXp,
  getRankForLevel,
  getXpPctFromXp,
  reduceDemoWithEffect,
} from './demoEngine';

test('initial state matches baseline constants and helpers', () => {
  const state = createInitialDemoState();
  assert.equal(state.totalXp, BASE_TOTAL_XP);
  assert.equal(BASE_TOTAL_XP, 1268);
  assert.equal(getLevelFromXp(state.totalXp), 12);
  assert.equal(getXpPctFromXp(state.totalXp), 68);
  assert.equal(getRankForLevel(12), 'WAYFINDER');
  assert.equal(getRankForLevel(13), 'VANGUARD');
  assert.equal(getRankForLevel(14), 'ARCHITECT');
  assert.equal(getRankForLevel(15), 'SENTINEL');
  assert.equal(getRankForLevel(16), 'APEX');
  assert.equal(getRankForLevel(99), 'OVERDRIVE');
  assert.equal(state.activeMode, 'planner');
  assert.equal(state.interacted, false);
  assert.deepEqual(state.awardedItemXp, {});
  assert.equal(state.tasks.length, 3);
  assert.equal(state.habits.length, 5);
  assert.equal(state.focus.taskTitle, INITIAL_FOCUS_TASK_TITLE);
  assert.equal(state.focus.presetMin, 25);
  assert.equal(state.focus.remainingSec, 1500);
  assert.equal(state.focus.focusEndAt, null);
  assert.equal(state.focus.status, 'idle');
  assert.equal(state.focus.todayMin, INITIAL_FOCUS_TODAY_MIN);
  assert.equal(state.focus.sessions, INITIAL_FOCUS_SESSIONS);
  assert.equal(CONSOLE_TABS.length, 3);
  assert.deepEqual(Object.keys(HABIT_SPARK_HISTORY), ['stretch', 'read', 'hydrate', 'run', 'journal']);
  assert.deepEqual(HEAT_HEIGHTS, [5, 11, 19, 29, 41]);
});

test('unchecking initially-done t3 clamps at BASE_TOTAL_XP', () => {
  const initial = createInitialDemoState();
  const res = reduceDemoWithEffect(initial, { type: 'TOGGLE_TASK', taskId: 't3' });
  assert.equal(res.state.tasks.find((t) => t.id === 't3')?.done, false);
  assert.equal(res.state.totalXp, BASE_TOTAL_XP);
  assert.equal(res.xpEffect, null);
  assert.equal(res.state.interacted, true);
});

test('task toggle awards XP, prevents farming, deducts exactly on untoggle, and wraps level', () => {
  let state = createInitialDemoState();

  const first = reduceDemoWithEffect(state, { type: 'TOGGLE_TASK', taskId: 't1' });
  state = first.state;
  assert.equal(state.totalXp, 1283);
  assert.equal(state.awardedItemXp['task:t1'], 15);
  assert.equal(first.xpEffect?.delta, 15);
  assert.equal(first.xpEffect?.color, '#00E599');
  assert.equal(first.xpEffect?.forceCeremony, false);

  const second = reduceDemoWithEffect(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  state = second.state;
  assert.equal(state.totalXp, 1308);
  assert.equal(getLevelFromXp(state.totalXp), 13);
  assert.equal(getXpPctFromXp(state.totalXp), 8);
  assert.equal(getRankForLevel(getLevelFromXp(state.totalXp)), 'VANGUARD');
  assert.equal(state.awardedItemXp['task:t2'], 25);
  assert.equal(second.xpEffect?.delta, 25);
  assert.equal(second.xpEffect?.color, '#38BDF8');
  assert.equal(second.xpEffect?.forceCeremony, true);

  // Untoggle deducts exact awarded amount
  const undone = reduceDemoWithEffect(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  state = undone.state;
  assert.equal(state.totalXp, 1283);
  assert.equal(state.awardedItemXp['task:t2'], undefined);
  assert.equal(undone.xpEffect?.delta, -25);

  // Repeated cycle cannot farm XP past the legitimate total
  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  assert.equal(state.totalXp, 1308);
  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't2' });
  assert.equal(state.totalXp, 1308);

  // If awardedItemXp already records the item, turning ON must not award again
  const guarded = {
    ...createInitialDemoState(),
    awardedItemXp: { 'task:t1': 15 },
  };
  const noFarm = reduceDemoWithEffect(guarded, { type: 'TOGGLE_TASK', taskId: 't1' });
  assert.equal(noFarm.state.totalXp, BASE_TOTAL_XP);
  assert.equal(noFarm.xpEffect, null);
});

test('habit toggle updates streak, awards XP, prevents farming, and deducts cleanly', () => {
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
  assert.equal(state.totalXp, BASE_TOTAL_XP + 40);
  assert.equal(on2.xpEffect?.delta, 25);
  assert.equal(on2.xpEffect?.forceCeremony, true);

  const off = reduceDemoWithEffect(state, { type: 'TOGGLE_HABIT', habitId: 'run' });
  state = off.state;
  assert.equal(state.habits.find((h) => h.id === 'run')?.streak, runBefore.streak);
  assert.equal(state.totalXp, BASE_TOTAL_XP + 25);
  assert.equal(off.xpEffect?.delta, -15);

  const guarded = {
    ...createInitialDemoState(),
    awardedItemXp: { 'habit:run': 15 },
  };
  const noFarm = reduceDemoWithEffect(guarded, { type: 'TOGGLE_HABIT', habitId: 'run' });
  assert.equal(noFarm.state.totalXp, BASE_TOTAL_XP);
  assert.equal(noFarm.xpEffect, null);
});

test('ADD_TASK prepends trimmed tasks and ignores blank titles', () => {
  const initial = createInitialDemoState();
  const blank = demoReducer(initial, { type: 'ADD_TASK', id: 't-blank', title: '   ' });
  assert.equal(blank.tasks.length, 3);
  assert.equal(blank.interacted, false);

  const added = demoReducer(initial, { type: 'ADD_TASK', id: 't-new', title: '  Ship contract tests  ' });
  assert.equal(added.tasks.length, 4);
  assert.equal(added.tasks[0].id, 't-new');
  assert.equal(added.tasks[0].title, 'Ship contract tests');
  assert.equal(added.tasks[0].block, '25m');
  assert.equal(added.tasks[0].slot, '19:00');
  assert.equal(added.tasks[0].loadPct, 64);
  assert.equal(added.tasks[0].done, false);
  assert.equal(added.interacted, true);
});

test('FOCUS_HANDOFF and SET_FOCUS_PRESET reset focus arm state properly', () => {
  let state = createInitialDemoState();
  state = demoReducer(state, { type: 'SET_FOCUS_PRESET', presetMin: 50 });
  assert.equal(state.focus.presetMin, 50);
  assert.equal(state.focus.remainingSec, 3000);
  assert.equal(state.focus.status, 'idle');

  state = demoReducer(state, { type: 'FOCUS_HANDOFF', taskTitle: 'Review architecture RFC notes' });
  assert.equal(state.activeMode, 'focus');
  assert.equal(state.tabDir, 1);
  assert.equal(state.focus.taskTitle, 'Review architecture RFC notes');
  assert.equal(state.focus.presetMin, 25);
  assert.equal(state.focus.remainingSec, 1500);
  assert.equal(state.focus.focusEndAt, null);
  assert.equal(state.focus.status, 'idle');
  assert.equal(state.focus.justCompleted, false);
});

test('Focus start, pause, resume, reset, and tab switching preserve running timer', () => {
  const t0 = 1_000_000;
  let state = createInitialDemoState();

  state = demoReducer(state, { type: 'SELECT_TAB', tab: 'focus' });
  state = demoReducer(state, { type: 'TOGGLE_FOCUS', now: t0 });
  assert.equal(state.focus.status, 'running');
  const expectedEndAt = t0 + 1500 * 1000;
  assert.equal(state.focus.focusEndAt, expectedEndAt);

  // Switch focus -> habits -> planner -> focus while running
  state = demoReducer(state, { type: 'SELECT_TAB', tab: 'habits' });
  assert.equal(state.tabDir, 1);
  assert.equal(state.focus.status, 'running');
  assert.equal(state.focus.focusEndAt, expectedEndAt);

  state = demoReducer(state, { type: 'SELECT_TAB', tab: 'planner' });
  assert.equal(state.tabDir, -1);
  assert.equal(state.focus.status, 'running');
  assert.equal(state.focus.focusEndAt, expectedEndAt);

  state = demoReducer(state, { type: 'SELECT_TAB', tab: 'focus' });
  assert.equal(state.tabDir, 1);
  assert.equal(state.focus.status, 'running');
  assert.equal(state.focus.focusEndAt, expectedEndAt);

  // 60s background jump accuracy (<= 1s)
  state = demoReducer(state, { type: 'TICK_FOCUS', now: t0 + 60_000 });
  assert.ok(Math.abs(state.focus.remainingSec - 1440) <= 1);

  // Pause after 60s, then resume at t0 + 120s
  state = demoReducer(state, { type: 'TOGGLE_FOCUS', now: t0 + 60_000 });
  assert.equal(state.focus.status, 'paused');
  assert.equal(state.focus.focusEndAt, null);
  const pausedRemaining = state.focus.remainingSec;

  state = demoReducer(state, { type: 'TOGGLE_FOCUS', now: t0 + 120_000 });
  assert.equal(state.focus.status, 'running');
  assert.equal(state.focus.focusEndAt, t0 + 120_000 + pausedRemaining * 1000);

  // Reset restores preset duration and clears running status
  state = demoReducer(state, { type: 'RESET_FOCUS' });
  assert.equal(state.focus.status, 'idle');
  assert.equal(state.focus.focusEndAt, null);
  assert.equal(state.focus.remainingSec, 1500);
});

test('deterministic 00:00 completion awards +35 XP once and double FOCUS_DONE does not double-award', () => {
  const t0 = 2_000_000;
  let state = createInitialDemoState();
  state = demoReducer(state, { type: 'TOGGLE_FOCUS', now: t0 });

  const done = reduceDemoWithEffect(state, { type: 'TICK_FOCUS', now: t0 + 1500 * 1000 });
  state = done.state;
  assert.equal(state.focus.status, 'done');
  assert.equal(state.focus.focusEndAt, null);
  assert.equal(state.focus.justCompleted, true);
  assert.equal(state.focus.todayMin, INITIAL_FOCUS_TODAY_MIN + 25);
  assert.equal(state.focus.sessions, INITIAL_FOCUS_SESSIONS + 1);
  assert.equal(state.focus.remainingSec, 1500);
  assert.equal(state.totalXp, BASE_TOTAL_XP + 35);
  assert.deepEqual(done.xpEffect, {
    delta: 35,
    forceCeremony: true,
    color: '#38BDF8',
    source: 'focus',
  });

  // Double FOCUS_DONE must not award again
  const duplicate = reduceDemoWithEffect(state, { type: 'FOCUS_DONE' });
  assert.equal(duplicate.state.totalXp, BASE_TOTAL_XP + 35);
  assert.equal(duplicate.state.focus.sessions, INITIAL_FOCUS_SESSIONS + 1);
  assert.equal(duplicate.state.focus.todayMin, INITIAL_FOCUS_TODAY_MIN + 25);
  assert.equal(duplicate.xpEffect, null);
});

test('RESET restores baseline data and clears awardedItemXp while preserving activeMode', () => {
  let state = createInitialDemoState();
  state = demoReducer(state, { type: 'SELECT_TAB', tab: 'habits' });
  state = demoReducer(state, { type: 'TOGGLE_TASK', taskId: 't1' });
  state = demoReducer(state, { type: 'TOGGLE_HABIT', habitId: 'run' });
  state = demoReducer(state, { type: 'ADD_TASK', id: 'extra', title: 'Extra' });
  state = demoReducer(state, { type: 'SET_FOCUS_PRESET', presetMin: 50 });

  const reset = demoReducer(state, { type: 'RESET' });
  assert.equal(reset.activeMode, 'habits');
  assert.equal(reset.interacted, false);
  assert.equal(reset.totalXp, BASE_TOTAL_XP);
  assert.deepEqual(reset.awardedItemXp, {});
  assert.equal(reset.tasks.length, 3);
  assert.equal(reset.habits.find((h) => h.id === 'run')?.done, false);
  assert.equal(reset.focus.presetMin, 25);
  assert.equal(reset.focus.remainingSec, 1500);
});
