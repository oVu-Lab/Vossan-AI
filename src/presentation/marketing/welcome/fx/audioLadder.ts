import type { WelcomeAudioPort } from '../audioPort';
import type { Tier } from '../juiceTypes';

// Negative feedback is independent of impact strength.
export const TONES = {
  1: [392],
  2: [440, 587.33],
  blocked: [329.63, 246.94],
  3: [523.25, 783.99],
  4: [523.25, 659.25, 783.99, 880],
} as const;

export function playCue(port: WelcomeAudioPort, tier: Tier, at: number, blocked = false) {
  const pair = port.getContext();
  if (!pair || !port.canPlay(at, tier >= 3 ? 70 : 120)) return;
  try {
    const { ctx, master } = pair;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(1, now);
    TONES[blocked ? 'blocked' : tier].forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const node = ctx.createGain();
      const start = now + index * (blocked ? .042 : tier === 2 ? .052 : .012);
      const stop = start + (blocked ? .055 : [.072, .094, .18, .28][tier - 1]);
      osc.type = index || tier >= 3 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(frequency, start);
      if (tier === 3 && !blocked) osc.frequency.exponentialRampToValueAtTime(index ? 1250 : 82, stop);
      node.gain.setValueAtTime(.0001, start);
      node.gain.exponentialRampToValueAtTime(.03 / (index + 1), start + .004);
      node.gain.exponentialRampToValueAtTime(.0001, stop);
      osc.connect(node);
      node.connect(master);
      osc.onended = () => { osc.disconnect(); node.disconnect(); };
      osc.start(start);
      osc.stop(stop);
    });
    port.markPlayed(at);
  } catch { /* The visual decision survives a missing audio device. */ }
}
