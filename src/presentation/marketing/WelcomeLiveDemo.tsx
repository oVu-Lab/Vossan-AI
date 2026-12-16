import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Flame, Pause, Play, Plus, Rocket, RotateCcw, Timer } from 'lucide-react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { DEMO_FOCUS, DEMO_HABITS, DEMO_HEATMAP, type DemoHabitItem } from './demoData';

export type CockpitTabId = 'planner' | 'focus' | 'habits';

interface MissionItem {
  id: string;
  title: string;
  durationMin: 25 | 50;
  time: string;
  done: boolean;
}

const COCKPIT_CSS = `
.obsidian-cockpit-plane {
  position: relative;
  background: var(--obs-plate);
  box-shadow: var(--obs-plane-shadow);
}
.dark .obsidian-cockpit-plane {
  background: linear-gradient(174deg, #0c1320 0%, #080d16 55%, #060910 100%);
}
.obsidian-cockpit-plane::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 2px;
  pointer-events: none;
  background: linear-gradient(90deg, var(--obs-cyan) 0%, var(--obs-emerald) 55%, var(--obs-signal) 100%);
}
.obsidian-check {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1.5px solid var(--obs-hairline-strong);
  background: var(--obs-plate-recess);
  transition: background-color 140ms ease, border-color 140ms ease, transform 90ms ease;
}
.obsidian-check:active { transform: scale(0.92); }
.obsidian-check[data-checked='true'] {
  background: var(--obs-emerald);
  border-color: var(--obs-emerald);
  color: #ffffff;
}
.dark .obsidian-check[data-checked='true'] { color: #03110a; }
.obsidian-xp-track {
  position: relative;
  overflow: hidden;
  background: var(--obs-plate-recess);
}
.obsidian-xp-trail {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--obs-signal);
  transition: width 100ms ease-out;
}
.obsidian-xp-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, var(--obs-cyan) 0%, var(--obs-emerald) 100%);
  transition: width 340ms cubic-bezier(0.22, 1, 0.36, 1);
}
.obsidian-xp-fill[data-instant='true'],
.obsidian-xp-trail[data-instant='true'] {
  transition: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .obsidian-xp-trail, .obsidian-xp-fill { transition: none; }
}
`;

const COCKPIT_TABS: ReadonlyArray<{ id: CockpitTabId; label: string }> = [
  { id: 'planner', label: 'Planner' },
  { id: 'focus', label: 'Focus' },
  { id: 'habits', label: 'Habits' },
];

