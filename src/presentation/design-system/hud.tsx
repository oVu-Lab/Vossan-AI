import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, Crosshair, Flame } from 'lucide-react';
import { calculateFilledSegments } from './motion';
import { SciFiSideEnvironments } from './SciFiSideEnvironments';
import { playInterfaceSound } from './sound';
import { Button, EmptyState } from './primitives';
import { CornerBrackets } from './CornerBrackets';
import { MechaArmorClamps } from './MechaArmorClamps';
import { MECHA_REACTOR_SURGE_EVENT } from './MechaVfxLayer';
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
      {icon ? (
        <span aria-hidden="true" className="shrink-0" style={{ color: tones[tone] }}>
          {icon}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="h-[5px] w-[5px] rounded-full shrink-0"
          style={{
            backgroundColor: tones[tone],
            boxShadow: tone === 'neutral' ? undefined : `0 0 6px ${tones[tone]}`,
          }}
        />
      )}
      {compact ? (
        <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap leading-none">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.11em] text-[var(--ink-secondary)]">{label}</span>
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
    'data-active': highlighted ? 'true' : undefined,
    className: `mecha-keycap inline-flex min-w-0 items-center gap-1.5 text-left ${
      compact ? 'h-[25px] min-h-0 max-sm:h-[36px] px-2.5' : 'px-3 py-1.5'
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
/* Chamfered Instrument Panel (Double-Layer Beveled Obsidian Armor Frame)     */
/* -------------------------------------------------------------------------- */
export interface ChamferPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article' | 'aside';
  variant?: 'default' | 'hero' | 'quiet' | 'open';
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  brackets?: boolean;
  snapBrackets?: boolean;
  accentTop?: boolean;
  accentColor?: string;
  interactive?: boolean;
  trackPointer?: boolean;
  indexCode?: string;
  clamps?: boolean;
}

export const ChamferPanel: React.FC<ChamferPanelProps> = ({
  as = 'section',
  variant = 'default',
  chamfer = 'md',
  brackets = false,
  snapBrackets = false,
  accentTop = false,
  accentColor = 'var(--border-strong)',
  interactive = false,
  trackPointer = false,
  indexCode,
  clamps,
  className = '',
  onPointerMove,
  onPointerLeave,
  children,
  ...rest
}) => {
  const showClamps = clamps ?? (variant === 'hero' && chamfer !== 'xs');
  const Tag = as;
  const rafRef = useRef<number | null>(null);
  const cutClass =
    chamfer === 'lg'
      ? 'mecha-cut-lg'
      : chamfer === 'sm'
        ? 'mecha-cut-sm'
        : chamfer === 'xs'
          ? 'mecha-cut-xs'
          : 'mecha-cut-md';
  const variantClass =
    variant === 'hero'
      ? 'mecha-frame-hero'
      : variant === 'quiet'
        ? 'mecha-frame-quiet'
        : '';

  const handlePointerMove: React.PointerEventHandler<HTMLElement> = (event) => {
    onPointerMove?.(event);
    if (!trackPointer || event.pointerType !== 'mouse') return;
    const target = event.currentTarget;
    const clientX = event.clientX;
    const clientY = event.clientY;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--mx', `${Math.round(clientX - rect.left)}px`);
      target.style.setProperty('--my', `${Math.round(clientY - rect.top)}px`);
    });
  };

  const handlePointerLeave: React.PointerEventHandler<HTMLElement> = (event) => {
    onPointerLeave?.(event);
    if (!trackPointer) return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    event.currentTarget.style.setProperty('--mx', '-999px');
    event.currentTarget.style.setProperty('--my', '-999px');
  };

  useEffect(
    () => () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  if (variant === 'open') {
    return (
      <Tag
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        className={`mecha-architectural ${interactive ? 'group transition-colors hover:border-[var(--border-strong)]' : ''} ${className}`}
        {...rest}
      >
        {accentTop && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-10 h-[1.5px] z-10"
            style={{
              background: `linear-gradient(90deg, ${accentColor} 0%, transparent 72%)`,
              opacity: 0.72,
            }}
          />
        )}
        {children}
      </Tag>
    );
  }

  return (
    <Tag
      onPointerMove={trackPointer ? handlePointerMove : onPointerMove}
      onPointerLeave={trackPointer ? handlePointerLeave : onPointerLeave}
      className={`mecha-frame ${cutClass} ${variantClass} ${
        interactive ? 'group mecha-frame-interactive' : ''
      } ${trackPointer ? 'mecha-track-rim' : ''} ${className}`}
      {...rest}
    >
      {showClamps && (
        <MechaArmorClamps
          chamfer={chamfer}
          hero={variant === 'hero'}
          accentColor={accentTop ? accentColor : undefined}
        />
      )}
      {interactive && (
        <span aria-hidden="true" className="mecha-facet-glint" />
      )}
      {(accentTop || variant === 'hero') && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1px] left-1 right-5 h-[1.5px] z-10"
          style={{
            background: `linear-gradient(90deg, ${variant === 'hero' ? 'var(--accent-strong)' : accentColor} 0%, transparent 72%)`,
            opacity: variant === 'hero' ? 0.85 : 0.55,
          }}
        />
      )}
      {!showClamps && (brackets || snapBrackets || interactive) && (
        <CornerBrackets
          color={variant === 'hero' ? 'var(--accent-strong)' : accentColor}
          allFour={variant === 'hero' || snapBrackets || interactive}
          snapOnHover={snapBrackets || variant === 'hero' || interactive}
          indexCode={indexCode}
        />
      )}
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
/* Precision Encased Optical Energy Conduit Gauge                             */
/* -------------------------------------------------------------------------- */
const OPTICAL_CONDUIT_STOPS = ['#1858E8', '#1F68F5', '#2575FF', '#28A6FF', '#2CE8FF', '#7AF0FF'];

function resolveConduitStop(idx: number, segments: number, isLeading: boolean, color: string): string {
  const useOpticalRamp =
    color === 'var(--accent-primary)' ||
    color === 'var(--accent-hover)' ||
    color === 'var(--sigil-primary)';
  if (!useOpticalRamp) return color;
  if (isLeading) return '#EFFBFF';
  const stopIdx = Math.min(
    OPTICAL_CONDUIT_STOPS.length - 1,
    Math.floor((idx / Math.max(1, segments - 1)) * OPTICAL_CONDUIT_STOPS.length),
  );
  return OPTICAL_CONDUIT_STOPS[stopIdx];
}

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
  const trackHeight = Math.max(8, height + 4);

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(Math.max(0, Math.min(100, percent)))}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress gauge'}
      className={`mecha-conduit-track flex items-center gap-[2.5px] w-full ${className}`}
      style={{ height: trackHeight }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const isFilled = idx < filledCount;
        const isLeading = idx === filledCount - 1 && filledCount > 0;
        const cellColor = isFilled ? resolveConduitStop(idx, segments, isLeading, color) : undefined;
        return (
          <span
            key={idx}
            className="flex-1 h-full transition-opacity duration-200"
            style={{
              transform: 'skewX(-22deg)',
              backgroundColor: isFilled ? cellColor : 'var(--surface-subtle)',
              backgroundImage: isFilled
                ? undefined
                : 'repeating-linear-gradient(135deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 4px)',
              border: isFilled
                ? `1px solid ${isLeading ? '#EFFBFF' : cellColor}`
                : '1px solid rgba(200, 220, 245, 0.08)',
              opacity: isFilled ? (isLeading ? 1 : 0.92) : 0.72,
              boxShadow: isLeading ? `0 0 10px ${color}, 0 0 4px #EFFBFF` : undefined,
            }}
          />
        );
      })}
      {filledCount > 0 && <span aria-hidden="true" className="mecha-conduit-pulse" />}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Dual-Balance Experience Conduit (Permanent Committed + Provisional Pending)*/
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
  height = 12,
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
  const trackHeight = Math.max(10, height + 4);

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
        className="mecha-conduit-track flex items-center gap-[2.5px] w-full"
        style={{ height: trackHeight }}
      >
        {Array.from({ length: segments }).map((_, idx) => {
          const isCommitted = idx < committedCount;
          const isPending = !isCommitted && idx < totalCount;
          const isLeadingCommitted = isCommitted && idx === committedCount - 1 && totalCount === committedCount;
          const isLeadingPending = isPending && idx === totalCount - 1;
          const cellColor = isCommitted
            ? resolveConduitStop(idx, segments, isLeadingCommitted, committedColor)
            : undefined;

          return (
            <span
              key={idx}
              data-segment-state={isCommitted ? 'permanent' : isPending ? 'pending' : 'empty'}
              className="flex-1 h-full transition-opacity duration-200"
              style={{
                transform: 'skewX(-22deg)',
                backgroundColor: isCommitted
                  ? cellColor
                  : isPending
                    ? 'transparent'
                    : 'var(--surface-subtle)',
                backgroundImage: isPending
                  ? `repeating-linear-gradient(135deg, ${pendingColor} 0px, ${pendingColor} 2px, transparent 2px, transparent 5px)`
                  : isCommitted
                    ? undefined
                    : 'repeating-linear-gradient(135deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 4px)',
                border: isCommitted
                  ? `1px solid ${isLeadingCommitted ? '#EFFBFF' : cellColor}`
                  : isPending
                    ? `1.5px dashed ${pendingColor}`
                    : '1px solid rgba(200, 220, 245, 0.08)',
                opacity: isCommitted ? (isLeadingCommitted ? 1 : 0.92) : isPending ? 0.96 : 0.72,
                boxShadow: isLeadingCommitted
                  ? `0 0 10px ${committedColor}, 0 0 4px #EFFBFF`
                  : isLeadingPending
                    ? `0 0 8px ${pendingColor}`
                    : undefined,
              }}
            />
          );
        })}
        {totalCount > 0 && <span aria-hidden="true" className="mecha-conduit-pulse" />}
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
export function resolveTelemetrySegments(
  value: string | number,
  progress?: number,
): { hasActiveSignal: boolean; filledSegments: number } {
  if (typeof progress === 'number' && Number.isFinite(progress)) {
    const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
    return {
      hasActiveSignal: clampedProgress > 0,
      filledSegments: calculateFilledSegments(clampedProgress, 8),
    };
  }
  if (typeof value === 'string') {
    const fractionMatch = value.trim().match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (fractionMatch) {
      const num = Number.parseFloat(fractionMatch[1]);
      const den = Number.parseFloat(fractionMatch[2]);
      if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) {
        return { hasActiveSignal: false, filledSegments: 0 };
      }
      const ratio = Math.max(0, Math.min(1, num / den));
      return {
        hasActiveSignal: true,
        filledSegments: Math.max(1, Math.min(8, Math.round(ratio * 8))),
      };
    }
  }
  const numericValue =
    typeof value === 'number' ? value : Number.parseFloat(String(value).replace(/[^0-9.-]/g, ''));
  const hasActiveSignal = Number.isFinite(numericValue) && numericValue > 0;
  return {
    hasActiveSignal,
    filledSegments: hasActiveSignal ? 4 : 0,
  };
}

