import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { trackMarketingEvent } from './analytics';
import {
  DEMO_FOCUS_DEFAULTS,
  DEMO_HABITS,
  DEMO_HEATMAP,
  DEMO_PHASES,
  DEMO_PLANNER_TASKS,
  DEMO_TABS,
  DEMO_XP_SEED,
  type DemoHabitItem,
  type DemoPhaseId,
  type DemoPlannerTask,
  type DemoPriority,
  type DemoTabId,
} from './demoData';
import './WelcomeLiveDemo.css';

/* -------------------------------------------------------------------------- */
/* Precomputed Precision SVG Geometry (Zero runtime trig allocation)          */
/* -------------------------------------------------------------------------- */
const RULER_HALF_HOURS = Array.from({ length: 35 }, (_, i) => i); // 06:00 -> 23:00 in 30m steps

const REACTOR_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 103 : isMajor ? 109 : 113;
  const r2 = isCardinal ? 114 : 120;
  return {
    i,
    isCardinal,
    isMajor,
    x1: +(140 + Math.cos(rad) * r1).toFixed(2),
    y1: +(140 + Math.sin(rad) * r1).toFixed(2),
    x2: +(140 + Math.cos(rad) * r2).toFixed(2),
    y2: +(140 + Math.sin(rad) * r2).toFixed(2),
  };
});

const XP_SEGMENTS = Array.from({ length: 20 }, (_, i) => i);
const MATRIX_DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;
const FOCUS_PRESETS = [15, 25, 45] as const;

const PRIORITY_BLADE: Record<DemoPriority, string> = {
  high: 'var(--signal-coral)',
  medium: 'var(--highlight-primary)',
  low: 'var(--ink-muted)',
};

const PHASE_DEFAULT_TIME: Record<DemoPhaseId, string> = {
  morning: '10:30',
  afternoon: '15:15',
  evening: '20:00',
};

const SHUTTER_EASE = [0.16, 1, 0.3, 1] as const;

function snapFocusPreset(minutes: number): 15 | 25 | 45 {
  if (minutes <= 18) return 15;
  if (minutes >= 38) return 45;
  return 25;
}

function timeSlotToRulerPct(hhmm: string): number {
  const [rawH, rawM] = hhmm.split(':').map(Number);
  const mins = (Number.isFinite(rawH) ? rawH : 12) * 60 + (Number.isFinite(rawM) ? rawM : 0);
  return Math.max(2, Math.min(98, ((mins - 6 * 60) / (17 * 60)) * 100));
}

/* -------------------------------------------------------------------------- */
/* Smoothly Rolling Numeric Counter (GPU/rAF, instant under reduced-motion)   */
/* -------------------------------------------------------------------------- */
const RollingNumber: React.FC<{ value: number; reducedMotion: boolean }> = ({ value, reducedMotion }) => {
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    if (reducedMotion || currentRef.current === value) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }
    const startVal = currentRef.current;
    const delta = value - startVal;
    const duration = 380;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + delta * eased);
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reducedMotion]);

  return <>{display}</>;
};

/* -------------------------------------------------------------------------- */
/* Demo State Model (100% In-Memory, Cross-Linked Across All 3 Modules)       */
/* -------------------------------------------------------------------------- */
interface LiveDemoState {
  tasks: DemoPlannerTask[];
  phaseFilter: 'all' | DemoPhaseId;
  habits: DemoHabitItem[];
  xpGained: number;
  xpPulseKey: number;
  xpPulseLabel: string;
  lockFx: { targetId: string; key: number } | null;
  focusPresetMin: 15 | 25 | 45;
  focusRemainingSec: number;
  focusRunning: boolean;
  focusTaskId: string;
  focusTaskCode: string;
  focusTaskTitle: string;
  focusTodayMin: number;
  focusSessions: number;
}

function createInitialState(): LiveDemoState {
  return {
    tasks: DEMO_PLANNER_TASKS.map((t) => ({ ...t })),
    phaseFilter: 'all',
    habits: DEMO_HABITS.map((h) => ({ ...h })),
    xpGained: 0,
    xpPulseKey: 0,
    xpPulseLabel: '',
    lockFx: null,
    focusPresetMin: DEMO_FOCUS_DEFAULTS.presetMinutes,
    focusRemainingSec: DEMO_FOCUS_DEFAULTS.presetMinutes * 60,
    focusRunning: false,
    focusTaskId: DEMO_FOCUS_DEFAULTS.taskId,
    focusTaskCode: DEMO_FOCUS_DEFAULTS.taskCode,
    focusTaskTitle: DEMO_FOCUS_DEFAULTS.taskTitle,
    focusTodayMin: DEMO_FOCUS_DEFAULTS.todayMinutes,
    focusSessions: DEMO_FOCUS_DEFAULTS.sessions,
  };
}

export interface WelcomeLiveDemoProps {
  onLaunch: () => void;
}

