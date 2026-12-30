import assert from 'node:assert/strict';
import test from 'node:test';
import { createWelcomeAudioPort } from '../audioPort';
import { playCue, TONES } from './audioLadder';

test('four cues distinguish a tap, mismatch, resonance and a wider level chord', () => {
  assert.deepEqual(Object.values(TONES).map(chord => chord.length), [1, 2, 2, 3]);
  assert.ok(TONES[2][0] > TONES[2][1]);
  assert.ok(TONES[3][0] < TONES[3][1]);
  assert.ok(TONES[4][2] > TONES[3][1]);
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
    port.arm({ isTrusted: false } as Event);
    assert.equal(port.getContext(), null);
    port.arm({ isTrusted: true } as Event);
    port.tap(100);
    assert.equal(started, 0, 'suspended AudioContext must never queue/backfill tap');

    port.dispose();
    state = 'running';
    port.arm({ isTrusted: true } as Event);
    port.tap(200);
    port.tap(300);
    assert.equal(started, 1, 'tap throttled at 180ms');

    playCue(port, 1, 250);
    assert.equal(started, 1, 'shared cooldown after tap');
    playCue(port, 2, 400);
    assert.equal(started, 3);
    playCue(port, 3, 500);
    assert.equal(started, 5);
    playCue(port, 4, 600);
    assert.equal(started, 8);
    port.mute();
    port.dispose();
    playCue(port, 4, 900);
    assert.equal(started, 8, 'a disposed port cannot play cues');
  } finally {
    (globalThis as { window?: unknown }).window = prevWin;
  }
});
