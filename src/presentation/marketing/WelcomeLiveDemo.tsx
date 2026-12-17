import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Flame, Pause, Play, Plus, RotateCcw, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';
import { DEMO_HABITS, DEMO_HEATMAP, type DemoHabitItem } from './demoData';

export type ConsoleTabId = 'planner' | 'focus' | 'habits';

interface ConsoleTask {
  id: string;
  title: string;
  block: string;
  done: boolean;
}

const CONSOLE_TABS: readonly { id: ConsoleTabId; label: string }[] = [
  { id: 'planner', label: 'Planner' },
  { id: 'focus', label: 'Focus' },
  { id: 'habits', label: 'Habits' },
];

const INITIAL_TASKS: readonly ConsoleTask[] = [
  { id: 't1', title: 'Draft Q1 learning roadmap', block: '25m', done: false },
  { id: 't2', title: 'Review architecture RFC notes', block: '25m', done: false },
  { id: 't3', title: 'Evening shutdown checklist', block: '15m', done: true },
];

const BASE_TOTAL_XP = 12 * 100 + 68; // Starts LV 12 · WAYFINDER at 68%

const LEVEL_RANKS: Record<number, string> = {
  12: 'WAYFINDER',
  13: 'VANGUARD',
  14: 'ARCHITECT',
  15: 'SENTINEL',
  16: 'APEX',
};

// Calibrated open-margin upper tick arc for the wide Focus optical aperture
const APERTURE_ARC_TICKS = Array.from({ length: 25 }, (_, i) => {
  const frac = i / 24;
  const x = 36 + frac * 348;
  const arch = Math.sin(frac * Math.PI) * 14;
  const major = i % 4 === 0;
  return { x: Number(x.toFixed(1)), y1: Number((24 - arch).toFixed(1)), y2: Number((24 - arch + (major ? 8 : 4)).toFixed(1)), major };
});

function getRankForLevel(level: number): string {
  return LEVEL_RANKS[level] ?? 'OVERDRIVE';
}

/**
 * Full-width precision optical horizon canvas (height: 40px) along lower Focus aperture.
 * Renders a razor-thin refracted cold-white -> electric-cobalt light caustic filament
 * and live remaining-charge progress ruler. Strictly 0fps idle when paused.
 */
function drawFocusHorizonCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tSec: number,
  running: boolean,
  remainingRatio: number,
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const midY = h * 0.48;
  const padX = 16;
  const span = Math.max(40, w - padX * 2);

  // Calibrated millimeter ruler ticks along bottom edge
  const tickCount = 32;
  for (let i = 0; i <= tickCount; i += 1) {
    const frac = i / tickCount;
    const x = padX + frac * span;
    const major = i % 4 === 0;
    const lit = frac <= remainingRatio;
    ctx.strokeStyle = lit
      ? isDark
        ? 'rgba(56, 189, 248, 0.72)'
        : 'rgba(15, 82, 232, 0.75)'
      : isDark
        ? 'rgba(244, 250, 255, 0.14)'
        : 'rgba(6, 8, 13, 0.16)';
    ctx.lineWidth = major ? 1.2 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x, h - 2);
    ctx.lineTo(x, h - (major ? 10 : 5));
    ctx.stroke();
  }

  // Baseline track
  ctx.strokeStyle = isDark ? 'rgba(244, 250, 255, 0.14)' : 'rgba(6, 8, 13, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, midY);
  ctx.lineTo(padX + span, midY);
  ctx.stroke();

  // Active remaining-charge dual-layer chromatic-split caustic filaments
  const activeSpan = span * Math.max(0.02, Math.min(1, remainingRatio));
  const steps = 72;

  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';
  const grad = ctx.createLinearGradient(padX, midY, padX + activeSpan, midY);
  grad.addColorStop(0, isDark ? '#1D6BFF' : '#0F52E8');
  grad.addColorStop(0.65, isDark ? '#38BDF8' : '#0284C7');
  grad.addColorStop(1, isDark ? '#F4FAFF' : '#06080D');

  // Layer A: Subtle offset cyan harmonic wave
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const x = padX + frac * activeSpan;
    const env = Math.sin(frac * Math.PI);
    const harm = running
      ? (Math.cos(frac * 24 + tSec * 9.2) * 3.4 + Math.sin(frac * 43 - tSec * 13.0) * 1.6) * env
      : Math.cos(frac * 14) * 1.0 * env;
    const y = midY + 1.8 + harm;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.46)' : 'rgba(2, 132, 199, 0.36)';
  ctx.lineWidth = running ? 1.5 : 1.0;
  ctx.stroke();

  // Layer B: Primary deep electric-cobalt aura + razor ice-white caustic filament
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const x = padX + frac * activeSpan;
    const env = Math.sin(frac * Math.PI);
    const wave = running
      ? (Math.sin(frac * 18 - tSec * 7.5) * 4.8 + Math.sin(frac * 37 + tSec * 11.2) * 2.0) * env
      : Math.sin(frac * 10) * 1.2 * env;
    const y = midY + wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? 'rgba(29, 107, 255, 0.48)' : 'rgba(15, 82, 232, 0.28)';
  ctx.lineWidth = running ? 6.5 : 3.8;
  ctx.stroke();

  ctx.strokeStyle = grad;
  ctx.lineWidth = running ? 1.9 : 1.35;
  ctx.stroke();

  // Precision optical cursor pin at active progress tip
  const tipX = padX + activeSpan;
  ctx.fillStyle = running ? '#FF5A1F' : isDark ? '#F4FAFF' : '#0F52E8';
  ctx.fillRect(tipX - 1.5, midY - 6, 3, 12);
  ctx.restore();
}

