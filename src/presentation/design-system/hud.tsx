import React from 'react';
import { calculateFilledSegments } from './motion';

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
}> = ({ label, value, detail, accentColor = 'var(--accent-primary)', icon }) => (
  <div className="hud-surface chamfer-sm p-3 flex flex-col justify-between gap-1.5 min-w-0">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[10px] font-mono tracking-[0.12em] uppercase text-[var(--ink-muted)] truncate">
        {label}
      </span>
      {icon && (
        <span className="shrink-0" style={{ color: accentColor }}>
          {icon}
        </span>
      )}
    </div>
    <div>
      <p className="font-display text-lg sm:text-xl font-bold tabular-nums text-[var(--ink-primary)] tracking-tight leading-tight">
        {value}
      </p>
      {detail && <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 truncate">{detail}</p>}
    </div>
  </div>
);

/* -------------------------------------------------------------------------- */
/* Meridian Signature Hex-Core Momentum Reactor (Dashboard Primary Anchor)    */
/* -------------------------------------------------------------------------- */
export const HexReactorDial: React.FC<{
  habitPct: number;
  taskPct: number;
  focusPct: number;
  overallPct: number;
}> = ({ habitPct, taskPct, focusPct, overallPct }) => {
  const clamp = (v: number) => Math.max(0, Math.min(100, v));

  // Regular hexagon perimeter helper for clean SVG strokeDashoffset animation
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

  return (
    <div className="flex flex-col items-center w-full" data-testid="hex-momentum-reactor">
      <div className="relative w-[192px] h-[192px] sm:w-[212px] sm:h-[212px] flex items-center justify-center">
        <svg
          viewBox="0 0 260 260"
          className="w-full h-full"
          role="img"
          aria-label={`Daily momentum reactor at ${overallPct}%: habits ${habitPct}%, tasks ${taskPct}%, focus ${focusPct}%`}
        >
          {/* Outer rotating dashed optical reticle */}
          <polygon
            points={hexPoints(118)}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="1"
            strokeDasharray="6 6"
            strokeOpacity="0.28"
            className="hud-reticle-spin"
          />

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
            className="transition-all duration-700 ease-out"
          />
          <polygon
            points={hexPoints(midR)}
            fill="none"
            stroke="var(--highlight-primary)"
            strokeWidth="6"
            strokeDasharray={midPerim}
            strokeDashoffset={midPerim * (1 - clamp(taskPct) / 100)}
            className="transition-all duration-700 ease-out"
          />
          <polygon
            points={hexPoints(innerR)}
            fill="none"
            stroke="var(--signal-emerald)"
            strokeWidth="5"
            strokeDasharray={innerPerim}
            strokeDashoffset={innerPerim * (1 - clamp(focusPct) / 100)}
            className="transition-all duration-700 ease-out"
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
          <span className="font-display text-3xl sm:text-4xl font-bold tabular-nums text-[var(--ink-primary)] tracking-tight">
            {overallPct}%
          </span>
          <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-[var(--ink-muted)] mt-1">
            Daily Core
          </span>
        </div>
      </div>

      {/* Calibrated Ring Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums text-[var(--ink-secondary)] mt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-1.5 bg-[var(--accent-primary)]" aria-hidden="true" />
          <span>Habits</span>
          <strong className="text-[var(--ink-primary)]">{habitPct}%</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-1.5 bg-[var(--highlight-primary)]" aria-hidden="true" />
          <span>Tasks</span>
          <strong className="text-[var(--ink-primary)]">{taskPct}%</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-1.5 bg-[var(--signal-emerald)]" aria-hidden="true" />
          <span>Focus</span>
          <strong className="text-[var(--ink-primary)]">{focusPct}%</strong>
        </span>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Ambient Command Backdrop (Lightweight Grid + Single 1px Scanner Sweep)     */
/* -------------------------------------------------------------------------- */
export const AmbientCommandBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
  >
    {/* Two-tier blueprint grid: fine coordinates over a wider structural lattice */}
    <div className="absolute inset-0 hud-bg-grid opacity-70 dark:opacity-100" />

    {/* Coordinate rulers: fixed references that give the empty margins purpose */}
    <div className="hud-bg-ruler-y absolute inset-y-0 left-[6px] w-[1px] opacity-20 dark:opacity-35" />
    <div className="hud-bg-ruler-x absolute inset-x-0 top-[52px] h-[1px] opacity-15 dark:opacity-25" />

    {/* Registration marks in the exposed margins outside the display plate */}
    <div className="absolute left-4 top-[72px] hidden lg:block">
      <span className="block h-px w-5 bg-[var(--accent-primary)] opacity-45" />
      <span className="mt-1 block h-px w-3 bg-[var(--border-strong)] opacity-50" />
    </div>
    <div className="absolute right-4 top-[72px] hidden lg:block text-right">
      <span className="ml-auto block h-px w-5 bg-[var(--accent-primary)] opacity-45" />
      <span className="ml-auto mt-1 block h-px w-3 bg-[var(--border-strong)] opacity-50" />
    </div>

    {/* Subtle top atmospheric cyan horizon wash in dark mode */}
    <div
      className="absolute inset-x-0 top-0 h-[360px] opacity-35 dark:opacity-100"
      style={{
        background:
          'radial-gradient(ellipse 68% 48% at 55% -8%, var(--accent-glow) 0%, transparent 72%)',
      }}
    />
    {/* Low ambient pool behind the workspace, kept behind the plate */}
    <div
      className="absolute inset-x-[8%] bottom-[12%] top-[14%] opacity-40 dark:opacity-70"
      style={{
        background:
          'radial-gradient(ellipse 52% 42% at 50% 50%, var(--accent-glow) 0%, transparent 76%)',
      }}
    />
    {/* Single 1px optical scanner sweep (compositor-only, auto-disabled on reduced motion) */}
    <div
      className="hud-scanner-line absolute inset-x-0 top-0 h-[1px]"
      style={{
        background:
          'linear-gradient(90deg, transparent 0%, var(--accent-primary) 50%, transparent 100%)',
      }}
    />
  </div>
);
