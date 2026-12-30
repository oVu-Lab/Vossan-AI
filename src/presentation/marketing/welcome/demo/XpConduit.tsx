import React from 'react';
import { getLevelFromXp, getRankForLevel, getXpPctFromXp } from './engine/ledger';

export const XpConduit: React.FC<{ total: number; target: React.RefObject<HTMLDivElement | null> }> = ({ total, target }) => {
  const level = getLevelFromXp(total);
  const pct = getXpPctFromXp(total);
  return (
    <div ref={target} data-vfx-xp-target="true" className="wx-meter">
      <span data-testid="demo-level-slab" title={getRankForLevel(level)}>LV {level}</span>
      <svg width="200" height="12" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden>
        <rect data-testid="demo-xp-trail" width="200" height="12" fill="var(--wx-seam)" />
        <rect data-testid="demo-xp-fill" width={pct * 2} height="12" fill="var(--wx-ice)" />
        {Array.from({ length: 20 }, (_, i) => (
          <path key={i} d={`M${i * 10 + 4} 0l-4 12`} stroke="var(--wx-plate-2)" strokeWidth="2"/>
        ))}
      </svg>
      <span key={total}>{total} XP</span>
      <span data-testid="demo-xp-pct">{pct}%</span>
    </div>
  );
};
