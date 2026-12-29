import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_WEAVE, type Frame, type Policy, type Receipt } from '../juiceTypes';
import { createJuice, selectCandidate } from './comboEngine';

function basePolicy(patch: Partial<Policy> = {}): Policy {
  return {
    ctx: 'showcase', phase: 'idle', requested: 'standard', effective: 'standard',
    paused: false, reduced: false, sound: true, alive: true,
    allowCompletionSound: false, allowHaptic: true, ...patch,
  };
}

function makeReceipt(patch: Partial<Receipt> = {}): Receipt {
  return {
    scope: 'demo:1', tx: 'tx-1', item: 't1', source: 'demo', at: 1000, proof: 'demo',
    before: 6400, after: 6415, qualified: true, weave: EMPTY_WEAVE, milestone: 'none',
    tone: 'cobalt', origin: [100, 100], ...patch,
  };
}

function createFakePorts() {
  let nowMs = 0;
  const scheduled: Array<{ at: number; fn: () => void; cancelled: boolean }> = [];
  const frames: Frame[] = [];
  const sounds: Frame[] = [];
  const reports: string[] = [];
  let clears = 0;
  let disposed = false;
  return {
    frames, sounds, reports,
    get clears() { return clears; },
    get disposed() { return disposed; },
    advance(ms: number) {
      nowMs = ms;
      for (const s of scheduled) {
        if (!s.cancelled && s.at <= nowMs) { s.cancelled = true; s.fn(); }
      }
    },
    ports: {
      clock: {
        now: () => nowMs,
        schedule: (at: number, fn: () => void) => {
          const entry = { at, fn, cancelled: false };
          scheduled.push(entry);
          return () => { entry.cancelled = true; };
        },
        registerVerifySeekable: () => () => {},
      },
      sound: {
        arm() {}, hit(f: Readonly<Frame>) { sounds.push({ ...f }); }, lock() {}, tap() {},
        mute() {}, dispose() { disposed = true; },
      },
      resolve: (p: readonly [number, number]) => [p[0] + 10, p[1] + 20] as const,
      draw: (f: Readonly<Frame>) => { frames.push({ ...f }); },
      report: (text: string) => { reports.push(text); },
      clear: () => { clears += 1; },
    },
  };
}

test('selectCandidate follows exact §2.1 priority', () => {
  assert.equal(selectCandidate(makeReceipt({ after: 6390 })), null);
  assert.equal(selectCandidate(makeReceipt({ qualified: false })), null);
  assert.deepEqual(selectCandidate(makeReceipt({ milestone: 'level' })), [3, 'fit']);
  assert.deepEqual(selectCandidate(makeReceipt({ weave: { ...EMPTY_WEAVE, firstFit: true, form: 'echo' } })), [3, 'fit']);
  assert.deepEqual(selectCandidate(makeReceipt({ weave: { ...EMPTY_WEAVE, edges: 1, fresh: 1 } })), [2, 'link']);
  assert.deepEqual(selectCandidate(makeReceipt()), [1, 'pulse']);
});

test('createJuice enforces (scope, tx) idempotency and preserves 1800ms cooldown across reset', () => {
  const fp = createFakePorts();
  const j = createJuice(fp.ports, basePolicy());

  j.input('down', 'chip', [0, 0], 100);
  assert.equal(fp.frames.length, 0);

  const r1 = makeReceipt({ tx: 'fit-1', at: 2000, weave: { ...EMPTY_WEAVE, firstFit: true, form: 'echo' }, after: 6475 });
  assert.ok(j.commit(r1));
  assert.equal(j.commit(r1), null, 'duplicate tx suppressed');
  assert.equal(j.commit(makeReceipt({ scope: 'other', tx: 'fit-2', at: 5000 })), null);

  j.reset('demo:2');
  assert.equal(fp.clears, 1);
  // T3 within 1800ms of 2000ms must remain blocked even after reset(scope)
  const blocked = j.commit(makeReceipt({ scope: 'demo:2', tx: 'fit-3', at: 3000, milestone: 'level' }));
  assert.equal(blocked, null);
  const allowed = j.commit(makeReceipt({ scope: 'demo:2', tx: 'fit-4', at: 3800, milestone: 'level' }));
  assert.ok(allowed);
  assert.equal(fp.frames.length, 2);
});

test('context caps (read, quiet, daily, showcase wave rate) and report coalescing', () => {
  const fp = createFakePorts();
  const j = createJuice(fp.ports, basePolicy({ ctx: 'read' }));
  const rSuppressed = makeReceipt({ tx: 'r-sup', at: 1000 });
  assert.equal(j.commit(rSuppressed), null);
  j.setPolicy(basePolicy({ ctx: 'showcase' }));
  assert.equal(j.commit(rSuppressed), null, 'suppressed tx must never replay');

  j.commit(makeReceipt({ tx: 'w1', at: 1000 }));
  assert.equal(j.commit(makeReceipt({ tx: 'w2', at: 1200 })), null, 'showcase wave <358ms blocked');
  assert.ok(j.commit(makeReceipt({ tx: 'w3', at: 1400 })));
  assert.equal(j.commit(makeReceipt({ tx: 'w4', at: 1800 })), null, 'max 2 pulses per 1000ms');

  j.setPolicy(basePolicy({ ctx: 'quiet', phase: 'running' }));
  assert.equal(j.commit(makeReceipt({ tx: 'q1', at: 3000, milestone: 'session' })), null);
  j.setPolicy(basePolicy({ ctx: 'quiet', phase: 'settled' }));
  assert.ok(j.commit(makeReceipt({ tx: 'q2', at: 3100, milestone: 'session' })));

  j.reset('daily:1');
  j.setPolicy(basePolicy({ ctx: 'daily', phase: 'idle' }));
  assert.ok(j.commit(makeReceipt({ scope: 'daily:1', tx: 'd1', at: 10_000, milestone: 'goal' })));
  assert.equal(j.commit(makeReceipt({ scope: 'daily:1', tx: 'd2', at: 20_000, milestone: 'goal' })), null);
  assert.ok(j.commit(makeReceipt({ scope: 'daily:1', tx: 'd3', at: 41_000, milestone: 'goal' })));
  assert.equal(j.commit(makeReceipt({ scope: 'daily:1', tx: 'd4', at: 90_000, milestone: 'goal' })), null, 'max 2 per 10min');
  assert.equal(j.commit(makeReceipt({ scope: 'daily:1', tx: 'dt2-1', at: 91_000, weave: { ...EMPTY_WEAVE, edges: 1, fresh: 1 } }))?.tier, 2);
  assert.equal(j.commit(makeReceipt({ scope: 'daily:1', tx: 'dt2-2', at: 91_500, weave: { ...EMPTY_WEAVE, edges: 2, fresh: 2 } })), null);

  // T4 charge triggers once on crossing 1 in showcase only
  j.setPolicy(basePolicy({ ctx: 'showcase' }));
  j.charge('launch', 0.5, 100);
  const before = fp.frames.length;
  j.charge('launch', 1, 200);
  j.charge('launch', 1, 250);
  assert.equal(fp.frames.length, before + 1);

  // 600ms polite coalesce prefers level-up label
  j.reset('demo:3');
  j.commit(makeReceipt({ scope: 'demo:3', tx: 'c1', at: 2000 }));
  j.commit(makeReceipt({ scope: 'demo:3', tx: 'c2', at: 2200, milestone: 'level' }));
  fp.advance(2700);
  assert.equal(fp.reports[fp.reports.length - 1], 'Level up');
  j.dispose();
  assert.equal(fp.disposed, true);
});
