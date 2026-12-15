import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { motion } from 'motion/react';
import { emitMechaVfx, MechaVfxLayer } from '../design-system/MechaVfxLayer';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { trackMarketingEvent } from './analytics';
import { DEMO_HEATMAP } from './demoData';
import { KineticNumber, ObsidianArmor, PlasmaConduit, RpgTrailingXpBar } from './ObsidianCyberKit';
import './WelcomeLiveDemo.css';

type CockpitModule = 'planner' | 'focus' | 'habits';
type PhaseFilter = 'ALL' | 'AM' | 'PM' | 'EV';

interface PlannerMission {
  id: string;
  time: string;
  hourDecimal: number;
  phase: 'AM' | 'PM' | 'EV';
  title: string;
  durationMin: number;
  priority: 'high' | 'core' | 'ritual';
  done: boolean;
}

interface CockpitHabit {
  id: string;
  name: string;
  code: string;
  schedule: string;
  streak: number;
  kind: 'binary' | 'quant';
  current: number;
  target: number;
  unit?: string;
}

const INITIAL_MISSIONS: readonly PlannerMission[] = [
  {
    id: 'm1',
    time: '09:00',
    hourDecimal: 9.0,
    phase: 'AM',
    title: 'Draft Q1 systems architecture RFC',
    durationMin: 45,
    priority: 'high',
    done: false,
  },
  {
    id: 'm2',
    time: '11:30',
    hourDecimal: 11.5,
    phase: 'AM',
    title: 'Audit local IndexedDB encryption flow',
    durationMin: 25,
    priority: 'core',
    done: true,
  },
  {
    id: 'm3',
    time: '16:00',
    hourDecimal: 16.0,
    phase: 'PM',
    title: 'Ship responsive telemetry cockpit build',
    durationMin: 25,
    priority: 'high',
    done: false,
  },
  {
    id: 'm4',
    time: '19:30',
    hourDecimal: 19.5,
    phase: 'EV',
    title: 'Lock evening shutdown & review streak',
    durationMin: 15,
    priority: 'ritual',
    done: false,
  },
];

const INITIAL_HABITS: readonly CockpitHabit[] = [
  {
    id: 'h-hydrate',
    name: 'Hydrate 3L',
    code: 'BIO-01',
    schedule: 'ALL DAY',
    streak: 14,
    kind: 'quant',
    current: 2,
    target: 3,
    unit: 'L',
  },
  {
    id: 'h-stretch',
    name: 'Morning mobility stretch',
    code: 'KIN-02',
    schedule: '06:50',
    streak: 21,
    kind: 'binary',
    current: 1,
    target: 1,
  },
  {
    id: 'h-read',
    name: 'Deep technical reading',
    code: 'COG-03',
    schedule: '07:25',
    streak: 9,
    kind: 'binary',
    current: 1,
    target: 1,
  },
  {
    id: 'h-run',
    name: 'Evening 5K tempo run',
    code: 'END-04',
    schedule: '18:30',
    streak: 5,
    kind: 'binary',
    current: 0,
    target: 1,
  },
  {
    id: 'h-journal',
    name: 'Night debrief log',
    code: 'LOG-05',
    schedule: '21:15',
    streak: 7,
    kind: 'binary',
    current: 0,
    target: 1,
  },
];

const MODULE_TABS: ReadonlyArray<{ id: CockpitModule; num: string; label: string }> = [
  { id: 'planner', num: '01', label: 'PLANNER' },
  { id: 'focus', num: '02', label: 'FOCUS' },
  { id: 'habits', num: '03', label: 'HABITS' },
];

// 60 calibrated ticks for Focus Chrono-Reactor (center 160, 160)
const REACTOR_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 114 : isMajor ? 119 : 123;
  const r2 = 130;
  return {
    i,
    isCardinal,
    isMajor,
    x1: +(160 + Math.cos(rad) * r1).toFixed(2),
    y1: +(160 + Math.sin(rad) * r1).toFixed(2),
    x2: +(160 + Math.cos(rad) * r2).toFixed(2),
    y2: +(160 + Math.sin(rad) * r2).toFixed(2),
  };
});

const RULER_START = 6;
const RULER_END = 23;
const NOW_HOUR = 14.25; // 14:15 — guaranteed clear of 09:00, 11:30, 16:00, 19:30

