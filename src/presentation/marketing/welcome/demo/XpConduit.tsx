import React, { useLayoutEffect, useRef, useState } from 'react';
import { welcomeClock } from '../clock';
import { getLevelFromXp, getRankForLevel } from './engine/ledger';
import { meterFrame } from './engine/meter';

interface MeterProps {
  total: number;
  target: React.RefObject<HTMLDivElement | null>;
  ceremony: boolean;
  reduced: boolean;
}

export const XpConduit: React.FC<MeterProps> = ({ total, target, ceremony, reduced }) => {
  const previous = useRef(total);
  const [bar, setBar] = useState(() => meterFrame(total, total, false, 0));

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = total;
    const start = welcomeClock.now();
    let frame = 0;
    let stop: (() => void) | undefined;
    const tick = (now: number) => {
      const sample = meterFrame(from, total, ceremony, reduced ? Infinity : now - start);
      setBar(sample);
      if (sample.done) stop?.();
      else if (!welcomeClock.isVerifySeeking()) frame = requestAnimationFrame(() => tick(welcomeClock.now()));
    };
    stop = welcomeClock.registerVerifySeekable(tick);
    tick(start);
    return () => { stop?.(); cancelAnimationFrame(frame); };
  }, [total, reduced, ceremony]);

  return (
    <div ref={target} data-vfx-xp-target="true" className="wx-meter" data-peak={bar.peak} data-unlocked={ceremony && bar.level === getLevelFromXp(total)}>
      <span data-testid="demo-level-slab" key={bar.level} title={getRankForLevel(bar.level)}>LV {bar.level}</span>
      <svg width="200" height="12" viewBox="0 -5 200 21" preserveAspectRatio="none" aria-hidden>
        <rect width="200" height="12" fill="var(--wx-seam)" />
        <rect data-testid="demo-xp-trail" width={bar.trail * 2} height="12" fill="var(--wx-ignite)" />
        <rect data-testid="demo-xp-fill" width={bar.fill * 2} height="12" fill={bar.peak ? 'var(--wx-sun)' : 'var(--wx-ice)'} />
        <path d={`M${bar.fill * 2} -4v19`} stroke="var(--wx-ignite-text)" strokeWidth="2" />
        {Array.from({ length: 41 }, (_, i) => (
          <path key={i} d={`M${i * 5} -5v${i % 5 ? 1 : 4}`} stroke="var(--wx-ink-muted)" strokeWidth=".7" />
        ))}
        {Array.from({ length: 20 }, (_, i) => (
          <path key={i} d={`M${i * 10 + 4} 0l-4 12`} stroke="var(--wx-plate-2)" strokeWidth="2"/>
        ))}
      </svg>
      <span key={total}>{total} XP</span>
      <span data-testid="demo-xp-pct">{Math.floor(bar.fill)}%</span>
    </div>
  );
};
