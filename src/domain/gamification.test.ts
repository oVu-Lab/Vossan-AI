import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLevelInfo,
  evaluateNewAchievements,
  getXpForAction,
  validateChallengeSafety,
  xpThresholdForLevel,
} from './gamification';

test('level progression curve increases monotonically and calculates progress accurately', () => {
  assert.equal(xpThresholdForLevel(1), 0);
  assert.ok(xpThresholdForLevel(2) > xpThresholdForLevel(1));
  assert.ok(xpThresholdForLevel(5) > xpThresholdForLevel(4));

  const lvl1 = calculateLevelInfo(0);
  assert.equal(lvl1.level, 1);
  assert.equal(lvl1.progressPercent, 0);

  const lvl2Threshold = xpThresholdForLevel(2);
  const lvl2 = calculateLevelInfo(lvl2Threshold);
  assert.equal(lvl2.level, 2);
  assert.equal(lvl2.xpIntoLevel, 0);
});

test('XP action engine caps extreme custom values and returns defined rules', () => {
  assert.equal(getXpForAction('habitComplete'), 20);
  assert.equal(getXpForAction('challengeCompleteDefault', 10000), 500);
});

test('achievement evaluator unlocks eligible achievements without duplicating existing ones', () => {
  const newly = evaluateNewAchievements({
    habitLogs: [
      { id: '1', habitId: 'h', date: '2026-11-27', value: 1, completed: true, updatedAt: '' },
    ],
    tasks: [],
    focusSessions: [
      { id: 'f1', date: '2026-11-27', startedAt: '', durationMinutes: 65, mode: 'deep', intention: '', completed: true, distractionsCount: 0 },
    ],
    reflections: [],
    goals: [],
    workouts: [],
    socialSessions: [],
    breathingSessions: [],
    challenges: [],
    existing: [{ id: 'first-habit', unlockedAt: '2026-11-27' }],
  });

  const ids = newly.map((a) => a.id);
  assert.ok(!ids.includes('first-habit'));
  assert.ok(ids.includes('first-focus'));
  assert.ok(ids.includes('focus-hour'));
});

test('challenge safety guardrail rejects unsafe challenges and approves sustainable ones', () => {
  assert.equal(validateChallengeSafety('Pull an all-nighter', 'No sleep sprint').safe, false);
  assert.equal(validateChallengeSafety('7-day water fast', '0 cal').safe, false);
  assert.equal(validateChallengeSafety('Daily 15m Walk', 'Step outside after lunch').safe, true);
});
