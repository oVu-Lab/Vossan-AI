/**
 * Shared pure ABI types for Welcome v5.0 R3 feedback, timing, and receipts.
 * Zero React, routing, reducer, or OGL imports.
 */

export type Tier = 1 | 2 | 3 | 4;
export type Context = 'showcase' | 'daily' | 'quiet' | 'read';
export type Tone = 'cobalt' | 'ice' | 'ignite' | 'emerald' | 'gold';
export type Level = 'minimal' | 'standard' | 'max';
export type Phase = 'idle' | 'armed' | 'running' | 'settled';
export type Heat = 'idle' | 'pulse' | 'link' | 'fit';
export type Form = 'none' | 'echo' | 'rhythm' | 'return';
export type Axes = readonly [number, number, number, number];
export type LinkMask = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Weave = Readonly<{
  edges: LinkMask;
  fresh: LinkMask;
  reserved: boolean;
  axes: Axes;
  form: Form;
  firstFit: boolean;
}>;

/** Viewport CSS pixel coordinate, top-left origin. */
export type Pt = readonly [number, number];

export type Proof = 'demo' | 'local' | 'confirmed';

export type Milestone =
  | 'none'
  | 'level'
  | 'pr'
  | 'goal'
  | 'unlock'
  | 'session'
  | 'profile'
  | 'rank';

export interface Receipt {
  readonly scope: string;
  readonly tx: string;
  readonly item: string;
  readonly source: string;
  readonly at: number;
  readonly proof: Proof;
  readonly before: number;
  readonly after: number;
  readonly qualified: boolean;
  readonly weave: Weave;
  readonly milestone: Milestone;
  readonly tone: Tone;
  readonly origin: Pt;
}

export interface Policy {
  ctx: Context;
  phase: Phase;
  requested: Level;
  effective: Level;
  paused: boolean;
  reduced: boolean;
  sound: boolean;
  alive: boolean;
  allowCompletionSound: boolean;
  allowHaptic: boolean;
}

export interface Frame {
  at: number;
  heat: Heat;
  weave: Weave;
  tier: Tier;
  delta: number;
  milestone: Milestone;
  origin: Pt;
  target: Pt;
  tone: Tone;
  charge: number;
  label: string;
}

export interface Clock {
  now(): number;
  schedule(at: number, fn: () => void): () => void;
  registerVerifySeekable(fn: (tMs: number) => void): () => void;
}

export interface CueSink {
  arm(e: Event): void;
  hit(frame: Readonly<Frame>, policy: Readonly<Policy>): void;
  lock(atMs: number): void;
  tap(atMs: number): void;
  mute(): void;
  dispose(): void;
}

export interface Juice {
  input(k: 'hover' | 'down' | 'cancel' | 'release', id: string, p: Pt, at: number): void;
  charge(id: string, value: number, at: number): void;
  commit(r: Readonly<Receipt>): Readonly<Frame> | null;
  setPolicy(p: Readonly<Policy>): void;
  reset(scope: string): void;
  dispose(): void;
}

export type Ports = {
  clock: Clock;
  sound: CueSink;
  resolve: (src: Pt) => Pt | null;
  draw: (f: Readonly<Frame>) => void;
  report: (text: string) => void;
  clear: () => void;
};

export const EMPTY_WEAVE: Weave = Object.freeze({
  edges: 0,
  fresh: 0,
  reserved: false,
  axes: Object.freeze([0, 0, 0, 0]) as Axes,
  form: 'none',
  firstFit: false,
});