export const TelemetryMetric: React.FC<{
  label: string;
  value: string | number;
  detail?: string;
  accentColor?: string;
  icon?: React.ReactNode;
  progress?: number;
}> = ({ label, value, detail, accentColor = 'var(--accent-primary)', icon, progress }) => {
  const { hasActiveSignal, filledSegments } = resolveTelemetrySegments(value, progress);

  return (
    <div className="relative mecha-frame mecha-cut-sm px-3 py-2 min-h-[54px] flex flex-col justify-between gap-1 min-w-0 overflow-hidden">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[1px] left-1 right-6 h-[1.5px]"
        style={{
          background: `linear-gradient(90deg, ${accentColor} 0%, transparent 62%)`,
          opacity: 0.78,
        }}
      />
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span
            aria-hidden="true"
            className="h-[5px] w-[5px] shrink-0"
            style={{
              backgroundColor: hasActiveSignal ? accentColor : 'var(--border-strong)',
              boxShadow: hasActiveSignal ? `0 0 6px ${accentColor}` : undefined,
            }}
          />
          {icon && (
            <span
              aria-hidden="true"
              className="w-3.5 h-3.5 inline-flex items-center justify-center shrink-0 [&>svg]:w-3 [&>svg]:h-3"
              style={{ color: accentColor }}
            >
              {icon}
            </span>
          )}
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.11em] text-[var(--ink-secondary)] truncate">
            {label}
          </span>
        </span>
        {detail && (
          <span className="font-mono text-[10px] text-[var(--ink-muted)] truncate shrink-0 max-w-[44%]">
            {detail}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 min-w-0">
        <p className="font-hud text-lg sm:text-[20px] font-bold tabular-nums text-[var(--ink-primary)] tracking-tight leading-none truncate">
          {value}
        </p>
        <div aria-hidden="true" className="flex items-center gap-[2px] h-[10px] shrink-0">
          {Array.from({ length: 8 }).map((_, idx) => {
            const lit = idx < filledSegments;
            return (
              <span
                key={idx}
                className="w-[4px] h-full"
                style={{
                  backgroundColor: lit ? accentColor : 'var(--surface-subtle)',
                  border: lit ? `1px solid ${accentColor}` : '1px solid var(--border-subtle)',
                  opacity: lit ? (idx === filledSegments - 1 ? 1 : 0.82) : 0.65,
                  boxShadow: lit && idx === filledSegments - 1 ? `0 0 6px ${accentColor}` : undefined,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Live Operating 4-Bar Telemetry Equalizer (Hero Panel Status Indicator)     */
/* -------------------------------------------------------------------------- */
export const LiveOperatingEq: React.FC<{
  label?: string;
  className?: string;
}> = ({ label = 'LIVE', className = '' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-hover)] select-none ${className}`}
  >
    <span className="mecha-live-eq">
      <span className="mecha-live-eq-bar" />
      <span className="mecha-live-eq-bar" />
      <span className="mecha-live-eq-bar" />
      <span className="mecha-live-eq-bar" />
    </span>
    <span>{label}</span>
  </span>
);

/* -------------------------------------------------------------------------- */
/* Compact Single-Row Armored Telemetry Ribbon (Replaces Multi-Box KPI Walls) */
/* -------------------------------------------------------------------------- */
export interface TelemetryRibbonItem {
  label: string;
  value: React.ReactNode;
  note?: string;
  accentColor?: string;
  active?: boolean;
}

export interface TelemetryRibbonProps {
  items: TelemetryRibbonItem[];
  statusLabel?: string;
  action?: React.ReactNode;
  className?: string;
  testId?: string;
}

/* -------------------------------------------------------------------------- */
/* Single-Row Integrated Endfield Command Header (~42-46px on desktop)        */
/* -------------------------------------------------------------------------- */
export interface CommandHeaderProps {
  code: string;
  title: string;
  subtitle?: string;
  telemetry?: TelemetryRibbonItem[];
  telemetryTestId?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const CommandHeader: React.FC<CommandHeaderProps> = ({
  code,
  title,
  subtitle,
  telemetry,
  telemetryTestId,
  actions,
  className = '',
}) => (
  <header className={`endfield-command-header shrink-0 ${className}`}>
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="endfield-invert-plate shrink-0">{code}</span>
      <div className="min-w-0">
        <h1 className="font-display text-base sm:text-[18px] font-bold tracking-tight text-[var(--ink-primary)] leading-tight truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[11px] text-[var(--ink-muted)] leading-tight truncate max-w-xl">
            {subtitle}
          </p>
        )}
      </div>
    </div>

    {telemetry && telemetry.length > 0 && (
      <div
        data-testid={telemetryTestId}
        className="hidden md:flex items-center gap-x-3 gap-y-1 min-w-0"
      >
        {telemetry.map((item, idx) => {
          const accent = item.accentColor ?? 'var(--accent-primary)';
          const isLit = item.active ?? true;
          return (
            <React.Fragment key={item.label}>
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className="h-3 w-[1px] bg-[var(--border-strong)]/45 select-none shrink-0"
                />
              )}
              <div className="inline-flex items-baseline gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="self-center h-[5px] w-[5px] shrink-0"
                  style={{
                    backgroundColor: isLit ? accent : 'var(--border-strong)',
                    boxShadow: isLit ? `0 0 6px ${accent}` : undefined,
                  }}
                />
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.11em] text-[var(--ink-muted)] whitespace-nowrap">
                  {item.label}
                </span>
                <span className="font-mono text-[11.5px] font-bold tabular-nums text-[var(--ink-primary)] whitespace-nowrap">
                  {item.value}
                </span>
                {item.note && (
                  <span className="hidden xl:inline font-mono text-[9.5px] text-[var(--ink-muted)] whitespace-nowrap">
                    {item.note}
                  </span>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    )}

    {actions && (
      <div className="flex items-center gap-1.5 flex-wrap shrink-0 ml-auto">
        {actions}
      </div>
    )}
  </header>
);

export const TelemetryRibbon: React.FC<TelemetryRibbonProps> = ({
  items,
  statusLabel = 'SYS.OP',
  action,
  className = '',
  testId,
}) => (
  <div
    data-testid={testId}
    className={`mecha-frame mecha-cut-xs mecha-frame-quiet min-h-[34px] px-3.5 py-1.5 flex flex-wrap items-center justify-start gap-x-3.5 gap-y-1.5 ${className}`}
  >
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 min-w-0">
      {items.map((item, idx) => {
        const accent = item.accentColor ?? 'var(--accent-primary)';
        const isLit = item.active ?? true;
        return (
          <React.Fragment key={item.label}>
            {idx > 0 && (
              <span
                aria-hidden="true"
                className="hidden sm:inline-block h-3.5 w-[1px] bg-[var(--border-strong)]/45 select-none"
              />
            )}
            <div className="inline-flex items-baseline gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className="self-center h-[5px] w-[5px] shrink-0"
                style={{
                  backgroundColor: isLit ? accent : 'var(--border-strong)',
                  boxShadow: isLit ? `0 0 6px ${accent}` : undefined,
                }}
              />
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.11em] text-[var(--ink-secondary)] whitespace-nowrap">
                {item.label}
              </span>
              <span className="font-display text-[13px] font-bold tabular-nums text-[var(--ink-primary)] whitespace-nowrap">
                {item.value}
              </span>
              {item.note && (
                <span className="font-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                  {item.note}
                </span>
              )}
            </div>
          </React.Fragment>
        );
      })}
    </div>
    {action ? (
      <div className="ml-auto flex items-center gap-2 shrink-0">{action}</div>
    ) : (
      <span
        aria-hidden="true"
        className="hidden md:inline-flex ml-auto items-center gap-1.5 shrink-0 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)] select-none"
      >
        <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)] dark:bg-[#2CF6FF]" />
        <span>{statusLabel}</span>
      </span>
    )}
  </div>
);

/* -------------------------------------------------------------------------- */
/* Vossan Precision Hex-Core Momentum Reactor (60-Tick Azimuth Avionics Dial) */
/* -------------------------------------------------------------------------- */
export const HexReactorDial: React.FC<{
  habitPct: number;
  taskPct: number;
  focusPct: number;
  overallPct: number;
  goalsPct?: number;
  size?: 'sm' | 'compact' | 'md' | 'hero';
  showLegend?: boolean;
  calibrationRequired?: boolean;
  intensityLevel?: 'minimal' | 'standard' | 'max';
  paused?: boolean;
  highlightedChannel?: 'habits' | 'tasks' | 'focus' | 'goals' | null;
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
  highlightedChannel = null,
  ariaLabel,
}) => {
  const clamped = (value: number) => Math.max(0, Math.min(100, value));
  const dialRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [arcsDrawn, setArcsDrawn] = useState(intensityLevel === 'minimal');
  const [displayPct, setDisplayPct] = useState(intensityLevel === 'minimal' ? overallPct : 0);
  const displayPctRef = useRef(intensityLevel === 'minimal' ? overallPct : 0);
  const [shockwave, setShockwave] = useState(false);
  const [surgeActive, setSurgeActive] = useState(false);
  const previousPct = useRef(overallPct);
  const dialSize =
    size === 'sm'
      ? 'w-[108px] h-[108px] xl:w-[116px] xl:h-[116px]'
      : size === 'compact'
        ? 'h-[144px] w-[144px] xl:h-[154px] xl:w-[154px]'
        : size === 'hero'
          ? 'h-[236px] w-[236px] sm:h-[268px] sm:w-[268px]'
          : 'h-[162px] w-[162px]';
  const tracks: Array<{ id: 'habits' | 'tasks' | 'focus'; radius: number; value: number; color: string; width: number }> = [
    { id: 'habits', radius: 94, value: habitPct, color: '#2CF6FF', width: 5.5 },
    { id: 'tasks', radius: 82, value: taskPct, color: '#00D4FF', width: 4.5 },
    { id: 'focus', radius: 71, value: focusPct, color: '#22FF9B', width: 4 },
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

  useEffect(() => {
    if (typeof window === 'undefined' || intensityLevel === 'minimal') return;
    let surgeTimer = 0;
    const onSurge = () => {
      setSurgeActive(false);
      window.requestAnimationFrame(() => {
        setSurgeActive(true);
        window.clearTimeout(surgeTimer);
        surgeTimer = window.setTimeout(() => setSurgeActive(false), 420);
      });
    };
    window.addEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
    return () => {
      window.removeEventListener(MECHA_REACTOR_SURGE_EVENT, onSurge);
      window.clearTimeout(surgeTimer);
    };
  }, [intensityLevel]);

  const animated = intensityLevel !== 'minimal' && !paused;
  const label = ariaLabel ?? `Daily progress ${overallPct}%: habits ${habitPct}%, tasks ${taskPct}%, focus ${focusPct}%`;
  const activeGoalTicks = Math.round((clamped(goalsPct) / 100) * 60);

  // Dynamic charge tier: 0% Cryo-Cyan Standby, 1-69% Active Plasma, 70-99% High-Output Amber Rim, 100% OVERDRIVE
  const chargeTier =
    overallPct >= 100
      ? 'overdrive'
      : overallPct >= 70
        ? 'high'
        : overallPct > 0
          ? 'active'
          : 'standby';
  const primaryGlow =
    chargeTier === 'overdrive'
      ? '#FFB020'
      : chargeTier === 'high'
        ? '#FF6B1A'
        : '#2CF6FF';
  const coreRimColor =
    chargeTier === 'overdrive'
      ? '#FFB020'
      : chargeTier === 'high'
        ? '#00D4FF'
        : '#2CF6FF';

  return (
    <div
      ref={dialRef}
      className="flex flex-col items-center"
      data-testid="hex-momentum-reactor"
      data-charge-tier={chargeTier}
    >
      <div className={`relative ${dialSize} flex items-center justify-center ${surgeActive ? 'mecha-reactor-surge' : ''}`}>
        <svg viewBox="-12 -12 264 264" className="h-full w-full overflow-visible" role="img" aria-label={label}>
          <defs>
            <linearGradient id="vossan-radar-sweep" x1="120" y1="120" x2="196" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={coreRimColor} stopOpacity="0.62" />
              <stop offset="48%" stopColor="#00D4FF" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#08163A" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="vossan-hex-core" cx="50%" cy="38%" r="68%">
              <stop offset="0%" stopColor="var(--surface-hover)" stopOpacity="1" />
              <stop offset="62%" stopColor="var(--surface-panel)" stopOpacity="0.98" />
              <stop offset="100%" stopColor="var(--surface-canvas)" stopOpacity="1" />
            </radialGradient>
            <radialGradient id="vossan-core-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={primaryGlow} stopOpacity={chargeTier === 'overdrive' ? '0.46' : '0.36'} />
              <stop offset="46%" stopColor="#00D4FF" stopOpacity="0.18" />
              <stop offset="78%" stopColor={chargeTier === 'high' || chargeTier === 'overdrive' ? '#FF6B1A' : '#1858E8'} stopOpacity="0.08" />
              <stop offset="100%" stopColor="#04070E" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Ring 3: Powered-On Inner Core Reactor Energy Bloom (alive & breathing even at 0% standby) */}
          <circle
            cx="120"
            cy="120"
            r="112"
            fill="url(#vossan-core-glow)"
            className={animated ? 'mecha-reactor-breathe' : undefined}
          />

          {/* 100% OVERDRIVE expanding pulse ring */}
          {chargeTier === 'overdrive' && animated && (
            <circle
              cx="120"
              cy="120"
              r="108"
              fill="none"
              stroke="#FFB020"
              strokeWidth="2.2"
              className="mecha-overdrive-pulse"
            />
          )}

          {/* Ring 1: Outer Segmented Tactical Compass Ring (slow CW 28s) */}
          <g className={animated ? 'mecha-reactor-cw' : undefined}>
            <circle
              cx="120"
              cy="120"
              r="117"
              fill="none"
              stroke={highlightedChannel === 'goals' ? '#FFB020' : 'var(--mecha-tick-cardinal)'}
              strokeWidth={highlightedChannel === 'goals' ? '2' : '1.4'}
              strokeDasharray="28 8 6 8"
              strokeOpacity="0.78"
            />
            {Array.from({ length: 60 }, (_, index) => {
              const angle = (index / 60) * Math.PI * 2 - Math.PI / 2;
              const isCardinal = index % 15 === 0;
              const isMajor = index % 5 === 0;
              const innerR = isCardinal ? 103 : isMajor ? 106 : 109.5;
              const outerR = isCardinal ? 117.5 : isMajor ? 116 : 114.5;
              const isGoalActive = !calibrationRequired && index < activeGoalTicks;
              return (
                <line
                  key={index}
                  x1={120 + Math.cos(angle) * innerR}
                  y1={120 + Math.sin(angle) * innerR}
                  x2={120 + Math.cos(angle) * outerR}
                  y2={120 + Math.sin(angle) * outerR}
                  stroke={
                    isGoalActive
                      ? '#FFB020'
                      : highlightedChannel === 'goals' && isMajor
                        ? '#FFB020'
                        : isCardinal
                          ? '#2CF6FF'
                          : isMajor
                            ? 'var(--mecha-tick-major)'
                            : 'var(--mecha-tick-minor)'
                  }
                  strokeWidth={isCardinal ? '2.4' : isMajor ? '1.5' : '1'}
                  strokeOpacity={isGoalActive ? 1 : isCardinal ? 0.96 : isMajor ? 0.88 : 0.7}
                />
              );
            })}
            <circle cx="120" cy="3" r="2.6" fill="#2CF6FF" />
            <circle cx="237" cy="120" r="2.6" fill={chargeTier === 'high' || chargeTier === 'overdrive' ? '#FF6B1A' : '#2CF6FF'} />
            <circle cx="120" cy="237" r="2.6" fill="#2CF6FF" />
            <circle cx="3" cy="120" r="2.6" fill={chargeTier === 'high' || chargeTier === 'overdrive' ? '#FF6B1A' : '#2CF6FF'} />
          </g>

          {/* Static N / E / S / W cardinal markers */}
          <g
            fill="var(--mecha-tick-cardinal)"
            fontFamily="var(--font-mono)"
            fontSize="7.5"
            fontWeight="700"
            textAnchor="middle"
            dominantBaseline="central"
            opacity="0.92"
          >
            <text x="120" y="-6">N</text>
            <text x="246" y="120">E</text>
            <text x="120" y="246">S</text>
            <text x="-6" y="120">W</text>
          </g>

          {/* Ring 2: Middle Counter-Rotating Arc Ring (18s reverse) with Glowing Plasma Head Nodes */}
          <g className={animated ? 'mecha-reactor-ccw' : undefined}>
            <circle
              cx="120"
              cy="120"
              r="101.5"
              fill="none"
              stroke={coreRimColor}
              strokeWidth="1.5"
              strokeDasharray="34 18 10 18"
              strokeOpacity="0.86"
            />
            <polygon
              points="120,21 206,70.5 206,169.5 120,219 34,169.5 34,70.5"
              fill="none"
              stroke={chargeTier === 'high' || chargeTier === 'overdrive' ? '#FFB020' : '#2CF6FF'}
              strokeWidth="1.1"
              strokeDasharray="8 16"
              strokeOpacity="0.52"
            />
            {/* Glowing plasma head nodes on middle orbital ring */}
            <circle cx="120" cy="18.5" r="3.4" fill="#2CF6FF" fillOpacity="0.38" />
            <circle cx="120" cy="18.5" r="1.9" fill="#F4FAFF" />
            <circle cx="120" cy="221.5" r="3.4" fill="#FF6B1A" fillOpacity="0.4" />
            <circle cx="120" cy="221.5" r="1.8" fill="#FFB020" />
          </g>

          {/* Vivid rotating conic radar sweep wedge */}
          {animated && (
            <g className="mecha-reactor-sweep">
              <path
                d="M 120 120 L 120 26 A 94 94 0 0 1 198 68 Z"
                fill="url(#vossan-radar-sweep)"
              />
              <line
                x1="120"
                y1="120"
                x2="120"
                y2="25"
                stroke={coreRimColor}
                strokeWidth="2.1"
                strokeOpacity="0.95"
              />
              <circle cx="120" cy="27" r="3" fill="#F4FAFF" opacity="1" />
            </g>
          )}

          {/* Concentric grooved progress tracks + dual-stroke luminous arcs + sector highlight */}
          {tracks.map(({ id, radius, value, color, width }, index) => {
            const circumference = 2 * Math.PI * radius;
            const standbyArc = circumference * (0.16 + index * 0.04);
            const isHighlighted = highlightedChannel === id;
            const pct = clamped(value);
            return (
              <g key={radius} transform="rotate(-90 120 120)">
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  fill="none"
                  stroke={isHighlighted ? color : 'var(--border-strong)'}
                  strokeWidth={width + (isHighlighted ? 2.6 : 1.5)}
                  strokeOpacity={isHighlighted ? 0.55 : 0.34}
                />
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  fill="none"
                  stroke="var(--surface-subtle)"
                  strokeWidth={width}
                  strokeOpacity="0.94"
                />
                {calibrationRequired || pct === 0 ? (
                  <circle
                    cx="120"
                    cy="120"
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth={width - 1}
                    strokeDasharray={`${standbyArc} ${circumference - standbyArc}`}
                    strokeDashoffset={-index * 32}
                    strokeOpacity={isHighlighted ? '0.92' : '0.42'}
                  />
                ) : (
                  <>
                    <circle
                      cx="120"
                      cy="120"
                      r={radius}
                      fill="none"
                      stroke={color}
                      strokeWidth={width + (isHighlighted ? 4.5 : 3.2)}
                      strokeOpacity={isHighlighted ? '0.42' : '0.26'}
                      strokeDasharray={circumference}
                      strokeDashoffset={arcsDrawn ? circumference * (1 - pct / 100) : circumference}
                      strokeLinecap="butt"
                      className="hud-daily-core-arc"
                      style={{ transitionDelay: intensityLevel === 'minimal' ? '0ms' : `${index * 90}ms` }}
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r={radius}
                      fill="none"
                      stroke={color}
                      strokeWidth={width}
                      strokeDasharray={circumference}
                      strokeDashoffset={arcsDrawn ? circumference * (1 - pct / 100) : circumference}
                      strokeLinecap="butt"
                      className="hud-daily-core-arc"
                      style={{ transitionDelay: intensityLevel === 'minimal' ? '0ms' : `${index * 90}ms` }}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* Animated tip spark on active non-zero progress arcs */}
          {tracks.map(({ id, radius, value, color }) => {
            const pct = clamped(value);
            if (calibrationRequired || pct <= 0 || pct >= 100) return null;
            const angle = (pct / 100) * Math.PI * 2 - Math.PI / 2;
            const cx = 120 + Math.cos(angle) * radius;
            const cy = 120 + Math.sin(angle) * radius;
            return (
              <g key={`tip-${id}`}>
                <circle cx={cx} cy={cy} r="5.5" fill={color} fillOpacity="0.38" />
                <circle cx={cx} cy={cy} r="2.4" fill="#F4FAFF" />
              </g>
            );
          })}

          {/* Inner double hexagonal obsidian armor core + luminous plasma idle rim glow */}
          <polygon
            points="120,58 174,89 174,151 120,182 66,151 66,89"
            fill="none"
            stroke={coreRimColor}
            strokeWidth="7"
            strokeOpacity="0.24"
          />
          <polygon
            points="120,58 174,89 174,151 120,182 66,151 66,89"
            fill="url(#vossan-hex-core)"
            stroke={coreRimColor}
            strokeWidth="2"
            strokeOpacity="0.88"
          />
          <polygon
            points="120,66 167,93 167,147 120,174 73,147 73,93"
            fill="none"
            stroke={chargeTier === 'high' || chargeTier === 'overdrive' ? '#FFB020' : '#2CF6FF'}
            strokeWidth="1.35"
            strokeDasharray="6 3"
            strokeOpacity="0.85"
          />
          {/* High-contrast targeting crosshair needles framing the central hex core */}
          <line x1="120" y1="48" x2="120" y2="64" stroke={coreRimColor} strokeWidth="1.8" strokeOpacity="0.92" />
          <line x1="120" y1="176" x2="120" y2="192" stroke={coreRimColor} strokeWidth="1.8" strokeOpacity="0.92" />
          <line x1="50" y1="120" x2="66" y2="120" stroke={coreRimColor} strokeWidth="1.8" strokeOpacity="0.92" />
          <line x1="174" y1="120" x2="190" y2="120" stroke={coreRimColor} strokeWidth="1.8" strokeOpacity="0.92" />

          {intensityLevel === 'max' && !paused && !calibrationRequired && (
            <circle r="3.2" fill="#2CF6FF" className="hud-photon-packet">
              <animateMotion dur="3.6s" repeatCount="indefinite" path="M120 26 A94 94 0 1 1 119.9 26" />
            </circle>
          )}
          {shockwave && intensityLevel !== 'minimal' && (
            <circle cx="120" cy="120" r="52" fill="none" stroke="#22FF9B" strokeWidth="2.4" className="hud-daily-core-shockwave" />
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center overflow-hidden">
          {animated && <span aria-hidden="true" className="mecha-core-scan" />}
          {calibrationRequired ? (
            <>
              <span className="mecha-hero-numeral text-[34px] font-bold leading-none tracking-tight tabular-nums">
                00%
              </span>
              <span className="mt-1.5 inline-flex items-center gap-1 border border-[#2CF6FF]/60 bg-[rgba(44,246,255,0.14)] px-2 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-[0.18em] text-[var(--accent-strong)] dark:text-[#2CF6FF] shadow-[0_0_10px_rgba(44,246,255,0.28)]">
                <span aria-hidden="true" className="h-[5px] w-[5px] rounded-full bg-[#2CF6FF] shadow-[0_0_7px_#2CF6FF]" />
                STANDBY
              </span>
            </>
          ) : (
            <>
              <span className="mecha-hero-numeral text-[34px] font-bold leading-none tracking-tight tabular-nums">
                {displayPct}%
              </span>
              <span
                className={`mt-1.5 inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-[0.16em] ${
                  chargeTier === 'overdrive'
                    ? 'border-[#FFB020]/75 bg-[rgba(255,176,32,0.18)] text-[#FFB020] shadow-[0_0_12px_rgba(255,176,32,0.38)]'
                    : 'border-[#22FF9B]/60 bg-[rgba(34,255,155,0.14)] text-[var(--signal-emerald)] dark:text-[#22FF9B] shadow-[0_0_10px_rgba(34,255,155,0.28)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-[5px] w-[5px] rounded-full"
                  style={{
                    backgroundColor: chargeTier === 'overdrive' ? '#FFB020' : '#22FF9B',
                    boxShadow: chargeTier === 'overdrive' ? '0 0 8px #FFB020' : '0 0 8px #22FF9B',
                  }}
                />
                {chargeTier === 'overdrive' ? 'OVERDRIVE' : 'ONLINE'}
              </span>
            </>
          )}
        </div>
      </div>
      {calibrationRequired && (
        <Link
          to="/onboarding"
          className="group mecha-btn mecha-btn-secondary mt-2.5 inline-flex min-h-[34px] items-center gap-2 pl-4 pr-3.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[2px] top-[4px] bottom-[4px] w-[3.5px] bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]"
          />
          <span className="relative z-10">Initialize Core →</span>
        </Link>
      )}
      {showLegend && !calibrationRequired && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[10.5px] tabular-nums text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--accent-primary)]" />
            Habits <strong className="text-[var(--ink-primary)]">{habitPct}%</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--ink-primary)]" />
            Tasks <strong className="text-[var(--ink-primary)]">{taskPct}%</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--signal-emerald)]" />
            Focus <strong className="text-[var(--ink-primary)]">{focusPct}%</strong>
          </span>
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
/* Ambient Operating Environment Backdrop (Calm Endfield Drafting Grid)       */
/* Zero idle continuous packet animations — dramatically reduces GPU/CPU load */
/* -------------------------------------------------------------------------- */
export const AmbientCommandBackdrop: React.FC<{
  pathname?: string;
  reducedMotion?: boolean;
}> = ({ pathname, reducedMotion = false }) => {
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.pageHidden = document.hidden ? 'true' : 'false';
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  const isSereneRoute = Boolean(pathname?.startsWith('/breathing'));
  const showFlankingStreams = !reducedMotion && !isSereneRoute;
  const edgeCoords = ['00', '10', '20', '30', '40', '50', '60', '70', '80', '90'];
  const leftTelemetry = [
    '0xA1', '04.8', 'SYNC', '0xC4', '12.4', 'LINK', '0x1F', '88.2',
    '0x8E', '19.0', 'CORE', '0x3B', '64.5', 'NODE', '0xD0', '07.3',
  ];
  const rightTelemetry = [
    '0x4D', '91.6', 'GRID', '0x9A', '23.1', 'DATA', '0x2C', '40.8',
    '0xF1', '76.0', 'BEAM', '0x68', '15.9', 'SYNC', '0xB3', '52.4',
  ];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Layer 1: Calm matte atmospheric horizon lighting (static, zero GPU repaint) */}
      <div
        className="absolute inset-0 opacity-35 dark:opacity-100"
        style={{
          background:
            'radial-gradient(ellipse 58% 34% at 72% 12%, rgba(44, 246, 255, 0.08) 0%, rgba(26, 107, 255, 0.04) 42%, transparent 72%), radial-gradient(ellipse 46% 28% at 18% 8%, rgba(255, 107, 26, 0.05) 0%, transparent 66%)',
        }}
      />

      {/* Layer 2: Subtle 48px architectural drafting grid + 192px registration crosshairs */}
      <div className="absolute inset-0 mecha-coord-grid opacity-55 dark:opacity-65" />
      <svg className="absolute inset-0 h-full w-full opacity-35 dark:opacity-55" aria-hidden="true">
        <defs>
          <pattern id="vossan-crosshair-192" width="192" height="192" patternUnits="userSpaceOnUse">
            <path
              d="M 192 0 L 185 0 M 0 0 L 7 0 M 0 192 L 0 185 M 0 0 L 0 7 M 96 92 L 96 100 M 92 96 L 100 96"
              stroke="rgba(148, 186, 232, 0.22)"
              strokeWidth="1"
              fill="none"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#vossan-crosshair-192)" />
      </svg>

      {/* Layer 3: Quiet outer-edge coordinate rulers (00..90) on >= 2xl wide screens */}
      <div className="hidden 2xl:flex fixed left-1.5 top-[52px] bottom-[72px] flex-col justify-between items-start select-none opacity-65">
        {edgeCoords.map((coord) => (
          <div key={`L-${coord}`} className="flex items-center gap-1">
            <span className="h-[1px] w-2 bg-[var(--accent-primary)]/60" />
            <span className="font-mono text-[8px] leading-none tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
              {coord}
            </span>
          </div>
        ))}
      </div>
      <div className="hidden 2xl:flex fixed right-1.5 top-[52px] bottom-[72px] flex-col justify-between items-end select-none opacity-65">
        {edgeCoords.map((coord) => (
          <div key={`R-${coord}`} className="flex items-center gap-1">
            <span className="font-mono text-[8px] leading-none tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
              {coord}
            </span>
            <span className="h-[1px] w-2 bg-[var(--accent-primary)]/60" />
          </div>
        ))}
      </div>

      {/* Layer 4: Dynamic Flanking Data-Stream Backdrop (unmistakably visible in desktop gutters >= 1120px) */}
      {showFlankingStreams && (
        <>
          <div
            data-testid="flanking-data-stream-left"
            className="vossan-flank-gutter vossan-flank-gutter-left"
          >
            {/* Outer parallax altitude tick rail */}
            <div className="vossan-stream-tick-rail left-1.5" />

            {/* Lane 1: Fast Cryo-Cyan downlink */}
            <div className="vossan-stream-conduit left-[18%]">
              <span
                className="vossan-stream-packet h-[62px]"
                style={{ '--stream-dur': '5.2s', '--stream-delay': '-0.8s' } as React.CSSProperties}
              />
              <span
                className="vossan-stream-packet h-[32px]"
                style={{ '--stream-dur': '7.4s', '--stream-delay': '-4.1s' } as React.CSSProperties}
              />
            </div>

            {/* Lane 2: Ignition-Orange uplink */}
            <div className="vossan-stream-conduit vossan-stream-conduit-signal left-[42%]">
              <span
                className="vossan-stream-packet vossan-stream-packet-signal h-[48px]"
                style={{ '--stream-dur': '6.4s', '--stream-delay': '-2.1s' } as React.CSSProperties}
              />
              <span
                className="vossan-stream-packet vossan-stream-packet-signal h-[26px]"
                style={{ '--stream-dur': '8.8s', '--stream-delay': '-6.0s' } as React.CSSProperties}
              />
            </div>

            {/* Lane 3: Primary Cryo-Cyan heavy carrier */}
            <div className="vossan-stream-conduit left-[68%]">
              <span
                className="vossan-stream-packet h-[72px]"
                style={{ '--stream-dur': '4.8s', '--stream-delay': '-2.9s' } as React.CSSProperties}
              />
              <span
                className="vossan-stream-packet h-[36px]"
                style={{ '--stream-dur': '8.2s', '--stream-delay': '-0.5s' } as React.CSSProperties}
              />
            </div>

            {/* Lane 4: Inner cockpit-edge signal feeder */}
            <div className="vossan-stream-conduit vossan-stream-conduit-signal right-[10%]">
              <span
                className="vossan-stream-packet vossan-stream-packet-signal h-[38px]"
                style={{ '--stream-dur': '5.8s', '--stream-delay': '-1.4s' } as React.CSSProperties}
              />
            </div>

            {/* Scrolling telemetry hex & bit-bar stream */}
            <div className="vossan-stream-hex-track left-[24%]">
              <div className="vossan-stream-hex-col">
                {[...leftTelemetry, ...leftTelemetry].map((tok, i) => (
                  <span key={`lh-${i}`} className={i % 3 === 2 ? 'vossan-stream-hex-accent' : undefined}>
                    {tok}
                  </span>
                ))}
              </div>
            </div>

            {/* Cockpit-edge circuit feeder notches & relay ticks */}
            <svg
              className="vossan-stream-feeder-svg right-0"
              viewBox="0 0 24 640"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M 24 72 L 12 72 L 4 82 M 24 188 L 10 188 M 24 320 L 6 320 L 2 326 M 24 452 L 10 452 M 24 568 L 12 568 L 4 558" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <rect x="18" y="69" width="4" height="6" fill="currentColor" opacity="0.85" />
              <rect x="18" y="317" width="4" height="6" fill="var(--highlight-primary)" opacity="0.9" />
              <rect x="18" y="565" width="4" height="6" fill="currentColor" opacity="0.85" />
            </svg>
          </div>

          <div
            data-testid="flanking-data-stream-right"
            className="vossan-flank-gutter vossan-flank-gutter-right"
          >
            <div className="vossan-stream-tick-rail right-1.5" />

            <div className="vossan-stream-conduit right-[18%]">
              <span
                className="vossan-stream-packet h-[66px]"
                style={{ '--stream-dur': '5.6s', '--stream-delay': '-1.7s' } as React.CSSProperties}
              />
              <span
                className="vossan-stream-packet h-[30px]"
                style={{ '--stream-dur': '7.9s', '--stream-delay': '-5.2s' } as React.CSSProperties}
              />
            </div>

            <div className="vossan-stream-conduit vossan-stream-conduit-signal right-[42%]">
              <span
                className="vossan-stream-packet vossan-stream-packet-signal h-[52px]"
                style={{ '--stream-dur': '6.1s', '--stream-delay': '-3.3s' } as React.CSSProperties}
              />
              <span
                className="vossan-stream-packet vossan-stream-packet-signal h-[28px]"
                style={{ '--stream-dur': '9.1s', '--stream-delay': '-0.9s' } as React.CSSProperties}
              />
            </div>

            <div className="vossan-stream-conduit right-[68%]">
              <span
                className="vossan-stream-packet h-[70px]"
                style={{ '--stream-dur': '4.6s', '--stream-delay': '-2.2s' } as React.CSSProperties}
              />
              <span
                className="vossan-stream-packet h-[34px]"
                style={{ '--stream-dur': '8.5s', '--stream-delay': '-6.7s' } as React.CSSProperties}
              />
            </div>

            <div className="vossan-stream-conduit vossan-stream-conduit-signal left-[10%]">
              <span
                className="vossan-stream-packet vossan-stream-packet-signal h-[40px]"
                style={{ '--stream-dur': '5.5s', '--stream-delay': '-3.8s' } as React.CSSProperties}
              />
            </div>

            <div className="vossan-stream-hex-track right-[24%]">
              <div className="vossan-stream-hex-col items-end">
                {[...rightTelemetry, ...rightTelemetry].map((tok, i) => (
                  <span key={`rh-${i}`} className={i % 3 === 2 ? 'vossan-stream-hex-accent' : undefined}>
                    {tok}
                  </span>
                ))}
              </div>
            </div>

            <svg
              className="vossan-stream-feeder-svg left-0"
              viewBox="0 0 24 640"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M 0 72 L 12 72 L 20 82 M 0 188 L 14 188 M 0 320 L 18 320 L 22 326 M 0 452 L 14 452 M 0 568 L 12 568 L 20 558" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <rect x="2" y="69" width="4" height="6" fill="currentColor" opacity="0.85" />
              <rect x="2" y="317" width="4" height="6" fill="var(--highlight-primary)" opacity="0.9" />
              <rect x="2" y="565" width="4" height="6" fill="currentColor" opacity="0.85" />
            </svg>
          </div>
        </>
      )}

      {/* Static ultra-subtle architectural side framing */}
      <SciFiSideEnvironments pathname={pathname} reducedMotion={reducedMotion} />
    </div>
  );
};

export const HudSkeleton: React.FC<{
  bootText?: string;
  className?: string;
  intensityLevel?: 'minimal' | 'standard' | 'max';
}> = ({
  bootText = 'LINKING LOCAL VAULT…',
  className = 'min-h-24',
  intensityLevel = 'standard',
}) => (
  <ChamferPanel chamfer="md" variant="quiet" className={`hud-skeleton relative overflow-hidden ${className}`}>
    {intensityLevel !== 'minimal' && <span aria-hidden="true" className="hud-skeleton-sweep pointer-events-none absolute inset-0" />}
    <div className="relative z-10 flex h-full min-h-12 items-center gap-2 px-3">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 bg-[var(--signal-emerald)]" />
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
  <EmptyState
    kicker={code}
    icon={<Crosshair className="h-4 w-4" aria-hidden="true" />}
    title={title}
    description={description}
    action={action}
  />
);

export const HudAlert: React.FC<{
  code: string;
  message: string;
  title?: string;
  onRetry?: () => void;
  details?: string;
}> = ({ code, message, title = 'ALERT', onRetry, details }) => (
  <ChamferPanel
    as="section"
    role="alert"
    chamfer="sm"
    accentTop
    accentColor="var(--signal-coral)"
    className="relative overflow-hidden p-3"
  >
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
  </ChamferPanel>
);

/* -------------------------------------------------------------------------- */
/* Glass Panel (Obsidian Armor Frame with power-on reveal & hover lift)       */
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
    interactive={hoverLift || rest.interactive}
    className={`${powerOn ? 'hud-power-on' : ''} ${hoverLift ? 'hud-glass-hover' : ''} ${className}`}
    {...rest}
  >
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
