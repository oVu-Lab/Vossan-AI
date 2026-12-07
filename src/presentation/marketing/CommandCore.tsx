import React, { Suspense, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { CornerBrackets } from '../design-system/CornerBrackets';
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
    color: 'var(--accent-primary)',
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
          className={`group mecha-frame mecha-cut-sm px-3 py-2 min-w-[104px] text-left cursor-pointer transition-transform duration-150 ${
            locked ? 'scale-[1.04]' : 'hover:scale-[1.03]'
          }`}
          style={{
            ['--mecha-border' as string]: locked
              ? `linear-gradient(135deg, ${sat.color} 0%, rgba(242, 245, 249, 0.35) 55%, ${sat.color} 100%)`
              : undefined,
          }}
        >
          <CornerBrackets color={sat.color} size={6} snapOnHover inset={2} />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9.5px] tracking-[0.16em] text-[var(--ink-secondary)]">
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
 * Interactive 3D Mecha Command Core:
 * - True 3D perspective tilt (perspective 900px rotateX/Y) tracking desktop pointer
 * - Multi-ring polygonal rotor + radar sweep wedge + animated SVG optical data-packet traces
 * - 3 clickable/hoverable angular satellite modules that lock targeting crosshairs, fire a
 *   beam to the center core, and dynamically switch center readout + bottom telemetry strip.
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
      className={`relative mx-auto w-full max-w-[440px] flex flex-col items-center gap-3 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 900 }}
    >
      <div className="relative w-full aspect-square">
        {interactive && <IdleParticles />}

        <motion.div
          className="absolute inset-0"
          style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
        >
          <svg
            viewBox="0 0 320 320"
            className="absolute inset-[7%] w-[86%] h-[86%]"
            role="img"
            aria-label="Vossan tactical command core: interactive habits, focus, and XP telemetry"
          >
            <defs>
              <linearGradient id="vossanCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8CC5FF" />
                <stop offset="48%" stopColor="var(--accent-primary)" />
                <stop offset="100%" stopColor="var(--signal-emerald)" />
              </linearGradient>
              <radialGradient id="vossanCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={activeSat ? activeSat.color : 'var(--accent-primary)'} stopOpacity="0.26" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="vossanRadarWedge" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8CC5FF" stopOpacity="0.34" />
                <stop offset="55%" stopColor="#2E8BFF" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#2E8BFF" stopOpacity="0" />
              </linearGradient>
            </defs>

            <circle cx="160" cy="160" r="148" fill="url(#vossanCoreGlow)" />

            {/* Outer octagonal mecha armor perimeter + optical packet trace */}
            <polygon
              points="110,16 210,16 304,110 304,210 210,304 110,304 16,210 16,110"
              fill="var(--surface-panel)"
              fillOpacity="0.92"
              stroke="var(--border-strong)"
              strokeWidth="1.4"
            />
            <polygon
              points="110,16 210,16 304,110 304,210 210,304 110,304 16,210 16,110"
              fill="none"
              stroke={activeSat ? activeSat.color : '#8CC5FF'}
              strokeWidth="2"
              strokeDasharray="36 204"
              className={reducedMotion ? undefined : 'mecha-packet-flow'}
              opacity="0.9"
            />

            {/* Rotating sapphire-ice radar sweep wedge */}
            {!reducedMotion && (
              <g className="hud-orbit-slow" style={{ transformOrigin: '160px 160px' }}>
                <path d="M160 160 L160 32 A128 128 0 0 1 250 70 Z" fill="url(#vossanRadarWedge)" />
                <line x1="160" y1="160" x2="160" y2="32" stroke="#8CC5FF" strokeWidth="1.5" strokeOpacity="0.82" />
                <circle cx="160" cy="34" r="2.2" fill="#F0F6FF" opacity="0.92" />
              </g>
            )}

            {/* Inner counter-rotating polygonal rotor */}
            <g className={reducedMotion ? undefined : 'hud-orbit-reverse'} style={{ transformOrigin: '160px 160px' }}>
              <polygon
                points="160,42 262,101 262,219 160,278 58,219 58,101"
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="6 6"
              />
              <circle cx="262" cy="101" r="2.5" fill="var(--signal-emerald)" />
              <circle cx="58" cy="219" r="2.5" fill="var(--accent-primary)" />
            </g>

            {/* Satellite optical data beams to center core */}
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
                    strokeWidth={isLocked ? '2' : '0.8'}
                    strokeOpacity={isLocked ? '0.9' : '0.2'}
                    strokeDasharray={isLocked ? '10 6' : '2 6'}
                    className={isLocked && !reducedMotion ? 'mecha-packet-flow' : undefined}
                  />
                </g>
              );
            })}

            {/* Core status arc */}
            <circle cx="160" cy="160" r="84" fill="var(--surface-elevated)" stroke="var(--surface-subtle)" strokeWidth="9" />
            <path d="M88 202 A84 84 0 1 1 232 202" fill="none" stroke="url(#vossanCoreArc)" strokeWidth="9" />

            {/* Crosshair ticks */}
            <line x1="160" y1="22" x2="160" y2="38" stroke="var(--accent-primary)" strokeWidth="2" />
            <line x1="160" y1="282" x2="160" y2="298" stroke="var(--border-strong)" strokeWidth="1.5" />
            <line x1="22" y1="160" x2="38" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />
            <line x1="282" y1="160" x2="298" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />

            {/* Top lock diamond */}
            <polygon points="160,60 166,68 160,76 154,68" fill={activeSat ? activeSat.color : 'var(--accent-primary)'} />

            {/* Dynamic center readout */}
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
              y="222"
              textAnchor="middle"
              fill="var(--signal-emerald)"
              fontSize="8.5"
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

      {/* Live Vault Telemetry Strip reacting to locked satellite */}
      <div
        data-testid="core-telemetry-strip"
        className="w-full mecha-frame mecha-cut-xs px-3 py-2 flex items-center justify-between gap-2 font-mono text-[10.5px] tracking-[0.12em] uppercase"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate text-[var(--ink-primary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0"
            style={{ backgroundColor: activeSat ? activeSat.color : 'var(--signal-emerald)' }}
          />
          <span className="truncate">
            {activeSat ? activeSat.telemetryLine : 'VAULT 0.2ms · LOCAL INDEXEDDB · E2EE READY'}
          </span>
        </span>
        {activeSat && (
          <button
            type="button"
            onClick={() => setActiveId(null)}
            className="shrink-0 text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            [RESET]
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
