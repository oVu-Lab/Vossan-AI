import type { WelcomeAudioPort } from '../audioPort';
import type { Clock, CueSink, Frame, Policy } from '../juiceTypes';

export interface AudioToneSpec {
  readonly freq: number;
  readonly endFreq?: number;
  readonly wave: OscillatorType;
  readonly peak: number;
}

export interface AudioCueSpec {
  readonly kind: 'lock' | 't1' | 'edge' | 'firstFit' | 'levelUp' | 'chargeFull' | 'quietSettled';
  readonly tones: readonly AudioToneSpec[];
  readonly a: number;
  readonly d: number;
  readonly s: number;
  readonly r: number;
  readonly sustain: number;
}

const LEVEL_MILESTONES = new Set(['level', 'pr', 'goal', 'unlock', 'rank']);
const FORM_FREQ = { echo: 783.99, rhythm: 880.0, return: 987.77 } as const;

function scaleForCtx(spec: AudioCueSpec, ctx: Policy['ctx']): AudioCueSpec {
  if (ctx !== 'daily') return spec;
  return { ...spec, tones: spec.tones.map((t) => ({ ...t, peak: Number((t.peak * 0.65).toFixed(5)) })) };
}

export function selectAudioCue(frame: Readonly<Frame>, policy: Readonly<Policy>): AudioCueSpec | null {
  if (!policy.sound || policy.paused || !policy.alive || policy.ctx === 'read') return null;

  if (policy.ctx === 'quiet') {
    if (policy.phase === 'settled' && policy.allowCompletionSound && frame.tier === 3) {
      return { kind: 'quietSettled', tones: [{ freq: 523.25, wave: 'sine', peak: 0.021 }], a: 6, d: 18, s: 14, r: 64, sustain: 0.3 };
    }
    return null;
  }

  let spec: AudioCueSpec | null = null;
  if (frame.tier === 4) {
    if (frame.charge >= 1) {
      spec = { kind: 'chargeFull', tones: [{ freq: 329.63, endFreq: 659.25, wave: 'sine', peak: 0.026 }], a: 4, d: 14, s: 16, r: 54, sustain: 0.33 };
    }
  } else if (frame.tier === 3) {
    if (LEVEL_MILESTONES.has(frame.milestone)) {
      spec = {
        kind: 'levelUp',
        tones: [{ freq: 1046.5, wave: 'sine', peak: 0.034 }, { freq: 1318.51, wave: 'sine', peak: 0.019 }],
        a: 3, d: 20, s: 22, r: 65, sustain: 0.34,
      };
    } else if (frame.milestone === 'profile' || frame.milestone === 'session') {
      spec = { kind: 't1', tones: [{ freq: 392.0, wave: 'triangle', peak: 0.032 }], a: 3, d: 14, s: 10, r: 41, sustain: 0.36 };
    } else if (frame.milestone === 'none' && frame.weave.firstFit && frame.weave.form !== 'none') {
      spec = {
        kind: 'firstFit',
        tones: [{ freq: 392.0, wave: 'sine', peak: 0.016 }, { freq: FORM_FREQ[frame.weave.form], wave: 'sine', peak: 0.032 }],
        a: 3, d: 17, s: 18, r: 52, sustain: 0.35,
      };
    }
  } else if (frame.tier === 2) {
    if (frame.weave.fresh === 0) return null;
    const freq = frame.weave.fresh & 4 ? 659.25 : frame.weave.fresh & 2 ? 587.33 : 493.88;
    spec = { kind: 'edge', tones: [{ freq, wave: 'sine', peak: 0.034 }], a: 3, d: 14, s: 14, r: 43, sustain: 0.38 };
  } else if (frame.tier === 1) {
    spec = { kind: 't1', tones: [{ freq: 392.0, wave: 'triangle', peak: 0.032 }], a: 3, d: 14, s: 10, r: 41, sustain: 0.36 };
  }
  return spec ? scaleForCtx(spec, policy.ctx) : null;
}

function playSpec(port: WelcomeAudioPort, spec: AudioCueSpec, atMs: number, minGapMs: number): boolean {
  const pair = port.getContext();
  if (!pair || !port.canPlay(atMs, minGapMs)) return false;
  try {
    const { ctx, master } = pair;
    const t0 = ctx.currentTime;
    const ta = t0 + spec.a / 1000;
    const td = ta + spec.d / 1000;
    const ts = td + spec.s / 1000;
    const tr = ts + spec.r / 1000;
    master.gain.cancelScheduledValues(t0);
    master.gain.setValueAtTime(1, t0);
    for (const tone of spec.tones.slice(0, 2)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.wave;
      osc.frequency.setValueAtTime(tone.freq, t0);
      if (tone.endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(tone.endFreq, tr);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(tone.peak, ta);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, tone.peak * spec.sustain), td);
      gain.gain.setValueAtTime(Math.max(0.0001, tone.peak * spec.sustain), ts);
      gain.gain.exponentialRampToValueAtTime(0.0001, tr);
      osc.connect(gain);
      gain.connect(master);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      osc.start(t0);
      osc.stop(tr + 0.002);
    }
    port.markPlayed(atMs);
    return true;
  } catch { return false; /* audio never rolls back commit */ }
}

export function createWelcomeAudioLadder(port: WelcomeAudioPort, clock: Clock): CueSink {
  let lastLockMs = -Infinity;
  return {
    arm: (e) => port.arm(e),
    tap: (atMs) => port.tap(atMs),
    mute: () => port.mute(),
    dispose: () => port.dispose(),
    lock(atMs) {
      const now = Number.isFinite(atMs) ? atMs : clock.now();
      if (now - lastLockMs < 350) return;
      if (playSpec(port, { kind: 'lock', tones: [{ freq: 1046.5, wave: 'sine', peak: 0.009 }], a: 2, d: 4, s: 0, r: 12, sustain: 0.3 }, now, 120)) {
        lastLockMs = now;
      }
    },
    hit(frame, policy) {
      const spec = selectAudioCue(frame, policy);
      if (!spec) return;
      const now = Number.isFinite(frame.at) ? frame.at : clock.now();
      playSpec(port, spec, now, policy.ctx === 'daily' ? 180 : 120);
    },
  };
}
