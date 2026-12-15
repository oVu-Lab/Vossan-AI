import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Flame, Pause, Play, Plus, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { emitMechaVfx, MECHA_REACTOR_SURGE_EVENT } from '../design-system/MechaVfxLayer';
import { playInterfaceSound, useSoundSettings } from '../design-system/sound';
import { ArticulatedMechaCore } from './ArticulatedMechaCore';
const emitObsidianPulse = (x?: number, y?: number) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('vossan:obsidian-pulse', { detail: { x, y } })); };
import { DEMO_HEATMAP } from './demoData';
import { trackMarketingEvent } from './analytics';

type CockpitTabId = 'planner' | 'focus' | 'habits';
type WindowFilter = 'ALL' | 'AM' | 'PM' | 'EV';

interface DemoMission {
  id: string;
  code: string;
  title: string;
  time: string;
  hour: number; // 6..23 for SVG Chrono-Ruler
  window: 'AM' | 'PM' | 'EV';
  priority: 'high' | 'med';
  durationMin: number;
  done: boolean;
}

interface DemoCadenceHabit {
  id: string;
  name: string;
  schedule: string;
  streak: number;
  done: boolean;
  actionLabel: string;
}

const INITIAL_MISSIONS: readonly DemoMission[] = [
  {
    id: 'm1',
    code: 'OPS-01',
    title: 'Finalize Q1 architecture spec',
    time: '08:30',
    hour: 8.5,
    window: 'AM',
    priority: 'high',
    durationMin: 45,
    done: true,
  },
  {
    id: 'm2',
    code: 'OPS-02',
    title: 'Ship neural habit telemetry patch',
    time: '11:00',
    hour: 11.0,
    window: 'AM',
    priority: 'high',
    durationMin: 25,
    done: false,
  },
  {
    id: 'm3',
    code: 'OPS-03',
    title: 'Review deep-work focus metrics',
    time: '16:00',
    hour: 16.0,
    window: 'PM',
    priority: 'med',
    durationMin: 25,
    done: false,
  },
  {
    id: 'm4',
    code: 'OPS-04',
    title: 'Lock evening shutdown protocol',
    time: '19:30',
    hour: 19.5,
    window: 'EV',
    priority: 'med',
    durationMin: 15,
    done: false,
  },
];

const INITIAL_HABITS: readonly DemoCadenceHabit[] = [
  { id: 'stretch', name: 'Morning mobility', schedule: '06:50', streak: 21, done: true, actionLabel: 'ARM' },
  { id: 'hydrate', name: 'Hydrate 2L', schedule: 'ALL DAY', streak: 14, done: false, actionLabel: '+1 L' },
  { id: 'read', name: 'Read 20 pages', schedule: '12:30', streak: 9, done: true, actionLabel: 'ARM' },
  { id: 'run', name: 'Evening tempo run', schedule: '18:30', streak: 4, done: false, actionLabel: 'ARM' },
  { id: 'journal', name: 'Shutdown log', schedule: '21:15', streak: 7, done: false, actionLabel: 'ARM' },
];

const COCKPIT_TABS: ReadonlyArray<{ id: CockpitTabId; code: string; label: string }> = [
  { id: 'planner', code: '01', label: 'PLANNER' },
  { id: 'focus', code: '02', label: 'FOCUS' },
  { id: 'habits', code: '03', label: 'HABITS' },
];

const RULER_START = 6;
const RULER_END = 23;
const NOW_HOUR = 14.25; // 14:15 — cleanly clear of 08:30, 11:00, 16:00, 19:30 pips

function hourToPercent(hour: number): number {
  const clamped = Math.max(RULER_START, Math.min(RULER_END, hour));
  return ((clamped - RULER_START) / (RULER_END - RULER_START)) * 100;
}

/** Animated tabular numeric readout */
const KineticNumber: React.FC<{ value: number; suffix?: string; className?: string; testId?: string }> = ({
  value,
  suffix = '',
  className = '',
  testId,
}) => {
  const reducedMotion = useReducedMotionSafe();
  const [shown, setShown] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    if (reducedMotion || currentRef.current === value) {
      currentRef.current = value;
      setShown(value);
      return;
    }
    const start = currentRef.current;
    const delta = value - start;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 300);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = Math.round(start + delta * eased);
      currentRef.current = next;
      setShown(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reducedMotion]);

  return (
    <span data-testid={testId} className={`tabular-nums ${className}`}>
      {shown}
      {suffix}
    </span>
  );
};

