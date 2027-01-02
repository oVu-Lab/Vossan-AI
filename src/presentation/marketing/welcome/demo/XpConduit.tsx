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
      <div className="wx-rank" key={bar.level}>
        <svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true" fill="currentColor">
          <path d="M24 2 36 18 24 13 12 18Z" />
          <path d="M2 17 24 26 46 17 41 27 24 34 7 27Z" />
          <path d="M9 32 24 38 39 32 24 46Z" opacity={bar.level > 12 ? 1 : .42} />
        </svg>
        <span data-testid="demo-level-slab">LV {bar.level}</span>
        <small>{getRankForLevel(bar.level)}</small>
      </div>
      <div className="wx-balance">
        <span>{total} XP</span>
        <span data-testid="demo-xp-pct">{Math.floor(bar.fill)}%</span>
        <svg viewBox="0 0 200 6" preserveAspectRatio="none" aria-hidden="true">
          <rect width="200" height="6" fill="var(--wx-seam)" />
          <rect data-testid="demo-xp-trail" width={bar.trail * 2} height="6" fill="var(--wx-cobalt)" />
          <rect data-testid="demo-xp-fill" width={bar.fill * 2} height="6" fill="currentColor" />
        </svg>
      </div>
    </div>
  );
};
