import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Heart, Repeat, Target, Timer, Cpu } from 'lucide-react';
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

interface ModuleBaySpec {
  id: 'habits' | 'goals' | 'planner' | 'focus' | 'wellness';
  code: string;
  label: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
  logLine: string;
}

const MODULE_BAYS: readonly ModuleBaySpec[] = [
  {
    id: 'habits',
    code: 'HB-01',
    label: 'HABITS',
    accent: '#0EE89A',
    icon: Repeat,
    logLine: '[01] LOCKING HABIT PROTOCOLS INTO LOCAL VAULT...',
  },
  {
    id: 'goals',
    code: 'GL-02',
    label: 'GOALS',
    accent: '#7C6CFF',
    icon: Target,
    logLine: '[02] MAPPING MISSION HORIZONS & MILESTONES...',
  },
  {
    id: 'planner',
    code: 'PL-03',
    label: 'PLANNER',
    accent: '#2575FF',
    icon: Calendar,
    logLine: '[03] POPULATING DAILY EXECUTION BLOCKS...',
  },
  {
    id: 'focus',
    code: 'FC-04',
    label: 'FOCUS',
    accent: '#2CE8FF',
    icon: Timer,
    logLine: '[04] CALIBRATING FOCUS CHRONOMETER CHAMBERS...',
  },
  {
    id: 'wellness',
    code: 'WL-05',
    label: 'WELLNESS',
    accent: '#67D9FF',
    icon: Heart,
    logLine: '[05] ARMING DAILY CORE REACTOR & TELEMETRY...',
  },
];

/**
 * Multi-Stage Cockpit Assembly Choreography for AI Calibration completion.
 * - Renders an architectural 12-column obsidian mini-cockpit wireframe schematic
 *   (DAILY CORE center reactor + HABITS, GOALS, PLANNER, FOCUS, WELLNESS bays).
 * - Fires sequential optical circuit trace beams outward from the core (`220ms` stagger),
 *   physically snapping each bay from wireframe to solid lit state with real counts.
 * - Charges an encased hue-shifted optical conduit (`0% -> 100%`) with live mono terminal log.
 * - Fires a cryo-cyan horizontal verification scanline when `completed` becomes `true`.
 * - Strictly honors `prefers-reduced-motion`.
 */