export const WelcomeLiveDemo: React.FC<WelcomeLiveDemoProps> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<DemoTabId>('planner');
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [state, setState] = useState<LiveDemoState>(createInitialState);
  const [quickTitle, setQuickTitle] = useState('');
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Deterministic tactical NOW clock (14:35 — sits cleanly inside Afternoon window)
  const nowClock = { hhmm: '14:35', pct: ((14 * 60 + 35 - 6 * 60) / (17 * 60)) * 100 };

  // Live 1Hz Chrono-Reactor countdown when engaged
  useEffect(() => {
    if (!state.focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setState((prev) => {
        if (!prev.focusRunning) return prev;
        if (prev.focusRemainingSec <= 1) {
          return {
            ...prev,
            focusRunning: false,
            focusRemainingSec: prev.focusPresetMin * 60,
            focusTodayMin: prev.focusTodayMin + prev.focusPresetMin,
            focusSessions: prev.focusSessions + 1,
            xpGained: prev.xpGained + 25,
            xpPulseKey: prev.xpPulseKey + 1,
            xpPulseLabel: '+25 XP',
          };
        }
        return { ...prev, focusRemainingSec: prev.focusRemainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.focusRunning]);

  // Derived Telemetry (Option B Real-Time Permanent XP)
  const telemetry = useMemo(() => {
    const rawXp = DEMO_XP_SEED.baseXp + state.xpGained;
    const levelOffset = Math.floor(rawXp / DEMO_XP_SEED.levelCapXp);
    const level = DEMO_XP_SEED.level + levelOffset;
    const levelXp = rawXp % DEMO_XP_SEED.levelCapXp;
    const xpPct = Math.round((levelXp / DEMO_XP_SEED.levelCapXp) * 100);
    const filledSegments = Math.max(1, Math.round((xpPct / 100) * XP_SEGMENTS.length));

    const doneTasks = state.tasks.filter((t) => t.completed).length;
    const totalTaskMin = state.tasks.reduce((sum, t) => sum + t.minutes, 0);
    const doneHabits = state.habits.filter((h) => h.done).length;
    const todayHeat = Math.min(4, doneHabits);
    const streakDays = DEMO_XP_SEED.baseStreak + (doneHabits === state.habits.length ? 1 : 0);

    const activeDays = DEMO_HEATMAP.slice(0, -1).filter((v) => v > 0).length + (todayHeat > 0 ? 1 : 0);
    const matrixRatePct = Math.round((activeDays / DEMO_HEATMAP.length) * 100);

    const phaseStats = DEMO_PHASES.map((p) => {
      const items = state.tasks.filter((t) => t.phase === p.id);
      const done = items.filter((t) => t.completed).length;
      const mins = items.reduce((s, t) => s + t.minutes, 0);
      const loadPct = Math.min(100, Math.round((mins / 90) * 100));
      return { ...p, total: items.length, done, mins, loadPct };
    });

    return {
      rawXp,
      level,
      levelXp,
      xpPct,
      filledSegments,
      doneTasks,
      totalTaskMin,
      doneHabits,
      todayHeat,
      streakDays,
      matrixRatePct,
      phaseStats,
    };
  }, [state.xpGained, state.tasks, state.habits]);

  const activeTabIdx = Math.max(0, DEMO_TABS.findIndex((t) => t.id === activeTab));

  const switchTab = (nextId: DemoTabId, moveFocus = false) => {
    const nextIdx = DEMO_TABS.findIndex((t) => t.id === nextId);
    setTabDir(nextIdx >= activeTabIdx ? 1 : -1);
    setActiveTab(nextId);
    trackMarketingEvent('demo_tab_interacted');
    if (moveFocus) tabRefs.current[nextId]?.focus();
  };

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (activeTabIdx + 1) % DEMO_TABS.length;
    else if (e.key === 'ArrowLeft') next = (activeTabIdx - 1 + DEMO_TABS.length) % DEMO_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = DEMO_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      switchTab(DEMO_TABS[next].id, true);
    }
  };

  // Module 01: Planner Actions
  const handleToggleTask = (taskId: string) => {
    trackMarketingEvent('demo_tab_interacted');
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      const nextDone = !target.completed;
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: nextDone } : t)),
        xpGained: nextDone ? prev.xpGained + 15 : Math.max(0, prev.xpGained - 15),
        xpPulseKey: nextDone ? prev.xpPulseKey + 1 : prev.xpPulseKey,
        xpPulseLabel: nextDone ? '+15 XP' : prev.xpPulseLabel,
        lockFx: nextDone ? { targetId: taskId, key: prev.xpPulseKey + 1 } : prev.lockFx,
      };
    });
  };

  const handleQuickAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    trackMarketingEvent('demo_tab_interacted');
    const targetPhase: DemoPhaseId = state.phaseFilter === 'all' ? 'afternoon' : state.phaseFilter;
    const nextNum = state.tasks.length + 1;
    const newTask: DemoPlannerTask = {
      id: `t-custom-${Date.now()}`,
      code: `OP-0${nextNum}`,
      title: trimmed,
      phase: targetPhase,
      timeSlot: PHASE_DEFAULT_TIME[targetPhase],
      minutes: 25,
      priority: 'medium',
      category: 'Custom',
      completed: false,
    };
    setState((prev) => ({ ...prev, tasks: [...prev.tasks, newTask] }));
    setQuickTitle('');
  };

  const handleEngageTaskInFocus = (task: DemoPlannerTask) => {
    trackMarketingEvent('demo_tab_interacted');
    const preset = snapFocusPreset(task.minutes);
    setState((prev) => ({
      ...prev,
      focusTaskId: task.id,
      focusTaskCode: task.code,
      focusTaskTitle: task.title,
      focusPresetMin: preset,
      focusRemainingSec: preset * 60,
      focusRunning: true,
    }));
    setTabDir(1);
    setActiveTab('focus');
  };

  // Module 02: Focus Actions
  const handleSelectFocusPreset = (min: 15 | 25 | 45) => {
    trackMarketingEvent('demo_tab_interacted');
    setState((prev) => ({
      ...prev,
      focusPresetMin: min,
      focusRemainingSec: min * 60,
      focusRunning: false,
    }));
  };

  const handleToggleFocus = () => {
    trackMarketingEvent('demo_tab_interacted');
    setState((prev) => ({ ...prev, focusRunning: !prev.focusRunning }));
  };

  const handleResetFocus = () => {
    trackMarketingEvent('demo_tab_interacted');
    setState((prev) => ({
      ...prev,
      focusRunning: false,
      focusRemainingSec: prev.focusPresetMin * 60,
    }));
  };

  // Module 03: Habits Actions
  const handleArmHabit = (habitId: string) => {
    trackMarketingEvent('demo_tab_interacted');
    setState((prev) => {
      const target = prev.habits.find((h) => h.id === habitId);
      if (!target) return prev;

      let nextCurrent = target.current;
      let nextDone = target.done;
      let becameLocked = false;
      let becameUnlocked = false;

      if (target.kind === 'quantitative') {
        if (target.done) {
          nextCurrent = Math.max(0, target.target - (target.step ?? 1));
          nextDone = false;
          becameUnlocked = true;
        } else {
          nextCurrent = Math.min(target.target, target.current + (target.step ?? 1));
          nextDone = nextCurrent >= target.target;
          becameLocked = nextDone;
        }
      } else {
        nextDone = !target.done;
        nextCurrent = nextDone ? 1 : 0;
        becameLocked = nextDone;
        becameUnlocked = !nextDone;
      }

      const deltaStreak = becameLocked ? 1 : becameUnlocked ? -1 : 0;
      const xpDelta = becameLocked ? 20 : becameUnlocked ? -20 : 0;

      return {
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId
            ? {
                ...h,
                current: nextCurrent,
                done: nextDone,
                streak: Math.max(0, h.streak + deltaStreak),
              }
            : h,
        ),
        xpGained: Math.max(0, prev.xpGained + xpDelta),
        xpPulseKey: becameLocked ? prev.xpPulseKey + 1 : prev.xpPulseKey,
        xpPulseLabel: becameLocked ? '+20 XP' : prev.xpPulseLabel,
        lockFx: becameLocked ? { targetId: habitId, key: prev.xpPulseKey + 1 } : prev.lockFx,
      };
    });
  };

  const handleResetAll = () => {
    trackMarketingEvent('demo_tab_interacted');
    setState(createInitialState());
    setQuickTitle('');
  };

  // Focus derived display (full-charge remaining energy arc so standby looks richly calibrated)
  const totalFocusSec = state.focusPresetMin * 60;
  const remainingRatio = Math.max(0, Math.min(1, state.focusRemainingSec / totalFocusSec));
  const focusMm = String(Math.floor(state.focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(state.focusRemainingSec % 60).padStart(2, '0');
  const reactorRadius = 92;
  const reactorCirc = 2 * Math.PI * reactorRadius;
  const reactorDashOffset = reactorCirc * (1 - remainingRatio);

  const visibleTasks =
    state.phaseFilter === 'all'
      ? state.tasks
      : state.tasks.filter((t) => t.phase === state.phaseFilter);

  const quickTargetLabel =
    state.phaseFilter === 'all'
      ? 'PM'
      : DEMO_PHASES.find((p) => p.id === state.phaseFilter)?.code ?? 'PM';

  return (
    <div className="mt-8 space-y-4">
      {/* Outer Double-Bezel Anodized Hardware Chassis */}
      <div className="vld-chassis" data-testid="live-demo-deck">
        <div className="vld-chassis-body">
          {/* 1. Pinned Precision Top Telemetry Bar (Brushed Hatch Recessed Gutter) */}
          <div className="vld-header-gutter relative z-20 px-3.5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            {/* Row A (Mobile) / Left Group (Desktop): OS Badge + Mobile Reset */}
            <div className="flex items-center justify-between sm:justify-start gap-3 sm:gap-4 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="vld-os-badge shrink-0">
                  <span>VOSSAN // LIVE OS</span>
                </span>
                <span className="hidden xl:inline font-mono text-[9.5px] tracking-[0.16em] text-[var(--ink-muted)] shrink-0">
                  SYS // 01
                </span>
              </div>

              {/* Mobile-only Reset button keeps header compact to 2 crisp rows on 390px */}
              <button
                type="button"
                onClick={handleResetAll}
                className="sm:hidden inline-flex items-center gap-1.5 min-h-[32px] px-2.5 border border-[var(--border-strong)] bg-[var(--surface-panel)]/85 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-secondary)] cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3 text-[var(--vld-accent)]" aria-hidden="true" />
                <span>Reset</span>
              </button>

              {/* Desktop inline Level + Rolling XP + Segmented Bar */}
              <div className="hidden sm:flex items-center gap-2.5">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)] vossan-tabular">
                  LVL <span data-testid="demo-level">{telemetry.level}</span>
                </span>
                <div
                  className="flex items-center gap-[2px] h-2.5"
                  role="progressbar"
                  aria-label="Live terminal XP progress"
                  aria-valuenow={telemetry.levelXp}
                  aria-valuemin={0}
                  aria-valuemax={DEMO_XP_SEED.levelCapXp}
                >
                  {XP_SEGMENTS.map((seg) => {
                    const lit = seg < telemetry.filledSegments;
                    return (
                      <span
                        key={seg}
                        className="w-[5px] h-full transition-colors duration-200"
                        style={{
                          backgroundColor: lit
                            ? seg >= 16
                              ? 'var(--vld-emerald)'
                              : 'var(--vld-accent)'
                            : 'var(--border-subtle)',
                          opacity: lit ? 0.95 : 0.45,
                        }}
                      />
                    );
                  })}
                </div>
                <span
                  data-testid="demo-xp-value"
                  className="font-mono text-[11px] font-bold vossan-tabular text-[var(--ink-primary)]"
                >
                  <RollingNumber value={telemetry.rawXp} reducedMotion={reducedMotion} />
                  <span className="text-[var(--ink-muted)] font-normal"> XP</span>
                </span>
                {state.xpPulseKey > 0 && state.xpPulseLabel && (
                  <motion.span
                    key={state.xpPulseKey}
                    data-testid="demo-xp-pop"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: SHUTTER_EASE }}
                    className="inline-flex items-center px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] bg-[var(--signal-emerald)]/15 text-[var(--signal-emerald)] border border-[var(--signal-emerald)]/40"
                  >
                    {state.xpPulseLabel}
                  </motion.span>
                )}
              </div>
            </div>

            {/* Row B (Mobile-only XP Bar + Streak) */}
            <div className="flex sm:hidden items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] vossan-tabular">
                  LVL {telemetry.level}
                </span>
                <div className="flex items-center gap-[1.5px] h-2" aria-hidden="true">
                  {XP_SEGMENTS.map((seg) => (
                    <span
                      key={seg}
                      className="w-[3.5px] h-full"
                      style={{
                        backgroundColor:
                          seg < telemetry.filledSegments
                            ? seg >= 16
                              ? 'var(--vld-emerald)'
                              : 'var(--vld-accent)'
                            : 'var(--border-subtle)',
                        opacity: seg < telemetry.filledSegments ? 0.95 : 0.45,
                      }}
                    />
                  ))}
                </div>
                <span className="font-mono text-[10.5px] font-bold vossan-tabular text-[var(--ink-primary)]">
                  <RollingNumber value={telemetry.rawXp} reducedMotion={reducedMotion} /> XP
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[var(--vld-signal)] vossan-tabular shrink-0">
                <span aria-hidden="true" className="h-1.5 w-1.5 rotate-45 bg-[var(--vld-signal)]" />
                {telemetry.streakDays}D
              </span>
            </div>

            {/* Desktop Right Controls: Streak + Reset */}
            <div className="hidden sm:flex items-center gap-2.5 shrink-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[var(--border-subtle)] bg-[var(--surface-panel)]/75 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] vossan-tabular">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rotate-45 bg-[var(--vld-signal)] shrink-0"
                />
                <span data-testid="demo-streak-days">{telemetry.streakDays}D STREAK</span>
              </div>

              <button
                type="button"
                data-testid="demo-reset-btn"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 border border-[var(--border-strong)] bg-[var(--surface-panel)]/85 hover:border-[var(--vld-accent)] font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-[var(--vld-accent)]" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* 2. Commanding Module Switcher Rail (Fits 3-up cleanly on 390px mobile, zero clipping) */}
          <div className="vld-switcher-rail relative z-20 px-2.5 sm:px-6 flex items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Vossan OS live terminal modules"
              onKeyDown={handleTabKeyDown}
              className="grid grid-cols-3 w-full sm:w-auto sm:flex items-stretch gap-1 sm:gap-2"
            >
              {DEMO_TABS.map((tab) => {
                const selected = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    role="tab"
                    type="button"
                    id={`${baseId}-tab-${tab.id}`}
                    data-testid={`demo-tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => switchTab(tab.id)}
                    className="vld-tab-btn"
                  >
                    {selected && (
                      <motion.span
                        layoutId="vld-tab-slider"
                        aria-hidden="true"
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 480, damping: 34, mass: 0.7 }
                        }
                        className="vld-tab-slider"
                      />
                    )}
                    <span
                      className="font-mono text-[9.5px] sm:text-[10px] font-extrabold tracking-[0.1em]"
                      style={{ color: selected ? 'var(--vld-accent)' : 'var(--ink-muted)' }}
                    >
                      {tab.index}
                    </span>
                    <span aria-hidden="true" className="hidden sm:inline opacity-35">·</span>
                    <span>{tab.label}</span>
                    {tab.id === 'focus' && state.focusRunning && (
                      <span
                        aria-label="Focus timer running"
                        className="h-1.5 w-1.5 bg-[var(--vld-emerald)] shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <span className="hidden md:inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] py-2 shrink-0">
              <span className="h-1.5 w-1.5 bg-[var(--vld-emerald)]" aria-hidden="true" />
              <span>{DEMO_TABS[activeTabIdx]?.code} · {DEMO_TABS[activeTabIdx]?.sublabel}</span>
            </span>
          </div>

          {/* 3. Recessed Inner Viewport Well */}
          <div className="p-3 sm:p-5">
            <div
              id={`${baseId}-panel`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${activeTab}`}
              className="vld-inner-well overflow-hidden min-h-[410px] sm:min-h-[430px] p-3 sm:p-5"
            >
              {/* Controlled Internal Radial Focal Light Pool */}
              <div aria-hidden="true" className="vld-stage-pool" data-module={activeTab} />

              {/* Directional Shutter Cross-Reveal (180ms, non-blocking) */}
              <motion.div
                key={activeTab}
                initial={
                  reducedMotion
                    ? false
                    : {
                        opacity: 0,
                        x: tabDir * 16,
                        clipPath: tabDir > 0 ? 'inset(0 0 0 4%)' : 'inset(0 4% 0 0)',
                      }
                }
                animate={{ opacity: 1, x: 0, clipPath: 'inset(0 0 0 0%)' }}
                transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: SHUTTER_EASE }}
                className="relative z-10"
              >
                {/* ============================================================ */}
                {/* MODULE 01 · PLANNER (Chrono-Ruler + Interactive Task Runway) */}
                {/* ============================================================ */}
                {activeTab === 'planner' && (
                  <div className="space-y-4" data-testid="demo-stage-planner">
                    {/* Intricate 06:00–23:00 SVG Flight-Time Chrono-Ruler */}
                    <div className="vld-ruler-shell flex items-stretch h-[72px] sm:h-[76px] overflow-hidden">
                      {/* ALL Phase Switch */}
                      <button
                        type="button"
                        data-testid="demo-planner-phase-all"
                        data-active={state.phaseFilter === 'all' ? 'true' : 'false'}
                        onClick={() => setState((prev) => ({ ...prev, phaseFilter: 'all' }))}
                        className="vld-phase-btn shrink-0 w-[56px] sm:w-[76px] px-2 sm:px-2.5 flex flex-col justify-center items-start gap-1"
                      >
                        <span
                          className="font-hud text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.12em]"
                          style={{
                            color: state.phaseFilter === 'all' ? 'var(--vld-accent)' : 'var(--ink-secondary)',
                          }}
                        >
                          ALL
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[var(--ink-primary)] vossan-tabular">
                          {telemetry.doneTasks}/{state.tasks.length}
                        </span>
                        <span className="font-mono text-[8.5px] text-[var(--ink-muted)] vossan-tabular">
                          {telemetry.totalTaskMin}m
                        </span>
                      </button>

                      {/* 06:00–23:00 Proportional Track with Major/Minor SVG Ticks + Task Pips + NOW Needle */}
                      <div className="relative flex-1 min-w-0 grid grid-cols-[6fr_6fr_5fr]">
                        {/* Precision SVG Ruler Ticks */}
                        <svg
                          viewBox="0 0 1700 76"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 w-full h-full text-[var(--ink-muted)]"
                        >
                          {RULER_HALF_HOURS.map((step) => {
                            const x = step === 34 ? 1698 : step === 0 ? 2 : step * 50;
                            const isBoundary = step === 0 || step === 12 || step === 24 || step === 34;
                            const isHour = step % 2 === 0;
                            return (
                              <g key={step}>
                                <line
                                  x1={x}
                                  y1={0}
                                  x2={x}
                                  y2={isBoundary ? 14 : isHour ? 9 : 5}
                                  stroke="currentColor"
                                  strokeWidth={isBoundary ? '1.3' : '1'}
                                  strokeOpacity={isBoundary ? 0.65 : isHour ? 0.36 : 0.2}
                                  vectorEffect="non-scaling-stroke"
                                />
                                {isBoundary && (
                                  <line
                                    x1={x}
                                    y1={64}
                                    x2={x}
                                    y2={76}
                                    stroke="currentColor"
                                    strokeWidth="1.2"
                                    strokeOpacity="0.5"
                                    vectorEffect="non-scaling-stroke"
                                  />
                                )}
                              </g>
                            );
                          })}
                        </svg>

                        {/* Hour Coordinate Stamps (Desktop) */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-[2px] z-10 hidden sm:block font-mono text-[8.5px] font-semibold tracking-[0.08em] text-[var(--ink-muted)] vossan-tabular"
                        >
                          <span className="absolute left-1.5">06:00</span>
                          <span className="absolute left-[35.29%] pl-1.5">12:00</span>
                          <span className="absolute left-[70.59%] pl-1.5">18:00</span>
                          <span className="absolute right-2.5">23:00</span>
                        </div>

                        {/* Interactive Phase Zone Selectors with Proportional Load Bars */}
                        {telemetry.phaseStats.map((phase) => {
                          const isSelected = state.phaseFilter === phase.id;
                          return (
                            <button
                              key={phase.id}
                              type="button"
                              data-testid={`demo-planner-phase-${phase.id}`}
                              data-active={isSelected ? 'true' : 'false'}
                              onClick={() =>
                                setState((prev) => ({
                                  ...prev,
                                  phaseFilter: prev.phaseFilter === phase.id ? 'all' : phase.id,
                                }))
                              }
                              className="vld-phase-btn relative z-10 flex flex-col justify-end px-1.5 sm:px-3 pb-2.5 pt-5 text-left"
                            >
                              <div className="flex items-baseline justify-between gap-1 min-w-0">
                                <span className="font-mono text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)] whitespace-nowrap">
                                  <span style={{ color: isSelected ? 'var(--vld-accent)' : 'var(--ink-muted)' }}>
                                    {phase.code}
                                  </span>
                                  <span className="hidden md:inline"> {phase.label}</span>
                                </span>
                                <span className="font-mono text-[9px] sm:text-[9.5px] text-[var(--ink-secondary)] vossan-tabular shrink-0">
                                  {phase.done}/{phase.total}
                                  <span className="hidden sm:inline"> · {phase.mins}m</span>
                                </span>
                              </div>
                              {/* Proportional Zone Load Bar */}
                              <div className="mt-1.5 h-[4px] w-full bg-[var(--border-subtle)]/70 overflow-hidden">
                                <div
                                  className="h-full transition-all duration-300"
                                  style={{
                                    width: `${phase.loadPct}%`,
                                    backgroundColor:
                                      phase.done === phase.total && phase.total > 0
                                        ? 'var(--vld-emerald)'
                                        : isSelected
                                          ? 'var(--vld-accent)'
                                          : 'var(--highlight-primary)',
                                  }}
                                />
                              </div>
                            </button>
                          );
                        })}

                        {/* Scheduled Task Coordinate Pips along the Chrono-Ruler Rail */}
                        {state.tasks.map((t) => {
                          const leftPct = timeSlotToRulerPct(t.timeSlot);
                          return (
                            <span
                              key={`pip-${t.id}`}
                              aria-hidden="true"
                              className="pointer-events-none absolute top-[18px] z-10 hidden sm:block h-[5px] w-[5px] -translate-x-1/2 rotate-45"
                              style={{
                                left: `${leftPct.toFixed(2)}%`,
                                backgroundColor: t.completed ? 'var(--vld-emerald)' : PRIORITY_BLADE[t.priority],
                              }}
                            />
                          );
                        })}

                        {/* Razor-Sharp Live NOW Needle + Timestamp Tag */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bottom-0 z-20"
                          style={{ left: `${nowClock.pct.toFixed(2)}%` }}
                        >
                          <span className="block w-[1.5px] h-full bg-[var(--vld-signal)]" />
                          <span className="absolute top-[2px] sm:top-[12px] -translate-x-1/2 px-1.5 py-[1px] bg-[var(--vld-signal)] text-[#FFFFFF] font-mono text-[8px] sm:text-[8.5px] font-extrabold tracking-[0.06em] vossan-tabular whitespace-nowrap">
                            NOW {nowClock.hhmm}
                          </span>
                          <span className="absolute bottom-0 -translate-x-[3px] h-[7px] w-[7px] rotate-45 bg-[var(--vld-signal)]" />
                        </div>
                      </div>
                    </div>

                    {/* 1-Line Inline Quick-Add Command Well */}
                    <form
                      onSubmit={handleQuickAddTask}
                      className="vld-plate flex items-center gap-2 px-3 py-1.5"
                    >
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--vld-accent)] shrink-0">
                        {quickTargetLabel} &gt;
                      </span>
                      <input
                        type="text"
                        data-testid="demo-planner-quick-input"
                        aria-label="Add directive to planner"
                        value={quickTitle}
                        onChange={(e) => setQuickTitle(e.target.value)}
                        placeholder={`Deploy directive to ${
                          state.phaseFilter === 'all' ? 'Afternoon' : state.phaseFilter
                        } runway...`}
                        className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none py-1.5"
                      />
                      <button
                        type="submit"
                        data-testid="demo-planner-quick-add"
                        disabled={!quickTitle.trim()}
                        className="inline-flex items-center gap-1 min-h-[34px] px-3 border border-[var(--vld-accent)]/50 bg-[var(--vld-accent)]/12 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] hover:bg-[var(--vld-accent)]/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5 text-[var(--vld-accent)]" aria-hidden="true" />
                        <span>Deploy</span>
                      </button>
                    </form>

                    {/* Vertical Chrono-Spine Task Runway */}
                    <div className="relative pl-6 sm:pl-7">
                      {/* Continuous Vertical Spine Rail */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-[9px] top-3 bottom-3 w-[1.5px] bg-[var(--border-strong)]/60"
                      />

                      <ul className="space-y-2.5" aria-label="Planned directives">
                        {visibleTasks.map((task) => {
                          const isLockedFx = state.lockFx?.targetId === task.id && task.completed;
                          return (
                            <li key={task.id} className="relative">
                              {/* Dead-Center Spine Node + Hairline Connector */}
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute -left-[19px] sm:-left-[23px] top-1/2 -translate-y-1/2 h-[7px] w-[7px] rotate-45 transition-colors duration-200"
                                style={
                                  task.completed
                                    ? { backgroundColor: 'var(--vld-emerald)' }
                                    : {
                                        backgroundColor: 'var(--vld-well)',
                                        border: `1.5px solid ${PRIORITY_BLADE[task.priority]}`,
                                      }
                                }
                              />
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute -left-[12px] sm:-left-[16px] top-1/2 -translate-y-1/2 w-[12px] sm:w-[16px] h-px bg-[var(--border-strong)]/50"
                              />

                              <div
                                data-testid={`demo-task-${task.id}`}
                                data-done={task.completed ? 'true' : 'false'}
                                className="vld-task-strip flex items-center justify-between gap-2.5 pl-3.5 pr-2.5 sm:pr-3 py-2.5"
                              >
                                {/* Left Priority Color Blade */}
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px]"
                                  style={{
                                    backgroundColor: task.completed
                                      ? 'var(--vld-emerald)'
                                      : PRIORITY_BLADE[task.priority],
                                  }}
                                />

                                {/* 4-Corner Tactical Lock-On Reticle + Razor Optical Sweep */}
                                {isLockedFx && !reducedMotion && (
                                  <>
                                    <span
                                      key={`ret-${state.lockFx?.key}`}
                                      aria-hidden="true"
                                      className="vld-lock-reticle"
                                    />
                                    <span
                                      key={`swp-${state.lockFx?.key}`}
                                      aria-hidden="true"
                                      className="vld-optical-sweep"
                                    />
                                  </>
                                )}

                                {/* Left: Completion Toggle + Title + Metadata */}
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    data-testid={`demo-task-toggle-${task.id}`}
                                    aria-pressed={task.completed}
                                    aria-label={`${task.completed ? 'Reopen' : 'Complete'} ${task.title}`}
                                    onClick={() => handleToggleTask(task.id)}
                                    className="relative inline-flex items-center justify-center w-6 h-6 shrink-0 border transition-colors cursor-pointer"
                                    style={{
                                      borderColor: task.completed
                                        ? 'var(--vld-emerald)'
                                        : PRIORITY_BLADE[task.priority],
                                      backgroundColor: task.completed
                                        ? 'var(--vld-emerald)'
                                        : 'transparent',
                                      color: task.completed ? '#03110B' : 'transparent',
                                    }}
                                  >
                                    {task.completed && <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />}
                                  </button>

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-mono text-[9.5px] font-bold tracking-[0.12em] text-[var(--ink-muted)]">
                                        {task.code}
                                      </span>
                                      <span className="font-mono text-[9.5px] tracking-[0.08em] text-[var(--vld-accent)] vossan-tabular">
                                        {task.timeSlot}
                                      </span>
                                      <span className="hidden sm:inline font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                                        · {task.minutes}M · {task.category}
                                      </span>
                                    </div>
                                    <p
                                      className={`mt-0.5 text-sm font-semibold line-clamp-2 sm:truncate transition-colors ${
                                        task.completed
                                          ? 'line-through text-[var(--ink-muted)]'
                                          : 'text-[var(--ink-primary)]'
                                      }`}
                                    >
                                      {task.title}
                                    </p>
                                  </div>
                                </div>

                                {/* Right: Status or Engage in Focus -> Handoff Button */}
                                <div className="shrink-0 flex items-center gap-2">
                                  {task.completed ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--vld-emerald)] border border-[var(--vld-emerald)]/35 bg-[var(--vld-emerald)]/10">
                                      <span className="h-1.5 w-1.5 bg-[var(--vld-emerald)]" aria-hidden="true" />
                                      <span>LOCKED</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      data-testid={`demo-planner-focus-${task.id}`}
                                      onClick={() => handleEngageTaskInFocus(task)}
                                      className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 sm:px-3 border border-[var(--vld-accent)]/55 bg-[var(--vld-accent)]/10 hover:bg-[var(--vld-accent)]/20 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      <span>Focus</span>
                                      <ArrowRight className="w-3.5 h-3.5 text-[var(--vld-accent)]" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}

                {/* ============================================================ */}
                {/* MODULE 02 · FOCUS (High-Precision Chrono-Reactor Stage)      */}
                {/* ============================================================ */}
                {activeTab === 'focus' && (
                  <div
                    data-testid="demo-stage-focus"
                    data-engaged={state.focusRunning ? 'true' : 'false'}
                    className="vld-focus-stage grid gap-6 lg:grid-cols-12 items-center py-1"
                  >
                    {/* Left: Multi-Layered Precision SVG Chrono-Reactor (6 cols) */}
                    <div className="lg:col-span-6 flex flex-col items-center justify-center gap-3">
                      <div className="relative w-[256px] h-[256px] sm:w-[288px] sm:h-[288px] flex items-center justify-center">
                        <svg
                          viewBox="0 0 280 280"
                          className="w-full h-full"
                          role="img"
                          aria-label={`Chrono-Reactor countdown ${focusMm}:${focusSs}, ${
                            state.focusRunning ? 'engaged' : 'standby'
                          }`}
                        >
                          <defs>
                            <linearGradient id={`${baseId}-reactor-arc`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="var(--vld-accent)" />
                              <stop offset="55%" stopColor="var(--vld-emerald)" />
                              <stop offset="100%" stopColor="var(--vld-signal)" />
                            </linearGradient>
                            <radialGradient id={`${baseId}-reactor-core`} cx="50%" cy="44%" r="56%">
                              <stop
                                offset="0%"
                                stopColor={state.focusRunning ? 'var(--vld-emerald)' : 'var(--vld-accent)'}
                                stopOpacity={state.focusRunning ? '0.18' : '0.09'}
                              />
                              <stop offset="100%" stopColor="var(--vld-well)" stopOpacity="0" />
                            </radialGradient>
                            <radialGradient id={`${baseId}-lens-well`} cx="50%" cy="34%" r="68%">
                              <stop offset="0%" stopColor="var(--surface-elevated)" stopOpacity="0.96" />
                              <stop offset="100%" stopColor="var(--surface-panel)" stopOpacity="0.98" />
                            </radialGradient>
                          </defs>

                          {/* Controlled Centerpiece Internal Illumination */}
                          <circle cx="140" cy="140" r="130" fill={`url(#${baseId}-reactor-core)`} />

                          {/* Outer Beveled Octagonal Armored Housing */}
                          <polygon
                            points="92,10 188,10 270,92 270,188 188,270 92,270 10,188 10,92"
                            fill="var(--surface-panel)"
                            fillOpacity="0.72"
                            stroke="var(--border-strong)"
                            strokeWidth="1.6"
                          />
                          {/* 4 Precision Corner Bolts */}
                          {[
                            [96, 20],
                            [184, 20],
                            [184, 260],
                            [96, 260],
                          ].map(([bx, by], i) => (
                            <rect
                              key={i}
                              x={bx - 2}
                              y={by - 2}
                              width="4"
                              height="4"
                              fill="var(--vld-accent)"
                              fillOpacity="0.65"
                            />
                          ))}

                          {/* Cardinal Numeric Micro-Stamps (00 / 15 / 30 / 45 — clear of cardinal ticks) */}
                          <text x="140" y="20" textAnchor="middle" fill="var(--vld-signal)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="700">00</text>
                          <text x="261" y="142.5" textAnchor="middle" fill="var(--ink-muted)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="700">15</text>
                          <text x="140" y="265" textAnchor="middle" fill="var(--ink-muted)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="700">30</text>
                          <text x="19" y="142.5" textAnchor="middle" fill="var(--ink-muted)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="700">45</text>

                          {/* Counter-Rotating Outer Tactical Reticle (Active when engaged) */}
                          <g
                            className={state.focusRunning && !reducedMotion ? 'vld-spin-cw' : undefined}
                            style={{ transformOrigin: '140px 140px' }}
                          >
                            <circle
                              cx="140"
                              cy="140"
                              r="125"
                              fill="none"
                              stroke={state.focusRunning ? 'var(--vld-emerald)' : 'var(--vld-accent)'}
                              strokeOpacity={state.focusRunning ? '0.72' : '0.32'}
                              strokeWidth="1.25"
                              strokeDasharray="24 14 4 14"
                            />
                          </g>

                          {/* 60 Calibrated Radial Graduation Ticks */}
                          <g>
                            {REACTOR_TICKS.map((t) => (
                              <line
                                key={t.i}
                                x1={t.x1}
                                y1={t.y1}
                                x2={t.x2}
                                y2={t.y2}
                                stroke={
                                  t.isCardinal
                                    ? 'var(--vld-signal)'
                                    : t.isMajor
                                      ? 'var(--vld-accent)'
                                      : 'var(--border-strong)'
                                }
                                strokeWidth={t.isCardinal ? '2.2' : t.isMajor ? '1.4' : '0.85'}
                                strokeOpacity={t.isCardinal ? '0.95' : t.isMajor ? '0.78' : '0.48'}
                              />
                            ))}
                          </g>

                          {/* Recessed Optical Lens Chamber */}
                          <circle
                            cx="140"
                            cy="140"
                            r="98"
                            fill={`url(#${baseId}-lens-well)`}
                            stroke="var(--border-subtle)"
                            strokeWidth="1"
                          />

                          {/* Recessed Progress Track + Full-Charge Animated Remaining Energy Arc */}
                          <circle
                            cx="140"
                            cy="140"
                            r={reactorRadius}
                            fill="none"
                            stroke="var(--surface-subtle)"
                            strokeWidth="7.5"
                          />
                          <circle
                            cx="140"
                            cy="140"
                            r={reactorRadius}
                            fill="none"
                            stroke={`url(#${baseId}-reactor-arc)`}
                            strokeWidth="7.5"
                            strokeLinecap="butt"
                            strokeDasharray={reactorCirc}
                            strokeDashoffset={reactorDashOffset}
                            transform="rotate(-90 140 140)"
                            style={{ transition: 'stroke-dashoffset 320ms linear' }}
                          />

                          {/* Counter-Rotating Inner Target Vernier Ring */}
                          <g
                            className={state.focusRunning && !reducedMotion ? 'vld-spin-ccw' : undefined}
                            style={{ transformOrigin: '140px 140px' }}
                          >
                            <circle
                              cx="140"
                              cy="140"
                              r="78"
                              fill="none"
                              stroke="var(--vld-accent)"
                              strokeOpacity={state.focusRunning ? '0.62' : '0.32'}
                              strokeWidth="1.1"
                              strokeDasharray="10 8 2 8"
                            />
                            <polygon points="140,60 144,66 140,72 136,66" fill="var(--vld-signal)" />
                          </g>

                          {/* Inner Specular Glass Ring */}
                          <circle
                            cx="140"
                            cy="140"
                            r="68"
                            fill="none"
                            stroke="var(--border-subtle)"
                            strokeWidth="1"
                          />
                        </svg>

                        {/* Center High-Contrast HUD Readout */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                          <span className="font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-[var(--ink-muted)]">
                            CHRONO-REACTOR
                          </span>
                          <span
                            data-testid="demo-focus-readout"
                            className="mt-1 font-hud text-[36px] sm:text-[42px] font-bold tracking-[0.04em] text-[var(--ink-primary)] vossan-tabular leading-none"
                          >
                            {focusMm}:{focusSs}
                          </span>
                          <span
                            data-testid="demo-focus-status"
                            className="mt-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em]"
                            style={{
                              color: state.focusRunning ? 'var(--vld-emerald)' : 'var(--vld-accent)',
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="h-2 w-2"
                              style={{
                                backgroundColor: state.focusRunning
                                  ? 'var(--vld-emerald)'
                                  : 'var(--vld-accent)',
                              }}
                            />
                            <span>{state.focusRunning ? 'ENGAGED' : 'STANDBY'}</span>
                          </span>
                        </div>
                      </div>

                      {/* Subtle Reactor Telemetry Footnote */}
                      <div className="vld-focus-peripheral inline-flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        <span className="h-1.5 w-1.5 bg-[var(--vld-emerald)]" aria-hidden="true" />
                        <span>SYNC BONUS +25 XP · ZERO DISTRACTION LOCK</span>
                      </div>
                    </div>

                    {/* Right: Linked Objective Lock-On + Tactical Presets + Engage CTA (6 cols) */}
                    <div className="lg:col-span-6 space-y-4">
                      {/* Linked Objective Plate (Dynamically mirrors task from 01 · PLANNER) */}
                      <div className="vld-plate vld-plate-chamfer p-4 border-l-[3px] border-l-[var(--vld-accent)]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--vld-accent)]">
                            <span className="h-2 w-2 rotate-45 bg-[var(--vld-accent)]" aria-hidden="true" />
                            <span>LOCKED OBJECTIVE · {state.focusTaskCode}</span>
                          </span>
                          <span className="font-mono text-[10px] text-[var(--ink-muted)] vossan-tabular">
                            {state.focusPresetMin}M BLOCK
                          </span>
                        </div>
                        <p
                          data-testid="demo-focus-task-title"
                          className="mt-2 font-display text-base sm:text-lg font-bold text-[var(--ink-primary)] leading-snug"
                        >
                          {state.focusTaskTitle}
                        </p>
                      </div>

                      {/* Peripheral Telemetry & Presets (Visibly dims when Focus is engaged) */}
                      <div className="vld-focus-peripheral space-y-3">
                        <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)] vossan-tabular">
                          <span>TODAY LOGGED</span>
                          <span className="font-bold text-[var(--ink-primary)]">
                            {Math.floor(state.focusTodayMin / 60)}H {String(state.focusTodayMin % 60).padStart(2, '0')}M · {state.focusSessions} SESSIONS
                          </span>
                        </div>

                        {/* 15M / 25M / 45M Tactical Presets */}
                        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Focus duration presets">
                          {FOCUS_PRESETS.map((min) => {
                            const activePreset = state.focusPresetMin === min;
                            return (
                              <button
                                key={min}
                                type="button"
                                data-testid={`demo-focus-preset-${min}`}
                                aria-pressed={activePreset}
                                onClick={() => handleSelectFocusPreset(min)}
                                className="min-h-[40px] px-3 font-mono text-xs font-bold uppercase tracking-[0.12em] border transition-colors cursor-pointer"
                                style={{
                                  borderColor: activePreset ? 'var(--vld-accent)' : 'var(--border-strong)',
                                  backgroundColor: activePreset
                                    ? 'color-mix(in srgb, var(--vld-accent) 14%, transparent)'
                                    : 'var(--surface-panel)',
                                  color: activePreset ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                                }}
                              >
                                {min}M
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Single Razor-Sharp Focal CTA + Reset */}
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          data-testid="demo-focus-toggle"
                          onClick={handleToggleFocus}
                          className="vossan-focal-cta min-h-[44px] px-6 text-xs"
                        >
                          {state.focusRunning ? (
                            <>
                              <Pause className="w-4 h-4" aria-hidden="true" />
                              <span>Pause Reactor</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4" aria-hidden="true" />
                              <span>Engage Focus</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          data-testid="demo-focus-reset"
                          onClick={handleResetFocus}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 border border-[var(--border-strong)] bg-[var(--surface-panel)] hover:border-[var(--vld-accent)] font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[var(--vld-accent)]" aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ============================================================ */}
                {/* MODULE 03 · HABITS (Tactical Cadence Deck + 35D Matrix)      */}
                {/* ============================================================ */}
                {activeTab === 'habits' && (
                  <div
                    data-testid="demo-stage-habits"
                    className="grid gap-5 lg:grid-cols-12 items-start"
                  >
                    {/* Left: Tactical Cadence Armor Strips (7 cols) */}
                    <div className="lg:col-span-7 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                          CADENCE DECK · ARM LATCHES (+20 XP)
                        </span>
                        <span className="font-mono text-[10.5px] font-bold text-[var(--vld-emerald)] vossan-tabular shrink-0">
                          {telemetry.doneHabits}/{state.habits.length} LOCKED
                        </span>
                      </div>

                      <ul className="space-y-2.5" aria-label="Daily habits">
                        {state.habits.map((habit) => {
                          const pct = Math.min(100, Math.round((habit.current / habit.target) * 100));
                          const isLockedFx = state.lockFx?.targetId === habit.id && habit.done;
                          const latchLabel = habit.done
                            ? 'LOCKED'
                            : habit.kind === 'quantitative'
                              ? `+${habit.step ?? 1} ${habit.unit ?? ''}`.trim()
                              : 'ARM';
                          return (
                            <li
                              key={habit.id}
                              data-testid={`demo-habit-${habit.id}`}
                              data-done={habit.done ? 'true' : 'false'}
                              className="vld-task-strip flex items-center justify-between gap-3 px-3.5 py-2.5"
                            >
                              {/* Left Status Blade */}
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute left-0 top-0 bottom-0 w-[3px]"
                                style={{
                                  backgroundColor: habit.done ? 'var(--vld-emerald)' : 'var(--vld-accent)',
                                }}
                              />

                              {/* Lock-On Reticle + Optical Confirmation Sweep */}
                              {isLockedFx && !reducedMotion && (
                                <>
                                  <span
                                    key={`hret-${state.lockFx?.key}`}
                                    aria-hidden="true"
                                    className="vld-lock-reticle"
                                  />
                                  <span
                                    key={`hswp-${state.lockFx?.key}`}
                                    aria-hidden="true"
                                    className="vld-optical-sweep"
                                  />
                                </>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0"
                                    style={{
                                      backgroundColor: habit.done ? 'var(--vld-emerald)' : 'var(--vld-accent)',
                                    }}
                                  />
                                  <span className="font-mono text-[9.5px] font-bold tracking-[0.12em] text-[var(--ink-muted)]">
                                    {habit.code}
                                  </span>
                                  <span className="font-mono text-[9.5px] text-[var(--ink-muted)]">
                                    · {habit.schedule}
                                  </span>
                                  <span
                                    data-testid={`demo-habit-streak-${habit.id}`}
                                    className="ml-auto sm:ml-1 font-mono text-[10px] font-bold text-[var(--vld-signal)] vossan-tabular"
                                  >
                                    {habit.streak}D
                                  </span>
                                </div>
                                <p className="mt-1 text-sm font-semibold text-[var(--ink-primary)] truncate">
                                  {habit.name}
                                </p>
                                {habit.kind === 'quantitative' && (
                                  <div className="mt-1.5 flex items-center gap-2">
                                    <div className="h-[4px] flex-1 max-w-[140px] bg-[var(--border-subtle)] overflow-hidden">
                                      <div
                                        className="h-full transition-all duration-200"
                                        style={{
                                          width: `${pct}%`,
                                          backgroundColor: habit.done ? 'var(--vld-emerald)' : 'var(--vld-accent)',
                                        }}
                                      />
                                    </div>
                                    <span className="font-mono text-[9.5px] font-semibold text-[var(--ink-secondary)] vossan-tabular">
                                      {habit.current}/{habit.target} {habit.unit}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Mechanical Arming Latch */}
                              <button
                                type="button"
                                data-testid={`demo-habit-latch-${habit.id}`}
                                data-locked={habit.done ? 'true' : 'false'}
                                aria-pressed={habit.done}
                                onClick={() => handleArmHabit(habit.id)}
                                className="vld-arm-latch shrink-0"
                              >
                                {habit.done && <Check className="w-3.5 h-3.5 stroke-[2.6]" aria-hidden="true" />}
                                <span>{latchLabel}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Right: Finely Proportioned Live 35-Day Telemetry Matrix (5 cols) */}
                    <div className="lg:col-span-5 vld-plate vld-plate-chamfer p-4 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-primary)]">
                            35-DAY CADENCE MATRIX
                          </p>
                          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)] mt-0.5">
                            5-WEEK TELEMETRY SCOPE
                          </p>
                        </div>
                        <span className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border border-[var(--vld-emerald)]/40 bg-[var(--vld-emerald)]/10 text-[var(--vld-emerald)] vossan-tabular">
                          TODAY {telemetry.doneHabits}/{state.habits.length}
                        </span>
                      </div>

                      {/* Constrained Precision Micro-Grid */}
                      <div className="max-w-[272px] mx-auto space-y-1.5 py-1">
                        {/* Day-of-Week Column Header */}
                        <div className="grid grid-cols-[24px_repeat(7,minmax(0,1fr))] gap-1.5 items-center">
                          <span aria-hidden="true" />
                          {MATRIX_DAYS.map((d, idx) => (
                            <span
                              key={idx}
                              className="text-center font-mono text-[9px] font-bold text-[var(--ink-muted)]"
                            >
                              {d}
                            </span>
                          ))}
                        </div>

                        {/* 5×7 Micro-Grid with Week Indices */}
                        <div
                          className="space-y-1.5"
                          role="img"
                          aria-label={`35-day habit cadence matrix, today intensity level ${telemetry.todayHeat} of 4`}
                        >
                          {[0, 1, 2, 3, 4].map((weekIdx) => (
                            <div
                              key={weekIdx}
                              className="grid grid-cols-[24px_repeat(7,minmax(0,1fr))] gap-1.5 items-center"
                            >
                              <span className="font-mono text-[9px] text-[var(--ink-muted)] vossan-tabular">
                                W{weekIdx + 1}
                              </span>
                              {[0, 1, 2, 3, 4, 5, 6].map((dayIdx) => {
                                const cellIdx = weekIdx * 7 + dayIdx;
                                const isToday = cellIdx === DEMO_HEATMAP.length - 1;
                                const val = isToday ? telemetry.todayHeat : DEMO_HEATMAP[cellIdx];
                                return (
                                  <span
                                    key={dayIdx}
                                    data-testid={isToday ? 'demo-heatmap-today' : undefined}
                                    data-heat={val}
                                    data-today={isToday ? 'true' : undefined}
                                    title={isToday ? `Today: level ${val}/4` : `Day ${cellIdx + 1}: level ${val}/4`}
                                    className="vld-heat-cell"
                                  />
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Sharp Intensity Legend + Summary Telemetry Row */}
                      <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                        <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-[var(--ink-muted)]">
                          <span>INTENSITY RAMP</span>
                          <div className="flex items-center gap-1">
                            <span>0</span>
                            {[0, 1, 2, 3, 4].map((lvl) => (
                              <span
                                key={lvl}
                                data-heat={lvl}
                                className="vld-heat-cell w-2.5 h-2.5"
                              />
                            ))}
                            <span>4</span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[10px] vossan-tabular">
                          <div className="px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/45 flex items-center justify-between">
                            <span className="text-[var(--ink-muted)]">35D RATE</span>
                            <span className="font-bold text-[var(--vld-emerald)]">{telemetry.matrixRatePct}%</span>
                          </div>
                          <div className="px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/45 flex items-center justify-between">
                            <span className="text-[var(--ink-muted)]">STREAK</span>
                            <span className="font-bold text-[var(--ink-primary)]">{telemetry.streakDays}D</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            </div>
          </div>
        </div>
      </div>

      {/* Clean Launch Bar Below Terminal */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <p className="inline-flex items-center gap-2 font-mono text-[11px] text-[var(--ink-secondary)]">
          <span className="h-2 w-2 bg-[var(--vld-emerald)] shrink-0" aria-hidden="true" />
          <span>100% local-first in your browser · Zero account required · Demo resets on reload</span>
        </p>
        <button
          type="button"
          data-testid="demo-enter-workspace"
          onClick={onLaunch}
          className="vossan-focal-cta min-h-[44px] px-6 text-xs shrink-0"
        >
          <span>Enter Full Workspace</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
