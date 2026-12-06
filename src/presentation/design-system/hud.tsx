import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { calculateFilledSegments } from './motion';
import { SciFiSideEnvironments } from './SciFiSideEnvironments';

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
      <span className="min-w-0 leading-none">
        <span className="block truncate font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
          {label}
        </span>
        <span className="mt-0.5 block truncate font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
          {value}
        </span>
      </span>
    </>
  );
  const sharedProps = {
    'data-testid': testId,
    'aria-label': ariaLabel,
    className: `inline-flex min-w-0 items-center gap-1.5 border bg-[var(--surface-scrim)] px-2 py-1 text-left transition-[border-color,box-shadow] duration-200 ${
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
/* Corner Brackets SVG / CSS Overlay                                          */
/* -------------------------------------------------------------------------- */
export const CornerBrackets: React.FC<{
  color?: string;
  size?: number;
}> = ({ color = 'var(--accent-primary)', size = 9 }) => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 border-t border-l"
      style={{ width: size, height: size, borderColor: color, opacity: 0.42 }}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 right-0 border-b border-r"
      style={{ width: size, height: size, borderColor: color, opacity: 0.42 }}
    />
  </>
);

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
  size?: 'sm' | 'md';
  showLegend?: boolean;
}> = ({ habitPct, taskPct, focusPct, overallPct, size = 'md', showLegend = true }) => {
  const clamp = (v: number) => Math.max(0, Math.min(100, v));

  const hexPoints = (r: number) => {
    const pts: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const angle = (Math.PI / 3) * i - Math.PI / 2;
      const x = 130 + r * Math.cos(angle);
      const y = 130 + r * Math.sin(angle);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const hexPerimeter = (r: number) => 6 * r;
  const outerR = 104;
  const midR = 86;
  const innerR = 68;

  const outerPerim = hexPerimeter(outerR);
  const midPerim = hexPerimeter(midR);
  const innerPerim = hexPerimeter(innerR);
  const dialDim =
    size === 'sm'
      ? 'w-[96px] h-[96px] xl:w-[106px] xl:h-[106px]'
      : 'w-[120px] h-[120px] sm:w-[130px] sm:h-[130px]';

  return (
    <div className="flex flex-col items-center" data-testid="hex-momentum-reactor">
      <div className={`relative ${dialDim} flex items-center justify-center`}>
        <svg
          viewBox="0 0 260 260"
          className="w-full h-full"
          role="img"
          aria-label={`Daily momentum reactor at ${overallPct}%: habits ${habitPct}%, tasks ${taskPct}%, focus ${focusPct}%`}
        >
          {/* Outer dashed optical reticle */}
          <polygon
            points={hexPoints(118)}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="1"
            strokeDasharray="6 6"
            strokeOpacity="0.32"
          />

          {/* Subtle cardinal registration ticks (static SVG, zero GPU overhead) */}
          <g stroke="var(--accent-primary)" strokeOpacity="0.38" strokeWidth="1.4">
            <line x1="130" y1="4" x2="130" y2="12" />
            <line x1="130" y1="248" x2="130" y2="256" />
            <line x1="8" y1="130" x2="16" y2="130" />
            <line x1="244" y1="130" x2="252" y2="130" />
          </g>

          {/* Track Hexagons */}
          <polygon points={hexPoints(outerR)} fill="none" stroke="var(--surface-subtle)" strokeWidth="7" />
          <polygon points={hexPoints(midR)} fill="none" stroke="var(--surface-subtle)" strokeWidth="6" />
          <polygon points={hexPoints(innerR)} fill="none" stroke="var(--surface-subtle)" strokeWidth="5" />

          {/* Active Signal Hexes: Outer=Habits (Cyan), Mid=Tasks (Gold), Inner=Focus (Emerald) */}
          <polygon
            points={hexPoints(outerR)}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="7"
            strokeDasharray={outerPerim}
            strokeDashoffset={outerPerim * (1 - clamp(habitPct) / 100)}
            className="transition-all duration-500 ease-out"
          />
          <polygon
            points={hexPoints(midR)}
            fill="none"
            stroke="var(--highlight-primary)"
            strokeWidth="6"
            strokeDasharray={midPerim}
            strokeDashoffset={midPerim * (1 - clamp(taskPct) / 100)}
            className="transition-all duration-500 ease-out"
          />
          <polygon
            points={hexPoints(innerR)}
            fill="none"
            stroke="var(--signal-emerald)"
            strokeWidth="5"
            strokeDasharray={innerPerim}
            strokeDashoffset={innerPerim * (1 - clamp(focusPct) / 100)}
            className="transition-all duration-500 ease-out"
          />

          {/* Core Hex Plate */}
          <polygon
            points={hexPoints(54)}
            fill="var(--surface-elevated)"
            stroke="var(--border-strong)"
            strokeWidth="1.2"
          />

          {/* Corner Vertex Nodes on Outer Hex */}
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const angle = (Math.PI / 3) * i - Math.PI / 2;
            const cx = 130 + outerR * Math.cos(angle);
            const cy = 130 + outerR * Math.sin(angle);
            const lit = (i / 6) * 100 < overallPct;
            return (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={lit ? 3.2 : 2}
                fill={lit ? 'var(--accent-primary)' : 'var(--border-strong)'}
              />
            );
          })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span
            className={`font-hud font-bold tabular-nums text-[var(--ink-primary)] tracking-tight leading-none ${
              size === 'sm' ? 'text-xl xl:text-2xl' : 'text-2xl sm:text-[1.65rem]'
            }`}
          >
            {overallPct}%
          </span>
          <span className="font-mono text-[9px] tracking-[0.12em] uppercase text-[var(--ink-muted)] mt-1">
            Daily Core
          </span>
        </div>
      </div>

      {/* Calibrated Ring Legend */}
      {showLegend && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10.5px] font-mono tabular-nums text-[var(--ink-secondary)] mt-1.5">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-1 bg-[var(--accent-primary)]" aria-hidden="true" />
            <span>Habits</span>
            <strong className="text-[var(--ink-primary)]">{habitPct}%</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-1 bg-[var(--highlight-primary)]" aria-hidden="true" />
            <span>Tasks</span>
            <strong className="text-[var(--ink-primary)]">{taskPct}%</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-1 bg-[var(--signal-emerald)]" aria-hidden="true" />
            <span>Focus</span>
            <strong className="text-[var(--ink-primary)]">{focusPct}%</strong>
          </span>
        </div>
      )}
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
