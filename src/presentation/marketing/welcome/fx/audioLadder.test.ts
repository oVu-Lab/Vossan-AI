import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_WEAVE, type Frame, type Policy } from '../juiceTypes';
import { createWelcomeAudioPort } from '../audioPort';
import { createWelcomeAudioLadder, selectAudioCue } from './audioLadder';

const makePolicy = (patch: Partial<Policy> = {}): Policy => ({
  ctx: 'showcase', phase: 'idle', requested: 'standard', effective: 'standard',
  paused: false, reduced: false, sound: true, alive: true,
  allowCompletionSound: false, allowHaptic: true, ...patch,
});

const makeFrame = (patch: Partial<Frame> = {}): Frame => ({
  at: 1000, heat: 'pulse', weave: EMPTY_WEAVE, tier: 1, delta: 15,
  milestone: 'none', origin: [0, 0], target: [0, 0], tone: 'cobalt', charge: 0, label: '+15 XP', ...patch,
});

function assertCueLimits(cue: NonNullable<ReturnType<typeof selectAudioCue>>) {
  assert.ok(cue.tones.length >= 1 && cue.tones.length <= 2);
  const peakSum = cue.tones.reduce((s, t) => s + t.peak, 0);
  assert.ok(peakSum <= 0.06, `peak sum ${peakSum} exceeds 0.06`);
  assert.ok(cue.a + cue.d + cue.s + cue.r <= 120, 'duration exceeds 120ms');
}

test('selectAudioCue implements exact §2.3 frequencies, priorities, and invariants', () => {
  assert.equal(selectAudioCue(makeFrame(), makePolicy({ sound: false })), null);
  assert.equal(selectAudioCue(makeFrame(), makePolicy({ paused: true })), null);
  assert.equal(selectAudioCue(makeFrame(), makePolicy({ alive: false })), null);
  assert.equal(selectAudioCue(makeFrame(), makePolicy({ ctx: 'read' })), null);

  assert.equal(selectAudioCue(makeFrame({ tier: 3 }), makePolicy({ ctx: 'quiet', phase: 'running', allowCompletionSound: true })), null);
  const qCue = selectAudioCue(makeFrame({ tier: 3 }), makePolicy({ ctx: 'quiet', phase: 'settled', allowCompletionSound: true }))!;
  assert.equal(qCue.tones[0].freq, 523.25);
  assertCueLimits(qCue);

  const t1 = selectAudioCue(makeFrame({ tier: 1 }), makePolicy())!;
  assert.equal(t1.tones[0].freq, 392.0);
  assert.equal(t1.tones[0].wave, 'triangle');
  assertCueLimits(t1);

  const dailyT1 = selectAudioCue(makeFrame({ tier: 1 }), makePolicy({ ctx: 'daily' }))!;
  assert.equal(dailyT1.tones[0].peak, Number((0.032 * 0.65).toFixed(5)));

  assert.equal(selectAudioCue(makeFrame({ tier: 2, weave: { ...EMPTY_WEAVE, fresh: 0 } }), makePolicy()), null);
  assert.equal(selectAudioCue(makeFrame({ tier: 2, weave: { ...EMPTY_WEAVE, fresh: 5 } }), makePolicy())!.tones[0].freq, 659.25);
  assert.equal(selectAudioCue(makeFrame({ tier: 2, weave: { ...EMPTY_WEAVE, fresh: 3 } }), makePolicy())!.tones[0].freq, 587.33);
  assert.equal(selectAudioCue(makeFrame({ tier: 2, weave: { ...EMPTY_WEAVE, fresh: 1 } }), makePolicy())!.tones[0].freq, 493.88);

  const fitEcho = selectAudioCue(makeFrame({ tier: 3, weave: { ...EMPTY_WEAVE, firstFit: true, form: 'echo' } }), makePolicy())!;
  assert.deepEqual(fitEcho.tones.map((t) => t.freq), [392.0, 783.99]);
  assertCueLimits(fitEcho);
  assert.equal(selectAudioCue(makeFrame({ tier: 3, weave: { ...EMPTY_WEAVE, firstFit: true, form: 'rhythm' } }), makePolicy())!.tones[1].freq, 880.0);
  assert.equal(selectAudioCue(makeFrame({ tier: 3, weave: { ...EMPTY_WEAVE, firstFit: true, form: 'return' } }), makePolicy())!.tones[1].freq, 987.77);

  const lvl = selectAudioCue(makeFrame({ tier: 3, milestone: 'level', weave: { ...EMPTY_WEAVE, firstFit: true, form: 'echo' } }), makePolicy())!;
  assert.deepEqual(lvl.tones.map((t) => t.freq), [1046.5, 1318.51]);
  assertCueLimits(lvl);

  assert.equal(selectAudioCue(makeFrame({ tier: 3, milestone: 'session' }), makePolicy())!.tones[0].freq, 392.0);
  assert.equal(selectAudioCue(makeFrame({ tier: 4, charge: 0.9 }), makePolicy()), null);
  const full = selectAudioCue(makeFrame({ tier: 4, charge: 1 }), makePolicy())!;
  assert.equal(full.tones[0].freq, 329.63);
  assert.equal(full.tones[0].endFreq, 659.25);
  assertCueLimits(full);
});

test('audioPort and audioLadder enforce suspended non-backfill and cooldown throttles', () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  let started = 0;
  let state: AudioContextState = 'suspended';
  const fakeParam = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  class FakeAudioContext {
    state: AudioContextState = state;
    currentTime = 0;
    destination = {};
    createGain() { return { gain: fakeParam(), connect() {}, disconnect() {} }; }
    createOscillator() {
      return { type: 'sine', frequency: fakeParam(), connect() {}, disconnect() {}, onended: null, start() { started += 1; }, stop() {} };
    }
    resume() { return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  const storage = new Map<string, string>([['meridian_ui_sound_enabled', 'true']]);
  (globalThis as { window?: unknown }).window = {
    AudioContext: FakeAudioContext,
    localStorage: { getItem: (k: string) => storage.get(k) ?? null },
  };
  try {
    const port = createWelcomeAudioPort();
    const ladder = createWelcomeAudioLadder(port, { now: () => 0, schedule: () => () => {}, registerVerifySeekable: () => () => {} });
    ladder.arm({ isTrusted: false } as Event);
    assert.equal(port.getContext(), null);
    ladder.arm({ isTrusted: true } as Event);
    ladder.tap(100);
    assert.equal(started, 0, 'suspended AudioContext must never queue/backfill tap');

    port.dispose();
    state = 'running';
    ladder.arm({ isTrusted: true } as Event);
    ladder.tap(200);
    ladder.tap(300);
    assert.equal(started, 1, 'tap throttled at 180ms');

    ladder.lock(250);
    assert.equal(started, 1, 'lock respects 120ms shared cue gap after tap');
    ladder.lock(400);
    assert.equal(started, 2, 'lock plays once shared 120ms gap elapses');
    ladder.lock(600);
    assert.equal(started, 2, 'lock respects 350ms lock cooldown');
    ladder.lock(800);
    assert.equal(started, 3);
    ladder.mute();
    ladder.dispose();
  } finally {
    (globalThis as { window?: unknown }).window = prevWin;
  }
});
