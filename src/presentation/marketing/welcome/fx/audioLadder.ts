import type { WelcomeAudioPort } from '../audioPort';
import type { Tier } from '../juiceTypes';

// A single pluck, a descending response, a fifth, and a resolved major sixth.
export const TONES = {
  1: [392],
  2: [329.63, 293.66],
  3: [523.25, 783.99],
  4: [523.25, 659.25, 880],
} as const;

export function playCue(port: WelcomeAudioPort, tier: Tier, at: number) {
  const pair = port.getContext();
  if (!pair || !port.canPlay(at, tier >= 3 ? 70 : 120)) return;
  try {
    const { ctx, master } = pair;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(1, now);
    TONES[tier].forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const node = ctx.createGain();
      const start = now + index * (tier === 2 ? .035 : .008);
      const stop = start + [.048, .072, .102, .104][tier - 1];
      osc.type = index || tier >= 3 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(frequency, start);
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
