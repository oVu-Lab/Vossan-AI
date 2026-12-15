import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { ArticulatedMechaCore } from './ArticulatedMechaCore';
const emitObsidianPulse = (x?: number, y?: number) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('vossan:obsidian-pulse', { detail: { x, y } })); };

interface CoreChannel {
  id: 'habits' | 'focus' | 'xp';
  code: string;
  label: string;
  value: string;
  centerPrimary: string;
  centerSub: string;
  telemetryLine: string;
  darkAccent: string;
  lightAccent: string;
  energyRatio: number;
}

const CHANNELS: readonly CoreChannel[] = [
  {
    id: 'habits',
    code: 'HAB-02',
    label: 'HABITS',
    value: '87%',
    centerPrimary: '87%',
    centerSub: '21-DAY STREAK',
    telemetryLine: 'HABIT ENGINE · 5/5 ANCHORS · VAULT 0.2ms',
    darkAccent: '#00F0FF',
    lightAccent: '#1456C6',
    energyRatio: 0.87,
  },
  {
    id: 'focus',
    code: 'FOC-05',
    label: 'FOCUS',
    value: '2h14m',
    centerPrimary: '2h14m',
    centerSub: '4 DEEP SESSIONS',
    telemetryLine: 'CHRONO LOCK · ZERO DISTRACTION · NOMINAL',
    darkAccent: '#0EE89A',
    lightAccent: '#047857',
    energyRatio: 0.72,
  },
  {
    id: 'xp',
    code: 'XP-12',
    label: 'XP',
    value: 'LVL 12',
    centerPrimary: 'LVL 12',
    centerSub: 'WAYFINDER · +320 XP',
    telemetryLine: 'DUAL-BALANCE XP · COMMITTED · 68% TO LV13',
    darkAccent: '#FF4D00',
    lightAccent: '#EA580C',
    energyRatio: 0.68,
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

/**
 * Hero Tactical Command Core:
 * - Mounts ArticulatedMechaCore floating in open cut-obsidian space (zero floating dot particles)
 * - Smooth 2.5D pointer tilt (rotateX/rotateY) on desktop fine pointers
 * - 3 unified slanted physical channel triggers (HABITS / FOCUS / XP) that articulate the armor petals
 */
export const CommandCore: React.FC<{ poweredOn?: boolean }> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const desktopFine = useMediaQuery('(min-width: 1024px) and (pointer: fine)');
  const interactive = desktopFine && !reducedMotion;
  const rootRef = useRef<HTMLDivElement>(null);
  const [lockedId, setLockedId] = useState<CoreChannel['id'] | null>(null);
  const [hoverId, setHoverId] = useState<CoreChannel['id'] | null>(null);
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

  const rotateY = useTransform(px, (v) => v * 0.65);
  const rotateX = useTransform(py, (v) => -v * 0.65);

  const activeChannel = CHANNELS.find((c) => c.id === activeId) ?? null;
  const accentHex = activeChannel
    ? isDark
      ? activeChannel.darkAccent
      : activeChannel.lightAccent
    : isDark
      ? '#00F0FF'
      : '#1456C6';

  return (
    <div
      ref={rootRef}
      className={`relative mx-auto w-full max-w-[420px] flex flex-col items-center gap-4 ${poweredOn ? 'hud-power-on' : 'opacity-0'}`}
      data-testid="welcome-command-core"
      style={{ perspective: 960 }}
    >
      {/* Floating Articulated Mecha Core */}
      <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[328px] aspect-square flex items-center justify-center">
        <motion.div
          className="w-full h-full relative z-10"
          style={interactive ? { rotateX, rotateY, transformStyle: 'preserve-3d' } : undefined}
        >
          <ArticulatedMechaCore
            engaged={Boolean(activeChannel)}
            energyRatio={activeChannel ? activeChannel.energyRatio : 0.78}
            accentColor={accentHex}
            secondaryColor={isDark ? '#FF4D00' : '#EA580C'}
            topCode={activeChannel ? activeChannel.code : 'VOSSAN OS'}
            primaryReadout={activeChannel ? activeChannel.centerPrimary : 'READY'}
            secondaryReadout={activeChannel ? activeChannel.centerSub : 'HABITS · FOCUS · XP'}
            statusLabel={activeChannel ? 'CHANNEL LOCKED' : 'LOCAL VAULT 0.2ms'}
            ariaLabel="Vossan articulated mechanical command core: interactive habits, focus, and XP telemetry"
            className="w-full h-full"
          />
        </motion.div>
      </div>

      {/* 3 Unified Slanted Physical Channel Triggers (HABITS / FOCUS / XP) */}
      <div className="relative z-20 w-full grid grid-cols-3 gap-2.5 px-1">
        {CHANNELS.map((ch) => {
          const locked = activeId === ch.id;
          const chColor = isDark ? ch.darkAccent : ch.lightAccent;
          return (
            <button
              key={ch.id}
              type="button"
              data-locked={locked ? 'true' : 'false'}
              data-active={locked ? 'true' : 'false'}
              data-testid={`core-satellite-${ch.id}`}
              aria-pressed={locked}
              onClick={(e) => {
                setLockedId((prev) => (prev === ch.id ? null : ch.id));
                playInterfaceSound('toggle');
                const rect = e.currentTarget.getBoundingClientRect();
                emitObsidianPulse(rect.left + rect.width / 2, rect.top + rect.height / 2);
              }}
              onMouseEnter={() => setHoverId(ch.id)}
              onMouseLeave={() => setHoverId((prev) => (prev === ch.id ? null : prev))}
              onFocus={() => setHoverId(ch.id)}
              onBlur={() => setHoverId((prev) => (prev === ch.id ? null : prev))}
              className={`vossan-slant-btn min-h-[54px] px-3 py-2 text-left cursor-pointer ${
                locked ? 'vossan-slant-btn-active' : ''
              }`}
              style={
                {
                  '--slant-accent': chColor,
                } as React.CSSProperties
              }
            >
              <span className="vossan-slant-inner flex flex-col justify-between w-full">
                <span className="flex items-center justify-between gap-1">
                  <span className={`font-mono text-[9.5px] font-bold tracking-[0.14em] ${locked ? "text-white/80" : "text-[var(--ink-secondary)]"}`}>
                    {ch.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0"
                    style={{
                      backgroundColor: chColor,
                      boxShadow: locked ? `0 0 8px ${chColor}` : undefined,
                    }}
                  />
                </span>
                <span
                  className="mt-1 block font-display text-[15px] font-bold tabular-nums leading-none"
                  style={{ color: locked ? (isDark ? chColor : '#FFFFFF') : 'var(--ink-primary)' }}
                >
                  {ch.value}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Unboxed Hairline Telemetry Line */}
      <div
        data-testid="core-telemetry-strip"
        className="w-full pt-2 border-t border-[var(--border-subtle)]/75 flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.12em] uppercase"
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate text-[var(--ink-secondary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0"
            style={{
              backgroundColor: activeChannel ? accentHex : 'var(--signal-emerald)',
            }}
          />
          <span className="truncate text-[var(--ink-primary)]">
            {activeChannel ? activeChannel.telemetryLine : 'VAULT 0.2ms · LOCAL INDEXEDDB · E2EE READY'}
          </span>
        </span>
        {activeChannel && (
          <button
            type="button"
            onClick={() => {
              setLockedId(null);
              setHoverId(null);
              playInterfaceSound('toggle');
            }}
            className="shrink-0 font-mono text-[10px] font-bold text-[var(--vossan-core-cyan)] hover:underline cursor-pointer"
          >
            RESET
          </button>
        )}
      </div>
    </div>
  );
};

export default CommandCore;
