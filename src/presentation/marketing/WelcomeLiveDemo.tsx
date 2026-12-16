import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Pause, Play, Plus, RotateCcw, Timer } from 'lucide-react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';
import { DEMO_HABITS, DEMO_HEATMAP, type DemoHabitItem } from './demoData';
import { trackMarketingEvent } from './analytics';

type ConsoleTabId = 'planner' | 'focus' | 'habits';

interface DemoTask {
  id: string;
  title: string;
  block: string;
  done: boolean;
}

const INITIAL_TASKS: readonly DemoTask[] = [
  { id: 't1', title: 'Draft Q1 learning roadmap', block: '25m · Deep work', done: false },
  { id: 't2', title: 'Review weekly habit cadence', block: '15m · Planning', done: false },
  { id: 't3', title: 'Prepare tomorrow’s top 3 priorities', block: '10m · Shutdown', done: true },
];

const CONSOLE_TABS: readonly { id: ConsoleTabId; label: string }[] = [
  { id: 'planner', label: 'Planner' },
  { id: 'focus', label: 'Focus' },
  { id: 'habits', label: 'Habits' },
];

const RANKS = ['WAYFINDER', 'VANGUARD', 'ARCHITECT', 'SOVEREIGN'] as const;

function rankForLevel(level: number): string {
  return RANKS[Math.max(0, Math.min(RANKS.length - 1, level - 12))] ?? 'SOVEREIGN';
}

function getElCenter(el: HTMLElement | null): { x: number; y: number } {
  if (!el || typeof window === 'undefined') return { x: 480, y: 360 };
  const rect = el.getBoundingClientRect();
  return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
}

export interface WelcomeLiveDemoProps {
  onLaunch: () => void;
}