export const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const xpTargetRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<ConsoleTabId, HTMLButtonElement | null>>({
    planner: null,
    focus: null,
    habits: null,
  });
  const addInputRef = useRef<HTMLInputElement>(null);
  const focusCanvasRef = useRef<HTMLCanvasElement>(null);

  const [activeTab, setActiveTab] = useState<ConsoleTabId>('planner');
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [interacted, setInteracted] = useState(false);

  // Monotonic XP progression (no infinite XP farming on toggle/untoggle)
  const totalXpRef = useRef(BASE_TOTAL_XP);
  const awardedItemXpRef = useRef<Map<string, number>>(new Map());
  const [level, setLevel] = useState(12);
  const [xpPct, setXpPct] = useState(68);
  const [trailPct, setTrailPct] = useState(68);
  const [wrapping, setWrapping] = useState(false);
  const xpTimersRef = useRef<Set<number>>(new Set());

  // Planner state
  const [tasks, setTasks] = useState<ConsoleTask[]>(() => INITIAL_TASKS.map((t) => ({ ...t })));
  const [addingTask, setAddingTask] = useState(false);
  const [draftTask, setDraftTask] = useState('');

  // Focus state
  const [focusTaskTitle, setFocusTaskTitle] = useState('Draft Q1 learning roadmap');
  const [focusPresetMin, setFocusPresetMin] = useState<25 | 50>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const focusEndAtRef = useRef<number | null>(null);
  const [focusTodayMin, setFocusTodayMin] = useState(110);
  const [focusSessions, setFocusSessions] = useState(3);
  const [focusJustCompleted, setFocusJustCompleted] = useState(false);

  // Habits state
  const [habits, setHabits] = useState<DemoHabitItem[]>(() => DEMO_HABITS.map((h) => ({ ...h })));

  useEffect(() => {
    return () => {
      for (const t of xpTimersRef.current) window.clearTimeout(t);
      xpTimersRef.current.clear();
    };
  }, []);

  const scheduleXpTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      xpTimersRef.current.delete(id);
      fn();
    }, ms);
    xpTimersRef.current.add(id);
  }, []);

  const applyXpDelta = useCallback(
    (delta: number, originEl: HTMLElement | null, forceCeremony = false, color = '#38BDF8') => {
      setInteracted(true);
      const prevTotal = totalXpRef.current;
      const nextTotal = Math.max(BASE_TOTAL_XP, prevTotal + delta);
      totalXpRef.current = nextTotal;

      const prevLvl = Math.floor(prevTotal / 100);
      const nextLvl = Math.floor(nextTotal / 100);
      const nextPct = nextTotal % 100;

      if (delta < 0) {
        for (const t of xpTimersRef.current) window.clearTimeout(t);
        xpTimersRef.current.clear();
        setWrapping(false);
        setLevel(nextLvl);
        setXpPct(nextPct);
        setTrailPct(nextPct);
        playInterfaceSound('toggle');
        return;
      }

      const rect = originEl?.getBoundingClientRect() ?? xpTargetRef.current?.getBoundingClientRect();
      const ox = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
      const oy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;

      if (nextLvl > prevLvl) {
        setTrailPct(100);
        setXpPct(100);
        playInterfaceSound('burst');
        emitMechaVfx({
          x: ox,
          y: oy,
          color: '#38BDF8',
          xpLabel: `LEVEL UP · LV ${nextLvl}`,
          tier: 'ceremony',
        });

        scheduleXpTimer(() => {
          setWrapping(true);
          setLevel(nextLvl);
          setXpPct(0);
          setTrailPct(0);
          scheduleXpTimer(() => {
            setWrapping(false);
            setTrailPct(nextPct);
            setXpPct(nextPct);
          }, 40);
        }, 260);
      } else {
        setTrailPct(nextPct);
        if (reducedMotion) {
          setXpPct(nextPct);
        } else {
          scheduleXpTimer(() => {
            setXpPct(nextPct);
          }, 120);
        }
        playInterfaceSound(forceCeremony ? 'burst' : 'confirm');
        emitMechaVfx({
          x: ox,
          y: oy,
          color,
          xpLabel: `+${delta} XP`,
          tier: forceCeremony ? 'ceremony' : 'routine',
        });
      }
    },
    [reducedMotion, scheduleXpTimer],
  );

  // Wall-clock focus countdown tick (zero drift; completion handled cleanly outside setState)
  useEffect(() => {
    if (!focusRunning) {
      focusEndAtRef.current = null;
      return;
    }
    if (focusEndAtRef.current === null) {
      focusEndAtRef.current = Date.now() + focusRemainingSec * 1000;
    }
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const endAt = focusEndAtRef.current;
      if (endAt === null) return;
      const remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setFocusRemainingSec(remaining);
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRunning]);

  // Deterministic 00:00 completion
  useEffect(() => {
    if (!focusRunning || focusRemainingSec > 0) return;
    focusEndAtRef.current = null;
    setFocusRunning(false);
    setFocusJustCompleted(true);
    setFocusTodayMin((prev) => prev + focusPresetMin);
    setFocusSessions((prev) => prev + 1);
    setFocusRemainingSec(focusPresetMin * 60);
    applyXpDelta(35, focusCanvasRef.current, true, '#38BDF8');
  }, [applyXpDelta, focusPresetMin, focusRemainingSec, focusRunning]);

  // Full-width precision optical horizon canvas (height: 40px; 0fps idle when paused)
  const totalFocusSec = focusPresetMin * 60;
  const remainingRatio = Math.max(0, Math.min(1, focusRemainingSec / totalFocusSec));

  useEffect(() => {
    if (activeTab !== 'focus') return;
    const canvas = focusCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(220, Math.round(rect.width || 420));
      const cssH = 44;
      const reqW = Math.round(cssW * dpr);
      const reqH = Math.round(cssH * dpr);
      if (canvas.width !== reqW || canvas.height !== reqH) {
        canvas.width = reqW;
        canvas.height = reqH;
      }

      const isDark = document.documentElement.classList.contains('dark');
      const tSec = reducedMotion ? 0.8 : (now - start) / 1000;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFocusHorizonCanvas(ctx, cssW, cssH, tSec, focusRunning, remainingRatio, isDark);
      ctx.restore();

      if (focusRunning && !reducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(performance.now());
    const observer = new MutationObserver(() => {
      if (!rafId) draw(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [activeTab, focusRunning, remainingRatio, reducedMotion]);

  useEffect(() => {
    if (addingTask) {
      addInputRef.current?.focus();
    }
  }, [addingTask]);

  const selectTab = (id: ConsoleTabId, focusEl = false) => {
    const curIdx = CONSOLE_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = CONSOLE_TABS.findIndex((t) => t.id === id);
    setTabDir(nextIdx >= curIdx ? 1 : -1);
    setActiveTab(id);
    playInterfaceSound('toggle');
    if (focusEl) tabRefs.current[id]?.focus();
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

  const handleToggleTask = (taskId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const turningOn = !target.done;
    const nextTasks = tasks.map((t) => (t.id === taskId ? { ...t, done: turningOn } : t));
    setTasks(nextTasks);
    setInteracted(true);
    const key = `task:${taskId}`;
    if (turningOn) {
      const allCleared = nextTasks.every((t) => t.done);
      const delta = allCleared ? 25 : 15;
      awardedItemXpRef.current.set(key, delta);
      applyXpDelta(delta, e.currentTarget, allCleared, allCleared ? '#38BDF8' : '#00E599');
    } else {
      const prevAward = awardedItemXpRef.current.get(key) ?? 0;
      awardedItemXpRef.current.delete(key);
      if (prevAward > 0) {
        applyXpDelta(-prevAward, e.currentTarget);
      } else {
        playInterfaceSound('toggle');
      }
    }
  };

  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTask.trim();
    if (!trimmed) {
      setAddingTask(false);
      return;
    }
    setTasks((prev) => [
      { id: `t-${Date.now()}`, title: trimmed, block: '25m', done: false },
      ...prev,
    ]);
    setDraftTask('');
    setAddingTask(false);
    setInteracted(true);
    playInterfaceSound('confirm');
  };

  const handleFocusHandoff = (task: ConsoleTask, e: React.MouseEvent<HTMLButtonElement>) => {
    setFocusTaskTitle(task.title);
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
    setFocusJustCompleted(false);
    setInteracted(true);
    selectTab('focus');
    const rect = e.currentTarget.getBoundingClientRect();
    emitMechaVfx({
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
      color: '#1D6BFF',
      tier: 'routine',
    });
  };

  const handleToggleFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    const starting = !focusRunning;
    setFocusJustCompleted(false);
    setFocusRunning(starting);
    setInteracted(true);
    playInterfaceSound(starting ? 'burst' : 'toggle');
    const rect = e.currentTarget.getBoundingClientRect();
    emitMechaVfx({
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
      color: starting ? '#38BDF8' : '#1D6BFF',
      tier: starting ? 'ceremony' : 'routine',
    });
  };

  const handleToggleHabit = (habitId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const turningOn = !target.done;
    const nextHabits = habits.map((h) =>
      h.id === habitId
        ? { ...h, done: turningOn, streak: turningOn ? h.streak + 1 : Math.max(0, h.streak - 1) }
        : h,
    );
    setHabits(nextHabits);
    setInteracted(true);
    const key = `habit:${habitId}`;
    if (turningOn) {
      const allDone = nextHabits.every((h) => h.done);
      const delta = allDone ? 25 : 15;
      awardedItemXpRef.current.set(key, delta);
      applyXpDelta(delta, e.currentTarget, allDone, allDone ? '#38BDF8' : '#00E599');
    } else {
      const prevAward = awardedItemXpRef.current.get(key) ?? 0;
      awardedItemXpRef.current.delete(key);
      if (prevAward > 0) {
        applyXpDelta(-prevAward, e.currentTarget);
      } else {
        playInterfaceSound('toggle');
      }
    }
  };

  const handleResetDemo = () => {
    for (const t of xpTimersRef.current) window.clearTimeout(t);
    xpTimersRef.current.clear();
    totalXpRef.current = BASE_TOTAL_XP;
    awardedItemXpRef.current.clear();
    setLevel(12);
    setXpPct(68);
    setTrailPct(68);
    setWrapping(false);
    setTasks(INITIAL_TASKS.map((t) => ({ ...t })));
    setAddingTask(false);
    setDraftTask('');
    setFocusTaskTitle('Draft Q1 learning roadmap');
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
    setFocusTodayMin(110);
    setFocusSessions(3);
    setFocusJustCompleted(false);
    setHabits(DEMO_HABITS.map((h) => ({ ...h })));
    setInteracted(false);
    playInterfaceSound('toggle');
  };

  const doneTasks = useMemo(() => tasks.filter((t) => t.done).length, [tasks]);
  const taskRatioPct = Math.round((doneTasks / Math.max(1, tasks.length)) * 100);
  const nextArmedTask = useMemo(() => tasks.find((t) => !t.done) ?? tasks[0], [tasks]);

  const doneHabits = useMemo(() => habits.filter((h) => h.done).length, [habits]);
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));

  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');

  return (
    <div
      data-testid="live-demo-deck"
      className="obs-deck-baseplate relative mt-8 w-full"
    >
      {/* Corner + optical registration marks on Layer 0 backplate */}
      <span aria-hidden="true" className="obs-reg-mark top-2 left-2">+</span>
      <span aria-hidden="true" className="obs-reg-mark top-2 right-2">+</span>
      <span aria-hidden="true" className="obs-reg-mark bottom-2 left-2">+</span>
      <span aria-hidden="true" className="obs-reg-mark bottom-2 right-2">+</span>

      {/* Layer 1 & 2: Protruding Overhanging CNC-Beveled Obsidian Command Bridge */}
      <div className="obs-deck-bridge obs-pointer-reactive obs-group-pad relative z-20 flex flex-wrap items-center justify-between">
        <div className="obs-stack-group flex flex-wrap items-center min-w-0">
          <span
            data-testid="demo-level-slab"
            className="obs-invert-slab px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.14em]"
          >
            LV {level} · {getRankForLevel(level)}
          </span>

          <div
            ref={xpTargetRef}
            data-vfx-xp-target="true"
            className="obs-stack-tight flex items-center min-w-[180px] sm:min-w-[220px]"
          >
            <div className="obs-xp-track relative h-2 w-32 sm:w-44 overflow-hidden">
              {/* High-contrast #FF5A1F -> #F4FAFF RPG ghost trail (diffPx === 0 at rest) */}
              <div
                data-testid="demo-xp-trail"
                className="obs-xp-trail absolute inset-y-0 left-0"
                style={{
                  width: `${trailPct}%`,
                  transition: wrapping || reducedMotion ? 'none' : 'width 160ms ease-out',
                }}
              />
              {/* Primary Cobalt-to-Ice fill layer */}
              <div
                data-testid="demo-xp-fill"
                className="absolute inset-y-0 left-0"
                style={{
                  width: `${xpPct}%`,
                  background: 'linear-gradient(90deg, #1D6BFF 0%, #38BDF8 82%, #F4FAFF 100%)',
                  transition: wrapping || reducedMotion ? 'none' : 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            </div>
            <span
              data-testid="demo-xp-pct"
              className="font-mono text-xs font-bold tabular-nums text-[var(--obs-cryo)]"
            >
              {xpPct}%
            </span>
          </div>
        </div>

        <div className="obs-stack-group flex items-center">
          {/* Machined Role=tablist Channel Switcher */}
          <div
            role="tablist"
            aria-label="Interactive console views"
            onKeyDown={onTabKeyDown}
            className="obs-bridge-tablist obs-stack-micro inline-flex items-center p-1"
          >
            {CONSOLE_TABS.map((t) => {
              const selected = t.id === activeTab;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  role="tab"
                  type="button"
                  id={`${baseId}-tab-${t.id}`}
                  data-testid={`demo-tab-${t.id}`}
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(t.id)}
                  className="obs-bridge-tab relative min-h-[36px] px-4 font-mono text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors" 
                >
                  {selected && (
                    <motion.span
                      layoutId="obs-demo-tab-indicator"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] bg-[var(--obs-cryo)]"
                    />
                  )}
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>

          {interacted && (
            <button
              type="button"
              data-testid="demo-reset-btn"
              onClick={handleResetDemo}
              className="obs-bridge-reset obs-stack-micro inline-flex items-center min-h-[36px] px-3 font-mono text-xs uppercase tracking-[0.1em] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reset demo</span>
            </button>
          )}
        </div>
      </div>

      {/* Layer 1 Recessed Workbench Body */}
      <div className="obs-console-pad relative z-10 flex flex-col">
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          className="relative min-h-[280px] overflow-hidden"
        >
          <AnimatePresence initial={false} custom={tabDir}>
            <motion.div
              key={activeTab}
              initial={reducedMotion ? false : { opacity: 0, x: tabDir * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: tabDir * -24, position: 'absolute', inset: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              {activeTab === 'planner' && (
                <div className="obs-stack-pad grid lg:grid-cols-12 items-start">
                  {/* Left (7 cols): Elevated CNC Obsidian Task Blades */}
                  <div className="obs-stack-group lg:col-span-7 flex flex-col">
                    <div className="obs-stack-group flex items-center justify-between">
                      <div className="obs-stack-tight flex items-center">
                        <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Today&apos;s Plan</h3>
                        <span className="font-mono text-xs tabular-nums text-[var(--obs-ink-muted)]">
                          {doneTasks}/{tasks.length} done
                        </span>
                      </div>

                      {!addingTask && (
                        <button
                          type="button"
                          data-testid="demo-add-task-trigger"
                          onClick={() => setAddingTask(true)}
                          className="obs-switch obs-stack-micro inline-flex items-center px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
                          <span>Add task</span>
                        </button>
                      )}
                    </div>

                    {addingTask && (
                      <form onSubmit={handleAddTaskSubmit} className="obs-cnc-slab obs-stack-tight p-2 flex items-center">
                        <label htmlFor={`${baseId}-new-task`} className="sr-only">
                          New task title
                        </label>
                        <input
                          ref={addInputRef}
                          id={`${baseId}-new-task`}
                          data-testid="demo-add-task-input"
                          type="text"
                          value={draftTask}
                          onChange={(e) => setDraftTask(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setDraftTask('');
                              setAddingTask(false);
                            }
                          }}
                          onBlur={() => {
                            if (!draftTask.trim()) setAddingTask(false);
                          }}
                          placeholder="Write a task and press Enter…"
                          className="flex-1 min-h-[36px] bg-transparent px-2 text-sm text-[var(--obs-ink)] placeholder:text-[var(--obs-ink-muted)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="obs-cta-sm px-4 min-h-[36px] font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer"
                        >
                          <span>Add</span>
                        </button>
                      </form>
                    )}

                    <ul className="obs-stack-tight flex flex-col">
                      {tasks.map((task) => (
                        <li
                          key={task.id}
                          data-testid={`demo-task-row-${task.id}`}
                          data-done={task.done ? 'true' : 'false'}
                          className="obs-task-blade obs-pointer-reactive flex items-center justify-between gap-3 p-4"
                        >
                          <button
                            type="button"
                            data-testid={`demo-task-${task.id}`}
                            aria-pressed={task.done}
                            onClick={(e) => handleToggleTask(task.id, e)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                          >
                            <span
                              aria-hidden="true"
                              className={`w-5 h-5 shrink-0 inline-flex items-center justify-center transition-colors ${
                                task.done
                                  ? 'bg-[#00E599] text-black'
                                  : 'border border-[var(--obs-rim-muted)] group-hover:border-[var(--obs-cryo)]'
                              }`}
                            >
                              {task.done && <Check className="w-4 h-4 stroke-[2.5]" />}
                            </span>
                            <span
                              className={`text-sm sm:text-base font-medium truncate transition-colors ${
                                task.done
                                  ? 'text-[var(--obs-ink-muted)] line-through decoration-[#00E599]/60'
                                  : 'text-[var(--obs-ink)]'
                              }`}
                            >
                              {task.title}
                            </span>
                            <span className="font-mono text-xs text-[var(--obs-ink-muted)] shrink-0">
                              {task.block}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-testid={`demo-task-focus-${task.id}`}
                            onClick={(e) => handleFocusHandoff(task, e)}
                            className="obs-stack-micro inline-flex items-center min-h-[32px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-accent)] hover:bg-[var(--obs-cobalt)]/15 cursor-pointer transition-colors shrink-0"
                          >
                            <Timer className="w-4 h-4" aria-hidden="true" />
                            <span>Focus</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Right (5 cols): Floating Elevated Obsidian Telemetry Slate (Pure Live Data) */}
                  <aside
                    aria-label="Daily plan telemetry"
                    className="obs-cnc-slab obs-pointer-reactive obs-panel-pad lg:col-span-5 flex flex-col"
                  >
                    <div className="obs-stack-tight flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
                        DAILY TELEMETRY
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[var(--obs-ink-muted)]">
                        {taskRatioPct}% CLEAR
                      </span>
                    </div>

                    <div className="obs-stack-tight flex items-baseline justify-between">
                      <span className="font-display text-4xl font-extrabold tabular-nums text-[var(--obs-ink)] leading-none">
                        {doneTasks}/{tasks.length}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[var(--obs-ink-secondary)]">
                        {Math.floor(focusTodayMin / 60)}h {String(focusTodayMin % 60).padStart(2, '0')}m logged
                      </span>
                    </div>

                    {/* Segmented Cobalt-to-Ice Daily Progress Bar */}
                    <div className="obs-stack-micro flex" aria-hidden="true">
                      {Array.from({ length: 10 }, (_, idx) => {
                        const lit = idx < Math.round(taskRatioPct / 10);
                        return (
                          <span
                            key={idx}
                            className="h-2 flex-1"
                            style={{
                              background: lit
                                ? idx >= 8
                                  ? '#F4FAFF'
                                  : idx >= 5
                                    ? '#38BDF8'
                                    : '#1D6BFF'
                                : 'var(--obs-heat-0)',
                            }}
                          />
                        );
                      })}
                    </div>

                    <div className="obs-stack-micro pt-4 border-t border-[var(--obs-hairline)] flex flex-col">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                        ARMED FOCUS BLOCK
                      </span>
                      <span className="text-sm font-semibold text-[var(--obs-ink)] truncate">
                        {nextArmedTask?.title ?? focusTaskTitle}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[var(--obs-accent)]">
                        {nextArmedTask?.block ?? '25m'} · READY
                      </span>
                    </div>
                  </aside>
                </div>
              )}

              {activeTab === 'focus' && (
                <div className="obs-stack-pad grid lg:grid-cols-12 items-center">
                  {/* Left/Center (7 cols): Wide Sculptural Obsidian Optical Aperture (Zero 236x236 Box, Zero Wireframe Rings) */}
                  <div
                    data-testid="focus-overdrive-chamber"
                    data-running={focusRunning ? 'true' : 'false'}
                    className="obs-focus-aperture lg:col-span-7 relative  overflow-hidden flex flex-col justify-between p-6"
                  >
                    {/* Precision Multi-Part Parametric SVG CNC Obsidian Shutter Wings (Slide outward +-26px = 52px total) */}
                    <svg
                      data-testid="focus-clamp-left"
                      aria-hidden="true"
                      viewBox="0 0 48 200"
                      preserveAspectRatio="none"
                      className="obs-shutter-wing obs-shutter-left pointer-events-none absolute inset-y-2 left-4 z-20 w-11 h-[calc(100%-16px)]"
                    >
                      <defs>
                        <linearGradient id={`${baseId}-wing-l`} x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#1B2436" />
                          <stop offset="52%" stopColor="#0A0E16" />
                          <stop offset="100%" stopColor="#030407" />
                        </linearGradient>
                        <linearGradient id={`${baseId}-rim-l`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#F4FAFF" stopOpacity="0.88" />
                          <stop offset="48%" stopColor="#38BDF8" stopOpacity="0.72" />
                          <stop offset="100%" stopColor="#1D6BFF" stopOpacity="0.45" />
                        </linearGradient>
                      </defs>
                      {/* Outer stepped 45-deg CNC obsidian armor plate */}
                      <polygon
                        points="2,2 34,2 45,18 45,182 34,198 2,198"
                        fill={`url(#${baseId}-wing-l)`}
                        stroke={`url(#${baseId}-rim-l)`}
                        strokeWidth="1.4"
                      />
                      {/* Recessed structural panel groove */}
                      <polyline
                        points="12,16 32,28 32,172 12,184"
                        fill="none"
                        stroke="#38BDF8"
                        strokeOpacity="0.34"
                        strokeWidth="1"
                      />
                      {/* Micro-vent cutouts */}
                      <rect x="10" y="42" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect x="10" y="52" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect x="10" y="145" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect x="10" y="155" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      {/* Inner hydraulic lock rail (Cobalt standby -> Signal Amber overdrive) */}
                      <rect
                        x="38"
                        y="72"
                        width="4"
                        height="56"
                        fill={focusRunning ? '#FF5A1F' : '#1D6BFF'}
                      />
                      <line x1="44" y1="22" x2="44" y2="178" stroke="#F4FAFF" strokeOpacity="0.65" strokeWidth="1" />
                    </svg>

                    <svg
                      data-testid="focus-clamp-right"
                      aria-hidden="true"
                      viewBox="0 0 48 200"
                      preserveAspectRatio="none"
                      className="obs-shutter-wing obs-shutter-right pointer-events-none absolute inset-y-2 right-4 z-20 w-11 h-[calc(100%-16px)]"
                    >
                      <defs>
                        <linearGradient id={`${baseId}-wing-r`} x1="1" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#1B2436" />
                          <stop offset="52%" stopColor="#0A0E16" />
                          <stop offset="100%" stopColor="#030407" />
                        </linearGradient>
                        <linearGradient id={`${baseId}-rim-r`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#F4FAFF" stopOpacity="0.88" />
                          <stop offset="48%" stopColor="#38BDF8" stopOpacity="0.72" />
                          <stop offset="100%" stopColor="#1D6BFF" stopOpacity="0.45" />
                        </linearGradient>
                      </defs>
                      <polygon
                        points="46,2 14,2 3,18 3,182 14,198 46,198"
                        fill={`url(#${baseId}-wing-r)`}
                        stroke={`url(#${baseId}-rim-r)`}
                        strokeWidth="1.4"
                      />
                      <polyline
                        points="36,16 16,28 16,172 36,184"
                        fill="none"
                        stroke="#38BDF8"
                        strokeOpacity="0.34"
                        strokeWidth="1"
                      />
                      <rect x="26" y="42" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect x="26" y="52" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect x="26" y="145" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect x="26" y="155" width="12" height="3" fill="#030407" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="0.7" />
                      <rect
                        x="6"
                        y="72"
                        width="4"
                        height="56"
                        fill={focusRunning ? '#FF5A1F' : '#1D6BFF'}
                      />
                      <line x1="4" y1="22" x2="4" y2="178" stroke="#F4FAFF" strokeOpacity="0.65" strokeWidth="1" />
                    </svg>

                    {/* Subtle Open-Margin Calibrated Upper Tick Arc */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 420 36"
                      className="pointer-events-none relative z-10 mx-auto w-full max-w-md h-8"
                    >
                      {APERTURE_ARC_TICKS.map((tk, idx) => (
                        <line
                          key={idx}
                          x1={tk.x}
                          y1={tk.y1}
                          x2={tk.x}
                          y2={tk.y2}
                          stroke={tk.major ? 'var(--obs-cryo)' : 'var(--obs-rim-muted)'}
                          strokeOpacity={tk.major ? (focusRunning ? 0.9 : 0.6) : 0.35}
                          strokeWidth={tk.major ? '1.3' : '0.9'}
                        />
                      ))}
                    </svg>

                    {/* Massive Razor-Crisp Countdown Floating Over Deep Volcanic Black (0% overlap) */}
                    <div className="relative z-10 flex flex-col items-center justify-center py-2 text-center">
                      <span
                        data-testid="demo-focus-readout"
                        className="font-mono text-5xl sm:text-6xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none"
                      >
                        {focusMm}:{focusSs}
                      </span>
                      <span
                        data-testid="demo-focus-status"
                        className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em]"
                        style={{ color: focusRunning ? 'var(--obs-cryo)' : 'var(--obs-ink-muted)' }}
                      >
                        {focusRunning ? 'APERTURE OPEN · OVERDRIVE' : focusJustCompleted ? 'COMPLETE · +35 XP' : 'OPTICAL STANDBY'}
                      </span>
                    </div>

                    {/* Full-Width Precision Optical Horizon Canvas (height: 40px, 0% overlap with numerals) */}
                    <canvas
                      ref={focusCanvasRef}
                      aria-hidden="true"
                      data-testid="focus-chamber-canvas"
                      className="pointer-events-none relative z-10 block w-full h-11"
                    />
                  </div>

                  {/* Right (5 cols): Machined 25m / 50m Toggle Blades + Start Focus Ignition */}
                  <div className="obs-stack-group lg:col-span-5 flex flex-col">
                    <div className="obs-stack-micro flex flex-col">
                      <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)]">
                        Active Focus Block
                      </span>
                      <h3 className="font-display text-xl font-bold text-[var(--obs-ink)]">
                        {focusTaskTitle}
                      </h3>
                      <p
                        data-testid="demo-focus-stats"
                        className="font-mono text-xs tabular-nums text-[var(--obs-ink-secondary)]"
                      >
                        Today: {Math.floor(focusTodayMin / 60)}h {String(focusTodayMin % 60).padStart(2, '0')}m ·{' '}
                        {focusSessions} sessions
                      </p>
                    </div>

                    <div className="obs-stack-tight flex flex-wrap items-center">
                      {([25, 50] as const).map((min) => {
                        const active = focusPresetMin === min;
                        return (
                          <button
                            key={min}
                            type="button"
                            data-testid={`demo-focus-preset-${min}`}
                            data-active={active ? 'true' : 'false'}
                            aria-pressed={active}
                            onClick={() => {
                              setFocusPresetMin(min);
                              setFocusRemainingSec(min * 60);
                              setFocusRunning(false);
                              setFocusJustCompleted(false);
                              setInteracted(true);
                              playInterfaceSound('toggle');
                            }}
                            className="obs-switch px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                          >
                            {min}m
                          </button>
                        );
                      })}
                    </div>

                    <div className="obs-stack-group flex flex-wrap items-center pt-2">
                      <button
                        type="button"
                        data-testid="demo-focus-toggle"
                        onClick={handleToggleFocus}
                        className="obs-cta-sm obs-stack-tight inline-flex items-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
                      >
                        {focusRunning ? (
                          <>
                            <Pause className="w-4 h-4" aria-hidden="true" />
                            <span>Pause Focus</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" aria-hidden="true" />
                            <span>Start Focus</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid="demo-focus-reset"
                        onClick={() => {
                          setFocusRunning(false);
                          setFocusRemainingSec(focusPresetMin * 60);
                          setFocusJustCompleted(false);
                          playInterfaceSound('toggle');
                        }}
                        className="obs-switch obs-stack-tight inline-flex items-center min-h-[44px] px-4 font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'habits' && (
                <div className="obs-stack-pad grid lg:grid-cols-12 items-start">
                  {/* Left (7 cols): Elevated Obsidian Habit Latch Blades */}
                  <div className="obs-stack-group lg:col-span-7 flex flex-col">
                    <div className="obs-stack-tight flex items-center justify-between">
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Daily Habits</h3>
                      <span className="font-mono text-xs font-bold tabular-nums text-[#00E599]">
                        {doneHabits}/{habits.length} complete
                      </span>
                    </div>

                    <ul className="obs-stack-tight flex flex-col">
                      {habits.map((h) => (
                        <li
                          key={h.id}
                          data-done={h.done ? 'true' : 'false'}
                          className="obs-task-blade obs-pointer-reactive"
                        >
                          <button
                            type="button"
                            data-testid={`demo-habit-${h.id}`}
                            aria-pressed={h.done}
                            onClick={(e) => handleToggleHabit(h.id, e)}
                            className="w-full flex items-center justify-between gap-3 p-4 text-left cursor-pointer"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 shrink-0 inline-flex items-center justify-center transition-colors ${
                                  h.done
                                    ? 'bg-[#00E599] text-black'
                                    : 'border border-[var(--obs-rim-muted)]'
                                }`}
                              >
                                {h.done && <Check className="w-4 h-4 stroke-[2.5]" />}
                              </span>
                              <span className="text-sm font-medium text-[var(--obs-ink)] truncate">
                                {h.name}
                              </span>
                            </span>

                            <span className="obs-stack-micro inline-flex items-center font-mono text-xs tabular-nums text-[var(--obs-accent)] shrink-0">
                              <Flame className="w-4 h-4 text-[#FF5A1F]" aria-hidden="true" />
                              <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Right (5 cols): Recessed CNC-Machined 5-Week Glossy Cut-Obsidian Keycap Matrix */}
                  <div className="obs-stack-group lg:col-span-5 flex flex-col">
                    <div className="obs-stack-tight flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-ink-secondary)]">
                        5-Week Keycap Matrix
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-accent)]">
                        TODAY · {doneHabits}/{habits.length}
                      </span>
                    </div>

                    <div className="obs-well p-4">
                      <div
                        className="obs-stack-tight grid grid-cols-7"
                        role="img"
                        aria-label={`Five-week habit heatmap, today intensity level ${todayHeat} of 4`}
                      >
                        {DEMO_HEATMAP.map((baseVal, idx) => {
                          const isToday = idx === DEMO_HEATMAP.length - 1;
                          const v = isToday ? todayHeat : baseVal;
                          return (
                            <span
                              key={idx}
                              data-testid={isToday ? 'demo-heatmap-today' : undefined}
                              data-heat={v}
                              data-today={isToday ? 'true' : 'false'}
                              className="obs-keycap aspect-square"
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Persistent Structural Footer Rail — ENTER FULL WORKSPACE visible across Planner, Focus & Habits */}
        <div className="obs-stack-group flex flex-wrap items-center justify-between pt-4 border-t border-[var(--obs-hairline)]">
          <span className="font-mono text-xs text-[var(--obs-ink-muted)]">
            Live sandbox · Local-first HUD preview
          </span>
          <button
            type="button"
            data-testid="demo-enter-workspace"
            onClick={onLaunch}
            className="obs-cta-sm obs-stack-tight inline-flex items-center justify-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
          >
            <span>ENTER FULL WORKSPACE</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
