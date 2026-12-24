import React, { useCallback, useEffect, useRef, useState } from 'react';
import { triggerMicroHaptic } from '../design-system/interactionCraft';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { emitObsidianPulse } from './obsidianPulse';
import {
  emitStageImpact,
  setCoreState,
  subscribeFastScrolling,
  useStageView,
} from './welcome/stageBridge';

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
  tone: 'cobalt' | 'ice' | 'ignite';
}

const CHANNELS: readonly VaultChannel[] = [
  {
    id: 'habits',
    code: 'CH-01',
    label: 'HABITS',
    value: '87%',
    subtitle: '21-day streak',
    detail: '5 of 5 daily anchors',
    accent: '#7FE8FF',
    accentLight: '#0B6E8A',
    tone: 'ice',
  },
  {
    id: 'focus',
    code: 'CH-02',
    label: 'FOCUS',
    value: '2h 14m',
    subtitle: '4 deep sessions',
    detail: 'Zero distractions',
    accent: '#4D82FF',
    accentLight: '#1D4FE0',
    tone: 'cobalt',
  },
  {
    id: 'level',
    code: 'CH-03',
    label: 'LEVEL',
    value: 'LV 12',
    subtitle: 'Wayfinder · 68%',
    detail: '+320 XP this week',
    accent: '#FF6A1A',
    accentLight: '#C84306',
    tone: 'ignite',
  },
];

const VERNIER_MARKS = Array.from({ length: 11 }, (_, idx) => ({
  y: 92 + idx * 24,
  major: idx % 2 === 0,
}));

