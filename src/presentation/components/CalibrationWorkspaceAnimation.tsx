import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, CheckCircle2, Repeat, Target, Timer, User } from 'lucide-react';
import { SegmentedGauge } from '../design-system/hud';
import { useReducedMotionSafe } from '../design-system/motion';

export interface CalibrationWorkspaceAnimationProps {
  counts: {
    goals: number;
    milestones: number;
    habits: number;
    plans: number;
    focusMinutes: number;
  };
  completed: boolean;
}

const INIT_STAGES = [
  { id: 'profile', label: 'Calibrating Profile & Coach Voice', icon: User },
  { id: 'goals', label: 'Structuring Goals & Milestones', icon: Target },
  { id: 'habits', label: 'Anchoring Daily Habits', icon: Repeat },
  { id: 'plans', label: 'Populating Starter Daily Plan', icon: Calendar },
  { id: 'focus', label: 'Tuning Focus Chamber Defaults', icon: Timer },
] as const;

/**
 * Visually engaging, instrument-grade Workspace Initialization sequence.
 * Lights up each telemetry node sequentially while the atomic IndexedDB transaction
 * commits, honoring `prefers-reduced-motion`.
 */
export const CalibrationWorkspaceAnimation: React.FC<CalibrationWorkspaceAnimationProps> = ({
  counts,
  completed,
}) => {
  const reduced = useReducedMotionSafe();
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (completed) {
      setActiveIndex(INIT_STAGES.length);
      return;
    }
    const interval = setInterval(() => {
      setActiveIndex((prev) => Math.min(INIT_STAGES.length - 1, prev + 1));
    }, reduced ? 160 : 320);
    return () => clearInterval(interval);
  }, [completed, reduced]);

  const percent = completed
    ? 100
    : Math.min(92, Math.round(((activeIndex + 1) / INIT_STAGES.length) * 100));

  const detailForStage = (id: string) => {
    if (id === 'goals') return `${counts.goals} goals · ${counts.milestones} milestones`;
    if (id === 'habits') return `${counts.habits} starter habits`;
    if (id === 'plans') return `${counts.plans} planned blocks`;
    if (id === 'focus') return `${counts.focusMinutes}m focus blocks`;
    return 'Local encrypted-at-rest IndexedDB';
  };

  return (
    <div className="py-6 space-y-6 text-center" role="status" aria-live="polite">
      {/* Animated Hex-Core Alignment Emblem */}
      <div className="relative mx-auto w-32 h-32 flex items-center justify-center">
        <svg viewBox="0 0 140 140" className="w-full h-full" aria-hidden="true">
          <polygon
            points="70,8 124,39 124,101 70,132 16,101 16,39"
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <motion.circle
            cx="70"
            cy="70"
            r="46"
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="2.5"
            strokeDasharray="10 8"
            animate={reduced ? undefined : { rotate: 360 }}
            transition={reduced ? undefined : { duration: 9, repeat: Infinity, ease: 'linear' }}
            style={{ transformOrigin: '70px 70px' }}
          />
          <motion.polygon
            points="70,34 101,52 101,88 70,106 39,88 39,52"
            fill="var(--accent-soft)"
            stroke={completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
            strokeWidth="2"
            animate={reduced ? undefined : { scale: completed ? 1.06 : [0.96, 1.03, 0.96] }}
            transition={
              reduced
                ? undefined
                : completed
                  ? { duration: 0.3 }
                  : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }
            }
            style={{ transformOrigin: '70px 70px' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          {completed ? (
            <CheckCircle2 className="w-9 h-9 text-[var(--signal-emerald)]" />
          ) : (
            <span className="font-mono text-sm font-bold tabular-nums text-[var(--accent-primary)]">
              {percent}%
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)]">
          {completed ? 'Vossan AI Workspace Initialized' : 'Initializing Your Vossan AI Workspace'}
        </h2>
        <p className="text-xs text-[var(--ink-secondary)]">
          {completed
            ? 'All calibrated goals, habits, and daily anchors are committed safely to local storage.'
            : 'Writing your calibrated starter records atomically to local storage...'}
        </p>
      </div>

      <div className="max-w-md mx-auto space-y-3 text-left">
        <SegmentedGauge
          percent={percent}
          segments={15}
          height={7}
          color={completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
          label={`Workspace initialization ${percent}%`}
        />

        <ul className="space-y-2">
          {INIT_STAGES.map((st, idx) => {
            const Icon = st.icon;
            const done = completed || idx < activeIndex;
            const active = !completed && idx === activeIndex;
            return (
              <motion.li
                key={st.id}
                initial={reduced ? false : { opacity: 0.45, x: -6 }}
                animate={{ opacity: done || active ? 1 : 0.45, x: 0 }}
                transition={{ duration: 0.2 }}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 chamfer-xs border text-xs ${
                  done
                    ? 'border-[var(--signal-emerald)]/45 bg-[var(--signal-emerald)]/8 text-[var(--ink-primary)]'
                    : active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)]'
                }`}
              >
                <span className="flex items-center gap-2.5 font-medium">
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                  ) : (
                    <Icon className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  )}
                  {st.label}
                </span>
                <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                  {detailForStage(st.id)}
                </span>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
