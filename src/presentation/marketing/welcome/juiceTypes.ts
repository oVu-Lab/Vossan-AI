// Public boundary between the initial route, lazy FX and stage.
export type Tier = 1 | 2 | 3 | 4;
export type Tone = 'cobalt' | 'ice' | 'ignite' | 'emerald' | 'gold';

export interface Clock {
  now(): number;
  schedule(at: number, fn: () => void): () => void;
  registerVerifySeekable(fn: (tMs: number) => void): () => void;
}
