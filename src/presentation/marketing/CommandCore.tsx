import React, { Suspense, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';

const ParticleField = React.lazy(() => import('./ParticleField'));

interface CoreSatellite {
  id: 'habits' | 'focus' | 'xp';
  code: string;
  label: string;
  value: string;
  centerPrimary: string;
  centerSub: string;
  telemetryLine: string;
  color: string;
  beamTarget: { x: number; y: number };
}

const SATELLITES: readonly CoreSatellite[] = [
  {
    id: 'habits',
    code: 'HAB-02',
    label: 'HABITS',
    value: '87%',
    centerPrimary: '87%',
    centerSub: 'HABIT LOCK · 21D STREAK',
    telemetryLine: 'HABIT ENGINE · 5/5 ANCHORS · VAULT 0.2ms',
    color: '#2CE8FF',
    beamTarget: { x: 82, y: 274 },
  },
  {
    id: 'focus',
    code: 'FOC-05',
    label: 'FOCUS',
    value: '2h14m',
    centerPrimary: '2h14m',
    centerSub: 'FLOW ENGAGED · 4 SESSIONS',
    telemetryLine: 'CHRONO LOCK · ZERO DISTRACTION · NOMINAL',
    color: 'var(--signal-emerald)',
    beamTarget: { x: 160, y: 292 },
  },
  {
    id: 'xp',
    code: 'XP-12',
    label: 'XP',
    value: 'LVL 12',
    centerPrimary: 'LVL 12',
    centerSub: 'RANK: WAYFINDER · +320 XP',
    telemetryLine: 'DUAL-BALANCE XP · COMMITTED · +68% TO LV13',
    color: 'var(--highlight-primary)',
    beamTarget: { x: 238, y: 274 },
  },
];

// Precomputed 60-tick azimuth degree ring for precision bezel
const AZIMUTH_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 124 : isMajor ? 128 : 132;
  const r2 = 138;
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

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    setMatches(media.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** Desktop-only neural circuit field, requested after the browser is idle. */
const IdleParticles: React.FC = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 2200 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setReady(true), 1000);
    return () => window.clearTimeout(t);
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <ParticleField />
    </Suspense>
  );
};

