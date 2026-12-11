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
import { AnimatePresence, motion } from 'motion/react';
import {
  MechaCard as ChamferPanel,
  MechaCard as GlassPanel,
  MechaChip as HudChip,
  MechaGauge as SegmentedGauge,
} from './MechaSurface';
import { useReducedMotionSafe } from '../design-system/motion';
import { triggerMicroHaptic, useHorizontalSwipeGesture } from '../design-system/touchSwipeCraft';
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

/** Module-Specific Dominant Spectral Accents (Google AI-Era + Obsidian Mecha) */
const MODULE_ACCENTS: Record<FeatureIconKey, { color: string; spectral?: boolean }> = {
  habits: { color: '#0EE89A' },
  coach: { color: '#7C6CFF', spectral: true },
  goals: { color: '#7C6CFF' },
  planner: { color: '#FF6B1A' },
  focus: { color: '#2CF6FF' },
  workouts: { color: '#FF6B1A' },
  nutrition: { color: '#0EE89A' },
  breathing: { color: '#67D9FF' },
};

// Precomputed 60-tick chronometer ring for Focus tab
const FOCUS_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const major = i % 5 === 0;
  const r1 = major ? 56 : 59;
  const r2 = 63;
  return {
    i,
    major,
    x1: +(80 + Math.cos(rad) * r1).toFixed(2),
    y1: +(80 + Math.sin(rad) * r1).toFixed(2),
    x2: +(80 + Math.cos(rad) * r2).toFixed(2),
    y2: +(80 + Math.sin(rad) * r2).toFixed(2),
  };
});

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
  directiveIndex: number;
  completedDirectives: number;
  xpBonus: number;
  xpFlashKey: number;
  xpFlashText: string;
  focusPresetMin: 25 | 50;
  focusRemainingSec: number;
  focusRunning: boolean;
  focusTodayMin: number;
  focusSessions: number;
  selectedPromptId: DemoCoachPrompt['id'];
  deployedPromptIds: DemoCoachPrompt['id'][];
  deployNotice: string | null;
  lastEvent: string;
}

function createInitialSandbox(): SandboxState {
  return {
    habits: DEMO_HABITS.map((h) => ({ ...h })),
    objectiveDone: false,
    directiveIndex: 0,
    completedDirectives: 0,
    xpBonus: 0,
    xpFlashKey: 0,
    xpFlashText: '+25 XP',
    focusPresetMin: 25,
    focusRemainingSec: DEMO_FOCUS.remainingSeconds,
    focusRunning: false,
    focusTodayMin: DEMO_FOCUS.todayMinutes,
    focusSessions: DEMO_FOCUS.sessions,
    selectedPromptId: 'run',
    deployedPromptIds: [],
    deployNotice: null,
    lastEvent: 'ZERO SERVER CALLS · STATE RESETS ON RELOAD',
  };
}

