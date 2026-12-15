import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

interface CoreSatellite {
  id: 'habits' | 'focus' | 'xp';
  code: string;
  label: string;
  value: string;
  centerPrimary: string;
  centerSub: string;
  telemetryLine: string;
  color: string;
  lightColor: string;
  arcOffset: number;
  beamTarget: { x: number; y: number };
}

const SATELLITES: readonly CoreSatellite[] = [
  {
    id: 'habits',
    code: 'HAB-01',
    label: 'HABITS',
    value: '87%',
    centerPrimary: '87%',
    centerSub: '21-DAY STREAK',
    telemetryLine: 'HABIT ENGINE · 5/5 ANCHORS · VAULT 0.2ms',
    color: '#00F0FF',
    lightColor: '#1456C6',
    arcOffset: 54,
    beamTarget: { x: 84, y: 318 },
  },
  {
    id: 'focus',
    code: 'FOC-02',
    label: 'FOCUS',
    value: '2h14m',
    centerPrimary: '2h14m',
    centerSub: '4 DEEP SESSIONS',
    telemetryLine: 'CHRONO LOCK · ZERO DISTRACTION · NOMINAL',
    color: '#10B981',
    lightColor: '#047857',
    arcOffset: 88,
    beamTarget: { x: 180, y: 332 },
  },
  {
    id: 'xp',
    code: 'XP-03',
    label: 'XP',
    value: 'LV 12',
    centerPrimary: 'LV 12',
    centerSub: 'WAYFINDER · +320 XP',
    telemetryLine: 'REAL-TIME XP · COMMITTED · 68% TO LV13',
    color: '#FF4D00',
    lightColor: '#EA580C',
    arcOffset: 112,
    beamTarget: { x: 276, y: 318 },
  },
];

