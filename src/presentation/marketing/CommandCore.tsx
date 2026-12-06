import React, { Suspense, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';

const ParticleField = React.lazy(() => import('./ParticleField'));

const SATELLITES = [
  { label: 'HABITS', value: '87%', color: 'var(--accent-primary)', depth: 1, angle: -30 },
  { label: 'FOCUS', value: '2h14m', color: 'var(--signal-emerald)', depth: 0.7, angle: 95 },
  { label: 'XP', value: 'LVL 12', color: 'var(--highlight-primary)', depth: 0.85, angle: 210 },
] as const;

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

/** Desktop-only particle field, requested after the browser is idle. */
const IdleParticles: React.FC = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 2500 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setReady(true), 1200);
    return () => window.clearTimeout(t);
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <ParticleField />
    </Suspense>
  );
};

const Satellite: React.FC<{
  sat: (typeof SATELLITES)[number];
  px: ReturnType<typeof useSpring>;
  py: ReturnType<typeof useSpring>;
  animate: boolean;
}> = ({ sat, px, py, animate }) => {
  const x = useTransform(px, (v) => v * sat.depth);
  const y = useTransform(py, (v) => v * sat.depth);
  const rad = (sat.angle * Math.PI) / 180;
  const left = 50 + Math.cos(rad) * 44;
  const top = 50 + Math.sin(rad) * 44;
  return (
    <motion.div className="absolute" style={{ left: `${left}%`, top: `${top}%`, x, y }}>
      <div className="-translate-x-1/2 -translate-y-1/2">
        <div
          className={`hud-glass chamfer-sm px-2.5 py-1.5 min-w-[92px] ${animate ? 'hud-satellite-float' : ''}`}
          style={{ animationDelay: `${sat.angle * 10}ms` }}
        >
          <p className="font-mono text-[11px] tracking-[0.16em] text-[var(--ink-secondary)]">{sat.label}</p>
          <p className="font-hud font-bold text-base tabular-nums hud-numeral-glow" style={{ color: sat.color }}>
            {sat.value}
          </p>
        </div>
      </div>
    </motion.div>
  );
};

/**
 * Interactive "Command Core": upgraded hex-core CALIBRATE schematic with rotating orbit rings and
 * three telemetry satellites that drift toward the cursor (±12px, spring 120/20).
 * Mobile + reduced motion: static SVG, no particles, no parallax.
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const desktopFine = useMediaQuery('(min-width: 1024px) and (pointer: fine)');
  const interactive = desktopFine && !reducedMotion;
  const rootRef = useRef<HTMLDivElement>(null);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 120, damping: 20 });
  const py = useSpring(rawY, { stiffness: 120, damping: 20 });

  useEffect(() => {
    if (!interactive) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        rawX.set(Math.max(-1, Math.min(1, nx)) * 12);
        rawY.set(Math.max(-1, Math.min(1, ny)) * 12);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [interactive, rawX, rawY]);

  const coreX = useTransform(px, (v) => v * -0.35);
  const coreY = useTransform(py, (v) => v * -0.35);

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[420px] aspect-square ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
    >
      {interactive && <IdleParticles />}
      <motion.svg
        viewBox="0 0 320 320"
        className="absolute inset-[8%] w-[84%] h-[84%]"
        role="img"
        aria-label="Vossan command core: habits, focus and XP telemetry orbiting your daily calibration"
        style={interactive ? { x: coreX, y: coreY } : undefined}
      >
        <defs>
          <linearGradient id="vossanCoreArc" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-primary)" />
            <stop offset="55%" stopColor="var(--signal-emerald)" />
            <stop offset="100%" stopColor="var(--highlight-primary)" />
          </linearGradient>
          <radialGradient id="vossanCoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="160" cy="160" r="150" fill="url(#vossanCoreGlow)" />
        <polygon points="160,18 283,89 283,231 160,302 37,231 37,89" fill="none" stroke="var(--border-strong)" strokeWidth="1.25" />
        <g className={reducedMotion ? undefined : 'hud-orbit-slow'} style={{ transformOrigin: '160px 160px' }}>
          <circle cx="160" cy="160" r="134" fill="none" stroke="var(--accent-primary)" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 10" />
          <circle cx="160" cy="26" r="3" fill="var(--accent-primary)" />
        </g>
        <g className={reducedMotion ? undefined : 'hud-orbit-reverse'} style={{ transformOrigin: '160px 160px' }}>
          <circle cx="160" cy="160" r="112" fill="none" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 7" />
          <circle cx="272" cy="160" r="2.5" fill="var(--signal-magenta)" />
        </g>
        <circle cx="160" cy="160" r="88" fill="none" stroke="var(--surface-subtle)" strokeWidth="10" />
        <path d="M84 204 A88 88 0 1 1 236 204" fill="none" stroke="url(#vossanCoreArc)" strokeWidth="10" />
        <line x1="160" y1="26" x2="160" y2="42" stroke="var(--accent-primary)" strokeWidth="2" />
        <line x1="44" y1="160" x2="58" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />
        <line x1="262" y1="160" x2="276" y2="160" stroke="var(--border-strong)" strokeWidth="1.5" />
        <polygon points="160,64 167,72 160,80 153,72" fill="var(--accent-primary)" />
        <text x="160" y="154" textAnchor="middle" fill="var(--ink-primary)" fontSize="22" fontWeight="700" letterSpacing="0.06em" fontFamily="var(--font-hud)">
          CALIBRATE
        </text>
        <text x="160" y="178" textAnchor="middle" fill="var(--accent-strong)" fontSize="10.5" letterSpacing="0.14em" fontFamily="var(--font-mono)">
          GOALS · HABITS · PLAN · FOCUS
        </text>
        <text x="160" y="232" textAnchor="middle" fill="var(--ink-secondary)" fontSize="9.5" letterSpacing="0.12em" fontFamily="var(--font-mono)">
          SYS NOMINAL · LAT 00.42
        </text>
      </motion.svg>
      {SATELLITES.map((sat) => (
        <Satellite key={sat.label} sat={sat} px={px} py={py} animate={!reducedMotion} />
      ))}
    </div>
  );
};

export default CommandCore;
