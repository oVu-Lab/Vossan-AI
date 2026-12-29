import React from 'react';
import { getRankForLevel } from './engine/demoEngine';

interface XpConduitProps {
  level: number;
  xpPct: number;
  trailPct: number;
  wrapping: boolean;
  reducedMotion: boolean;
  xpTargetRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Recessed optical XP conduit + level blade (500 XP per level).
 * Preserves data-vfx-xp-target="true" and exact percentage readout.
 */
export const XpConduit: React.FC<XpConduitProps> = ({
  level,
  xpPct,
  trailPct,
  wrapping,
  reducedMotion,
  xpTargetRef,
}) => {
  const formattedPct = Number.isInteger(xpPct) ? String(xpPct) : xpPct.toFixed(1);
  return (
    <div className="obs-stack-group flex flex-wrap items-center min-w-0">
      <span
        data-testid="demo-level-slab"
        className="obs-index-blade font-mono text-xs font-bold uppercase tracking-[0.14em]"
      >
        <span className="obs-index-code">LV {level}</span>
        <span aria-hidden="true" className="opacity-40">·</span>
        <span>{getRankForLevel(level)}</span>
      </span>

      <div
        ref={xpTargetRef}
        data-vfx-xp-target="true"
        className="obs-stack-tight flex items-center min-w-[200px] sm:min-w-[250px]"
      >
        <div className="obs-xp-conduit relative h-2.5 w-36 sm:w-48 overflow-hidden border border-[var(--wx-ink,currentColor)]">
          <div
            data-testid="demo-xp-trail"
            className="obs-xp-trail absolute inset-y-0 left-0"
            style={{
              width: `${trailPct}%`,
              transition: wrapping || reducedMotion ? 'none' : 'width 160ms ease-out',
            }}
          />
          <div
            data-testid="demo-xp-fill"
            className="absolute inset-y-0 left-0"
            style={{
              width: `${xpPct}%`,
              background: 'var(--wx-cobalt, #2D5BFF)',
              transition: wrapping || reducedMotion ? 'none' : 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 inset-y-0 w-[2px] bg-[var(--wx-ink,#12143F)]"
            />
          </div>
          <span aria-hidden="true" className="obs-xp-ticks pointer-events-none absolute inset-0" />
        </div>
        <span
          data-testid="demo-xp-pct"
          className="font-mono text-xs font-bold tabular-nums text-[var(--obs-cryo)]"
        >
          {formattedPct}%
        </span>
      </div>
    </div>
  );
};
