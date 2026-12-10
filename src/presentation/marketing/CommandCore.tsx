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
  arcRatio: number;
  isSignal?: boolean;
}

const SATELLITES: readonly CoreSatellite[] = [
  {
    id: 'habits',
    code: 'CH-01',
    label: 'HABITS',
    value: '87%',
    centerPrimary: '87%',
    centerSub: 'HABIT LOCK · 21D STREAK',
    telemetryLine: 'HABIT ENGINE · 5/5 ANCHORS · VAULT 0.2ms',
    arcRatio: 0.87,
  },
  {
    id: 'focus',
    code: 'CH-02',
    label: 'FOCUS',
    value: '2h14m',
    centerPrimary: '2h14m',
    centerSub: 'CHRONO FLOW · 4 SESSIONS',
    telemetryLine: 'CHRONO LOCK · ZERO DISTRACTION · NOMINAL',
    arcRatio: 0.74,
  },
  {
    id: 'xp',
    code: 'CH-03',
    label: 'RANK XP',
    value: 'LV 12',
    centerPrimary: 'LV 12',
    centerSub: 'WAYFINDER · +320 XP TODAY',
    telemetryLine: 'DUAL-BALANCE XP · COMMITTED · 68% TO LV13',
    arcRatio: 0.68,
    isSignal: true,
  },
];

