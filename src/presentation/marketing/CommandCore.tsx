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
    code: '01',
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
    code: '02',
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
    code: '03',
    label: 'LEVEL',
    value: 'LV 12',
    subtitle: 'Wayfinder · 68%',
    detail: '+320 XP this week',
    accent: '#FF6A1A',
    accentLight: '#C84306',
    tone: 'ignite',
  },
];

export const CommandCore: React.FC<CommandCoreProps> = ({ poweredOn = true }) => {
  const reducedMotion = useReducedMotionSafe();
  const stageRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLCanvasElement>(null);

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

  // Sync active channel and prism state to StageCanvas
  useEffect(() => {
    setCoreState({ channel: activeId, isOpen });
  }, [activeId, isOpen]);

  // Track fine pointers for prism yaw/pitch response on desktop
  useEffect(() => {
    const el = stageRef.current;
    if (!el || reducedMotion || typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function' && !window.matchMedia('(pointer: fine)').matches) return;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1));
      setCoreState({ pointer: { x: nx, y: ny, active: true } });
    };
    const onLeave = () => {
      setCoreState({ pointer: { x: 0, y: 0, active: false } });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [reducedMotion]);

  const fireChannelVfx = useCallback(
    (el: HTMLElement | null, tier: 'routine' | 'ceremony', ch: VaultChannel) => {
      if (typeof window === 'undefined') return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const isMobile = vw < 640;

      const anchorRect = anchorRef.current?.getBoundingClientRect();
      const hasAnchor = anchorRect && anchorRect.width > 0 && anchorRect.height > 0;
      const fallbackTargetX = isMobile ? 0.5 : 0.7;
      const fallbackTargetY = isMobile ? 0.3 : 0.5;
      const targetCx = hasAnchor ? anchorRect.left + anchorRect.width * 0.5 : fallbackTargetX * vw;
      const targetCy = hasAnchor ? anchorRect.top + anchorRect.height * 0.5 : (1 - fallbackTargetY) * vh;
      const targetX = hasAnchor ? targetCx / vw : fallbackTargetX;
      const targetY = hasAnchor ? 1 - targetCy / vh : fallbackTargetY;

      const originRect = el?.getBoundingClientRect() ?? stageRef.current?.getBoundingClientRect();
      const originCx = originRect ? originRect.left + originRect.width * 0.74 : targetCx;
      const originCy = originRect ? originRect.top + 3 : targetCy;
      const originX = originCx / vw;
      const originY = 1 - originCy / vh;

      emitObsidianPulse({ clientX: targetCx, clientY: targetCy });
      emitStageImpact({
        kind: 'slash',
        originX,
        originY,
        targetX,
        targetY,
        tone: ch.tone,
        intensity: tier === 'ceremony' ? 1 : 0.85,
      });
      if (tier === 'ceremony') {
        emitStageImpact({ kind: 'shockwave', originX: targetX, originY: targetY, tone: ch.tone });
        emitStageImpact({ kind: 'impact', originX: targetX, originY: targetY, tone: ch.tone });
      }
    },
    [],
  );

  const handleToggleMonolith = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    setCoreState({ isOpen: nextOpen, channelNonce: Date.now() });
    playInterfaceSound(nextOpen ? 'burst' : 'toggle');
    triggerMicroHaptic(nextOpen ? 'confirm' : 'detent', { reducedMotion });
    fireChannelVfx(e.currentTarget, nextOpen ? 'ceremony' : 'routine', activeChannel);
  };

  const handleSelectChannel = (ch: VaultChannel, e: React.MouseEvent<HTMLButtonElement>) => {
    const wasClosed = !isOpen;
    setActiveId(ch.id);
    setIsOpen(true);
    setCoreState({ channel: ch.id, isOpen: true, channelNonce: Date.now() });
    playInterfaceSound(wasClosed ? 'burst' : 'confirm');
    triggerMicroHaptic('detent', { reducedMotion });
    fireChannelVfx(e.currentTarget, wasClosed || ch.id === 'level' ? 'ceremony' : 'routine', ch);
  };

  const activeStroke = isDark ? activeChannel.accent : activeChannel.accentLight;

  return (
    <div
      ref={stageRef}
      data-testid="welcome-command-core"
      data-vault-open={isOpen ? 'true' : 'false'}
      data-wx-fast-scroll={fastScroll ? 'true' : 'false'}
      className={`wx-core-wrap ${poweredOn ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Frameless floating Cyber-OS telemetry strip */}
      <div
        data-testid="armor-vault-readout"
        className="wx-core-readout"
        style={{ ['--wx-readout-accent' as string]: activeStroke }}
      >
        <div className="wx-core-readout-left">
          <span className="wx-mono-label">
            <span
              aria-hidden="true"
              className="wx-status-pip"
              style={{ backgroundColor: isOpen ? activeStroke : 'var(--wx-cobalt)' }}
            />
            <span>{isOpen ? `LIVE OS · ${activeChannel.label} ACTIVE` : 'LIVE OS · READY'}</span>
          </span>
          <span className="wx-core-sub">
            {isOpen ? `${activeChannel.subtitle} · ${activeChannel.detail}` : 'Click prism or switch mode'}
          </span>
        </div>
        <span className="wx-core-value">{activeChannel.value}</span>
      </div>

      {/* Pure transparent 3D energy prism stage — zero overlays */}
      <div className="wx-monolith-bay">
        <button
          type="button"
          data-testid="armor-vault-trigger"
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Collapse 3D energy prism' : 'Expand 3D energy prism'}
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

      {/* 3 translucent chamfered optical glass channel wings */}
      <div className="wx-wing-dock">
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
              data-tone={ch.tone}
              aria-pressed={locked}
              onClick={(e) => handleSelectChannel(ch, e)}
              className={`wx-channel-wing ${locked ? 'is-locked' : ''}`}
              style={{ ['--wx-wing-accent' as string]: chColor }}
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
                style={{ backgroundColor: locked ? '#FFFFFF' : chColor, opacity: locked ? 0.96 : 0.45 }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CommandCore;