const DEMO_NEXT_LABEL: Record<DemoTabId, string> = {
  dashboard: 'Command Bridge',
  habits: 'Habits',
  focus: 'Focus Timer',
  coach: 'AI Coach',
};

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch: _onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const [active, setActive] = useState<DemoTabId>('dashboard');
  const [sandbox, setSandbox] = useState<SandboxState>(() => createInitialSandbox());
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = useId();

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
            xpFlashText: '+25 XP',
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
    const doneTasks = Math.min(4, 2 + sandbox.completedDirectives);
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

  const activeTabIdx = Math.max(0, DEMO_TABS.findIndex((t) => t.id === active));
  const activeTabMeta = DEMO_TABS[activeTabIdx] ?? DEMO_TABS[0];
  const nextTabMeta = DEMO_TABS[(activeTabIdx + 1) % DEMO_TABS.length];
  const prevTabMeta = DEMO_TABS[(activeTabIdx - 1 + DEMO_TABS.length) % DEMO_TABS.length];
  const currentDirective =
    DEMO_DASHBOARD.directives[sandbox.directiveIndex % DEMO_DASHBOARD.directives.length];
  const allDirectivesCleared = sandbox.completedDirectives >= DEMO_DASHBOARD.directives.length;

  const [tabDirection, setTabDirection] = useState<1 | -1>(1);

  const selectTab = (id: DemoTabId, focus = false, explicitDir?: 1 | -1) => {
    const nextIdx = DEMO_TABS.findIndex((t) => t.id === id);
    setTabDirection(explicitDir ?? (nextIdx >= activeTabIdx ? 1 : -1));
    setActive(id);
    triggerMicroHaptic('tap');
    trackMarketingEvent('demo_tab_interacted');
    if (focus) tabRefs.current[id]?.focus();
  };

  const cycleNextExample = () => {
    selectTab(nextTabMeta.id, false, 1);
    setSandbox((prev) => ({
      ...prev,
      lastEvent: `SWITCHED TO ${DEMO_NEXT_LABEL[nextTabMeta.id].toUpperCase()}`,
    }));
  };

  const swipeHandlers = useHorizontalSwipeGesture({
    onSwipeLeft: () => cycleNextExample(),
    onSwipeRight: () => {
      selectTab(prevTabMeta.id, false, -1);
      setSandbox((prev) => ({
        ...prev,
        lastEvent: `SWITCHED TO ${DEMO_NEXT_LABEL[prevTabMeta.id].toUpperCase()}`,
      }));
    },
  });

  const toggleHabit = (habitId: string) => {
    trackMarketingEvent('demo_tab_interacted');
    setSandbox((prev) => {
      const target = prev.habits.find((h) => h.id === habitId);
      const turningOn = target ? !target.done : false;
      return {
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId
            ? { ...h, done: !h.done, streak: h.done ? Math.max(0, h.streak - 1) : h.streak + 1 }
            : h,
        ),
        xpBonus: turningOn ? prev.xpBonus + 15 : Math.max(0, prev.xpBonus - 15),
        xpFlashKey: turningOn ? prev.xpFlashKey + 1 : prev.xpFlashKey,
        xpFlashText: turningOn ? '+15 XP' : prev.xpFlashText,
        lastEvent: target
          ? turningOn
            ? `HABIT IGNITED: ${target.name.toUpperCase()} (${target.streak + 1}D STREAK · +15 XP)`
            : `HABIT PAUSED: ${target.name.toUpperCase()}`
          : prev.lastEvent,
      };
    });
  };

  const toggleObjective = () => {
    trackMarketingEvent('demo_tab_interacted');
    setSandbox((prev) => {
      if (prev.completedDirectives >= DEMO_DASHBOARD.directives.length) {
        return {
          ...prev,
          objectiveDone: false,
          directiveIndex: 0,
          completedDirectives: 0,
          xpBonus: Math.max(0, prev.xpBonus - 75),
          lastEvent: 'DIRECTIVE QUEUE RESET · READY FOR NEXT RUN',
        };
      }
      const cleared = DEMO_DASHBOARD.directives[prev.directiveIndex % DEMO_DASHBOARD.directives.length];
      const nextCompleted = prev.completedDirectives + 1;
      const nextIdx =
        nextCompleted < DEMO_DASHBOARD.directives.length
          ? prev.directiveIndex + 1
          : prev.directiveIndex;
      return {
        ...prev,
        objectiveDone: true,
        directiveIndex: nextIdx,
        completedDirectives: nextCompleted,
        xpBonus: prev.xpBonus + 25,
        xpFlashKey: prev.xpFlashKey + 1,
        xpFlashText: '+25 XP',
        lastEvent: `${cleared.code} CLEARED · +25 XP SYNCED`,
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
          xpBonus: already ? prev.xpBonus : prev.xpBonus + 25,
          xpFlashKey: prev.xpFlashKey + 1,
          xpFlashText: '+25 XP',
          lastEvent: 'COACH DEPLOYED → HABITS UPDATED (07:10 RUN · +25 XP)',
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
          xpBonus: already ? prev.xpBonus : prev.xpBonus + 15,
          xpFlashKey: prev.xpFlashKey + 1,
          xpFlashText: '+15 XP',
          lastEvent: 'COACH DEPLOYED → 50M FOCUS REACTOR ENGAGED (+15 XP)',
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
        xpFlashText: '+25 XP',
        lastEvent: 'COACH DEPLOYED → EVENING PROTOCOL SYNCED (+25 XP)',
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
        code="01"
        kicker="PLAYABLE COCKPIT SANDBOX"
        id="demo-title"
        title="Live Command Deck"
        sub="Execute a directive, ignite a habit streak, engage the chrono-reactor, or deploy an AI Coach action right here. 100% in-memory — zero device storage writes."
      />

      {/* Playable Miniature Anime-Mecha Cockpit Viewport */}
      <div
        className="vossan-demo-cockpit mt-8 overflow-hidden"
        data-testid="live-demo-deck"
      >
        {/* Subtle Pure-SVG Cockpit Visor Pitch Ticks (Zero JS cost) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 32"
          preserveAspectRatio="none"
          className="pointer-events-none absolute top-0 inset-x-0 w-full h-5 opacity-45 z-10 text-[var(--endfield-accent)]"
        >
          <line x1="0" y1="1" x2="1000" y2="1" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" />
          {[80, 160, 240, 320, 400, 500, 600, 680, 760, 840, 920].map((x) => (
            <line
              key={x}
              x1={x}
              y1="1"
              x2={x}
              y2={x === 500 ? 11 : 6}
              stroke="currentColor"
              strokeWidth={x === 500 ? '1.6' : '1'}
              strokeOpacity={x === 500 ? '0.85' : '0.45'}
            />
          ))}
        </svg>

        {/* Live Top Telemetry Strip: Rank/XP, Core Sync %, Active Channel, Reset */}
        <div className="vossan-demo-telemetry-bar relative z-20 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 sm:gap-4 flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--signal-emerald)]" />
              CH · {activeTabMeta.code}
            </span>
            <span className="hidden sm:inline font-mono text-[10.5px] vossan-tabular uppercase tracking-[0.1em] text-[var(--ink-secondary)]">
              SYNC <strong className="text-[var(--endfield-accent)]">{metrics.dailyCorePct}%</strong>
            </span>
            <div className="relative flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                LVL {DEMO_DASHBOARD.xp.level} · {DEMO_DASHBOARD.xp.rank}
              </span>
              <div
                key={`xpbar-${sandbox.xpFlashKey}`}
                className={`w-20 sm:w-28 h-1.5 bg-[var(--surface-subtle)] overflow-hidden ${
                  sandbox.xpFlashKey > 0 && !reducedMotion ? 'vossan-xp-bar-surge' : ''
                }`}
              >
                <div
                  className="vossan-xp-bar-fill h-full bg-gradient-to-r from-[var(--highlight-primary)] to-[var(--endfield-accent)]"
                  style={{ width: `${metrics.xpPct}%` }}
                />
              </div>
              <span
                data-testid="demo-xp-pct"
                className="font-mono text-[10.5px] font-bold vossan-tabular text-[var(--highlight-primary)]"
              >
                {metrics.xpPct}%{sandbox.xpBonus > 0 ? ` (+${sandbox.xpBonus} XP)` : ''}
              </span>
              {sandbox.xpFlashKey > 0 && (
                <span
                  key={`pop-${sandbox.xpFlashKey}`}
                  data-testid="demo-xp-pop"
                  aria-hidden="true"
                  className={
                    reducedMotion
                      ? 'font-mono text-[11px] font-bold text-[var(--signal-emerald)]'
                      : 'vossan-xp-pop'
                  }
                >
                  {sandbox.xpFlashText}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="demo-reset-btn"
              onClick={() => setSandbox(createInitialSandbox())}
              className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 border border-[var(--border-subtle)] bg-[var(--surface-panel)]/70 hover:border-[var(--endfield-accent)] font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-[var(--endfield-accent)]" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Cockpit Channel Selector Strip */}
        <div className="relative z-20 px-4 sm:px-6 pt-3.5 flex items-center justify-between gap-3 flex-wrap">
          <div
            role="tablist"
            aria-label="Demo screens"
            className="mecha-snap-x inline-flex max-w-full overflow-x-auto gap-1.5"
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
                  className={`mecha-snap-item relative min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3.5 text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    selected
                      ? 'text-[var(--ink-primary)] bg-[var(--endfield-accent)]/8'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="welcome-demo-tab-blade"
                      transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--endfield-accent)] shadow-[0_0_8px_var(--endfield-accent)]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <span className="hidden sm:inline font-mono text-[10px] font-bold tracking-[0.12em] text-[var(--endfield-accent)]">
                      {t.code}
                    </span>
                    <span>{t.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            CLICK ANY ARMED CONTROL TO FIRE TELEMETRY
          </span>
        </div>

        {/* Open Cockpit Viewport Stage */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${active}`}
          tabIndex={0}
          className="relative z-10 px-4 sm:px-6 py-5 min-h-[330px] touch-pan-y overflow-hidden"
          {...swipeHandlers}
        >
          <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active}
            data-demo-direction={tabDirection}
            initial={reducedMotion ? false : { opacity: 0, x: tabDirection * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -tabDirection * 18 }}
            transition={reducedMotion ? { duration: 0.08 } : { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
          >
          {active === 'dashboard' && (
            <div key="tab-dashboard" className="vossan-demo-stage-enter grid gap-6 lg:grid-cols-12 items-center">
              {/* Left Orbital Core Reactor (5 cols) */}
              <div className="lg:col-span-5 flex flex-col items-center gap-4">
                <div className="endfield-reactor-halo relative flex items-center justify-center">
                  {sandbox.xpFlashKey > 0 && !reducedMotion && (
                    <span
                      key={`ring-${sandbox.xpFlashKey}`}
                      aria-hidden="true"
                      className="vossan-demo-ring-pulse w-36 h-36"
                    />
                  )}
                  <svg viewBox="0 0 136 136" className="relative z-10 w-36 h-36 sm:w-40 sm:h-40" aria-hidden="true">
                    <defs>
                      <linearGradient id="demoCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#EFFBFF" />
                        <stop offset="48%" stopColor="#2CF6FF" />
                        <stop offset="100%" stopColor="#0EE89A" />
                      </linearGradient>
                    </defs>
                    <polygon
                      points="68,6 122,37 122,99 68,130 14,99 14,37"
                      fill="none"
                      stroke="var(--endfield-accent)"
                      strokeOpacity="0.45"
                      strokeWidth="1.2"
                      strokeDasharray="6 4"
                    />
                    <circle cx="68" cy="68" r="46" fill="none" stroke="var(--surface-subtle)" strokeWidth="7" />
                    <circle
                      cx="68"
                      cy="68"
                      r="46"
                      fill="none"
                      stroke={metrics.dailyCorePct >= 75 ? 'var(--signal-emerald)' : 'url(#demoCoreArc)'}
                      strokeWidth="7"
                      strokeLinecap="butt"
                      strokeDasharray={2 * Math.PI * 46}
                      strokeDashoffset={2 * Math.PI * 46 * (1 - metrics.dailyCorePct / 100)}
                      transform="rotate(-90 68 68)"
                      style={{ transition: "stroke-dashoffset 550ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease" }}
                    />
                  </svg>
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none">
                    <span
                      data-testid="demo-daily-core-pct"
                      className="font-hud text-3xl sm:text-4xl font-black text-[var(--ink-primary)] vossan-tabular leading-none"
                    >
                      {metrics.dailyCorePct}%
                    </span>
                    <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--endfield-accent)]">
                      CORE SYNC
                    </span>
                  </div>
                </div>

                {/* Unboxed Channel Bars */}
                <div className="w-full space-y-2 pt-1 border-t border-[var(--border-subtle)]/70">
                  {[
                    {
                      label: 'Habits',
                      value: `${metrics.doneHabits}/${sandbox.habits.length}`,
                      pct: metrics.habitPct,
                      color: 'var(--accent-primary)',
                    },
                    {
                      label: 'Tasks',
                      value: `${metrics.doneTasks}/4`,
                      pct: metrics.taskPct,
                      color: 'var(--highlight-primary)',
                    },
                    {
                      label: 'Focus',
                      value: `${metrics.focusLogged}/90m`,
                      pct: metrics.focusPct,
                      color: 'var(--signal-emerald)',
                    },
                  ].map((r) => (
                    <div key={r.label} className="grid grid-cols-[54px_1fr_56px] items-center gap-2.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]">{r.label}</span>
                      <SegmentedGauge percent={r.pct} color={r.color} segments={14} height={5} label={`${r.label} ${r.value}`} />
                      <span className="font-mono text-[10.5px] vossan-tabular text-right text-[var(--ink-primary)]">
                        {r.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Strike Plate + Flight-Plan Runway (7 cols) */}
              <div className="lg:col-span-7 space-y-4">
                <div
                  key={`${currentDirective.code}-${sandbox.completedDirectives}`}
                  className="vossan-demo-stage-enter relative pl-4 pr-3 py-3.5 border-l-2 border-l-[var(--endfield-accent)] bg-[var(--endfield-accent)]/6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="endfield-invert-plate">
                        {allDirectivesCleared ? 'ALL CLEARED' : `${currentDirective.code} · ARMED`}
                      </span>
                      <div className="inline-flex items-center gap-1" aria-hidden="true">
                        {DEMO_DASHBOARD.directives.map((dir, i) => (
                          <span
                            key={dir.code}
                            className={`h-1.5 w-4 transition-colors duration-300 ${
                              i < sandbox.completedDirectives
                                ? 'bg-[var(--signal-emerald)]'
                                : i === sandbox.directiveIndex && !allDirectivesCleared
                                  ? 'bg-[var(--endfield-accent)]'
                                  : 'bg-[var(--border-strong)]/60'
                            }`}
                          />
                        ))}
                      </div>
                      {sandbox.objectiveDone && (
                        <span
                          key={sandbox.xpFlashKey}
                          data-testid="demo-xp-burst"
                          className="font-mono text-[11px] font-bold text-[var(--signal-emerald)]"
                        >
                          +{sandbox.completedDirectives * 25} XP LOCKED
                        </span>
                      )}
                    </div>
                    <p
                      className={`font-display text-lg font-bold mt-2 transition-colors ${
                        allDirectivesCleared
                          ? 'text-[var(--signal-emerald)] line-through decoration-[var(--signal-emerald)]/70'
                          : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {currentDirective.title}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--ink-secondary)] mt-0.5">
                      {currentDirective.meta} · Directive {Math.min(sandbox.completedDirectives + 1, DEMO_DASHBOARD.directives.length)}/{DEMO_DASHBOARD.directives.length}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="demo-complete-objective"
                    onClick={toggleObjective}
                    className={
                      allDirectivesCleared
                        ? 'inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 border border-[var(--signal-emerald)]/60 bg-[var(--signal-emerald)]/12 text-xs font-mono uppercase tracking-[0.1em] font-semibold text-[var(--signal-emerald)] cursor-pointer shrink-0 active:scale-[0.98] transition-transform'
                        : 'vossan-focal-cta vossan-demo-armed shrink-0 min-h-[42px] px-5 text-xs active:scale-[0.98]'
                    }
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>{allDirectivesCleared ? 'Completed · Reset Queue' : 'Execute / Complete'}</span>
                  </button>
                </div>

                {/* Unboxed Flight-Plan Runway */}
                <div className="pt-3 border-t border-[var(--border-subtle)]/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
                    <span className="text-[var(--ink-secondary)]">Today's Schedule</span>
                    <span className="text-[var(--endfield-accent)]">ACTIVE WINDOW</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { code: 'AM', label: 'Morning', status: '2/2 CLEARED', active: false },
                      {
                        code: 'PM',
                        label: 'Afternoon',
                        status: allDirectivesCleared
                          ? 'RUNWAY CLEAR'
                          : `${DEMO_DASHBOARD.directives.length - sandbox.completedDirectives} ARMED · 45M`,
                        active: true,
                      },
                      { code: 'EV', label: 'Evening', status: 'SHUTDOWN 15M', active: false },
                    ].map((win) => (
                      <div
                        key={win.code}
                        className={`px-3 py-2 border-t-2 transition-colors ${
                          win.active
                            ? 'border-t-[var(--endfield-accent)] bg-[var(--endfield-accent)]/8'
                            : 'border-t-[var(--border-subtle)] bg-[var(--surface-canvas)]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em]">
                          <span className={win.active ? 'text-[var(--endfield-accent)] font-bold' : 'text-[var(--ink-muted)]'}>{win.code}</span>
                          {win.active && <span className="h-1.5 w-1.5 rounded-full bg-[var(--endfield-accent)]" />}
                        </div>
                        <p className="font-display text-xs font-semibold text-[var(--ink-primary)] mt-0.5">{win.label}</p>
                        <p className="font-mono text-[9.5px] text-[var(--ink-muted)] mt-0.5 truncate">{win.status}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {active === 'habits' && (
            <div key="tab-habits" className="vossan-demo-stage-enter grid gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-7 space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)]">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    CLICK ANY PROTOCOL STRIP TO IGNITE (+15 XP)
                  </p>
                  <span className="font-mono text-[10.5px] font-bold text-[var(--signal-emerald)] vossan-tabular">
                    {metrics.doneHabits}/{sandbox.habits.length} IGNITED
                  </span>
                </div>
                <ul className="divide-y divide-[var(--border-subtle)]/70">
                  {sandbox.habits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        data-testid={`demo-habit-${h.id}`}
                        aria-pressed={h.done}
                        onClick={() => toggleHabit(h.id)}
                        className={`relative w-full flex items-center justify-between gap-3 pl-3.5 pr-2 py-2.5 text-left transition-all cursor-pointer min-h-[44px] active:scale-[0.99] ${
                          h.done
                            ? 'bg-[var(--signal-emerald)]/8 border-l-2 border-l-[var(--signal-emerald)]'
                            : 'hover:bg-[var(--endfield-accent)]/6 border-l-2 border-l-[var(--border-strong)] hover:border-l-[var(--endfield-accent)]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-sm text-[var(--ink-primary)] min-w-0">
                          <span
                            className={`w-5 h-5 shrink-0 inline-flex items-center justify-center border transition-colors ${
                              h.done
                                ? 'bg-[var(--signal-emerald)] border-[var(--signal-emerald)] text-[#020705]'
                                : 'border-[var(--border-strong)] bg-transparent'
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
                        <span className="inline-flex items-center gap-1 font-mono text-xs vossan-tabular text-[var(--highlight-primary)] shrink-0">
                          <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                          <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-5 space-y-4 lg:border-l lg:border-[var(--border-subtle)] lg:pl-6">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                      5-WEEK RHYTHM SCOPE
                    </p>
                    <span className="font-mono text-[10.5px] font-semibold text-[var(--signal-emerald)] vossan-tabular">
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
                                  : v >= 4
                                    ? 'var(--endfield-accent)'
                                    : 'var(--highlight-primary)',
                            opacity: v === 0 ? 0.55 : 0.28 + v * 0.18,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-[var(--ink-secondary)]">LIVE CORE SYNC</span>
                  <span className="text-[var(--endfield-accent)] font-bold vossan-tabular">
                    {metrics.dailyCorePct}%
                  </span>
                </div>
              </div>
            </div>
          )}

          {active === 'focus' && (
            <div key="tab-focus" className="vossan-demo-stage-enter grid gap-6 sm:grid-cols-[200px_1fr] items-center">
              {/* Unboxed 60-Tick Concentric SVG Chrono-Reactor */}
              <div className="relative w-44 h-44 mx-auto flex items-center justify-center">
                <svg
                  viewBox="0 0 160 160"
                  className="w-full h-full"
                  role="img"
                  aria-label={`Focus chronometer ${focusMm}:${focusSs}, ${sandbox.focusRunning ? 'engaged' : 'standby'}`}
                >
                  <g>
                    {FOCUS_TICKS.map((t) => (
                      <line
                        key={t.i}
                        x1={t.x1}
                        y1={t.y1}
                        x2={t.x2}
                        y2={t.y2}
                        stroke={t.major ? 'var(--endfield-accent)' : 'var(--border-strong)'}
                        strokeWidth={t.major ? '1.3' : '0.75'}
                        strokeOpacity={t.major ? '0.85' : '0.42'}
                      />
                    ))}
                  </g>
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
                  <circle cx="80" cy="80" r="68" fill="none" stroke="var(--surface-subtle)" strokeWidth="6.5" />
                  <circle
                    cx="80"
                    cy="80"
                    r="68"
                    fill="none"
                    stroke={sandbox.focusRunning ? 'var(--signal-emerald)' : 'var(--endfield-accent)'}
                    strokeWidth="6.5"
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
                    fill={sandbox.focusRunning ? 'var(--signal-emerald)' : 'var(--endfield-accent)'}
                    data-testid="demo-focus-status"
                  >
                    {sandbox.focusRunning ? 'ENGAGED' : 'STANDBY'}
                  </text>
                </svg>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
                    CHRONO-REACTOR LOCK
                  </p>
                  <p className="font-display text-lg font-bold text-[var(--ink-primary)] mt-1">{DEMO_FOCUS.task}</p>
                  <p className="font-mono text-xs text-[var(--ink-secondary)] mt-1 vossan-tabular">
                    TODAY: {Math.floor(sandbox.focusTodayMin / 60)}h
                    {String(sandbox.focusTodayMin % 60).padStart(2, '0')}m · {sandbox.focusSessions} SESSIONS
                  </p>
                </div>

                {/* Cockpit Preset Switches */}
                <div className="flex flex-wrap items-center gap-2">
                  {([25, 50] as const).map((min) => (
                    <button
                      key={min}
                      type="button"
                      data-testid={`demo-focus-preset-${min}`}
                      aria-pressed={sandbox.focusPresetMin === min}
                      data-active={sandbox.focusPresetMin === min ? 'true' : 'false'}
                      onClick={() => setFocusPreset(min)}
                      className="vossan-cockpit-switch min-h-[36px] px-4 text-xs"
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
                      setSandbox((prev) => ({
                        ...prev,
                        focusRunning: !prev.focusRunning,
                        lastEvent: !prev.focusRunning
                          ? `CHRONO-REACTOR ENGAGED · ${prev.focusPresetMin}M BLOCK ACTIVE`
                          : 'CHRONO-REACTOR PAUSED · STANDBY',
                      }))
                    }
                    className="vossan-focal-cta min-h-[42px] px-5 text-xs active:scale-[0.98]"
                  >
                    {sandbox.focusRunning ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Engage Reactor</span>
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
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 border border-[var(--border-strong)] bg-[var(--surface-panel)]/70 hover:border-[var(--endfield-accent)] font-mono text-xs uppercase tracking-[0.1em] text-[var(--ink-primary)] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--endfield-accent)]" aria-hidden="true" />
                    <span>Reset Timer</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {active === 'coach' && (
            <div key="tab-coach" className="vossan-demo-stage-enter space-y-4">
              {/* Quick-Prompt Tactical Command Chips */}
              <div className="flex flex-wrap items-center gap-2">
                {DEMO_COACH_PROMPTS.map((prompt, idx) => {
                  const selected = prompt.id === selectedPrompt.id;
                  return (
                    <button
                      key={prompt.id}
                      type="button"
                      data-testid={`demo-coach-chip-${prompt.id}`}
                      aria-pressed={selected}
                      data-active={selected ? 'true' : 'false'}
                      onClick={() =>
                        setSandbox((prev) => ({
                          ...prev,
                          selectedPromptId: prompt.id,
                          deployNotice: null,
                        }))
                      }
                      className="vossan-cockpit-switch inline-flex items-center gap-2 min-h-[36px] px-3.5 text-xs"
                    >
                      <span className="text-[10px] font-bold text-[var(--endfield-accent)]">
                        CMD-0{idx + 1}
                      </span>
                      <span>{prompt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Open Comm-Terminal Exchange */}
              <div className="space-y-3 pt-1">
                <div className="pl-3.5 py-2 border-l-2 border-l-[var(--border-strong)]">
                  <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--ink-muted)] mb-1">You</p>
                  <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{selectedPrompt.userMessage}</p>
                </div>

                {/* Neural Response Strip topped with 2px .ai-spectral-rail */}
                <div className="relative pt-3.5 pl-3.5 pb-3 border-l-2 border-l-[var(--signal-magenta)] bg-[var(--surface-panel)]/55 space-y-3 overflow-hidden">
                  <span
                    aria-hidden="true"
                    className="ai-spectral-rail pointer-events-none absolute top-0 left-0 right-0 h-[2px] z-10"
                  />
                  <div className="flex items-center justify-between gap-2 pr-3">
                    <p className="font-mono text-[10.5px] font-semibold tracking-[0.16em] text-[var(--signal-magenta)]">
                      VOSSAN://COACH · DIRECT BYOK
                    </p>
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
                  <p className="text-sm text-[var(--ink-primary)] leading-relaxed pr-3">
                    <TypedText key={selectedPrompt.id} text={selectedPrompt.coachReply} active />
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 pr-3 border-t border-[var(--border-subtle)]/80">
                    <button
                      type="button"
                      data-testid="demo-coach-deploy"
                      onClick={() => deployCoachPrompt(selectedPrompt)}
                      className="vossan-focal-cta min-h-[38px] px-4 text-xs active:scale-[0.98]"
                    >
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{selectedPrompt.deployLabel}</span>
                    </button>
                    {sandbox.deployNotice && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          data-testid="demo-coach-deployed"
                          role="status"
                          className="font-mono text-xs text-[var(--signal-emerald)]"
                        >
                          ✓ {sandbox.deployNotice}
                        </span>
                        <button
                          type="button"
                          onClick={() => selectTab(selectedPrompt.id === 'sprint' ? 'focus' : 'habits')}
                          className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                        >
                          Inspect in {selectedPrompt.id === 'sprint' ? 'Focus' : 'Habits'} →
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Cockpit Status Footer */}
        <div className="relative z-10 px-4 sm:px-6 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap">
          <p
            key={sandbox.lastEvent}
            role="status"
            aria-live="polite"
            className="vossan-demo-stage-enter inline-flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--endfield-accent)] shrink-0" aria-hidden="true" />
            <span>{sandbox.lastEvent}</span>
          </p>
          <button
            type="button"
            data-testid="demo-next-example"
            onClick={cycleNextExample}
            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--endfield-accent)] hover:underline cursor-pointer min-h-[32px] active:scale-[0.98] transition-transform"
          >
            <span>Next example: {DEMO_NEXT_LABEL[nextTabMeta.id]}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Modules Grid ("Systems online") with Module-Specific Spectral Accents   */
/* -------------------------------------------------------------------------- */
const MicroInstrument: React.FC<{ icon: FeatureIconKey; accent: string }> = ({ icon, accent }) => {
  if (icon === 'habits') {
    const cells = [1, 3, 4, 2, 4, 4, 3, 2, 4, 3, 4, 4];
    return (
      <div aria-hidden="true" className="grid grid-cols-6 gap-1">
        {cells.map((v, i) => (
          <span
            key={i}
            className="h-2"
            style={{
              backgroundColor: v >= 4 ? '#0EE89A' : '#2CF6FF',
              opacity: 0.24 + v * 0.19,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'coach') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1 h-5">
        {[35, 72, 95, 50, 88, 42, 78, 62, 100, 48, 70, 54].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i % 3 === 0 ? '#2CF6FF' : i % 3 === 1 ? '#7C6CFF' : '#0EE89A',
              opacity: 0.55 + h / 220,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'goals') {
    return (
      <div aria-hidden="true" className="flex items-center gap-1">
        {[1, 1, 1, 1, 0, 0].map((filled, i) => (
          <span
            key={i}
            className="h-2 flex-1"
            style={{
              backgroundColor: filled ? accent : 'var(--surface-subtle)',
              border: '1px solid var(--border-subtle)',
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'planner') {
    return (
      <div aria-hidden="true" className="grid grid-cols-12 gap-1 h-2.5">
        <span className="col-span-4 bg-[#FF6B1A]/90" />
        <span className="col-span-2 bg-[var(--surface-subtle)]" />
        <span className="col-span-5 bg-[#2CF6FF]/85" />
        <span className="col-span-1 bg-[#FF6B1A]" />
      </div>
    );
  }
  if (icon === 'focus') {
    return (
      <div aria-hidden="true" className="flex items-center gap-2 font-mono text-[10px] text-[#2CF6FF]">
        <span className="h-2 w-2 bg-[#0EE89A] shadow-[0_0_6px_#0EE89A]" />
        <span className="h-[3px] flex-1 bg-[var(--surface-subtle)] overflow-hidden">
          <span className="block h-full w-3/4 bg-gradient-to-r from-[#2CF6FF] to-[#0EE89A]" />
        </span>
        <span>25:00</span>
      </div>
    );
  }
  if (icon === 'workouts') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1.5 h-5">
        {[40, 58, 72, 65, 86, 94].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i >= 4 ? '#FF6B1A' : 'var(--highlight-primary)',
              opacity: 0.45 + i * 0.1,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'nutrition') {
    return (
      <div aria-hidden="true" className="flex gap-1 h-2.5">
        <span className="w-[42%] bg-[#0EE89A]" />
        <span className="w-[34%] bg-[#2CF6FF]" />
        <span className="w-[24%] bg-[var(--highlight-primary)]" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="flex items-center gap-1">
      <span className="h-2 w-1/4 bg-[#67D9FF]/85" />
      <span className="h-2 w-1/4 bg-[var(--border-strong)]" />
      <span className="h-2 w-1/4 bg-[#2CF6FF]/80" />
      <span className="h-2 w-1/4 bg-[var(--surface-subtle)]" />
    </div>
  );
};

export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
    <SectionTitle
      code="02"
      kicker="SYSTEMS ONLINE"
      id="modules-title"
      title="Eight modules, one local vault"
      sub="Every check-in, workout, meal, and focus block feeds your Daily Core without leaving your device."
    />
    <Reveal as="ul" className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-4">
      {FEATURE_MODULES.map((m, idx) => {
        const Icon = FEATURE_ICONS[m.icon];
        const accent = MODULE_ACCENTS[m.icon];
        const isFlagship = idx < 2;
        return (
          <RevealItem
            as="li"
            key={m.slug}
            className={isFlagship ? 'md:col-span-6' : 'md:col-span-6 lg:col-span-4'}
          >
            <Link
              to={`/features/${m.slug}`}
              className={`${
                isFlagship ? 'vossan-bay-hero' : 'vossan-bay'
              } vossan-interactive group relative h-full p-5 flex flex-col justify-between gap-4 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]`}
            >
              {/* Module-Colored Top Optical Accent Hairline */}
              {accent.spectral ? (
                <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
              ) : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-[2px] opacity-80 group-hover:opacity-100 transition-opacity"
                  style={{ background: `linear-gradient(90deg, ${accent.color} 0%, transparent 86%)` }}
                />
              )}
              <div className={isFlagship ? 'grid sm:grid-cols-12 gap-4 items-center relative z-10' : 'space-y-3 relative z-10'}>
                <div className={isFlagship ? 'sm:col-span-7 space-y-2' : 'space-y-2.5'}>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="w-8 h-8 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 dark:bg-[var(--vossan-l2-chassis)] inline-flex items-center justify-center"
                      style={{ color: accent.color }}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {m.code}
                    </span>
                  </div>
                  <h3 className={`font-display font-bold text-[var(--ink-primary)] ${isFlagship ? 'text-lg' : 'text-base'}`}>
                    {m.name}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{m.tagline}</p>
                </div>
                <div className={isFlagship ? 'sm:col-span-5' : ''}>
                  <div className="chamfer-xs border border-[var(--border-subtle)]/80 bg-[var(--surface-subtle)]/50 dark:bg-[var(--vossan-l0-void)]/85 p-3">
                    <MicroInstrument icon={m.icon} accent={accent.color} />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-subtle)]/60 relative z-10">
                <span
                  className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.1em] font-semibold"
                  style={{ color: accent.color }}
                >
                  Inspect module{' '}
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  {isFlagship ? 'CORE SYSTEM' : 'MODULE'}
                </span>
              </div>
            </Link>
          </RevealItem>
        );
      })}
    </Reveal>
    <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]/70 flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
        Also built in:
      </span>
      {EXTRA_SYSTEMS.map((s) => (
        <span key={s} className="font-mono text-[11px] text-[var(--ink-secondary)]">
          {s}
        </span>
      ))}
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 3. Interactive Privacy Data-Flow Diagram (Local-Only vs Optional E2EE)     */
/* -------------------------------------------------------------------------- */
export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');
  const toggleId = useId();

  return (
    <section id="privacy" aria-labelledby="privacy-title" className={sectionWrap}>
      <SectionTitle
        code="03"
        kicker="PRIVACY ARCHITECTURE"
        id="privacy-title"
        title="Privacy is the architecture"
        sub="Inspect the live data-routing schematic below. Local-only is the permanent default; encrypted sync is opt-in."
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[1.45fr_1fr] items-center">
        <div className="chamfer-md border border-[var(--border-subtle)] dark:border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l1-well)] p-4 sm:p-6 space-y-4">
          {/* Recessed .mecha-trough mode switch */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="mecha-trough inline-flex gap-1 p-1" role="group" aria-label="Privacy architecture mode">
              <button
                type="button"
                data-testid="privacy-mode-local"
                aria-pressed={mode === 'local'}
                onClick={() => setMode('local')}
                className={`relative min-h-[36px] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                  mode === 'local' ? 'text-[var(--ink-primary)] font-semibold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {mode === 'local' && (
                  <motion.span
                    layoutId={`${toggleId}-privacy-blade`}
                    className="mecha-trough-slider absolute inset-0 z-0"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Local-Only (Default)</span>
              </button>
              <button
                type="button"
                data-testid="privacy-mode-e2ee"
                aria-pressed={mode === 'e2ee'}
                onClick={() => setMode('e2ee')}
                className={`relative min-h-[36px] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                  mode === 'e2ee' ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {mode === 'e2ee' && (
                  <motion.span
                    layoutId={`${toggleId}-privacy-blade`}
                    className="mecha-trough-slider absolute inset-0 z-0"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Optional E2EE Sync</span>
              </button>
            </div>
            <span
              data-testid="privacy-mode-status"
              className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--signal-emerald)]"
            >
              {mode === 'local' ? '0 BYTES UPLOADED' : 'AES-256-GCM TUNNEL ACTIVE'}
            </span>
          </div>

          {/* Blueprint Cross-Grid Schematic Bay */}
          <div className="mecha-recess-bay mecha-empty-bay relative z-10 p-3">
            <svg viewBox="0 0 600 290" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
              <desc id="privacy-diagram-desc">
                Interactive data flow diagram comparing Local-Only default mode (0 bytes uploaded, direct BYOK AI link)
                and Optional E2EE Sync (AES-256-GCM encrypted tunnel where Vossan servers never see your key).
              </desc>

              {/* Circuit traces */}
              <path
                d="M210 132 L110 132 L110 92"
                fill="none"
                stroke="#7C6CFF"
                strokeWidth="1.6"
                strokeOpacity="0.4"
              />
              <path
                d="M210 132 L110 132 L110 92"
                fill="none"
                stroke="#2CF6FF"
                strokeWidth="2.4"
                strokeDasharray="18 140"
                className={reducedMotion ? undefined : 'mecha-packet-flow'}
              />

              <path
                d="M390 164 L495 164 L495 204"
                fill="none"
                stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-subtle)'}
                strokeWidth={mode === 'e2ee' ? '1.8' : '1.2'}
                strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
                strokeOpacity={mode === 'e2ee' ? '0.45' : '0.6'}
              />
              {mode === 'e2ee' && (
                <path
                  d="M390 164 L495 164 L495 204"
                  fill="none"
                  stroke="var(--signal-emerald)"
                  strokeWidth="2.6"
                  strokeDasharray="22 140"
                  className={reducedMotion ? undefined : 'mecha-packet-flow'}
                />
              )}

              {/* Armored obsidian polygon node plates */}
              <g fontFamily="var(--font-mono)" fontSize="11.5" letterSpacing="1.4">
                <polygon
                  points="210,104 378,104 390,116 390,186 222,186 210,174"
                  fill="var(--surface-panel)"
                  stroke="#2CF6FF"
                  strokeWidth="1.8"
                />
                <text x="300" y="138" textAnchor="middle" fill="var(--ink-primary)" fontWeight="700">
                  YOUR DEVICE
                </text>
                <text x="300" y="158" textAnchor="middle" fill="#2CF6FF" fontSize="10.5">
                  LOCAL INDEXEDDB VAULT
                </text>

                <polygon
                  points="20,22 182,22 192,32 192,92 30,92 20,82"
                  fill="var(--surface-panel)"
                  stroke="#7C6CFF"
                  strokeWidth="1.5"
                />
                <text x="106" y="52" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                  YOUR AI PROVIDER
                </text>
                <text x="106" y="72" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10">
                  DIRECT · BYOK ONLY
                </text>

                <polygon
                  points="408,204 570,204 580,214 580,274 418,274 408,264"
                  fill="var(--surface-panel)"
                  stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                  strokeWidth="1.5"
                  strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                  opacity={mode === 'e2ee' ? 1 : 0.58}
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

                <polygon
                  points="408,24 570,24 580,34 580,82 418,82 408,72"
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

              <g fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--ink-secondary)">
                <text x="106" y="152" textAnchor="middle">⇄ YOUR KEY · DIRECT</text>
                <text x="494" y="152" textAnchor="middle" fill={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--ink-muted)'}>
                  {mode === 'e2ee' ? 'AES-256-GCM ENCRYPTED' : 'NO SYNC TRAFFIC'}
                </text>
              </g>
            </svg>
          </div>
        </div>

        <ul className="divide-y divide-[var(--border-subtle)]/80">
          {[
            {
              icon: Lock,
              code: 'VLT-01',
              color: '#2CF6FF',
              title: 'Local vault',
              text: 'Everything is stored in IndexedDB on your device. No account required.',
            },
            {
              icon: Brain,
              code: 'BYOK-02',
              color: '#7C6CFF',
              title: 'Direct AI link',
              text: 'Browser-direct by default — your API key stays in your browser in default mode.',
            },
            {
              icon: Shield,
              code: 'E2EE-03',
              color: '#0EE89A',
              title: 'Encrypted sync, opt-in',
              text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.',
            },
          ].map(({ icon: Icon, code, color, title, text }) => (
            <li key={title} className="relative py-4 first:pt-1 last:pb-1 pl-4 flex gap-3.5 items-start">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-4 bottom-4 w-[2px]"
                style={{ backgroundColor: color, opacity: 0.85 }}
              />
              <span
                className="w-8 h-8 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l2-chassis)] shrink-0 inline-flex items-center justify-center mt-0.5"
                style={{ color }}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm font-bold text-[var(--ink-primary)]">{title}</h3>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">{code}</span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)] mt-1">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. How it works (Armored Trapezoid Indices + Recessed Wells)               */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', code: 'STEP-01', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits and routine.' },
  { n: '02', code: 'STEP-02', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions and daily plan into one command deck.' },
  { n: '03', code: 'STEP-03', title: 'Level up daily', text: 'Log progress, run focus sessions and earn XP as your Daily Core fills up.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" title="From zero to calibrated in two minutes" />
    <Reveal as="ul" className="mt-8 grid gap-4 md:grid-cols-12 items-stretch">
      {STEPS.map((s, idx) => {
        const isLead = idx === 0;
        return (
          <RevealItem
            as="li"
            key={s.n}
            className={isLead ? 'md:col-span-5' : idx === 1 ? 'md:col-span-4' : 'md:col-span-3'}
          >
            <div
              className={`${
                isLead ? 'vossan-bay-hero' : 'vossan-bay'
              } relative h-full p-5 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none select-none absolute -bottom-3 right-3 font-hud text-[64px] font-black leading-none text-[var(--ink-primary)] opacity-[0.04] dark:opacity-[0.06]"
              >
                {s.n}
              </span>
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="endfield-invert-plate">{s.code}</span>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
                  PHASE {s.n}
                </span>
              </div>
              <div className="relative z-10 space-y-2">
                <h3 className={`font-display font-bold text-[var(--ink-primary)] ${isLead ? 'text-xl' : 'text-lg'}`}>
                  {s.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{s.text}</p>
              </div>
            </div>
          </RevealItem>
        );
      })}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Social proof (Armored Telemetry Readout Bays, zero invented quotes)     */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle code="05" kicker="VERIFIED OPEN SOURCE" id="proof-title" title="Built in the open, verified by automated tests" />
    <div className="mt-8 chamfer-md border border-[var(--border-subtle)] dark:border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l1-well)] grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
      <div className="p-6 space-y-1.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">Automated Verification</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--ink-primary)]">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">automated test suites</p>
      </div>
      <div className="p-6 space-y-1.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">Local-First Core</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--signal-emerald)]">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">to run locally, forever</p>
      </div>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="group p-6 space-y-1.5 block hover:bg-[var(--surface-subtle)]/40 transition-colors"
      >
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">License &amp; Auditability</p>
        <p className="font-display text-3xl font-bold text-[var(--ink-primary)] inline-flex items-center gap-2">
          <span>Open source</span>
          <ArrowRight className="w-5 h-5 text-[var(--accent-primary)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">{LICENSE_NAME} · inspect on GitHub</p>
      </a>
    </div>
    <ul className="mt-4 flex flex-wrap gap-2" aria-label="Security controls">
      {['CSP: STRICT', 'E2EE: AES-256-GCM', 'CSRF: ENFORCED', 'TURNSTILE: BOT SHIELD'].map((c) => (
        <li
          key={c}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)]/80 dark:bg-[var(--vossan-l2-chassis)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--signal-emerald)]"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)]" />
          <span>{c}</span>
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
/* 6. Pricing teaser (Armored Tier Cards + Recessed Blurb Wells)              */
/* -------------------------------------------------------------------------- */
const PLAN_BULLETS: Record<string, readonly string[]> = {
  free: [
    'All 8 workspace modules in local IndexedDB',
    'Bring your own AI key (browser-direct by default)',
    'Zero ads, zero account, Apache-2.0',
  ],
  'free-premium': [
    'Optional multi-device cloud sync',
    'AES-256-GCM encrypted reflections & coach',
    'Leaderboard & Community (non-personalized ads)',
  ],
  'paid-premium': [
    'Everything in Free Premium sync & E2EE',
    'Zero advertising & zero ad scripts loaded',
    'One-click cancel anytime via Stripe',
  ],
};

export const PricingTeaserSection: React.FC = () => (
  <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
    <SectionTitle
      code="06"
      kicker="TRANSPARENT PRICING"
      id="pricing-teaser-title"
      title="Free where it matters"
      sub="Local is free forever. Hosted extras are optional."
    />
    <div className="mt-8 grid gap-4 md:grid-cols-3 items-stretch">
      {PLAN_SUMMARY.map((p, i) => {
        const isFlagship = i === 0;
        const bullets = PLAN_BULLETS[p.id] ?? [];
        return (
          <div
            key={p.id}
            className={`relative chamfer-md p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden border ${
              isFlagship
                ? 'border-[#2CF6FF]/55 bg-[var(--surface-elevated)] dark:bg-[var(--vossan-l2-chassis)] shadow-[0_20px_48px_-18px_rgba(44,246,255,0.18)]'
                : 'border-[var(--border-subtle)] dark:border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l1-well)]'
            }`}
          >
            {isFlagship && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-0 h-[2px]"
                style={{
                  background: 'linear-gradient(90deg, #FF6B1A 0%, #FF6B1A 42%, #2CF6FF 84%, transparent 100%)',
                }}
              />
            )}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    isFlagship ? 'text-[var(--accent-strong)] dark:text-[#2CF6FF]' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {p.tag}
                </span>
                {isFlagship && (
                  <span className="px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] bg-[#2CF6FF]/15 text-[var(--accent-strong)] dark:text-[#2CF6FF] border border-[#2CF6FF]/35">
                    DEFAULT
                  </span>
                )}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-[var(--ink-primary)]">{p.name}</h3>
                <span className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)]">{p.price}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{p.blurb}</p>
              <ul className="space-y-2 pt-3 border-t border-[var(--border-subtle)]/80">
                {bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-xs text-[var(--ink-secondary)]">
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        isFlagship ? 'text-[#2CF6FF]' : 'text-[var(--signal-emerald)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
    </div>
    <div className="mt-5">
      <Link
        to="/pricing"
        className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] font-semibold text-[var(--accent-strong)] dark:text-[#2CF6FF] hover:underline"
      >
        <span>Compare all plans in detail</span>
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 7. FAQ (Armored WAI-ARIA Disclosure Accordions with Left Optical Blades)   */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
      <div className="mt-8 max-w-3xl divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {FAQ_ITEMS.map((item, idx) => {
          const expanded = open === item.id;
          return (
            <div key={item.id} className="relative">
              <h3>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${baseId}-${item.id}`}
                  id={`${baseId}-${item.id}-btn`}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left text-base font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-strong)] dark:hover:text-[#EFFBFF] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-baseline gap-3 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-[var(--ink-muted)] shrink-0">
                      0{idx + 1}
                    </span>
                    <span>{item.question}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--accent-hover)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="pb-4 pl-7 pr-4 text-sm sm:text-base leading-relaxed text-[var(--ink-secondary)]"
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
/* 8. Final CTA band (Full Obsidian Armored Launch Bay)                       */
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
        className="mecha-keycap min-h-[44px] px-4 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer"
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
    <div className="vossan-bay-hero endfield-stage relative overflow-hidden p-6 sm:p-10">
      <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-7 space-y-3 text-left">
          <div className="flex items-center gap-2.5">
            <span className="endfield-invert-plate">READY TO START</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
              LOCAL-FIRST VAULT
            </span>
          </div>
          <h2 id="final-cta-title" className="hud-h2 text-[var(--ink-primary)]">
            Put your life on the HUD.
          </h2>
          <p className="text-base text-[var(--ink-secondary)] max-w-xl">
            Free, private, and yours. No account needed to start.
          </p>
        </div>
        <div className="lg:col-span-5 flex flex-col items-start lg:items-end gap-4">
          <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" size="lg" />
          {MARKETING_FLAGS.waitlist && (
            <div className="w-full max-w-md lg:flex lg:justify-end">
              <WaitlistForm />
            </div>
          )}
        </div>
      </div>
    </div>
  </section>
);
