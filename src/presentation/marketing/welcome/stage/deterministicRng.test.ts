import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDeterministicRng, createSeqCounter, seedRng } from './deterministicRng';
import { pack35 } from '../stageBridge';

describe('deterministicRng (§5.3)', () => {
  it('reproduces identical sequences for the same (seq, index) and differs across seeds', () => {
    const a = createDeterministicRng(0, 3);
    const b = createDeterministicRng(0, 3);
    const c = createDeterministicRng(1, 3);
    const seqA = [a.next(), a.next(), a.next(), a.next()];
    const seqB = [b.next(), b.next(), b.next(), b.next()];
    const seqC = [c.next(), c.next(), c.next(), c.next()];
    assert.deepEqual(seqA, seqB);
    assert.notDeepEqual(seqA, seqC);
    for (const v of seqA) assert.ok(v >= 0 && v < 1);
  });

  it('matches exact LCG seed formula and reset() restores counter', () => {
    assert.equal(seedRng(0, 0), (0x564f5353 ^ Math.imul(1, 0x9e3779b1) ^ 1) >>> 0);
    const ctr = createSeqCounter();
    assert.equal(ctr.nextSeq(), 0);
    assert.equal(ctr.nextSeq(), 1);
    ctr.reset();
    assert.equal(ctr.nextSeq(), 0);
  });
});

describe('pack35 (§5.3)', () => {
  it('packs 35 lit cells into [262143, 131071] without 32-bit overflow', () => {
    const allLit = new Array<number>(35).fill(1);
    const packed = pack35(allLit);
    assert.equal(packed[0], 262143);
    assert.equal(packed[1], 131071);
  });

  it('handles boundary indices 0, 17, 18, 30, 31, 32, 33, 34 independently', () => {
    for (const idx of [0, 17, 18, 30, 31, 32, 33, 34]) {
      const cells = new Array<number>(35).fill(0);
      cells[idx] = 2;
      const packed = pack35(cells);
      if (idx < 18) {
        assert.equal(packed[0], 1 << idx);
        assert.equal(packed[1], 0);
      } else {
        assert.equal(packed[0], 0);
        assert.equal(packed[1], 1 << (idx - 18));
      }
    }
  });
});