// Precomputed 36-tick precision vernier ring (clean 10-degree intervals, zero visual clutter)
const VERNIER_TICKS = Array.from({ length: 36 }, (_, i) => {
  const rad = ((i * 10 - 90) * Math.PI) / 180;
  const isCardinal = i % 9 === 0;
  const isMajor = i % 3 === 0;
  const r1 = isCardinal ? 132 : isMajor ? 136 : 139;
  const r2 = 144;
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

const ARC_RADIUS = 104;
const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;

/**
 * Museum-Clean 2.5D Layered SVG + CSS Tactical Centerpiece:
 * - Zero canvas particles, zero 3D wireframe gimmicks, zero unreadable micro-text
 * - Layered obsidian/ceramic chassis plates with specular rim lighting & drop shadows
 * - Continuous recessed 3-channel interactive telemetry rail below the instrument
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
  const px = useSpring(rawX, { stiffness: 170, damping: 28 });
  const py = useSpring(rawY, { stiffness: 170, damping: 28 });

  useEffect(() => {
    if (!interactive) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        rawX.set(Math.max(-1, Math.min(1, nx)) * 6);
        rawY.set(Math.max(-1, Math.min(1, ny)) * 6);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [interactive, rawX, rawY]);

  const rotateY = useTransform(px, (v) => v * 0.55);
  const rotateX = useTransform(py, (v) => -v * 0.55);

  const activeSat = SATELLITES.find((s) => s.id === activeId) ?? null;
  const activeRatio = activeSat ? activeSat.arcRatio : 0.78;
  const activeAccent = activeSat?.isSignal ? 'var(--endfield-signal)' : 'var(--endfield-accent)';
  const dashLength = +(ARC_CIRCUMFERENCE * 0.78 * activeRatio).toFixed(1);

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[440px] flex flex-col items-center gap-3 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 960 }}
    >
      {/* Top Quiet Instrument Datum Bar */}
      <div className="w-full flex items-center justify-between gap-2 pb-2 border-b border-[var(--endfield-hairline)]">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--ink-muted)]">
          UNIT // HUD-01
        </span>
        <span className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor: activeSat ? activeAccent : 'var(--signal-emerald)',
            }}
          />
          <span>{activeSat ? `${activeSat.code} LOCKED` : 'SYSTEM NOMINAL'}</span>
        </span>
      </div>

      {/* 2.5D Layered Machined Optical Instrument */}
      <div className="relative mx-auto w-full max-w-[320px] sm:max-w-[344px] aspect-square flex items-center justify-center">
        <motion.div
          className="w-full h-full relative z-10"
          style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
        >
          <svg
            viewBox="0 0 360 360"
            className="w-full h-full overflow-visible"
            role="img"
            aria-label="Vossan tactical command core: interactive habits, focus, and XP telemetry"
          >
            <defs>
              {/* Layered 2.5D Machined Rim Specular Gradient */}
              <linearGradient id="vossanRimSpecular" x1="18%" y1="0%" x2="82%" y2="100%">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.34" />
                <stop offset="42%" stopColor="currentColor" stopOpacity="0.09" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
              </linearGradient>

              {/* Outer Machined Octagon Chassis Depth Gradient */}
              <linearGradient id="vossanChassisFace" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--surface-elevated)" stopOpacity="0.96" />
                <stop offset="55%" stopColor="var(--surface-panel)" stopOpacity="0.92" />
                <stop offset="100%" stopColor="var(--surface-canvas)" stopOpacity="0.98" />
              </linearGradient>

              {/* Recessed Well Inner Depth */}
              <radialGradient id="vossanWellDepth" cx="50%" cy="46%" r="54%">
                <stop offset="0%" stopColor="var(--surface-elevated)" stopOpacity="0.96" />
                <stop offset="72%" stopColor="var(--surface-panel)" stopOpacity="0.98" />
                <stop offset="100%" stopColor="var(--surface-canvas)" stopOpacity="1" />
              </radialGradient>

              {/* Soft Surgical Focal Glow */}
              <radialGradient id="vossanOpticalHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={activeAccent} stopOpacity="0.14" />
                <stop offset="60%" stopColor={activeAccent} stopOpacity="0.03" />
                <stop offset="100%" stopColor={activeAccent} stopOpacity="0" />
              </radialGradient>

              {/* Crisp Physical Elevation Shadow */}
              <filter id="vossanPlateShadow" x="-18%" y="-18%" width="136%" height="136%">
                <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#000000" floodOpacity="0.34" />
              </filter>
            </defs>

            {/* Ambient Optical Focal Wash */}
            <circle cx="180" cy="180" r="164" fill="url(#vossanOpticalHalo)" />

            {/* Plane 1: Outer Chamfered Octagonal Hardware Chassis */}
            <polygon
              points="120,18 240,18 342,120 342,240 240,342 120,342 18,240 18,120"
              fill="url(#vossanChassisFace)"
              stroke="var(--endfield-hairline-strong)"
              strokeWidth="1"
              filter="url(#vossanPlateShadow)"
            />
            {/* Top-Left Specular Bevel Rim */}
            <polyline
              points="18,240 18,120 120,18 240,18 342,120"
              fill="none"
              stroke="currentColor"
              className="text-black/15 dark:text-white/20"
              strokeWidth="1.25"
            />

            {/* Precision Corner Coordinate Fiducials */}
            <g stroke="var(--endfield-hairline-strong)" strokeWidth="1.2" fill="none">
              <path d="M 116 26 L 128 26 M 232 26 L 244 26" />
              <path d="M 116 334 L 128 334 M 232 334 L 244 334" />
            </g>

            {/* Plane 2: 36-Tick Precision Vernier Bezel */}
            <g>
              {VERNIER_TICKS.filter((t) => t.i !== 18).map((t) => (
                <line
                  key={t.i}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.isCardinal ? activeAccent : 'var(--ink-muted)'}
                  strokeWidth={t.isCardinal ? '2' : t.isMajor ? '1.2' : '0.8'}
                  strokeOpacity={t.isCardinal ? '0.92' : t.isMajor ? '0.52' : '0.24'}
                />
              ))}
            </g>

            {/* Plane 3: Recessed Circular Instrument Trough */}
            <circle
              cx="180"
              cy="180"
              r="122"
              fill="url(#vossanWellDepth)"
              stroke="var(--endfield-hairline)"
              strokeWidth="1"
            />

            {/* Calibrated Background Progress Track (280° sweep) */}
            <circle
              cx="180"
              cy="180"
              r={ARC_RADIUS}
              fill="none"
              stroke="var(--endfield-hairline-strong)"
              strokeWidth="7"
              strokeDasharray={`${(ARC_CIRCUMFERENCE * 0.78).toFixed(1)} ${ARC_CIRCUMFERENCE.toFixed(1)}`}
              strokeLinecap="butt"
              transform="rotate(130 180 180)"
            />

            {/* Active Precision Optical Gauge Arc */}
            <circle
              cx="180"
              cy="180"
              r={ARC_RADIUS}
              fill="none"
              stroke={activeAccent}
              strokeWidth="7"
              strokeDasharray={`${dashLength} ${ARC_CIRCUMFERENCE.toFixed(1)}`}
              strokeLinecap="butt"
              transform="rotate(130 180 180)"
              style={{
                transition: reducedMotion ? 'none' : 'stroke-dasharray 320ms cubic-bezier(0.22, 1, 0.36, 1), stroke 200ms ease',
              }}
            />

            {/* Plane 4: Elevated Inner Machined Disc with Top Specular Rim */}
            <circle
              cx="180"
              cy="180"
              r="84"
              fill="var(--surface-elevated)"
              stroke="var(--endfield-hairline-strong)"
              strokeWidth="1"
              filter="url(#vossanPlateShadow)"
            />
            <circle
              cx="180"
              cy="180"
              r="83"
              fill="none"
              stroke="url(#vossanRimSpecular)"
              className="text-black dark:text-white"
              strokeWidth="1.5"
            />

            {/* Top Lock Index Diamond */}
            <polygon
              points="180,82 185,89 180,96 175,89"
              fill={activeAccent}
            />

            {/* Crisp, High-Contrast Center Readout (100% Legible at Every Viewport) */}
            <text
              x="180"
              y="148"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="10"
              fontWeight="600"
              letterSpacing="0.18em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.code : 'DAILY CORE'}
            </text>
            <text
              x="180"
              y="194"
              textAnchor="middle"
              fill="var(--ink-primary)"
              fontSize="38"
              fontWeight="700"
              letterSpacing="0.02em"
              fontFamily="var(--font-hud)"
            >
              {activeSat ? activeSat.centerPrimary : '78%'}
            </text>
            <text
              x="180"
              y="222"
              textAnchor="middle"
              fill={activeAccent}
              fontSize="10.5"
              fontWeight="700"
              letterSpacing="0.14em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.label : 'READY TO LAUNCH'}
            </text>

            {/* Bottom Recessed Index Pill (inside 280° arc opening) */}
            <text
              x="180"
              y="281"
              textAnchor="middle"
              fill="var(--ink-secondary)"
              fontSize="9.5"
              fontWeight="600"
              letterSpacing="0.14em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.centerSub : 'HABITS · FOCUS · XP'}
            </text>
          </svg>
        </motion.div>
      </div>

      {/* Continuous Recessed 3-Channel Interactive Telemetry Rail (Zero Cramped Stat Boxes) */}
      <div className="vossan-phase-rail relative z-20 w-full">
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
              className="vossan-phase-segment cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--endfield-accent)]"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  {sat.label}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 transition-opacity"
                  style={{
                    backgroundColor: sat.isSignal ? 'var(--endfield-signal)' : 'var(--endfield-accent)',
                    opacity: locked ? 1 : 0.35,
                  }}
                />
              </div>
              <p
                className="mt-1 font-hud text-[15px] font-bold tabular-nums leading-none"
                style={{
                  color: locked
                    ? sat.isSignal
                      ? 'var(--endfield-signal)'
                      : 'var(--endfield-accent)'
                    : 'var(--ink-primary)',
                }}
              >
                {sat.value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Quiet Hardware Telemetry Bus Readout */}
      <div
        data-testid="core-telemetry-strip"
        className="w-full px-1 pt-0.5 flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeSat ? activeAccent : 'var(--signal-emerald)',
            }}
          />
          <span className="truncate text-[var(--ink-secondary)]">
            {activeSat ? activeSat.telemetryLine : 'VAULT 0.2ms · LOCAL INDEXEDDB · E2EE READY'}
          </span>
        </span>
        {activeSat && (
          <button
            type="button"
            onClick={() => { setLockedId(null); setHoverId(null); }}
            className="shrink-0 font-mono text-[9.5px] text-[var(--endfield-accent)] hover:underline cursor-pointer"
          >
            RESET
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
