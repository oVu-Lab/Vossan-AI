import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';

const ObsidianCoreWebGL = lazy(() => import('./ObsidianCoreWebGL'));

export type VaultChannelId = 'habits' | 'focus' | 'level';

export interface CommandCoreProps {
  poweredOn?: boolean;
}

interface VaultChannel {
  id: VaultChannelId;
  code: string;
  label: string;
  value: string;
  subtitle: string;
  detail: string;
  accent: string;
  accentLight: string;
  coreTint: [number, number, number];
}

const CHANNELS: readonly VaultChannel[] = [
  {
    id: 'habits',
    code: 'CH-01',
    label: 'HABITS',
    value: '87%',
    subtitle: '21-day streak',
    detail: '5 of 5 daily anchors',
    accent: '#38BDF8',
    accentLight: '#0F52E8',
    coreTint: [56, 189, 248],
  },
  {
    id: 'focus',
    code: 'CH-02',
    label: 'FOCUS',
    value: '2h 14m',
    subtitle: '4 deep sessions',
    detail: 'Zero distractions',
    accent: '#00E599',
    accentLight: '#047857',
    coreTint: [0, 229, 153],
  },
  {
    id: 'level',
    code: 'CH-03',
    label: 'LEVEL',
    value: 'LV 12',
    subtitle: 'Wayfinder · 68%',
    detail: '+320 XP this week',
    accent: '#1D6BFF',
    accentLight: '#0F52E8',
    coreTint: [29, 107, 255],
  },
];

const VERNIER_MARKS = Array.from({ length: 11 }, (_, idx) => ({
  y: 92 + idx * 24,
  major: idx % 2 === 0,
}));

