import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Target,
  Timer,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { MECHA_SPRING_SNAPPY, triggerMicroHaptic } from '../design-system/interactionCraft';
import { trackMarketingEvent } from './analytics';
import { DEMO_HEATMAP } from './demoData';

type DemoModuleId = 'planner' | 'focus' | 'habits';
type DayPhase = 'all' | 'morning' | 'afternoon' | 'evening';

interface DemoTask {
  id: string;
  code: string;
  title: string;
  time: string;
  phase: Exclude<DayPhase, 'all'>;
  durationMin: number;
  completed: boolean;
}

interface DemoHabit {
  id: string;
  name: string;
  kind: 'binary' | 'quantitative';
  unit?: string;
  target: number;
  current: number;
  streak: number;
  schedule: string;
}

interface LocalReticle {
  id: number;
  x: number;
  y: number;
  xpLabel: string;
}

const INITIAL_TASKS: readonly DemoTask[] = [
  {
    id: 't-1',
    code: 'PRI-01',
    title: 'Ship Q2 architecture brief',
    time: '09:30',
    phase: 'morning',
    durationMin: 25,
    completed: false,
  },
  {
    id: 't-2',
    code: 'PRI-02',
    title: 'Deep work · Design system audit',
    time: '14:00',
    phase: 'afternoon',
    durationMin: 45,
    completed: false,
  },
  {
    id: 't-3',
    code: 'PRI-03',
    title: 'Evening shutdown & tomorrow prep',
    time: '19:15',
    phase: 'evening',
    durationMin: 15,
    completed: true,
  },
];

const INITIAL_HABITS: readonly DemoHabit[] = [
  {
    id: 'h-stretch',
    name: 'Morning mobility anchor',
    kind: 'binary',
    target: 1,
    current: 1,
    streak: 14,
    schedule: '07:00',
  },
  {
    id: 'h-hydrate',
    name: 'Hydration protocol',
    kind: 'quantitative',
    unit: 'L',
    target: 3,
    current: 2,
    streak: 9,
    schedule: 'ALL DAY',
  },
  {
    id: 'h-read',
    name: 'Deep reading · 20 pages',
    kind: 'binary',
    target: 1,
    current: 0,
    streak: 6,
    schedule: '21:00',
  },
];

const MODULE_TABS: ReadonlyArray<{ id: DemoModuleId; num: string; label: string }> = [
  { id: 'planner', num: '01', label: 'PLANNER' },
  { id: 'focus', num: '02', label: 'FOCUS' },
  { id: 'habits', num: '03', label: 'HABITS' },
];

const RULER_HOURS = [6, 9, 12, 15, 18, 21, 23] as const;