// 60 calibrated radial azimuth ticks for machined obsidian reactor bezel (center 180,180)
const AZIMUTH_TICKS = Array.from({ length: 60 }, (_, i) => {
  const rad = ((i * 6 - 90) * Math.PI) / 180;
  const isCardinal = i % 15 === 0;
  const isMajor = i % 5 === 0;
  const r1 = isCardinal ? 137 : isMajor ? 143 : 148;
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
 * Multi-Layered Machined Obsidian Mecha Reactor (Zero ParticleField, Zero Flat Box):
 * - Layered beveled obsidian rings + 60 calibrated radial ticks + dual counter-rotating vernier arcs
 * - Deep <radialGradient> optical lens chamber + specular bevel catchlight
 * - Real-time 2.5D pointer tilt + 3 tactile angled lock-on channel triggers (HABITS / FOCUS / XP)
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const desktopFine = useMediaQuery('(min-width: 1024px) and (pointer: fine)');
  const interactive = desktopFine && !reducedMotion;
  const rootRef = useRef<HTMLDivElement>(null);
  const [lockedId, setLockedId] = useState<CoreSatellite['id'] | null>(null);
  const [hoverId, setHoverId] = useState<CoreSatellite['id'] | null>(null);
  const [pulseCount, setPulseCount] = useState(0);
  const [isDark, setIsDark] = useState(true);
  const activeId = lockedId ?? hoverId;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 170, damping: 26 });
  const py = useSpring(rawY, { stiffness: 170, damping: 26 });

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

  const rotateY = useTransform(px, (v) => v * 0.72);
  const rotateX = useTransform(py, (v) => -v * 0.72);

  const activeSat = SATELLITES.find((s) => s.id === activeId) ?? null;
  const activeAccent = activeSat
    ? isDark
      ? activeSat.color
      : activeSat.lightColor
    : isDark
      ? '#00F0FF'
      : '#1456C6';

  const handleSelectChannel = (id: CoreSatellite['id']) => {
    setLockedId((prev) => (prev === id ? null : id));
    setPulseCount((c) => c + 1);
    playInterfaceSound('toggle');
  };

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[440px] flex flex-col items-center gap-4 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      data-active-channel={activeId ?? 'idle'}
      style={{ perspective: 1020 }}
    >
      {/* Multi-Layered 2.5D Obsidian Mecha Reactor Assembly */}
      <div className="relative mx-auto w-full max-w-[324px] sm:max-w-[348px] aspect-square flex items-center justify-center">
        <motion.div
          className="w-full h-full relative z-10"
          style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
        >
          <svg
            viewBox="0 0 360 360"
            className="w-full h-full drop-shadow-[0_18px_36px_rgba(3,5,10,0.32)] dark:drop-shadow-[0_24px_48px_rgba(0,0,0,0.82)]"
            role="img"
            aria-label="Vossan obsidian mecha command core: interactive habits, focus, and XP telemetry"
          >
            <defs>
              <linearGradient id="obsBevelFrame" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isDark ? '#E8F6FF' : '#070A12'} stopOpacity={isDark ? '0.58' : '0.42'} />
                <stop offset="45%" stopColor={activeAccent} stopOpacity="0.62" />
                <stop offset="100%" stopColor={isDark ? '#FF4D00' : '#EA580C'} stopOpacity="0.52" />
              </linearGradient>
              <linearGradient id="obsArmorBody" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isDark ? '#0F172A' : '#FFFFFF'} />
                <stop offset="55%" stopColor={isDark ? '#080C16' : '#F1F5F9'} />
                <stop offset="100%" stopColor={isDark ? '#03050A' : '#E2E8F0'} />
              </linearGradient>
              <radialGradient id="obsOpticalChamber" cx="48%" cy="32%" r="68%">
                <stop offset="0%" stopColor={isDark ? '#142038' : '#FFFFFF'} />
                <stop offset="58%" stopColor={isDark ? '#070B14' : '#EFF4FA'} />
                <stop offset="100%" stopColor={isDark ? '#020408' : '#DCE5F0'} />
              </radialGradient>
              <radialGradient id="obsChamberBacklight" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={activeAccent} stopOpacity={isDark ? '0.24' : '0.14'} />
                <stop offset="68%" stopColor={activeAccent} stopOpacity="0.03" />
                <stop offset="100%" stopColor={activeAccent} stopOpacity="0" />
              </radialGradient>
              <linearGradient id="obsEnergyArc" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isDark ? '#FF4D00' : '#EA580C'} />
                <stop offset="50%" stopColor={activeAccent} />
                <stop offset="100%" stopColor={isDark ? '#E8F6FF' : '#070A12'} />
              </linearGradient>
            </defs>

            {/* Controlled Optical Backlight */}
            <circle cx="180" cy="180" r="160" fill="url(#obsChamberBacklight)" />

            {/* Outer Machined Octagonal Obsidian Armor Plate */}
            <polygon
              points="122,22 238,22 338,122 338,238 238,338 122,338 22,238 22,122"
              fill="url(#obsArmorBody)"
              stroke="url(#obsBevelFrame)"
              strokeWidth="2"
            />
            {/* Inner Recessed Chamfer Groove */}
            <polygon
              points="128,32 232,32 328,128 328,232 232,328 128,328 32,232 32,128"
              fill="none"
              stroke={isDark ? 'rgba(232,246,255,0.12)' : 'rgba(7,10,18,0.14)'}
              strokeWidth="1"
            />

            {/* Traveling Optical Packet Edge */}
            <polygon
              key={`pkt-${pulseCount}`}
              points="122,22 238,22 338,122 338,238 238,338 122,338 22,238 22,122"
              fill="none"
              stroke={activeAccent}
              strokeWidth="2.4"
              strokeDasharray="56 260"
              className={reducedMotion ? undefined : 'mecha-packet-flow'}
              opacity="0.95"
            />

            {/* 60 Calibrated Radial Ticks + Crisp Cardinal Stamps */}
            <g>
              {AZIMUTH_TICKS.map((t) => (
                <line
                  key={t.i}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={
                    t.isCardinal
                      ? isDark
                        ? '#FF4D00'
                        : '#EA580C'
                      : t.isMajor
                        ? activeAccent
                        : isDark
                          ? 'rgba(148,163,184,0.45)'
                          : 'rgba(15,23,42,0.34)'
                  }
                  strokeWidth={t.isCardinal ? '2.4' : t.isMajor ? '1.35' : '0.85'}
                  strokeOpacity={t.isCardinal ? '0.96' : t.isMajor ? '0.82' : '0.52'}
                />
              ))}
              <text x="180" y="15" textAnchor="middle" fill={isDark ? '#FF4D00' : '#EA580C'} fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="800">00</text>
              <text x="349" y="183" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700">90</text>
              <text x="180" y="354" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700">180</text>
              <text x="11" y="183" textAnchor="middle" fill="var(--ink-muted)" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700">270</text>
            </g>

            {/* Dual Counter-Rotating Precision Vernier Arcs */}
            <g className={reducedMotion ? undefined : 'hud-orbit-slow'} style={{ transformOrigin: '180px 180px' }}>
              <circle
                cx="180"
                cy="180"
                r="128"
                fill="none"
                stroke={activeAccent}
                strokeOpacity="0.48"
                strokeWidth="1.6"
                strokeDasharray="48 24 10 24"
              />
              <polygon points="180,48 184,55 180,60 176,55" fill={isDark ? '#FF4D00' : '#EA580C'} />
            </g>

            <g className={reducedMotion ? undefined : 'hud-orbit-reverse'} style={{ transformOrigin: '180px 180px' }}>
              <circle
                cx="180"
                cy="180"
                r="116"
                fill="none"
                stroke={isDark ? '#E8F6FF' : '#070A12'}
                strokeOpacity={isDark ? '0.32' : '0.26'}
                strokeWidth="1.15"
                strokeDasharray="18 14 4 14"
              />
              <rect x="292" y="177" width="6" height="6" transform="rotate(45 295 180)" fill={activeAccent} />
              <rect x="62" y="177" width="6" height="6" transform="rotate(45 65 180)" fill={isDark ? '#FF4D00' : '#EA580C'} />
            </g>

            {/* Optical Lock-On Beams to Channel Switchgear */}
            {SATELLITES.map((sat) => {
              const isLocked = activeId === sat.id;
              const satColor = isDark ? sat.color : sat.lightColor;
              return (
                <line
                  key={sat.id}
                  x1="180"
                  y1="180"
                  x2={sat.beamTarget.x}
                  y2={sat.beamTarget.y}
                  stroke={satColor}
                  strokeWidth={isLocked ? '2.4' : '0.85'}
                  strokeOpacity={isLocked ? '0.94' : '0.18'}
                  strokeDasharray={isLocked ? '10 5' : '3 7'}
                  className={isLocked && !reducedMotion ? 'mecha-packet-flow' : undefined}
                />
              );
            })}

            {/* Deep Recessed Optical Lens Chamber */}
            <circle
              cx="180"
              cy="180"
              r="98"
              fill="url(#obsOpticalChamber)"
              stroke={activeAccent}
              strokeOpacity={activeSat ? '0.9' : '0.52'}
              strokeWidth="2"
            />
            {/* Top Specular Glass Crescent Catchlight */}
            <path
              d="M 116 124 A 88 88 0 0 1 244 124"
              fill="none"
              stroke={isDark ? '#E8F6FF' : '#FFFFFF'}
              strokeOpacity={isDark ? '0.32' : '0.85'}
              strokeWidth="1.5"
            />

            {/* Precision Energy Gauge Track + Active Arc */}
            <circle
              cx="180"
              cy="180"
              r="86"
              fill="none"
              stroke={isDark ? 'rgba(148,163,184,0.14)' : 'rgba(7,10,18,0.10)'}
              strokeWidth="7"
            />
            <path
              d="M106 223 A86 86 0 1 1 254 223"
              fill="none"
              stroke="url(#obsEnergyArc)"
              strokeWidth="7"
              strokeLinecap="butt"
              strokeDasharray="410"
              strokeDashoffset={activeSat ? activeSat.arcOffset : 76}
              style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1)' }}
            />

            {/* Top Lock Diamond */}
            <polygon points="180,68 186,75 180,82 174,75" fill={activeAccent} />

            {/* High-Legibility Center Telemetry Readout */}
            <text
              x="180"
              y="146"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.2em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.code : 'REACTOR // 01'}
            </text>
            <text
              x="180"
              y="188"
              textAnchor="middle"
              fill={activeSat ? activeAccent : 'var(--ink-primary)'}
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
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.12em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? activeSat.centerSub : 'HABITS · FOCUS · XP'}
            </text>
            <text
              x="180"
              y="244"
              textAnchor="middle"
              fill={isDark ? '#10B981' : '#047857'}
              fontSize="9.5"
              fontWeight="800"
              letterSpacing="0.16em"
              fontFamily="var(--font-mono)"
            >
              {activeSat ? 'CHANNEL LOCKED' : 'LOCAL VAULT 0.2ms'}
            </text>
          </svg>
        </motion.div>
      </div>

      {/* 3 Tactile Angled Lock-On Channel Triggers (HABITS / FOCUS / XP) */}
      <div className="relative z-20 w-full grid grid-cols-3 gap-2.5 px-1">
        {SATELLITES.map((sat) => {
          const locked = activeId === sat.id;
          const satColor = isDark ? sat.color : sat.lightColor;
          return (
            <button
              key={sat.id}
              type="button"
              data-locked={locked ? 'true' : 'false'}
              data-active={locked ? 'true' : 'false'}
              data-testid={`core-satellite-${sat.id}`}
              aria-pressed={locked}
              onClick={() => handleSelectChannel(sat.id)}
              onMouseEnter={() => setHoverId(sat.id)}
              onMouseLeave={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
              onFocus={() => setHoverId(sat.id)}
              onBlur={() => setHoverId((prev) => (prev === sat.id ? null : prev))}
              className="group relative min-h-[66px] px-3 py-2 text-left cursor-pointer transition-transform duration-150 active:translate-y-[2px]"
              style={{
                transform: 'skewX(-10deg)',
                background: locked
                  ? isDark
                    ? 'linear-gradient(160deg, rgba(15,23,42,0.98) 0%, rgba(7,11,20,0.98) 100%)'
                    : '#070A12'
                  : isDark
                    ? 'rgba(8, 12, 22, 0.92)'
                    : '#FFFFFF',
                border: `1px solid ${locked ? satColor : isDark ? 'rgba(232,246,255,0.16)' : 'rgba(7,10,18,0.18)'}`,
                boxShadow: locked
                  ? 'inset 0 -3px 0 rgba(0, 0, 0, 0.45)'
                  : 'inset 0 -2px 0 rgba(0, 0, 0, 0.16)',
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 right-0 h-[2.5px]"
                style={{ backgroundColor: satColor, opacity: locked ? 1 : 0.6 }}
              />
              <div style={{ transform: 'skewX(10deg)' }}>
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="font-mono text-[9.5px] font-bold tracking-[0.16em]"
                    style={{ color: locked && !isDark ? '#E8F6FF' : 'var(--ink-secondary)' }}
                  >
                    {sat.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rotate-45"
                    style={{ backgroundColor: satColor }}
                  />
                </div>
                <p
                  className="mt-1.5 font-display text-[17px] font-extrabold tabular-nums leading-none"
                  style={{ color: locked ? (isDark ? satColor : '#FFFFFF') : 'var(--ink-primary)' }}
                >
                  {sat.value}
                </p>
                <span
                  className="mt-1 block font-mono text-[8.5px] tracking-[0.14em]"
                  style={{ color: locked && !isDark ? '#94A3B8' : 'var(--ink-muted)' }}
                >
                  {sat.code}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Unboxed Hairline Telemetry Readout Strip */}
      <div
        data-testid="core-telemetry-strip"
        className="w-full pt-2 border-t border-[var(--border-subtle)]/70 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.14em] uppercase"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate text-[var(--ink-secondary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rotate-45 shrink-0"
            style={{ backgroundColor: activeAccent }}
          />
          <span className="truncate text-[var(--ink-primary)] font-semibold">
            {activeSat ? activeSat.telemetryLine : 'VAULT 0.2ms · LOCAL INDEXEDDB · E2EE READY'}
          </span>
        </span>
        {activeSat && (
          <button
            type="button"
            onClick={() => {
              setLockedId(null);
              setHoverId(null);
              playInterfaceSound('toggle');
            }}
            className="shrink-0 font-mono text-[9.5px] font-bold text-[#1456C6] dark:text-[#00F0FF] hover:underline cursor-pointer"
          >
            RESET
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