export const CommandCore: React.FC<CommandCoreProps> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const stageRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef({ x: 0, y: 0, active: false });

  const [isOpen, setIsOpen] = useState(false);
  const [activeId, setActiveId] = useState<VaultChannelId>('habits');
  const [pulseNonce, setPulseNonce] = useState(0);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true,
  );

  const activeChannel = CHANNELS.find((c) => c.id === activeId) ?? CHANNELS[0];

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const obs = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || reducedMotion || typeof window === 'undefined') return;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
      pointerRef.current.x = Math.max(-1, Math.min(1, nx));
      pointerRef.current.y = Math.max(-1, Math.min(1, ny));
      pointerRef.current.active = true;
    };
    const onLeave = () => {
      pointerRef.current.active = false;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [reducedMotion]);

  const fireVaultVfx = useCallback((el: HTMLElement | null, tier: 'routine' | 'ceremony', color: string) => {
    const rect = el?.getBoundingClientRect() ?? stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    window.dispatchEvent(new CustomEvent('vossan:obsidian-pulse', { detail: { clientX: cx, clientY: cy } }));
    window.dispatchEvent(
      new CustomEvent('vossan:mecha-vfx', {
        detail: { x: cx, y: cy, color, tier },
      }),
    );
  }, []);

  const handleToggleMonolith = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    setPulseNonce((n) => n + 1);
    playInterfaceSound(nextOpen ? 'burst' : 'toggle');
    fireVaultVfx(e.currentTarget, nextOpen ? 'ceremony' : 'routine', isDark ? '#38BDF8' : '#0F52E8');
  };

  const handleSelectChannel = (ch: VaultChannel, e: React.MouseEvent<HTMLButtonElement>) => {
    const wasClosed = !isOpen;
    setActiveId(ch.id);
    setIsOpen(true);
    setPulseNonce((n) => n + 1);
    playInterfaceSound(wasClosed ? 'burst' : 'confirm');
    fireVaultVfx(e.currentTarget, wasClosed ? 'ceremony' : 'routine', isDark ? ch.accent : ch.accentLight);
  };

  const activeIdx = CHANNELS.findIndex((c) => c.id === activeId);
  const activeConduitX = activeIdx === 0 ? 78 : activeIdx === 1 ? 230 : 382;
  const activeStroke = isDark ? activeChannel.accent : activeChannel.accentLight;

  return (
    <div
      ref={stageRef}
      data-testid="welcome-command-core"
      data-vault-open={isOpen ? 'true' : 'false'}
      className={`relative mx-auto w-full max-w-md lg:max-w-[540px] select-none transition-opacity duration-300 ${
        poweredOn ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Optical Telemetry Bar (Cleanly above monolith silhouette — zero text collision!) */}
      <div
        data-testid="armor-vault-readout"
        className="mb-1 flex items-end justify-between border-b border-[var(--obs-hairline)] pb-2.5"
      >
        <div className="flex flex-col">
          <span className="obs-stack-tight inline-flex items-center font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: isOpen ? activeStroke : 'var(--obs-cobalt)',
                boxShadow: `0 0 10px ${isOpen ? activeStroke : 'var(--obs-cobalt)'}`,
              }}
            />
            <span>{isOpen ? `${activeChannel.label} · CLEAVED` : 'OBSIDIAN CORE · STANDBY'}</span>
          </span>
          <span className="mt-0.5 font-mono text-[11px] font-medium text-[var(--obs-ink-secondary)]">
            {isOpen ? `${activeChannel.subtitle} · ${activeChannel.detail}` : (
              <>
                <span className="sm:hidden">Tap monolith to cleave</span>
                <span className="hidden sm:inline">Click monolith or channel latch to cleave core</span>
              </>
            )}
          </span>
        </div>
        <span className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none">
          {activeChannel.value}
        </span>
      </div>

      {/* Z-Plane 0: Open-Air Precision Optical Reticle & GPU Raymarched Cut-Obsidian Monolith */}
      <div className="relative w-full obs-monolith-stage">
        <svg
          aria-hidden="true"
          viewBox="0 0 460 420"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        >
          <circle
            cx="230"
            cy="210"
            r="168"
            fill="none"
            stroke="var(--obs-hairline)"
            strokeWidth="1"
            strokeDasharray="4 8"
          />
          <line x1="20" y1="210" x2="430" y2="210" stroke="var(--obs-hairline)" strokeWidth="1" strokeDasharray="3 7" />
          <line x1="230" y1="22" x2="230" y2="398" stroke="var(--obs-hairline)" strokeWidth="1" strokeDasharray="3 7" />

          {/* Corner optical calibration brackets */}
          <g stroke={activeStroke} strokeOpacity="0.58" strokeWidth="1.4" fill="none">
            <polyline points="16,36 16,16 36,16" />
            <polyline points="444,36 444,16 424,16" />
            <polyline points="16,384 16,404 36,404" />
            <polyline points="444,384 444,404 424,404" />
          </g>

          {/* Right-edge precision vernier scale */}
          <g>
            <line x1="444" y1="88" x2="444" y2="338" stroke="var(--obs-hairline)" strokeWidth="1" />
            {VERNIER_MARKS.map((m, idx) => (
              <line
                key={idx}
                x1={m.major ? '434' : '439'}
                y1={m.y}
                x2="444"
                y2={m.y}
                stroke={m.major ? activeStroke : 'var(--obs-rim-muted)'}
                strokeOpacity={m.major ? '0.82' : '0.40'}
                strokeWidth={m.major ? '1.35' : '0.9'}
              />
            ))}
          </g>
        </svg>

        {/* Z-Plane 1: Interactive GPU WebGL2 Raymarched Cut-Obsidian Monolith */}
        <button
          type="button"
          data-testid="armor-vault-trigger"
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Seal 3D obsidian monolith' : 'Unlock 3D obsidian monolith'}
          onClick={handleToggleMonolith}
          className="relative z-10 block h-full w-full cursor-pointer bg-transparent focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
        >
          <Suspense fallback={<div className="h-full w-full" aria-hidden="true" />}>
            <ObsidianCoreWebGL
              isOpen={isOpen}
              isDark={isDark}
              coreTint={activeChannel.coreTint}
              pulseNonce={pulseNonce}
              reducedMotion={reducedMotion}
              pointerRef={pointerRef}
            />
          </Suspense>
        </button>
      </div>

      {/* Illuminated Optical Power Bus Connecting Core to Switchgear Dock */}
      <svg
        aria-hidden="true"
        viewBox="0 0 460 28"
        className="pointer-events-none block h-7 w-full"
      >
        <path d="M 230 0 L 230 12 L 78 12 L 78 28" fill="none" stroke="var(--obs-hairline)" strokeWidth="1.2" />
        <path d="M 230 0 L 230 28" fill="none" stroke="var(--obs-hairline)" strokeWidth="1.2" />
        <path d="M 230 0 L 230 12 L 382 12 L 382 28" fill="none" stroke="var(--obs-hairline)" strokeWidth="1.2" />
        <path
          d={activeConduitX === 230 ? 'M 230 0 L 230 28' : `M 230 0 L 230 12 L ${activeConduitX} 12 L ${activeConduitX} 28`}
          fill="none"
          stroke={activeStroke}
          strokeWidth={isOpen ? '2.2' : '1.5'}
          strokeOpacity={isOpen ? '0.95' : '0.62'}
        />
        <circle cx="230" cy="12" r="2.8" fill={activeStroke} />
        <circle cx={activeConduitX} cy="25" r="2.5" fill={activeStroke} />
      </svg>

      {/* Dedicated Illuminated Cleaved-Obsidian Switchgear Blade Dock */}
      <div className="obs-stack-tight relative z-30 grid grid-cols-3 w-full">
        {CHANNELS.map((ch) => {
          const locked = isOpen && activeId === ch.id;
          const chColor = isDark ? ch.accent : ch.accentLight;
          const indicatorColor = locked ? '#F4FAFF' : chColor;
          return (
            <button
              key={ch.id}
              type="button"
              data-testid={`core-satellite-${ch.id}`}
              data-locked={locked ? 'true' : 'false'}
              data-active={locked ? 'true' : 'false'}
              aria-pressed={locked}
              onClick={(e) => handleSelectChannel(ch, e)}
              className="obs-blade-wrap text-left cursor-pointer"
            >
              <span className="obs-blade-bevel obs-pointer-reactive">
                <span className="obs-blade-face p-3">
                  <span className="obs-stack-micro flex items-center justify-between">
                    <span className="font-mono text-[9px] font-bold tracking-[0.16em] uppercase opacity-75">
                      {ch.code}
                    </span>
                    <span
                      aria-hidden="true"
                      data-testid={`core-switch-led-${ch.id}`}
                      className="h-2 w-2 shrink-0"
                      style={{
                        backgroundColor: indicatorColor,
                        boxShadow: locked ? '0 0 10px #F4FAFF' : `0 0 6px ${indicatorColor}`,
                      }}
                    />
                  </span>
                  <span
                    className="block mt-1 font-mono text-[10px] font-bold tracking-[0.14em] uppercase text-[var(--obs-accent)]"
                    style={locked ? { color: '#F4FAFF' } : undefined}
                  >
                    {ch.label}
                  </span>
                  <span className="block mt-1.5 font-display text-base sm:text-lg font-extrabold tabular-nums leading-none">
                    {ch.value}
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-2 block h-[2px] w-full"
                    style={{
                      background: locked
                        ? 'linear-gradient(90deg, #EDF7FF, #38BDF8)'
                        : `linear-gradient(90deg, ${chColor} 0%, transparent 85%)`,
                      opacity: locked ? 1 : 0.48,
                    }}
                  />
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CommandCore;