const FOCUS_TICKS = Array.from({ length: 48 }, (_, i) => {
  const rad = ((i * 7.5 - 90) * Math.PI) / 180;
  const major = i % 4 === 0;
  const r1 = major ? 72 : 76;
  const r2 = 82;
  return {
    i,
    major,
    x1: +(100 + Math.cos(rad) * r1).toFixed(2),
    y1: +(100 + Math.sin(rad) * r1).toFixed(2),
    x2: +(100 + Math.cos(rad) * r2).toFixed(2),
    y2: +(100 + Math.sin(rad) * r2).toFixed(2),
  };
});

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const tabGroupId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const reticleSeq = useRef(0);

  const [activeTab, setActiveTab] = useState<DemoModuleId>('planner');
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [phaseFilter, setPhaseFilter] = useState<DayPhase>('all');
  const [tasks, setTasks] = useState<DemoTask[]>(() => INITIAL_TASKS.map((t) => ({ ...t })));
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [habits, setHabits] = useState<DemoHabit[]>(() => INITIAL_HABITS.map((h) => ({ ...h })));

  // Live Option B Real-Time XP state
  const [xp, setXp] = useState(40);
  const [lastXpDelta, setLastXpDelta] = useState<string | null>(null);
  const [reticles, setReticles] = useState<LocalReticle[]>([]);

  // Linked Focus reactor state
  const [linkedTaskId, setLinkedTaskId] = useState<string>('t-1');
  const [focusPresetMin, setFocusPresetMin] = useState<15 | 25 | 45>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState<number>(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  const level = 1 + Math.floor(xp / 120);
  const xpIntoLevel = xp % 120;
  const xpPct = Math.round((xpIntoLevel / 120) * 100);

  const linkedTask = useMemo(
    () => tasks.find((t) => t.id === linkedTaskId) ?? tasks[0] ?? null,
    [tasks, linkedTaskId],
  );

  const completedHabitsCount = useMemo(
    () => habits.filter((h) => h.current >= h.target).length,
    [habits],
  );
  const activeStreak = 14 + (completedHabitsCount === habits.length ? 1 : 0);

  // Focus countdown timer
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setFocusRemainingSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          setXp((curr) => curr + 25);
          setLastXpDelta('+25 XP');
          return focusPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, focusPresetMin]);

  const fireLocalLockOn = (event: React.MouseEvent<HTMLElement>, xpLabel: string) => {
    setLastXpDelta(xpLabel);
    if (reducedMotion || !stageRef.current) return;
    const stageRect = stageRef.current.getBoundingClientRect();
    const targetEl = event.currentTarget ?? (event.target instanceof HTMLElement ? event.target : null);
    const btnRect = targetEl ? targetEl.getBoundingClientRect() : stageRect;
    const x =
      event.clientX > 0
        ? event.clientX - stageRect.left
        : btnRect.left + btnRect.width / 2 - stageRect.left;
    const y =
      event.clientY > 0
        ? event.clientY - stageRect.top
        : btnRect.top + btnRect.height / 2 - stageRect.top;
    const id = ++reticleSeq.current;
    setReticles((prev) => [...prev.slice(-3), { id, x, y, xpLabel }]);
    window.setTimeout(() => {
      setReticles((prev) => prev.filter((item) => item.id !== id));
    }, 450);
  };

  const selectModule = (next: DemoModuleId) => {
    const prevIdx = MODULE_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = MODULE_TABS.findIndex((t) => t.id === next);
    setTabDir(nextIdx >= prevIdx ? 1 : -1);
    setActiveTab(next);
    triggerMicroHaptic('tap', { reducedMotion });
    trackMarketingEvent('demo_tab_interacted');
  };

  const toggleTaskComplete = (taskId: string, event: React.MouseEvent<HTMLElement>) => {
    trackMarketingEvent('demo_tab_interacted');
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextCompleted = !target.completed;
    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, completed: nextCompleted } : task)),
    );
    if (nextCompleted) {
      setXp((curr) => curr + 15);
      fireLocalLockOn(event, '+15 XP');
      triggerMicroHaptic('confirm', { reducedMotion });
    } else {
      setXp((curr) => Math.max(0, curr - 15));
      setLastXpDelta(null);
    }
  };

  const handleQuickAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTaskTitle.trim();
    if (!trimmed) return;
    const phase: Exclude<DayPhase, 'all'> = phaseFilter === 'all' ? 'afternoon' : phaseFilter;
    const nextNum = tasks.length + 1;
    const newTask: DemoTask = {
      id: `t-custom-${Date.now()}`,
      code: `PRI-0${nextNum}`,
      title: trimmed,
      time: phase === 'morning' ? '10:30' : phase === 'evening' ? '20:00' : '15:30',
      phase,
      durationMin: 25,
      completed: false,
    };
    setTasks((prev) => [newTask, ...prev]);
    setQuickTaskTitle('');
    triggerMicroHaptic('tap', { reducedMotion });
  };

  const handoffTaskToFocus = (task: DemoTask) => {
    setLinkedTaskId(task.id);
    const preset: 15 | 25 | 45 =
      task.durationMin <= 15 ? 15 : task.durationMin >= 40 ? 45 : 25;
    setFocusPresetMin(preset);
    setFocusRemainingSec(preset * 60);
    setFocusRunning(false);
    selectModule('focus');
  };

  const toggleOrIncrementHabit = (habitId: string, event: React.MouseEvent<HTMLElement>) => {
    trackMarketingEvent('demo_tab_interacted');
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const wasDone = target.current >= target.target;
    const nextCurrent =
      target.kind === 'quantitative'
        ? wasDone
          ? 0
          : Math.min(target.target, target.current + 1)
        : wasDone
          ? 0
          : 1;
    const isNowDone = nextCurrent >= target.target;
    setHabits((prev) =>
      prev.map((habit) =>
        habit.id === habitId
          ? {
              ...habit,
              current: nextCurrent,
              streak:
                !wasDone && isNowDone
                  ? habit.streak + 1
                  : wasDone && !isNowDone
                    ? Math.max(0, habit.streak - 1)
                    : habit.streak,
            }
          : habit,
      ),
    );
    if (!wasDone && isNowDone) {
      setXp((curr) => curr + 20);
      fireLocalLockOn(event, '+20 XP');
      triggerMicroHaptic('confirm', { reducedMotion });
    } else if (wasDone && !isNowDone) {
      setXp((curr) => Math.max(0, curr - 20));
      setLastXpDelta(null);
    } else {
      triggerMicroHaptic('tap', { reducedMotion });
    }
  };

  const handleResetDemo = () => {
    setTasks(INITIAL_TASKS.map((t) => ({ ...t })));
    setHabits(INITIAL_HABITS.map((h) => ({ ...h })));
    setPhaseFilter('all');
    setQuickTaskTitle('');
    setXp(40);
    setLastXpDelta(null);
    setLinkedTaskId('t-1');
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
  };

  const visibleTasks = useMemo(
    () => (phaseFilter === 'all' ? tasks : tasks.filter((t) => t.phase === phaseFilter)),
    [tasks, phaseFilter],
  );

  const phaseCounts = useMemo(
    () => ({
      morning: tasks.filter((t) => t.phase === 'morning').length,
      afternoon: tasks.filter((t) => t.phase === 'afternoon').length,
      evening: tasks.filter((t) => t.phase === 'evening').length,
    }),
    [tasks],
  );

  const focusTotalSec = focusPresetMin * 60;
  const focusProgress = Math.max(0, Math.min(1, 1 - focusRemainingSec / focusTotalSec));
  const focusCircumference = 2 * Math.PI * 64;
  const focusDashOffset = focusCircumference * (1 - focusProgress);

  const todayHeatIntensity = Math.min(4, completedHabitsCount + 1);

  return (
    <div
      ref={stageRef}
      data-testid="welcome-live-demo"
      className="relative"
    >
      {/* Precision-Machined Chamfered OS Terminal Chassis */}
      <div className="vossan-bay-hero relative overflow-hidden">
        {/* Top split optical registration blade */}
        <div aria-hidden="true" className="endfield-optical-edge absolute top-0 left-0 right-0 z-20" />

        {/* Architectural Ghost Index Watermark */}
        <span
          aria-hidden="true"
          className="mecha-ghost-index pointer-events-none select-none absolute -right-2 -bottom-6 text-[110px] sm:text-[156px] z-0"
        >
          {activeTab === 'planner' ? '01' : activeTab === 'focus' ? '02' : '03'}
        </span>

        {/* Pinned Mini OS Status Header */}
        <div
          className={`relative z-10 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--vossan-l1-well)]/80 transition-opacity duration-200 ${
            focusRunning && activeTab === 'focus' ? 'opacity-55' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="endfield-invert-plate shrink-0">DEMO-OS</span>
            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] truncate">
              INTERACTIVE SANDBOX · 100% LOCAL
            </span>
          </div>

          {/* Live Option B Real-Time XP & Level Gauge + Streak + Reset */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 ml-auto">
            <div
              data-testid="demo-xp-readout"
              className="flex items-center gap-2.5 px-2.5 py-1 border border-[var(--border-subtle)] bg-[var(--vossan-l2-chassis)]"
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--endfield-accent)] tabular-nums">
                RANK LV {String(level).padStart(2, '0')}
              </span>
              <span aria-hidden="true" className="h-3 w-px bg-[var(--border-strong)]/40" />
              <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--ink-primary)]">
                {xp} XP
              </span>
              <div className="hidden sm:block w-16 h-1.5 bg-[var(--vossan-l1-well)] overflow-hidden">
                <div
                  className="h-full bg-[var(--endfield-accent)] transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              {lastXpDelta && (
                <span className="font-mono text-[10px] font-bold text-[var(--signal-emerald)] tabular-nums">
                  {lastXpDelta}
                </span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] tabular-nums">
              <Flame className="w-3.5 h-3.5 text-[var(--endfield-signal)]" aria-hidden="true" />
              <span>{activeStreak}D</span>
            </div>

            <button
              type="button"
              onClick={handleResetDemo}
              data-testid="demo-reset"
              aria-label="Reset interactive demo"
              className="mecha-keycap inline-flex items-center gap-1.5 min-h-[36px] px-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden min-[420px]:inline">Reset</span>
            </button>
          </div>
        </div>

        {/* Fluid FLIP layoutId Mecha Module Tabs (Zero AnimatePresence mode="wait") */}
        <div
          className={`relative z-10 flex items-center justify-between gap-2 px-4 sm:px-6 pt-3 pb-2.5 border-b border-[var(--border-subtle)]/70 transition-opacity duration-200 ${
            focusRunning && activeTab === 'focus' ? 'opacity-50' : 'opacity-100'
          }`}
        >
          <div
            role="tablist"
            aria-label="Interactive workspace modules"
            className="mecha-trough inline-flex items-center gap-1 p-1 max-w-full overflow-x-auto"
          >
            {MODULE_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`demo-tab-${tab.id}`}
                  onClick={() => selectModule(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] sm:min-h-[34px] font-mono text-[11px] uppercase tracking-[0.12em] whitespace-nowrap cursor-pointer transition-colors ${
                    selected
                      ? 'text-[var(--ink-primary)] font-bold'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`welcome-demo-tab-${tabGroupId}`}
                      transition={reducedMotion ? { duration: 0 } : MECHA_SPRING_SNAPPY}
                      className="mecha-trough-slider absolute inset-0"
                      aria-hidden="true"
                    >
                      <span className="pointer-events-none absolute top-0 left-0 right-[8px] h-[2px] bg-[var(--endfield-accent)]" />
                    </motion.span>
                  )}
                  <span className="relative z-10 text-[var(--endfield-signal)] font-bold">{tab.num}</span>
                  <span className="relative z-10">· {tab.label}</span>
                </button>
              );
            })}
          </div>
          <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            {activeTab === 'planner'
              ? 'CHRONO-RULER + TASK SPINE'
              : activeTab === 'focus'
                ? 'LINKED CHRONO-REACTOR'
                : 'CADENCE ARMOR + LIVE MATRIX'}
          </span>
        </div>

        {/* Active Module Stage — Snappy 160ms Directional Cross-Wipe (Never blocks rapid clicks) */}
        <motion.div
          key={activeTab}
          initial={reducedMotion ? false : { opacity: 0, x: tabDir * 14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 p-4 sm:p-6 min-h-[370px]"
        >
          {/* ============================================================== */}
          {/* MODULE 01 · PLANNER (Aerospace Chrono-Ruler + Vertical Spine)  */}
          {/* ============================================================== */}
          {activeTab === 'planner' && (
            <div className="space-y-4" data-testid="demo-panel-planner">
              {/* Mini 06:00–23:00 Aerospace Chrono-Ruler with live NOW needle */}
              <div className="vossan-well p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    FLIGHT CHRONO-RULER · 06:00–23:00
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--endfield-signal)] tabular-nums">
                    NOW 14:20
                  </span>
                </div>
                <div className="relative h-7 border-y border-[var(--border-subtle)] flex items-end justify-between px-1">
                  {/* Live NOW vertical needle */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 left-[49%] w-[2px] bg-[var(--endfield-signal)] z-10"
                  />
                  {RULER_HOURS.map((hour) => (
                    <div key={hour} className="flex flex-col items-center gap-0.5">
                      <span className="h-2 w-px bg-[var(--border-strong)]" />
                      <span className="font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
                        {String(hour).padStart(2, '0')}:00
                      </span>
                    </div>
                  ))}
                </div>

                {/* Clickable Phase Load Strips */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'morning', label: 'Morning', span: '06–12', count: phaseCounts.morning },
                      { id: 'afternoon', label: 'Afternoon', span: '12–18', count: phaseCounts.afternoon },
                      { id: 'evening', label: 'Evening', span: '18–23', count: phaseCounts.evening },
                    ] as const
                  ).map((phase) => {
                    const isActive = phaseFilter === phase.id;
                    return (
                      <button
                        key={phase.id}
                        type="button"
                        onClick={() => setPhaseFilter(isActive ? 'all' : phase.id)}
                        data-active={isActive ? 'true' : undefined}
                        className="vossan-chrono-zone flex items-center justify-between gap-1 px-2.5 py-1.5 min-h-[40px] sm:min-h-[32px] border border-[var(--border-subtle)] text-left cursor-pointer"
                      >
                        <span className="min-w-0">
                          <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--ink-primary)] truncate">
                            {phase.label}
                          </span>
                          <span className="hidden sm:block font-mono text-[9px] text-[var(--ink-muted)] tabular-nums">
                            {phase.span}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--endfield-accent)]">
                          {phase.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-Line Inline Quick-Add */}
              <form onSubmit={handleQuickAddTask} className="vossan-command-well flex items-center gap-2 px-3 py-1.5">
                <Plus className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={quickTaskTitle}
                  onChange={(e) => setQuickTaskTitle(e.target.value)}
                  placeholder="Quick-add task to today's flight plan..."
                  aria-label="Quick-add demo task"
                  className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none min-h-[36px]"
                />
                <button
                  type="submit"
                  className="mecha-keycap min-h-[36px] px-3 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)] cursor-pointer shrink-0"
                >
                  Add
                </button>
              </form>

              {/* Vertical Chrono-Spine Task Strips */}
              <div className="vossan-chrono-spine space-y-2.5" data-testid="demo-chrono-spine">
                {visibleTasks.map((task) => (
                  <div key={task.id} className="relative">
                    {/* 5px square pip dead-center on 5.5px spine + 12px flush tick */}
                    <span
                      aria-hidden="true"
                      data-testid="demo-spine-pip"
                      className={`pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 h-[5px] w-[5px] ${
                        task.completed
                          ? 'bg-[var(--signal-emerald)]'
                          : 'bg-[var(--endfield-accent)]'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[12px] top-1/2 -translate-y-1/2 w-[12px] h-px bg-[var(--border-subtle)]"
                    />
                    <div
                      data-completed={task.completed ? 'true' : 'false'}
                      data-testid={`demo-task-${task.id}`}
                      className="vossan-habit-bay relative flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-3.5 py-2.5"
                    >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => toggleTaskComplete(task.id, e)}
                        data-testid={`demo-task-toggle-${task.id}`}
                        aria-pressed={task.completed}
                        aria-label={task.completed ? `Undo ${task.title}` : `Complete ${task.title}`}
                        className={`inline-flex items-center justify-center min-h-[40px] min-w-[40px] sm:min-h-[30px] sm:min-w-[30px] border cursor-pointer transition-colors shrink-0 ${
                          task.completed
                            ? 'bg-[var(--signal-emerald)] border-[var(--signal-emerald)] text-[#04100B]'
                            : 'border-[var(--border-strong)] bg-[var(--vossan-l1-well)] text-transparent hover:border-[var(--endfield-accent)]'
                        }`}
                      >
                        <Check className="w-4 h-4" strokeWidth={2.75} aria-hidden="true" />
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[var(--endfield-signal)] tabular-nums">
                            {task.time}
                          </span>
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                            {task.code} · {task.durationMin}M
                          </span>
                        </div>
                        <p
                          className={`text-sm font-semibold truncate ${
                            task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {task.title}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handoffTaskToFocus(task)}
                      data-testid={`demo-focus-handoff-${task.id}`}
                      className="mecha-keycap inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] px-3 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--endfield-accent)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0 ml-auto"
                    >
                      <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Focus</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 02 · FOCUS (Chrono-Reactor Stage Linked From Planner)   */}
          {/* ============================================================== */}
          {activeTab === 'focus' && (
            <div
              className="grid md:grid-cols-12 gap-5 items-center"
              data-testid="demo-panel-focus"
            >
              {/* Left: Linked Task Banner + Presets + Controls */}
              <div className="md:col-span-6 space-y-4">
                <div
                  data-testid="demo-focus-linked-task"
                  className="vossan-well p-3.5 border-l-[3px] border-l-[var(--endfield-accent)] space-y-1"
                >
                  <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                    <Target className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>LOCKED OBJECTIVE · {linkedTask?.code ?? 'PRI-01'}</span>
                  </div>
                  <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                    {linkedTask?.title ?? 'Deep work session'}
                  </p>
                  <p className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                    {focusRunning
                      ? 'PERIPHERAL CHROME DIMMED · CHRONO ENGAGED'
                      : 'READY TO ENGAGE · +25 XP ON COMPLETION'}
                  </p>
                </div>

                {/* Preset Duration Selector */}
                <div
                  className={`flex items-center gap-2 transition-opacity duration-200 ${
                    focusRunning ? 'opacity-45' : 'opacity-100'
                  }`}
                >
                  {([15, 25, 45] as const).map((min) => {
                    const active = focusPresetMin === min;
                    return (
                      <button
                        key={min}
                        type="button"
                        onClick={() => {
                          setFocusPresetMin(min);
                          setFocusRemainingSec(min * 60);
                          setFocusRunning(false);
                        }}
                        className={`flex-1 min-h-[40px] font-mono text-xs font-bold uppercase tracking-[0.1em] border cursor-pointer transition-colors ${
                          active
                            ? 'border-[var(--endfield-accent)] bg-[var(--vossan-chassis-tint)] text-[var(--ink-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--vossan-l1-well)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {min}M
                      </button>
                    );
                  })}
                </div>

                {/* Play / Pause / Reset Controls */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFocusRunning((r) => !r);
                      triggerMicroHaptic('confirm', { reducedMotion });
                    }}
                    data-testid="demo-focus-toggle"
                    className="vossan-focal-cta flex-1 min-h-[44px] px-5 text-xs"
                  >
                    {focusRunning ? (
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
                    onClick={() => {
                      setFocusRunning(false);
                      setFocusRemainingSec(focusPresetMin * 60);
                    }}
                    aria-label="Reset focus timer"
                    className="mecha-keycap min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Right: Precision Hexagonal / Segmented Chrono-Reactor Dial */}
              <div className="md:col-span-6 flex items-center justify-center">
                <div className="relative w-[210px] h-[210px] sm:w-[232px] sm:h-[232px] flex items-center justify-center">
                  <svg viewBox="0 0 200 200" className="w-full h-full" aria-hidden="true">
                    {/* Outer Hex Frame */}
                    <polygon
                      points="100,8 180,54 180,146 100,192 20,146 20,54"
                      fill="var(--vossan-l1-well)"
                      fillOpacity="0.72"
                      stroke="var(--border-strong)"
                      strokeWidth="1.2"
                    />
                    {/* 48 Precision Ticks */}
                    {FOCUS_TICKS.map((t) => (
                      <line
                        key={t.i}
                        x1={t.x1}
                        y1={t.y1}
                        x2={t.x2}
                        y2={t.y2}
                        stroke={t.major ? 'var(--endfield-accent)' : 'var(--border-strong)'}
                        strokeWidth={t.major ? '1.6' : '0.9'}
                        strokeOpacity={t.major ? '0.8' : '0.4'}
                      />
                    ))}
                    {/* Progress Track & Live Arc */}
                    <circle
                      cx="100"
                      cy="100"
                      r="64"
                      fill="none"
                      stroke="var(--border-subtle)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r="64"
                      fill="none"
                      stroke={focusRunning ? 'var(--signal-emerald)' : 'var(--endfield-accent)'}
                      strokeWidth="5"
                      strokeLinecap="butt"
                      strokeDasharray={focusCircumference}
                      strokeDashoffset={focusDashOffset}
                      transform="rotate(-90 100 100)"
                      className="transition-[stroke-dashoffset] duration-300"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-[var(--endfield-signal)]">
                      {focusRunning ? 'LOCKED IN' : 'STANDBY'}
                    </span>
                    <span
                      role="timer"
                      data-testid="demo-focus-clock"
                      className="mt-0.5 font-hud text-3xl sm:text-[34px] font-black tabular-nums text-[var(--ink-primary)] tracking-tight"
                    >
                      {formatClock(focusRemainingSec)}
                    </span>
                    <span className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {focusPresetMin}M BLOCK
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 03 · HABITS (Cadence Armor Strips + Live Matrix)        */}
          {/* ============================================================== */}
          {activeTab === 'habits' && (
            <div className="grid lg:grid-cols-12 gap-5 items-start" data-testid="demo-panel-habits">
              {/* Left: Interactive Binary & Quantitative Habit Armor Strips */}
              <div className="lg:col-span-7 space-y-2.5">
                {habits.map((habit) => {
                  const isDone = habit.current >= habit.target;
                  return (
                    <div
                      key={habit.id}
                      data-completed={isDone ? 'true' : 'false'}
                      data-testid={`demo-habit-${habit.id}`}
                      className="vossan-habit-bay flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em]">
                          <span className="text-[var(--ink-muted)]">{habit.schedule}</span>
                          <span className="text-[var(--endfield-signal)] font-bold tabular-nums">
                            {habit.streak}D STREAK
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                          {habit.name}
                        </p>
                        {habit.kind === 'quantitative' && (
                          <p className="font-mono text-[10px] text-[var(--ink-secondary)] tabular-nums">
                            {habit.current} / {habit.target} {habit.unit}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => toggleOrIncrementHabit(habit.id, e)}
                        data-testid={`demo-habit-latch-${habit.id}`}
                        data-locked={isDone ? 'true' : 'false'}
                        className="vossan-arm-latch min-h-[40px] sm:min-h-[34px] px-3.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] cursor-pointer shrink-0"
                      >
                        {isDone
                          ? 'Locked'
                          : habit.kind === 'quantitative'
                            ? `+1 ${habit.unit ?? ''}`
                            : 'Mark Done'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Right: Razor-Sharp Live 5-Week Cadence Matrix */}
              <div className="lg:col-span-5 vossan-well p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-primary)]">
                    CADENCE MATRIX · 35D
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--signal-emerald)] tabular-nums">
                    {completedHabitsCount}/{habits.length} TODAY
                  </span>
                </div>

                <div
                  className="grid grid-cols-7 gap-1.5 max-w-[252px] mx-auto"
                  role="img"
                  aria-label={`35-day habit cadence matrix, ${completedHabitsCount} of ${habits.length} habits completed today`}
                >
                  {DEMO_HEATMAP.map((baseLevel, idx) => {
                    const isToday = idx === DEMO_HEATMAP.length - 1;
                    const levelVal = isToday ? todayHeatIntensity : baseLevel;
                    const bg =
                      levelVal === 0
                        ? 'bg-[var(--vossan-l0-void)] border-[var(--border-subtle)]'
                        : levelVal === 1
                          ? 'bg-[var(--endfield-accent)]/20 border-[var(--endfield-accent)]/35'
                          : levelVal === 2
                            ? 'bg-[var(--endfield-accent)]/45 border-[var(--endfield-accent)]/60'
                            : levelVal === 3
                              ? 'bg-[var(--signal-emerald)]/65 border-[var(--signal-emerald)]'
                              : 'bg-[var(--signal-emerald)] border-[var(--signal-emerald)]';
                    return (
                      <span
                        key={idx}
                        data-testid={isToday ? 'demo-cadence-today' : undefined}
                        data-intensity={levelVal}
                        className={`aspect-square border transition-colors duration-200 ${bg} ${
                          isToday ? 'ring-1 ring-[var(--endfield-signal)] ring-offset-1 ring-offset-[var(--vossan-l1-well)]' : ''
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)] pt-1 border-t border-[var(--border-subtle)]">
                  <span>5 WEEKS AGO</span>
                  <span className="text-[var(--endfield-signal)] font-bold">TODAY</span>
                </div>
              </div>
            </div>
          )}
        </motion.div>

        {/* Local Geometric Reticle Lock-On Overlay (Zero Cheap Particles) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {reticles.map((r) => (
            <React.Fragment key={r.id}>
              <span
                className="mecha-vfx-reticle !absolute"
                style={{ left: r.x, top: r.y, '--vfx-color': 'var(--signal-emerald)' } as React.CSSProperties}
              >
                <span className="mecha-reticle-corner tl" />
                <span className="mecha-reticle-corner tr" />
                <span className="mecha-reticle-corner bl" />
                <span className="mecha-reticle-corner br" />
              </span>
              <span
                className="mecha-vfx-sweep !absolute"
                style={{ left: r.x, top: r.y, '--vfx-color': 'var(--signal-emerald)' } as React.CSSProperties}
              />
              <span
                className="mecha-vfx-xp-pop mecha-vfx-xp-glide !absolute"
                style={{ left: r.x, top: r.y - 14 }}
              >
                {r.xpLabel}
              </span>
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Single Clean Launch CTA below the terminal */}
      <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 px-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          Zero account required · All data stays in your browser
        </p>
        <button
          type="button"
          onClick={onLaunch}
          data-testid="demo-enter-workspace"
          className="vossan-focal-cta min-h-[46px] px-6 text-xs sm:text-[13px] w-full sm:w-auto"
        >
          <span>Enter Full Workspace</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
