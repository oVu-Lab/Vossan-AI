import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { KineticNumber, RpgTrailingXpBar } from '../design-system/KineticNumber';
import { emitMechaVfx, MechaVfxLayer } from '../design-system/MechaVfxLayer';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { DEMO_HEATMAP } from './demoData';

type DemoModuleId = 'planner' | 'focus' | 'habits';

interface DemoTask {
  id: string;
  title: string;
  block: 'AM' | 'PM' | 'EV';
  hour: number; // 6..23
  timeLabel: string;
  mins: number;
  priority: 'high' | 'medium' | 'low';
  done: boolean;
}

interface DemoHabit {
  id: string;
  name: string;
  cadence: string;
  kind: 'binary' | 'quantitative';
  current: number;
  target: number;
  unit?: string;
  streak: number;
}

const MODULES: ReadonlyArray<{ id: DemoModuleId; code: string; label: string }> = [
  { id: 'planner', code: '01', label: 'PLANNER' },
  { id: 'focus', code: '02', label: 'FOCUS' },
  { id: 'habits', code: '03', label: 'HABITS' },
];

const INITIAL_TASKS: DemoTask[] = [
  {
    id: 't1',
    title: 'Ship API latency benchmarks',
    block: 'AM',
    hour: 8.5,
    timeLabel: '08:30',
    mins: 45,
    priority: 'high',
    done: true,
  },
  {
    id: 't2',
    title: 'Design system contrast audit',
    block: 'AM',
    hour: 10.5,
    timeLabel: '10:30',
    mins: 25,
    priority: 'high',
    done: false,
  },
  {
    id: 't3',
    title: 'Draft Q3 architecture RFC',
    block: 'PM',
    hour: 15.5,
    timeLabel: '15:30',
    mins: 45,
    priority: 'medium',
    done: false,
  },
  {
    id: 't4',
    title: 'Evening shutdown & review',
    block: 'EV',
    hour: 20.0,
    timeLabel: '20:00',
    mins: 15,
    priority: 'low',
    done: false,
  },
];

const INITIAL_HABITS: DemoHabit[] = [
  { id: 'h1', name: 'Deep Work Sprint', cadence: 'DAILY · 09:00', kind: 'binary', current: 1, target: 1, streak: 14 },
  { id: 'h2', name: 'Hydration Protocol', cadence: 'DAILY · 3L TARGET', kind: 'quantitative', current: 2, target: 3, unit: 'L', streak: 9 },
  { id: 'h3', name: 'Zone-2 Mobility', cadence: 'WEEKDAYS · 25M', kind: 'binary', current: 0, target: 1, streak: 6 },
  { id: 'h4', name: 'Zero-Screen Wind-Down', cadence: 'DAILY · 22:00', kind: 'binary', current: 0, target: 1, streak: 11 },
];

const NOW_HOUR = 13.25; // 13:15 — intentionally clear of all task pips (8.5, 10.5, 15.5, 20.0)
const RULER_START = 6;
const RULER_END = 23;

// Precomputed 60 precision radial ticks for the Focus Chrono-Reactor (viewBox 0 0 260 260, center 130,130)
// Cardinal labels sit at r=82 while ticks sit at r=98..108 -> >= 12px radial clearance
const REACTOR_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const cardinal = i % 15 === 0;
  const major = i % 5 === 0;
  const r1 = cardinal ? 95 : major ? 99 : 102;
  const r2 = 108;
  return {
    i,
    cardinal,
    major,
    x1: +(130 + Math.cos(rad) * r1).toFixed(2),
    y1: +(130 + Math.sin(rad) * r1).toFixed(2),
    x2: +(130 + Math.cos(rad) * r2).toFixed(2),
    y2: +(130 + Math.sin(rad) * r2).toFixed(2),
  };
});

const CARDINAL_STAMPS = [
  { label: '0%', x: 130, y: 68 },
  { label: '25%', x: 192, y: 134 },
  { label: '50%', x: 130, y: 199 },
  { label: '75%', x: 68, y: 134 },
];

const PRIORITY_COLOR: Record<DemoTask['priority'], string> = {
  high: 'var(--endfield-signal)',
  medium: 'var(--endfield-accent)',
  low: 'var(--ink-muted)',
};

const EMERALD_RAMP = [
  'var(--vossan-l1-well)',
  'color-mix(in srgb, var(--endfield-accent) 22%, var(--vossan-l1-well))',
  'color-mix(in srgb, var(--endfield-accent) 46%, var(--vossan-l1-well))',
  'color-mix(in srgb, var(--endfield-accent) 74%, var(--vossan-l1-well))',
  'var(--endfield-accent)',
];

