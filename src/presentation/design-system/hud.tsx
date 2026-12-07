import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, Crosshair, Flame } from 'lucide-react';
import { calculateFilledSegments } from './motion';
import { SciFiSideEnvironments } from './SciFiSideEnvironments';
import { playInterfaceSound } from './sound';
import { Button, EmptyState } from './primitives';
import { CornerBrackets } from './CornerBrackets';
export { CornerBrackets } from './CornerBrackets';

export interface TelemetryChipProps {
  icon?: React.ReactNode;
  label: string;
  value: React.ReactNode;
  tone?: 'accent' | 'amber' | 'emerald' | 'magenta' | 'neutral';
  to?: string;
  onClick?: () => void;
  animateChange?: boolean;
  testId?: string;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
}

export const TelemetryChip: React.FC<TelemetryChipProps> = ({
  icon,
  label,
  value,
  tone = 'neutral',
  to,
  onClick,
  animateChange = false,
  testId,
  ariaLabel,
  className = '',
  compact = false,
}) => {
  const [highlighted, setHighlighted] = useState(false);
  const previousValue = useRef(value);
  const tones = {
    accent: 'var(--accent-primary)',
    amber: 'var(--state-warning)',
    emerald: 'var(--signal-emerald)',
    magenta: 'var(--signal-magenta)',
    neutral: 'var(--ink-secondary)',
  };

  useEffect(() => {
    if (previousValue.current === value) return;
    previousValue.current = value;
    if (!animateChange || document.documentElement.dataset.hudIntensity === 'minimal') return;
    setHighlighted(true);
    const timeout = window.setTimeout(() => setHighlighted(false), 200);
    return () => window.clearTimeout(timeout);
  }, [animateChange, value]);

  const content = (
    <>
      {icon && <span aria-hidden="true" className="shrink-0" style={{ color: tones[tone] }}>{icon}</span>}
      {compact ? (
        <span className="flex min-w-0 items-baseline gap-1 whitespace-nowrap leading-none">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]">{label}</span>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">{value}</span>
        </span>
      ) : (
        <span className="min-w-0 leading-none">
          <span className="block truncate font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
            {label}
          </span>
          <span className="mt-0.5 block truncate font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
            {value}
          </span>
        </span>
      )}
    </>
  );
  const sharedProps = {
    'data-testid': testId,
    'aria-label': ariaLabel,
    className: `inline-flex min-w-0 items-center gap-1.5 border bg-[var(--surface-scrim)] text-left transition-[border-color,box-shadow] duration-200 ${
      compact ? 'h-[24px] min-h-0 max-sm:h-[36px] px-1.5' : 'px-2 py-1'
    } ${
      highlighted ? 'border-[var(--accent-primary)] shadow-[0_0_0_1px_var(--accent-primary)]' : 'border-[var(--border-subtle)]'
    } ${className}`,
  };

  if (to) {
    return <Link to={to} {...sharedProps}>{content}</Link>;
  }
  if (onClick) {
    return <button type="button" onClick={onClick} {...sharedProps}>{content}</button>;
  }
  return <div {...sharedProps}>{content}</div>;
};

/* -------------------------------------------------------------------------- */
/* Chamfered Instrument Panel (3-Tier Surface Grammar: hero / default / quiet)*/
/* -------------------------------------------------------------------------- */
export interface ChamferPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article' | 'aside';
  variant?: 'default' | 'hero' | 'quiet';
  chamfer?: 'sm' | 'md' | 'lg';
  brackets?: boolean;
  accentTop?: boolean;
  accentColor?: string;
  interactive?: boolean;
}

