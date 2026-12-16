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

const LEVEL_RANKS: Record<number, string> = {
  12: 'WAYFINDER',
  13: 'VANGUARD',
  14: 'ARCHITECT',
  15: 'SENTINEL',
  16: 'APEX',
};

function getRankForLevel(level: number): string {
  return LEVEL_RANKS[level] ?? 'OVERDRIVE';
}

function project3D(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  cx: number,
  cy: number,
  fov: number,
): { x: number; y: number } {
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = x * cz - y * sz;
  const y1 = x * sz + y * cz;
  const cxr = Math.cos(rx);
  const sxr = Math.sin(rx);
  const y2 = y1 * cxr - z * sxr;
  const z2 = y1 * sxr + z * cxr;
  const cyr = Math.cos(ry);
  const syr = Math.sin(ry);
  const x3 = x1 * cyr + z2 * syr;
  const z3 = -x1 * syr + z2 * cyr;
  const scale = fov / Math.max(80, fov + z3);
  return { x: cx + x3 * scale, y: cy + y2 * scale };
}

function drawFocusChamberCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tSec: number,
  running: boolean,
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const fov = minDim * 1.95;

  // Keep central timer readout unobstructed
  const safeR = minDim * 0.29;

  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

  const rings = [
    {
      radius: minDim * 0.43,
      rx: 0.85,
      ry: tSec * (running ? 1.35 : 0.2),
      rz: 0.3,
      color: running ? (isDark ? '#2EE6FF' : '#0F52E8') : isDark ? '#1D6BFF' : '#0F52E8',
      width: running ? 2.1 : 1.4,
      alpha: running ? (isDark ? 0.9 : 0.72) : isDark ? 0.45 : 0.35,
    },
    {
      radius: minDim * 0.39,
      rx: -0.95,
      ry: -tSec * (running ? 1.65 : 0.15),
      rz: -0.5,
      color: running ? '#FF5A1F' : isDark ? '#2EE6FF' : '#0284C7',
      width: running ? 1.6 : 1.1,
      alpha: running ? 0.72 : 0.32,
    },
  ];

  const steps = 64;
  for (const ring of rings) {
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      const pt = project3D(
        Math.cos(a) * ring.radius,
        Math.sin(a) * ring.radius,
        0,
        ring.rx,
        ring.ry,
        ring.rz,
        cx,
        cy,
        fov,
      );
      if (Math.hypot(pt.x - cx, pt.y - cy) < safeR) {
        penDown = false;
        continue;
      }
      if (!penDown) {
        ctx.moveTo(pt.x, pt.y);
        penDown = true;
      } else {
        ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = ring.alpha;
    ctx.lineWidth = ring.width;
    ctx.stroke();
  }

  // Subtle plasma arcs between unlocked clamp nodes when running
  if (running) {
    const arcAngles = [0, Math.PI];
    for (const baseAng of arcAngles) {
      const rArc = minDim * 0.45;
      ctx.beginPath();
      for (let s = 0; s <= 12; s += 1) {
        const frac = s / 12;
        const ang = baseAng - 0.38 + frac * 0.76;
        const jitter =
          s === 0 || s === 12 ? 0 : Math.sin(tSec * 22 + s * 3.1 + baseAng) * 4.5 * Math.sin(frac * Math.PI);
        const px = cx + Math.cos(ang) * (rArc + jitter);
        const py = cy + Math.sin(ang) * (rArc + jitter);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = isDark ? '#7CE8FF' : '#0F52E8';
      ctx.globalAlpha = isDark ? 0.75 : 0.58;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  ctx.restore();
}

export const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const chassisRef = useRef<HTMLDivElement>(null);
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

  // Dynamic RPG progression state (starts LV 12 · WAYFINDER at 68%)
  const [level, setLevel] = useState(12);
  const [xpPct, setXpPct] = useState(68);
  const [trailPct, setTrailPct] = useState(68);
  const [wrapping, setWrapping] = useState(false);
  const xpTimersRef = useRef<Set<number>>(new Set());

  // Planner state
  const [tasks, setTasks] = useState<ConsoleTask[]>(() => INITIAL_TASKS.map((t) => ({ ...t })));
  const [addingTask, setAddingTask] = useState(false);
  const [draftTask, setDraftTask] = useState('');

  // Focus Overdrive Chamber state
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

  // Pointer-tracked rim specular glint on chassis (--mx/--my, zero React setState)
  useEffect(() => {
    const el = chassisRef.current;
    if (!el || reducedMotion || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    let rafId = 0;
    let clientX = 0;
    let clientY = 0;

    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const my = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
      el.style.setProperty('--mx', `${mx.toFixed(1)}%`);
      el.style.setProperty('--my', `${my.toFixed(1)}%`);
    };

    const onMove = (e: PointerEvent) => {
      clientX = e.clientX;
      clientY = e.clientY;
      if (!rafId) rafId = requestAnimationFrame(update);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  // Cleanup XP timers on unmount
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

  const awardXp = useCallback(
    (delta: number, originEl: HTMLElement | null, forceCeremony = false, color = '#2EE6FF') => {
      setInteracted(true);
      const rect = originEl?.getBoundingClientRect() ?? xpTargetRef.current?.getBoundingClientRect();
      const ox = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
      const oy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;

      const rawNext = xpPct + delta;
      const leveledUp = rawNext >= 100;

      if (leveledUp) {
        const remainder = rawNext % 100;
        const nextLvl = level + Math.floor(rawNext / 100);
        // Clean 100% -> 0% -> remainder wrap
        setTrailPct(100);
        setXpPct(100);
        playInterfaceSound('burst');
        emitMechaVfx({
          x: ox,
          y: oy,
          color: '#2EE6FF',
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
            setTrailPct(remainder);
            setXpPct(remainder);
          }, 40);
        }, 260);
      } else {
        const clamped = Math.max(0, rawNext);
        setTrailPct(clamped);
        if (reducedMotion) {
          setXpPct(clamped);
        } else {
          scheduleXpTimer(() => {
            setXpPct(clamped);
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
    [level, reducedMotion, scheduleXpTimer, xpPct],
  );

  // Wall-clock focus countdown tick (zero drift; completion handled cleanly OUTSIDE React setState updaters)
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

  // Handle Focus 00:00 completion strictly OUTSIDE React setState updaters
  useEffect(() => {
    if (!focusRunning || focusRemainingSec > 0) return;
    focusEndAtRef.current = null;
    setFocusRunning(false);
    setFocusJustCompleted(true);
    setFocusTodayMin((prev) => prev + focusPresetMin);
    setFocusSessions((prev) => prev + 1);
    setFocusRemainingSec(focusPresetMin * 60);
    awardXp(35, focusCanvasRef.current, true, '#2EE6FF');
  }, [awardXp, focusPresetMin, focusRemainingSec, focusRunning]);

  // Focus Overdrive Chamber live 3D-gyro / plasma canvas (0fps idle when paused & settled)
  useEffect(() => {
    if (activeTab !== 'focus') return;
    const canvas = focusCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cssSize = 232;
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      rafId = 0;
      const isDark = document.documentElement.classList.contains('dark');
      const tSec = reducedMotion ? 0.8 : (now - start) / 1000;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFocusChamberCanvas(ctx, cssSize, cssSize, tSec, focusRunning, isDark);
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
  }, [activeTab, focusRunning, reducedMotion]);

  // Auto-focus inline + Add task input when disclosed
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
    if (turningOn) {
      const allCleared = nextTasks.every((t) => t.done);
      awardXp(allCleared ? 25 : 15, e.currentTarget, allCleared, allCleared ? '#2EE6FF' : '#00E599');
    } else {
      playInterfaceSound('toggle');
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
      color: starting ? '#2EE6FF' : '#1D6BFF',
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
    if (turningOn) {
      const allDone = nextHabits.every((h) => h.done);
      awardXp(allDone ? 25 : 15, e.currentTarget, allDone, allDone ? '#2EE6FF' : '#00E599');
    } else {
      playInterfaceSound('toggle');
    }
  };

  const handleResetDemo = () => {
    for (const t of xpTimersRef.current) window.clearTimeout(t);
    xpTimersRef.current.clear();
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

  const doneHabits = useMemo(() => habits.filter((h) => h.done).length, [habits]);
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));

  const totalFocusSec = focusPresetMin * 60;
  const focusProgress = Math.max(0, Math.min(1, 1 - focusRemainingSec / totalFocusSec));
  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');
  const focusCirc = 2 * Math.PI * 84;

  return (
    <div
      ref={chassisRef}
      data-testid="live-demo-deck"
      className="obs-chamfer obs-pointer-reactive mt-8 w-full"
    >
      <div className="obs-chamfer-face p-6 flex flex-col gap-6">
        {/* Top Machined Command Ledge: Inverted Level Slab + Trailing Cobalt/Cryo XP Bar + Conditional Reset */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--obs-hairline)]">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
            <span
              data-testid="demo-level-slab"
              className="obs-invert-slab px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.14em]"
            >
              LV {level} · {getRankForLevel(level)}
            </span>

            <div
              ref={xpTargetRef}
              data-vfx-xp-target="true"
              className="flex items-center gap-2 min-w-[180px] sm:min-w-[220px]"
            >
              <div className="obs-well relative h-2 w-32 sm:w-44 overflow-hidden">
                {/* Trailing energy layer (at rest: trail === fill, diffPx === 0) */}
                <div
                  data-testid="demo-xp-trail"
                  className="absolute inset-y-0 left-0 bg-[#2EE6FF]/60"
                  style={{
                    width: `${trailPct}%`,
                    transition: wrapping || reducedMotion ? 'none' : 'width 160ms ease-out',
                  }}
                />
                {/* Primary Cobalt-to-Cryo fill layer */}
                <div
                  data-testid="demo-xp-fill"
                  className="absolute inset-y-0 left-0"
                  style={{
                    width: `${xpPct}%`,
                    background: 'linear-gradient(90deg, #1D6BFF 0%, #2EE6FF 85%, #EDF9FF 100%)',
                    transition: wrapping || reducedMotion ? 'none' : 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                />
              </div>
              <span
                data-testid="demo-xp-pct"
                className="font-mono text-xs font-bold tabular-nums text-[var(--obs-accent)]"
              >
                {xpPct}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Role=tablist Channel Switcher */}
            <div
              role="tablist"
              aria-label="Interactive console views"
              onKeyDown={onTabKeyDown}
              className="obs-well inline-flex items-center gap-1 p-1"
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
                    className={`relative min-h-[36px] px-4 font-mono text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                      selected
                        ? 'text-[var(--obs-ink)]'
                        : 'text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)]'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="obs-demo-tab-indicator"
                        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] bg-[var(--obs-cryo)] shadow-[0_0_10px_var(--obs-cryo)]"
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
                className="inline-flex items-center gap-1 min-h-[36px] px-3 font-mono text-xs uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-accent)] cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset demo</span>
              </button>
            )}
          </div>
        </div>

        {/* Directional Sliding Tab Viewport (NO mode="wait") */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          className="relative min-h-[304px] overflow-hidden"
        >
          <AnimatePresence initial={false} custom={tabDir}>
            <motion.div
              key={activeTab}
              initial={reducedMotion ? false : { opacity: 0, x: tabDir * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: tabDir * -28, position: 'absolute', inset: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              {activeTab === 'planner' && (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Today&apos;s Plan</h3>
                      <span className="font-mono text-xs tabular-nums text-[var(--obs-ink-muted)]">
                        {tasks.filter((t) => t.done).length}/{tasks.length} done
                      </span>
                    </div>

                    {!addingTask ? (
                      <button
                        type="button"
                        data-testid="demo-add-task-trigger"
                        onClick={() => setAddingTask(true)}
                        className="obs-switch inline-flex items-center gap-1 px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[var(--obs-accent)]" aria-hidden="true" />
                        <span>Add task</span>
                      </button>
                    ) : null}
                  </div>

                  {addingTask && (
                    <form onSubmit={handleAddTaskSubmit} className="obs-well p-2 flex items-center gap-2">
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

                  {/* Recessed L1 Task List Trough */}
                  <ul className="obs-well divide-y divide-[var(--obs-hairline)]">
                    {tasks.map((task) => (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-4 px-4 py-3"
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
                                ? 'bg-[#00E599] text-[#03060E]'
                                : 'border border-[var(--obs-rim-muted)] group-hover:border-[var(--obs-cryo)]'
                            }`}
                          >
                            {task.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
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
                          className="inline-flex items-center gap-1 min-h-[32px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-accent)] hover:bg-[var(--obs-cobalt)]/15 cursor-pointer transition-colors shrink-0"
                        >
                          <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Focus</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeTab === 'focus' && (
                <div className="grid gap-8 md:grid-cols-[248px_1fr] items-center">
                  {/* Multi-layered Parametric SVG + Live 3D-Gyro/Plasma Canvas Focus Overdrive Chamber */}
                  <div
                    data-testid="focus-overdrive-chamber"
                    data-running={focusRunning ? 'true' : 'false'}
                    className="obs-well relative mx-auto w-[232px] h-[232px] flex items-center justify-center overflow-hidden"
                  >
                    <canvas
                      ref={focusCanvasRef}
                      aria-hidden="true"
                      data-testid="focus-chamber-canvas"
                      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                    />
                    <svg
                      viewBox="0 0 232 232"
                      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
                      role="img"
                      aria-label={`Focus timer ${focusMm}:${focusSs}, ${focusRunning ? 'running' : 'ready'}`}
                    >
                      {/* Machined corner vernier brackets */}
                      <g stroke="var(--obs-rim-cobalt)" strokeWidth="1.2" opacity="0.65" fill="none">
                        <polyline points="8,22 8,8 22,8" />
                        <polyline points="210,8 224,8 224,22" />
                        <polyline points="8,210 8,224 22,224" />
                        <polyline points="210,224 224,224 224,210" />
                      </g>
                      {/* Outer recessed track & energized cobalt-to-cryo remaining-charge arc */}
                      <circle
                        cx="116"
                        cy="116"
                        r="84"
                        fill="none"
                        stroke="var(--obs-hairline)"
                        strokeWidth="6"
                      />
                      <circle
                        cx="116"
                        cy="116"
                        r="84"
                        fill="none"
                        stroke={focusRunning ? '#2EE6FF' : '#1D6BFF'}
                        strokeWidth="6"
                        strokeLinecap="butt"
                        strokeDasharray={focusCirc}
                        strokeDashoffset={focusCirc * focusProgress}
                        opacity={focusRunning ? 0.92 : 0.45}
                        transform="rotate(-90 116 116)"
                        style={{ transition: 'stroke-dashoffset 260ms linear, stroke 240ms ease, opacity 240ms ease' }}
                      />

                      {/* Left Beveled Mechanical Locking Clamp (visibly unlocks & ignites on Start Focus) */}
                      <g
                        data-testid="focus-clamp-left"
                        className="obs-focus-clamp"
                        style={{
                          transform: focusRunning ? 'translateX(-12px)' : 'translateX(0px)',
                        }}
                      >
                        <polygon
                          points="14,88 30,88 38,96 38,136 30,144 14,144 14,132 24,132 24,100 14,100"
                          fill="var(--obs-door-mid)"
                          stroke={focusRunning ? '#2EE6FF' : 'var(--obs-rim-ice)'}
                          strokeWidth="1.4"
                        />
                        <rect
                          x="18"
                          y="108"
                          width="4"
                          height="16"
                          fill={focusRunning ? '#FF5A1F' : '#1D6BFF'}
                        />
                      </g>

                      {/* Right Beveled Mechanical Locking Clamp */}
                      <g
                        data-testid="focus-clamp-right"
                        className="obs-focus-clamp"
                        style={{
                          transform: focusRunning ? 'translateX(12px)' : 'translateX(0px)',
                        }}
                      >
                        <polygon
                          points="218,88 202,88 194,96 194,136 202,144 218,144 218,132 208,132 208,100 218,100"
                          fill="var(--obs-door-mid)"
                          stroke={focusRunning ? '#2EE6FF' : 'var(--obs-rim-ice)'}
                          strokeWidth="1.4"
                        />
                        <rect
                          x="210"
                          y="108"
                          width="4"
                          height="16"
                          fill={focusRunning ? '#FF5A1F' : '#1D6BFF'}
                        />
                      </g>
                    </svg>

                    {/* Single Massive Countdown Readout (NEVER duplicated side-by-side) */}
                    <div className="relative z-30 flex flex-col items-center justify-center text-center">
                      <span
                        data-testid="demo-focus-readout"
                        className="font-mono text-4xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none"
                      >
                        {focusMm}:{focusSs}
                      </span>
                      <span
                        data-testid="demo-focus-status"
                        className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em]"
                        style={{ color: focusRunning ? '#2EE6FF' : 'var(--obs-ink-muted)' }}
                      >
                        {focusRunning ? 'OVERDRIVE' : focusJustCompleted ? 'COMPLETE · +35 XP' : 'STANDBY'}
                      </span>
                    </div>
                  </div>

                  {/* Focus Controls & Stats */}
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1">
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

                    <div className="flex flex-wrap items-center gap-2">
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

                    <div className="flex flex-wrap items-center gap-4 pt-2">
                      <button
                        type="button"
                        data-testid="demo-focus-toggle"
                        onClick={handleToggleFocus}
                        className="obs-cta-sm inline-flex items-center gap-2 min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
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
                        className="obs-switch inline-flex items-center gap-2 min-h-[44px] px-4 font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-[var(--obs-accent)]" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'habits' && (
                <div className="grid gap-8 lg:grid-cols-12 items-start">
                  <div className="lg:col-span-7 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Daily Habits</h3>
                      <span className="font-mono text-xs font-bold tabular-nums text-[#00E599]">
                        {doneHabits}/{habits.length} complete
                      </span>
                    </div>

                    <ul className="obs-well divide-y divide-[var(--obs-hairline)]">
                      {habits.map((h) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            data-testid={`demo-habit-${h.id}`}
                            aria-pressed={h.done}
                            onClick={(e) => handleToggleHabit(h.id, e)}
                            className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left cursor-pointer hover:bg-[var(--obs-cobalt)]/8 transition-colors"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 shrink-0 inline-flex items-center justify-center transition-colors ${
                                  h.done
                                    ? 'bg-[#00E599] text-[#03060E]'
                                    : 'border border-[var(--obs-rim-muted)]'
                                }`}
                              >
                                {h.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </span>
                              <span className="text-sm font-medium text-[var(--obs-ink)] truncate">
                                {h.name}
                              </span>
                            </span>

                            <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--obs-accent)] shrink-0">
                              <Flame className="w-3.5 h-3.5 text-[#FF5A1F]" aria-hidden="true" />
                              <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Recessed L1 5-Week Heatmap with Live TODAY Cell */}
                  <div className="lg:col-span-5 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-ink-secondary)]">
                        5-Week Consistency
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-accent)]">
                        TODAY · {doneHabits}/{habits.length}
                      </span>
                    </div>

                    <div className="obs-well p-4">
                      <div
                        className="grid grid-cols-7 gap-2"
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
                              className={`aspect-square transition-all duration-200 ${
                                isToday ? 'ring-2 ring-[var(--obs-cryo)]' : ''
                              }`}
                              style={{
                                backgroundColor:
                                  v === 0
                                    ? 'var(--obs-heat-0)'
                                    : isToday
                                      ? '#00E599'
                                      : v >= 4
                                        ? '#2EE6FF'
                                        : '#1D6BFF',
                                opacity: v === 0 ? 1 : 0.3 + v * 0.175,
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="demo-enter-workspace"
                      onClick={onLaunch}
                      className="obs-cta-sm w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
                    >
                      <span>ENTER FULL WORKSPACE</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