function hourToX(hour: number): number {
  const clamped = Math.max(RULER_START, Math.min(RULER_END, hour));
  const ratio = (clamped - RULER_START) / (RULER_END - RULER_START);
  return +(28 + ratio * 624).toFixed(2);
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getEventCoords(e: React.MouseEvent<HTMLElement>): { x: number; y: number } {
  if (e.clientX > 0 || e.clientY > 0) {
    return { x: e.clientX, y: e.clientY };
  }
  const rect = e.currentTarget.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export interface WelcomeLiveDemoProps {
  onLaunch: () => void;
}

const WelcomeLiveDemo: React.FC<WelcomeLiveDemoProps> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const tabRefs = useRef<Record<CockpitModule, HTMLButtonElement | null>>({
    planner: null,
    focus: null,
    habits: null,
  });

  const [activeModule, setActiveModule] = useState<CockpitModule>('planner');
  const [wipeKey, setWipeKey] = useState(0);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [xpDelta, setXpDelta] = useState(0);

  // Planner state
  const [missions, setMissions] = useState<PlannerMission[]>(() => INITIAL_MISSIONS.map((m) => ({ ...m })));
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('ALL');
  const [newMissionTitle, setNewMissionTitle] = useState('');

  // Focus state
  const [lockedObjective, setLockedObjective] = useState<string>(INITIAL_MISSIONS[0].title);
  const [focusPresetMin, setFocusPresetMin] = useState<15 | 25 | 45>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState<number>(25 * 60);
  const [focusEngaged, setFocusEngaged] = useState<boolean>(false);

  // Habits state
  const [habits, setHabits] = useState<CockpitHabit[]>(() => INITIAL_HABITS.map((h) => ({ ...h })));

  // Live Focus Countdown
  useEffect(() => {
    if (!focusEngaged) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setFocusRemainingSec((prev) => {
        if (prev <= 1) {
          setFocusEngaged(false);
          setXpDelta((x) => x + 25);
          if (sfxEnabled) playInterfaceSound('focusComplete', true);
          return focusPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusEngaged, focusPresetMin, sfxEnabled]);

  const baseXp = 1280;
  const totalXp = Math.max(1200, baseXp + xpDelta);
  const xpPct = Math.max(8, Math.min(100, Math.round(((totalXp - 1000) / 500) * 100)));

  const completedHabitsCount = useMemo(
    () => habits.filter((h) => h.current >= h.target).length,
    [habits],
  );
  const todayHeatLevel = Math.min(4, Math.max(1, completedHabitsCount - 1));

  const phaseCounts = useMemo(() => {
    const counts = { AM: 0, PM: 0, EV: 0 };
    for (const m of missions) counts[m.phase] += 1;
    return counts;
  }, [missions]);

  const visibleMissions = useMemo(
    () => (phaseFilter === 'ALL' ? missions : missions.filter((m) => m.phase === phaseFilter)),
    [missions, phaseFilter],
  );

  const switchModule = (next: CockpitModule, focusTab = false) => {
    if (next !== activeModule) {
      setActiveModule(next);
      setWipeKey((k) => k + 1);
      if (sfxEnabled) playInterfaceSound('navigate', true);
      trackMarketingEvent('demo_tab_interacted');
    }
    if (focusTab) tabRefs.current[next]?.focus();
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      switchModule(MODULE_TABS[(idx + 1) % MODULE_TABS.length].id, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      switchModule(MODULE_TABS[(idx - 1 + MODULE_TABS.length) % MODULE_TABS.length].id, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      switchModule(MODULE_TABS[0].id, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      switchModule(MODULE_TABS[MODULE_TABS.length - 1].id, true);
    }
  };

  const handleToggleMission = (mission: PlannerMission, e: React.MouseEvent<HTMLButtonElement>) => {
    const nextDone = !mission.done;
    setMissions((prev) => prev.map((m) => (m.id === mission.id ? { ...m, done: nextDone } : m)));
    if (nextDone) {
      const { x, y } = getEventCoords(e);
      setXpDelta((prev) => prev + 15);
      emitMechaVfx({ x, y, color: '#00F0FF', xpLabel: '+15 XP' });
      if (sfxEnabled) playInterfaceSound('complete', true);
    } else {
      setXpDelta((prev) => prev - 15);
      if (sfxEnabled) playInterfaceSound('toggle', true);
    }
  };

  const handleDeployMission = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMissionTitle.trim();
    if (!trimmed) return;
    const slotHour = 17.5;
    const newItem: PlannerMission = {
      id: `m-${Date.now()}`,
      time: '17:30',
      hourDecimal: slotHour,
      phase: 'PM',
      title: trimmed,
      durationMin: 25,
      priority: 'core',
      done: false,
    };
    setMissions((prev) => [...prev, newItem].sort((a, b) => a.hourDecimal - b.hourDecimal));
    setNewMissionTitle('');
    setPhaseFilter('ALL');
    if (sfxEnabled) playInterfaceSound('confirm', true);
  };

  const handleHandoffFocus = (mission: PlannerMission) => {
    setLockedObjective(mission.title);
    setFocusEngaged(false);
    const preset: 15 | 25 | 45 =
      mission.durationMin <= 15 ? 15 : mission.durationMin >= 40 ? 45 : 25;
    setFocusPresetMin(preset);
    setFocusRemainingSec(preset * 60);
    switchModule('focus');
  };

  const handleSelectFocusPreset = (min: 15 | 25 | 45) => {
    setFocusPresetMin(min);
    setFocusRemainingSec(min * 60);
    setFocusEngaged(false);
    if (sfxEnabled) playInterfaceSound('toggle', true);
  };

  const handleToggleReactor = () => {
    const next = !focusEngaged;
    setFocusEngaged(next);
    if (sfxEnabled) playInterfaceSound(next ? 'focusStart' : 'toggle', true);
  };

  const handleArmHabit = (habit: CockpitHabit, e: React.MouseEvent<HTMLButtonElement>) => {
    const wasLocked = habit.current >= habit.target;
    if (habit.kind === 'quant') {
      const nextCurrent = wasLocked ? Math.max(0, habit.target - 1) : habit.current + 1;
      const nowLocked = nextCurrent >= habit.target;
      setHabits((prev) => prev.map((h) => (h.id === habit.id ? { ...h, current: nextCurrent } : h)));
      if (!wasLocked && nowLocked) {
        const { x, y } = getEventCoords(e);
        setXpDelta((prev) => prev + 20);
        emitMechaVfx({ x, y, color: '#10B981', xpLabel: '+20 XP' });
        if (sfxEnabled) playInterfaceSound('xp', true);
      } else if (wasLocked && !nowLocked) {
        setXpDelta((prev) => prev - 20);
        if (sfxEnabled) playInterfaceSound('toggle', true);
      } else if (sfxEnabled) {
        playInterfaceSound('confirm', true);
      }
      return;
    }

    const nextCurrent = wasLocked ? 0 : 1;
    setHabits((prev) => prev.map((h) => (h.id === habit.id ? { ...h, current: nextCurrent } : h)));
    if (!wasLocked) {
      const { x, y } = getEventCoords(e);
      setXpDelta((prev) => prev + 20);
      emitMechaVfx({ x, y, color: '#10B981', xpLabel: '+20 XP' });
      if (sfxEnabled) playInterfaceSound('xp', true);
    } else {
      setXpDelta((prev) => prev - 20);
      if (sfxEnabled) playInterfaceSound('toggle', true);
    }
  };

  const handleResetDemo = () => {
    setMissions(INITIAL_MISSIONS.map((m) => ({ ...m })));
    setHabits(INITIAL_HABITS.map((h) => ({ ...h })));
    setPhaseFilter('ALL');
    setNewMissionTitle('');
    setLockedObjective(INITIAL_MISSIONS[0].title);
    setFocusPresetMin(25);
    setFocusRemainingSec(25 * 60);
    setFocusEngaged(false);
    setXpDelta(0);
    if (sfxEnabled) playInterfaceSound('toggle', true);
  };

  const focusProgressRatio = Math.max(0, Math.min(1, focusRemainingSec / (focusPresetMin * 60)));
  const focusArcCircumference = 2 * Math.PI * 102;
  const focusArcOffset = +(focusArcCircumference * (1 - focusProgressRatio)).toFixed(2);
  const isOverdrive = activeModule === 'focus' && focusEngaged;

  return (
    <div
      data-testid="welcome-live-demo"
      data-overdrive={isOverdrive ? 'true' : 'false'}
      className="vld-cockpit relative"
    >
      {/* Unified Cyber-Mecha Impact Engine mounted inside lazy Cockpit */}
      <MechaVfxLayer suppressAmbient />

      {/* ONE Outer Cut-Obsidian Armor Frame (Zero Box-Inside-Box Cages) */}
      <ObsidianArmor chamferPx={20} data-testid="demo-obsidian-armor">
        <div className="relative z-10 flex flex-col">
          {/* Top Pinned Cyber Visor Strip */}
          <div className="vld-peripheral flex flex-wrap items-center justify-between gap-4 px-4 sm:px-7 py-3.5 border-b border-[var(--border-subtle)]/80 bg-[#F4F7FB] dark:bg-[#050811]/95">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="inline-flex items-center gap-2 px-3 py-1 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.16em] bg-[#070A12] text-[#E8F6FF] dark:bg-[#E8F6FF] dark:text-[#03050A] shrink-0"
                style={{ transform: 'skewX(-12deg)' }}
              >
                <span style={{ transform: 'skewX(12deg)' }} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-1.5 w-1.5 bg-[#FF4D00]" />
                  VOSSAN // LIVE OS
                </span>
              </span>
              <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)] truncate">
                INTERACTIVE SANDBOX · 0 NETWORK CALLS
              </span>
            </div>

            {/* XP Core Target + Streak + SFX + Reset */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 flex-1 sm:flex-initial justify-end">
              <div className="flex items-center gap-2.5 min-w-[175px] sm:min-w-[220px]">
                <span className="font-mono text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#070A12] dark:text-[#00F0FF] shrink-0">
                  LV 12
                </span>
                <div className="flex-1 min-w-[90px]">
                  <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[var(--ink-secondary)] mb-1">
                    <span>XP CORE</span>
                    <KineticNumber value={totalXp} suffix=" XP" className="text-[var(--ink-primary)]" />
                  </div>
                  <RpgTrailingXpBar pct={xpPct} />
                </div>
              </div>

              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#EA580C] dark:text-[#FF4D00]">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                <span>21D</span>
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="demo-sfx-toggle"
                  aria-pressed={sfxEnabled}
                  onClick={() => {
                    const next = !sfxEnabled;
                    setSfxEnabled(next);
                    if (next) playInterfaceSound('confirm', true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[#1456C6] dark:hover:border-[#00F0FF] cursor-pointer"
                >
                  {sfxEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#1456C6] dark:text-[#00F0FF]" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>SFX {sfxEnabled ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  data-testid="demo-reset-btn"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[34px] px-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[#EA580C] dark:hover:border-[#FF4D00] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">RESET</span>
                </button>
              </div>
            </div>
          </div>

          {/* Slanted Armor Module Switcher (01 PLANNER / 02 FOCUS / 03 HABITS) */}
          <div className="vld-peripheral px-4 sm:px-7 pt-5 pb-4 border-b border-[var(--border-subtle)]/65 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Vossan Live OS modules"
              className="grid grid-cols-3 gap-2.5 sm:gap-3 w-full sm:w-auto sm:min-w-[420px]"
            >
              {MODULE_TABS.map((tab, idx) => {
                const selected = activeModule === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    id={`${baseId}-tab-${tab.id}`}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    data-testid={`demo-tab-${tab.id}`}
                    onClick={() => switchModule(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className="vld-tab px-3 sm:px-5 py-2 font-mono text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.14em] cursor-pointer"
                  >
                    {selected && (
                      <motion.span
                        layoutId="vossan-demo-tab-slab"
                        transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
                        aria-hidden="true"
                        className="absolute inset-0 bg-[#070A12] dark:bg-[#00F0FF]"
                      />
                    )}
                    <span className="vld-tab-inner">
                      <span className="opacity-70">{tab.num}</span>
                      <span>{tab.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="hidden lg:inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rotate-45 bg-[#10B981]" />
              CLICK MISSIONS OR LATCHES TO FIRE CYBER IMPACT VFX
            </span>
          </div>

          {/* Spacious Playable Stage Viewport with 180ms Diagonal Shutter Wipe */}
          <div className="relative overflow-hidden px-4 sm:px-7 py-6 sm:py-8 min-h-[450px]">
            {wipeKey > 0 && !reducedMotion && <span key={`wipe-${wipeKey}`} aria-hidden="true" className="vld-shutter-sweep" />}

            {/* ==================== STAGE 1: 01 PLANNER ==================== */}
            {activeModule === 'planner' && (
              <div
                key="stage-planner"
                id={`${baseId}-panel-planner`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-planner`}
                data-testid="demo-stage-planner"
                className="vld-stage-enter space-y-6"
              >
                {/* Precision 06:00-23:00 SVG Chrono-Ruler + Interactive Phase Load Bars */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#1456C6] dark:text-[#00F0FF]">
                        FLIGHT RUNWAY // 06:00 — 23:00
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#EA580C] dark:text-[#FF4D00] font-bold">
                        NOW 14:15
                      </span>
                    </div>

                    {/* Interactive AM / PM / EV Phase Load Bars */}
                    <div className="flex items-center gap-1.5" role="group" aria-label="Filter by day phase">
                      {(['ALL', 'AM', 'PM', 'EV'] as const).map((phase) => {
                        const active = phaseFilter === phase;
                        const count = phase === 'ALL' ? missions.length : phaseCounts[phase];
                        return (
                          <button
                            key={phase}
                            type="button"
                            onClick={() => {
                              setPhaseFilter(phase);
                              if (sfxEnabled) playInterfaceSound('toggle', true);
                            }}
                            className={`min-h-[34px] px-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#070A12] text-[#E8F6FF] border-[#070A12] dark:bg-[#00F0FF] dark:text-[#03050A] dark:border-[#00F0FF]'
                                : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            {phase} <span className="opacity-75">· {count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* SVG Chrono-Ruler */}
                  <div className="w-full overflow-x-auto pb-1">
                    <svg
                      viewBox="0 0 680 68"
                      className="w-full h-[64px] sm:h-[68px]"
                      role="img"
                      aria-label="Daily flight runway timeline from 06:00 to 23:00 with NOW marker at 14:15"
                    >
                      {/* Base Horizon Rail */}
                      <line x1="28" y1="36" x2="652" y2="36" stroke="var(--border-strong)" strokeWidth="1.2" />

                      {/* Hourly Graduation Ticks */}
                      {Array.from({ length: RULER_END - RULER_START + 1 }, (_, idx) => {
                        const hour = RULER_START + idx;
                        const x = hourToX(hour);
                        const major = hour % 3 === 0 || hour === 23;
                        return (
                          <g key={hour}>
                            <line
                              x1={x}
                              y1={major ? 26 : 31}
                              x2={x}
                              y2={major ? 44 : 40}
                              stroke="var(--ink-muted)"
                              strokeOpacity={major ? 0.72 : 0.35}
                              strokeWidth={major ? 1.25 : 0.8}
                            />
                            {major && (
                              <text
                                x={x}
                                y="58"
                                textAnchor="middle"
                                fill="var(--ink-muted)"
                                fontSize="10.5"
                                fontFamily="var(--font-mono)"
                                fontWeight="700"
                              >
                                {String(hour).padStart(2, '0')}:00
                              </text>
                            )}
                          </g>
                        );
                      })}

                      {/* Luminous Diamond Task Coordinate Pips */}
                      {missions.map((m) => {
                        const x = hourToX(m.hourDecimal);
                        const fill = m.done
                          ? '#10B981'
                          : m.priority === 'high'
                            ? '#FF4D00'
                            : 'var(--accent-primary)';
                        return (
                          <g key={m.id} transform={`translate(${x}, 36)`}>
                            <polygon
                              points="0,-7 7,0 0,7 -7,0"
                              fill={fill}
                              stroke="var(--surface-canvas)"
                              strokeWidth="1.5"
                            />
                          </g>
                        );
                      })}

                      {/* Razor Signal-Orange NOW Needle (14:15 — guaranteed clear of pips) */}
                      <g transform={`translate(${hourToX(NOW_HOUR)}, 0)`}>
                        <line x1="0" y1="14" x2="0" y2="48" stroke="#FF4D00" strokeWidth="2" />
                        <polygon points="0,8 5,15 -5,15" fill="#FF4D00" />
                        <text
                          x="0"
                          y="6"
                          textAnchor="middle"
                          fill="#FF4D00"
                          fontSize="10"
                          fontFamily="var(--font-mono)"
                          fontWeight="800"
                        >
                          NOW
                        </text>
                      </g>
                    </svg>
                  </div>
                </div>

                {/* Sunken Obsidian 1-Line + DEPLOY Command Slot */}
                <form onSubmit={handleDeployMission} className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-extrabold text-[#1456C6] dark:text-[#00F0FF]"
                    >
                      +
                    </span>
                    <input
                      type="text"
                      value={newMissionTitle}
                      onChange={(e) => setNewMissionTitle(e.target.value)}
                      placeholder="DEPLOY NEW MISSION ONTO RUNWAY (e.g. Ship v2 benchmarks)..."
                      aria-label="Deploy new mission onto runway"
                      data-testid="demo-deploy-input"
                      className="w-full min-h-[44px] pl-8 pr-3 bg-[#EBF0F7] dark:bg-[#03050A] border border-[var(--border-strong)]/70 focus:border-[#1456C6] dark:focus:border-[#00F0FF] focus:outline-none font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="demo-deploy-btn"
                    className="vld-arm-latch inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 bg-[#070A12] text-[#E8F6FF] dark:bg-[#0F172A] dark:text-[#00F0FF] border border-[#070A12] dark:border-[#00F0FF]/60 font-mono text-xs font-extrabold uppercase tracking-[0.14em] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>DEPLOY</span>
                  </button>
                </form>

                {/* Chrono-Spine Mission Strips (Dead-Center Vertical Spine + Laser Hover Brackets) */}
                <div className="relative pl-6 sm:pl-8">
                  {/* Dead-center vertical chrono spine */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[11px] sm:left-[15px] top-3 bottom-3 w-[1px] bg-[var(--border-strong)]/75"
                  />

                  <ul className="space-y-2.5" aria-label="Scheduled missions">
                    {visibleMissions.map((m) => {
                      const bladeColor = m.done
                        ? '#10B981'
                        : m.priority === 'high'
                          ? '#FF4D00'
                          : m.priority === 'core'
                            ? '#00F0FF'
                            : '#94A3B8';
                      return (
                        <li
                          key={m.id}
                          data-testid={`demo-mission-${m.id}`}
                          className="vld-mission-row relative flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3"
                        >
                          {/* Dead-center spine diamond node */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -left-[18px] sm:-left-[22px] top-1/2 -translate-y-1/2 h-2.5 w-2.5 rotate-45 border border-[var(--surface-canvas)]"
                            style={{ backgroundColor: bladeColor }}
                          />
                          {/* Left plasma priority blade */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-0 top-1.5 bottom-1.5 w-[3px]"
                            style={{ backgroundColor: bladeColor }}
                          />
                          {/* 4-Corner Laser Lock-On Hover Brackets */}
                          <span aria-hidden="true" className="vld-lock-bracket tl" />
                          <span aria-hidden="true" className="vld-lock-bracket tr" />
                          <span aria-hidden="true" className="vld-lock-bracket bl" />
                          <span aria-hidden="true" className="vld-lock-bracket br" />

                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={m.done}
                              aria-label={`Mark ${m.title} ${m.done ? 'incomplete' : 'complete'}`}
                              data-testid={`demo-mission-toggle-${m.id}`}
                              onClick={(e) => handleToggleMission(m, e)}
                              className={`vld-arm-latch shrink-0 w-10 h-10 flex items-center justify-center border cursor-pointer ${
                                m.done
                                  ? 'bg-[#047857] dark:bg-[#10B981] border-[#047857] dark:border-[#10B981] text-white dark:text-[#03050A]'
                                  : 'bg-transparent border-[var(--border-strong)] text-transparent hover:border-[#1456C6] dark:hover:border-[#00F0FF]'
                              }`}
                            >
                              <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                                <span className="text-[var(--ink-primary)]">{m.time}</span>
                                <span>·</span>
                                <span>{m.durationMin}M</span>
                                <span>·</span>
                                <span style={{ color: bladeColor === '#00F0FF' ? 'var(--accent-primary)' : bladeColor }}>
                                  {m.done ? 'CLEARED +15 XP' : m.priority.toUpperCase()}
                                </span>
                              </div>
                              <p
                                className={`mt-0.5 text-sm sm:text-[15px] font-semibold truncate ${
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
                            onClick={() => handleHandoffFocus(m)}
                            className="vld-arm-latch shrink-0 inline-flex items-center gap-1.5 px-3.5 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.14em] border border-[#070A12]/25 dark:border-[#00F0FF]/45 bg-white dark:bg-[#0B1324] text-[#070A12] dark:text-[#00F0FF] hover:bg-[#070A12] hover:text-[#E8F6FF] dark:hover:bg-[#00F0FF] dark:hover:text-[#03050A] cursor-pointer"
                          >
                            <span>FOCUS</span>
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}

            {/* ==================== STAGE 2: 02 FOCUS ==================== */}
            {activeModule === 'focus' && (
              <div
                key="stage-focus"
                id={`${baseId}-panel-focus`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-focus`}
                data-testid="demo-stage-focus"
                className="vld-stage-enter grid lg:grid-cols-12 gap-8 items-center"
              >
                {/* Left: Massive Condensed Countdown + Locked Objective + Slanted Presets + Ignition CTA */}
                <div className="lg:col-span-6 space-y-5">
                  <div
                    className="inline-flex items-center gap-2.5 px-3.5 py-1.5 bg-[#070A12] text-[#E8F6FF] dark:bg-[#0F172A] border-l-[3px] border-[#FF4D00]"
                    style={{ transform: 'skewX(-10deg)' }}
                  >
                    <div style={{ transform: 'skewX(10deg)' }} className="min-w-0">
                      <span className="block font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-[#00F0FF]">
                        LOCKED OBJECTIVE
                      </span>
                      <span
                        data-testid="demo-focus-objective"
                        className="block font-display text-sm font-bold text-white truncate max-w-[260px] sm:max-w-[340px]"
                      >
                        {lockedObjective}
                      </span>
                    </div>
                  </div>

                  <div>
                    <p
                      data-testid="demo-focus-clock"
                      className="font-hud text-[3.75rem] sm:text-[4.25rem] font-extrabold leading-none tracking-[0.04em] tabular-nums text-[#070A12] dark:text-[#E8F6FF]"
                    >
                      {formatClock(focusRemainingSec)}
                    </p>
                    <p className="mt-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
                      {focusEngaged ? (
                        <span className="text-[#047857] dark:text-[#10B981]">
                          OVERDRIVE ENGAGED · PERIPHERAL CHROME DIMMED
                        </span>
                      ) : (
                        'REACTOR ARMED · SELECT BLOCK OR ENGAGE'
                      )}
                    </p>
                  </div>

                  {/* 15M / 25M / 45M Slanted Armor Switches */}
                  <div className="vld-peripheral flex items-center gap-2.5" role="group" aria-label="Focus duration presets">
                    {([15, 25, 45] as const).map((min) => {
                      const active = focusPresetMin === min;
                      return (
                        <button
                          key={min}
                          type="button"
                          onClick={() => handleSelectFocusPreset(min)}
                          className={`min-h-[42px] px-4 font-mono text-xs font-extrabold uppercase tracking-[0.14em] border cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#070A12] text-[#E8F6FF] border-[#070A12] dark:bg-[#00F0FF] dark:text-[#03050A] dark:border-[#00F0FF]'
                              : 'border-[var(--border-strong)]/65 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                          }`}
                          style={{ transform: 'skewX(-10deg)' }}
                        >
                          <span className="block" style={{ transform: 'skewX(10deg)' }}>
                            {min}M
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* ONE Physical ENGAGE REACTOR Ignition CTA */}
                  <div className="pt-1 flex items-center gap-3">
                    <button
                      type="button"
                      data-testid="demo-focus-engage"
                      onClick={handleToggleReactor}
                      className={`vld-arm-latch inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 font-mono text-xs sm:text-sm font-extrabold uppercase tracking-[0.16em] cursor-pointer ${
                        focusEngaged
                          ? 'bg-[#047857] dark:bg-[#10B981] text-white dark:text-[#03050A] border border-[#10B981]'
                          : 'bg-[#070A12] dark:bg-[#00F0FF] text-[#E8F6FF] dark:text-[#03050A] border border-[#00F0FF]'
                      }`}
                      style={{
                        clipPath:
                          'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
                      }}
                    >
                      {focusEngaged ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                          <span>DISENGAGE REACTOR</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                          <span>ENGAGE REACTOR</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Right: Museum-Grade Multi-Layered Obsidian Chrono-Reactor (+ PlasmaConduit on Overdrive) */}
                <div className="lg:col-span-6 flex items-center justify-center">
                  <PlasmaConduit
                    active={focusEngaged}
                    tone={focusEngaged ? 'emerald' : 'cyan'}
                    chamferPx={24}
                    className="w-full max-w-[330px]"
                    bodyClassName="bg-[#050811] dark:bg-[#050811] p-4"
                  >
                    <div
                      data-testid="demo-focus-reactor"
                      data-engaged={focusEngaged ? 'true' : 'false'}
                      className="vld-reactor relative aspect-square w-full flex items-center justify-center"
                    >
                      <svg
                        viewBox="0 0 320 320"
                        className="w-full h-full"
                        role="img"
                        aria-label="Obsidian overdrive chrono-reactor dial"
                      >
                        <defs>
                          <radialGradient id="vldReactorChamber" cx="50%" cy="35%" r="65%">
                            <stop offset="0%" stopColor="#16243E" />
                            <stop offset="60%" stopColor="#070B14" />
                            <stop offset="100%" stopColor="#020408" />
                          </radialGradient>
                        </defs>

                        {/* Beveled Octagonal Obsidian Housing */}
                        <polygon
                          points="106,18 214,18 302,106 302,214 214,302 106,302 18,214 18,106"
                          fill="#080C16"
                          stroke={focusEngaged ? '#10B981' : '#00F0FF'}
                          strokeOpacity={focusEngaged ? '0.85' : '0.42'}
                          strokeWidth="1.8"
                        />

                        {/* 60 Calibrated Ticks + Clean Non-Overlapping 00 / 15 / 30 / 45 Stamps */}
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
                                  ? focusEngaged
                                    ? '#10B981'
                                    : '#FF4D00'
                                  : t.isMajor
                                    ? '#00F0FF'
                                    : 'rgba(148,163,184,0.38)'
                              }
                              strokeWidth={t.isCardinal ? '2.4' : t.isMajor ? '1.3' : '0.85'}
                            />
                          ))}
                          <text x="160" y="13" textAnchor="middle" fill={focusEngaged ? '#10B981' : '#FF4D00'} fontSize="10" fontFamily="var(--font-mono)" fontWeight="800">00</text>
                          <text x="309" y="164" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="var(--font-mono)" fontWeight="700">15</text>
                          <text x="160" y="315" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="var(--font-mono)" fontWeight="700">30</text>
                          <text x="11" y="164" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="var(--font-mono)" fontWeight="700">45</text>
                        </g>

                        {/* Dual Counter-Rotating Vernier Rings */}
                        <g className="vld-ring-cw">
                          <circle
                            cx="160"
                            cy="160"
                            r="112"
                            fill="none"
                            stroke={focusEngaged ? '#10B981' : '#00F0FF'}
                            strokeOpacity="0.45"
                            strokeWidth="1.5"
                            strokeDasharray="36 20 8 20"
                          />
                        </g>
                        <g className="vld-ring-ccw">
                          <circle
                            cx="160"
                            cy="160"
                            r="92"
                            fill="none"
                            stroke="#E8F6FF"
                            strokeOpacity="0.28"
                            strokeWidth="1"
                            strokeDasharray="14 14"
                          />
                        </g>

                        {/* Deep Recessed Lens Chamber */}
                        <circle
                          cx="160"
                          cy="160"
                          r="102"
                          fill="url(#vldReactorChamber)"
                          stroke="rgba(148,163,184,0.22)"
                          strokeWidth="6"
                        />

                        {/* Luminous Energy Charge Arc */}
                        <circle
                          cx="160"
                          cy="160"
                          r="102"
                          fill="none"
                          stroke={focusEngaged ? '#10B981' : '#00F0FF'}
                          strokeWidth="6"
                          strokeDasharray={focusArcCircumference}
                          strokeDashoffset={focusArcOffset}
                          transform="rotate(-90 160 160)"
                          style={{ transition: 'stroke-dashoffset 320ms linear, stroke 200ms ease' }}
                        />

                        {/* Center Reactor Readout */}
                        <text
                          x="160"
                          y="142"
                          textAnchor="middle"
                          fill="#94A3B8"
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fontWeight="700"
                          letterSpacing="0.2em"
                        >
                          {focusEngaged ? 'OVERDRIVE' : 'STANDBY'}
                        </text>
                        <text
                          x="160"
                          y="174"
                          textAnchor="middle"
                          fill={focusEngaged ? '#10B981' : '#E8F6FF'}
                          fontSize="28"
                          fontFamily="var(--font-hud)"
                          fontWeight="800"
                        >
                          {Math.round(focusProgressRatio * 100)}%
                        </text>
                        <text
                          x="160"
                          y="198"
                          textAnchor="middle"
                          fill="#00F0FF"
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fontWeight="700"
                          letterSpacing="0.14em"
                        >
                          +25 XP ON CLEAR
                        </text>
                      </svg>
                    </div>
                  </PlasmaConduit>
                </div>
              </div>
            )}

            {/* ==================== STAGE 3: 03 HABITS ==================== */}
            {activeModule === 'habits' && (
              <div
                key="stage-habits"
                id={`${baseId}-panel-habits`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-habits`}
                data-testid="demo-stage-habits"
                className="vld-stage-enter grid lg:grid-cols-12 gap-8 items-start"
              >
                {/* Left: Cadence Armor Strips with Physical Arming Latches */}
                <div className="lg:col-span-7 space-y-2.5">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]/70">
                    <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#047857] dark:text-[#10B981]">
                      CADENCE ARMOR DECK // {completedHabitsCount} OF {habits.length} LOCKED
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      +20 XP PER LOCK
                    </span>
                  </div>

                  <ul className="space-y-2" aria-label="Daily habits">
                    {habits.map((h) => {
                      const locked = h.current >= h.target;
                      const label =
                        h.kind === 'quant'
                          ? locked
                            ? 'LOCKED ✓'
                            : `+1 ${h.unit ?? ''}`
                          : locked
                            ? 'LOCKED ✓'
                            : 'ARM';
                      return (
                        <li
                          key={h.id}
                          data-testid={`demo-habit-${h.id}`}
                          className="vld-mission-row relative flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-0 top-1.5 bottom-1.5 w-[3px]"
                            style={{ backgroundColor: locked ? '#10B981' : '#00F0FF' }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                              <span>{h.code}</span>
                              <span>·</span>
                              <span>{h.schedule}</span>
                              <span>·</span>
                              <span className="text-[#EA580C] dark:text-[#FF4D00]">{h.streak}D STREAK</span>
                            </div>
                            <p className="mt-0.5 text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] truncate">
                              {h.name}
                              {h.kind === 'quant' && (
                                <span className="ml-2 font-mono text-xs text-[#1456C6] dark:text-[#00F0FF]">
                                  {h.current}/{h.target} {h.unit}
                                </span>
                              )}
                            </p>
                          </div>

                          <button
                            type="button"
                            data-testid={`demo-habit-arm-${h.id}`}
                            aria-pressed={locked}
                            onClick={(e) => handleArmHabit(h, e)}
                            className={`vld-arm-latch shrink-0 min-w-[104px] px-3.5 font-mono text-[11px] font-extrabold uppercase tracking-[0.14em] border cursor-pointer ${
                              locked
                                ? 'bg-[#047857] dark:bg-[#10B981] text-white dark:text-[#03050A] border-[#047857] dark:border-[#10B981]'
                                : 'bg-[#070A12] dark:bg-[#0F172A] text-[#E8F6FF] dark:text-[#00F0FF] border-[#070A12] dark:border-[#00F0FF]/55 hover:border-[#00F0FF]'
                            }`}
                          >
                            {label}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Right: Compact Unboxed 35-Day Cadence Telemetry Matrix */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]/70">
                    <span className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[var(--ink-primary)]">
                      35D TELEMETRY MATRIX
                    </span>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#047857] dark:text-[#10B981]">
                      TODAY LV {todayHeatLevel}/4
                    </span>
                  </div>

                  <div
                    data-testid="demo-cadence-matrix"
                    className="grid grid-cols-7 gap-2"
                    role="img"
                    aria-label={`35-day habit consistency matrix, today intensity level ${todayHeatLevel} of 4`}
                  >
                    {DEMO_HEATMAP.map((baseVal, idx) => {
                      const isToday = idx === DEMO_HEATMAP.length - 1;
                      const level = isToday ? todayHeatLevel : baseVal;
                      return (
                        <div
                          key={idx}
                          data-testid={isToday ? 'demo-matrix-today' : undefined}
                          data-level={level}
                          className={`vld-heat-cell vld-heat-${level}`}
                        >
                          {isToday && (
                            <>
                              <span aria-hidden="true" className="absolute -top-1 -left-1 w-2 h-2 border-t-2 border-l-2 border-[#FF4D00]" />
                              <span aria-hidden="true" className="absolute -top-1 -right-1 w-2 h-2 border-t-2 border-r-2 border-[#00F0FF]" />
                              <span aria-hidden="true" className="absolute -bottom-1 -left-1 w-2 h-2 border-b-2 border-l-2 border-[#00F0FF]" />
                              <span aria-hidden="true" className="absolute -bottom-1 -right-1 w-2 h-2 border-b-2 border-r-2 border-[#FF4D00]" />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    <span>RETICLE = TODAY (LIVE)</span>
                    <span className="inline-flex items-center gap-1">
                      <span>LOW</span>
                      <span className="inline-block w-2.5 h-2.5 vld-heat-1" />
                      <span className="inline-block w-2.5 h-2.5 vld-heat-2" />
                      <span className="inline-block w-2.5 h-2.5 vld-heat-3" />
                      <span className="inline-block w-2.5 h-2.5 vld-heat-4" />
                      <span>PEAK</span>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Clean Launch Footer */}
          <div className="vld-peripheral flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 sm:px-7 py-4 border-t border-[var(--border-subtle)]/80 bg-[#EBF0F7]/75 dark:bg-[#050811]/95">
            <div className="space-y-0.5">
              <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-primary)]">
                100% LOCAL-FIRST INDEXEDDB VAULT · NO ACCOUNT REQUIRED
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Sandbox state stays in memory. Launch the full workspace to persist your real missions, habits, and focus logs locally.
              </p>
            </div>
            <button
              type="button"
              data-testid="demo-enter-workspace"
              onClick={onLaunch}
              className="vld-arm-latch shrink-0 inline-flex items-center justify-center gap-2 min-h-[46px] px-6 bg-[#070A12] dark:bg-[#E8F6FF] text-[#E8F6FF] dark:text-[#03050A] font-mono text-xs font-extrabold uppercase tracking-[0.14em] cursor-pointer"
              style={{
                clipPath:
                  'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
              }}
            >
              <span>ENTER FULL WORKSPACE</span>
              <ArrowRight className="w-4 h-4 text-[#00F0FF] dark:text-[#FF4D00]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </ObsidianArmor>
    </div>
  );
};

export default WelcomeLiveDemo;
