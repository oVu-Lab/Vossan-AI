import React, { useEffect, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';

const DEFAULT_TELEMETRY_LINES = [
  'READING LOCAL VAULT CONTEXT',
  'MAPPING ACTION PLAN',
  'SYNTHESIZING RESPONSE',
] as const;

export interface NeuralThinkingCardProps {
  /** Primary channel label shown in header (e.g. "VOSSAN://COACH") */
  channelLabel?: string;
  /** Optional explicit status headline (overrides rotating telemetry line) */
  headline?: string;
  /** Optional contextual detail line */
  detail?: string;
  /** Optional stage pills (e.g. 4-stage AI Coach pipeline) */
  stages?: ReadonlyArray<{
    id: string;
    label: string;
    state: 'done' | 'current' | 'pending' | 'correcting';
  }>;
  /** Optional compact mode for tight panels (e.g. Social Practice) */
  compact?: boolean;
  /** Optional testId for DOM assertions */
  testId?: string;
  className?: string;
}

/**
 * Shared Obsidian Neural Thinking Indicator for pre-first-token AI states
 * across AI Coach, Calibration, and Social Practice.
 * GPU-composited (`transform`/`opacity` only) with full `prefers-reduced-motion` support.
 */
export const NeuralThinkingCard: React.FC<NeuralThinkingCardProps> = ({
  channelLabel = 'VOSSAN://COACH',
  headline,
  detail,
  stages,
  compact = false,
  testId,
  className = '',
}) => {
  const reduced = useReducedMotionSafe();
  const [lineIdx, setLineIdx] = useState(0);

  useEffect(() => {
    if (headline || reduced) return;
    const id = window.setInterval(() => {
      setLineIdx((prev) => (prev + 1) % DEFAULT_TELEMETRY_LINES.length);
    }, 1900);
    return () => window.clearInterval(id);
  }, [headline, reduced]);

  const activeStatus = headline ?? DEFAULT_TELEMETRY_LINES[lineIdx];

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`chat-rx-enter relative overflow-hidden chamfer-sm border border-[var(--border-strong)]/80 bg-[var(--surface-elevated)] dark:bg-[#070B14] ${
        compact ? 'px-3 py-2.5 space-y-2' : 'px-4 py-3 space-y-2.5'
      } ${className}`}
    >
      {/* Top 2px animated flowing hue-shifted spectral shimmer fiber */}
      <span
        aria-hidden="true"
        className="ai-spectral-shimmer pointer-events-none absolute top-0 inset-x-0 h-[2px]"
      />

      {/* Header: 5-bar harmonic optical waveform + rotating telemetry status */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span aria-hidden="true" className="neural-wave inline-flex items-end gap-[2px] h-3.5 shrink-0">
            <span className="neural-wave-bar" />
            <span className="neural-wave-bar" />
            <span className="neural-wave-bar" />
            <span className="neural-wave-bar" />
            <span className="neural-wave-bar" />
          </span>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[#2CE8FF] truncate">
            {channelLabel}
          </span>
        </div>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)] truncate">
          {activeStatus}
        </span>
      </div>

      {/* Optional pipeline stage pills */}
      {stages && stages.length > 0 && (
        <div className="grid grid-cols-4 gap-1.5">
          {stages.map((st) => (
            <div
              key={st.id}
              className={`chamfer-xs px-1.5 py-0.5 border font-mono text-[9.5px] uppercase tracking-[0.06em] text-center transition-colors ${
                st.state === 'correcting'
                  ? 'border-[var(--highlight-primary)] bg-[var(--highlight-primary)]/15 text-[var(--highlight-primary)]'
                  : st.state === 'current'
                    ? 'border-[#2CE8FF]/70 bg-[#2CE8FF]/10 text-[var(--accent-strong)] dark:text-[#EFFBFF]'
                    : st.state === 'done'
                      ? 'border-[var(--signal-emerald)]/45 bg-[var(--signal-emerald)]/10 text-[var(--signal-emerald)]'
                      : 'border-[var(--border-subtle)] text-[var(--ink-muted)]'
              }`}
            >
              {st.label}
            </div>
          ))}
        </div>
      )}

      {detail && (
        <p className="font-mono text-[11px] text-[var(--ink-secondary)] leading-snug">
          {detail}
        </p>
      )}

      {/* Subtle breathing obsidian skeleton lines */}
      <div aria-hidden="true" className="space-y-1.5 pt-0.5">
        <div className={`h-2 w-[82%] bg-[var(--surface-subtle)] dark:bg-[#121A2B] ${reduced ? '' : 'neural-skeleton-line'}`} />
        <div
          className={`h-2 w-[58%] bg-[var(--surface-subtle)] dark:bg-[#121A2B] ${reduced ? '' : 'neural-skeleton-line'}`}
          style={reduced ? undefined : { animationDelay: '180ms' }}
        />
      </div>
    </div>
  );
};