/**
 * Working RPG Trailing XP Bar:
 * - Instant 0ms white/orange ghost jump on XP gain
 * - 340ms cryo-cyan / cobalt catch-up fill
 * - Surge flash when MECHA_REACTOR_SURGE_EVENT arrives from plasma lightning strike
 */
const RpgTrailingXpBar: React.FC<{ pct: number }> = ({ pct }) => {
  const reducedMotion = useReducedMotionSafe();
  const [mainPct, setMainPct] = useState(pct);
  const [surging, setSurging] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      setMainPct(pct);
      return;
    }
    const id = window.setTimeout(() => setMainPct(pct), 140);
    return () => window.clearTimeout(id);
  }, [pct, reducedMotion]);

  useEffect(() => {
    if (typeof window === 'undefined' || reducedMotion) return;
    let timer = 0;
    const onSurge = () => {
      setSurging(false);
      requestAnimationFrame(() => {
        setSurging(true);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setSurging(false), 420);
      });
    };
    window.addEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
    return () => {
      window.removeEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
      window.clearTimeout(timer);
    };
  }, [reducedMotion]);

  return (
    <div
      data-vfx-xp-target="true"
      data-testid="demo-xp-bar"
      className={`relative h-2 w-24 sm:w-32 bg-slate-900/15 dark:bg-white/10 overflow-hidden ${
        surging ? 'vossan-xp-surge-flash' : ''
      }`}
    >
      {/* 0ms instant ghost bar (white/orange jump) */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#FF4D00] to-[#FFF5EB]"
        style={{ width: `${Math.min(100, pct)}%` }}
      />
      {/* 340ms trailing cryo-cyan / deep-cobalt catch-up bar */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#1456C6] to-[#00F0FF]"
        style={{
          width: `${Math.min(100, mainPct)}%`,
          transition: reducedMotion ? 'none' : 'width 340ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
    </div>
  );
};

export interface WelcomeLiveDemoProps {
  onLaunch: () => void;
}

export const WelcomeLiveDemo: React.FC<WelcomeLiveDemoProps> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const { soundEnabled, toggleSound } = useSoundSettings();
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [activeTab, setActiveTab] = useState<CockpitTabId>('planner');
  const [missions, setMissions] = useState<DemoMission[]>(() => INITIAL_MISSIONS.map((m) => ({ ...m })));
  const [windowFilter, setWindowFilter] = useState<WindowFilter>('ALL');
  const [newMissionText, setNewMissionText] = useState('');

  const [habits, setHabits] = useState<DemoCadenceHabit[]>(() => INITIAL_HABITS.map((h) => ({ ...h })));

  const [xpTotal, setXpTotal] = useState(340);
  const [lockedMissionTitle, setLockedMissionTitle] = useState('Ship neural habit telemetry patch');
  const [focusPresetMin, setFocusPresetMin] = useState<15 | 25 | 45>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Live 1s countdown when Focus reactor is engaged
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setFocusRemainingSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          setXpTotal((x) => x + 35);
          playInterfaceSound('focusComplete');
          return focusPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, focusPresetMin]);

  const xpPct = Math.min(100, Math.round(((xpTotal % 500) / 500) * 100));
  const doneHabitsCount = useMemo(() => habits.filter((h) => h.done).length, [habits]);
  const todayHeat = Math.min(4, Math.max(0, doneHabitsCount - 1));

  const visibleMissions = useMemo(
    () => (windowFilter === 'ALL' ? missions : missions.filter((m) => m.window === windowFilter)),
    [missions, windowFilter],
  );

  const selectTab = (id: CockpitTabId, focus = false) => {
    setActiveTab(id);
    playInterfaceSound('navigate');
    trackMarketingEvent('demo_tab_interacted');
    if (focus) tabRefs.current[id]?.focus();
  };

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const idx = COCKPIT_TABS.findIndex((t) => t.id === activeTab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % COCKPIT_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + COCKPIT_TABS.length) % COCKPIT_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = COCKPIT_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      selectTab(COCKPIT_TABS[next].id, true);
    }
  };

  const toggleMission = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    trackMarketingEvent('demo_tab_interacted');

    setMissions((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const turningDone = !m.done;
        if (turningDone) {
          setXpTotal((x) => x + 15);
          playInterfaceSound('complete');
          emitMechaVfx({ x: cx, y: cy, xpLabel: '+15 XP', color: isDark ? '#00F0FF' : '#1456C6' });
        } else {
          setXpTotal((x) => Math.max(340, x - 15));
          playInterfaceSound('toggle');
        }
        return { ...m, done: turningDone };
      }),
    );
  };

  const deployMission = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newMissionText.trim();
    if (!title) return;
    const nextNum = missions.length + 1;
    const mission: DemoMission = {
      id: `m-custom-${Date.now()}`,
      code: `OPS-0${nextNum}`,
      title,
      time: '17:30',
      hour: 17.5,
      window: 'PM',
      priority: 'high',
      durationMin: 25,
      done: false,
    };
    setMissions((prev) => [mission, ...prev]);
    setNewMissionText('');
    setWindowFilter('ALL');
    playInterfaceSound('confirm');
    emitObsidianPulse();
    trackMarketingEvent('demo_tab_interacted');
  };

  const launchFocusForMission = (mission: DemoMission, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setLockedMissionTitle(mission.title);
    const preset: 15 | 25 | 45 = mission.durationMin >= 40 ? 45 : mission.durationMin <= 15 ? 15 : 25;
    setFocusPresetMin(preset);
    setFocusRemainingSec(preset * 60);
    setFocusRunning(false);
    setActiveTab('focus');
    playInterfaceSound('navigate');
    emitObsidianPulse(rect.left + rect.width / 2, rect.top + rect.height / 2);
  };

  const toggleHabit = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    trackMarketingEvent('demo_tab_interacted');

    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h;
        const turningDone = !h.done;
        if (turningDone) {
          setXpTotal((x) => x + 20);
          playInterfaceSound('xp');
          emitMechaVfx({ x: cx, y: cy, xpLabel: '+20 XP', color: '#0EE89A' });
        } else {
          setXpTotal((x) => Math.max(340, x - 20));
          playInterfaceSound('toggle');
        }
        return {
          ...h,
          done: turningDone,
          streak: turningDone ? h.streak + 1 : Math.max(0, h.streak - 1),
        };
      }),
    );
  };

  const resetDemo = () => {
    setMissions(INITIAL_MISSIONS.map((m) => ({ ...m })));
    setHabits(INITIAL_HABITS.map((h) => ({ ...h })));
    setWindowFilter('ALL');
    setNewMissionText('');
    setXpTotal(340);
    setLockedMissionTitle('Ship neural habit telemetry patch');
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusRunning(false);
    playInterfaceSound('toggle');
  };

  const totalFocusSec = focusPresetMin * 60;
  const focusEnergyRatio = Math.max(0.08, focusRemainingSec / totalFocusSec);
  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');
  const focusPeripheralDim = activeTab === 'focus' && focusRunning;

  return (
    <div
      data-testid="live-demo-deck"
      className="vossan-smoked-plane relative mt-8 border-t border-b border-[var(--border-subtle)]/80"
    >
      {/* Open 4-Corner Architectural L-Brackets (No Nested Box Cages) */}
      <span aria-hidden="true" className="pointer-events-none absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[#1456C6] dark:border-[#00F0FF]" />
      <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[#1456C6] dark:border-[#00F0FF]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-[#EA580C] dark:border-[#FF4D00]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-[#EA580C] dark:border-[#FF4D00]" />

      {/* 1. Top Open Telemetry Strip */}
      <div
        data-testid="demo-telemetry-strip"
        className={`px-4 sm:px-6 py-3.5 border-b border-[var(--border-subtle)]/75 flex flex-wrap items-center justify-between gap-3 transition-opacity duration-300 ${
          focusPeripheralDim ? 'opacity-50' : 'opacity-100'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 min-w-0">
          <span className="vossan-anchor-slab font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
            <span className="vossan-slant-inner">VOSSAN // LIVE OS</span>
          </span>

          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)]">
              LV 12
            </span>
            <RpgTrailingXpBar pct={xpPct} />
            <KineticNumber
              value={xpTotal}
              suffix=" XP"
              testId="demo-xp-value"
              className="font-mono text-[11px] font-bold text-[#1456C6] dark:text-[#00F0FF]"
            />
          </div>

          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#EA580C] dark:text-[#FF6B1A]">
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>21D</span>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="demo-sfx-toggle"
            aria-pressed={soundEnabled}
            onClick={toggleSound}
            className={`vossan-slant-btn min-h-[40px] sm:min-h-[34px] px-3 text-[10.5px] font-mono font-bold uppercase tracking-[0.12em] ${
              soundEnabled ? 'vossan-slant-btn-active' : ''
            }`}
          >
            <span className="vossan-slant-inner">
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" aria-hidden="true" /> : <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>SFX {soundEnabled ? 'ON' : 'OFF'}</span>
            </span>
          </button>

          <button
            type="button"
            data-testid="demo-reset-btn"
            onClick={resetDemo}
            className="vossan-slant-btn min-h-[40px] sm:min-h-[34px] px-3 text-[10.5px] font-mono font-bold uppercase tracking-[0.12em]"
          >
            <span className="vossan-slant-inner">
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>RESET</span>
            </span>
          </button>
        </div>
      </div>

      {/* 2. Slanted Module Switcher (01 PLANNER / 02 FOCUS / 03 HABITS) */}
      <div
        className={`px-4 sm:px-6 pt-4 pb-3 border-b border-[var(--border-subtle)]/65 flex flex-wrap items-center justify-between gap-3 transition-opacity duration-300 ${
          focusPeripheralDim ? 'opacity-50' : 'opacity-100'
        }`}
      >
        <div
          role="tablist"
          aria-label="Live cockpit modules"
          onKeyDown={onTabKeyDown}
          className="inline-flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto max-w-full py-1 px-1"
        >
          {COCKPIT_TABS.map((tab) => {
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
                className={`vossan-slant-btn relative min-h-[40px] px-2.5 sm:px-4 text-[11px] sm:text-xs font-mono font-bold uppercase tracking-[0.1em] sm:tracking-[0.14em] whitespace-nowrap ${
                  selected ? 'vossan-slant-btn-active' : ''
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="welcome-demo-tab-slab"
                    transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[#EA580C] dark:bg-[#00F0FF]"
                  />
                )}
                <span className="vossan-slant-inner">
                  <span className={selected ? 'text-[#EA580C] dark:text-[#00F0FF]' : 'text-[var(--ink-muted)]'}>
                    {tab.code}
                  </span>
                  <span>{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          IN-MEMORY SANDBOX · ZERO NETWORK CALLS
        </span>
      </div>

      {/* 3. Frameless Interactive Module Stage */}
      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        tabIndex={0}
        className="px-4 sm:px-6 py-6 min-h-[360px]"
      >
        {/* ==================== 01 · PLANNER ==================== */}
        {activeTab === 'planner' && (
          <div key="stage-planner" className="vossan-shutter-enter space-y-5">
            {/* Clean 06:00-23:00 SVG Chrono-Ruler + Window Filters */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
                  CHRONO-RULER · 06:00 — 23:00
                </span>
                <div className="inline-flex items-center gap-2 px-1">
                  {(['ALL', 'AM', 'PM', 'EV'] as const).map((win) => (
                    <button
                      key={win}
                      type="button"
                      data-testid={`demo-planner-filter-${win.toLowerCase()}`}
                      aria-pressed={windowFilter === win}
                      onClick={() => {
                        setWindowFilter(win);
                        playInterfaceSound('toggle');
                      }}
                      className={`vossan-slant-btn min-h-[40px] sm:min-h-[30px] px-2.5 text-[10px] font-mono font-bold uppercase tracking-[0.12em] ${
                        windowFilter === win ? 'vossan-slant-btn-active' : ''
                      }`}
                    >
                      <span className="vossan-slant-inner">{win}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* SVG Chrono-Ruler */}
              <div className="relative pt-1 pb-2 border-b border-[var(--border-subtle)]/75">
                <svg
                  viewBox="0 0 800 56"
                  className="w-full h-14 overflow-visible"
                  role="img"
                  aria-label="Daily chrono-ruler from 06:00 to 23:00 with mission pips and current time needle at 14:15"
                >
                  {/* Base optical hairline */}
                  <line x1="16" y1="28" x2="784" y2="28" stroke="var(--border-strong)" strokeWidth="1.2" />
                  {/* Hour ticks */}
                  {[6, 9, 12, 15, 18, 21, 23].map((hr) => {
                    const x = 16 + (hourToPercent(hr) / 100) * 768;
                    return (
                      <g key={hr}>
                        <line x1={x} y1="22" x2={x} y2="34" stroke="var(--ink-muted)" strokeWidth="1" strokeOpacity="0.6" />
                        <text
                          x={x}
                          y="49"
                          textAnchor="middle"
                          fill="var(--ink-muted)"
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                        >
                          {String(hr).padStart(2, '0')}:00
                        </text>
                      </g>
                    );
                  })}

                  {/* Mission diamond pips */}
                  {missions.map((m) => {
                    const x = 16 + (hourToPercent(m.hour) / 100) * 768;
                    const fill = m.done
                      ? '#0EE89A'
                      : m.priority === 'high'
                        ? isDark
                          ? '#00F0FF'
                          : '#1456C6'
                        : isDark
                          ? '#94A3B8'
                          : '#475569';
                    return (
                      <g key={m.id}>
                        <polygon
                          points={`${x},20 ${x + 6},28 ${x},36 ${x - 6},28`}
                          fill={fill}
                          stroke={isDark ? '#020408' : '#FFFFFF'}
                          strokeWidth="1.2"
                        />
                      </g>
                    );
                  })}

                  {/* Signal-Orange NOW Needle (14:15, cleanly clear of all mission pips) */}
                  {(() => {
                    const nowX = 16 + (hourToPercent(NOW_HOUR) / 100) * 768;
                    const needleCol = isDark ? '#FF4D00' : '#EA580C';
                    return (
                      <g>
                        <line x1={nowX} y1="10" x2={nowX} y2="38" stroke={needleCol} strokeWidth="2" />
                        <polygon points={`${nowX - 4},10 ${nowX + 4},10 ${nowX},16`} fill={needleCol} />
                        <text
                          x={nowX}
                          y="8"
                          textAnchor="middle"
                          fill={needleCol}
                          fontSize="9"
                          fontWeight="700"
                          fontFamily="var(--font-mono)"
                          letterSpacing="0.12em"
                        >
                          NOW
                        </text>
                      </g>
                    );
                  })()}
                </svg>
              </div>
            </div>

            {/* Sleek Recessed 1-Line + DEPLOY Rail */}
            <form onSubmit={deployMission} className="flex items-center gap-2.5">
              <input
                type="text"
                value={newMissionText}
                onChange={(e) => setNewMissionText(e.target.value)}
                placeholder="Deploy a live mission onto today's chrono-spine..."
                aria-label="New mission title"
                data-testid="demo-planner-input"
                className="flex-1 min-w-0 min-h-[42px] px-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] border-b-2 border-[var(--border-strong)] focus:border-[#1456C6] dark:focus:border-[#00F0FF] outline-none font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors"
              />
              <button
                type="submit"
                data-testid="demo-planner-deploy"
                className="vossan-slant-btn vossan-slant-btn-primary min-h-[42px] px-4 text-xs font-mono font-bold uppercase tracking-[0.12em] shrink-0"
              >
                <span className="vossan-slant-inner">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>DEPLOY</span>
                </span>
              </button>
            </form>

            {/* Frameless Chrono-Spine Mission Strips */}
            <ul className="relative pl-5 space-y-2 before:content-[''] before:absolute before:left-[7px] before:top-3 before:bottom-3 before:w-[1px] before:bg-[var(--border-strong)]/70">
              {visibleMissions.map((m) => (
                <li
                  key={m.id}
                  className="group relative flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pl-4 pr-2 py-2.5 border-b border-[var(--border-subtle)]/65 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] transition-colors"
                >
                  {/* Dead-center spine node */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border ${
                      m.done
                        ? 'bg-[#0EE89A] border-[#0EE89A]'
                        : m.priority === 'high'
                          ? 'bg-[#1456C6] dark:bg-[#00F0FF] border-[#1456C6] dark:border-[#00F0FF]'
                          : 'bg-[var(--surface-canvas)] border-[var(--border-strong)]'
                    }`}
                  />
                  {/* Left plasma priority blade */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute left-0 top-1.5 bottom-1.5 w-[2.5px] ${
                      m.done
                        ? 'bg-[#0EE89A]'
                        : m.priority === 'high'
                          ? 'bg-[#EA580C] dark:bg-[#FF4D00]'
                          : 'bg-[#1456C6]/60 dark:bg-[#00F0FF]/55'
                    }`}
                  />
                  {/* 4-corner hover targeting brackets */}
                  <span aria-hidden="true" className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute top-0 left-1 w-2 h-2 border-t border-l border-[#1456C6] dark:border-[#00F0FF]" />
                  <span aria-hidden="true" className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute top-0 right-0 w-2 h-2 border-t border-r border-[#1456C6] dark:border-[#00F0FF]" />
                  <span aria-hidden="true" className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-0 left-1 w-2 h-2 border-b border-l border-[#1456C6] dark:border-[#00F0FF]" />
                  <span aria-hidden="true" className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-0 right-0 w-2 h-2 border-b border-r border-[#1456C6] dark:border-[#00F0FF]" />

                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      data-testid={`demo-mission-complete-${m.id}`}
                      aria-pressed={m.done}
                      aria-label={`Complete ${m.title}`}
                      onClick={(e) => toggleMission(m.id, e)}
                      className={`vossan-slant-btn min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] shrink-0 ${
                        m.done ? 'vossan-slant-btn-active' : ''
                      }`}
                      style={{ '--slant-accent': '#0EE89A' } as React.CSSProperties}
                    >
                      <span className="vossan-slant-inner">
                        {m.done ? <Check className="w-4 h-4 text-[#0EE89A]" aria-hidden="true" /> : <span className="w-2 h-2 border border-current opacity-60" />}
                      </span>
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em]">
                        <span className="text-[#1456C6] dark:text-[#00F0FF] font-bold">{m.time}</span>
                        <span className="text-[var(--ink-muted)]">{m.code}</span>
                        <span className="text-[var(--ink-muted)]">{m.durationMin}M</span>
                      </div>
                      <p
                        className={`text-sm sm:text-[15px] font-medium truncate mt-0.5 ${
                          m.done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {m.title}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`demo-mission-focus-${m.id}`}
                    onClick={(e) => launchFocusForMission(m, e)}
                    className="vossan-slant-btn min-h-[40px] sm:min-h-[32px] px-3 text-[10.5px] font-mono font-bold uppercase tracking-[0.12em] shrink-0"
                  >
                    <span className="vossan-slant-inner">
                      <span>FOCUS</span>
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* ==================== 02 · FOCUS ==================== */}
        {activeTab === 'focus' && (
          <div key="stage-focus" className="vossan-shutter-enter grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              {/* Slanted LOCKED OBJECTIVE Banner synced from Planner */}
              <div className="space-y-1.5">
                <span className="vossan-anchor-slab font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
                  <span className="vossan-slant-inner">LOCKED OBJECTIVE</span>
                </span>
                <p
                  data-testid="demo-focus-objective"
                  className="font-display text-lg sm:text-xl font-bold text-[var(--ink-primary)]"
                >
                  {lockedMissionTitle}
                </p>
              </div>

              {/* Massive 64px Condensed Countdown */}
              <div className="flex items-baseline gap-4">
                <p
                  data-testid="demo-focus-readout"
                  className="font-hud text-5xl sm:text-[64px] font-black leading-none tracking-[0.04em] tabular-nums text-[var(--ink-primary)]"
                >
                  {focusMm}:{focusSs}
                </p>
                <span
                  data-testid="demo-focus-status"
                  className={`font-mono text-xs font-bold uppercase tracking-[0.16em] ${
                    focusRunning ? 'text-[#EA580C] dark:text-[#FF4D00]' : 'text-[#1456C6] dark:text-[#00F0FF]'
                  }`}
                >
                  {focusRunning ? 'OVERDRIVE' : 'STANDBY'}
                </span>
              </div>

              {/* Slanted 15M / 25M / 45M Switches */}
              <div
                className={`flex flex-wrap items-center gap-2.5 px-1 transition-opacity duration-300 ${
                  focusRunning ? 'opacity-50' : 'opacity-100'
                }`}
              >
                {([15, 25, 45] as const).map((min) => (
                  <button
                    key={min}
                    type="button"
                    data-testid={`demo-focus-preset-${min}`}
                    aria-pressed={focusPresetMin === min}
                    onClick={() => {
                      setFocusPresetMin(min);
                      setFocusRemainingSec(min * 60);
                      setFocusRunning(false);
                      playInterfaceSound('toggle');
                    }}
                    className={`vossan-slant-btn min-h-[40px] px-4 text-xs font-mono font-bold uppercase tracking-[0.12em] ${
                      focusPresetMin === min ? 'vossan-slant-btn-active' : ''
                    }`}
                  >
                    <span className="vossan-slant-inner">{min}M</span>
                  </button>
                ))}
              </div>

              {/* Physical ENGAGE REACTOR + RESET Triggers */}
              <div className="flex flex-wrap items-center gap-3 pt-1 px-1">
                <button
                  type="button"
                  data-testid="demo-focus-toggle"
                  onClick={(e) => {
                    const next = !focusRunning;
                    setFocusRunning(next);
                    playInterfaceSound(next ? 'focusStart' : 'toggle');
                    const rect = e.currentTarget.getBoundingClientRect();
                    emitObsidianPulse(rect.left + rect.width / 2, rect.top + rect.height / 2);
                    trackMarketingEvent('demo_tab_interacted');
                  }}
                  className="vossan-slant-btn vossan-slant-btn-primary min-h-[46px] px-6 text-xs font-mono font-bold uppercase tracking-[0.14em]"
                >
                  <span className="vossan-slant-inner">
                    {focusRunning ? (
                      <>
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        <span>PAUSE REACTOR</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>ENGAGE REACTOR</span>
                      </>
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="demo-focus-reset"
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusRemainingSec(focusPresetMin * 60);
                    playInterfaceSound('toggle');
                  }}
                  className="vossan-slant-btn min-h-[46px] px-4 text-xs font-mono font-bold uppercase tracking-[0.12em]"
                >
                  <span className="vossan-slant-inner">
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>RESET</span>
                  </span>
                </button>
              </div>
            </div>

            {/* Right: Articulated Mechanical Mecha Core (Armor Petals Open on ENGAGE REACTOR) */}
            <div className="lg:col-span-6 flex items-center justify-center">
              <ArticulatedMechaCore
                engaged={focusRunning}
                energyRatio={focusEnergyRatio}
                accentColor={isDark ? '#00F0FF' : '#1456C6'}
                secondaryColor={isDark ? '#FF4D00' : '#EA580C'}
                topCode="CHRONO-02"
                primaryReadout={`${focusMm}:${focusSs}`}
                secondaryReadout={`${focusPresetMin}M BLOCK`}
                statusLabel={focusRunning ? 'REACTOR ENGAGED' : 'ARMOR LOCKED'}
                ariaLabel={`Focus chrono-reactor ${focusMm}:${focusSs}, ${focusRunning ? 'engaged' : 'standby'}`}
                className="w-full max-w-[280px] sm:max-w-[310px]"
              />
            </div>
          </div>
        )}

        {/* ==================== 03 · HABITS ==================== */}
        {activeTab === 'habits' && (
          <div key="stage-habits" className="vossan-shutter-enter grid gap-8 lg:grid-cols-12 items-start">
            {/* Left: Frameless Cadence Strips with Unified Physical Arming Latches */}
            <div className="lg:col-span-7 space-y-2">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]/75">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                  CADENCE PROTOCOL STRIPS (+20 XP)
                </span>
                <span className="font-mono text-[11px] font-bold text-[#047857] dark:text-[#0EE89A] tabular-nums">
                  {doneHabitsCount}/{habits.length} LOCKED
                </span>
              </div>

              <ul className="divide-y divide-[var(--border-subtle)]/65">
                {habits.map((h) => (
                  <li
                    key={h.id}
                    className="relative flex items-center justify-between gap-3 pl-3.5 py-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-0 top-1.5 bottom-1.5 w-[2.5px] ${
                        h.done ? 'bg-[#0EE89A]' : 'bg-[var(--border-strong)]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm sm:text-[15px] font-medium text-[var(--ink-primary)] truncate">
                        {h.name}
                      </p>
                      <div className="flex items-center gap-2.5 mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em]">
                        <span className="text-[var(--ink-muted)]">{h.schedule}</span>
                        <span
                          data-testid={`demo-habit-streak-${h.id}`}
                          className="inline-flex items-center gap-1 text-[#EA580C] dark:text-[#FF6B1A] font-bold tabular-nums"
                        >
                          <Flame className="w-3 h-3" aria-hidden="true" />
                          {h.streak}D
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`demo-habit-${h.id}`}
                      aria-pressed={h.done}
                      onClick={(e) => toggleHabit(h.id, e)}
                      className={`vossan-slant-btn min-h-[40px] sm:min-h-[34px] px-3.5 text-[10.5px] font-mono font-bold uppercase tracking-[0.12em] shrink-0 ${
                        h.done ? 'vossan-slant-btn-active' : ''
                      }`}
                      style={{ '--slant-accent': '#0EE89A' } as React.CSSProperties}
                    >
                      <span className="vossan-slant-inner">
                        {h.done ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#0EE89A]" aria-hidden="true" />
                            <span>LOCKED</span>
                          </>
                        ) : (
                          <span>{h.actionLabel}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right: Unboxed Compact 35-Day Cadence Matrix with 4-Corner Reticle TODAY Cell */}
            <div className="lg:col-span-5 lg:border-l lg:border-[var(--border-subtle)]/75 lg:pl-7 space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                  35-DAY CADENCE MATRIX
                </span>
                <span className="font-mono text-[11px] font-bold text-[#1456C6] dark:text-[#00F0FF] tabular-nums">
                  TODAY: {doneHabitsCount}/{habits.length}
                </span>
              </div>

              <div
                className="grid grid-cols-7 gap-2 max-w-[290px]"
                role="img"
                aria-label={`35-day cadence matrix, today intensity ${todayHeat} of 4`}
              >
                {DEMO_HEATMAP.map((baseVal, i) => {
                  const isToday = i === DEMO_HEATMAP.length - 1;
                  const val = isToday ? todayHeat : baseVal;
                  return (
                    <span
                      key={i}
                      data-testid={isToday ? 'demo-heatmap-today' : undefined}
                      data-heat={val}
                      className="relative aspect-square block"
                      style={{
                        backgroundColor:
                          val === 0
                            ? isDark
                              ? 'rgba(148, 163, 184, 0.14)'
                              : 'rgba(15, 23, 42, 0.08)'
                            : isToday
                              ? '#0EE89A'
                              : val >= 4
                                ? isDark
                                  ? '#00F0FF'
                                  : '#1456C6'
                                : isDark
                                  ? '#38BDF8'
                                  : '#3B82F6',
                        opacity: val === 0 ? 1 : 0.3 + val * 0.175,
                      }}
                    >
                      {/* 4-corner reticle framing live TODAY cell */}
                      {isToday && (
                        <>
                          <span aria-hidden="true" className="pointer-events-none absolute -top-1 -left-1 w-2 h-2 border-t-2 border-l-2 border-[#EA580C] dark:border-[#FF4D00]" />
                          <span aria-hidden="true" className="pointer-events-none absolute -top-1 -right-1 w-2 h-2 border-t-2 border-r-2 border-[#EA580C] dark:border-[#FF4D00]" />
                          <span aria-hidden="true" className="pointer-events-none absolute -bottom-1 -left-1 w-2 h-2 border-b-2 border-l-2 border-[#EA580C] dark:border-[#FF4D00]" />
                          <span aria-hidden="true" className="pointer-events-none absolute -bottom-1 -right-1 w-2 h-2 border-b-2 border-r-2 border-[#EA580C] dark:border-[#FF4D00]" />
                        </>
                      )}
                    </span>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)]/75 flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.12em]">
                <span className="text-[var(--ink-secondary)]">LIVE TODAY CELL</span>
                <span className="text-[#047857] dark:text-[#0EE89A] font-bold">
                  HEAT LVL {todayHeat}/4
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Launch Footer */}
      <div
        className={`px-4 sm:px-6 py-4 border-t border-[var(--border-subtle)]/75 flex flex-wrap items-center justify-between gap-4 transition-opacity duration-300 ${
          focusPeripheralDim ? 'opacity-50' : 'opacity-100'
        }`}
      >
        <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
          100% LOCAL INDEXEDDB · NO ACCOUNT REQUIRED · DATA STAYS ON YOUR DEVICE
        </p>

        <button
          type="button"
          data-testid="demo-enter-workspace"
          onClick={onLaunch}
          className="vossan-chamfer-btn vossan-chamfer-primary min-h-[44px]"
        >
          <span className="vossan-chamfer-face px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.14em]">
            <span>ENTER FULL WORKSPACE</span>
            <ArrowRight className="w-4 h-4 text-[#00F0FF]" aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>
  );
};

export default WelcomeLiveDemo;
