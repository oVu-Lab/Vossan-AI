import { isSoundEnabled } from '../../design-system/sound';

export interface WelcomeAudioPort {
  arm(e: Event): void;
  tap(atMs: number): void;
  markExternalCue(atMs: number): void;
  getContext(): { ctx: AudioContext; master: GainNode } | null;
  canPlay(atMs: number, minGapMs: number): boolean;
  markPlayed(atMs: number): void;
  mute(): void;
  dispose(): void;
}
export function createWelcomeAudioPort(): WelcomeAudioPort {
  let ctx: AudioContext | null = null, master: GainNode | null = null, lastCueMs = -Infinity;
  const mark = (atMs: number) => { lastCueMs = atMs; };
  const setMaster = (v: number, ramp = 0) => {
    if (!ctx || !master) return;
    const t = ctx.currentTime, m = master.gain;
    m.cancelScheduledValues(t);
    if (ramp) m.linearRampToValueAtTime(v, t + ramp); else m.setValueAtTime(v, t);
  };
  return {
    arm(e) {
      if (!e.isTrusted || !isSoundEnabled() || typeof window === 'undefined') return;
      try {
        const C = window.AudioContext || (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) return;
        if (!ctx || ctx.state === 'closed') { ctx = new C(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination); }
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      } catch { /* silent */ }
    },
    tap(atMs) {
      if (!ctx || !master || ctx.state !== 'running' || !isSoundEnabled() || atMs - lastCueMs < 180) return;
      try {
        const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), gn = g.gain;
        o.frequency.setValueAtTime(740, t); gn.setValueAtTime(1e-4, t);
        for (const [v, dt] of [[0.012, 0.002], [0.0036, 0.008], [0.0036, 0.012], [1e-4, 0.026]]) gn.exponentialRampToValueAtTime(v, t + dt);
        setMaster(1); o.connect(g); g.connect(master); o.onended = () => { o.disconnect(); g.disconnect(); };
        o.start(t); o.stop(t + 0.027); lastCueMs = atMs;
      } catch { /* silent */ }
    },
    markExternalCue: mark, markPlayed: mark, mute: () => setMaster(0, 0.008),
    getContext: () => (ctx && master && ctx.state === 'running' ? { ctx, master } : null),
    canPlay: (atMs, minGapMs) => atMs - lastCueMs >= minGapMs,
    dispose() { if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {}); ctx = master = null; lastCueMs = -Infinity; },
  };
}
export const welcomeAudioPort: WelcomeAudioPort = createWelcomeAudioPort();
