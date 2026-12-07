import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  Dumbbell,
  Flame,
  Lock,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ScanLine,
  Shield,
  Target,
  Timer,
  Wind,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';
import { CornerBrackets } from '../design-system/CornerBrackets';
import {
  MechaCard as ChamferPanel,
  MechaCard as GlassPanel,
  MechaChip as HudChip,
  MechaGauge as SegmentedGauge,
} from './MechaSurface';
import { useReducedMotionSafe } from '../design-system/motion';
import {
  DEMO_COACH_PROMPTS,
  DEMO_DASHBOARD,
  DEMO_FOCUS,
  DEMO_HABITS,
  DEMO_HEATMAP,
  DEMO_TABS,
  type DemoCoachPrompt,
  type DemoHabitItem,
  type DemoTabId,
} from './demoData';
import { FAQ_ITEMS } from './faqData';
import { EXTRA_SYSTEMS, FEATURE_MODULES, type FeatureIconKey } from './featuresData';
import { LaunchCta, Reveal, RevealItem, SectionTitle } from './MarketingChrome';
import { GITHUB_URL, LICENSE_NAME, MARKETING_FLAGS } from './marketingConfig';
import { trackMarketingEvent } from './analytics';
import { useMarketingServices } from './MarketingServicesContext';
import { PLAN_SUMMARY } from './pricingData';
import { Counter } from './WelcomeHeroParts';

export const FEATURE_ICONS: Record<FeatureIconKey, React.ComponentType<{ className?: string }>> = {
  coach: Brain,
  habits: Repeat,
  goals: Target,
  planner: CalendarDays,
  focus: Timer,
  workouts: Dumbbell,
  nutrition: ScanLine,
  breathing: Wind,
};

const sectionWrap = 'relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 scroll-mt-16';

/* -------------------------------------------------------------------------- */
/* 1. Playable "Live Command Deck" Interactive Sandbox (100% In-Memory State) */
/* -------------------------------------------------------------------------- */
const TypedText: React.FC<{ text: string; active: boolean }> = ({ text, active }) => {
  const reducedMotion = useReducedMotionSafe();
  const [n, setN] = useState(reducedMotion ? text.length : 0);
  useEffect(() => {
    if (reducedMotion || !active) {
      setN(text.length);
      return;
    }
    setN(0);
    const id = window.setInterval(() => setN((c) => (c >= text.length ? c : c + 3)), 16);
    return () => window.clearInterval(id);
  }, [text, active, reducedMotion]);
  return (
    <>
      <span aria-hidden="true">{text.slice(0, n)}</span>
      <span className="sr-only">{text}</span>
    </>
  );
};

interface SandboxState {
  habits: DemoHabitItem[];
  objectiveDone: boolean;
  xpBonus: number;
  xpFlashKey: number;
  focusPresetMin: 25 | 50;
  focusRemainingSec: number;
  focusRunning: boolean;
  focusTodayMin: number;
  focusSessions: number;
  selectedPromptId: DemoCoachPrompt['id'];
  deployedPromptIds: DemoCoachPrompt['id'][];
  deployNotice: string | null;
}