const INITIAL_MISSIONS: readonly MissionItem[] = [
  { id: 'm1', title: 'Draft Q1 learning plan', durationMin: 25, time: '2:30 PM', done: false },
  { id: 'm2', title: 'Review product architecture notes', durationMin: 50, time: '3:30 PM', done: false },
  { id: 'm3', title: 'Evening wind-down checklist', durationMin: 25, time: '6:00 PM', done: false },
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
/* Reactive Overdrive Focus Reactor Instrument (3-Layer Unobstructed)         */
/* -------------------------------------------------------------------------- */
const FocusReactorInstrument: React.FC<{
  mm: string;
  ss: string;
  progress: number;
  running: boolean;
  presetMin: 25 | 50;
  isDark: boolean;
  reducedMotion: boolean;
  containerRef?: React.Ref<HTMLDivElement>;
}> = ({ mm, ss, progress, running, presetMin, isDark, reducedMotion, containerRef }) => {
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
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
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
      ref={containerRef}
      className="relative mx-auto w-[264px] sm:w-[292px] aspect-square flex items-center justify-center shrink-0"
      data-testid="focus-reactor-instrument"
      data-reactor-state={running ? 'engaged' : 'standby'}
    >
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

      <canvas
        ref={canvasRef}
        data-testid="focus-reactor-canvas"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full z-10"
      />

      <svg
        viewBox="0 0 384 384"
        className="pointer-events-none absolute inset-0 w-full h-full z-20"
        role="img"
        aria-label={`Focus timer ${mm}:${ss}, ${running ? 'active' : 'ready'}`}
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
          {presetMin} MIN BLOCK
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
          {running ? 'ENGAGED' : mm === '00' && ss === '00' ? 'COMPLETE' : 'STANDBY'}
        </text>
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Lazy-Loaded Playable Live Cockpit (De-Boxed, Spatial Continuity, Tiered)   */
/* -------------------------------------------------------------------------- */
export const WelcomeLiveDemo: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const isDark = useIsDarkTheme();
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const reactorBoxRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<CockpitTabId>('planner');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [missions, setMissions] = useState<MissionItem[]>(() => INITIAL_MISSIONS.map((m) => ({ ...m })));
  const [addOpen, setAddOpen] = useState(false);
  const [newMissionTitle, setNewMissionTitle] = useState('');
  const [habits, setHabits] = useState<DemoHabitItem[]>(() => DEMO_HABITS.map((h) => ({ ...h })));

  // XP & Bar state (at rest: trailPct === fillPct, zero protruding orange sliver)
  const [xpBonus, setXpBonus] = useState(0);
  const [barFillPct, setBarFillPct] = useState(() => computeProgression(0).xpInLevel);
  const [barTrailPct, setBarTrailPct] = useState(() => computeProgression(0).xpInLevel);
  const [barInstant, setBarInstant] = useState(false);
  const xpTimersRef = useRef<number[]>([]);

  const [focusPresetMin, setFocusPresetMin] = useState<25 | 50>(25);
  const [focusRemainingSec, setFocusRemainingSec] = useState<number>(DEMO_FOCUS.remainingSeconds);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusTodayMin, setFocusTodayMin] = useState<number>(DEMO_FOCUS.todayMinutes);
  const [focusSessions, setFocusSessions] = useState<number>(DEMO_FOCUS.sessions);
  const [armedTaskTitle, setArmedTaskTitle] = useState<string>(DEMO_FOCUS.task);
  const [isDirty, setIsDirty] = useState(false);

  const progression = useMemo(() => computeProgression(xpBonus), [xpBonus]);

  const clearXpTimers = useCallback(() => {
    for (const t of xpTimersRef.current) window.clearTimeout(t);
    xpTimersRef.current = [];
  }, []);

  useEffect(() => () => clearXpTimers(), [clearXpTimers]);

  // Focus auto-focus on inline + Add task disclosure
  useEffect(() => {
    if (addOpen) {
      addInputRef.current?.focus();
    }
  }, [addOpen]);

  // Pure countdown interval (stops cleanly at 0 without side effects inside setState)
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setFocusRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning]);

  const animateXpBar = useCallback(
    (prevBonus: number, nextBonus: number) => {
      clearXpTimers();
      const prevProg = computeProgression(prevBonus);
      const nextProg = computeProgression(nextBonus);

      if (nextProg.level > prevProg.level) {
        // Level-Up clean transition: surge to 100% -> instant snap to 0% -> smooth fill to remainder
        setBarInstant(false);
        setBarTrailPct(100);
        setBarFillPct(100);
        const t1 = window.setTimeout(() => {
          setBarInstant(true);
          setBarTrailPct(0);
          setBarFillPct(0);
          const t2 = window.setTimeout(() => {
            setBarInstant(false);
            setBarTrailPct(nextProg.xpInLevel);
            const t3 = window.setTimeout(() => {
              setBarFillPct(nextProg.xpInLevel);
            }, 40);
            xpTimersRef.current.push(t3);
          }, 30);
          xpTimersRef.current.push(t2);
        }, 230);
        xpTimersRef.current.push(t1);
      } else if (nextBonus > prevBonus) {
        // Standard XP gain: trail snaps ahead immediately, primary catches up smoothly so at rest trail === fill
        setBarInstant(false);
        setBarTrailPct(nextProg.xpInLevel);
        const t1 = window.setTimeout(() => {
          setBarFillPct(nextProg.xpInLevel);
        }, 70);
        xpTimersRef.current.push(t1);
      } else {
        // Decrement / Reset: both move cleanly together
        setBarInstant(false);
        setBarTrailPct(nextProg.xpInLevel);
        setBarFillPct(nextProg.xpInLevel);
      }
    },
    [clearXpTimers],
  );

  const applyXpDelta = useCallback(
    (
      delta: number,
      x: number,
      y: number,
      color: string,
      opts?: { forceCeremony?: boolean; customLabel?: string; badgeX?: number; badgeY?: number },
    ) => {
      const prevBonus = xpBonus;
      const prevLevel = computeProgression(prevBonus).level;
      const nextBonus = Math.max(0, prevBonus + delta);
      const nextLevel = computeProgression(nextBonus).level;
      const leveledUp = nextLevel > prevLevel;

      setXpBonus(nextBonus);
      animateXpBar(prevBonus, nextBonus);

      if (delta > 0) {
        const isCeremony = leveledUp || Boolean(opts?.forceCeremony);
        playInterfaceSound(leveledUp ? 'levelUp' : isCeremony ? 'focusComplete' : 'complete');
        emitMechaVfx({
          x,
          y,
          color,
          tier: isCeremony ? 'ceremony' : 'routine',
          xpLabel: leveledUp
            ? `LEVEL UP · LV ${nextLevel}`
            : opts?.customLabel ?? `+${delta} XP`,
          sparkCount: isCeremony ? 16 : 5,
          badgeX: isCeremony ? undefined : opts?.badgeX,
          badgeY: isCeremony ? undefined : opts?.badgeY,
        });
      } else {
        playInterfaceSound('toggle');
      }
    },
    [animateXpBar, xpBonus],
  );

  // Ceremonial Focus timer completion when countdown hits 00:00 (outside setState updater!)
  useEffect(() => {
    if (!focusRunning || focusRemainingSec !== 0) return;
    setFocusRunning(false);
    setFocusTodayMin((prev) => prev + focusPresetMin);
    setFocusSessions((prev) => prev + 1);
    setIsDirty(true);

    const rect = reactorBoxRef.current?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
    const cy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.45;
    applyXpDelta(35, cx, cy, isDark ? '#0EE89A' : '#047857', {
      forceCeremony: true,
      customLabel: 'SESSION COMPLETE · +35 XP',
    });
  }, [applyXpDelta, focusPresetMin, focusRemainingSec, focusRunning, isDark]);

  const doneHabits = habits.filter((h) => h.done).length;
  const doneMissions = missions.filter((m) => m.done).length;
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));

  const selectTab = (id: CockpitTabId, focusEl = false) => {
    if (id === activeTab) return;
    const curIdx = COCKPIT_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = COCKPIT_TABS.findIndex((t) => t.id === id);
    setTabDirection(nextIdx >= curIdx ? 1 : -1);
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

  const handleToggleMission = (missionId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rowRect = e.currentTarget.closest('li')?.getBoundingClientRect();
    const target = missions.find((m) => m.id === missionId);
    if (!target) return;
    const turningOn = !target.done;
    const nextMissions = missions.map((m) => (m.id === missionId ? { ...m, done: turningOn } : m));
    const allClearedNow = turningOn && nextMissions.every((m) => m.done);
    setMissions(nextMissions);
    setIsDirty(true);
    applyXpDelta(
      turningOn ? 25 : -25,
      rect.left + rect.width * 0.5,
      rect.top + rect.height * 0.5,
      isDark ? '#2CF6FF' : '#0052CC',
      allClearedNow
        ? { forceCeremony: true, customLabel: 'ALL TASKS CLEARED · +25 XP' }
        : {
            badgeX: rowRect ? rowRect.right - 96 : rect.left + 88,
            badgeY: rowRect ? rowRect.top + 10 : rect.top,
          },
    );
  };

  const handleQuickDeploy = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMissionTitle.trim();
    if (!trimmed) {
      setAddOpen(false);
      return;
    }
    const newItem: MissionItem = {
      id: `m-${Date.now()}`,
      title: trimmed,
      durationMin: 25,
      time: '4:30 PM',
      done: false,
    };
    setMissions((prev) => [newItem, ...prev]);
    setNewMissionTitle('');
    setAddOpen(false);
    setIsDirty(true);
    playInterfaceSound('confirm');
  };

  const handleFocusHandoff = (mission: MissionItem) => {
    setArmedTaskTitle(mission.title);
    setFocusPresetMin(mission.durationMin);
    setFocusRemainingSec(mission.durationMin * 60);
    setFocusRunning(true);
    setIsDirty(true);
    setTabDirection(1);
    setActiveTab('focus');
    playInterfaceSound('focusStart');
  };

  const handleToggleHabit = (habitId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const turningOn = !target.done;
    const nextHabits = habits.map((h) =>
      h.id === habitId
        ? { ...h, done: turningOn, streak: turningOn ? h.streak + 1 : Math.max(0, h.streak - 1) }
        : h,
    );
    const allHabitsNow = turningOn && nextHabits.every((h) => h.done);
    setHabits(nextHabits);
    setIsDirty(true);
    applyXpDelta(
      turningOn ? 15 : -15,
      rect.left + 22,
      rect.top + rect.height * 0.5,
      isDark ? '#0EE89A' : '#047857',
      allHabitsNow
        ? { forceCeremony: true, customLabel: 'ALL HABITS COMPLETE · +15 XP' }
        : {
            badgeX: rect.right - 40,
            badgeY: rect.top + 8,
          },
    );
  };

  const handleResetSandbox = () => {
    clearXpTimers();
    const baseProg = computeProgression(0);
    setMissions(INITIAL_MISSIONS.map((m) => ({ ...m })));
    setHabits(DEMO_HABITS.map((h) => ({ ...h })));
    setXpBonus(0);
    setBarInstant(false);
    setBarFillPct(baseProg.xpInLevel);
    setBarTrailPct(baseProg.xpInLevel);
    setFocusPresetMin(25);
    setFocusRemainingSec(DEMO_FOCUS.remainingSeconds);
    setFocusRunning(false);
    setFocusTodayMin(DEMO_FOCUS.todayMinutes);
    setFocusSessions(DEMO_FOCUS.sessions);
    setArmedTaskTitle(DEMO_FOCUS.task);
    setAddOpen(false);
    setNewMissionTitle('');
    setIsDirty(false);
    playInterfaceSound('toggle');
  };

  const totalFocusSec = focusPresetMin * 60;
  const focusProgress = Math.max(0, Math.min(1, 1 - focusRemainingSec / totalFocusSec));
  const focusMm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
  const focusSs = String(focusRemainingSec % 60).padStart(2, '0');

  return (
    <section id="demo" aria-labelledby="demo-title" className="relative max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 scroll-mt-16">
      <style id="vossan-cockpit-css">{COCKPIT_CSS}</style>

      {/* Clean Human Section Header */}
      <div className="space-y-2.5 max-w-3xl">
        <div className="flex items-center gap-3">
          <span className="obsidian-anchor-tag">TRY IT LIVE</span>
          <span
            aria-hidden="true"
            className="h-[1px] w-20 sm:w-28"
            style={{ background: 'linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 60%, transparent 100%)' }}
          />
        </div>
        <h2 id="demo-title" className="hud-h2 text-[var(--obs-ink)]">
          Interactive Workspace
        </h2>
        <p className="text-base leading-relaxed text-[var(--obs-ink-2)]">
          Check off a task, run a focus block, or log a habit—nothing is saved.
        </p>
      </div>

      {/* Single De-Boxed Cut-Obsidian Cockpit Plane */}
      <div className="obsidian-cockpit-plane mt-8 overflow-hidden" data-testid="live-demo-deck">
        {/* Top Bar: Dynamic Level/XP Bar + Subtle Conditional Reset */}
        <div className="px-5 sm:px-7 py-4 border-b border-[var(--obs-hairline)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3.5 sm:gap-5 flex-wrap min-w-0">
            <span className="obsidian-anchor-tag" data-testid="demo-level-badge">
              LV {progression.level} · {progression.rank}
            </span>
            <div className="flex items-center gap-2.5">
              <div
                data-vfx-xp-target="true"
                data-testid="demo-xp-bar"
                className="obsidian-xp-track w-28 sm:w-40 h-2"
                role="progressbar"
                aria-valuenow={progression.xpInLevel}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Level ${progression.level} XP progress ${progression.xpInLevel}%`}
              >
                <div
                  data-testid="demo-xp-trail"
                  data-instant={barInstant ? 'true' : 'false'}
                  className="obsidian-xp-trail h-full"
                  style={{ width: `${barTrailPct}%` }}
                />
                <div
                  data-testid="demo-xp-fill"
                  data-instant={barInstant ? 'true' : 'false'}
                  className="obsidian-xp-fill h-full"
                  style={{ width: `${barFillPct}%` }}
                />
              </div>
              <span
                data-testid="demo-xp-pct"
                className="font-mono text-[11px] font-bold tabular-nums text-[var(--obs-cyan)]"
              >
                {progression.xpInLevel}/100 XP
              </span>
            </div>
          </div>

          {isDirty && (
            <button
              type="button"
              data-testid="demo-reset-btn"
              onClick={handleResetSandbox}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--obs-ink-muted)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[var(--obs-cyan)]" aria-hidden="true" />
              <span>Reset demo</span>
            </button>
          )}
        </div>

        {/* Spatial Tablist with Shared Sliding Indicator */}
        <div className="px-5 sm:px-7 pt-2 border-b border-[var(--obs-hairline)] flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Workspace modules"
            className="inline-flex max-w-full overflow-x-auto gap-1"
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
                  className={`relative min-h-[44px] px-4 font-mono text-xs uppercase tracking-[0.12em] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    selected ? 'text-[var(--obs-ink)]' : 'text-[var(--obs-ink-muted)] hover:text-[var(--obs-ink)]'
                  }`}
                >
                  <span>{t.label}</span>
                  {selected && (
                    <motion.span
                      layoutId={`${baseId}-cockpit-tab-indicator`}
                      aria-hidden="true"
                      className="absolute left-0 right-0 bottom-0 h-[2px] bg-[var(--obs-cyan)]"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Tabpanel with Directional Horizontal Slide */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          tabIndex={0}
          className="px-5 sm:px-7 py-6 sm:py-7 min-h-[340px] overflow-x-clip"
        >
          <motion.div
            key={activeTab}
            initial={reducedMotion ? false : { opacity: 0, x: tabDirection * 22 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* TAB 1: PLANNER */}
            {activeTab === 'planner' && (
              <div className="grid gap-8 lg:grid-cols-12 items-start">
                <div className="lg:col-span-8 space-y-3">
                  {/* Header Row + Progressive Disclosure + Add task */}
                  <div className="flex items-center justify-between gap-3 min-h-[40px]">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                      Today&apos;s Tasks
                    </span>
                    {!addOpen && (
                      <button
                        type="button"
                        data-testid="demo-add-task-trigger"
                        onClick={() => setAddOpen(true)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--obs-cyan)] hover:bg-[var(--obs-plate-recess)] cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add task</span>
                      </button>
                    )}
                  </div>

                  {/* Inline Expandable Task Input */}
                  {addOpen && (
                    <motion.form
                      initial={reducedMotion ? false : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16 }}
                      onSubmit={handleQuickDeploy}
                      className="flex flex-col sm:flex-row gap-2 pb-2"
                    >
                      <label htmlFor={`${baseId}-deploy-input`} className="sr-only">
                        New task title
                      </label>
                      <input
                        ref={addInputRef}
                        id={`${baseId}-deploy-input`}
                        data-testid="demo-quick-deploy-input"
                        type="text"
                        value={newMissionTitle}
                        onChange={(e) => setNewMissionTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setNewMissionTitle('');
                            setAddOpen(false);
                          }
                        }}
                        onBlur={() => {
                          if (!newMissionTitle.trim()) setAddOpen(false);
                        }}
                        placeholder="What do you want to finish today?"
                        className="flex-1 min-h-[44px] px-3.5 bg-[var(--obs-plate-recess)] border-b-2 border-[var(--obs-cyan)] text-sm text-[var(--obs-ink)] placeholder:text-[var(--obs-ink-muted)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        data-testid="demo-quick-deploy-btn"
                        className="obsidian-btn-primary min-h-[44px] px-4 text-xs cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4 text-[var(--obs-cyan)]" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </motion.form>
                  )}

                  {/* De-Boxed Hairline Task List */}
                  <ul className="divide-y divide-[var(--obs-hairline)] border-t border-[var(--obs-hairline)]">
                    {missions.map((m) => (
                      <li
                        key={m.id}
                        data-testid={`demo-mission-row-${m.id}`}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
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
                            <p
                              className={`text-sm sm:text-[15px] font-semibold ${
                                m.done ? 'line-through text-[var(--obs-ink-muted)]' : 'text-[var(--obs-ink)]'
                              }`}
                            >
                              {m.title}
                            </p>
                            <span className="font-mono text-[11px] text-[var(--obs-ink-muted)]">
                              {m.time} · {m.durationMin} min
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`demo-mission-focus-${m.id}`}
                          onClick={() => handleFocusHandoff(m)}
                          className="obsidian-btn-secondary min-h-[40px] px-3.5 text-[11px] shrink-0 cursor-pointer"
                        >
                          <Timer className="w-3.5 h-3.5 text-[var(--obs-signal)]" aria-hidden="true" />
                          <span>Focus</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Right Column: Clean Tonal Progress Summary (Zero Nested Mini-Boxes) */}
                <div className="lg:col-span-4 lg:pl-6 lg:border-l border-[var(--obs-hairline)] space-y-5">
                  <span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                    Today at a Glance
                  </span>
                  <dl className="divide-y divide-[var(--obs-hairline)]">
                    <div className="py-3 first:pt-0 flex items-baseline justify-between gap-2">
                      <dt className="text-sm text-[var(--obs-ink-2)]">Tasks completed</dt>
                      <dd className="font-mono text-sm font-bold tabular-nums text-[var(--obs-emerald)]">
                        {doneMissions} / {missions.length}
                      </dd>
                    </div>
                    <div className="py-3 flex items-baseline justify-between gap-2">
                      <dt className="text-sm text-[var(--obs-ink-2)]">Focus logged</dt>
                      <dd className="font-mono text-sm font-bold tabular-nums text-[var(--obs-cyan)]">
                        {Math.floor(focusTodayMin / 60)}h {String(focusTodayMin % 60).padStart(2, '0')}m
                      </dd>
                    </div>
                    <div className="py-3 last:pb-0 flex items-baseline justify-between gap-2">
                      <dt className="text-sm text-[var(--obs-ink-2)]">Habits done</dt>
                      <dd className="font-mono text-sm font-bold tabular-nums text-[var(--obs-ink)]">
                        {doneHabits} / {habits.length}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}

            {/* TAB 2: FOCUS REACTOR */}
            {activeTab === 'focus' && (
              <div className="grid gap-8 lg:grid-cols-12 items-center">
                <div className="lg:col-span-5 flex justify-center">
                  <FocusReactorInstrument
                    containerRef={reactorBoxRef}
                    mm={focusMm}
                    ss={focusSs}
                    progress={focusProgress}
                    running={focusRunning}
                    presetMin={focusPresetMin}
                    isDark={isDark}
                    reducedMotion={reducedMotion}
                  />
                </div>

                <div className="lg:col-span-7 space-y-5">
                  <div className="space-y-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--obs-cyan)]">
                      Active Focus Block
                    </span>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--obs-ink)]">
                      {armedTaskTitle}
                    </h3>
                    <p
                      data-testid="demo-focus-stats"
                      className="font-mono text-xs text-[var(--obs-ink-muted)] tabular-nums"
                    >
                      Today: {Math.floor(focusTodayMin / 60)}h {String(focusTodayMin % 60).padStart(2, '0')}m ·{' '}
                      {focusSessions} sessions
                    </p>
                  </div>

                  {/* Preset Switches */}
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
                            setIsDirty(true);
                            playInterfaceSound('toggle');
                          }}
                          className={`min-h-[40px] px-4 font-mono text-xs uppercase tracking-[0.12em] font-semibold cursor-pointer transition-colors ${
                            active
                              ? 'bg-[var(--obs-anchor-bg)] text-[var(--obs-anchor-ink)]'
                              : 'obsidian-surface text-[var(--obs-ink)] hover:bg-[var(--obs-plate-recess)]'
                          }`}
                        >
                          {min} min
                        </button>
                      );
                    })}
                  </div>

                  {/* Start / Pause / Reset */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      data-testid="demo-focus-toggle"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const next = !focusRunning;
                        if (next && focusRemainingSec === 0) {
                          setFocusRemainingSec(focusPresetMin * 60);
                        }
                        setFocusRunning(next);
                        setIsDirty(true);
                        playInterfaceSound(next ? 'focusStart' : 'toggle');
                        if (next) {
                          emitMechaVfx({
                            x: rect.left + rect.width * 0.5,
                            y: rect.top + rect.height * 0.5,
                            color: isDark ? '#0EE89A' : '#047857',
                            tier: 'ceremony',
                            sparkCount: 14,
                          });
                        }
                      }}
                      className="obsidian-btn-primary min-h-[44px] px-5 text-xs cursor-pointer"
                    >
                      {focusRunning ? (
                        <>
                          <Pause className="w-4 h-4 text-[var(--obs-signal)]" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 text-[var(--obs-emerald)]" aria-hidden="true" />
                          <span>{focusRemainingSec === 0 ? 'Start again' : 'Start Focus'}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      data-testid="demo-focus-reset"
                      onClick={() => {
                        setFocusRunning(false);
                        setFocusRemainingSec(focusPresetMin * 60);
                        playInterfaceSound('toggle');
                      }}
                      className="obsidian-btn-secondary min-h-[44px] px-4 text-xs cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[var(--obs-cyan)]" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: HABITS */}
            {activeTab === 'habits' && (
              <div className="grid gap-8 lg:grid-cols-12 items-start">
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em]">
                    <span className="text-[var(--obs-ink-muted)]">Daily Habits</span>
                    <span className="text-[var(--obs-emerald)] font-bold tabular-nums">
                      {doneHabits} / {habits.length} done
                    </span>
                  </div>
                  <ul className="divide-y divide-[var(--obs-hairline)] border-t border-[var(--obs-hairline)]">
                    {habits.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          data-testid={`demo-habit-${h.id}`}
                          aria-pressed={h.done}
                          onClick={(e) => handleToggleHabit(h.id, e)}
                          className="w-full flex items-center justify-between gap-3 py-3 text-left min-h-[46px] cursor-pointer hover:bg-[var(--obs-plate-recess)]/45 transition-colors px-1"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span className="obsidian-check" data-checked={h.done ? 'true' : 'false'} aria-hidden="true">
                              {h.done && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <span className="text-sm font-semibold text-[var(--obs-ink)] truncate">{h.name}</span>
                            <span className="hidden sm:inline font-mono text-[10.5px] text-[var(--obs-ink-muted)]">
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

                <div className="lg:col-span-5 lg:pl-6 lg:border-l border-[var(--obs-hairline)] space-y-4">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em]">
                    <span className="text-[var(--obs-ink-muted)]">Last 5 Weeks</span>
                    <span className="text-[var(--obs-emerald)] font-bold tabular-nums">
                      Today {doneHabits}/{habits.length}
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-7 gap-1.5 max-w-[272px]"
                    role="img"
                    aria-label={`Five-week habit consistency grid, today intensity ${todayHeat} of 4`}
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
                                ? 'var(--obs-hairline-strong)'
                                : isToday
                                  ? 'var(--obs-emerald)'
                                  : v >= 4
                                    ? 'var(--obs-cyan)'
                                    : 'var(--obs-signal)',
                            opacity: v === 0 ? 0.35 : 0.32 + v * 0.17,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* Clean Footer Action Strip */}
        <div className="px-5 sm:px-7 py-4 border-t border-[var(--obs-hairline)] flex items-center justify-end gap-3">
          <button
            type="button"
            data-testid="demo-enter-workspace"
            onClick={onLaunch}
            className="obsidian-btn-primary min-h-[42px] px-5 text-xs cursor-pointer"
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
