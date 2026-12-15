import React, { useEffect, useRef, useState } from 'react';
const MECHA_REACTOR_SURGE_EVENT = 'vossan:reactor-surge';
import { useReducedMotionSafe } from '../design-system/motion';
if (typeof window !== 'undefined') { void import('./ObsidianCyberKit.css'); }

/* -------------------------------------------------------------------------- */
/* 1. ObsidianArmor — Double-Layer Sealed Chamfer + rAF Pointer Specular Edge */
/* -------------------------------------------------------------------------- */
export interface ObsidianArmorProps extends React.HTMLAttributes<HTMLDivElement> {
  chamferPx?: number;
  innerClassName?: string;
  children: React.ReactNode;
}

export const ObsidianArmor: React.FC<ObsidianArmorProps> = ({
  chamferPx = 18,
  className = '',
  innerClassName = '',
  style,
  children,
  ...rest
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number>(0);
  const finePointerRef = useRef<boolean>(false);
  const reducedMotion = useReducedMotionSafe();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    finePointerRef.current = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  const handlePointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    rest.onPointerMove?.(e);
    if (reducedMotion || !finePointerRef.current) return;
    const el = outerRef.current;
    if (!el) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      const rect = el.getBoundingClientRect();
      const x = Math.round(clientX - rect.left);
      const y = Math.round(clientY - rect.top);
      el.style.setProperty('--obs-mx', `${x}px`);
      el.style.setProperty('--obs-my', `${y}px`);
      el.style.setProperty('--obs-hover', '1');
    });
  };

  const handlePointerLeave: React.PointerEventHandler<HTMLDivElement> = (e) => {
    rest.onPointerLeave?.(e);
    const el = outerRef.current;
    if (!el) return;
    el.style.setProperty('--obs-hover', '0');
  };

  return (
    <div
      {...rest}
      ref={outerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`obs-armor ${className}`}
      style={{ '--obs-cut': `${chamferPx}px`, ...style } as React.CSSProperties}
    >
      <div className={`obs-armor-inner ${innerClassName}`}>{children}</div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. PlasmaConduit — Single-Focal GPU-Safe Active Perimeter Laser Beam       */
/* -------------------------------------------------------------------------- */
export interface PlasmaConduitProps {
  active?: boolean;
  tone?: 'cyan' | 'emerald' | 'orange';
  chamferPx?: number;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const PlasmaConduit: React.FC<PlasmaConduitProps> = ({
  active = true,
  tone = 'cyan',
  chamferPx = 10,
  className = '',
  bodyClassName = '',
  children,
}) => {
  const reducedMotion = useReducedMotionSafe();
  return (
    <div
      data-plasma-conduit={active ? 'active' : 'idle'}
      data-tone={tone}
      className={`obs-plasma-conduit ${className}`}
      style={{ '--conduit-cut': `${chamferPx}px` } as React.CSSProperties}
    >
      {active && !reducedMotion && <span aria-hidden="true" className="obs-plasma-conduit-beam" />}
      <div className={`obs-plasma-conduit-body ${bodyClassName}`}>{children}</div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3a. KineticNumber — 260ms rAF Rolling Numeral                              */
/* -------------------------------------------------------------------------- */
export const KineticNumber: React.FC<{
  value: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}> = ({ value, durationMs = 260, prefix = '', suffix = '', className = '' }) => {
  const reducedMotion = useReducedMotionSafe();
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    if (reducedMotion || currentRef.current === value) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }
    const startVal = currentRef.current;
    const delta = value - startVal;
    const startTime = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + delta * eased);
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, reducedMotion]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* 3b. RpgTrailingXpBar — Instant Ghost Jump (0ms) + 340ms Plasma Catch-Up    */
/* -------------------------------------------------------------------------- */
export const RpgTrailingXpBar: React.FC<{
  pct: number;
  className?: string;
  ariaLabel?: string;
}> = ({ pct, className = '', ariaLabel = 'Experience progress' }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const reducedMotion = useReducedMotionSafe();
  const prevRef = useRef(clamped);
  const [ghostPct, setGhostPct] = useState(clamped);
  const [primaryPct, setPrimaryPct] = useState(clamped);
  const [isGain, setIsGain] = useState(false);
  const [surgeKey, setSurgeKey] = useState(0);
  const [surging, setSurging] = useState(false);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = clamped;

    if (reducedMotion) {
      setIsGain(false);
      setGhostPct(clamped);
      setPrimaryPct(clamped);
      return;
    }

    if (clamped > prev) {
      setIsGain(true);
      setGhostPct(clamped);
      const raf = requestAnimationFrame(() => {
        setPrimaryPct(clamped);
      });
      return () => cancelAnimationFrame(raf);
    } else {
      setIsGain(false);
      setGhostPct(clamped);
      setPrimaryPct(clamped);
    }
  }, [clamped, reducedMotion]);

  useEffect(() => {
    let timer = 0;
    const onSurge = () => {
      if (reducedMotion) return;
      setSurging(true);
      setSurgeKey((k) => k + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setSurging(false), 380);
    };
    window.addEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
    return () => {
      window.removeEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
      window.clearTimeout(timer);
    };
  }, [reducedMotion]);

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      data-vfx-xp-target="true"
      data-surging={surging ? 'true' : 'false'}
      data-testid="rpg-trailing-xp-bar"
      className={`obs-xp-track ${className}`}
    >
      <span
        data-testid="xp-ghost-bar"
        className="obs-xp-ghost"
        style={{
          width: `${ghostPct}%`,
          transition: isGain ? 'none' : 'width 180ms ease-out',
        }}
      />
      <span
        data-testid="xp-primary-bar"
        className="obs-xp-primary"
        style={{
          width: `${primaryPct}%`,
          transition: reducedMotion
            ? 'none'
            : isGain
              ? 'width 340ms cubic-bezier(0.22, 1, 0.36, 1) 55ms'
              : 'width 180ms ease-out',
        }}
      />
      {surging && <span key={surgeKey} aria-hidden="true" className="obs-xp-surge-sweep" />}
    </div>
  );
};
