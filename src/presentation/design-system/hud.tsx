import React from 'react';
import { calculateFilledSegments } from './motion';
import { SciFiSideEnvironments } from './SciFiSideEnvironments';

/* -------------------------------------------------------------------------- */
/* Corner Brackets SVG / CSS Overlay                                          */
/* -------------------------------------------------------------------------- */
export const CornerBrackets: React.FC<{
  color?: string;
  size?: number;
}> = ({ color = 'var(--accent-primary)', size = 10 }) => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 border-t-[1.5px] border-l-[1.5px]"
      style={{ width: size, height: size, borderColor: color, opacity: 0.72 }}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 right-0 border-b-[1.5px] border-r-[1.5px]"
      style={{ width: size, height: size, borderColor: color, opacity: 0.72 }}
    />
  </>
);

/* -------------------------------------------------------------------------- */
/* Chamfered Instrument Panel                                                 */
/* -------------------------------------------------------------------------- */
export interface ChamferPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article' | 'aside';
  chamfer?: 'sm' | 'md' | 'lg';
  brackets?: boolean;
  accentTop?: boolean;
  accentColor?: string;
  interactive?: boolean;
}

export const ChamferPanel: React.FC<ChamferPanelProps> = ({
  as = 'section',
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

  return (
    <Tag
      className={`hud-surface ${chamferClass} ${
        interactive ? 'hud-interactive transition-colors duration-150' : ''
      } ${className}`}
      {...rest}
    >
      {accentTop && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-4 h-[1.5px]"
          style={{
            background: `linear-gradient(90deg, ${accentColor} 0%, transparent 72%)`,
            opacity: 0.75,
          }}
        />
      )}
      {brackets && <CornerBrackets color={accentColor} />}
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
    <div className="relative hud-surface chamfer-xs px-3 py-2.5 flex flex-col justify-between gap-1.5 min-w-0 overflow-hidden">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-3 h-[1.5px]"
        style={{
          background: `linear-gradient(90deg, ${accentColor} 0%, transparent 65%)`,
          opacity: 0.72,
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9.5px] font-mono tracking-[0.11em] uppercase text-[var(--ink-muted)] truncate">
          {label}
        </span>
        {icon && (
          <span
            className="w-6 h-6 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] inline-flex items-center justify-center shrink-0"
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
        {detail && <p className="text-[11px] text-[var(--ink-secondary)] truncate">{detail}</p>}
      </div>
      {clampedProgress !== undefined && (
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-[var(--surface-subtle)] overflow-hidden"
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
            className={`font-display font-bold tabular-nums text-[var(--ink-primary)] tracking-tight leading-none ${
              size === 'sm' ? 'text-xl xl:text-2xl' : 'text-2xl sm:text-[1.65rem]'
            }`}
          >
            {overallPct}%
          </span>
          <span className="font-mono text-[8px] xl:text-[9px] tracking-[0.14em] uppercase text-[var(--ink-muted)] mt-1">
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
    {/* Deep atmospheric radial horizon illumination (pure static CSS gradients) */}
    <div
      className="absolute inset-0 opacity-45 dark:opacity-100"
      style={{
        background:
          'radial-gradient(ellipse 64% 48% at 50% 46%, rgba(34, 211, 238, 0.085) 0%, rgba(14, 165, 233, 0.025) 42%, transparent 74%)',
      }}
    />
    <div
      className="absolute inset-x-0 top-0 h-[280px] opacity-30 dark:opacity-80"
      style={{
        background:
          'radial-gradient(ellipse 56% 42% at 50% -10%, var(--accent-glow) 0%, transparent 72%)',
      }}
    />

    {/* Two-tier technical lattice grid */}
    <div className="absolute inset-0 hud-bg-grid opacity-70 dark:opacity-100" />

    {/* Edge coordinate rulers */}
    <div className="hud-bg-ruler-y absolute inset-y-0 left-[10px] w-[1px] opacity-20 dark:opacity-30" />
    <div className="hud-bg-ruler-y absolute inset-y-0 right-[10px] w-[1px] opacity-20 dark:opacity-30" />
    <div className="hud-bg-ruler-x absolute inset-x-0 top-[44px] h-[1px] opacity-15 dark:opacity-25" />

    {/* Lightweight static architectural SVG geometry in exposed outer margins */}
    <svg
      className="absolute inset-0 h-full w-full opacity-50 dark:opacity-75"
      viewBox="0 0 1920 1080"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      {/* Subtle outer structural framing rails */}
      <path
        d="M 72 110 L 116 66 L 420 66 M 1848 110 L 1804 66 L 1500 66"
        stroke="var(--border-subtle)"
        strokeWidth="1"
      />
      <path
        d="M 72 958 L 116 1002 L 420 1002 M 1848 958 L 1804 1002 L 1500 1002"
        stroke="var(--border-subtle)"
        strokeWidth="1"
      />

      {/* Horizontal sightlines converging softly toward the central display frame */}
      <line x1="28" y1="520" x2="340" y2="520" stroke="var(--accent-primary)" strokeOpacity="0.16" strokeWidth="1" />
      <line x1="1580" y1="520" x2="1892" y2="520" stroke="var(--accent-primary)" strokeOpacity="0.16" strokeWidth="1" />
      <line x1="960" y1="42" x2="960" y2="112" stroke="var(--accent-primary)" strokeOpacity="0.14" strokeWidth="1" />

      {/* Outer left & right precision alignment crosshairs */}
      <g stroke="var(--accent-primary)" strokeOpacity="0.28" strokeWidth="1">
        <path d="M 164 510 L 164 530 M 154 520 L 174 520" />
        <path d="M 1756 510 L 1756 530 M 1746 520 L 1766 520" />
        <circle cx="164" cy="520" r="14" strokeOpacity="0.12" />
        <circle cx="1756" cy="520" r="14" strokeOpacity="0.12" />
      </g>

      {/* Subtle corner angular registration chevrons in exposed dark field */}
      <g stroke="var(--accent-primary)" strokeOpacity="0.24" strokeWidth="1">
        <path d="M 96 150 L 96 124 L 122 124" />
        <path d="M 1824 150 L 1824 124 L 1798 124" />
        <path d="M 96 914 L 96 940 L 122 940" />
        <path d="M 1824 914 L 1824 940 L 1798 940" />
      </g>

      {/* Subtle large orbital arc framing the center console */}
      <circle
        cx="960"
        cy="520"
        r="620"
        stroke="var(--accent-primary)"
        strokeOpacity="0.06"
        strokeDasharray="6 14"
        strokeWidth="1"
      />
      <circle
        cx="960"
        cy="520"
        r="760"
        stroke="var(--border-subtle)"
        strokeOpacity="0.16"
        strokeWidth="1"
      />
    </svg>

    {/* Dynamic Left (Technical Data) & Right (Energy & System) Side Environments */}
    <SciFiSideEnvironments pathname={pathname} reducedMotion={reducedMotion} />

    {/* Subtle perimeter vignette so the central display console reads as focal anchor */}
    <div
      className="absolute inset-0 opacity-0 dark:opacity-100"
      style={{
        background:
          'radial-gradient(ellipse 84% 82% at 50% 48%, transparent 56%, rgba(1, 3, 6, 0.72) 100%)',
      }}
    />
  </div>
);
