/**
 * Deterministic LCG PRNG for WebGL2 instance pools (§5.3 L1068).
 * Never resamples per frame; reset restores sequence counter to zero.
 */

export function seedRng(seq: number, index: number): number {
  return (0x564f5353 ^ Math.imul(seq + 1, 0x9e3779b1) ^ (index + 1)) >>> 0;
}

export function nextRng(state: number): [number, number] {
  const s = (Math.imul(1664525, state >>> 0) + 1013904223) >>> 0;
  return [s, s / 4294967296];
}

export interface DeterministicRng {
  next(): number;
  range(lo: number, hi: number): number;
  getState(): number;
}

export function createDeterministicRng(seq: number, index: number): DeterministicRng {
  let state = seedRng(seq, index);
  const next = (): number => {
    const [nextState, value] = nextRng(state);
    state = nextState;
    return value;
  };
  return {
    next,
    range: (lo: number, hi: number) => lo + (hi - lo) * next(),
    getState: () => state,
  };
}

export interface SeqCounter {
  nextSeq(): number;
  current(): number;
  reset(): void;
}

export function createSeqCounter(): SeqCounter {
  let value = 0;
  return {
    nextSeq: () => value++,
    current: () => value,
    reset: () => {
      value = 0;
    },
  };
}
