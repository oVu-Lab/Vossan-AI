import React, { Suspense, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { CornerBrackets } from '../design-system/CornerBrackets';
import { MechaArmorClamps } from '../design-system/MechaArmorClamps';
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
  depth: number;
  angle: number;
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
    depth: 1,
    angle: -34,
    beamTarget: { x: 266, y: 88 },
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
    depth: 0.72,
    angle: 100,
    beamTarget: { x: 136, y: 286 },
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
    depth: 0.85,
    angle: 208,
    beamTarget: { x: 48, y: 98 },
  },
];

// Precomputed 60-tick azimuth degree ring for precision mecha bezel
const AZIMUTH_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 130 : isMajor ? 134 : 138;
  const r2 = 144;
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

const SatelliteButton: React.FC<{
  sat: CoreSatellite;
  locked: boolean;
  onLock: (id: CoreSatellite['id']) => void;
  px: ReturnType<typeof useSpring>;
  py: ReturnType<typeof useSpring>;
}> = ({ sat, locked, onLock, px, py }) => {
  const x = useTransform(px, (v) => v * sat.depth);
  const y = useTransform(py, (v) => v * sat.depth);
  const rad = (sat.angle * Math.PI) / 180;
  const left = 50 + Math.cos(rad) * 43;
  const top = 50 + Math.sin(rad) * 43;

  return (
    <motion.div className="absolute z-20" style={{ left: `${left}%`, top: `${top}%`, x, y }}>
      <div className="-translate-x-1/2 -translate-y-1/2">
        <button
          type="button"
          data-locked={locked ? 'true' : 'false'}
          data-testid={`core-satellite-${sat.id}`}
          aria-pressed={locked}
          onClick={() => onLock(sat.id)}
          onMouseEnter={() => onLock(sat.id)}
          onFocus={() => onLock(sat.id)}
          className={`group mecha-frame mecha-cut-sm relative pl-4 pr-3.5 py-2.5 min-w-[118px] text-left cursor-pointer transition-transform duration-150 ${
            locked ? 'scale-[1.06]' : 'hover:scale-[1.03]'
          }`}
          style={{
            ['--mecha-border' as string]: locked
              ? `linear-gradient(135deg, ${sat.color} 0%, rgba(239, 251, 255, 0.52) 55%, ${sat.color} 100%)`
              : undefined,
          }}
        >
          {/* Left glowing optical indicator blade */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[2px] top-[5px] bottom-[5px] w-[3px]"
            style={{
              backgroundColor: sat.color,
              boxShadow: locked ? `0 0 10px ${sat.color}` : `0 0 4px ${sat.color}`,
              opacity: locked ? 1 : 0.72,
            }}
          />
          <CornerBrackets color={sat.color} size={6} allFour={locked} snapOnHover inset={2} />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9.5px] font-semibold tracking-[0.16em] text-[var(--ink-secondary)]">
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
          <p className="mt-0.5 font-hud font-bold text-base tabular-nums" style={{ color: sat.color }}>
            {sat.value}
          </p>
        </button>
      </div>
    </motion.div>
  );
};

