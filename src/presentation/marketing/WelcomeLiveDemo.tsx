import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Flame, Pause, Play, Plus, Rocket, RotateCcw, Timer } from 'lucide-react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { emitMechaVfx, MechaVfxLayer } from '../design-system/MechaVfxLayer';
import { burst } from '../effects/ParticleBurst';
import { DEMO_FOCUS, DEMO_HABITS, DEMO_HEATMAP, type DemoHabitItem } from './demoData';

export type CockpitTabId = 'planner' | 'focus' | 'habits';

interface MissionItem {
  id: string;
  code: string;
  title: string;
  window: 'AM' | 'PM' | 'EV';
  durationMin: 25 | 50;
  time: string;
  done: boolean;
}

const COCKPIT_TABS: ReadonlyArray<{ id: CockpitTabId; code: string; label: string }> = [
  { id: 'planner', code: 'PLAN-01', label: 'Planner' },
  { id: 'focus', code: 'FOC-02', label: 'Focus' },
  { id: 'habits', code: 'HAB-03', label: 'Habits' },
];

const INITIAL_MISSIONS: readonly MissionItem[] = [
  {
    id: 'm1',
    code: 'OPS-01',
    title: 'Draft Q1 learning architecture',
    window: 'PM',
    durationMin: 25,
    time: '14:30',
    done: false,
  },
  {
    id: 'm2',
    code: 'OPS-02',
    title: 'Review local-first sync RFC',
    window: 'PM',
    durationMin: 50,
    time: '15:30',
    done: false,
  },
  {
    id: 'm3',
    code: 'OPS-03',
    title: 'Evening vault shutdown ritual',
    window: 'EV',
    durationMin: 25,
    time: '18:00',
    done: false,
  },
];

// Dynamic RPG Progression: starts at LV 12 · 68/100 XP (totalXp = 1168)
const BASE_TOTAL_XP = 1168;

function computeProgression(xpBonus: number) {
  const totalXp = BASE_TOTAL_XP + Math.max(0, xpBonus);
  const level = Math.floor(totalXp / 100) + 1;
  const xpInLevel = totalXp % 100;
  const rank =
    level >= 15 ? 'APEX' : level === 14 ? 'SENTINEL' : level === 13 ? 'VANGUARD' : 'WAYFINDER';
  return { totalXp, level, xpInLevel, rank };
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: +(cx + r * Math.cos(rad)).toFixed(2),
    y: +(cy + r * Math.sin(rad)).toFixed(2),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const safeSweep = Math.max(0.5, Math.min(359.5, endDeg - startDeg));
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, startDeg + safeSweep);
  const largeArc = safeSweep > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function regularOctagon(cx: number, cy: number, r: number, offsetDeg = 22.5): string {
  return Array.from({ length: 8 }, (_, i) => {
    const p = polarToCartesian(cx, cy, r, offsetDeg + i * 45);
    return `${p.x},${p.y}`;
  }).join(' ');
}

