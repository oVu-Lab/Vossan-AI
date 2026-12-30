import React from 'react';
import { getLevelFromXp, getRankForLevel, getXpPctFromXp } from './engine/ledger';

export const XpConduit: React.FC<{ total: number; target: React.RefObject<HTMLDivElement | null> }> = ({ total, target }) => {
  const level = getLevelFromXp(total);
  const pct = getXpPctFromXp(total);
  return (
    <div ref={target} data-vfx-xp-target="true" className="flex min-w-0 items-center gap-2 sm:gap-3 whitespace-nowrap font-mono text-xs font-bold tabular-nums">
      <span data-testid="demo-level-slab" className="text-[var(--obs-ink)]">
        LV {level} · {getRankForLevel(level)}
      </span>
      <svg className="min-w-0 shrink" width="128" height="6" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
        <rect data-testid="demo-xp-trail" width="100" height="6" fill="var(--wx-seam)" />
        <rect data-testid="demo-xp-fill" width={pct} height="6" fill="var(--wx-ignite-text)" />
      </svg>
      <span className="text-[var(--obs-ink)]">{total} XP</span>
      <span data-testid="demo-xp-pct" className="text-[var(--obs-ink-muted)]">{pct}%</span>
    </div>
  );
};