export const CommandCore: React.FC<CommandCoreProps> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const stageRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLCanvasElement>(null);
  const reticleRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeId, setActiveId] = useState<VaultChannelId>('habits');
  const [fastScroll, setFastScroll] = useState(false);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true,
  );

  // Register transparent anchor canvas with lazy StageCanvas (zero static GL imports)
  useStageView(anchorRef, 'hero-core', 'vxCore');

  const activeChannel = CHANNELS.find((c) => c.id === activeId) ?? CHANNELS[0];

  useEffect(() => subscribeFastScrolling(setFastScroll), []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const obs = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Sync core channel/cleave state to StageCanvas
  useEffect(() => {
    setCoreState({ channel: activeId, isOpen });
  }, [activeId, isOpen]);

  // Track fine pointers for vxCore yaw/pitch & delayed 160ms HUD lock-on bracket
  useEffect(() => {
    const el = stageRef.current;
    if (!el || reducedMotion || typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function' && !window.matchMedia('(pointer: fine)').matches) return;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1));
      setCoreState({ pointer: { x: nx, y: ny, active: true } });
      if (reticleRef.current) {
        reticleRef.current.style.transform = `translate3d(${(nx * 10).toFixed(1)}px, ${(ny * 8).toFixed(1)}px, 0)`;
      }
    };
    const onLeave = () => {
      setCoreState({ pointer: { x: 0, y: 0, active: false } });
      if (reticleRef.current) {
        reticleRef.current.style.transform = 'translate3d(0, 0, 0)';
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [reducedMotion]);

  const fireVaultVfx = useCallback(
    (el: HTMLElement | null, tier: 'routine' | 'ceremony', ch: VaultChannel) => {
      const rect = el?.getBoundingClientRect() ?? stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const nx = cx / Math.max(1, window.innerWidth);
      const ny = 1 - cy / Math.max(1, window.innerHeight);

      emitObsidianPulse({ clientX: cx, clientY: cy });
      emitStageImpact({
        kind: tier === 'ceremony' ? 'shockwave' : 'slash',
        originX: nx,
        originY: ny,
        targetX: 0.72,
        targetY: 0.52,
        tone: ch.tone,
        intensity: tier === 'ceremony' ? 1 : 0.8,
      });
      if (tier === 'ceremony') {
        emitStageImpact({ kind: 'impact', originX: nx, originY: ny, tone: ch.tone });
      }
      // Anchor click VFX burst at top edge of clicked blade so it never covers readout text
      const burstY = rect.top + Math.min(8, rect.height * 0.12);
      window.dispatchEvent(
        new CustomEvent('vossan:mecha-vfx', {
          detail: { x: cx, y: burstY, color: isDark ? ch.accent : ch.accentLight, tier },
        }),
      );
    },
    [isDark],
  );

  const handleToggleMonolith = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    setCoreState({ isOpen: nextOpen, channelNonce: Date.now() });
    playInterfaceSound(nextOpen ? 'burst' : 'toggle');
    triggerMicroHaptic(nextOpen ? 'confirm' : 'detent', { reducedMotion });
    fireVaultVfx(e.currentTarget, nextOpen ? 'ceremony' : 'routine', activeChannel);
  };

  const handleSelectChannel = (ch: VaultChannel, e: React.MouseEvent<HTMLButtonElement>) => {
    const wasClosed = !isOpen;
    setActiveId(ch.id);
    setIsOpen(true);
    setCoreState({ channel: ch.id, isOpen: true, channelNonce: Date.now() });
    playInterfaceSound(wasClosed ? 'burst' : 'confirm');
    triggerMicroHaptic('detent', { reducedMotion });
    fireVaultVfx(e.currentTarget, wasClosed ? 'ceremony' : 'routine', ch);
  };

  const activeIdx = CHANNELS.findIndex((c) => c.id === activeId);
  const activeConduitX = activeIdx === 0 ? 78 : activeIdx === 1 ? 230 : 382;
  const activeStroke = isDark ? activeChannel.accent : activeChannel.accentLight;

  return (
    <div
      ref={stageRef}
      data-testid="welcome-command-core"
      data-vault-open={isOpen ? 'true' : 'false'}
      data-wx-fast-scroll={fastScroll ? 'true' : 'false'}
      className={`wx-core-wrap ${poweredOn ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Top Optical Telemetry Readout */}
      <div data-testid="armor-vault-readout" className="wx-core-readout">
        <div className="wx-core-readout-left">
          <span className="wx-mono-label">
            <span
              aria-hidden="true"
              className="wx-status-pip"
              style={{ backgroundColor: isOpen ? activeStroke : 'var(--wx-cobalt)' }}
            />
            <span>{isOpen ? `${activeChannel.label} · CLEAVED` : 'VX CORE · STANDBY'}</span>
          </span>
          <span className="wx-core-sub">
            {isOpen ? `${activeChannel.subtitle} · ${activeChannel.detail}` : 'Select core or channel blade'}
          </span>
        </div>
        <span className="wx-core-value">{activeChannel.value}</span>
      </div>

      {/* Transparent 3D Viewport Anchor + Aspect-Safe CSS Corner Brackets & SVG Reticle */}
      <div className="wx-monolith-bay">
        {/* Crisp 90-degree CSS corner lock-on brackets (zero SVG squishing at any aspect ratio) */}
        <div
          ref={reticleRef}
          aria-hidden="true"
          className={`wx-reticle-brackets ${fastScroll ? 'wx-hud-dim' : ''}`}
          style={{ ['--wx-reticle-col' as string]: activeStroke }}
        >
          <span className="wx-corner wx-corner-tl" />
          <span className="wx-corner wx-corner-tr" />
          <span className="wx-corner wx-corner-bl" />
          <span className="wx-corner wx-corner-br" />
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 460 420"
          preserveAspectRatio="xMidYMid meet"
          className={`wx-core-hud ${fastScroll ? 'wx-hud-dim' : ''}`}
        >
          <circle
            cx="230"
            cy="210"
            r="168"
            fill="none"
            stroke="var(--wx-seam)"
            strokeOpacity="0.38"
            strokeWidth="1"
            strokeDasharray="4 8"
            vectorEffect="non-scaling-stroke"
          />
          <line x1="20" y1="210" x2="430" y2="210" stroke="var(--wx-seam)" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 7" vectorEffect="non-scaling-stroke" />
          <line x1="230" y1="22" x2="230" y2="398" stroke="var(--wx-seam)" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 7" vectorEffect="non-scaling-stroke" />

          {/* Right-edge precision vernier graduation scale */}
          <g className="wx-hud-vernier">
            <line x1="444" y1="88" x2="444" y2="338" stroke="var(--wx-seam)" strokeOpacity="0.45" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            {VERNIER_MARKS.map((m, idx) => (
              <line
                key={idx}
                x1={m.major ? '434' : '439'}
                y1={m.y}
                x2="444"
                y2={m.y}
                stroke={m.major ? activeStroke : 'var(--wx-seam)'}
                strokeOpacity={m.major ? '0.82' : '0.42'}
                strokeWidth={m.major ? '1.3' : '0.9'}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        </svg>

        <button
          type="button"
          data-testid="armor-vault-trigger"
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Seal 3D vxCore armor' : 'Cleave open 3D vxCore armor'}
          onClick={handleToggleMonolith}
          className="wx-core-trigger"
        >
          <canvas
            ref={anchorRef}
            data-testid="monolith-canvas"
            data-webgl-core="true"
            aria-hidden="true"
            className="wx-core-anchor"
          />
        </button>
      </div>

      {/* Optical Conduit Bus */}
      <svg aria-hidden="true" viewBox="0 0 460 24" className="wx-core-bus">
        <path d="M 230 0 L 230 10 L 78 10 L 78 24" fill="none" stroke="var(--wx-seam)" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d="M 230 0 L 230 24" fill="none" stroke="var(--wx-seam)" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d="M 230 0 L 230 10 L 382 10 L 382 24" fill="none" stroke="var(--wx-seam)" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path
          d={activeConduitX === 230 ? 'M 230 0 L 230 24' : `M 230 0 L 230 10 L ${activeConduitX} 10 L ${activeConduitX} 24`}
          fill="none"
          stroke={activeStroke}
          strokeWidth={isOpen ? '2' : '1.4'}
          strokeOpacity={isOpen ? '0.95' : '0.68'}
          vectorEffect="non-scaling-stroke"
        />
        <circle cx="230" cy="10" r="2.6" fill={activeStroke} />
        <circle cx={activeConduitX} cy="21" r="2.4" fill={activeStroke} />
      </svg>

      {/* Channel Switchgear Blade Dock (3 segments, >= 44px touch targets) */}
      <div className="wx-blade-dock">
        {CHANNELS.map((ch) => {
          const locked = isOpen && activeId === ch.id;
          const chColor = isDark ? ch.accent : ch.accentLight;
          return (
            <button
              key={ch.id}
              type="button"
              data-testid={`core-satellite-${ch.id}`}
              data-locked={locked ? 'true' : 'false'}
              data-active={locked ? 'true' : 'false'}
              aria-pressed={locked}
              onClick={(e) => handleSelectChannel(ch, e)}
              className={`wx-channel-blade ${locked ? 'is-locked' : ''}`}
            >
              <span className="wx-channel-top">
                <span className="wx-channel-code">{ch.code}</span>
                <span
                  aria-hidden="true"
                  data-testid={`core-switch-led-${ch.id}`}
                  className="wx-channel-led"
                  style={{ backgroundColor: locked ? '#FFFFFF' : chColor }}
                />
              </span>
              <span className="wx-channel-label">{ch.label}</span>
              <span className="wx-channel-val">{ch.value}</span>
              <span
                aria-hidden="true"
                className="wx-channel-bar"
                style={{ backgroundColor: locked ? '#FFFFFF' : chColor, opacity: locked ? 0.95 : 0.45 }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CommandCore;