const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const baseId = useId();
  const reducedMotion = useReducedMotionSafe();

  const [activeTab, setActiveTab] = useState<DemoModuleId>('planner');
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [sfxEnabled, setSfxEnabled] = useState(true);

  const [tasks, setTasks] = useState<DemoTask[]>(INITIAL_TASKS);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [habits, setHabits] = useState<DemoHabit[]>(INITIAL_HABITS);

  const [xp, setXp] = useState(1420);
  const [xpPulse, setXpPulse] = useState<{ id: number; label: string } | null>(null);
  const [lockFxId, setLockFxId] = useState<string | null>(null);

  const [lockedTaskTitle, setLockedTaskTitle] = useState<string>(INITIAL_TASKS[1].title);
  const [focusPresetMin, setFocusPresetMin] = useState<15 | 25 | 45>(25);
  const [focusSec, setFocusSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  const lockFxTimer = useRef<number | null>(null);
  const xpPulseTimer = useRef<number | null>(null);
  const pulseCounter = useRef(1);

  const playSfx = useCallback(
    (cue: 'toggle' | 'complete' | 'navigate') => {
      if (!sfxEnabled) return;
      playInterfaceSound(cue);
    },
    [sfxEnabled],
  );

  const triggerLockFx = useCallback((id: string) => {
    setLockFxId(id);
    if (lockFxTimer.current) window.clearTimeout(lockFxTimer.current);
    lockFxTimer.current = window.setTimeout(() => setLockFxId(null), 500);
  }, []);

  const triggerXpPulse = useCallback((label: string | null) => {
    if (xpPulseTimer.current) window.clearTimeout(xpPulseTimer.current);
    if (!label) {
      setXpPulse(null);
      return;
    }
    const id = pulseCounter.current++;
    setXpPulse({ id, label });
    xpPulseTimer.current = window.setTimeout(() => setXpPulse(null), 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (lockFxTimer.current) window.clearTimeout(lockFxTimer.current);
      if (xpPulseTimer.current) window.clearTimeout(xpPulseTimer.current);
    };
  }, []);

  // Live countdown interval for Focus Reactor
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          setXp((x) => x + 30);
          triggerXpPulse('+30 XP');
          return focusPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, focusPresetMin, triggerXpPulse]);

  const selectTab = (next: DemoModuleId) => {
    if (next === activeTab) return;
    const curIdx = MODULES.findIndex((m) => m.id === activeTab);
    const nextIdx = MODULES.findIndex((m) => m.id === next);
    setTabDir(nextIdx >= curIdx ? 1 : -1);
    setLockFxId(null); // Never replay lockFx on tab switch
    setActiveTab(next);
    playSfx('navigate');
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = MODULES.findIndex((m) => m.id === activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectTab(MODULES[(idx + 1) % MODULES.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectTab(MODULES[(idx - 1 + MODULES.length) % MODULES.length].id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectTab(MODULES[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectTab(MODULES[MODULES.length - 1].id);
    }
  };

  const handleToggleTask = (task: DemoTask, event: React.MouseEvent<HTMLButtonElement>) => {
    const willComplete = !task.done;
    const rect = event.currentTarget.getBoundingClientRect();
    const updatedTasks = tasks.map((t) => (t.id === task.id ? { ...t, done: willComplete } : t));
    setTasks(updatedTasks);
    if (willComplete && task.title === lockedTaskTitle) {
      const nextOpen = updatedTasks.find((t) => !t.done);
      if (nextOpen) setLockedTaskTitle(nextOpen.title);
    }
    if (willComplete) {
      setXp((x) => x + 15);
      triggerLockFx(task.id);
      triggerXpPulse('+15 XP');
      playSfx('complete');
      emitMechaVfx({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        color: '#22C55E',
        xpLabel: '+15 XP',
      });
    } else {
      setXp((x) => Math.max(0, x - 15));
      triggerXpPulse(null);
      playSfx('toggle');
    }
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    const nextTask: DemoTask = {
      id: `t-${Date.now()}`,
      title,
      block: 'PM',
      hour: 17.0,
      timeLabel: '17:00',
      mins: 25,
      priority: 'medium',
      done: false,
    };
    setTasks((prev) => [...prev, nextTask]);
    setNewTaskTitle('');
    playSfx('toggle');
  };

  const handleHandoffToFocus = (task: DemoTask) => {
    setLockedTaskTitle(task.title);
    const preset: 15 | 25 | 45 = task.mins <= 15 ? 15 : task.mins >= 40 ? 45 : 25;
    setFocusPresetMin(preset);
    setFocusSec(preset * 60);
    setFocusRunning(false);
    selectTab('focus');
  };

  const handleHabitAction = (habit: DemoHabit, event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const wasDone = habit.current >= habit.target;
    const nextCurrent =
      habit.kind === 'quantitative'
        ? wasDone
          ? 0
          : Math.min(habit.target, habit.current + 1)
        : wasDone
          ? 0
          : 1;
    const nowDone = nextCurrent >= habit.target;

    setHabits((prev) =>
      prev.map((h) =>
        h.id === habit.id
          ? {
              ...h,
              current: nextCurrent,
              streak: nowDone && !wasDone ? h.streak + 1 : !nowDone && wasDone ? Math.max(0, h.streak - 1) : h.streak,
            }
          : h,
      ),
    );

    if (nowDone && !wasDone) {
      setXp((x) => x + 20);
      triggerLockFx(habit.id);
      triggerXpPulse('+20 XP');
      playSfx('complete');
      emitMechaVfx({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        color: '#22C55E',
        xpLabel: '+20 XP',
      });
    } else if (!nowDone && wasDone) {
      setXp((x) => Math.max(0, x - 20));
      triggerXpPulse(null);
      playSfx('toggle');
    } else {
      playSfx('toggle');
    }
  };

  const handleReset = () => {
    setTasks(INITIAL_TASKS);
    setHabits(INITIAL_HABITS);
    setXp(1420);
    setXpPulse(null);
    setLockFxId(null);
    setLockedTaskTitle(INITIAL_TASKS[1].title);
    setFocusPresetMin(25);
    setFocusSec(25 * 60);
    setFocusRunning(false);
    playSfx('toggle');
  };

  const level = Math.floor(xp / 200) + 5;
  const levelPct = Math.round(((xp % 200) / 200) * 100);
  const completedHabits = habits.filter((h) => h.current >= h.target).length;
  const streakCount = 14 + (completedHabits >= 3 ? 1 : 0);

  const blockLoads = useMemo(() => {
    const blocks: Array<'AM' | 'PM' | 'EV'> = ['AM', 'PM', 'EV'];
    return blocks.map((b) => {
      const list = tasks.filter((t) => t.block === b);
      const done = list.filter((t) => t.done).length;
      return {
        block: b,
        done,
        total: list.length,
        pct: list.length ? Math.round((done / list.length) * 100) : 0,
      };
    });
  }, [tasks]);

  const focusMm = String(Math.floor(focusSec / 60)).padStart(2, '0');
  const focusSs = String(focusSec % 60).padStart(2, '0');
  const focusRatio = focusSec / (focusPresetMin * 60);
  const arcRadius = 86;
  const arcCirc = 2 * Math.PI * arcRadius;

  const todayHeatLevel = Math.min(4, Math.round((completedHabits / Math.max(1, habits.length)) * 4));

  return (
    <div
      data-testid="welcome-cockpit-demo"
      className="vossan-cockpit-stage mt-8"
    >
      <MechaVfxLayer />
      {/* Top Optical Edge */}
      <div aria-hidden="true" className="endfield-optical-edge absolute top-0 left-0 right-0" />

      {/* 1. Top Slanted Graphic Header Strip (Open Stage — No Nested Cards) */}
      <div className="relative z-10 px-3 sm:px-7 py-2.5 sm:py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          <span className="hidden sm:inline-flex vossan-slanted-slab font-hud text-xs sm:text-sm font-black tracking-[0.14em] uppercase shrink-0">
            <span>VOSSAN // OS</span>
          </span>

          {/* Live LV + Rolling XP + RPG Trailing Bar */}
          <div className="flex items-center gap-3 min-w-[180px] sm:min-w-[240px]">
            <div className="flex items-baseline gap-1.5 shrink-0">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                LV {String(level).padStart(2, '0')}
              </span>
              <KineticNumber
                value={xp}
                className="font-hud text-base sm:text-lg font-black text-[var(--ink-primary)] vossan-tabular"
              />
              <span className="font-mono text-[10px] text-[var(--ink-muted)]">XP</span>
            </div>
            <RpgTrailingXpBar
              percent={levelPct}
              label={`Demo level ${level} progress`}
              className="hidden sm:block w-24 sm:w-32 shrink-0"
            />
            {xpPulse && (
              <span
                key={xpPulse.id}
                data-testid="demo-xp-pulse"
                className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.1em] px-1.5 py-0.5 bg-[var(--signal-emerald)] text-[#08090D] -skew-x-12 shrink-0"
              >
                {xpPulse.label}
              </span>
            )}
          </div>
        </div>

        {/* Right Telemetry: Streak + Reset + SFX */}
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--endfield-signal)] vossan-tabular pr-2 border-r border-[var(--border-subtle)]">
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{streakCount}D<span className="hidden sm:inline"> STREAK</span></span>
          </span>
          <button
            type="button"
            data-testid="demo-sfx-toggle"
            aria-pressed={sfxEnabled}
            onClick={() => {
              const next = !sfxEnabled;
              setSfxEnabled(next);
              if (next) playInterfaceSound('toggle');
            }}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
          >
            {sfxEnabled ? <Volume2 className="w-3.5 h-3.5 text-[var(--endfield-accent)]" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">SFX {sfxEnabled ? 'ON' : 'OFF'}</span>
          </button>
          <button
            type="button"
            data-testid="demo-reset"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--endfield-accent)] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* 2. Bold Slanted Module Switcher (01 PLANNER / 02 FOCUS / 03 HABITS) */}
      <div className="relative z-10 px-4 sm:px-7 pt-4 pb-3 border-b border-[var(--border-subtle)]/80 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Interactive Game-OS Demo Modules"
          onKeyDown={handleTabKeyDown}
          className="inline-flex flex-wrap items-center gap-1.5 sm:gap-3"
        >
          {MODULES.map((mod) => {
            const selected = activeTab === mod.id;
            return (
              <button
                key={mod.id}
                id={`${baseId}-tab-${mod.id}`}
                type="button"
                role="tab"
                data-testid={`demo-tab-${mod.id}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(mod.id)}
                className={`relative px-2.5 sm:px-5 py-2 sm:py-2.5 -skew-x-12 font-hud text-[11px] sm:text-sm font-black tracking-[0.09em] sm:tracking-[0.12em] uppercase transition-colors cursor-pointer ${
                  selected
                    ? 'text-[var(--vossan-l3-focal-ink)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="welcome-demo-active-tab"
                    transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
                    aria-hidden="true"
                    className="absolute inset-0 bg-[var(--vossan-l3-focal)] border-l-[3.5px] border-l-[var(--endfield-signal)]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2 skew-x-12">
                  <span className={selected ? 'opacity-80' : 'text-[var(--endfield-accent)]'}>{mod.code}</span>
                  <span>{mod.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          INTERACTIVE SANDBOX · CLICK TO TEST
        </span>
      </div>

      {/* 3. Open-Stage Playable Module Viewport (Zero Nested Boxes, 180ms Shutter Reveal) */}
      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        className="relative z-10 px-4 sm:px-7 py-3 sm:py-5 min-h-[300px]"
      >
        <motion.div
          key={activeTab}
          initial={reducedMotion ? false : { opacity: 0, x: tabDir * 14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* MODULE 01 · PLANNER */}
          {activeTab === 'planner' && (
            <div className="space-y-4">
              {/* Integrated 06:00–23:00 SVG Flight-Time Chrono-Ruler + AM/PM/EV Load Bars */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    TODAY'S TIMELINE · 06:00 — 23:00
                  </span>
                  <div className="flex items-center gap-4">
                    {blockLoads.map((b) => (
                      <div key={b.block} className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase">
                        <span className="text-[var(--ink-muted)] font-bold">{b.block}</span>
                        <span className="w-10 h-1.5 bg-[var(--vossan-l1-well)] border border-[var(--border-strong)]/45 overflow-hidden inline-block">
                          <span
                            className="block h-full bg-[var(--endfield-accent)] transition-all duration-200"
                            style={{ width: `${b.pct}%` }}
                          />
                        </span>
                        <span className="text-[var(--ink-primary)] vossan-tabular">
                          {b.done}/{b.total}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mobile 390px Focused Active Window Strip (replaces shrunk 17h ruler) */}
                <div className="sm:hidden flex items-center justify-between gap-2 py-2 px-3 bg-[var(--vossan-l1-well)] border border-[var(--border-subtle)] font-mono text-[10.5px]">
                  <span className="inline-flex items-center gap-1.5 font-extrabold uppercase tracking-[0.12em] text-[var(--endfield-signal)]">
                    <span className="h-2 w-2 bg-[var(--endfield-signal)]" aria-hidden="true" />
                    NOW 13:15
                  </span>
                  <span className="text-[var(--ink-secondary)] uppercase tracking-[0.08em]">
                    {tasks.filter((t) => t.done).length}/{tasks.length} CLEARED
                  </span>
                </div>

                <svg
                  viewBox="0 0 850 58"
                  className="hidden sm:block w-full h-[54px] overflow-visible"
                  role="img"
                  aria-label="Daily timeline from 06:00 to 23:00 with scheduled missions and current time marker"
                >
                  {/* Baseline rail */}
                  <line x1="16" y1="28" x2="834" y2="28" stroke="var(--border-strong)" strokeWidth="1.2" />
                  {/* Hourly ticks 06..23 */}
                  {Array.from({ length: RULER_END - RULER_START + 1 }, (_, idx) => {
                    const hr = RULER_START + idx;
                    const x = 16 + (idx / (RULER_END - RULER_START)) * 818;
                    const major = hr % 3 === 0;
                    return (
                      <g key={hr}>
                        <line
                          x1={x}
                          y1={major ? 18 : 23}
                          x2={x}
                          y2={major ? 35 : 32}
                          stroke={major ? 'var(--ink-secondary)' : 'var(--border-strong)'}
                          strokeWidth={major ? '1.3' : '0.8'}
                          strokeOpacity={major ? '0.85' : '0.5'}
                        />
                        {major && (
                          <text
                            x={x}
                            y="50"
                            textAnchor="middle"
                            fontFamily="var(--font-mono)"
                            fontSize="9.5"
                            fill="var(--ink-muted)"
                          >
                            {String(hr).padStart(2, '0')}:00
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Diamond Task Pips */}
                  {tasks.map((t) => {
                    const ratio = Math.max(0, Math.min(1, (t.hour - RULER_START) / (RULER_END - RULER_START)));
                    const cx = 16 + ratio * 818;
                    return (
                      <polygon
                        key={t.id}
                        points={`${cx},21 ${cx + 6},28 ${cx},35 ${cx - 6},28`}
                        fill={t.done ? 'var(--signal-emerald)' : PRIORITY_COLOR[t.priority]}
                        stroke="var(--vossan-l0-void)"
                        strokeWidth="1.2"
                      />
                    );
                  })}

                  {/* NOW Needle (13:15 — guaranteed non-overlapping with all task pips) */}
                  {(() => {
                    const nowX = 16 + ((NOW_HOUR - RULER_START) / (RULER_END - RULER_START)) * 818;
                    return (
                      <g data-testid="demo-ruler-now">
                        <line
                          x1={nowX}
                          y1="8"
                          x2={nowX}
                          y2="38"
                          stroke="var(--endfield-signal)"
                          strokeWidth="2"
                        />
                        <rect
                          x={nowX - 18}
                          y="0"
                          width="36"
                          height="13"
                          fill="var(--endfield-signal)"
                        />
                        <text
                          x={nowX}
                          y="9.5"
                          textAnchor="middle"
                          fontFamily="var(--font-mono)"
                          fontSize="8.5"
                          fontWeight="800"
                          fill="#FFFFFF"
                        >
                          NOW
                        </text>
                      </g>
                    );
                  })()}
                </svg>
              </div>

              {/* Sleek 1-Line Inline Deploy Input */}
              <form onSubmit={handleAddTask} className="vossan-command-well flex items-center gap-2.5 px-3 py-2">
                <span className="font-mono text-xs font-bold text-[var(--endfield-accent)] shrink-0">+ DEPLOY</span>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Deploy mission…"
                  aria-label="New mission title"
                  data-testid="demo-planner-input"
                  className="flex-1 min-w-0 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none py-1"
                />
                <button
                  type="submit"
                  data-testid="demo-planner-add"
                  className="chamfer-xs inline-flex items-center gap-1 min-h-[34px] px-3.5 font-mono text-[11px] font-extrabold uppercase tracking-[0.1em] border border-[var(--endfield-accent)]/70 border-l-[3px] border-l-[var(--endfield-signal)] bg-[var(--vossan-l1-well)] text-[var(--ink-primary)] hover:bg-[var(--endfield-accent)] hover:text-[var(--vossan-l3-focal-ink)] active:translate-y-[1px] transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ADD</span>
                </button>
              </form>

              {/* Unboxed Chrono-Spine Task Strips (Dead-Center 0.0px Spine Alignment) */}
              <div className="relative pl-6 space-y-2">
                {/* Vertical Spine Rail at left=6px */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[6px] top-3 bottom-3 w-[1.5px] bg-[var(--border-strong)]"
                />

                {tasks.map((task) => {
                  const isFlashing = lockFxId === task.id;
                  return (
                    <div
                      key={task.id}
                      data-testid={`demo-task-${task.id}`}
                      data-completed={task.done ? 'true' : 'false'}
                      data-just-completed={isFlashing ? 'true' : undefined}
                      className={`vossan-cockpit-row relative flex items-center justify-between gap-3 pl-4 pr-3 py-3 border-l-[3px] transition-colors ${
                        task.done
                          ? 'border-l-[var(--signal-emerald)] bg-[var(--signal-emerald)]/8'
                          : 'border-l-[var(--endfield-accent)] bg-[var(--surface-panel)]/55 hover:bg-[var(--surface-elevated)]/80'
                      }`}
                    >
                      {/* Dead-Center Spine Node Pip (left: -21px + width 7px -> center at 6.5px on spine) */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -left-[21.5px] top-1/2 -translate-y-1/2 h-[7px] w-[7px] rotate-45"
                        style={{
                          backgroundColor: task.done ? 'var(--signal-emerald)' : PRIORITY_COLOR[task.priority],
                        }}
                      />

                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          data-testid={`demo-task-toggle-${task.id}`}
                          aria-pressed={task.done}
                          aria-label={`${task.done ? 'Undo' : 'Complete'} ${task.title}`}
                          onClick={(e) => handleToggleTask(task, e)}
                          className={`w-5 h-5 shrink-0 inline-flex items-center justify-center border transition-colors cursor-pointer ${
                            task.done
                              ? 'bg-[var(--signal-emerald)] border-[var(--signal-emerald)] text-[#08090D]'
                              : 'border-[var(--border-strong)] hover:border-[var(--endfield-accent)] bg-transparent'
                          }`}
                        >
                          {task.done && <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />}
                        </button>

                        <span className="font-mono text-[11px] font-bold text-[var(--ink-muted)] vossan-tabular shrink-0">
                          {task.timeLabel}
                        </span>

                        <span
                          className={`font-display text-sm sm:text-[15px] font-bold truncate ${
                            task.done ? 'text-[var(--ink-secondary)] opacity-75' : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {task.title}
                        </span>

                        <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] shrink-0">
                          {task.mins}M · {task.block}
                        </span>
                      </div>

                      {/* Explicit XP Bounty + Machined FOCUS ▶ Handoff Switch (Rationed Neon) */}
                      {!task.done && (
                        <div className="shrink-0 flex items-center gap-2">
                          <span className="hidden sm:inline font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--signal-emerald)] vossan-tabular">
                            +15 XP
                          </span>
                          <button
                            type="button"
                            data-testid={`demo-task-focus-${task.id}`}
                            onClick={() => handleHandoffToFocus(task)}
                            className="chamfer-xs shrink-0 inline-flex items-center gap-1.5 min-h-[32px] px-3 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.12em] border border-[var(--endfield-accent)]/60 bg-[var(--vossan-l1-well)] text-[var(--endfield-accent)] hover:bg-[var(--vossan-l3-focal)] hover:text-[var(--vossan-l3-focal-ink)] hover:border-[var(--vossan-l3-focal)] active:translate-y-[1px] transition-all cursor-pointer"
                          >
                            <span>FOCUS</span>
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      {task.done && (
                        <span className="shrink-0 font-mono text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
                          LOCKED ✓
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* MODULE 02 · FOCUS (Showpiece Centerpiece) */}
          {activeTab === 'focus' && (
            <div className="max-w-4xl mx-auto grid gap-6 lg:grid-cols-12 items-center py-2">
              {/* Left: Oversized 56px–64px Condensed Countdown + Synced Objective Banner + Tactile Controls */}
              <div className="lg:col-span-6 space-y-5 lg:border-r lg:border-[var(--border-subtle)]/55 lg:pr-8">
                <div className="space-y-2">
                  <span className="vossan-slanted-slab font-mono text-[10.5px] font-extrabold uppercase tracking-[0.14em]">
                    <span>ACTIVE MISSION</span>
                  </span>
                  <p
                    data-testid="demo-focus-objective"
                    className="font-display text-xl sm:text-2xl font-extrabold text-[var(--ink-primary)] leading-tight pt-1"
                  >
                    {lockedTaskTitle}
                  </p>
                </div>

                {/* Oversized 56px–64px Condensed Display Countdown */}
                <div className="flex items-baseline gap-4">
                  <span
                    data-testid="demo-focus-countdown"
                    className="font-display text-[56px] sm:text-[64px] font-black leading-none tracking-[0.02em] text-[var(--ink-primary)] vossan-tabular"
                  >
                    {focusMm}:{focusSs}
                  </span>
                  <span
                    data-testid="demo-focus-state"
                    className={`font-mono text-xs font-extrabold uppercase tracking-[0.16em] ${
                      'text-[var(--endfield-accent)]'
                    }`}
                  >
                    {focusRunning ? 'IN FOCUS' : 'READY'}
                  </span>
                </div>

                {/* 15M / 25M / 45M Tactile Preset Switches */}
                <div className="flex flex-wrap items-center gap-2">
                  {([15, 25, 45] as const).map((min) => {
                    const active = focusPresetMin === min;
                    return (
                      <button
                        key={min}
                        type="button"
                        data-testid={`demo-focus-preset-${min}`}
                        aria-pressed={active}
                        onClick={() => {
                          setFocusPresetMin(min);
                          setFocusSec(min * 60);
                          setFocusRunning(false);
                          playSfx('toggle');
                        }}
                        className={`min-h-[38px] px-4 -skew-x-12 font-mono text-xs font-extrabold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                          active
                            ? 'border border-[var(--endfield-accent)] bg-[var(--endfield-accent)]/15 text-[var(--endfield-accent)] border-l-[3px] border-l-[var(--endfield-signal)]'
                            : 'border border-[var(--border-strong)] bg-[var(--vossan-l1-well)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--endfield-accent)]/60'
                        }`}
                      >
                        <span className="inline-block skew-x-12">{min}M</span>
                      </button>
                    );
                  })}
                </div>

                {/* Session XP Stake Telemetry */}
                <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--ink-secondary)]">
                  <span className="text-[var(--endfield-accent)]">+30 XP ON COMPLETION</span>
                  <span aria-hidden="true" className="opacity-40">·</span>
                  <span>1.5X STREAK MULTIPLIER</span>
                </div>

                {/* Physical ENGAGE REACTOR Focal CTA */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    data-testid="demo-focus-engage"
                    onClick={() => {
                      setFocusRunning((r) => !r);
                      playSfx('toggle');
                    }}
                    className="vossan-focal-cta min-h-[46px] px-6 text-xs sm:text-sm"
                  >
                    {focusRunning ? (
                      <>
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        <span>PAUSE</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>START FOCUS</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="demo-focus-reset"
                    onClick={() => {
                      setFocusRunning(false);
                      setFocusSec(focusPresetMin * 60);
                      playSfx('toggle');
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[46px] px-4 border border-[var(--border-strong)] font-mono text-xs font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)] hover:border-[var(--endfield-accent)] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--endfield-accent)]" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Right: Multi-Layered SVG Chrono-Reactor (60 Ticks, Clear Cardinal Stamps, Recessed Lens) */}
              <div className="lg:col-span-6 flex items-center justify-center">
                <div
                  className={`relative w-[264px] h-[264px] sm:w-[330px] sm:h-[330px] transition-opacity duration-300 ${
                    focusRunning ? 'opacity-100' : 'opacity-95'
                  }`}
                >
                  <svg
                    viewBox="0 0 260 260"
                    className="w-full h-full"
                    role="img"
                    aria-label={`Chrono-Reactor gauge at ${focusMm}:${focusSs}`}
                  >
                    <defs>
                      <linearGradient id={`${baseId}-bezel`} x1="12%" y1="8%" x2="88%" y2="92%">
                        <stop offset="0%" stopColor="var(--vossan-core-bevel-hi)" stopOpacity="0.32" />
                        <stop offset="50%" stopColor="var(--vossan-l2-chassis)" stopOpacity="0.96" />
                        <stop offset="100%" stopColor="var(--vossan-l1-well)" stopOpacity="0.98" />
                      </linearGradient>
                      <radialGradient id={`${baseId}-lens`} cx="50%" cy="32%" r="72%">
                        <stop offset="0%" stopColor="var(--vossan-l2-chassis)" stopOpacity="0.98" />
                        <stop offset="60%" stopColor="var(--vossan-l1-well)" stopOpacity="0.99" />
                        <stop offset="100%" stopColor="var(--vossan-l0-void)" stopOpacity="1" />
                      </radialGradient>
                    </defs>

                    {/* Outer Counter-Rotating Vernier Ring */}
                    <g
                      className={focusRunning && !reducedMotion ? 'hud-orbit-reverse' : undefined}
                      style={{ transformOrigin: '130px 130px' }}
                    >
                      <circle
                        cx="130"
                        cy="130"
                        r="124"
                        fill="none"
                        stroke={'var(--endfield-accent)'}
                        strokeOpacity={focusRunning ? '0.72' : '0.38'}
                        strokeWidth="1.4"
                        strokeDasharray="18 8 4 8"
                      />
                      <circle
                        cx="130"
                        cy="130"
                        r="116"
                        fill="none"
                        stroke="var(--border-strong)"
                        strokeOpacity="0.48"
                        strokeWidth="0.9"
                        strokeDasharray="2 6"
                      />
                    </g>

                    {/* 60 Precision Radial Ticks */}
                    <g>
                      {REACTOR_TICKS.map((t) => (
                        <line
                          key={t.i}
                          x1={t.x1}
                          y1={t.y1}
                          x2={t.x2}
                          y2={t.y2}
                          stroke={t.cardinal ? 'var(--endfield-signal)' : t.major ? 'var(--endfield-accent)' : 'var(--border-strong)'}
                          strokeWidth={t.cardinal ? '2' : t.major ? '1.3' : '0.8'}
                          strokeOpacity={t.major ? '0.92' : '0.48'}
                        />
                      ))}
                    </g>

                    {/* Machined Outer Beveled Collar & Deep Recessed Radial Lens Chamber */}
                    <circle
                      cx="130"
                      cy="130"
                      r="100"
                      fill="none"
                      stroke={`url(#${baseId}-bezel)`}
                      strokeWidth="10"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r="105"
                      fill="none"
                      stroke="var(--vossan-core-bevel-hi)"
                      strokeOpacity="0.22"
                      strokeWidth="1"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r="93"
                      fill={`url(#${baseId}-lens)`}
                      stroke={'var(--endfield-accent)'}
                      strokeOpacity="0.52"
                      strokeWidth="1.8"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r="68"
                      fill="none"
                      stroke="var(--endfield-accent)"
                      strokeOpacity="0.24"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />

                    {/* Recessed Groove + Layered High-Contrast Energy Arc */}
                    <circle cx="130" cy="130" r={arcRadius} fill="none" stroke="var(--vossan-l1-well)" strokeWidth="11" />
                    <circle cx="130" cy="130" r={arcRadius} fill="none" stroke="var(--border-strong)" strokeOpacity="0.30" strokeWidth="9" strokeDasharray="3 4" />
                    <circle
                      cx="130"
                      cy="130"
                      r={arcRadius}
                      fill="none"
                      stroke={'var(--endfield-accent)'}
                      strokeWidth="15"
                      strokeOpacity="0.18"
                      strokeLinecap="butt"
                      strokeDasharray={arcCirc}
                      strokeDashoffset={arcCirc * (1 - focusRatio)}
                      transform="rotate(-90 130 130)"
                      style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r={arcRadius}
                      fill="none"
                      stroke={'var(--endfield-accent)'}
                      strokeWidth="9"
                      strokeLinecap="butt"
                      strokeDasharray={arcCirc}
                      strokeDashoffset={arcCirc * (1 - focusRatio)}
                      transform="rotate(-90 130 130)"
                      style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                    />

                    {/* Cardinal 00 / 15 / 30 / 45 Stamps (Clear of Ticks by >= 12px) */}
                    {CARDINAL_STAMPS.map((c) => (
                      <text
                        key={c.label}
                        x={c.x}
                        y={c.y}
                        textAnchor="middle"
                        fontFamily="var(--font-mono)"
                        fontSize="10"
                        fontWeight="800"
                        fill="var(--ink-secondary)"
                      >
                        {c.label}
                      </text>
                    ))}

                    {/* Center Reactor Readout */}
                    <text
                      x="130"
                      y="114"
                      textAnchor="middle"
                      fontFamily="var(--font-mono)"
                      fontSize="9"
                      fontWeight="700"
                      letterSpacing="2"
                      fill="var(--ink-muted)"
                    >
                      CHRONO CORE
                    </text>
                    <text
                      x="130"
                      y="146"
                      textAnchor="middle"
                      fontFamily="var(--font-display)"
                      fontSize="30"
                      fontWeight="900"
                      fill={focusRunning ? 'var(--endfield-accent)' : 'var(--ink-primary)'}
                    >
                      {Math.round(focusRatio * 100)}%
                    </text>
                    <text
                      x="130"
                      y="164"
                      textAnchor="middle"
                      fontFamily="var(--font-mono)"
                      fontSize="8.5"
                      fontWeight="700"
                      letterSpacing="1.6"
                      fill={'var(--endfield-accent)'}
                    >
                      {focusRunning ? 'LOCKED · ACTIVE' : 'ARMED · READY'}
                    </text>
                  </svg>
                </div>
              </div>
            </div>
          )}

          {/* MODULE 03 · HABITS */}
          {activeTab === 'habits' && (
            <div className="grid gap-8 lg:grid-cols-12 items-start">
              {/* Left: Binary & Quantitative Cadence Strips with Arming Latches */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    DAILY HABITS · +20 XP EACH
                  </span>
                  <span className="font-mono text-xs font-extrabold text-[var(--endfield-accent)] vossan-tabular">
                    {completedHabits}/{habits.length} LOCKED
                  </span>
                </div>

                <div className="space-y-2.5">
                  {habits.map((h) => {
                    const locked = h.current >= h.target;
                    const isFlashing = lockFxId === h.id;
                    return (
                      <div
                        key={h.id}
                        data-testid={`demo-habit-row-${h.id}`}
                        data-completed={locked ? 'true' : 'false'}
                        data-just-completed={isFlashing ? 'true' : undefined}
                        className={`vossan-cockpit-row relative flex items-center justify-between gap-3 pl-4 pr-3 py-3 border-l-[3px] transition-colors ${
                          locked
                            ? 'border-l-[var(--endfield-accent)] bg-[var(--endfield-accent)]/10'
                            : 'border-l-[var(--border-strong)] bg-[var(--surface-panel)]/55'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-display text-sm sm:text-[15px] font-bold text-[var(--ink-primary)] truncate">
                              {h.name}
                            </p>
                            <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-bold text-[var(--endfield-signal)] vossan-tabular shrink-0">
                              <Flame className="w-3 h-3" aria-hidden="true" />
                              {h.streak}d
                            </span>
                          </div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] mt-0.5">
                            {h.cadence}
                            {h.kind === 'quantitative' ? ` · ${h.current}/${h.target} ${h.unit}` : ''}
                          </p>
                        </div>

                        <div className="shrink-0 flex items-center gap-2.5">
                          {!locked && (
                            <span className="hidden sm:inline font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--signal-emerald)] vossan-tabular">
                              +20 XP
                            </span>
                          )}
                        <button
                          type="button"
                          data-testid={`demo-habit-latch-${h.id}`}
                          aria-pressed={locked}
                          onClick={(e) => handleHabitAction(h, e)}
                          className={`chamfer-xs shrink-0 min-h-[36px] px-3.5 font-mono text-[11px] font-extrabold uppercase tracking-[0.12em] transition-all active:translate-y-[1px] cursor-pointer ${
                            locked
                              ? 'bg-[var(--endfield-accent)] text-[var(--vossan-l3-focal-ink)] border border-[var(--endfield-accent)]'
                              : 'border border-[var(--endfield-accent)]/65 border-l-[3px] border-l-[var(--endfield-signal)] bg-[var(--vossan-l1-well)] text-[var(--ink-primary)] hover:bg-[var(--endfield-accent)] hover:text-[var(--vossan-l3-focal-ink)]'
                          }`}
                        >
                          {locked
                            ? 'LOCKED ✓'
                            : h.kind === 'quantitative'
                              ? `+1 ${h.unit ?? ''}`.trim()
                              : 'ARM'}
                        </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Compact 35-Day Cadence Heat Matrix (5-Step Emerald Ramp, Unboxed) */}
              <div className="lg:col-span-5 lg:border-l lg:border-[var(--border-subtle)] lg:pl-7 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    35-DAY STREAK GRID
                  </span>
                  <span className="font-mono text-[10.5px] font-bold text-[var(--endfield-accent)] vossan-tabular">
                    TODAY LVL {todayHeatLevel}/4
                  </span>
                </div>

                <div className="space-y-1.5 max-w-[332px]">
                  <div className="grid grid-cols-[24px_repeat(7,minmax(0,1fr))] gap-1.5 font-mono text-[9.5px] font-bold text-center text-[var(--ink-muted)]" aria-hidden="true">
                    <span />
                    {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                      <span key={i}>{d}</span>
                    ))}
                  </div>
                  <div
                    className="space-y-1.5"
                    role="img"
                    aria-label={`35-day habit cadence heat matrix, today intensity ${todayHeatLevel} of 4`}
                  >
                    {[0, 1, 2, 3, 4].map((row) => (
                      <div key={row} className="grid grid-cols-[24px_repeat(7,minmax(0,1fr))] gap-1.5 items-center">
                        <span className="font-mono text-[9px] font-bold text-[var(--ink-muted)] vossan-tabular" aria-hidden="true">
                          W{row + 1}
                        </span>
                        {DEMO_HEATMAP.slice(row * 7, row * 7 + 7).map((val, col) => {
                          const idx = row * 7 + col;
                          const isToday = idx === 34;
                          const heat = isToday ? todayHeatLevel : Math.min(4, Math.max(0, val));
                          return (
                            <span
                              key={idx}
                              data-testid={isToday ? 'demo-heatmap-today' : undefined}
                              data-heat={heat}
                              className="relative aspect-square border border-[var(--border-subtle)]/50 transition-colors duration-200"
                              style={{
                                backgroundColor: EMERALD_RAMP[heat],
                                clipPath: isToday ? undefined : 'polygon(0 0, calc(100% - 3px) 0, 100% 3px, 100% 100%, 0 100%)',
                              }}
                            >
                              {isToday && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute -inset-[2px] border-2 border-[var(--endfield-signal)]"
                                />
                              )}
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="border-l-2 border-l-[var(--endfield-signal)] pl-3 py-1">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">ACTIVE STREAK</p>
                    <p className="font-hud text-xl font-black text-[var(--ink-primary)] vossan-tabular">{streakCount} DAYS</p>
                  </div>
                  <div className="border-l-2 border-l-[var(--endfield-accent)] pl-3 py-1">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">35D CADENCE</p>
                    <p className="font-hud text-xl font-black text-[var(--endfield-accent)] vossan-tabular">87%</p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  <span>INTENSITY</span>
                  <div className="inline-flex items-center gap-1" aria-hidden="true">
                    {EMERALD_RAMP.map((c, i) => (
                      <span key={i} className="w-3 h-3" style={{ backgroundColor: c }} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* 4. Clean Launch Footer */}
      <div className="relative z-10 px-4 sm:px-7 py-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]">
          100% PRIVATE ON YOUR DEVICE · NO ACCOUNT REQUIRED
        </p>
        <button
          type="button"
          data-testid="demo-enter-workspace"
          onClick={onLaunch}
          className="vossan-focal-cta min-h-[42px] px-5 text-xs"
        >
          <span>ENTER FULL WORKSPACE</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
