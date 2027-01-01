import assert from 'node:assert/strict';
import test from 'node:test';
import { AWARDS, settle, type AwardKey, type Ledger } from './ledger';
import { BASE_TOTAL_XP } from '../../demoSeed';

function emptyLedger(): Ledger {
  return { totalXp: BASE_TOTAL_XP, awardedItemXp: {}, ever: {}, shown13: false };
}

test('all 32 independent award sets conserve XP, reject duplicate credit and reverse only active awards', () => {
  const keys = Object.keys(AWARDS) as AwardKey[];
  assert.equal(keys.length, 5);
  for (let mask = 0; mask < 32; mask++) {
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

test('only the first upward crossing celebrates, in every completion order', () => {
  const visit = (ledger: Ledger, keys: AwardKey[]) => {
    for (const key of keys) {
      const next = settle(ledger, [[key, true]]);
      assert.equal(next.ceremony, keys.length === 1);
      if (keys.length > 1) visit(next.ledger, keys.filter(k => k !== key));
      else {
        assert.equal(next.ledger.totalXp, 6505);
        const off = settle(next.ledger, [['task:t1', false]]);
        assert.equal(off.actual, -20);
        const replay = settle(off.ledger, [['task:t1', true]]);
        assert.equal(replay.ledger.totalXp, 6505);
        assert.equal(replay.ceremony, false);
        assert.equal(replay.qualified, false);
      }
    }
  };
  visit(emptyLedger(), Object.keys(AWARDS) as AwardKey[]);
});
