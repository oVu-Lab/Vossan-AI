import type { WelcomeAudioPort } from '../audioPort';
import type { Tier } from '../juiceTypes';

// Negative feedback is independent of impact strength.
export const TONES = {
  1: [392],
  2: [440, 587.33],
  blocked: [329.63, 246.94],
  3: [523.25, 783.99],
  4: [196, 392, 587.33, 987.77],
} as const;

export function playCue(port: WelcomeAudioPort, tier: Tier, at: number, blocked = false) {
  const pair = port.getContext();
  if (!pair || (tier !== 4 && !blocked && !port.canPlay(at, tier >= 3 ? 70 : 100))) return;
  try {
    const { ctx, master } = pair;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(1, now);
    const voices: OscillatorNode[] = [];
    TONES[blocked ? 'blocked' : tier].forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const node = ctx.createGain();
      const delay = tier === 4 && !blocked ? [0, .41, .58, .58][index]
        : index * (blocked ? .042 : tier === 2 ? .052 : .012);
      const start = now + delay;
      const stop = start + (blocked ? .055 : [.045, .11, .18, .46][tier - 1]);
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
      voices.push(osc);
    });
    port.markPlayed(at);
    return () => {
      for (const voice of voices) voice.stop(ctx.currentTime);
    };
  } catch { /* The visual decision survives a missing audio device. */ }
}