function createInitialSandbox(): SandboxState {
  return {
    habits: DEMO_HABITS.map((h) => ({ ...h })),
    objectiveDone: false,
    xpBonus: 0,
    xpFlashKey: 0,
    focusPresetMin: 25,
    focusRemainingSec: DEMO_FOCUS.remainingSeconds,
    focusRunning: false,
    focusTodayMin: DEMO_FOCUS.todayMinutes,
    focusSessions: DEMO_FOCUS.sessions,
    selectedPromptId: 'run',
    deployedPromptIds: [],
    deployNotice: null,
  };
}

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const [active, setActive] = useState<DemoTabId>('dashboard');
  const [sandbox, setSandbox] = useState<SandboxState>(() => createInitialSandbox());
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = useId();
  const touchStart = useRef<number | null>(null);

  // Live focus chronometer countdown (pauses automatically when tab is hidden)
  useEffect(() => {
    if (!sandbox.focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setSandbox((prev) => {
        if (!prev.focusRunning) return prev;
        if (prev.focusRemainingSec <= 1) {
          return {
            ...prev,
            focusRunning: false,
            focusRemainingSec: prev.focusPresetMin * 60,
            focusTodayMin: prev.focusTodayMin + prev.focusPresetMin,
            focusSessions: prev.focusSessions + 1,
            xpBonus: prev.xpBonus + 25,
            xpFlashKey: prev.xpFlashKey + 1,
          };
        }
        return { ...prev, focusRemainingSec: prev.focusRemainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sandbox.focusRunning]);

  const metrics = useMemo(() => {
    const doneHabits = sandbox.habits.filter((h) => h.done).length;
    const habitPct = Math.round((doneHabits / sandbox.habits.length) * 100);
    const doneTasks = sandbox.objectiveDone ? 3 : 2;
    const taskPct = Math.round((doneTasks / 4) * 100);
    const focusLogged = Math.min(90, 40 + (sandbox.focusTodayMin - DEMO_FOCUS.todayMinutes));
    const focusPct = Math.round((focusLogged / 90) * 100);
    const dailyCorePct = Math.round(habitPct * 0.45 + taskPct * 0.3 + focusPct * 0.25);
    const xpPct = Math.min(100, DEMO_DASHBOARD.xp.pct + Math.round(sandbox.xpBonus * 0.48));
    const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));
    return {
      doneHabits,
      habitPct,
      doneTasks,
      taskPct,
      focusLogged,
      focusPct,
      dailyCorePct,
      xpPct,
      todayHeat,
    };
  }, [sandbox]);

  const selectTab = (id: DemoTabId, focus = false) => {
    setActive(id);
    trackMarketingEvent('demo_tab_interacted');
    if (focus) tabRefs.current[id]?.focus();
  };

  const toggleHabit = (habitId: string) => {
    trackMarketingEvent('demo_tab_interacted');
    setSandbox((prev) => ({
      ...prev,
      habits: prev.habits.map((h) =>
        h.id === habitId
          ? { ...h, done: !h.done, streak: h.done ? Math.max(0, h.streak - 1) : h.streak + 1 }
          : h,
      ),
    }));
  };

  const toggleObjective = () => {
    trackMarketingEvent('demo_tab_interacted');
    setSandbox((prev) => {
      const nextDone = !prev.objectiveDone;
      return {
        ...prev,
        objectiveDone: nextDone,
        xpBonus: nextDone ? prev.xpBonus + 25 : Math.max(0, prev.xpBonus - 25),
        xpFlashKey: nextDone ? prev.xpFlashKey + 1 : prev.xpFlashKey,
      };
    });
  };

  const setFocusPreset = (minutes: 25 | 50) => {
    trackMarketingEvent('demo_tab_interacted');
    setSandbox((prev) => ({
      ...prev,
      focusPresetMin: minutes,
      focusRemainingSec: minutes * 60,
      focusRunning: false,
    }));
  };

  const deployCoachPrompt = (prompt: DemoCoachPrompt) => {
    trackMarketingEvent('demo_tab_interacted');
    setSandbox((prev) => {
      const already = prev.deployedPromptIds.includes(prompt.id);
      const nextDeployed = already ? prev.deployedPromptIds : [...prev.deployedPromptIds, prompt.id];
      if (prompt.id === 'run') {
        return {
          ...prev,
          deployedPromptIds: nextDeployed,
          deployNotice: prompt.deploySummary,
          habits: prev.habits.map((h) =>
            h.id === 'run'
              ? { ...h, schedule: '07:10', done: true, streak: h.done ? h.streak : h.streak + 1 }
              : h,
          ),
        };
      }
      if (prompt.id === 'sprint') {
        return {
          ...prev,
          deployedPromptIds: nextDeployed,
          deployNotice: prompt.deploySummary,
          focusPresetMin: 50,
          focusRemainingSec: 50 * 60,
          focusRunning: true,
        };
      }
      return {
        ...prev,
        deployedPromptIds: nextDeployed,
        deployNotice: prompt.deploySummary,
        habits: prev.habits.map((h) =>
          h.id === 'journal'
            ? { ...h, done: true, streak: h.done ? h.streak : h.streak + 1 }
            : h,
        ),
        xpBonus: already ? prev.xpBonus : prev.xpBonus + 25,
        xpFlashKey: prev.xpFlashKey + 1,
      };
    });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const idx = DEMO_TABS.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % DEMO_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + DEMO_TABS.length) % DEMO_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = DEMO_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      selectTab(DEMO_TABS[next].id, true);
    }
  };

  const swipe = (dx: number) => {
    if (Math.abs(dx) < 48) return;
    const idx = DEMO_TABS.findIndex((t) => t.id === active);
    const next = dx < 0 ? Math.min(DEMO_TABS.length - 1, idx + 1) : Math.max(0, idx - 1);
    selectTab(DEMO_TABS[next].id);
  };

  const selectedPrompt =
    DEMO_COACH_PROMPTS.find((p) => p.id === sandbox.selectedPromptId) ?? DEMO_COACH_PROMPTS[0];
  const totalFocusSec = sandbox.focusPresetMin * 60;
  const focusProgress = Math.max(0, Math.min(1, 1 - sandbox.focusRemainingSec / totalFocusSec));
  const focusMm = String(Math.floor(sandbox.focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(sandbox.focusRemainingSec % 60).padStart(2, '0');
  const focusCirc = 2 * Math.PI * 68;

  return (
    <section id="demo" aria-labelledby="demo-title" className={sectionWrap}>
      <SectionTitle
        code="DC-01"
        id="demo-title"
        title="Live Command Deck"
        sub="Click habits, execute objectives, arm the chronometer, or deploy AI Coach actions right here. 100% in-memory — zero device storage writes."
      />

      <ChamferPanel
        variant="hero"
        chamfer="lg"
        className="mt-8 p-4 sm:p-6 overflow-hidden"
        data-testid="live-demo-deck"
      >
        {/* GPU-composited transform-only optical data-packet rail */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1px] left-2 right-4 h-[2px] z-10 overflow-hidden"
        >
          <span
            className={reducedMotion ? 'block h-full w-24' : 'hud-photon-packet block h-full w-24'}
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--accent-primary) 45%, var(--signal-emerald) 78%, transparent 100%)',
            }}
          />
        </span>

        {/* Top cockpit deck bar */}
        <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 flex-wrap">
            <HudChip tone="emerald">LIVE SANDBOX · INTERACTIVE</HudChip>
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] hidden sm:inline">
              CORE {metrics.dailyCorePct}% · HABITS {metrics.doneHabits}/{sandbox.habits.length}
            </span>
          </div>

          <button
            type="button"
            data-testid="demo-reset-btn"
            onClick={() => setSandbox(createInitialSandbox())}
            className="mecha-btn mecha-btn-secondary inline-flex items-center gap-1.5 min-h-[36px] px-3 font-mono text-[11px] uppercase tracking-[0.12em] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {/* Tab selector rail */}
        <div
          role="tablist"
          aria-label="Demo screens"
          className="mt-3 flex gap-1.5 overflow-x-auto max-w-full pb-1"
          onKeyDown={onKeyDown}
        >
          {DEMO_TABS.map((t) => {
            const selected = t.id === active;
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
                className={`relative min-h-[44px] sm:min-h-[36px] px-3.5 chamfer-xs text-sm font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                  selected
                    ? 'text-[var(--ink-primary)] bg-[var(--surface-hover)] border-[var(--border-glow)]'
                    : 'text-[var(--ink-secondary)] border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId={`${baseId}-tab-glow`}
                    className="absolute inset-x-1 top-0 h-[2px] bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-glow)]"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                  />
                )}
                <span className="font-mono text-[10.5px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mr-1.5">
                  {t.code}
                </span>
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Active Sandbox Panel */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${active}`}
          tabIndex={0}
          className="mt-3 min-h-[310px] mecha-frame mecha-cut-sm mecha-frame-quiet p-4 sm:p-5"
          onTouchStart={(e) => (touchStart.current = e.touches[0]?.clientX ?? null)}
          onTouchEnd={(e) => {
            if (touchStart.current !== null) swipe((e.changedTouches[0]?.clientX ?? 0) - touchStart.current);
            touchStart.current = null;
          }}
        >
          {active === 'dashboard' && (
            <div className="grid gap-4 sm:grid-cols-[190px_1fr]">
              {/* Angular Daily Core Gauge */}
              <div className="mecha-frame mecha-cut-sm p-4 flex flex-col items-center justify-center gap-2 relative">
                <svg viewBox="0 0 120 120" className="w-28 h-28" aria-hidden="true">
                  <polygon
                    points="60,8 106,34 106,86 60,112 14,86 14,34"
                    fill="var(--surface-panel)"
                    stroke="var(--border-strong)"
                    strokeWidth="1.5"
                  />
                  <circle cx="60" cy="60" r="40" fill="none" stroke="var(--surface-subtle)" strokeWidth="6" />
                  <circle
                    cx="60"
                    cy="60"
                    r="40"
                    fill="none"
                    stroke={metrics.dailyCorePct >= 75 ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                    strokeWidth="6"
                    strokeDasharray={2 * Math.PI * 40}
                    strokeDashoffset={2 * Math.PI * 40 * (1 - metrics.dailyCorePct / 100)}
                    transform="rotate(-90 60 60)"
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span
                    data-testid="demo-daily-core-pct"
                    className="font-hud text-2xl font-bold text-[var(--ink-primary)] tabular-nums"
                  >
                    {metrics.dailyCorePct}%
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    DAILY CORE
                  </span>
                </div>
              </div>

              <div className="space-y-3.5">
                {/* Interactive Primary Objective with Execute/Complete + floating +25 XP burst */}
                <div className="mecha-frame mecha-cut-xs p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="hud-micro text-[var(--highlight-primary)]">Primary objective</p>
                      {sandbox.objectiveDone && (
                        <span
                          key={sandbox.xpFlashKey}
                          data-testid="demo-xp-burst"
                          className="font-mono text-[11px] font-bold text-[var(--signal-emerald)] animate-pulse"
                        >
                          +25 XP LOCKED
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-base font-semibold mt-1 transition-colors ${
                        sandbox.objectiveDone
                          ? 'text-[var(--signal-emerald)] line-through decoration-[var(--signal-emerald)]/70'
                          : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {DEMO_DASHBOARD.nextAction.title}
                    </p>
                    <p className="font-mono text-xs text-[var(--ink-secondary)] mt-0.5">
                      {DEMO_DASHBOARD.nextAction.meta}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="demo-complete-objective"
                    onClick={toggleObjective}
                    className={`mecha-btn shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 text-xs font-mono uppercase tracking-[0.1em] font-semibold cursor-pointer ${
                      sandbox.objectiveDone
                        ? 'mecha-btn-secondary !text-[var(--signal-emerald)]'
                        : 'mecha-btn-primary hud-sheen'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{sandbox.objectiveDone ? 'Completed' : 'Execute / Complete'}</span>
                  </button>
                </div>

                {/* Live telemetry rows recalculated from sandbox state */}
                {[
                  {
                    label: 'Habits',
                    value: `${metrics.doneHabits} / ${sandbox.habits.length}`,
                    pct: metrics.habitPct,
                    color: 'var(--accent-primary)',
                  },
                  {
                    label: 'Tasks',
                    value: `${metrics.doneTasks} / 4`,
                    pct: metrics.taskPct,
                    color: 'var(--highlight-primary)',
                  },
                  {
                    label: 'Focus',
                    value: `${metrics.focusLogged} / 90 min`,
                    pct: metrics.focusPct,
                    color: 'var(--signal-emerald)',
                  },
                ].map((r) => (
                  <div key={r.label} className="grid grid-cols-[64px_1fr_84px] items-center gap-3">
                    <span className="font-mono text-xs uppercase text-[var(--ink-secondary)]">{r.label}</span>
                    <SegmentedGauge percent={r.pct} color={r.color} segments={16} label={`${r.label} ${r.value}`} />
                    <span className="font-mono text-xs tabular-nums text-right text-[var(--ink-primary)]">
                      {r.value}
                    </span>
                  </div>
                ))}

                {/* Live Wayfinder XP Bar */}
                <div className="pt-1 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.1em]">
                    <span className="text-[var(--ink-secondary)]">
                      LVL {DEMO_DASHBOARD.xp.level} · {DEMO_DASHBOARD.xp.rank}
                    </span>
                    <span data-testid="demo-xp-pct" className="text-[var(--highlight-primary)] tabular-nums">
                      {metrics.xpPct}% TO LVL 13 {sandbox.xpBonus > 0 ? `(+${sandbox.xpBonus} XP)` : ''}
                    </span>
                  </div>
                  <SegmentedGauge percent={metrics.xpPct} color="var(--highlight-primary)" segments={20} height={8} label="Sandbox XP progress" />
                </div>
              </div>
            </div>
          )}

          {active === 'habits' && (
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <p className="hud-micro text-[var(--ink-secondary)]">Click any habit to lock in today</p>
                <ul className="space-y-2">
                  {sandbox.habits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        data-testid={`demo-habit-${h.id}`}
                        aria-pressed={h.done}
                        onClick={() => toggleHabit(h.id)}
                        className={`w-full flex items-center justify-between gap-2 chamfer-xs border px-3 py-2.5 text-left transition-colors cursor-pointer min-h-[44px] ${
                          h.done
                            ? 'bg-[rgba(16,232,154,0.09)] border-[var(--signal-emerald)]/70'
                            : 'bg-[var(--surface-elevated)] border-[var(--border-subtle)] hover:border-[var(--accent-primary)]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-sm text-[var(--ink-primary)] min-w-0">
                          <span
                            className={`w-5 h-5 shrink-0 inline-flex items-center justify-center chamfer-xs border transition-colors ${
                              h.done
                                ? 'bg-[var(--signal-emerald)] border-[var(--signal-emerald)] text-[#030A07]'
                                : 'border-[var(--border-strong)] bg-[var(--surface-panel)]'
                            }`}
                            aria-hidden="true"
                          >
                            {h.done && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <span className="truncate font-medium">{h.name}</span>
                          <span className="font-mono text-[10px] text-[var(--ink-muted)] hidden sm:inline">
                            {h.schedule}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--highlight-primary)] shrink-0">
                          <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                          <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="hud-micro text-[var(--ink-secondary)]">5-week consistency matrix</p>
                    <span className="font-mono text-[11px] text-[var(--signal-emerald)] tabular-nums">
                      TODAY: {metrics.doneHabits}/{sandbox.habits.length}
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-7 gap-1.5 max-w-[280px]"
                    role="img"
                    aria-label={`Five-week habit heatmap, today intensity level ${metrics.todayHeat} of 4`}
                  >
                    {DEMO_HEATMAP.map((baseVal, i) => {
                      const isToday = i === DEMO_HEATMAP.length - 1;
                      const v = isToday ? metrics.todayHeat : baseVal;
                      return (
                        <span
                          key={i}
                          data-testid={isToday ? 'demo-heatmap-today' : undefined}
                          data-heat={v}
                          className={`aspect-square transition-all duration-200 ${
                            isToday ? 'ring-1 ring-[var(--ink-primary)]' : ''
                          }`}
                          style={{
                            backgroundColor:
                              v === 0
                                ? 'var(--surface-subtle)'
                                : isToday
                                  ? 'var(--signal-emerald)'
                                  : 'var(--accent-primary)',
                            opacity: v === 0 ? 1 : 0.25 + v * 0.19,
                            boxShadow: v >= 4 ? '0 0 8px var(--accent-glow)' : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="mecha-frame mecha-cut-xs px-3 py-2.5 flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-[var(--ink-secondary)]">LIVE DASHBOARD SYNC</span>
                  <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold tabular-nums">
                    DAILY CORE → {metrics.dailyCorePct}%
                  </span>
                </div>
              </div>
            </div>
          )}

          {active === 'focus' && (
            <div className="grid gap-6 sm:grid-cols-[200px_1fr] items-center">
              <div className="relative w-44 h-44 mx-auto flex items-center justify-center">
                <svg
                  viewBox="0 0 160 160"
                  className="w-full h-full"
                  role="img"
                  aria-label={`Focus chronometer ${focusMm}:${focusSs}, ${sandbox.focusRunning ? 'engaged' : 'standby'}`}
                >
                  <g
                    className={sandbox.focusRunning && !reducedMotion ? 'hud-orbit-slow' : undefined}
                    style={{ transformOrigin: '80px 80px' }}
                  >
                    <polygon
                      points="80,6 144,43 144,117 80,154 16,117 16,43"
                      fill="none"
                      stroke={sandbox.focusRunning ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                      strokeWidth="1.2"
                      strokeDasharray="6 6"
                    />
                  </g>
                  <circle cx="80" cy="80" r="68" fill="none" stroke="var(--surface-subtle)" strokeWidth="7" />
                  <circle
                    cx="80"
                    cy="80"
                    r="68"
                    fill="none"
                    stroke={sandbox.focusRunning ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                    strokeWidth="7"
                    strokeDasharray={focusCirc}
                    strokeDashoffset={focusCirc * (1 - focusProgress)}
                    transform="rotate(-90 80 80)"
                    className="transition-all duration-300"
                  />
                  <text
                    x="80"
                    y="84"
                    textAnchor="middle"
                    fontFamily="var(--font-mono)"
                    fontSize="26"
                    fontWeight="700"
                    fill="var(--ink-primary)"
                    data-testid="demo-focus-readout"
                  >
                    {focusMm}:{focusSs}
                  </text>
                  <text
                    x="80"
                    y="108"
                    textAnchor="middle"
                    fontFamily="var(--font-mono)"
                    fontSize="9.5"
                    letterSpacing="2"
                    fill={sandbox.focusRunning ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                    data-testid="demo-focus-status"
                  >
                    {sandbox.focusRunning ? 'ENGAGED' : 'STANDBY'}
                  </text>
                </svg>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="hud-micro text-[var(--signal-emerald)]">ACTIVE FOCUS PROTOCOL</p>
                  <p className="text-lg font-semibold text-[var(--ink-primary)] mt-1">{DEMO_FOCUS.task}</p>
                  <p className="font-mono text-xs text-[var(--ink-secondary)] mt-1 tabular-nums">
                    TODAY: {Math.floor(sandbox.focusTodayMin / 60)}h
                    {String(sandbox.focusTodayMin % 60).padStart(2, '0')}m · {sandbox.focusSessions} SESSIONS
                  </p>
                </div>

                {/* Preset toggles */}
                <div className="flex flex-wrap items-center gap-2">
                  {([25, 50] as const).map((min) => (
                    <button
                      key={min}
                      type="button"
                      data-testid={`demo-focus-preset-${min}`}
                      aria-pressed={sandbox.focusPresetMin === min}
                      onClick={() => setFocusPreset(min)}
                      className={`min-h-[38px] px-3.5 chamfer-xs font-mono text-xs uppercase tracking-[0.12em] border cursor-pointer transition-colors ${
                        sandbox.focusPresetMin === min
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--ink-primary)] font-semibold'
                          : 'bg-[var(--surface-elevated)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {min}m Block
                    </button>
                  ))}
                </div>

                {/* Engage / Pause / Reset */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="demo-focus-toggle"
                    onClick={() =>
                      setSandbox((prev) => ({ ...prev, focusRunning: !prev.focusRunning }))
                    }
                    className="mecha-btn mecha-btn-primary hud-sheen inline-flex items-center gap-2 min-h-[42px] px-5 font-mono text-xs uppercase tracking-[0.12em] font-semibold cursor-pointer"
                  >
                    {sandbox.focusRunning ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Engage</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="demo-focus-reset"
                    onClick={() =>
                      setSandbox((prev) => ({
                        ...prev,
                        focusRunning: false,
                        focusRemainingSec: prev.focusPresetMin * 60,
                      }))
                    }
                    className="mecha-btn mecha-btn-secondary inline-flex items-center gap-1.5 min-h-[42px] px-4 font-mono text-xs uppercase tracking-[0.12em] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset Timer</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {active === 'coach' && (
            <div className="space-y-4">
              {/* Clickable tactical prompt chips */}
              <div className="flex flex-wrap items-center gap-2">
                {DEMO_COACH_PROMPTS.map((prompt) => {
                  const selected = prompt.id === selectedPrompt.id;
                  return (
                    <button
                      key={prompt.id}
                      type="button"
                      data-testid={`demo-coach-chip-${prompt.id}`}
                      aria-pressed={selected}
                      onClick={() =>
                        setSandbox((prev) => ({
                          ...prev,
                          selectedPromptId: prompt.id,
                          deployNotice: null,
                        }))
                      }
                      className={`min-h-[38px] px-3 chamfer-xs font-mono text-xs border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--ink-primary)] font-semibold'
                          : 'bg-[var(--surface-elevated)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      &gt; {prompt.label}
                    </button>
                  );
                })}
              </div>

              {/* Conversation transcript */}
              <div className="space-y-2.5">
                <div className="chamfer-xs bg-[var(--surface-elevated)] border border-[var(--border-subtle)] p-3 sm:ml-10">
                  <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--ink-muted)] mb-1">YOU</p>
                  <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{selectedPrompt.userMessage}</p>
                </div>

                <div className="mecha-frame mecha-cut-sm p-3.5 sm:mr-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[10.5px] tracking-[0.16em] text-[var(--signal-magenta)]">
                      VOSSAN://COACH · DIRECT BYOK
                    </p>
                    {/* HUD Audio/Signal Waveform Bars */}
                    <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-3.5">
                      {[45, 95, 65, 100, 50, 80].map((h, i) => (
                        <span
                          key={i}
                          className={`w-[2.5px] bg-[var(--signal-magenta)] ${
                            reducedMotion ? '' : 'animate-pulse'
                          }`}
                          style={{ height: `${h}%`, animationDelay: `${i * 110}ms` }}
                        />
                      ))}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--ink-primary)] leading-relaxed">
                    <TypedText key={selectedPrompt.id} text={selectedPrompt.coachReply} active />
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      data-testid="demo-coach-deploy"
                      onClick={() => deployCoachPrompt(selectedPrompt)}
                      className="mecha-btn mecha-btn-primary hud-sheen inline-flex items-center gap-1.5 min-h-[38px] px-4 font-mono text-xs uppercase tracking-[0.1em] font-semibold cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{selectedPrompt.deployLabel}</span>
                    </button>
                    {sandbox.deployNotice && (
                      <span
                        data-testid="demo-coach-deployed"
                        role="status"
                        className="font-mono text-xs text-[var(--signal-emerald)]"
                      >
                        ✓ {sandbox.deployNotice}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
          <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            ZERO SERVER CALLS · STATE RESETS ON RELOAD
          </p>
          <button
            type="button"
            onClick={onLaunch}
            className="mecha-btn mecha-btn-secondary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold cursor-pointer"
          >
            <span>Open the real cockpit</span>
            <ArrowRight className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </button>
        </div>
      </ChamferPanel>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Modules Grid ("Systems online") with Bespoke Micro-Instruments          */
/* -------------------------------------------------------------------------- */
const MicroInstrument: React.FC<{ icon: FeatureIconKey }> = ({ icon }) => {
  if (icon === 'habits') {
    const cells = [1, 3, 4, 2, 4, 4, 3, 2, 4, 3, 4, 4];
    return (
      <div aria-hidden="true" className="grid grid-cols-6 gap-1 pt-1">
        {cells.map((v, i) => (
          <span
            key={i}
            className="h-2"
            style={{
              backgroundColor: v >= 4 ? 'var(--signal-emerald)' : 'var(--accent-primary)',
              opacity: 0.22 + v * 0.18,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'coach') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1 h-5 pt-1">
        {[35, 72, 95, 50, 88, 42, 78, 62, 100, 48, 70, 54].map((h, i) => (
          <span
            key={i}
            className="flex-1 bg-[var(--signal-magenta)]"
            style={{ height: `${h}%`, opacity: 0.45 + (h / 200) }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'goals') {
    return (
      <div aria-hidden="true" className="flex items-center gap-1 pt-1">
        {[1, 1, 1, 1, 0, 0].map((filled, i) => (
          <span
            key={i}
            className="h-2 flex-1"
            style={{
              backgroundColor: filled ? 'var(--accent-primary)' : 'var(--surface-subtle)',
              border: '1px solid var(--border-subtle)',
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'planner') {
    return (
      <div aria-hidden="true" className="grid grid-cols-12 gap-1 h-3 pt-1">
        <span className="col-span-4 bg-[var(--accent-primary)]/80" />
        <span className="col-span-2 bg-[var(--surface-subtle)]" />
        <span className="col-span-5 bg-[var(--signal-emerald)]/80" />
        <span className="col-span-1 bg-[var(--highlight-primary)]" />
      </div>
    );
  }
  if (icon === 'focus') {
    return (
      <div aria-hidden="true" className="flex items-center gap-2 pt-1 font-mono text-[10px] text-[var(--signal-emerald)]">
        <span className="h-2 w-2 bg-[var(--signal-emerald)]" />
        <span className="h-[2px] flex-1 bg-[var(--surface-subtle)] overflow-hidden">
          <span className="block h-full w-3/4 bg-[var(--signal-emerald)]" />
        </span>
        <span>25:00</span>
      </div>
    );
  }
  if (icon === 'workouts') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1.5 h-5 pt-1">
        {[40, 58, 72, 65, 86, 94].map((h, i) => (
          <span key={i} className="flex-1 bg-[var(--accent-primary)]" style={{ height: `${h}%`, opacity: 0.4 + i * 0.1 }} />
        ))}
      </div>
    );
  }
  if (icon === 'nutrition') {
    return (
      <div aria-hidden="true" className="flex gap-1 h-2.5 pt-1">
        <span className="w-[42%] bg-[var(--signal-emerald)]" />
        <span className="w-[34%] bg-[var(--accent-primary)]" />
        <span className="w-[24%] bg-[var(--highlight-primary)]" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="flex items-center gap-1 pt-1">
      <span className="h-2 w-1/4 bg-[var(--signal-emerald)]/70" />
      <span className="h-2 w-1/4 bg-[var(--border-strong)]" />
      <span className="h-2 w-1/4 bg-[var(--accent-primary)]/80" />
      <span className="h-2 w-1/4 bg-[var(--surface-subtle)]" />
    </div>
  );
};

export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
    <SectionTitle
      code="SYS-02"
      id="modules-title"
      title="Systems online"
      sub="Eight beveled instrumentation modules sharing one local vault. Every log feeds your Daily Core."
    />
    <Reveal as="ul" className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {FEATURE_MODULES.map((m) => {
        const Icon = FEATURE_ICONS[m.icon];
        return (
          <RevealItem as="li" key={m.slug}>
            <Link to={`/features/${m.slug}`} className="block h-full group focus-visible:outline-none">
              <ChamferPanel
                chamfer="md"
                interactive
                trackPointer
                snapBrackets
                indexCode={m.code}
                className="h-full p-4 flex flex-col justify-between gap-3.5 group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-[var(--accent-primary)]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 inline-flex items-center justify-center chamfer-xs bg-[var(--accent-soft)] border border-[var(--border-glow)]/50 text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="font-mono text-[10.5px] tracking-[0.16em] text-[var(--ink-muted)]">
                      {m.code}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">{m.name}</h3>
                  <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{m.tagline}</p>
                </div>
                <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                  <MicroInstrument icon={m.icon} />
                  <span className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-[0.1em] font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                    Inspect module <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </ChamferPanel>
            </Link>
          </RevealItem>
        );
      })}
    </Reveal>
    <ChamferPanel chamfer="sm" variant="quiet" className="mt-4 px-4 py-3 flex flex-wrap items-center gap-2">
      <span className="hud-micro text-[var(--highlight-primary)]">+ Also online</span>
      {EXTRA_SYSTEMS.map((s) => (
        <HudChip key={s} tone="neutral">
          {s}
        </HudChip>
      ))}
    </ChamferPanel>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 3. Interactive Privacy Data-Flow Diagram (Local-Only vs Optional E2EE)     */
/* -------------------------------------------------------------------------- */
export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');

  return (
    <section id="privacy" aria-labelledby="privacy-title" className={sectionWrap}>
      <SectionTitle
        code="SEC-03"
        id="privacy-title"
        title="Privacy is the architecture"
        sub="Inspect the live data-routing schematic below. Local-only is the permanent default; encrypted sync is opt-in."
      />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.45fr_1fr] items-center">
        <ChamferPanel variant="hero" chamfer="lg" className="p-4 sm:p-6 space-y-4">
          {/* Interactive mode switch */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="inline-flex gap-1.5" role="group" aria-label="Privacy architecture mode">
              <button
                type="button"
                data-testid="privacy-mode-local"
                aria-pressed={mode === 'local'}
                onClick={() => setMode('local')}
                className={`min-h-[38px] px-3 chamfer-xs font-mono text-[11px] uppercase tracking-[0.1em] border cursor-pointer transition-colors ${
                  mode === 'local'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-primary)] font-semibold'
                    : 'bg-[var(--surface-elevated)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                Local-Only (Default)
              </button>
              <button
                type="button"
                data-testid="privacy-mode-e2ee"
                aria-pressed={mode === 'e2ee'}
                onClick={() => setMode('e2ee')}
                className={`min-h-[38px] px-3 chamfer-xs font-mono text-[11px] uppercase tracking-[0.1em] border cursor-pointer transition-colors ${
                  mode === 'e2ee'
                    ? 'bg-[var(--signal-emerald)] text-[#030A07] border-[var(--signal-emerald)] font-semibold'
                    : 'bg-[var(--surface-elevated)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                Optional E2EE Sync
              </button>
            </div>
            <span
              data-testid="privacy-mode-status"
              className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--signal-emerald)]"
            >
              {mode === 'local' ? '0 BYTES UPLOADED' : 'AES-256-GCM TUNNEL ACTIVE'}
            </span>
          </div>

          <svg viewBox="0 0 600 290" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
            <desc id="privacy-diagram-desc">
              Interactive data flow diagram comparing Local-Only default mode (0 bytes uploaded, direct BYOK AI link)
              and Optional E2EE Sync (AES-256-GCM encrypted tunnel where Vossan servers never see your key).
            </desc>

            {/* Circuit traces */}
            <path
              d="M210 132 L110 132 L110 92"
              fill="none"
              stroke="var(--signal-magenta)"
              strokeWidth="1.5"
              strokeOpacity="0.35"
            />
            <path
              d="M210 132 L110 132 L110 92"
              fill="none"
              stroke="var(--signal-magenta)"
              strokeWidth="2.2"
              strokeDasharray="18 140"
              className={reducedMotion ? undefined : 'mecha-packet-flow'}
            />

            <path
              d="M390 164 L495 164 L495 204"
              fill="none"
              stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-subtle)'}
              strokeWidth={mode === 'e2ee' ? '1.8' : '1.2'}
              strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
              strokeOpacity={mode === 'e2ee' ? '0.4' : '0.6'}
            />
            {mode === 'e2ee' && (
              <path
                d="M390 164 L495 164 L495 204"
                fill="none"
                stroke="var(--signal-emerald)"
                strokeWidth="2.5"
                strokeDasharray="22 140"
                className={reducedMotion ? undefined : 'mecha-packet-flow'}
              />
            )}

            {/* Nodes (sharp angular polygons) */}
            <g fontFamily="var(--font-mono)" fontSize="11.5" letterSpacing="1.4">
              {/* YOUR DEVICE */}
              <polygon
                points="210,104 378,104 390,116 390,186 222,186 210,174"
                fill="var(--surface-elevated)"
                stroke="var(--accent-primary)"
                strokeWidth="1.6"
              />
              <text x="300" y="138" textAnchor="middle" fill="var(--ink-primary)" fontWeight="700">
                YOUR DEVICE
              </text>
              <text x="300" y="158" textAnchor="middle" fill="var(--accent-primary)" fontSize="10.5">
                LOCAL INDEXEDDB VAULT
              </text>

              {/* YOUR AI PROVIDER */}
              <polygon
                points="20,22 182,22 192,32 192,92 30,92 20,82"
                fill="var(--surface-elevated)"
                stroke="var(--signal-magenta)"
                strokeWidth="1.3"
              />
              <text x="106" y="52" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                YOUR AI PROVIDER
              </text>
              <text x="106" y="72" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10">
                DIRECT · BYOK ONLY
              </text>

              {/* CLOUDFLARE E2EE NODE */}
              <polygon
                points="408,204 570,204 580,214 580,274 418,274 408,264"
                fill="var(--surface-elevated)"
                stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                strokeWidth="1.4"
                strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                opacity={mode === 'e2ee' ? 1 : 0.55}
              />
              <text x="494" y="234" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                CLOUDFLARE E2EE
              </text>
              <text
                x="494"
                y="254"
                textAnchor="middle"
                fill={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--ink-muted)'}
                fontSize="10"
              >
                {mode === 'e2ee' ? 'CIPHERTEXT BLOBS ONLY' : 'DISCONNECTED BY DEFAULT'}
              </text>

              {/* VOSSAN SERVERS ISOLATED BOX */}
              <rect
                x="408"
                y="24"
                width="172"
                height="58"
                fill="none"
                stroke="var(--border-strong)"
                strokeDasharray="3 4"
              />
              <text x="494" y="48" textAnchor="middle" fontSize="10.5" fill="var(--ink-secondary)">
                VOSSAN SERVERS
              </text>
              <text x="494" y="67" textAnchor="middle" fontSize="10" fill="var(--highlight-primary)">
                ZERO KEY ACCESS
              </text>
            </g>

            {/* Annotations */}
            <g fontFamily="var(--font-mono)" fontSize="10" fill="var(--ink-secondary)">
              <text x="122" y="122">⇄ YOUR KEY · DIRECT</text>
              <text x="404" y="154" fill={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--ink-muted)'}>
                {mode === 'e2ee' ? 'AES-256-GCM ENCRYPTED' : 'NO SYNC TRAFFIC'}
              </text>
            </g>
          </svg>
        </ChamferPanel>

        <ul className="space-y-3">
          {[
            { icon: Lock, title: 'Local vault', text: 'Everything is stored in IndexedDB on your device. No account required.' },
            { icon: Brain, title: 'Direct AI link', text: 'Your key stays local and talks straight to your chosen provider with zero proxy.' },
            { icon: Shield, title: 'Encrypted sync, opt-in', text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.' },
          ].map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <ChamferPanel chamfer="sm" variant="quiet" className="p-3.5 flex gap-3 items-start">
                <span className="w-9 h-9 shrink-0 inline-flex items-center justify-center chamfer-xs bg-[var(--accent-soft)] border border-[var(--border-glow)]/50 text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink-primary)]">{title}</h3>
                  <p className="text-xs leading-relaxed text-[var(--ink-secondary)] mt-0.5">{text}</p>
                </div>
              </ChamferPanel>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. How it works                                                            */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits and routine.' },
  { n: '02', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions and daily plan into one command deck.' },
  { n: '03', title: 'Level up daily', text: 'Log progress, run focus sessions and earn XP as your Daily Core fills up.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="OPS-04" id="how-title" title="How it works" />
    <Reveal as="ul" className="mt-8 grid gap-3.5 md:grid-cols-3">
      {STEPS.map((s) => (
        <RevealItem as="li" key={s.n}>
          <ChamferPanel chamfer="md" accentTop brackets className="h-full p-5 space-y-2.5">
            <span className="font-hud text-4xl font-bold text-[var(--accent-primary)]">{s.n}</span>
            <h3 className="font-display text-lg font-semibold text-[var(--ink-primary)]">{s.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{s.text}</p>
          </ChamferPanel>
        </RevealItem>
      ))}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Social proof (no invented quotes)                                       */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle code="SIG-05" id="proof-title" title="Built in the open, tested like flight software" />
    <div className="mt-8 grid gap-3.5 sm:grid-cols-3">
      <ChamferPanel chamfer="md" className="p-5">
        <p className="font-hud text-4xl font-bold text-[var(--ink-primary)]">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] mt-1">automated test suites</p>
      </ChamferPanel>
      <ChamferPanel chamfer="md" className="p-5">
        <p className="font-hud text-4xl font-bold text-[var(--ink-primary)]">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] mt-1">to run locally, forever</p>
      </ChamferPanel>
      <ChamferPanel chamfer="md" interactive className="p-5">
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="block min-h-[44px] hover:underline">
          <p className="font-hud text-2xl font-bold text-[var(--ink-primary)]">Open source</p>
          <p className="text-sm text-[var(--ink-secondary)] mt-1">{LICENSE_NAME} · view on GitHub</p>
        </a>
      </ChamferPanel>
    </div>
    <ul className="mt-4 flex flex-wrap gap-2" aria-label="Security controls">
      {['CSP: STRICT', 'E2EE: AES-256-GCM', 'CSRF: ENFORCED', 'TURNSTILE: BOT SHIELD'].map((c) => (
        <li key={c}>
          <HudChip tone="emerald">{c}</HudChip>
        </li>
      ))}
    </ul>
    {TESTIMONIALS.length > 0 && (
      <ul className="mt-8 grid gap-3 md:grid-cols-3" data-testid="testimonials">
        {TESTIMONIALS.map((t) => (
          <li key={t.name}>
            <GlassPanel chamfer="md" className="p-5 h-full">
              <blockquote className="text-base text-[var(--ink-primary)]">“{t.quote}”</blockquote>
              <p className="mt-3 font-mono text-xs text-[var(--ink-secondary)]">
                {t.name}
                {t.role ? ` · ${t.role}` : ''}
              </p>
            </GlassPanel>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/* -------------------------------------------------------------------------- */
/* 6. Pricing teaser                                                          */
/* -------------------------------------------------------------------------- */
export const PricingTeaserSection: React.FC = () => (
  <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
    <SectionTitle
      code="PLN-06"
      id="pricing-teaser-title"
      title="Free where it matters"
      sub="Local is free forever. Hosted extras are optional."
    />
    <div className="mt-8 grid gap-3.5 md:grid-cols-3">
      {PLAN_SUMMARY.map((p, i) => (
        <ChamferPanel key={p.id} variant={i === 0 ? 'hero' : 'default'} chamfer="lg" accentTop={i === 0} className="p-5 space-y-2.5">
          <p className="hud-micro text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">{p.tag}</p>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-[var(--ink-primary)]">{p.name}</h3>
            <span className="font-hud text-2xl font-bold text-[var(--ink-primary)]">{p.price}</span>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{p.blurb}</p>
        </ChamferPanel>
      ))}
    </div>
    <div className="mt-4">
      <Link
        to="/pricing"
        className="mecha-btn mecha-btn-secondary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold"
      >
        <span>Compare plans</span>
        <ArrowRight className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
      </Link>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 7. FAQ (WAI-ARIA disclosure accordion)                                     */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle code="FAQ-07" id="faq-title" title="Questions, answered" />
      <div className="mt-8 max-w-3xl space-y-2.5">
        {FAQ_ITEMS.map((item) => {
          const expanded = open === item.id;
          return (
            <div key={item.id} className="mecha-frame mecha-cut-sm">
              <h3>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${baseId}-${item.id}`}
                  id={`${baseId}-${item.id}-btn`}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left text-base font-semibold text-[var(--ink-primary)] cursor-pointer"
                >
                  {item.question}
                  <ChevronDown
                    className={`w-5 h-5 shrink-0 text-[var(--accent-primary)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="px-4 pb-4 text-sm sm:text-base leading-relaxed text-[var(--ink-secondary)]"
              >
                {item.answer}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Final CTA band                                                          */
/* -------------------------------------------------------------------------- */
const WaitlistForm: React.FC = () => {
  const { getWaitlistTurnstileToken } = useMarketingServices();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      const csrfResponse = await fetch('/api/waitlist', { credentials: 'same-origin' });
      const csrfToken = csrfResponse.headers.get('x-meridian-csrf-token');
      if (!csrfResponse.ok || !csrfToken) throw new Error('CSRF token unavailable');
      const turnstileToken = await getWaitlistTurnstileToken();
      if (!turnstileToken) throw new Error('Human verification is required');
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-meridian-csrf-token': csrfToken,
          'x-meridian-turnstile-token': turnstileToken,
        },
        credentials: 'same-origin',
        body: JSON.stringify({ email, turnstileToken }),
      });
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };
  if (state === 'done')
    return (
      <p className="text-sm text-[var(--signal-emerald)]" role="status">
        Check your inbox to confirm.
      </p>
    );
  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2 max-w-md" aria-label="Get launch updates">
      <label htmlFor="waitlist-email" className="sr-only">
        Email address
      </label>
      <input
        id="waitlist-email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        className="flex-1 min-h-[44px] mecha-input px-3 text-base text-[var(--ink-primary)]"
      />
      <button
        type="submit"
        disabled={state === 'sending'}
        className="mecha-btn mecha-btn-secondary min-h-[44px] px-4 text-sm font-semibold cursor-pointer"
      >
        Get launch updates
      </button>
      {state === 'error' && (
        <p className="text-sm text-[var(--state-danger)]" role="alert">
          Could not subscribe right now.
        </p>
      )}
    </form>
  );
};

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section aria-labelledby="final-cta-title" className={sectionWrap}>
    <ChamferPanel variant="hero" chamfer="lg" className="p-6 sm:p-10 text-center space-y-5 relative">
      <CornerBrackets allFour size={11} inset={4} />
      <p className="hud-micro text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">READY FOR LAUNCH</p>
      <h2 id="final-cta-title" className="hud-h2 text-[var(--ink-primary)]">
        Put your life on the HUD.
      </h2>
      <p className="text-base text-[var(--ink-secondary)] max-w-xl mx-auto">
        Free, private, and yours. No account needed to start.
      </p>
      <div className="flex justify-center">
        <LaunchCta onLaunch={onLaunch} label="Launch Vossan — free" size="lg" />
      </div>
      {MARKETING_FLAGS.waitlist && (
        <div className="flex justify-center pt-2">
          <WaitlistForm />
        </div>
      )}
    </ChamferPanel>
  </section>
);
