import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';

interface CoreSatellite {
  id: 'habits' | 'focus' | 'xp';
  code: string;
  label: string;
  value: string;
  centerPrimary: string;
  centerSub: string;
  telemetryLine: string;
  color: string;
  arcOffset: number;
  beamTarget: { x: number; y: number };
}

const SATELLITES: readonly CoreSatellite[] = [
  {
    id: 'habits',
    code: 'HAB-02',
    label: 'HABITS',
    value: '87%',
    centerPrimary: '87%',
    centerSub: '21-DAY STREAK',
    telemetryLine: 'HABIT ENGINE · 5/5 ANCHORS · VAULT 0.2ms',
    color: 'var(--vossan-core-cyan)',
    arcOffset: 54,
    beamTarget: { x: 86, y: 312 },
  },
  {
    id: 'focus',
    code: 'FOC-05',
    label: 'FOCUS',
    value: '2h14m',
    centerPrimary: '2h14m',
    centerSub: '4 DEEP SESSIONS',
    telemetryLine: 'CHRONO LOCK · ZERO DISTRACTION · NOMINAL',
    color: 'var(--signal-emerald)',
    arcOffset: 88,
    beamTarget: { x: 180, y: 326 },
  },
  {
    id: 'xp',
    code: 'XP-12',
    label: 'RANK',
    value: 'LVL 12',
    centerPrimary: 'LVL 12',
    centerSub: 'WAYFINDER · +320 XP',
    telemetryLine: 'DUAL-BALANCE XP · COMMITTED · +68% TO LV13',
    color: 'var(--vossan-core-signal)',
    arcOffset: 112,
    beamTarget: { x: 274, y: 312 },
  },
];

// Precomputed 60-tick azimuth degree ring for precision machined bezel (center 180,180)
const AZIMUTH_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 140 : isMajor ? 145 : 149;
  const r2 = 156;
  return {
    i,
    isCardinal,
    isMajor,
    x1: +(180 + Math.cos(rad) * r1).toFixed(2),
    y1: +(180 + Math.sin(rad) * r1).toFixed(2),
    x2: +(180 + Math.cos(rad) * r2).toFixed(2),
    y2: +(180 + Math.sin(rad) * r2).toFixed(2),
  };
});

