import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AWARDS,
  getLevelFromXp,
  getRankForLevel,
  getXpPctFromXp,
  inLevel,
  settle,
  type AwardKey,
  type Ledger,
} from './ledger';
import { BASE_TOTAL_XP } from '../../demoSeed';

const NORMAL_KEYS: readonly AwardKey[] = ['task:t1', 'task:t2', 'habit:run', 'habit:journal'];

function emptyLedger(): Ledger {
  return { totalXp: BASE_TOTAL_XP, awardedItemXp: {}, ever: {}, shown13: false, seenEdges: 0 };
}

test('enumerates all 48 valid ledger combinations and verifies invariant 6400+15n+35f+40k', () => {
  const fkStates: ReadonlyArray<[number, number]> = [[0, 0], [1, 0], [1, 1]];
  let count = 0;

  for (let mask = 0; mask < 16; mask++) {
    for (const [f, k] of fkStates) {
      count++;
      let led = emptyLedger();
      let n = 0;
      for (let i = 0; i < 4; i++) {
        if (mask & (1 << i)) {
          n++;
          const res = settle(led, [[NORMAL_KEYS[i], true]], 0);
          led = res.ledger;
          // Duplicate grant must be a no-op
          const dup = settle(led, [[NORMAL_KEYS[i], true]], 0);
          assert.equal(dup.actual, 0);
          assert.equal(dup.ledger.totalXp, led.totalXp);
        }
      }
      if (f === 1) {
        const changes = k === 1
          ? ([['focus:slot', true], ['plan:fit', true]] as const)
          : ([['focus:slot', true]] as const);
        led = settle(led, changes, k === 1 ? 3 : 0).ledger;
        // focus:slot cannot be undone locally
        const undoFocus = settle(led, [['focus:slot', false]], 0);
        assert.equal(undoFocus.actual, 0);
        assert.equal(undoFocus.ledger.awardedItemXp['focus:slot'], 35);
      }

      const expected = 6400 + 15 * n + 35 * f + 40 * k;
      assert.equal(led.totalXp, expected);

      // Every normal key and plan:fit is cleanly reversible
      for (let i = 0; i < 4; i++) {
        if (mask & (1 << i)) {
          const rev = settle(led, [[NORMAL_KEYS[i], false]], 0);
          assert.equal(rev.actual, -15);
          assert.equal(rev.ledger.totalXp, expected - 15);
        }
      }
      if (k === 1) {
        const revFit = settle(led, [['plan:fit', false]], 0);
        assert.equal(revFit.actual, -40);
        assert.equal(revFit.ledger.totalXp, expected - 40);
      }
    }
  }
  assert.equal(count, 48);
  assert.throws(() => settle(emptyLedger(), [['plan:fit', true]], 3), /bad order/);
});

test('standard reconciliation 6400 -> 6475 -> 6490 -> 6505 -> 6490 -> 6505 -> 6520 -> 6535 -> 6495 -> 6535', () => {
  let s = emptyLedger();
  assert.equal(s.totalXp, 6400);
  assert.equal(getLevelFromXp(s.totalXp), 12);
  assert.equal(inLevel(s.totalXp), 400);
  assert.equal(getXpPctFromXp(s.totalXp), 80);
  assert.equal(getRankForLevel(12), 'WAYFINDER');

  const r1 = settle(s, [['focus:slot', true], ['plan:fit', true]], 3);
  s = r1.ledger;
  assert.equal(s.totalXp, 6475);
  assert.equal(r1.ceremony, false);
  assert.equal(r1.firstFit, true);
  assert.equal(r1.fresh, 3);

  const r2 = settle(s, [['task:t1', true]], 0);
  s = r2.ledger;
  assert.equal(s.totalXp, 6490);

  const r3 = settle(s, [['habit:run', true]], 0);
  s = r3.ledger;
  assert.equal(s.totalXp, 6505);
  assert.equal(getLevelFromXp(s.totalXp), 13);
  assert.equal(getRankForLevel(13), 'PATHMAKER');
  assert.equal(r3.ceremony, true);

  const r4 = settle(s, [['habit:run', false]], 0);
  s = r4.ledger;
  assert.equal(s.totalXp, 6490);
  assert.equal(getLevelFromXp(s.totalXp), 12);

  const r5 = settle(s, [['habit:run', true]], 0);
  s = r5.ledger;
  assert.equal(s.totalXp, 6505);
  assert.equal(r5.ceremony, false);
  assert.equal(r5.qualified, false);

  s = settle(s, [['task:t2', true]], 0).ledger;
  assert.equal(s.totalXp, 6520);
  s = settle(s, [['habit:journal', true]], 0).ledger;
  assert.equal(s.totalXp, 6535);
  assert.equal(inLevel(s.totalXp), 35);
  assert.equal(getXpPctFromXp(s.totalXp), 7);

  const r8a = settle(s, [['plan:fit', false]], 0);
  s = r8a.ledger;
  assert.equal(s.totalXp, 6495);
  const r8b = settle(s, [['plan:fit', true]], 3);
  s = r8b.ledger;
  assert.equal(s.totalXp, 6535);
  assert.equal(r8b.ceremony, false);
  assert.equal(r8b.firstFit, false);
});

test('no-plan cap is 6495 and redo-first crossing consumes shown13 without ceremony', () => {
  let noPlan = emptyLedger();
  for (const k of [...NORMAL_KEYS, 'focus:slot'] as const) {
    noPlan = settle(noPlan, [[k, true]], 0).ledger;
  }
  assert.equal(noPlan.totalXp, 6495);
  assert.equal(getLevelFromXp(noPlan.totalXp), 12);
  assert.equal(AWARDS['plan:fit'], 40);

  // t1 -> -t1 -> fit -> run (6490) -> redo t1 (6505, shown13=true, ceremony=false)
  let s = emptyLedger();
  s = settle(s, [['task:t1', true]], 0).ledger;
  s = settle(s, [['task:t1', false]], 0).ledger;
  s = settle(s, [['focus:slot', true], ['plan:fit', true]], 3).ledger;
  s = settle(s, [['habit:run', true]], 0).ledger;
  assert.equal(s.totalXp, 6490);
  assert.equal(s.shown13, false);

  const cross = settle(s, [['task:t1', true]], 0);
  assert.equal(cross.ledger.totalXp, 6505);
  assert.equal(cross.ledger.shown13, true);
  assert.equal(cross.ceremony, false);
  assert.equal(cross.qualified, false);
});