export const ChamferPanel: React.FC<ChamferPanelProps> = ({
  as = 'section',
  variant = 'default',
  chamfer = 'md',
  brackets = false,
  accentTop = false,
  accentColor = 'var(--accent-primary)',
  interactive = false,
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  const chamferClass = chamfer === 'lg' ? 'chamfer-lg' : chamfer === 'sm' ? 'chamfer-sm' : 'chamfer-md';
  const surfaceClass =
    variant === 'hero'
      ? 'hud-surface-hero'
      : variant === 'quiet'
        ? 'hud-surface-quiet'
        : 'hud-surface';

  return (
    <Tag
      className={`${surfaceClass} ${chamferClass} ${
        interactive ? 'hud-interactive transition-[background-color,border-color,transform] duration-150' : ''
      } ${className}`}
      {...rest}
    >
      {(accentTop || variant === 'hero') && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-5 h-[1.5px]"
          style={{
            background: `linear-gradient(90deg, ${accentColor} 0%, transparent 68%)`,
            opacity: variant === 'hero' ? 0.85 : 0.45,
          }}
        />
      )}
      {(brackets || variant === 'hero') && <CornerBrackets color={accentColor} />}
      {children}
    </Tag>
  );
};

/* -------------------------------------------------------------------------- */
/* Hex-Core Node / Emblem Badge                                               */
/* -------------------------------------------------------------------------- */
export const HexBadge: React.FC<{
  size?: number;
  active?: boolean;
  reticle?: boolean;
  color?: string;
  children: React.ReactNode;
  className?: string;
}> = ({
  size = 44,
  active = false,
  reticle = false,
  color = 'var(--accent-primary)',
  children,
  className = '',
}) => (
  <div
    className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
    style={{ width: size, height: size }}
  >
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className="absolute inset-0"
      aria-hidden="true"
    >
      {reticle && (
        <polygon
          points="32,2 58,17 58,47 32,62 6,47 6,17"
          fill="none"
          stroke={color}
          strokeWidth="1"
          strokeDasharray="4 4"
          strokeOpacity={active ? '0.65' : '0.3'}
          className={active ? 'hud-reticle-spin' : undefined}
        />
      )}
      <polygon
        points="32,6 54.5,19 54.5,45 32,58 9.5,45 9.5,19"
        fill={active ? 'var(--accent-soft)' : 'var(--surface-subtle)'}
        stroke={active ? color : 'var(--border-strong)'}
        strokeWidth={active ? '1.8' : '1.2'}
      />
    </svg>
    <div className="relative z-10 flex items-center justify-center" style={{ color: active ? color : 'var(--ink-secondary)' }}>
      {children}
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/* Precision Segmented Energy Gauge                                           */
/* -------------------------------------------------------------------------- */
export const SegmentedGauge: React.FC<{
  percent: number;
  segments?: number;
  height?: number;
  color?: string;
  label?: string;
  className?: string;
}> = ({
  percent,
  segments = 20,
  height = 10,
  color = 'var(--accent-primary)',
  label,
  className = '',
}) => {
  const filledCount = calculateFilledSegments(percent, segments);

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(Math.max(0, Math.min(100, percent)))}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress gauge'}
      className={`flex items-center gap-[3px] w-full ${className}`}
      style={{ height }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const isFilled = idx < filledCount;
        const isLeading = idx === filledCount - 1 && filledCount > 0;
        return (
          <span
            key={idx}
            className="flex-1 h-full transition-opacity duration-200"
            style={{
              transform: 'skewX(-18deg)',
              backgroundColor: isFilled ? color : 'var(--surface-subtle)',
              border: isFilled ? `1px solid ${color}` : '1px solid var(--border-subtle)',
              opacity: isFilled ? (isLeading ? 1 : 0.86) : 0.72,
              boxShadow: isLeading ? `0 0 8px ${color}` : undefined,
            }}
          />
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Dual-Balance Experience Gauge (Permanent Committed + Provisional Pending)  */
/* -------------------------------------------------------------------------- */
export const DualXpGauge: React.FC<{
  committedPercent: number;
  pendingPercent: number;
  segments?: number;
  height?: number;
  committedColor?: string;
  pendingColor?: string;
  label?: string;
  showEndMarkers?: boolean;
  className?: string;
}> = ({
  committedPercent,
  pendingPercent,
  segments = 24,
  height = 11,
  committedColor = 'var(--accent-primary)',
  pendingColor = 'var(--highlight-primary)',
  label,
  showEndMarkers = false,
  className = '',
}) => {
  const safeCommitted = Math.max(0, Math.min(100, committedPercent));
  const safePending = Math.max(0, Math.min(100 - safeCommitted, pendingPercent));
  const committedCount = calculateFilledSegments(safeCommitted, segments);
  const totalCount = Math.min(
    segments,
    safePending > 0
      ? Math.max(committedCount + 1, calculateFilledSegments(safeCommitted + safePending, segments))
      : committedCount,
  );

  return (
    <div className={`w-full space-y-1.5 ${className}`}>
      <div
        role="progressbar"
        aria-valuenow={Math.round(safeCommitted + safePending)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={
          label ??
          `Experience progress: ${Math.round(safeCommitted)}% permanent, ${Math.round(safePending)}% provisional pending`
        }
        className="flex items-center gap-[3px] w-full"
        style={{ height }}
      >
        {Array.from({ length: segments }).map((_, idx) => {
          const isCommitted = idx < committedCount;
          const isPending = !isCommitted && idx < totalCount;
          const isLeadingCommitted = isCommitted && idx === committedCount - 1 && totalCount === committedCount;
          const isLeadingPending = isPending && idx === totalCount - 1;

          return (
            <span
              key={idx}
              data-segment-state={isCommitted ? 'permanent' : isPending ? 'pending' : 'empty'}
              className="flex-1 h-full transition-opacity duration-200"
              style={{
                transform: 'skewX(-14deg)',
                backgroundColor: isCommitted
                  ? committedColor
                  : isPending
                    ? 'transparent'
                    : 'var(--surface-subtle)',
                backgroundImage: isPending
                  ? `repeating-linear-gradient(135deg, ${pendingColor} 0px, ${pendingColor} 2px, transparent 2px, transparent 5px)`
                  : undefined,
                border: isCommitted
                  ? `1px solid ${committedColor}`
                  : isPending
                    ? `1.5px dashed ${pendingColor}`
                    : '1px solid var(--border-subtle)',
                opacity: isCommitted ? (isLeadingCommitted ? 1 : 0.9) : isPending ? 0.95 : 0.65,
                boxShadow: isLeadingCommitted
                  ? `0 0 6px ${committedColor}`
                  : isLeadingPending
                    ? `0 0 6px ${pendingColor}`
                    : undefined,
              }}
            />
          );
        })}
      </div>
      {showEndMarkers && (
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
          <span>
            Permanent:{' '}
            <strong className="text-[var(--ink-primary)]">{Math.round(safeCommitted)}%</strong>
          </span>
          {safePending > 0 ? (
            <span className="text-[var(--highlight-primary)]">
              +{Math.round(safePending)}% Provisional ({Math.round(safeCommitted + safePending)}% projected)
            </span>
          ) : (
            <span>No provisional XP pending</span>
          )}
        </div>
      )}
    </div>
  );
};

export const XpLevelRing: React.FC<{
  displayedXp: number;
  pendingXp: number;
  pendingPercent: number;
  levelInfo: { level: number; progressPercent: number };
  size?: number;
}> = ({ displayedXp, pendingXp, pendingPercent, levelInfo, size = 48 }) => {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const committed = Math.max(0, Math.min(100, levelInfo.progressPercent));
  const pending = Math.max(0, Math.min(100 - committed, pendingPercent));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r={radius} fill="none" stroke="var(--surface-subtle)" strokeWidth="3" />
        <circle
          cx="24" cy="24" r={radius} fill="none" stroke="var(--accent-primary)" strokeWidth="3"
          strokeDasharray={`${circumference * committed / 100} ${circumference}`}
        />
        <circle
          cx="24" cy="24" r={radius} fill="none" stroke="var(--highlight-primary)" strokeWidth="3"
          strokeDasharray={`${circumference * pending / 100} ${circumference}`}
          strokeDashoffset={-circumference * committed / 100}
        />
      </svg>
      <span className="absolute flex flex-col items-center font-hud text-[11px] font-bold leading-none text-[var(--ink-primary)]">
        LV {String(levelInfo.level).padStart(2, '0')}
      </span>
      <span className="sr-only">
        Level {levelInfo.level}, {displayedXp} displayed XP, {pendingXp} pending XP.
      </span>
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* Tactical Telemetry Metric Tile                                             */
/* -------------------------------------------------------------------------- */
export const TelemetryMetric: React.FC<{
  label: string;
  value: string | number;
  detail?: string;
  accentColor?: string;
  icon?: React.ReactNode;
  progress?: number;
}> = ({ label, value, detail, accentColor = 'var(--accent-primary)', icon, progress }) => {
  const clampedProgress =
    typeof progress === 'number' ? Math.max(0, Math.min(100, Math.round(progress))) : undefined;

  return (
    <div className="relative hud-surface chamfer-sm px-3 py-2 flex flex-col justify-between gap-1 min-w-0 overflow-hidden">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-6 h-[1.5px]"
        style={{
          background: `linear-gradient(90deg, ${accentColor} 0%, transparent 55%)`,
          opacity: 0.55,
        }}
      />
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-medium text-[var(--ink-secondary)] truncate">
          {label}
        </span>
        {icon && (
          <span
            className="w-5 h-5 chamfer-xs bg-[var(--surface-subtle)] inline-flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5"
            style={{ color: accentColor }}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <p className="font-display text-lg sm:text-xl font-bold tabular-nums text-[var(--ink-primary)] tracking-tight leading-none">
          {value}
        </p>
        {detail && <p className="text-[11px] text-[var(--ink-muted)] truncate">{detail}</p>}
      </div>
      {clampedProgress !== undefined && (
        <div
          aria-hidden="true"
          className="h-[2.5px] w-full bg-[var(--surface-subtle)] overflow-hidden mt-0.5"
        >
          <div
            className="h-full transition-[width] duration-300"
            style={{ width: `${clampedProgress}%`, backgroundColor: accentColor }}
          />
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Meridian Signature Hex-Core Momentum Reactor (Compact Dashboard Module)    */
/* -------------------------------------------------------------------------- */
export const HexReactorDial: React.FC<{
  habitPct: number;
  taskPct: number;
  focusPct: number;
  overallPct: number;
  goalsPct?: number;
  size?: 'sm' | 'md';
  showLegend?: boolean;
  calibrationRequired?: boolean;
  intensityLevel?: 'minimal' | 'standard' | 'max';
  paused?: boolean;
  ariaLabel?: string;
}> = ({
  habitPct,
  taskPct,
  focusPct,
  overallPct,
  goalsPct = 0,
  size = 'md',
  showLegend = true,
  calibrationRequired = false,
  intensityLevel = 'standard',
  paused = false,
  ariaLabel,
}) => {
  const clamped = (value: number) => Math.max(0, Math.min(100, value));
  const dialRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [arcsDrawn, setArcsDrawn] = useState(intensityLevel === 'minimal');
  const [displayPct, setDisplayPct] = useState(intensityLevel === 'minimal' ? overallPct : 0);
  const displayPctRef = useRef(intensityLevel === 'minimal' ? overallPct : 0);
  const [shockwave, setShockwave] = useState(false);
  const previousPct = useRef(overallPct);
  const dialSize = size === 'sm' ? 'w-[96px] h-[96px] xl:w-[106px] xl:h-[106px]' : 'h-[140px] w-[140px]';
  const tracks = [
    { radius: 102, value: habitPct, color: 'var(--accent-primary)', width: 7 },
    { radius: 86, value: taskPct, color: 'var(--highlight-primary)', width: 6 },
    { radius: 70, value: focusPct, color: 'var(--signal-emerald)', width: 5 },
  ];

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !dialRef.current) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.1 });
    observer.observe(dialRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (intensityLevel === 'minimal') {
      setArcsDrawn(true);
      return;
    }
    if (!inView) return;
    const timer = window.setTimeout(() => setArcsDrawn(true), 0);
    return () => window.clearTimeout(timer);
  }, [inView, intensityLevel]);

  useEffect(() => {
    if (intensityLevel === 'minimal') {
      displayPctRef.current = overallPct;
      setDisplayPct(overallPct);
      previousPct.current = overallPct;
      return;
    }
    if (!inView) return;
    const from = displayPctRef.current;
    const started = performance.now();
    let frame = 0;
    let shockwaveTimeout = 0;
    const update = (now: number) => {
      const progress = Math.min(1, (now - started) / 650);
      const next = Math.round(from + (overallPct - from) * progress);
      displayPctRef.current = next;
      setDisplayPct(next);
      if (progress < 1) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    if (previousPct.current < 100 && overallPct === 100) {
      playInterfaceSound('complete');
      setShockwave(true);
      shockwaveTimeout = window.setTimeout(() => setShockwave(false), 700);
    }
    previousPct.current = overallPct;
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(shockwaveTimeout);
    };
  }, [inView, intensityLevel, overallPct]);

  const label = ariaLabel ?? `Daily progress ${overallPct}%: habits ${habitPct}%, tasks ${taskPct}%, focus ${focusPct}%`;
  return (
    <div ref={dialRef} className="flex flex-col items-center" data-testid="hex-momentum-reactor">
      <div className={`relative ${dialSize} flex items-center justify-center`}>
        <svg viewBox="0 0 240 240" className="h-full w-full" role="img" aria-label={label}>
          <circle cx="120" cy="120" r="112" fill="none" stroke="var(--accent-primary)" strokeDasharray="3 7" strokeOpacity="0.3" />
          {Array.from({ length: 28 }, (_, index) => {
            const angle = (index / 28) * Math.PI * 2 - Math.PI / 2;
            const active = index < Math.round(clamped(goalsPct) / 100 * 28);
            return (
              <line
                key={index}
                x1={120 + Math.cos(angle) * 108}
                y1={120 + Math.sin(angle) * 108}
                x2={120 + Math.cos(angle) * 114}
                y2={120 + Math.sin(angle) * 114}
                stroke={active ? 'var(--signal-cobalt)' : 'var(--border-subtle)'}
                strokeWidth="2"
              />
            );
          })}
          {tracks.map(({ radius, value, color, width }, index) => {
            const circumference = 2 * Math.PI * radius;
            return (
              <g key={radius} transform="rotate(-90 120 120)">
                <circle cx="120" cy="120" r={radius} fill="none" stroke="var(--surface-subtle)" strokeWidth={width} opacity={calibrationRequired ? 0.35 : 1} />
                <circle
                  cx="120" cy="120" r={radius} fill="none" stroke={color} strokeWidth={width}
                  strokeDasharray={circumference}
                  strokeDashoffset={arcsDrawn ? circumference * (1 - clamped(value) / 100) : circumference}
                  strokeLinecap="butt"
                  className={calibrationRequired ? '' : 'hud-daily-core-arc'}
                  style={{ transitionDelay: intensityLevel === 'minimal' ? '0ms' : `${index * 120}ms` }}
                />
              </g>
            );
          })}
          {intensityLevel === 'max' && !paused && !calibrationRequired && (
            <circle r="3" fill="var(--accent-primary)" className="hud-photon-packet">
              <animateMotion dur="3s" repeatCount="indefinite" path="M120 18 A102 102 0 1 1 119.9 18" />
            </circle>
          )}
          {shockwave && intensityLevel !== 'minimal' && (
            <circle cx="120" cy="120" r="52" fill="none" stroke="var(--signal-emerald)" strokeWidth="2" className="hud-daily-core-shockwave" />
          )}
          {calibrationRequired && intensityLevel !== 'minimal' && !paused && (
            <polygon points="120,28 212,120 120,212 28,120" fill="none" stroke="var(--accent-primary)" strokeDasharray="4 5" className="hud-reticle-spin" />
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {calibrationRequired ? (
            <span className="max-w-[92px] font-mono text-[11px] font-semibold tracking-wide text-[var(--ink-secondary)]">
              CALIBRATION REQUIRED
            </span>
          ) : (
            <span className="font-hud text-[40px] font-bold leading-none tracking-tight text-[var(--ink-primary)] tabular-nums">
              {displayPct}%
            </span>
          )}
          <span className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">Daily Core</span>
        </div>
      </div>
      {calibrationRequired && (
        <Link to="/onboarding" className="mt-1 min-h-[44px] inline-flex items-center text-xs font-medium text-[var(--accent-primary)] underline">
          Run calibration
        </Link>
      )}
      {showLegend && !calibrationRequired && (
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[10.5px] tabular-nums text-[var(--ink-secondary)]">
          <span>Habits <strong>{habitPct}%</strong></span>
          <span>Tasks <strong>{taskPct}%</strong></span>
          <span>Focus <strong>{focusPct}%</strong></span>
        </div>
      )}
    </div>
  );
};

export function getStreakEnergyTier(streakLength: number): 'cyan' | 'amber' | 'magenta' {
  return streakLength >= 14 ? 'magenta' : streakLength >= 4 ? 'amber' : 'cyan';
}

export function isStreakAtRisk(todayMet: boolean, localHour: number): boolean {
  return !todayMet && localHour >= 18;
}

export const StreakEnergyMeter: React.FC<{
  streakLength: number;
  last7Days: boolean[];
  todayMet: boolean;
  now?: Date;
}> = ({ streakLength, last7Days, todayMet, now = new Date() }) => {
  const tier = getStreakEnergyTier(streakLength);
  const atRisk = isStreakAtRisk(todayMet, now.getHours());
  const color = atRisk ? 'var(--highlight-primary)' : tier === 'magenta' ? 'var(--signal-magenta)' : tier === 'amber' ? 'var(--highlight-primary)' : 'var(--accent-primary)';
  return (
    <div className="flex items-center gap-2" aria-label={`Current streak ${streakLength} days${atRisk ? ', at risk' : ''}`}>
      <Flame
        aria-hidden="true"
        className={`shrink-0 ${tier === 'magenta' ? 'h-6 w-6' : tier === 'amber' ? 'h-5 w-5' : 'h-4 w-4'} ${atRisk ? 'hud-streak-risk' : ''}`}
        fill={tier === 'magenta' && !atRisk ? color : 'none'}
        style={{ color }}
      />
      <div className="flex flex-col gap-0.5" aria-label="Seven-day streak history">
        {Array.from({ length: 7 }, (_, index) => {
          const met = Boolean(last7Days[index]);
          return <span key={index} aria-hidden="true" className="h-1 w-3" style={{ backgroundColor: met ? color : 'var(--surface-subtle)', border: '1px solid var(--border-subtle)' }} />;
        })}
      </div>
      <span className="font-mono text-xs tabular-nums text-[var(--ink-primary)]">{streakLength}d</span>
      {atRisk && <span className="font-mono text-[11px] uppercase text-[var(--highlight-primary)]">At risk</span>}
      <span className="sr-only">Streak energy tier: {tier}.</span>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Ambient Operating Environment Backdrop (Zero-JS, Low-GPU Architectural HUD) */
/* -------------------------------------------------------------------------- */
export const AmbientCommandBackdrop: React.FC<{
  pathname?: string;
  reducedMotion?: boolean;
}> = ({ pathname, reducedMotion = false }) => (
  <div
    aria-hidden="true"
    className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
  >
    {/* Subtle atmospheric horizon glow (pure static CSS gradients, zero GPU blur) */}
    <div
      className="absolute inset-0 opacity-30 dark:opacity-75"
      style={{
        background:
          'radial-gradient(ellipse 68% 48% at 50% 42%, rgba(34, 211, 238, 0.06) 0%, rgba(14, 165, 233, 0.018) 44%, transparent 74%)',
      }}
    />

    {/* Quiet architectural grid */}
    <div className="absolute inset-0 hud-bg-grid opacity-40 dark:opacity-55" />

    {/* Static ultra-subtle architectural side framing */}
    <SciFiSideEnvironments pathname={pathname} reducedMotion={reducedMotion} />

    {/* Perimeter vignette anchoring attention on the central workspace */}
    <div
      className="absolute inset-0 opacity-0 dark:opacity-100"
      style={{
        background:
          'radial-gradient(ellipse 84% 82% at 50% 48%, transparent 56%, rgba(2, 5, 11, 0.72) 100%)',
      }}
    />
  </div>
);

export const HudSkeleton: React.FC<{
  bootText?: string;
  className?: string;
  intensityLevel?: 'minimal' | 'standard' | 'max';
}> = ({
  bootText = 'LINKING LOCAL VAULT…',
  className = 'min-h-24',
  intensityLevel = 'standard',
}) => (
  <ChamferPanel chamfer="md" variant="quiet" className={`hud-skeleton relative overflow-hidden border border-[var(--border-subtle)] ${className}`}>
    {intensityLevel !== 'minimal' && <span aria-hidden="true" className="hud-skeleton-sweep pointer-events-none absolute inset-0" />}
    <div className="relative z-10 flex h-full min-h-12 items-center gap-2 px-3">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 bg-[var(--accent-primary)]" />
      <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">{bootText}</span>
    </div>
  </ChamferPanel>
);

export const HudEmptyState: React.FC<{
  code: string;
  title: string;
  description: string;
  action: React.ReactNode;
}> = ({ code, title, description, action }) => (
  <ChamferPanel chamfer="md" variant="quiet" className="p-3">
    <p className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wide text-[var(--accent-primary)]">
      <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />{code}
    </p>
    <EmptyState
      title={title}
      description={description}
      action={action}
    />
  </ChamferPanel>
);

export const HudAlert: React.FC<{
  code: string;
  message: string;
  title?: string;
  onRetry?: () => void;
  details?: string;
}> = ({ code, message, title = 'ALERT', onRetry, details }) => (
  <section role="alert" className="hud-glass relative overflow-hidden border border-[var(--signal-coral)]/60 p-3">
    <span aria-hidden="true" className="hud-scrim pointer-events-none absolute inset-0 z-0 opacity-80" />
    <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--signal-coral)]" aria-hidden="true" />
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--signal-coral)]">{title}</p>
          <p className="mt-1 font-mono text-[11px] uppercase text-[var(--ink-muted)]">{code}</p>
          <p className="mt-1 text-[12px] text-[var(--ink-primary)]">{message}</p>
          {details && (
            <details className="mt-2 text-[12px] text-[var(--ink-secondary)]">
              <summary className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] uppercase">
                <ChevronDown className="h-3 w-3" aria-hidden="true" /> Details
              </summary>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[12px]">{details}</pre>
            </details>
          )}
        </div>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            playInterfaceSound('alert');
            onRetry();
          }}
        >
          Retry
        </Button>
      )}
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* Glass Panel (extends ChamferPanel with blur, glow border, power-on reveal) */
/* -------------------------------------------------------------------------- */
export interface GlassPanelProps extends ChamferPanelProps {
  /** Animated clip-path "power-on" reveal (420ms). Disabled automatically under reduced motion via CSS. */
  powerOn?: boolean;
  /** Lift 2px + glow border on hover/focus-within. */
  hoverLift?: boolean;
  /** Solid scrim behind content for worst-case text contrast over animated backdrops. */
  scrim?: boolean;
}

export const GlassPanel: React.FC<GlassPanelProps> = ({
  powerOn = false,
  hoverLift = false,
  scrim = false,
  brackets = true,
  className = '',
  children,
  ...rest
}) => (
  <ChamferPanel
    brackets={brackets}
    className={`hud-glass ${powerOn ? 'hud-power-on' : ''} ${hoverLift ? 'hud-glass-hover' : ''} ${className}`}
    {...rest}
  >
    {scrim && <span aria-hidden="true" className="pointer-events-none absolute inset-0 hud-scrim opacity-70" />}
    <div className={scrim ? 'relative' : 'contents'}>{children}</div>
  </ChamferPanel>
);

/* -------------------------------------------------------------------------- */
/* HUD micro label / proof chip                                               */
/* -------------------------------------------------------------------------- */
export const HudChip: React.FC<{
  children: React.ReactNode;
  tone?: 'accent' | 'amber' | 'emerald' | 'magenta' | 'neutral';
  className?: string;
}> = ({ children, tone = 'accent', className = '' }) => {
  const color =
    tone === 'amber'
      ? 'var(--highlight-primary)'
      : tone === 'emerald'
        ? 'var(--signal-emerald)'
        : tone === 'magenta'
          ? 'var(--signal-magenta)'
          : tone === 'neutral'
            ? 'var(--ink-secondary)'
            : 'var(--accent-strong)';
  return (
    <span
      className={`inline-flex items-center gap-1.5 chamfer-xs border px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.14em] whitespace-nowrap bg-[var(--surface-scrim)] ${className}`}
      style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)`, color }}
    >
      <span aria-hidden="true" className="w-1.5 h-1.5 shrink-0" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
};