const F_CX = 192;
const F_CY = 192;
const FOCUS_OUTER_OCT = regularOctagon(F_CX, F_CY, 118, 22.5);
const FOCUS_TICKS = Array.from({ length: 60 }, (_, i) => {
  const deg = i * 6;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 121 : isMajor ? 126 : 130;
  const r2 = 135;
  const p1 = polarToCartesian(F_CX, F_CY, r1, deg);
  const p2 = polarToCartesian(F_CX, F_CY, r2, deg);
  return { i, isCardinal, isMajor, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
});

function useIsDarkTheme(): boolean {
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
  return isDark;
}

/* -------------------------------------------------------------------------- */
/* Flagship Reactive Overdrive Focus Reactor Instrument (3-Layer Unobstructed)*/
/* -------------------------------------------------------------------------- */
const FocusReactorInstrument: React.FC<{
  mm: string;
  ss: string;
  progress: number;
  running: boolean;
  missionCode: string;
  isDark: boolean;
  reducedMotion: boolean;
}> = ({ mm, ss, progress, running, missionCode, isDark, reducedMotion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(0);
  const rafRef = useRef(0);

  const primaryColor = running
    ? isDark
      ? '#0EE89A'
      : '#047857'
    : isDark
      ? '#2CF6FF'
      : '#0052CC';
  const signalColor = isDark ? '#FF6B1A' : '#D9480F';

  const drawReactorCanvas = useCallback(
    (phase: number, active: boolean, dark: boolean, primary: string, signal: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = canvas.clientWidth || 260;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const scale = size / 384;
      const cx = F_CX * scale;
      const cy = F_CY * scale;
      const chamberR = 101 * scale;
      const innerR = 81 * scale;
      const outerR = 97 * scale;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, chamberR, 0, Math.PI * 2);
      ctx.clip();

      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      // Annular overdrive energy field
      const grad = ctx.createRadialGradient(cx, cy, innerR * 0.85, cx, cy, chamberR);
      if (dark) {
        grad.addColorStop(0, 'rgba(14, 232, 154, 0)');
        grad.addColorStop(0.55, active ? 'rgba(14, 232, 154, 0.28)' : 'rgba(44, 246, 255, 0.14)');
        grad.addColorStop(0.92, active ? 'rgba(255, 107, 26, 0.22)' : 'rgba(44, 246, 255, 0.08)');
        grad.addColorStop(1, 'rgba(14, 232, 154, 0)');
      } else {
        grad.addColorStop(0, 'rgba(0, 82, 204, 0)');
        grad.addColorStop(0.6, active ? 'rgba(4, 120, 87, 0.22)' : 'rgba(0, 82, 204, 0.12)');
        grad.addColorStop(0.92, active ? 'rgba(217, 72, 15, 0.18)' : 'rgba(0, 82, 204, 0.08)');
        grad.addColorStop(1, 'rgba(0, 82, 204, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(cx - chamberR, cy - chamberR, chamberR * 2, chamberR * 2);

      // Overdrive plasma arcs
      const arcCount = active ? 4 : 3;
      for (let k = 0; k < arcCount; k += 1) {
        const startA = phase * (active ? 2.1 : 0.35) + (k * Math.PI * 2) / arcCount;
        const span = active ? 0.96 : 0.62;
        ctx.strokeStyle = k % 2 === 0 ? primary : signal;
        ctx.lineWidth = (active ? 3.2 : 2.1) * scale;
        ctx.globalAlpha = dark ? (active ? 0.96 : 0.78) : active ? 0.92 : 0.76;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR - (k % 2) * 4 * scale, startA, startA + span);
        ctx.stroke();

        // Jagged plasma filament
        ctx.strokeStyle = dark ? '#EEFDFF' : '#0B1220';
        ctx.lineWidth = 1.1 * scale;
        ctx.globalAlpha = dark ? (active ? 0.84 : 0.5) : active ? 0.7 : 0.45;
        ctx.beginPath();
        for (let s = 0; s <= 10; s += 1) {
          const u = s / 10;
          const a = startA + u * span;
          const jitter = Math.sin(u * Math.PI * 4 + phase * 8 + k * 1.7) * (active ? 3.4 : 1.6) * scale;
          const rr = (innerR + outerR) * 0.5 + jitter;
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Precision radial energy conduits
      const spokes = active ? 12 : 8;
      for (let i = 0; i < spokes; i += 1) {
        const a = -phase * 0.8 + (i * Math.PI * 2) / spokes;
        ctx.strokeStyle = i % 3 === 0 ? signal : primary;
        ctx.lineWidth = (active ? 1.6 : 1.1) * scale;
        ctx.globalAlpha = dark ? (active ? 0.82 : 0.52) : active ? 0.75 : 0.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (innerR + 1.5 * scale), cy + Math.sin(a) * (innerR + 1.5 * scale));
        ctx.lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
        ctx.stroke();
      }

      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    },
    [],
  );

  useEffect(() => {
    drawReactorCanvas(phaseRef.current, running, isDark, primaryColor, signalColor);
    if (!running || reducedMotion) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      return;
    }

    let last = performance.now();
    const tick = (now: number) => {
      rafRef.current = 0;
      if (document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      phaseRef.current += dt * 1.9;
      drawReactorCanvas(phaseRef.current, true, isDark, primaryColor, signalColor);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [drawReactorCanvas, isDark, primaryColor, reducedMotion, running, signalColor]);

  const sweepDeg = Math.max(12, Math.round(progress * 360));
  const arcD = describeArc(F_CX, F_CY, 90, 0, sweepDeg);

  return (
    <div
      className="relative mx-auto w-[264px] sm:w-[292px] aspect-square flex items-center justify-center shrink-0"
      data-testid="focus-reactor-instrument"
      data-reactor-state={running ? 'engaged' : 'standby'}
    >
      {/* Layer 0: Back SVG Machined Housing + Uniform Compass + Chamber Backing */}
      <svg viewBox="0 0 384 384" className="absolute inset-0 w-full h-full z-0" aria-hidden="true">
        <defs>
          <radialGradient id="focusChamberBg" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor={isDark ? '#111b2c' : '#e6eef8'} />
            <stop offset="100%" stopColor={isDark ? '#05080f' : '#d8e3f0'} />
          </radialGradient>
        </defs>
        <g>
          {FOCUS_TICKS.map((t) => (
            <line
              key={t.i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isCardinal ? signalColor : t.isMajor ? primaryColor : isDark ? '#647994' : '#64748b'}
              strokeWidth={t.isCardinal ? '2.2' : t.isMajor ? '1.3' : '0.85'}
              strokeOpacity={t.isCardinal ? '0.95' : t.isMajor ? '0.82' : '0.45'}
            />
          ))}
        </g>
        <g
          fontFamily="var(--font-mono)"
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="0.06em"
          data-testid="focus-reactor-compass"
        >
          <text x="192" y="14" textAnchor="middle" dominantBaseline="central" fill={signalColor}>
            000°
          </text>
          <text x="380" y="192" textAnchor="end" dominantBaseline="central" fill={isDark ? '#c2d1e3' : '#334155'}>
            090°
          </text>
          <text x="192" y="370" textAnchor="middle" dominantBaseline="central" fill={isDark ? '#c2d1e3' : '#334155'}>
            180°
          </text>
          <text x="4" y="192" textAnchor="start" dominantBaseline="central" fill={isDark ? '#c2d1e3' : '#334155'}>
            270°
          </text>
        </g>
        <polygon
          points={FOCUS_OUTER_OCT}
          fill={isDark ? '#090e18' : '#f8fafc'}
          stroke={primaryColor}
          strokeWidth="1.8"
          strokeOpacity={running ? '0.85' : '0.45'}
        />
        <circle
          cx={F_CX}
          cy={F_CY}
          r="102"
          fill="url(#focusChamberBg)"
          stroke={primaryColor}
          strokeWidth="1.4"
          strokeOpacity={running ? '0.88' : '0.42'}
        />
      </svg>

      {/* Layer 1: Unobstructed Energy Canvas (ABOVE chamber backing, BELOW center readout) */}
      <canvas
        ref={canvasRef}
        data-testid="focus-reactor-canvas"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full z-10"
      />

      {/* Layer 2: Front Transparent-Center Progress Arc & High-Legibility Readout */}
      <svg
        viewBox="0 0 384 384"
        className="pointer-events-none absolute inset-0 w-full h-full z-20"
        role="img"
        aria-label={`Focus chronometer ${mm}:${ss}, ${running ? 'engaged' : 'standby'}`}
      >
        <circle
          cx={F_CX}
          cy={F_CY}
          r="90"
          fill="none"
          stroke={isDark ? 'rgba(148,194,232,0.16)' : 'rgba(11,18,32,0.12)'}
          strokeWidth="5.5"
        />
        <path d={arcD} fill="none" stroke={primaryColor} strokeWidth="5.5" strokeLinecap="butt" />
        <circle
          cx={F_CX}
          cy={F_CY}
          r="80"
          data-testid="focus-reactor-inner-ring"
          fill={isDark ? 'rgba(6, 10, 18, 0.88)' : 'rgba(255, 255, 255, 0.94)'}
          stroke={running ? primaryColor : isDark ? 'rgba(148,194,232,0.34)' : 'rgba(11,18,32,0.22)'}
          strokeWidth="1.4"
        />
        <text
          x={F_CX}
          y="160"
          textAnchor="middle"
          dominantBaseline="central"
          fill={isDark ? '#a6bad2' : '#475569'}
          fontSize="9"
          fontWeight="700"
          letterSpacing="0.16em"
          fontFamily="var(--font-mono)"
          data-reactor-interior-text="true"
        >
          {missionCode}
        </text>
        <text
          x={F_CX}
          y="192"
          textAnchor="middle"
          dominantBaseline="central"
          fill={isDark ? '#eef4fb' : '#0a101b'}
          fontSize="27"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          data-testid="demo-focus-readout"
          data-reactor-interior-text="true"
        >
          {mm}:{ss}
        </text>
        <text
          x={F_CX}
          y="224"
          textAnchor="middle"
          dominantBaseline="central"
          fill={primaryColor}
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="0.16em"
          fontFamily="var(--font-mono)"
          data-testid="demo-focus-status"
          data-reactor-interior-text="true"
        >
          {running ? 'ENGAGED' : 'STANDBY'}
        </text>
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Lazy-Loaded Playable Live Cockpit (Planner <-> Focus <-> Habits)           */
/* -------------------------------------------------------------------------- */
export const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const isDark = useIsDarkTheme();
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [activeTab, setActiveTab] = useState<CockpitTabId>('planner');
  const [missions, setMissions] = useState<MissionItem[]>(() => INITIAL_MISSIONS.map((m) => ({ ...m })));
  const [newMissionTitle, setNewMissionTitle] = useState('');
  const [habits, setHabits] = useState<DemoHabitItem[]>(() => DEMO_HABITS.map((h) => ({ ...h })));
  const [xpBonus, setXpBonus] = useState(0);
  const [trailXpBonus, setTrailXpBonus] = useState(0);
  const [focusPresetMin, setFocusPresetMin] = useState<25 | 50>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState<number>(DEMO_FOCUS.remainingSeconds);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusTodayMin, setFocusTodayMin] = useState<number>(DEMO_FOCUS.todayMinutes);
  const [focusSessions, setFocusSessions] = useState<number>(DEMO_FOCUS.sessions);
  const [armedMission, setArmedMission] = useState<{ code: string; title: string }>({
    code: 'OPS-01',
    title: DEMO_FOCUS.task,
  });
  const [lastEvent, setLastEvent] = useState('IN-MEMORY COCKPIT · ZERO DEVICE WRITES · CLICK ANY CONTROL');

  // Trailing XP surge bar sync
  useEffect(() => {
    setTrailXpBonus(xpBonus);
  }, [xpBonus]);

  // Live countdown interval (pure state updates inside setState)
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setFocusRemainingSec((prev) => {
        if (prev <= 1) {
          return focusPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, focusPresetMin]);

  const progression = useMemo(() => computeProgression(xpBonus), [xpBonus]);
  const trailProgression = useMemo(() => computeProgression(trailXpBonus), [trailXpBonus]);

  const doneHabits = habits.filter((h) => h.done).length;
  const doneMissions = missions.filter((m) => m.done).length;
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));
  const dailyCorePct = Math.round(
    (doneHabits / Math.max(1, habits.length)) * 45 +
      (doneMissions / Math.max(1, missions.length)) * 30 +
      Math.min(1, focusTodayMin / 180) * 25,
  );

  const selectTab = (id: CockpitTabId, focusEl = false) => {
    setActiveTab(id);
    playInterfaceSound('navigate');
    if (focusEl) tabRefs.current[id]?.focus();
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

  const awardXpWithVfx = (delta: number, x: number, y: number, color: string) => {
    const prevLevel = computeProgression(xpBonus).level;
    const nextBonus = Math.max(0, xpBonus + delta);
    const nextLevel = computeProgression(nextBonus).level;
    setXpBonus(nextBonus);

    if (delta > 0) {
      const leveledUp = nextLevel > prevLevel;
      playInterfaceSound(leveledUp ? 'levelUp' : 'complete');
      emitMechaVfx({
        x,
        y,
        color,
        xpLabel: leveledUp ? `LEVEL UP · LV ${nextLevel}` : `+${delta} XP`,
        sparkCount: leveledUp ? 18 : 14,
      });
      burst({ x, y, color, count: leveledUp ? 26 : 16, intensity: 'standard' });
    } else {
      playInterfaceSound('toggle');
    }
  };

  const handleToggleMission = (missionId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const target = missions.find((m) => m.id === missionId);
    if (!target) return;
    const turningOn = !target.done;
    setMissions((prev) => prev.map((m) => (m.id === missionId ? { ...m, done: turningOn } : m)));
    setLastEvent(
      turningOn
        ? `${target.code} CLEARED · +25 XP SYNCED`
        : `${target.code} RE-ARMED ON TIMELINE`,
    );
    awardXpWithVfx(
      turningOn ? 25 : -25,
      rect.left + rect.width * 0.5,
      rect.top + rect.height * 0.5,
      isDark ? '#2CF6FF' : '#0052CC',
    );
  };

  const handleQuickDeploy = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMissionTitle.trim();
    if (!trimmed) return;
    const nextNum = missions.length + 1;
    const code = `OPS-${String(nextNum).padStart(2, '0')}`;
    const newItem: MissionItem = {
      id: `m-${Date.now()}`,
      code,
      title: trimmed,
      window: 'PM',
      durationMin: 25,
      time: '16:30',
      done: false,
    };
    setMissions((prev) => [newItem, ...prev]);
    setNewMissionTitle('');
    setLastEvent(`DEPLOYED ${code} · "${trimmed.toUpperCase()}" TO TIMELINE`);
    playInterfaceSound('confirm');
  };

  const handleFocusHandoff = (mission: MissionItem) => {
    setArmedMission({ code: mission.code, title: mission.title });
    setFocusPresetMin(mission.durationMin);
    setFocusRemainingSec(mission.durationMin * 60);
    setFocusRunning(true);
    setActiveTab('focus');
    setLastEvent(`HANDOFF → ${mission.code} ARMED IN ${mission.durationMin}M FOCUS REACTOR`);
    playInterfaceSound('focusStart');
  };

  const handleToggleHabit = (habitId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const turningOn = !target.done;
    setHabits((prev) =>
      prev.map((h) =>
        h.id === habitId
          ? { ...h, done: turningOn, streak: turningOn ? h.streak + 1 : Math.max(0, h.streak - 1) }
          : h,
      ),
    );
    setLastEvent(
      turningOn
        ? `HABIT LATCHED · ${target.name.toUpperCase()} (${target.streak + 1}D · +15 XP)`
        : `HABIT UNLATCHED · ${target.name.toUpperCase()}`,
    );
    awardXpWithVfx(
      turningOn ? 15 : -15,
      rect.left + 22,
      rect.top + rect.height * 0.5,
      isDark ? '#0EE89A' : '#047857',
    );
  };

  const handleResetSandbox = () => {
    setMissions(INITIAL_MISSIONS.map((m) => ({ ...m })));
    setHabits(DEMO_HABITS.map((h) => ({ ...h })));
    setXpBonus(0);
    setFocusPresetMin(25);
    setFocusRemainingSec(DEMO_FOCUS.remainingSeconds);
    setFocusRunning(false);
    setFocusTodayMin(DEMO_FOCUS.todayMinutes);
    setFocusSessions(DEMO_FOCUS.sessions);
    setArmedMission({ code: 'OPS-01', title: DEMO_FOCUS.task });
    setLastEvent('COCKPIT RESET · ALL TELEMETRY NOMINAL');
    playInterfaceSound('toggle');
  };

  const totalFocusSec = focusPresetMin * 60;
  const focusProgress = Math.max(0, Math.min(1, 1 - focusRemainingSec / totalFocusSec));
  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');

  return (
    <section id="demo" aria-labelledby="demo-title" className="relative max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 scroll-mt-16">
      <MechaVfxLayer suppressAmbient />

      {/* Section Title */}
      <div className="space-y-2.5 max-w-3xl">
        <div className="flex items-center gap-3">
          <span className="obsidian-anchor-tag">01 · PLAYABLE COCKPIT</span>
          <span
            aria-hidden="true"
            className="h-[1px] w-20 sm:w-32"
            style={{ background: 'linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 60%, transparent 100%)' }}
          />
        </div>
        <h2 id="demo-title" className="hud-h2 text-[var(--obs-ink)]">
          Live Command Deck
        </h2>
        <p className="text-base leading-relaxed text-[var(--obs-ink-2)]">
          Deploy a mission, trigger focus handoff, or latch a habit streak right here. Dynamic RPG XP, real-time cadence matrix, and cyber impact VFX — 100% in-memory.
        </p>
      </div>

      {/* Main Cut-Obsidian Cockpit Container */}
      <div className="obsidian-cockpit mt-8 overflow-hidden" data-testid="live-demo-deck">
        {/* Top Telemetry Bar: Dynamic Level/XP + Trailing Surge Bar + Core Sync + Reset */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--obs-plate-border)] bg-[var(--obs-plate-recess)]/70 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 sm:gap-4 flex-wrap min-w-0">
            <span className="obsidian-anchor-tag" data-testid="demo-level-badge">
              LV {progression.level} · {progression.rank}
            </span>
            <div className="flex items-center gap-2.5">
              <div
                data-vfx-xp-target="true"
                data-testid="demo-xp-bar"
                className="obsidian-xp-track w-24 sm:w-36 h-2.5"
                role="progressbar"
                aria-valuenow={progression.xpInLevel}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Level ${progression.level} XP progress ${progression.xpInLevel}%`}
              >
                <div className="obsidian-xp-trail h-full" style={{ width: `${Math.min(100, trailProgression.xpInLevel + 4)}%` }} />
                <div className="obsidian-xp-fill h-full" style={{ width: `${progression.xpInLevel}%` }} />
              </div>
              <span
                data-testid="demo-xp-pct"
                className="font-mono text-[11px] font-bold tabular-nums text-[var(--obs-cyan)]"
              >
                {progression.xpInLevel}/100 XP
              </span>
            </div>
            <span className="hidden md:inline font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--obs-ink-2)] tabular-nums">
              SYNC <strong className="text-[var(--obs-emerald)]">{dailyCorePct}%</strong>
            </span>
          </div>

          <button
            type="button"
            data-testid="demo-reset-btn"
            onClick={handleResetSandbox}
            className="obsidian-btn-secondary min-h-[36px] px-3 text-[11px] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--obs-cyan)]" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {/* Orthogonal Channel Tablist (Keyboard Accessible, >=40px mobile touch targets) */}
        <div className="px-4 sm:px-6 pt-3.5 border-b border-[var(--obs-plate-border)] flex items-center justify-between gap-3 flex-wrap">
          <div
            role="tablist"
            aria-label="Cockpit modules"
            className="inline-flex max-w-full overflow-x-auto gap-1.5"
            onKeyDown={onTabKeyDown}
          >
            {COCKPIT_TABS.map((t) => {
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
                  className={`relative min-h-[42px] px-3.5 sm:px-4 font-mono text-xs uppercase tracking-[0.12em] font-semibold whitespace-nowrap cursor-pointer transition-colors border-b-2 ${
                    selected
                      ? 'text-[var(--obs-ink)] border-b-[var(--obs-cyan)] bg-[var(--obs-plate-recess)]'
                      : 'text-[var(--obs-ink-2)] border-b-transparent hover:text-[var(--obs-ink)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="hidden sm:inline text-[10px] font-bold text-[var(--obs-cyan)]">{t.code}</span>
                    <span>{t.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <span className="hidden md:inline pb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
            PLANNER ↔ FOCUS ↔ HABITS LINKED
          </span>
        </div>

        {/* Active Tabpanel Stage */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          tabIndex={0}
          className="px-4 sm:px-6 py-6 min-h-[360px]"
        >
          {/* TAB 1: PLANNER */}
          {activeTab === 'planner' && (
            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-8 space-y-4">
                {/* Quick-Deploy Input */}
                <form onSubmit={handleQuickDeploy} className="flex flex-col sm:flex-row gap-2">
                  <label htmlFor={`${baseId}-deploy-input`} className="sr-only">
                    Deploy new mission to timeline
                  </label>
                  <input
                    id={`${baseId}-deploy-input`}
                    data-testid="demo-quick-deploy-input"
                    type="text"
                    value={newMissionTitle}
                    onChange={(e) => setNewMissionTitle(e.target.value)}
                    placeholder="Quick-deploy a mission (e.g. Ship v3 release notes)..."
                    className="flex-1 min-h-[44px] px-3.5 bg-[var(--obs-plate-recess)] border border-[var(--obs-plate-border)] text-sm text-[var(--obs-ink)] placeholder:text-[var(--obs-ink-muted)] focus:outline-none focus:border-[var(--obs-cyan)]"
                  />
                  <button
                    type="submit"
                    data-testid="demo-quick-deploy-btn"
                    className="obsidian-btn-primary min-h-[44px] px-4 text-xs cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 text-[var(--obs-cyan)]" aria-hidden="true" />
                    <span>Deploy</span>
                  </button>
                </form>

                {/* Mission Timeline List */}
                <ul className="divide-y divide-[var(--obs-plate-border)] border border-[var(--obs-plate-border)]">
                  {missions.map((m) => (
                    <li
                      key={m.id}
                      data-testid={`demo-mission-row-${m.id}`}
                      className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        m.done ? 'bg-[var(--obs-plate-recess)]/80' : 'bg-[var(--obs-plate)]'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <button
                          type="button"
                          data-testid={`demo-mission-toggle-${m.id}`}
                          aria-pressed={m.done}
                          aria-label={m.done ? `Mark ${m.title} incomplete` : `Complete ${m.title}`}
                          onClick={(e) => handleToggleMission(m.id, e)}
                          className="obsidian-check mt-0.5 sm:mt-0 cursor-pointer"
                          data-checked={m.done ? 'true' : 'false'}
                        >
                          {m.done && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                        </button>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em]">
                            <span className="text-[var(--obs-cyan)] font-bold">{m.code}</span>
                            <span className="text-[var(--obs-ink-muted)]">
                              {m.window} · {m.time} · {m.durationMin}M
                            </span>
                          </div>
                          <p
                            className={`text-sm sm:text-[15px] font-semibold mt-0.5 ${
                              m.done ? 'line-through text-[var(--obs-ink-muted)]' : 'text-[var(--obs-ink)]'
                            }`}
                          >
                            {m.title}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`demo-mission-focus-${m.id}`}
                        onClick={() => handleFocusHandoff(m)}
                        className="obsidian-btn-secondary min-h-[40px] px-3.5 text-[11px] shrink-0 cursor-pointer"
                      >
                        <Timer className="w-3.5 h-3.5 text-[var(--obs-signal)]" aria-hidden="true" />
                        <span>FOCUS</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Right Telemetry Summary */}
              <div className="lg:col-span-4 space-y-4">
                <div className="obsidian-well p-4 space-y-3">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                    <span className="text-[var(--obs-ink-2)]">RUNWAY TELEMETRY</span>
                    <span className="text-[var(--obs-emerald)] font-bold">
                      {doneMissions}/{missions.length} CLEARED
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { code: 'AM', status: '2/2 DONE', active: false },
                      { code: 'PM', status: `${missions.filter((m) => !m.done).length} ARMED`, active: true },
                      { code: 'EV', status: 'RITUAL', active: false },
                    ].map((slot) => (
                      <div
                        key={slot.code}
                        className={`p-2.5 border ${
                          slot.active
                            ? 'border-[var(--obs-cyan)] bg-[var(--obs-plate)]'
                            : 'border-[var(--obs-plate-border)] bg-[var(--obs-plate)]/50'
                        }`}
                      >
                        <span className="block font-mono text-[10px] font-bold text-[var(--obs-cyan)]">
                          {slot.code}
                        </span>
                        <span className="mt-1 block font-mono text-[9.5px] text-[var(--obs-ink-2)]">
                          {slot.status}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--obs-ink-2)]">
                    Complete any mission for <strong className="text-[var(--obs-ink)]">+25 XP</strong> and cyber impact VFX, or click <strong className="text-[var(--obs-ink)]">FOCUS</strong> to hand it directly to the overdrive reactor.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FOCUS REACTOR */}
          {activeTab === 'focus' && (
            <div className="grid gap-6 lg:grid-cols-12 items-center">
              <div className="lg:col-span-5 flex justify-center">
                <FocusReactorInstrument
                  mm={focusMm}
                  ss={focusSs}
                  progress={focusProgress}
                  running={focusRunning}
                  missionCode={armedMission.code}
                  isDark={isDark}
                  reducedMotion={reducedMotion}
                />
              </div>

              <div className="lg:col-span-7 space-y-5">
                <div className="space-y-1.5">
                  <span className="obsidian-anchor-tag">CHRONO-REACTOR · {armedMission.code}</span>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--obs-ink)] pt-1">
                    {armedMission.title}
                  </h3>
                  <p className="font-mono text-xs text-[var(--obs-ink-2)] tabular-nums">
                    LOGGED TODAY: {Math.floor(focusTodayMin / 60)}h{String(focusTodayMin % 60).padStart(2, '0')}m ·{' '}
                    {focusSessions} SESSIONS
                  </p>
                </div>

                {/* Orthogonal Preset Switches (No duplicate giant countdown readout!) */}
                <div className="flex flex-wrap items-center gap-2">
                  {([25, 50] as const).map((min) => {
                    const active = focusPresetMin === min;
                    return (
                      <button
                        key={min}
                        type="button"
                        data-testid={`demo-focus-preset-${min}`}
                        aria-pressed={active}
                        onClick={() => {
                          setFocusPresetMin(min);
                          setFocusRemainingSec(min * 60);
                          setFocusRunning(false);
                          setLastEvent(`CHRONO PRESET LOCKED · ${min}M BLOCK`);
                          playInterfaceSound('toggle');
                        }}
                        className={`min-h-[40px] px-4 font-mono text-xs uppercase tracking-[0.12em] font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--obs-anchor-bg)] text-[var(--obs-anchor-ink)] border-[var(--obs-anchor-bg)]'
                            : 'bg-[var(--obs-plate)] text-[var(--obs-ink)] border-[var(--obs-plate-border)] hover:border-[var(--obs-cyan)]'
                        }`}
                      >
                        {min}m Block
                      </button>
                    );
                  })}
                </div>

                {/* Engage / Pause / Reset Controls */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-testid="demo-focus-toggle"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const next = !focusRunning;
                      setFocusRunning(next);
                      setLastEvent(
                        next
                          ? `CHRONO-REACTOR ENGAGED · ${armedMission.code} OVERDRIVE`
                          : 'CHRONO-REACTOR PAUSED · STANDBY',
                      );
                      playInterfaceSound(next ? 'focusStart' : 'toggle');
                      if (next) {
                        emitMechaVfx({
                          x: rect.left + rect.width * 0.5,
                          y: rect.top + rect.height * 0.5,
                          color: isDark ? '#0EE89A' : '#047857',
                          sparkCount: 12,
                        });
                      }
                    }}
                    className="obsidian-btn-primary min-h-[44px] px-5 text-xs cursor-pointer"
                  >
                    {focusRunning ? (
                      <>
                        <Pause className="w-4 h-4 text-[var(--obs-signal)]" aria-hidden="true" />
                        <span>Pause Reactor</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 text-[var(--obs-emerald)]" aria-hidden="true" />
                        <span>Engage Reactor</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="demo-focus-reset"
                    onClick={() => {
                      setFocusRunning(false);
                      setFocusRemainingSec(focusPresetMin * 60);
                      setLastEvent('CHRONO-REACTOR RESET · STANDBY');
                      playInterfaceSound('toggle');
                    }}
                    className="obsidian-btn-secondary min-h-[44px] px-4 text-xs cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--obs-cyan)]" aria-hidden="true" />
                    <span>Reset Timer</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: HABITS & LIVE CADENCE MATRIX */}
          {activeTab === 'habits' && (
            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.14em]">
                  <span className="text-[var(--obs-ink-2)]">LATCH ANY PROTOCOL (+15 XP)</span>
                  <span className="text-[var(--obs-emerald)] font-bold tabular-nums">
                    {doneHabits}/{habits.length} LATCHED
                  </span>
                </div>
                <ul className="divide-y divide-[var(--obs-plate-border)] border border-[var(--obs-plate-border)]">
                  {habits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        data-testid={`demo-habit-${h.id}`}
                        aria-pressed={h.done}
                        onClick={(e) => handleToggleHabit(h.id, e)}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left min-h-[46px] cursor-pointer transition-colors ${
                          h.done ? 'bg-[var(--obs-plate-recess)]' : 'bg-[var(--obs-plate)] hover:bg-[var(--obs-plate-recess)]/50'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span className="obsidian-check" data-checked={h.done ? 'true' : 'false'} aria-hidden="true">
                            {h.done && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <span className="text-sm font-semibold text-[var(--obs-ink)] truncate">{h.name}</span>
                          <span className="hidden sm:inline font-mono text-[10px] text-[var(--obs-ink-muted)]">
                            {h.schedule}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums text-[var(--obs-signal)] shrink-0">
                          <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                          <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-5 obsidian-well p-4 space-y-4">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                  <span className="text-[var(--obs-ink-2)]">5-WEEK CADENCE MATRIX</span>
                  <span className="text-[var(--obs-emerald)] font-bold tabular-nums">
                    TODAY {doneHabits}/{habits.length}
                  </span>
                </div>
                <div
                  className="grid grid-cols-7 gap-1.5 max-w-[280px]"
                  role="img"
                  aria-label={`Five-week habit cadence matrix, today intensity ${todayHeat} of 4`}
                >
                  {DEMO_HEATMAP.map((baseVal, i) => {
                    const isToday = i === DEMO_HEATMAP.length - 1;
                    const v = isToday ? todayHeat : baseVal;
                    return (
                      <span
                        key={i}
                        data-testid={isToday ? 'demo-heatmap-today' : undefined}
                        data-heat={v}
                        className={`aspect-square transition-colors ${
                          isToday ? 'ring-2 ring-[var(--obs-ink)]' : ''
                        }`}
                        style={{
                          backgroundColor:
                            v === 0
                              ? 'var(--obs-plate-border)'
                              : isToday
                                ? 'var(--obs-emerald)'
                                : v >= 4
                                  ? 'var(--obs-cyan)'
                                  : 'var(--obs-signal)',
                          opacity: v === 0 ? 0.35 : 0.3 + v * 0.175,
                        }}
                      />
                    );
                  })}
                </div>
                <div className="pt-3 border-t border-[var(--obs-plate-border)] flex items-center justify-between font-mono text-xs">
                  <span className="text-[var(--obs-ink-2)]">LIVE CORE SYNC</span>
                  <span className="font-bold text-[var(--obs-cyan)] tabular-nums">{dailyCorePct}%</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Cockpit Footer with ENTER FULL WORKSPACE CTA */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-[var(--obs-plate-border)] bg-[var(--obs-plate-recess)]/70 flex items-center justify-between gap-3 flex-wrap">
          <p
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--obs-ink-2)]"
          >
            <span className="w-1.5 h-1.5 bg-[var(--obs-cyan)] shrink-0" aria-hidden="true" />
            <span>{lastEvent}</span>
          </p>
          <button
            type="button"
            data-testid="demo-enter-workspace"
            onClick={onLaunch}
            className="obsidian-btn-primary min-h-[40px] px-4 text-xs cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5 text-[var(--obs-cyan)]" aria-hidden="true" />
            <span>ENTER FULL WORKSPACE</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default WelcomeLiveDemo;