// Pure-SVG outer tactical coordinate ring (replaces floating canvas particles with razor-sharp vector geometry)
const OUTER_COORD_TICKS = Array.from({ length: 24 }, (_, i) => {
  const rad = ((i * 15 - 90) * Math.PI) / 180;
  const isQuad = i % 6 === 0;
  const r1 = isQuad ? 186 : 191;
  const r2 = 197;
  return {
    i,
    isQuad,
    x1: +(210 + Math.cos(rad) * r1).toFixed(2),
    y1: +(210 + Math.sin(rad) * r1).toFixed(2),
    x2: +(210 + Math.cos(rad) * r2).toFixed(2),
    y2: +(210 + Math.sin(rad) * r2).toFixed(2),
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

/**
 * Open 2.5D Layered SVG + CSS Tactical HUD Centerpiece (Endfield × Mecha BREAK × FUI):
 * - Sits directly inside the Hangar Visor Stage with zero nested rectangular boxes or floating particle canvases
 * - Razor-sharp pure-SVG tactical coordinate rings replace cheap particle dots
 * - Theme-aware optical tokens (deep cobalt in Aerospace Ceramic Light Mode, luminous cryo-cyan in Dark Mode)
 * - 3 tactile mechanical channel lock-on switches that energize the radial instrument on hover or lock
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
        rawX.set(Math.max(-1, Math.min(1, nx)) * 7);
        rawY.set(Math.max(-1, Math.min(1, ny)) * 7);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [interactive, rawX, rawY]);

  const rotateY = useTransform(px, (v) => v * 0.6);
  const rotateX = useTransform(py, (v) => -v * 0.6);

  const activeSat = SATELLITES.find((s) => s.id === activeId) ?? null;
  const activeAccent = activeSat ? activeSat.color : 'var(--vossan-core-cyan)';

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[430px] flex flex-col items-center gap-3.5 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 960 }}
    >
      {/* Open Floating 2.5D Optical Instrument Assembly with Pure-SVG Tactical Coordinate Rings */}
      <div className="relative mx-auto w-full max-w-[304px] sm:max-w-[324px] aspect-square flex items-center justify-center">
        {/* Razor-sharp pure-SVG tactical coordinate rings (zero <canvas> particles) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 420 420"
          data-testid="command-core-coordinate-rings"
          className="pointer-events-none absolute -inset-5 w-[calc(100%+2.5rem)] h-[calc(100%+2.5rem)] opacity-75 dark:opacity-85"
        >
          {/* Outer calibrated coordinate halo */}
          <circle
            cx="210"
            cy="210"
            r="197"
            fill="none"
            stroke="var(--vossan-core-cyan)"
            strokeOpacity="0.18"
            strokeWidth="0.9"
            strokeDasharray="28 10 4 10"
          />
          <circle
            cx="210"
            cy="210"
            r="183"
            fill="none"
            stroke="var(--border-strong)"
            strokeOpacity="0.28"
            strokeWidth="0.75"
          />
          {/* 24 tactical degree ticks */}
          {OUTER_COORD_TICKS.map((t) => (
            <line
              key={t.i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isQuad ? 'var(--vossan-core-signal)' : 'var(--vossan-core-cyan)'}
              strokeWidth={t.isQuad ? '1.6' : '0.85'}
              strokeOpacity={t.isQuad ? '0.68' : '0.32'}
            />
          ))}
          {/* Corner registration brackets */}
          <path d="M 38 78 L 38 38 L 78 38" fill="none" stroke="var(--vossan-core-cyan)" strokeOpacity="0.32" strokeWidth="1" />
          <path d="M 342 38 L 382 38 L 382 78" fill="none" stroke="var(--vossan-core-cyan)" strokeOpacity="0.32" strokeWidth="1" />
          <path d="M 38 342 L 38 382 L 78 382" fill="none" stroke="var(--vossan-core-signal)" strokeOpacity="0.30" strokeWidth="1" />
          <path d="M 342 382 L 382 382 L 382 342" fill="none" stroke="var(--vossan-core-signal)" strokeOpacity="0.30" strokeWidth="1" />
          {/* Intercardinal corner bearing indices (zero collision with N/E/S/W) */}
          <text x="44" y="31" textAnchor="start" fill="var(--ink-muted)" fontSize="8" fontFamily="var(--font-mono)" letterSpacing="0.14em" opacity="0.72">315°</text>
          <text x="376" y="31" textAnchor="end" fill="var(--ink-muted)" fontSize="8" fontFamily="var(--font-mono)" letterSpacing="0.14em" opacity="0.72">045°</text>
          <text x="44" y="395" textAnchor="start" fill="var(--ink-muted)" fontSize="8" fontFamily="var(--font-mono)" letterSpacing="0.14em" opacity="0.65">225°</text>
          <text x="376" y="395" textAnchor="end" fill="var(--ink-muted)" fontSize="8" fontFamily="var(--font-mono)" letterSpacing="0.14em" opacity="0.65">135°</text>
        </svg>

        <motion.div
          className="w-full h-full relative z-10"
          style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
        >
          <svg
            viewBox="0 0 360 360"
            className="w-full h-full drop-shadow-[0_14px_28px_rgba(0,0,0,0.22)] dark:drop-shadow-[0_18px_38px_rgba(0,0,0,0.72)]"
            role="img"
            aria-label="Vossan tactical command core: interactive habits, focus, and rank telemetry"
          >
            <defs>
              <linearGradient id="vossanCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--vossan-core-signal)" />
                <stop offset="46%" stopColor="var(--vossan-core-cyan)" />
                <stop offset="100%" stopColor="var(--signal-emerald)" />
              </linearGradient>
              <linearGradient id="vossanBevelRing" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--vossan-core-bevel-hi)" stopOpacity="0.45" />
                <stop offset="45%" stopColor="var(--vossan-core-cyan)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--vossan-core-signal)" stopOpacity="0.40" />
              </linearGradient>
              <radialGradient id="vossanCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={activeAccent} stopOpacity="0.22" />
                <stop offset="56%" stopColor="var(--vossan-core-cyan)" stopOpacity="0.06" />
                <stop offset="100%" stopColor="var(--surface-canvas)" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="vossanLensWell" cx="50%" cy="34%" r="66%">
                <stop offset="0%" stopColor="var(--surface-elevated)" stopOpacity="0.98" />
                <stop offset="100%" stopColor="var(--surface-panel)" stopOpacity="0.98" />
              </radialGradient>
              <linearGradient id="vossanRadarWedge" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--vossan-core-cyan)" stopOpacity="0.28" />
                <stop offset="55%" stopColor="var(--vossan-core-cyan)" stopOpacity="0.08" />
                <stop offset="100%" stopColor="var(--vossan-core-cyan)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Volumetric Core Backlight */}
            <circle cx="180" cy="180" r="164" fill="url(#vossanCoreGlow)" />

            {/* 60-Tick Precision Azimuth Ring + Crisp N/E/S/W Markers */}
            <g>
              {AZIMUTH_TICKS.map((t) => (
                <line
                  key={t.i}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.isCardinal ? 'var(--vossan-core-signal)' : t.isMajor ? 'var(--mecha-tick-cardinal)' : 'var(--mecha-tick-major)'}
                  strokeWidth={t.isCardinal ? '2.4' : t.isMajor ? '1.4' : '0.9'}
                  strokeOpacity={t.isCardinal ? '0.95' : t.isMajor ? '0.82' : '0.45'}
                />
              ))}
              <text x="180" y="16" textAnchor="middle" fill="var(--vossan-core-signal)" fontSize="10" fontFamily="var(--font-mono)" fontWeight="700">N</text>
              <text x="348" y="184" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10" fontFamily="var(--font-mono)" fontWeight="600">E</text>
              <text x="180" y="352" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10" fontFamily="var(--font-mono)" fontWeight="600">S</text>
              <text x="12" y="184" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10" fontFamily="var(--font-mono)" fontWeight="600">W</text>
            </g>

            {/* Outer Machined Octagonal Armored Bezel */}
            <polygon
              points="126,30 234,30 330,126 330,234 234,330 126,330 30,234 30,126"
              fill="var(--surface-panel)"
              fillOpacity="0.62"
              stroke="url(#vossanBevelRing)"
              strokeWidth="2"
            />
            {/* Animated Optical Packet Trace */}
            <polygon
              points="126,30 234,30 330,126 330,234 234,330 126,330 30,234 30,126"
              fill="none"
              stroke={activeAccent}
              strokeWidth="2.5"
              strokeDasharray="44 236"
              className={reducedMotion ? undefined : 'mecha-packet-flow'}
              opacity="0.92"
            />

            {/* Rotating Conic Radar Sweep Wedge */}
            {!reducedMotion && (
              <g className="hud-orbit-slow" style={{ transformOrigin: '180px 180px' }}>
                <path d="M180 180 L180 42 A138 138 0 0 1 286 92 Z" fill="url(#vossanRadarWedge)" />
                <line x1="180" y1="180" x2="180" y2="42" stroke="var(--vossan-core-cyan)" strokeWidth="1.5" strokeOpacity="0.82" />
                <circle cx="180" cy="44" r="2.6" fill="var(--vossan-core-signal)" />
              </g>
            )}

            {/* Counter-Rotating Segmented Vernier Reticle */}
            <g className={reducedMotion ? undefined : 'hud-orbit-reverse'} style={{ transformOrigin: '180px 180px' }}>
              <circle
                cx="180"
                cy="180"
                r="124"
                fill="none"
                stroke="var(--vossan-core-cyan)"
                strokeOpacity="0.38"
                strokeWidth="1.2"
                strokeDasharray="16 10 4 10"
              />
              <circle
                cx="180"
                cy="180"
                r="112"
                fill="none"
                stroke="var(--border-strong)"
                strokeOpacity="0.58"
                strokeWidth="1"
                strokeDasharray="2 8"
              />
              <circle cx="290" cy="122" r="3" fill="var(--signal-emerald)" />
              <circle cx="70" cy="238" r="3" fill="var(--vossan-core-signal)" />
            </g>

            {/* Optical Lock-On Beams to Channel Switchgear */}
            {SATELLITES.map((sat) => {
              const isLocked = activeId === sat.id;
              return (
                <line
                  key={sat.id}
                  x1="180"
                  y1="180"
                  x2={sat.beamTarget.x}
                  y2={sat.beamTarget.y}
                  stroke={sat.color}
                  strokeWidth={isLocked ? '2.4' : '0.9'}
                  strokeOpacity={isLocked ? '0.95' : '0.20'}
                  strokeDasharray={isLocked ? '10 5' : '3 6'}
                  className={isLocked && !reducedMotion ? 'mecha-packet-flow' : undefined}
                />
              );
            })}

            {/* Recessed Central Optical Lens Housing */}
            <circle
              cx="180"
              cy="180"
              r="96"
              fill="url(#vossanLensWell)"
              stroke={activeAccent}
              strokeOpacity={activeSat ? '0.84' : '0.46'}
              strokeWidth="1.8"
            />
            <circle
              cx="180"
              cy="180"
              r="86"
              fill="none"
              stroke="var(--surface-subtle)"
              strokeWidth="8"
            />
            {/* Precision Energy Gauge Arc */}
            <path
              d="M106 223 A86 86 0 1 1 254 223"
              fill="none"
              stroke="url(#vossanCoreArc)"
              strokeWidth="8"
              strokeLinecap="butt"
              strokeDasharray="410"
              strokeDashoffset={activeSat ? activeSat.arcOffset : 76}
              style={{ transition: 'stroke-dashoffset 260ms cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
            {/* Inner Specular Glass Ring */}
            <circle
              cx="180"
              cy="180"
              r="74"
              fill="none"
              stroke="var(--vossan-core-cyan)"
              strokeWidth="1"
              strokeOpacity="0.34"
            />

            {/* Top Lock Diamond */}
            <polygon points="180,68 186,76 180,84 174,76" fill={activeSat ? activeSat.color : 'var(--vossan-core-signal)'} />

            {/* Crisp High-Legibility Center Telemetry Readout */}
            <text
              x="180"
              y="148"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="10.5"
              fontWeight="700"
              letterSpacing="0.18em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.code : 'VOSSAN OS'}
            </text>
            <text
              x="180"
              y="188"
              textAnchor="middle"
              fill={activeSat ? activeSat.color : 'var(--ink-primary)'}
              fontSize={activeSat ? '36' : '32'}
              fontWeight="800"
              letterSpacing="0.04em"
              fontFamily="var(--font-display)"
            >
              {activeSat ? activeSat.centerPrimary : 'READY'}
            </text>
            <text
              x="180"
              y="214"
              textAnchor="middle"
              fill="var(--ink-secondary)"
              fontSize="10.5"
              fontWeight="600"
              letterSpacing="0.10em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.centerSub : 'HABITS · FOCUS · XP'}
            </text>
            <text
              x="180"
              y="246"
              textAnchor="middle"
              fill="var(--signal-emerald)"
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.14em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? 'CHANNEL LOCKED' : 'LOCAL VAULT 0.2ms'}
            </text>
          </svg>
        </motion.div>
      </div>

      {/* Tactile Mechanical Channel Lock-On Switchgear */}
      <div className="relative z-20 w-full grid grid-cols-3 gap-2">
        {SATELLITES.map((sat) => {
          const locked = activeId === sat.id;
          return (
            <button
              key={sat.id}
              type="button"
              data-locked={locked ? 'true' : 'false'}
              data-active={locked ? 'true' : 'false'}
              data-testid={`core-satellite-${sat.id}`}
              aria-pressed={locked}
              onClick={() => setLockedId((prev) => (prev === sat.id ? null : sat.id))}
              onMouseEnter={() => setHoverId(sat.id)}
              onMouseLeave={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
              onFocus={() => setHoverId(sat.id)}
              onBlur={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
              className="vossan-switch vossan-interactive group px-2.5 py-2.5 text-left cursor-pointer"
              style={{
                borderColor: locked ? sat.color : undefined,
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] transition-opacity"
                style={{
                  backgroundColor: sat.color,
                  opacity: locked ? 1 : 0.62,
                  boxShadow: locked ? `0 0 10px ${sat.color}` : undefined,
                }}
              />
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9.5px] font-bold tracking-[0.14em] text-[var(--ink-secondary)]">
                  {sat.label}
                </span>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-[1px]"
                  style={{
                    backgroundColor: sat.color,
                    boxShadow: locked ? `0 0 8px ${sat.color}` : undefined,
                  }}
                />
              </div>
              <p
                className="mt-1.5 font-display text-[16px] font-bold tabular-nums leading-none"
                style={{ color: locked ? sat.color : 'var(--ink-primary)' }}
              >
                {sat.value}
              </p>
              <span className="mt-1 block font-mono text-[8.5px] tracking-[0.12em] text-[var(--ink-muted)]">
                {sat.code}
              </span>
            </button>
          );
        })}
      </div>

      {/* Recessed Live Vault Telemetry Bus Strip */}
      <div
        data-testid="core-telemetry-strip"
        className="vossan-well w-full px-3 py-1.5 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.12em] uppercase"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate text-[var(--ink-secondary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeSat ? activeSat.color : 'var(--signal-emerald)',
              boxShadow: `0 0 6px ${activeSat ? activeSat.color : 'var(--signal-emerald)'}`,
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
            className="shrink-0 font-mono text-[9.5px] font-bold text-[var(--vossan-core-cyan)] hover:underline cursor-pointer"
          >
            RESET
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
