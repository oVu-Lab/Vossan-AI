import { useCallback, useEffect, useState } from 'react';

/**
 * Subtle, original Web Audio API interface sound synthesizer.
 * - Disabled by default (meridian_ui_sound_enabled !== 'true')
 * - Zero copyrighted samples; pure harmonic/mechanical envelopes
 * - Respects browser autoplay rules and fails silently if audio is unavailable
 */
const STORAGE_KEY = 'meridian_ui_sound_enabled';
const SOUND_EVENT = 'meridian:sound-pref-change';

export type SoundCue =
  | 'confirm'
  | 'toggle'
  | 'complete'
  | 'xp'
  | 'levelUp'
  | 'focusStart'
  | 'focusComplete'
  | 'panelBoot'
  | 'navigate'
  | 'alert'
  | 'burst';

export const SOUND_CUES: readonly SoundCue[] = [
  'confirm',
  'toggle',
  'complete',
  'xp',
  'levelUp',
  'focusStart',
  'focusComplete',
  'panelBoot',
  'navigate',
  'alert',
  'burst',
];

export const SOUND_CUE_LIMITS = {
  maxDurationMs: 120,
  maxGain: 0.08,
} as const;

let sharedCtx: AudioContext | null = null;
let lastCueTime = 0;

export function isSoundEnabled(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: enabled }));
    }
  } catch {
    // ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = 'sine',
  endFreq?: number,
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.02, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playInterfaceSound(cue: SoundCue, force = false): void {
  if (!force && !isSoundEnabled()) return;

  // Throttle repetitive rapid cues (80ms minimum spacing)
  const nowMs = Date.now();
  if (!force && nowMs - lastCueTime < 80) return;
  lastCueTime = nowMs;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (cue) {
      case 'confirm':
        playTone(ctx, 540, 0, 0.065, 0.035, 'triangle', 680);
        break;
      case 'toggle':
        playTone(ctx, 440, 0, 0.055, 0.028, 'sine', 520);
        break;
      case 'complete':
        playTone(ctx, 523.25, 0, 0.09, 0.04, 'triangle');
        playTone(ctx, 783.99, 0.075, 0.14, 0.045, 'sine');
        break;
      case 'xp':
        playTone(ctx, 587.33, 0, 0.08, 0.035, 'sine');
        playTone(ctx, 880, 0.065, 0.16, 0.04, 'triangle');
        break;
      case 'levelUp':
        playTone(ctx, 440, 0, 0.12, 0.045, 'triangle');
        playTone(ctx, 554.37, 0.1, 0.14, 0.045, 'triangle');
        playTone(ctx, 659.25, 0.2, 0.16, 0.05, 'sine');
        playTone(ctx, 880, 0.31, 0.34, 0.055, 'sine');
        break;
      case 'focusStart':
        playTone(ctx, 392, 0, 0.16, 0.04, 'sine', 440);
        playTone(ctx, 587.33, 0.12, 0.22, 0.035, 'sine');
        break;
      case 'focusComplete':
        playTone(ctx, 523.25, 0, 0.15, 0.045, 'sine');
        playTone(ctx, 659.25, 0.13, 0.18, 0.045, 'sine');
        playTone(ctx, 783.99, 0.26, 0.32, 0.05, 'sine');
        break;
      case 'panelBoot':
        playTone(ctx, 520, 0, 0.08, 0.025, 'sine', 680);
        break;
      case 'navigate':
        playTone(ctx, 460, 0, 0.065, 0.025, 'triangle', 560);
        break;
      case 'alert':
        playTone(ctx, 330, 0, 0.1, 0.05, 'triangle', 250);
        break;
      case 'burst':
        playTone(ctx, 660, 0, 0.1, 0.045, 'sine', 990);
        break;
    }
  } catch {
    // Respect browser autoplay policies gracefully
  }
}

export function useSoundSettings() {
  const [enabled, setEnabledState] = useState<boolean>(() => isSoundEnabled());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const ce = e as CustomEvent<boolean>;
      setEnabledState(Boolean(ce.detail));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setEnabledState(e.newValue === 'true');
      }
    };
    window.addEventListener(SOUND_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SOUND_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleSound = useCallback(() => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    setEnabledState(next);
    if (next) {
      playInterfaceSound('confirm', true);
    }
  }, []);

  const updateSound = useCallback((next: boolean) => {
    setSoundEnabled(next);
    setEnabledState(next);
    if (next) {
      playInterfaceSound('confirm', true);
    }
  }, []);

  return { soundEnabled: enabled, toggleSound, setSoundEnabled: updateSound };
}
