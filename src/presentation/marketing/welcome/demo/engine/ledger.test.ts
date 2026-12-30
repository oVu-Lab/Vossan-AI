import assert from 'node:assert/strict';
import test from 'node:test';
import { AWARDS, settle, type AwardKey, type Ledger } from './ledger';
import { BASE_TOTAL_XP } from '../../demoSeed';

function emptyLedger(): Ledger {
  return { totalXp: BASE_TOTAL_XP, awardedItemXp: {}, ever: {}, shown13: false };
}

test('all 64 independent award sets conserve XP, reject duplicate credit and reverse only active awards', () => {
  const keys = Object.keys(AWARDS) as AwardKey[];
  assert.equal(keys.length, 6);
  for (let mask = 0; mask < 64; mask++) {
    let ledger = emptyLedger();
    const active = keys.filter((_, i) => mask & (1 << i));
    for (const key of active) {
      ledger = settle(ledger, [[key, true]]).ledger;
      assert.equal(settle(ledger, [[key, true]]).actual, 0);
    }
    const expected = BASE_TOTAL_XP + active.reduce((xp, key) => xp + AWARDS[key], 0);
    assert.equal(ledger.totalXp, expected);
    for (const key of keys) {
      const off = settle(ledger, [[key, false]]);
      const delta = key !== 'focus:slot' && active.includes(key) ? -AWARDS[key] : 0;
      assert.equal(off.actual, delta);
      assert.equal(off.ledger.totalXp, expected + delta);
      assert.equal(settle(off.ledger, [[key, false]]).actual, 0);
    }
  }
});

test('a re-link restores only its original XP and never replays a milestone', () => {
  const focus = settle(emptyLedger(), [['focus:slot', true]]);
  const linked = settle(focus.ledger, [['build:link', true]]);
  assert.equal(linked.ledger.totalXp, 6500);
  assert.equal(linked.firstMatch, true);
  assert.equal(linked.ceremony, true);
  const off = settle(linked.ledger, [['build:link', false]]);
  assert.equal(off.actual, -65);
  const replay = settle(off.ledger, [['build:link', true]]);
  assert.equal(replay.ledger.totalXp, 6500);
  assert.equal(replay.firstMatch, false);
  assert.equal(replay.qualified, false);
  assert.equal(replay.ceremony, false);
});

test('a restored reward crossing a new threshold consumes the milestone without a ceremony', () => {
  let s = settle(emptyLedger(), [['build:link', true]]).ledger;
  s = settle(s, [['build:link', false]]).ledger;
  for (const k of ['task:t1', 'task:t2', 'habit:run', 'habit:journal', 'focus:slot'] as const) {
    s = settle(s, [[k, true]]).ledger;
  }
  assert.equal(s.totalXp, 6495);
  const cross = settle(s, [['build:link', true]]);
  assert.equal(cross.ledger.totalXp, 6560);
  assert.equal(cross.ledger.shown13, true);
  assert.equal(cross.ceremony, false);
  assert.equal(cross.qualified, false);
});