/**
 * Interactive Flagship Obsidian Avionics Command Core:
 * - Sleek single-rim octagonal obsidian housing (zero double-clamp clutter)
 * - Unobstructed 60-tick azimuth compass ring (N/E/S/W clear of all controls)
 * - Docked 3-channel satellite telemetry rail below the dial that fires animated optical lock beams
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const desktopFine = useMediaQuery('(min-width: 1024px) and (pointer: fine)');
  const interactive = desktopFine && !reducedMotion;
  const rootRef = useRef<HTMLDivElement>(null);
  const [lockedId, setLockedId] = useState<CoreSatellite['id'] | null>(null);
  const [hoverId, setHoverId] = useState<CoreSatellite['id'] | null>(null);
  const activeId = lockedId ?? hoverId;

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 180, damping: 28 });
  const py = useSpring(rawY, { stiffness: 180, damping: 28 });

  useEffect(() => {
    if (!interactive) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        rawX.set(Math.max(-1, Math.min(1, nx)) * 8);
        rawY.set(Math.max(-1, Math.min(1, ny)) * 8);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [interactive, rawX, rawY]);

  const rotateY = useTransform(px, (v) => v * 0.65);
  const rotateX = useTransform(py, (v) => -v * 0.65);

  const activeSat = SATELLITES.find((s) => s.id === activeId) ?? null;

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[440px] flex flex-col items-center gap-3 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 900 }}
    >
      {/* Sleek Single-Rim Obsidian Avionics Chassis */}
      <div className="relative w-full chamfer-md border border-[rgba(205,224,248,0.18)] bg-[var(--surface-panel)] dark:bg-[#06080E] p-3.5 sm:p-4 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Crisp 1.5px top cryo-cyan optical hairline */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[1.5px]"
          style={{
            background: 'linear-gradient(90deg, transparent 4%, #1858E8 24%, #2CE8FF 52%, #2575FF 76%, transparent 96%)',
          }}
        />

        {/* Top Chassis Header Bar */}
        <div className="relative z-10 flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--border-subtle)]/70">
          <span className="font-mono text-[9.5px] font-semibold tracking-[0.18em] uppercase text-[var(--ink-secondary)]">
            CORE // LOCAL-FIRST HUD
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)] shadow-[0_0_6px_var(--signal-emerald)]" />
            {activeSat ? activeSat.code : 'NOMINAL'}
          </span>
        </div>

        {/* Unobstructed Central Avionics Dial */}
        <div className="relative mx-auto w-full max-w-[332px] aspect-square flex items-center justify-center">
          {interactive && <IdleParticles />}

          <motion.div
            className="w-full h-full relative z-10"
            style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
          >
            <svg
              viewBox="0 0 320 320"
              className="w-full h-full"
              role="img"
              aria-label="Vossan tactical command core: interactive habits, focus, and XP telemetry"
            >
              <defs>
                <linearGradient id="vossanCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#EFFBFF" />
                  <stop offset="32%" stopColor="#2CE8FF" />
                  <stop offset="72%" stopColor="#2575FF" />
                  <stop offset="100%" stopColor="#0EE89A" />
                </linearGradient>
                <radialGradient id="vossanCoreGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={activeSat ? activeSat.color : '#2CE8FF'} stopOpacity="0.26" />
                  <stop offset="58%" stopColor="#2575FF" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#1858E8" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="vossanRadarWedge" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#2CE8FF" stopOpacity="0.48" />
                  <stop offset="50%" stopColor="#2575FF" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#1858E8" stopOpacity="0" />
                </linearGradient>
              </defs>

              <circle cx="160" cy="160" r="144" fill="url(#vossanCoreGlow)" />

              {/* 60-Tick Precision Azimuth Degree Ring + Unobstructed N/E/S/W Compass */}
              <g>
                {AZIMUTH_TICKS.map((t) => (
                  <line
                    key={t.i}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={t.isCardinal ? '#2CE8FF' : t.isMajor ? 'var(--mecha-tick-cardinal)' : 'var(--mecha-tick-major)'}
                    strokeWidth={t.isCardinal ? '2.2' : t.isMajor ? '1.35' : '0.85'}
                    strokeOpacity={t.isCardinal ? '0.96' : t.isMajor ? '0.85' : '0.55'}
                  />
                ))}
                <text x="160" y="14" textAnchor="middle" fill="#2CE8FF" fontSize="8" fontFamily="var(--font-mono)" fontWeight="700">N</text>
                <text x="308" y="163" textAnchor="middle" fill="var(--ink-secondary)" fontSize="8" fontFamily="var(--font-mono)">E</text>
                <text x="160" y="313" textAnchor="middle" fill="var(--ink-secondary)" fontSize="8" fontFamily="var(--font-mono)">S</text>
                <text x="12" y="163" textAnchor="middle" fill="var(--ink-secondary)" fontSize="8" fontFamily="var(--font-mono)">W</text>
              </g>

              {/* Outer octagonal armor perimeter + optical packet trace */}
              <polygon
                points="114,28 206,28 292,114 292,206 206,292 114,292 28,206 28,114"
                fill="var(--surface-panel)"
                fillOpacity="0.86"
                stroke="var(--border-strong)"
                strokeWidth="1.2"
              />
              <polygon
                points="114,28 206,28 292,114 292,206 206,292 114,292 28,206 28,114"
                fill="none"
                stroke={activeSat ? activeSat.color : '#2CE8FF'}
                strokeWidth="2"
                strokeDasharray="34 206"
                className={reducedMotion ? undefined : 'mecha-packet-flow'}
                opacity="0.92"
              />

              {/* Rotating hue-shifted conic radar sweep wedge */}
              {!reducedMotion && (
                <g className="hud-orbit-slow" style={{ transformOrigin: '160px 160px' }}>
                  <path d="M160 160 L160 38 A122 122 0 0 1 254 84 Z" fill="url(#vossanRadarWedge)" />
                  <line x1="160" y1="160" x2="160" y2="38" stroke="#2CE8FF" strokeWidth="1.6" strokeOpacity="0.88" />
                  <circle cx="160" cy="40" r="2.2" fill="#EFFBFF" />
                </g>
              )}

              {/* Counter-rotating dashed optical reticle */}
              <g className={reducedMotion ? undefined : 'hud-orbit-reverse'} style={{ transformOrigin: '160px 160px' }}>
                <circle
                  cx="160"
                  cy="160"
                  r="108"
                  fill="none"
                  stroke="#2CE8FF"
                  strokeOpacity="0.32"
                  strokeWidth="1"
                  strokeDasharray="8 6"
                />
                <polygon
                  points="160,50 255,105 255,215 160,270 65,215 65,105"
                  fill="none"
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                  strokeDasharray="5 6"
                />
                <circle cx="255" cy="105" r="2.4" fill="var(--signal-emerald)" />
                <circle cx="65" cy="215" r="2.4" fill="#2CE8FF" />
              </g>

              {/* Optical lock-on beams down to the docked satellite rail */}
              {SATELLITES.map((sat) => {
                const isLocked = activeId === sat.id;
                return (
                  <line
                    key={sat.id}
                    x1="160"
                    y1="160"
                    x2={sat.beamTarget.x}
                    y2={sat.beamTarget.y}
                    stroke={sat.color}
                    strokeWidth={isLocked ? '2.4' : '0.8'}
                    strokeOpacity={isLocked ? '0.96' : '0.18'}
                    strokeDasharray={isLocked ? '10 5' : '2 6'}
                    className={isLocked && !reducedMotion ? 'mecha-packet-flow' : undefined}
                  />
                );
              })}

              {/* Inner double-hexagon glowing reactor heart */}
              <polygon
                points="160,72 236,116 236,204 160,248 84,204 84,116"
                fill="var(--surface-elevated)"
                stroke={activeSat ? activeSat.color : '#2575FF'}
                strokeWidth="1.5"
                strokeOpacity="0.82"
              />
              <polygon
                points="160,82 228,121 228,199 160,238 92,199 92,121"
                fill="none"
                stroke="#2CE8FF"
                strokeWidth="0.85"
                strokeOpacity="0.38"
              />

              {/* Core status arc */}
              <circle cx="160" cy="160" r="78" fill="none" stroke="var(--surface-subtle)" strokeWidth="6.5" />
              <path d="M93 199 A78 78 0 1 1 227 199" fill="none" stroke="url(#vossanCoreArc)" strokeWidth="7" />

              {/* Top lock diamond */}
              <polygon points="160,60 165,67 160,74 155,67" fill={activeSat ? activeSat.color : '#2CE8FF'} />

              {/* Dynamic center readout */}
              <text
                x="160"
                y="154"
                textAnchor="middle"
                fill={activeSat ? activeSat.color : 'var(--ink-primary)'}
                fontSize={activeSat ? '26' : '19'}
                fontWeight="700"
                letterSpacing="0.06em"
                fontFamily="var(--font-display)"
              >
                {activeSat ? activeSat.centerPrimary : 'CALIBRATE'}
              </text>
              <text
                x="160"
                y="176"
                textAnchor="middle"
                fill="var(--ink-secondary)"
                fontSize="6.8"
                letterSpacing="0.06em"
                fontFamily="var(--font-mono)"
              >
                {activeSat ? activeSat.centerSub : 'GOALS · HABITS · PLAN · FOCUS'}
              </text>
              <text
                x="160"
                y="214"
                textAnchor="middle"
                fill="var(--signal-emerald)"
                fontSize="7.8"
                letterSpacing="0.14em"
                fontFamily="var(--font-mono)"
              >
                {activeSat ? `LOCK // ${activeSat.code}` : 'SELECT CHANNEL BELOW'}
              </text>
            </svg>
          </motion.div>
        </div>

        {/* Docked 3-Channel Interactive Satellite Telemetry Rail (Zero Compass Overlap) */}
        <div className="relative z-20 mt-3 grid grid-cols-3 gap-2">
          {SATELLITES.map((sat) => {
            const locked = activeId === sat.id;
            return (
              <button
                key={sat.id}
                type="button"
                data-locked={locked ? 'true' : 'false'}
                data-testid={`core-satellite-${sat.id}`}
                aria-pressed={locked}
                onClick={() => setLockedId((prev) => (prev === sat.id ? null : sat.id))}
                onMouseEnter={() => setHoverId(sat.id)}
                onMouseLeave={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
                onFocus={() => setHoverId(sat.id)}
                onBlur={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
                className={`group relative chamfer-xs border px-2.5 py-2 text-left transition-all duration-150 cursor-pointer ${
                  locked
                    ? 'bg-[var(--surface-elevated)] dark:bg-[#0D1422] shadow-[0_0_16px_rgba(44,232,255,0.16)]'
                    : 'bg-[var(--surface-panel-quiet)] dark:bg-[#080B12] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
                style={{
                  borderColor: locked ? sat.color : undefined,
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] transition-opacity"
                  style={{
                    backgroundColor: sat.color,
                    opacity: locked ? 1 : 0.45,
                  }}
                />
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[9px] font-semibold tracking-[0.14em] text-[var(--ink-secondary)]">
                    {sat.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0"
                    style={{
                      backgroundColor: sat.color,
                      boxShadow: locked ? `0 0 8px ${sat.color}` : undefined,
                    }}
                  />
                </div>
                <p
                  className="mt-1 font-display text-[15px] font-bold tabular-nums leading-none"
                  style={{ color: locked ? sat.color : 'var(--ink-primary)' }}
                >
                  {sat.value}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Vault Telemetry Bus Strip reacting to locked satellite */}
      <div
        data-testid="core-telemetry-strip"
        className="w-full chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)]/90 dark:bg-[#06090F] px-3 py-2 flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.12em] uppercase"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate text-[var(--ink-secondary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeSat ? activeSat.color : 'var(--signal-emerald)',
              boxShadow: `0 0 7px ${activeSat ? activeSat.color : 'var(--signal-emerald)'}`,
            }}
          />
          <span className="truncate text-[var(--ink-primary)]">
            {activeSat ? activeSat.telemetryLine : 'VAULT 0.2ms · LOCAL INDEXEDDB · E2EE READY'}
          </span>
        </span>
        {activeSat && (
          <button
            type="button"
            onClick={() => { setLockedId(null); setHoverId(null); }}
            className="shrink-0 font-mono text-[9.5px] text-[var(--accent-strong)] dark:text-[#2CE8FF] hover:underline cursor-pointer"
          >
            RESET
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