const WelcomeLiveDemo: React.FC<WelcomeLiveDemoProps> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const tabRefs = useRef<Record<ConsoleTabId, HTMLButtonElement | null>>({
    planner: null,
    focus: null,
    habits: null,
  });

  const [activeTab, setActiveTab] = useState<ConsoleTabId>('planner');
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [interacted, setInteracted] = useState(false);

  // Dynamic RPG Level & XP state (starts at LV 12 · WAYFINDER, 68%)
  const [level, setLevel] = useState(12);
  const [xpPct, setXpPct] = useState(68);
  const [xpTrailPct, setXpTrailPct] = useState(68);
  const [xpWrapping, setXpWrapping] = useState(false);
  const xpTimersRef = useRef<number[]>([]);

  // Planner state
  const [tasks, setTasks] = useState<DemoTask[]>(() => INITIAL_TASKS.map((t) => ({ ...t })));
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const addInputRef = useRef<HTMLInputElement>(null);

  // Focus state
  const [focusPresetMin, setFocusPresetMin] = useState<25 | 50>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusTaskName, setFocusTaskName] = useState('Draft Q1 learning roadmap');
  const [focusTodayMin, setFocusTodayMin] = useState(134);
  const [focusSessions, setFocusSessions] = useState(4);
  const focusClockRef = useRef<HTMLDivElement>(null);
  const focusCanvasRef = useRef<HTMLCanvasElement>(null);

  // Habits state
  const [habits, setHabits] = useState<DemoHabitItem[]>(() => DEMO_HABITS.map((h) => ({ ...h })));

  // Refs for clean side-effect execution strictly outside React setState updaters
  const levelRef = useRef(level);
  const xpPctRef = useRef(xpPct);
  const focusRemainingRef = useRef(focusRemainingSec);
  const focusPresetRef = useRef(focusPresetMin);
  levelRef.current = level;
  xpPctRef.current = xpPct;
  focusRemainingRef.current = focusRemainingSec;
  focusPresetRef.current = focusPresetMin;

  useEffect(() => {
    return () => {
      for (const t of xpTimersRef.current) window.clearTimeout(t);
      xpTimersRef.current = [];
    };
  }, []);

  const clearXpTimers = () => {
    for (const t of xpTimersRef.current) window.clearTimeout(t);
    xpTimersRef.current = [];
  };

  const awardXp = useCallback(
    (delta: number, origin: { x: number; y: number }, forceCeremony = false, colorOverride?: string) => {
      clearXpTimers();
      const prevXp = xpPctRef.current;
      const sum = prevXp + delta;
      const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
      const igniteColor = isDark ? '#FF3B1D' : '#E02B00';

      if (sum >= 100) {
        const nextLevel = levelRef.current + Math.floor(sum / 100);
        const remainder = sum % 100;
        // Clean level-up wrap: 100% -> 0% -> remainder
        setXpTrailPct(100);
        setXpPct(100);
        setLevel(nextLevel);
        playInterfaceSound('levelUp');
        emitMechaVfx({
          x: origin.x,
          y: origin.y,
          tier: 'ceremony',
          color: igniteColor,
          xpLabel: `LV ${nextLevel} · +${delta} XP`,
          sparkCount: 14,
        });

        const t1 = window.setTimeout(() => {
          setXpWrapping(true);
          setXpPct(0);
          setXpTrailPct(0);
          const t2 = window.setTimeout(() => {
            setXpWrapping(false);
            setXpPct(remainder);
            setXpTrailPct(remainder);
          }, 40);
          xpTimersRef.current.push(t2);
        }, reducedMotion ? 0 : 260);
        xpTimersRef.current.push(t1);
        return;
      }

      const nextXp = Math.max(0, sum);
      setXpTrailPct(nextXp);
      setXpPct(nextXp);
      // Ensure trail strictly settles equal to fill (diffPx === 0 at rest)
      const tSettle = window.setTimeout(() => {
        setXpTrailPct(nextXp);
      }, 320);
      xpTimersRef.current.push(tSettle);

      if (delta > 0) {
        emitMechaVfx({
          x: origin.x,
          y: origin.y,
          tier: forceCeremony ? 'ceremony' : 'routine',
          color: colorOverride ?? igniteColor,
          xpLabel: `+${delta} XP`,
          sparkCount: forceCeremony ? 14 : 5,
        });
      }
    },
    [reducedMotion],
  );

  // Focus countdown interval — side effects happen cleanly outside setState updaters
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const current = focusRemainingRef.current;
      if (current <= 1) {
        window.clearInterval(id);
        const mins = focusPresetRef.current;
        setFocusRunning(false);
        setFocusRemainingSec(mins * 60);
        setFocusTodayMin((m) => m + mins);
        setFocusSessions((s) => s + 1);
        playInterfaceSound('focusComplete');
        awardXp(35, getElCenter(focusClockRef.current), true);
        return;
      }
      setFocusRemainingSec(current - 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, awardXp]);

  // Focus overdrive plasma canvas (unobstructed when running, 0fps idle sleep when paused)
  useEffect(() => {
    const canvas = focusCanvasRef.current;
    if (!canvas || activeTab !== 'focus' || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    const startMs = performance.now();

    const draw = (now: number) => {
      rafId = null;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width || 360));
      const h = Math.max(1, Math.round(rect.height || 160));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isDark = document.documentElement.classList.contains('dark');
      ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

      const phase = reducedMotion ? 0.5 : (now - startMs) * 0.0055;
      const amp = focusRunning ? h * 0.055 : h * 0.022;

      // Dual overdrive rails strictly in outer top (9%) and bottom (91%) bands — 0% text overlap
      ctx.strokeStyle = focusRunning
        ? isDark
          ? 'rgba(255, 59, 29, 0.92)'
          : 'rgba(224, 43, 0, 0.88)'
        : isDark
          ? 'rgba(232, 247, 255, 0.2)'
          : 'rgba(7, 9, 13, 0.18)';
      ctx.lineWidth = focusRunning ? 2.2 : 1.2;

      ctx.beginPath();
      for (let x = 24; x <= w - 24; x += 3) {
        const u = (x - 24) / Math.max(1, w - 48);
        const env = Math.sin(u * Math.PI);
        const y =
          h * 0.905 -
          Math.sin(u * Math.PI * 6 + phase) * amp * env -
          (focusRunning ? Math.cos(u * Math.PI * 13 - phase * 1.5) * (amp * 0.3) * env : 0);
        if (x === 24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (focusRunning) {
        ctx.strokeStyle = isDark ? 'rgba(232, 247, 255, 0.58)' : 'rgba(7, 9, 13, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let x = 24; x <= w - 24; x += 4) {
          const u = (x - 24) / Math.max(1, w - 48);
          const env = Math.sin(u * Math.PI);
          const y = h * 0.095 + Math.sin(u * Math.PI * 8 - phase * 1.3) * (amp * 0.6) * env;
          if (x === 24) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      ctx.globalCompositeOperation = 'source-over';

      if (focusRunning && !reducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(performance.now());
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [activeTab, focusRunning, reducedMotion]);

  // Auto-focus inline Add task input
  useEffect(() => {
    if (addingTask) {
      addInputRef.current?.focus();
    }
  }, [addingTask]);

  const selectTab = (id: ConsoleTabId, focus = false) => {
    const prevIdx = CONSOLE_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = CONSOLE_TABS.findIndex((t) => t.id === id);
    setTabDir(nextIdx >= prevIdx ? 1 : -1);
    setActiveTab(id);
    playInterfaceSound('navigate');
    trackMarketingEvent('demo_tab_interacted');
    if (focus) tabRefs.current[id]?.focus();
  };

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const idx = CONSOLE_TABS.findIndex((t) => t.id === activeTab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % CONSOLE_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + CONSOLE_TABS.length) % CONSOLE_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = CONSOLE_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      selectTab(CONSOLE_TABS[next].id, true);
    }
  };

  const handleReset = () => {
    clearXpTimers();
    setInteracted(false);
    setLevel(12);
    setXpPct(68);
    setXpTrailPct(68);
    setXpWrapping(false);
    setTasks(INITIAL_TASKS.map((t) => ({ ...t })));
    setAddingTask(false);
    setNewTaskTitle('');
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
    setFocusTaskName('Draft Q1 learning roadmap');
    setFocusTodayMin(134);
    setFocusSessions(4);
    setHabits(DEMO_HABITS.map((h) => ({ ...h })));
    playInterfaceSound('toggle');
  };

  const toggleTask = (taskId: string, el: HTMLElement | null) => {
    setInteracted(true);
    trackMarketingEvent('demo_tab_interacted');
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const turningOn = !target.done;
    const nextTasks = tasks.map((t) => (t.id === taskId ? { ...t, done: turningOn } : t));
    setTasks(nextTasks);

    if (turningOn) {
      const allCleared = nextTasks.every((t) => t.done);
      playInterfaceSound(allCleared ? 'burst' : 'complete');
      const isDark = document.documentElement.classList.contains('dark');
      awardXp(
        20,
        getElCenter(el),
        allCleared,
        allCleared ? (isDark ? '#FF3B1D' : '#E02B00') : isDark ? '#00E599' : '#008A5B',
      );
    } else {
      playInterfaceSound('toggle');
    }
  };

  const submitNewTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) {
      setAddingTask(false);
      return;
    }
    setInteracted(true);
    setTasks((prev) => [{ id: `t-${Date.now()}`, title: trimmed, block: '25m · Planned', done: false }, ...prev]);
    setNewTaskTitle('');
    setAddingTask(false);
    playInterfaceSound('confirm');
  };

  const handoffToFocus = (task: DemoTask) => {
    setInteracted(true);
    setFocusTaskName(task.title);
    setFocusRunning(false);
    setFocusRemainingSec(focusPresetMin * 60);
    selectTab('focus');
  };

  const toggleFocus = (el: HTMLElement | null) => {
    setInteracted(true);
    trackMarketingEvent('demo_tab_interacted');
    const nextRunning = !focusRunning;
    setFocusRunning(nextRunning);
    if (nextRunning) {
      playInterfaceSound('focusStart');
      const isDark = document.documentElement.classList.contains('dark');
      emitMechaVfx({
        x: getElCenter(el).x,
        y: getElCenter(el).y,
        tier: 'ceremony',
        color: isDark ? '#FF3B1D' : '#E02B00',
        xpLabel: 'FOCUS LOCKED',
        sparkCount: 12,
      });
    } else {
      playInterfaceSound('toggle');
    }
  };

  const selectFocusPreset = (min: 25 | 50) => {
    setInteracted(true);
    setFocusPresetMin(min);
    setFocusRemainingSec(min * 60);
    setFocusRunning(false);
    playInterfaceSound('toggle');
  };

  const toggleHabit = (habitId: string, el: HTMLElement | null) => {
    setInteracted(true);
    trackMarketingEvent('demo_tab_interacted');
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const turningOn = !target.done;
    const nextHabits = habits.map((h) =>
      h.id === habitId
        ? { ...h, done: turningOn, streak: turningOn ? h.streak + 1 : Math.max(0, h.streak - 1) }
        : h,
    );
    setHabits(nextHabits);

    if (turningOn) {
      const allDone = nextHabits.every((h) => h.done);
      playInterfaceSound(allDone ? 'burst' : 'complete');
      const isDark = document.documentElement.classList.contains('dark');
      awardXp(
        15,
        getElCenter(el),
        allDone,
        allDone ? (isDark ? '#FF3B1D' : '#E02B00') : isDark ? '#00E599' : '#008A5B',
      );
    } else {
      playInterfaceSound('toggle');
    }
  };

  const doneHabits = useMemo(() => habits.filter((h) => h.done).length, [habits]);
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));
  const doneTasksCount = useMemo(() => tasks.filter((t) => t.done).length, [tasks]);
  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');
  const focusPct = Math.round((1 - focusRemainingSec / (focusPresetMin * 60)) * 100);

  return (
    <div className="mo-console mt-8" data-testid="live-demo-deck">
      {/* Top Command Ledge: Stark Inverted Dynamic Level Badge + Trailing XP Bar + Conditional Reset */}
      <div className="mo-console-ledge px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 min-w-0">
          <span
            data-vfx-xp-target="true"
            data-testid="demo-level-badge"
            className="mo-invert-slab px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-[0.14em] tabular-nums"
          >
            LV {level} · {rankForLevel(level)}
          </span>

          <div className="flex items-center gap-2.5">
            <div
              className="relative w-28 sm:w-40 h-2 bg-[var(--mo-seam)] overflow-hidden"
              role="progressbar"
              aria-label="Demo experience progress"
              aria-valuenow={xpPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span
                data-testid="demo-xp-trail"
                className={`absolute inset-y-0 left-0 bg-[var(--mo-ignite)]/45 ${
                  xpWrapping || reducedMotion ? '' : 'transition-[width] duration-300 ease-out'
                }`}
                style={{ width: `${xpTrailPct}%` }}
              />
              <span
                data-testid="demo-xp-fill"
                className={`absolute inset-y-0 left-0 bg-[var(--mo-ignite)] ${
                  xpWrapping || reducedMotion ? '' : 'transition-[width] duration-200 ease-out'
                }`}
                style={{ width: `${xpPct}%` }}
              />
            </div>
            <span
              data-testid="demo-xp-pct"
              className="font-mono text-[11px] font-bold tabular-nums text-[var(--mo-ink-2)]"
            >
              {xpPct}%
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
            IN-MEMORY SANDBOX · NO ACCOUNT
          </span>
          {interacted && (
            <button
              type="button"
              data-testid="demo-reset-btn"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 border border-[var(--mo-hairline)] font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--mo-ink-2)] hover:text-[var(--mo-ink)] hover:border-[var(--mo-ignite)] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3 text-[var(--mo-ignite)]" aria-hidden="true" />
              <span>Reset demo</span>
            </button>
          )}
        </div>
      </div>

      {/* Console Tab Bar */}
      <div className="px-4 sm:px-6 pt-3 flex items-center justify-between gap-3 border-b border-[var(--mo-hairline)]">
        <div
          role="tablist"
          aria-label="Live console tabs"
          className="inline-flex items-center gap-1"
          onKeyDown={onTabKeyDown}
        >
          {CONSOLE_TABS.map((tab) => {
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
                onClick={() => selectTab(tab.id)}
                className={`relative min-h-[42px] px-4 font-mono text-xs font-bold uppercase tracking-[0.14em] cursor-pointer transition-colors ${
                  selected ? 'text-[var(--mo-ink)]' : 'text-[var(--mo-ink-3)] hover:text-[var(--mo-ink-2)]'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="monolith-demo-tab-indicator"
                    transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--mo-ignite)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden sm:inline font-mono text-[10.5px] tabular-nums text-[var(--mo-ink-3)]">
          {activeTab === 'planner'
            ? `${doneTasksCount}/${tasks.length} complete`
            : activeTab === 'focus'
              ? `${focusTodayMin}m logged · ${focusSessions} sessions`
              : `${doneHabits}/${habits.length} checked today`}
        </span>
      </div>

      {/* Console Active Viewport (Directional 180ms slide, no blocking mode="wait") */}
      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        tabIndex={0}
        className="px-4 sm:px-6 py-6 min-h-[300px] overflow-hidden"
      >
        <motion.div
          key={activeTab}
          initial={reducedMotion ? false : { opacity: 0, x: tabDir * 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeTab === 'planner' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--mo-ink)]">Today’s priorities</h3>
                  <p className="text-xs text-[var(--mo-ink-3)] mt-0.5">
                    Check off a task for +20 XP, or send any task directly into the Focus timer.
                  </p>
                </div>

                {!addingTask ? (
                  <button
                    type="button"
                    data-testid="demo-add-task-toggle"
                    onClick={() => setAddingTask(true)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 border border-[var(--mo-hairline)] font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--mo-ink)] hover:border-[var(--mo-ignite)] cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-[var(--mo-ignite)]" aria-hidden="true" />
                    <span>Add task</span>
                  </button>
                ) : (
                  <form onSubmit={submitNewTask} className="flex items-center gap-2 w-full sm:w-auto">
                    <label htmlFor={`${baseId}-new-task`} className="sr-only">
                      New task title
                    </label>
                    <input
                      ref={addInputRef}
                      id={`${baseId}-new-task`}
                      data-testid="demo-add-task-input"
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setNewTaskTitle('');
                          setAddingTask(false);
                        }
                      }}
                      onBlur={() => {
                        if (!newTaskTitle.trim()) setAddingTask(false);
                      }}
                      placeholder="Write a task and press Enter…"
                      className="min-h-[38px] flex-1 sm:w-64 px-3 bg-[var(--mo-void)] border border-[var(--mo-ignite)] text-sm text-[var(--mo-ink)] placeholder:text-[var(--mo-ink-3)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="mo-invert-slab min-h-[38px] px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] cursor-pointer"
                    >
                      Save
                    </button>
                  </form>
                )}
              </div>

              <ul className="divide-y divide-[var(--mo-hairline)] border-y border-[var(--mo-hairline)]">
                {tasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 py-3 transition-colors"
                  >
                    <button
                      type="button"
                      data-testid={`demo-task-${task.id}`}
                      aria-pressed={task.done}
                      onClick={(e) => toggleTask(task.id, e.currentTarget)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group min-h-[40px]"
                    >
                      <span
                        aria-hidden="true"
                        className={`w-5 h-5 shrink-0 inline-flex items-center justify-center border transition-colors ${
                          task.done
                            ? 'bg-[var(--mo-emerald)] border-[var(--mo-emerald)] text-[#050608]'
                            : 'border-[var(--mo-hairline)] group-hover:border-[var(--mo-ignite)]'
                        }`}
                      >
                        {task.done && <Check className="w-3.5 h-3.5 stroke-[2.6]" />}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-semibold truncate ${
                            task.done ? 'line-through text-[var(--mo-ink-3)]' : 'text-[var(--mo-ink)]'
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="block font-mono text-[10.5px] text-[var(--mo-ink-3)]">
                          {task.block}
                        </span>
                      </span>
                    </button>

                    {!task.done ? (
                      <button
                        type="button"
                        data-testid={`demo-focus-handoff-${task.id}`}
                        onClick={() => handoffToFocus(task)}
                        className="shrink-0 inline-flex items-center gap-1.5 min-h-[34px] px-3 border border-[var(--mo-ignite)]/55 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--mo-ignite)] hover:bg-[var(--mo-ignite)] hover:text-white cursor-pointer transition-colors"
                      >
                        <Timer className="w-3 h-3" aria-hidden="true" />
                        <span>Focus</span>
                      </button>
                    ) : (
                      <span className="shrink-0 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--mo-emerald)]">
                        DONE
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeTab === 'focus' && (
            <div className="grid gap-6 lg:grid-cols-12 items-center">
              {/* Transforming Dual-Rail / Shutter Overdrive Chronometer */}
              <div
                ref={focusClockRef}
                data-testid="demo-focus-instrument"
                data-overdrive={focusRunning ? 'true' : 'false'}
                className="lg:col-span-7 mo-focus-chamber relative overflow-hidden px-6 py-8 flex flex-col items-center justify-center text-center"
              >
                {/* Dual Vermilion Overdrive Armor Lock Rails */}
                <span
                  aria-hidden="true"
                  className="mo-focus-rail mo-focus-rail-left"
                  data-overdrive={focusRunning ? 'true' : 'false'}
                />
                <span
                  aria-hidden="true"
                  className="mo-focus-rail mo-focus-rail-right"
                  data-overdrive={focusRunning ? 'true' : 'false'}
                />

                {/* Unobstructed Plasma Canvas (ABOVE chamber backing, BELOW countdown text) */}
                <canvas
                  ref={focusCanvasRef}
                  aria-hidden="true"
                  data-testid="demo-focus-canvas"
                  className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                />

                <div className="relative z-20 space-y-2">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-[var(--mo-ignite)]">
                    {focusRunning ? 'OVERDRIVE ACTIVE' : 'FOCUS CHRONOMETER'}
                  </span>
                  <p
                    data-testid="demo-focus-clock"
                    className="font-display text-6xl sm:text-7xl font-black tracking-[-0.04em] leading-none text-[var(--mo-ink)] tabular-nums"
                  >
                    {focusMm}:{focusSs}
                  </p>
                  <p className="text-xs font-medium text-[var(--mo-ink-2)] max-w-xs mx-auto truncate">
                    {focusTaskName}
                  </p>
                </div>
              </div>

              {/* Right Controls & Live Session Totals */}
              <div className="lg:col-span-5 space-y-4">
                <div className="flex items-center gap-2">
                  {([25, 50] as const).map((min) => (
                    <button
                      key={min}
                      type="button"
                      data-testid={`demo-focus-preset-${min}`}
                      aria-pressed={focusPresetMin === min}
                      onClick={() => selectFocusPreset(min)}
                      className={`flex-1 min-h-[40px] font-mono text-xs font-bold uppercase tracking-[0.12em] border cursor-pointer transition-colors ${
                        focusPresetMin === min
                          ? 'mo-invert-slab border-transparent'
                          : 'border-[var(--mo-hairline)] text-[var(--mo-ink-2)] hover:text-[var(--mo-ink)]'
                      }`}
                    >
                      {min} min
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  data-testid="demo-focus-toggle"
                  onClick={(e) => toggleFocus(e.currentTarget)}
                  className="mo-ignition-btn w-full min-h-[48px] px-5 inline-flex items-center justify-center gap-2 font-mono text-xs font-extrabold uppercase tracking-[0.14em] cursor-pointer"
                >
                  <span aria-hidden="true" className="mo-ignition-safety-bar" />
                  {focusRunning ? (
                    <>
                      <Pause className="w-4 h-4 relative z-10" aria-hidden="true" />
                      <span className="relative z-10">Pause Focus</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 relative z-10" aria-hidden="true" />
                      <span className="relative z-10">Start Focus</span>
                    </>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--mo-hairline)]">
                  <div>
                    <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
                      Logged today
                    </span>
                    <span
                      data-testid="demo-focus-minutes"
                      className="mt-1 block font-display text-2xl font-bold tabular-nums text-[var(--mo-ink)]"
                    >
                      {focusTodayMin}m
                    </span>
                  </div>
                  <div>
                    <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
                      Sessions · Block
                    </span>
                    <span
                      data-testid="demo-focus-sessions"
                      className="mt-1 block font-display text-2xl font-bold tabular-nums text-[var(--mo-ink)]"
                    >
                      {focusSessions} <span className="text-xs font-mono text-[var(--mo-ink-3)]">({focusPct}%)</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'habits' && (
            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <ul className="lg:col-span-7 divide-y divide-[var(--mo-hairline)] border-y border-[var(--mo-hairline)]">
                {habits.map((habit) => (
                  <li key={habit.id}>
                    <button
                      type="button"
                      data-testid={`demo-habit-${habit.id}`}
                      aria-pressed={habit.done}
                      onClick={(e) => toggleHabit(habit.id, e.currentTarget)}
                      className="w-full min-h-[46px] py-2.5 px-1 flex items-center justify-between gap-3 text-left cursor-pointer group"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-5 h-5 shrink-0 inline-flex items-center justify-center border transition-colors ${
                            habit.done
                              ? 'bg-[var(--mo-emerald)] border-[var(--mo-emerald)] text-[#050608]'
                              : 'border-[var(--mo-hairline)] group-hover:border-[var(--mo-ignite)]'
                          }`}
                        >
                          {habit.done && <Check className="w-3.5 h-3.5 stroke-[2.6]" />}
                        </span>
                        <span className="text-sm font-semibold text-[var(--mo-ink)] truncate">{habit.name}</span>
                        <span className="hidden sm:inline font-mono text-[10px] text-[var(--mo-ink-3)]">
                          {habit.schedule}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                          habit.done ? 'text-[var(--mo-emerald)]' : 'text-[var(--mo-ink-3)]'
                        }`}
                      >
                        {habit.streak}d
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {/* Unboxed 5-Week Heatmap with Live TODAY Cell */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-2)]">
                    5-week consistency
                  </span>
                  <span className="font-mono text-[10.5px] font-bold text-[var(--mo-emerald)] tabular-nums">
                    {doneHabits}/{habits.length} today
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5" aria-label="Five week habit heatmap">
                  {DEMO_HEATMAP.map((levelVal, idx) => {
                    const isToday = idx === DEMO_HEATMAP.length - 1;
                    const v = isToday ? todayHeat : levelVal;
                    const opacity = v === 0 ? 0.1 : v === 1 ? 0.3 : v === 2 ? 0.55 : v === 3 ? 0.78 : 1;
                    return (
                      <span
                        key={idx}
                        data-testid={isToday ? 'demo-heatmap-today' : undefined}
                        data-heat={v}
                        className={`aspect-square w-full transition-colors ${
                          isToday ? 'ring-1 ring-[var(--mo-ignite)] ring-offset-1 ring-offset-[var(--mo-plane)]' : ''
                        }`}
                        style={{
                          backgroundColor: v === 0 ? 'var(--mo-seam)' : 'var(--mo-emerald)',
                          opacity: v === 0 ? 1 : opacity,
                        }}
                        title={isToday ? `Today: level ${v}/4` : `Day ${idx + 1}: level ${v}/4`}
                      />
                    );
                  })}
                </div>
                <p className="text-xs text-[var(--mo-ink-3)]">
                  The highlighted cell updates live as you check off today’s habits.
                </p>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Console Footer CTA */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-[var(--mo-hairline)] flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-[var(--mo-ink-3)]">
          Ready for your real data? Everything stays on your device.
        </span>
        <button
          type="button"
          data-testid="demo-enter-workspace"
          onClick={onLaunch}
          className="inline-flex items-center gap-2 min-h-[38px] px-4 mo-invert-slab font-mono text-[11px] font-extrabold uppercase tracking-[0.14em] cursor-pointer transition-transform active:translate-y-[2px]"
        >
          <span>ENTER FULL WORKSPACE</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