export const CalibrationWorkspaceAnimation: React.FC<CalibrationWorkspaceAnimationProps> = ({
  counts,
  completed,
}) => {
  const reduced = useReducedMotionSafe();
  const [lockedCount, setLockedCount] = useState(reduced || completed ? MODULE_BAYS.length : 0);

  useEffect(() => {
    if (completed || reduced) {
      setLockedCount(MODULE_BAYS.length);
      return;
    }
    setLockedCount(0);
    const interval = window.setInterval(() => {
      setLockedCount((prev) => (prev < MODULE_BAYS.length ? prev + 1 : prev));
    }, 230);
    return () => window.clearInterval(interval);
  }, [completed, reduced]);

  const percent = completed
    ? 100
    : Math.min(94, Math.max(12, Math.round((lockedCount / MODULE_BAYS.length) * 94)));

  const metricForBay = (id: ModuleBaySpec['id']): string => {
    switch (id) {
      case 'habits':
        return `+${counts.habits} HABIT${counts.habits === 1 ? '' : 'S'}`;
      case 'goals':
        return `+${counts.goals} GOAL${counts.goals === 1 ? '' : 'S'} · ${counts.milestones} MS`;
      case 'planner':
        return `+${counts.plans} BLOCK${counts.plans === 1 ? '' : 'S'}`;
      case 'focus':
        return `${counts.focusMinutes}m BLOCK`;
      case 'wellness':
        return 'VOICE + HUD SYNC';
    }
  };

  const activeLogLines = MODULE_BAYS.slice(0, Math.max(1, lockedCount)).map((b) => b.logLine);
  if (completed) {
    activeLogLines.push('[OK] COCKPIT ARMED · ALL SYSTEMS ONLINE');
  }

  return (
    <div
      className="py-4 sm:py-6 space-y-5"
      role="status"
      aria-live="polite"
      data-testid="calibration-workspace-animation"
    >
      {/* Top Status Banner */}
      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[#2CE8FF]">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              completed
                ? 'bg-[var(--signal-emerald)] shadow-[0_0_8px_var(--signal-emerald)]'
                : 'bg-[#2CE8FF] shadow-[0_0_8px_#2CE8FF]'
            }`}
          />
          <span>
            {completed
              ? 'COCKPIT ARMED · ALL SYSTEMS ONLINE'
              : 'ASSEMBLING VOSSAN COMMAND COCKPIT'}
          </span>
        </div>
        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
          {completed ? 'Vossan AI Workspace Initialized' : 'Initializing Your Vossan AI Workspace'}
        </h2>
        <p className="text-xs text-[var(--ink-secondary)]">
          {completed
            ? 'All calibrated goals, habits, and daily anchors are committed safely to local storage.'
            : 'Writing your calibrated starter records atomically to local IndexedDB...'}
        </p>
      </div>

      {/* Architectural 12-Column Obsidian Mini-Cockpit Wireframe -> Solid Assembly Stage */}
      <div className="relative mx-auto max-w-2xl chamfer-md border border-[var(--border-strong)]/80 bg-[var(--surface-panel)] dark:bg-[#05080F] p-4 sm:p-5 overflow-hidden">
        {/* Top optical hairline */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px]"
          style={{
            background: completed
              ? 'linear-gradient(90deg, #0EE89A 0%, #2CE8FF 52%, transparent 100%)'
              : 'linear-gradient(90deg, #1858E8 0%, #2575FF 42%, #2CE8FF 80%, transparent 100%)',
          }}
        />

        {/* Completion Cryo-Cyan Verification Scanline */}
        {completed && !reduced && (
          <span aria-hidden="true" className="cal-assemble-scan" />
        )}

        {/* 12-Column Blueprint Grid: Left Modules (4) | Center DAILY CORE Reactor (4) | Right Modules (4) */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
          {/* Left Column: HABITS + GOALS */}
          <div className="sm:col-span-4 flex flex-col gap-2.5">
            {MODULE_BAYS.slice(0, 2).map((bay, idx) => {
              const Icon = bay.icon;
              const isLocked = completed || idx < lockedCount;
              return (
                <div
                  key={bay.id}
                  data-bay={bay.id}
                  data-locked={isLocked ? 'true' : 'false'}
                  className={`relative chamfer-xs p-3 transition-all duration-200 ${
                    isLocked
                      ? 'border border-[var(--border-strong)] bg-[var(--surface-elevated)] dark:bg-[#0B111E] shadow-[0_8px_22px_-8px_rgba(0,0,0,0.85)]'
                      : 'border border-dashed border-[var(--border-subtle)] bg-transparent opacity-50'
                  }`}
                  style={{
                    borderLeftColor: isLocked ? bay.accent : undefined,
                    borderLeftWidth: isLocked ? 2 : undefined,
                  }}
                >
                  {/* Circuit trace beam indicator toward center */}
                  {isLocked && !reduced && (
                    <span
                      aria-hidden="true"
                      className="hidden sm:block cal-beam-pulse pointer-events-none absolute top-1/2 -right-3 w-3 h-[2px]"
                      style={{ backgroundColor: bay.accent }}
                    />
                  )}
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] text-[var(--ink-secondary)]">
                      <Icon className="w-3.5 h-3.5" />
                      <span>{bay.code}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: isLocked ? bay.accent : 'var(--border-strong)',
                        boxShadow: isLocked ? `0 0 8px ${bay.accent}` : undefined,
                      }}
                    />
                  </div>
                  <p className="mt-1.5 font-display text-xs font-bold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                    {bay.label}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] tabular-nums" style={{ color: isLocked ? bay.accent : 'var(--ink-muted)' }}>
                    {isLocked ? metricForBay(bay.id) : 'STANDBY...'}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Center Column: DAILY CORE Reactor */}
          <div className="sm:col-span-4 chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-canvas)] dark:bg-[#04070D] p-3 flex flex-col items-center justify-center gap-2 text-center relative">
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
                <polygon
                  points="60,8 106,34 106,86 60,112 14,86 14,34"
                  fill="none"
                  stroke={completed ? '#0EE89A' : '#2575FF'}
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="42"
                  fill="none"
                  stroke={completed ? '#0EE89A' : '#2CE8FF'}
                  strokeWidth="2"
                  strokeDasharray="10 6"
                  className={reduced ? undefined : 'cal-core-spin-cw'}
                  style={{ transformOrigin: '60px 60px', animationDuration: '12s' }}
                />
                <polygon
                  points="60,28 88,44 88,76 60,92 32,76 32,44"
                  fill="var(--accent-soft)"
                  stroke={completed ? '#0EE89A' : '#2CE8FF'}
                  strokeWidth="1.5"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                {completed ? (
                  <CheckCircle2 className="w-7 h-7 text-[var(--signal-emerald)]" />
                ) : (
                  <span className="font-display text-base font-bold tabular-nums text-[var(--ink-primary)]">
                    {percent}%
                  </span>
                )}
              </div>
            </div>
            <div>
              <p className="inline-flex items-center gap-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[#2CE8FF]">
                <Cpu className="w-3 h-3" aria-hidden="true" />
                DAILY CORE
              </p>
              <p className="font-mono text-[9.5px] text-[var(--ink-muted)] mt-0.5">
                {completed ? 'LOCKED · LOCAL DB' : `${lockedCount}/${MODULE_BAYS.length} BAYS ARMED`}
              </p>
            </div>
          </div>

          {/* Right Column: PLANNER + FOCUS + WELLNESS */}
          <div className="sm:col-span-4 flex flex-col gap-2">
            {MODULE_BAYS.slice(2).map((bay, offset) => {
              const idx = offset + 2;
              const Icon = bay.icon;
              const isLocked = completed || idx < lockedCount;
              return (
                <div
                  key={bay.id}
                  data-bay={bay.id}
                  data-locked={isLocked ? 'true' : 'false'}
                  className={`relative chamfer-xs px-3 py-2 transition-all duration-200 ${
                    isLocked
                      ? 'border border-[var(--border-strong)] bg-[var(--surface-elevated)] dark:bg-[#0B111E] shadow-[0_8px_22px_-8px_rgba(0,0,0,0.85)]'
                      : 'border border-dashed border-[var(--border-subtle)] bg-transparent opacity-50'
                  }`}
                  style={{
                    borderRightColor: isLocked ? bay.accent : undefined,
                    borderRightWidth: isLocked ? 2 : undefined,
                  }}
                >
                  {isLocked && !reduced && (
                    <span
                      aria-hidden="true"
                      className="hidden sm:block cal-beam-pulse pointer-events-none absolute top-1/2 -left-3 w-3 h-[2px]"
                      style={{ backgroundColor: bay.accent }}
                    />
                  )}
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] text-[var(--ink-secondary)]">
                      <Icon className="w-3 h-3" />
                      <span>{bay.label}</span>
                    </span>
                    <span className="font-mono text-[9.5px] tabular-nums" style={{ color: isLocked ? bay.accent : 'var(--ink-muted)' }}>
                      {isLocked ? metricForBay(bay.id) : 'WAIT'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Encased Hue-Shifted Optical Assembly Conduit (0% -> 100%) */}
        <div className="relative z-10 mt-4 pt-3.5 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em]">
            <span className="text-[var(--ink-secondary)]">
              {completed ? 'VAULT COMMITTED · INDEXEDDB' : 'ASSEMBLY CONDUIT'}
            </span>
            <span className="font-bold tabular-nums text-[var(--ink-primary)]">{percent}%</span>
          </div>
          <SegmentedGauge
            percent={percent}
            segments={20}
            height={7}
            color={completed ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
            label={`Workspace initialization ${percent}%`}
          />

          {/* Live Mono Terminal Log */}
          <div
            aria-label="Assembly log"
            className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] dark:bg-[#03050A] px-3 py-2 font-mono text-[10px] leading-relaxed text-[var(--ink-secondary)] space-y-0.5"
          >
            {activeLogLines.slice(-3).map((line) => (
              <p
                key={line}
                className={
                  line.startsWith('[OK]')
                    ? 'text-[var(--signal-emerald)] font-semibold'
                    : 'text-[var(--ink-secondary)]'
                }
              >
                {line}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