/**
 * Interactive 3D Mecha Holographic Command Core:
 * - Heavy machined obsidian-and-steel outer bezel frame with MechaArmorClamps
 * - 60-tick precision azimuth degree ring + N/E/S/W notches + counter-rotating dashed reticle
 * - Vivid rotating hue-shifted #2CE8FF -> #2575FF conic radar sweep wedge + double-hexagon reactor heart
 * - 3 sculpted beveled satellite trigger plates with left glowing indicator blades
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const desktopFine = useMediaQuery('(min-width: 1024px) and (pointer: fine)');
  const interactive = desktopFine && !reducedMotion;
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<CoreSatellite['id'] | null>(null);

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
        rawX.set(Math.max(-1, Math.min(1, nx)) * 10);
        rawY.set(Math.max(-1, Math.min(1, ny)) * 10);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [interactive, rawX, rawY]);

  const rotateY = useTransform(px, (v) => v * 0.75);
  const rotateX = useTransform(py, (v) => -v * 0.75);

  const activeSat = SATELLITES.find((s) => s.id === activeId) ?? null;

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[448px] flex flex-col items-center gap-3 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 900 }}
    >
      {/* Heavy Machined Obsidian-and-Steel Outer Bezel Frame */}
      <div className="mecha-frame mecha-cut-lg mecha-frame-hero relative w-full p-2.5 sm:p-3">
        <MechaArmorClamps chamfer="lg" hero />
        <span
          aria-hidden="true"
          className="mecha-vent-hatch pointer-events-none absolute top-[3px] right-[32px] h-[10px] w-24 z-10"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[7px] left-[22px] font-mono text-[9px] tracking-[0.18em] uppercase text-[var(--ink-muted)] z-10 select-none"
        >
          CORE // MK-IV
        </span>

        <div className="relative w-full aspect-square">
          <div aria-hidden="true" className="mecha-recess-bay pointer-events-none absolute inset-0" />
          {interactive && <IdleParticles />}

          <motion.div
            className="absolute inset-0 z-10"
            style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
          >
            <svg
              viewBox="0 0 320 320"
              className="absolute inset-[4%] w-[92%] h-[92%]"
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
                  <stop offset="0%" stopColor={activeSat ? activeSat.color : '#2CE8FF'} stopOpacity="0.32" />
                  <stop offset="60%" stopColor="#2575FF" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="#1858E8" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="vossanRadarWedge" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#2CE8FF" stopOpacity="0.64" />
                  <stop offset="48%" stopColor="#2575FF" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#1858E8" stopOpacity="0" />
                </linearGradient>
              </defs>

              <circle cx="160" cy="160" r="150" fill="url(#vossanCoreGlow)" />

              {/* 60-Tick Precision Azimuth Degree Ring + N/E/S/W Notches */}
              <g>
                {AZIMUTH_TICKS.map((t) => (
                  <line
                    key={t.i}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={t.isCardinal ? '#2CE8FF' : t.isMajor ? 'var(--mecha-tick-cardinal)' : 'var(--mecha-tick-major)'}
                    strokeWidth={t.isCardinal ? '2.4' : t.isMajor ? '1.45' : '0.95'}
                    strokeOpacity={t.isCardinal ? '0.98' : t.isMajor ? '0.92' : '0.68'}
                  />
                ))}
                <text x="160" y="13" textAnchor="middle" fill="#2CE8FF" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="700">N</text>
                <text x="309" y="163" textAnchor="middle" fill="var(--ink-muted)" fontSize="7.5" fontFamily="var(--font-mono)">E</text>
                <text x="160" y="314" textAnchor="middle" fill="var(--ink-muted)" fontSize="7.5" fontFamily="var(--font-mono)">S</text>
                <text x="11" y="163" textAnchor="middle" fill="var(--ink-muted)" fontSize="7.5" fontFamily="var(--font-mono)">W</text>
              </g>

              {/* Outer octagonal mecha armor perimeter + optical packet trace */}
              <polygon
                points="112,24 208,24 296,112 296,208 208,296 112,296 24,208 24,112"
                fill="var(--surface-panel)"
                fillOpacity="0.92"
                stroke="var(--border-strong)"
                strokeWidth="1.4"
              />
              <polygon
                points="112,24 208,24 296,112 296,208 208,296 112,296 24,208 24,112"
                fill="none"
                stroke={activeSat ? activeSat.color : '#2CE8FF'}
                strokeWidth="2.2"
                strokeDasharray="38 202"
                className={reducedMotion ? undefined : 'mecha-packet-flow'}
                opacity="0.95"
              />

              {/* Rotating vivid hue-shifted #2CE8FF -> #2575FF conic radar sweep wedge */}
              {!reducedMotion && (
                <g className="hud-orbit-slow" style={{ transformOrigin: '160px 160px' }}>
                  <path d="M160 160 L160 34 A126 126 0 0 1 258 82 Z" fill="url(#vossanRadarWedge)" />
                  <line x1="160" y1="160" x2="160" y2="34" stroke="#2CE8FF" strokeWidth="1.8" strokeOpacity="0.92" />
                  <circle cx="160" cy="36" r="2.5" fill="#EFFBFF" />
                </g>
              )}

              {/* Counter-rotating dashed optical reticle */}
              <g className={reducedMotion ? undefined : 'hud-orbit-reverse'} style={{ transformOrigin: '160px 160px' }}>
                <circle
                  cx="160"
                  cy="160"
                  r="112"
                  fill="none"
                  stroke="#2CE8FF"
                  strokeOpacity="0.38"
                  strokeWidth="1"
                  strokeDasharray="8 6"
                />
                <polygon
                  points="160,46 258,103 258,217 160,274 62,217 62,103"
                  fill="none"
                  stroke="var(--border-strong)"
                  strokeWidth="1.1"
                  strokeDasharray="6 6"
                />
                <circle cx="258" cy="103" r="2.6" fill="var(--signal-emerald)" />
                <circle cx="62" cy="217" r="2.6" fill="#2CE8FF" />
              </g>

              {/* Satellite optical lock-on beams to center core */}
              {SATELLITES.map((sat) => {
                const isLocked = activeId === sat.id;
                return (
                  <g key={sat.id}>
                    <line
                      x1="160"
                      y1="160"
                      x2={sat.beamTarget.x}
                      y2={sat.beamTarget.y}
                      stroke={sat.color}
                      strokeWidth={isLocked ? '2.4' : '0.85'}
                      strokeOpacity={isLocked ? '0.96' : '0.22'}
                      strokeDasharray={isLocked ? '12 6' : '2 6'}
                      className={isLocked && !reducedMotion ? 'mecha-packet-flow' : undefined}
                    />
                  </g>
                );
              })}

              {/* Inner double-hexagon glowing reactor heart */}
              <polygon
                points="160,68 239,114 239,206 160,252 81,206 81,114"
                fill="var(--surface-elevated)"
                stroke={activeSat ? activeSat.color : '#2575FF'}
                strokeWidth="1.6"
                strokeOpacity="0.82"
              />
              <polygon
                points="160,78 231,119 231,201 160,242 89,201 89,119"
                fill="none"
                stroke="#2CE8FF"
                strokeWidth="0.9"
                strokeOpacity="0.42"
              />

              {/* Core status arc */}
              <circle cx="160" cy="160" r="82" fill="none" stroke="var(--surface-subtle)" strokeWidth="7" />
              <path d="M90 201 A82 82 0 1 1 230 201" fill="none" stroke="url(#vossanCoreArc)" strokeWidth="7.5" />

              {/* Top lock diamond + tactical vermilion armed pip */}
              <polygon points="160,56 166,64 160,72 154,64" fill={activeSat ? activeSat.color : '#2CE8FF'} />
              <rect x="158" y="254" width="4" height="4" fill="var(--signal-tactical)" />

              {/* Dynamic center Orbitron readout */}
              <text
                x="160"
                y="153"
                textAnchor="middle"
                fill={activeSat ? activeSat.color : 'var(--ink-primary)'}
                fontSize={activeSat ? '28' : '20'}
                fontWeight="700"
                letterSpacing="0.06em"
                fontFamily="var(--font-hud)"
              >
                {activeSat ? activeSat.centerPrimary : 'CALIBRATE'}
              </text>
              <text
                x="160"
                y="177"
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
                y="218"
                textAnchor="middle"
                fill="var(--signal-emerald)"
                fontSize="8.2"
                letterSpacing="0.14em"
                fontFamily="var(--font-mono)"
              >
                {activeSat ? `LOCK // ${activeSat.code}` : 'CLICK SATELLITE TO LOCK'}
              </text>
            </svg>

            {SATELLITES.map((sat) => (
              <SatelliteButton
                key={sat.id}
                sat={sat}
                locked={activeId === sat.id}
                onLock={(id) => setActiveId(id)}
                px={px}
                py={py}
              />
            ))}
          </motion.div>
        </div>
      </div>

      {/* Live Vault Telemetry Bus Strip reacting to locked satellite */}
      <div
        data-testid="core-telemetry-strip"
        className="w-full mecha-frame mecha-cut-xs px-3 py-2 flex items-center justify-between gap-2 font-mono text-[10.5px] tracking-[0.12em] uppercase"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate text-[var(--ink-primary)]">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0"
            style={{
              backgroundColor: activeSat ? activeSat.color : 'var(--signal-emerald)',
              boxShadow: `0 0 7px ${activeSat ? activeSat.color : 'var(--signal-emerald)'}`,
            }}
          />
          <span className="truncate">
            {activeSat ? activeSat.telemetryLine : 'VAULT 0.2ms · LOCAL INDEXEDDB · E2EE READY'}
          </span>
        </span>
        {activeSat && (
          <button
            type="button"
            onClick={() => setActiveId(null)}
            className="mecha-keycap shrink-0 px-2 py-0.5 text-[10px] text-[var(--ink-primary)] cursor-pointer"
          >
            [RESET]
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
