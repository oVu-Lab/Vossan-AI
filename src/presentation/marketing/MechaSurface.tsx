import React, { useEffect, useRef } from 'react';
import { CornerBrackets } from '../design-system/CornerBrackets';
import { MechaArmorClamps } from '../design-system/MechaArmorClamps';

export interface MechaCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article' | 'aside';
  variant?: 'default' | 'hero' | 'quiet';
  chamfer?: 'xs' | 'sm' | 'md' | 'lg';
  brackets?: boolean;
  snapBrackets?: boolean;
  accentTop?: boolean;
  accentColor?: string;
  spectralTop?: boolean;
  interactive?: boolean;
  trackPointer?: boolean;
  indexCode?: string;
  clamps?: boolean;
  vents?: boolean;
  headerCode?: string;
  headerTitle?: string;
  headerMeta?: React.ReactNode;
  headerSignal?: 'titanium' | 'accent' | 'critical';
  recessed?: boolean;
  watermark?: string;
}

/** Double-layer beveled Obsidian Mecha armor panel for marketing routes (zero app-shell imports). */
export const MechaCard: React.FC<MechaCardProps> = ({
  as = 'section',
  variant = 'default',
  chamfer = 'md',
  brackets = false,
  snapBrackets = false,
  accentTop = false,
  accentColor = 'var(--accent-primary)',
  spectralTop = false,
  interactive = false,
  trackPointer = false,
  indexCode,
  clamps,
  vents = false,
  headerCode,
  headerTitle,
  headerMeta,
  headerSignal,
  recessed = false,
  watermark,
  className = '',
  onPointerMove,
  onPointerLeave,
  children,
  ...rest
}) => {
  const Tag = as;
  const showClamps = clamps ?? chamfer !== 'xs';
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
  const hasHeader = Boolean(headerCode || headerTitle || headerMeta);
  const resolvedSignal = headerSignal ?? (variant === 'hero' ? 'accent' : 'titanium');
  const resolvedWatermark =
    watermark ??
    (headerCode === 'STEP-01' || headerCode === 'QA-VERIFIED'
      ? '01'
      : headerCode === 'STEP-02' || headerCode === 'LOCAL-COST'
        ? '02'
        : headerCode === 'STEP-03' || headerCode === 'APACHE-2.0'
          ? '03'
          : undefined);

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
      {(interactive || trackPointer) && (
        <span aria-hidden="true" className="mecha-facet-glint" />
      )}
      {resolvedWatermark && !recessed && (
        <span
          aria-hidden="true"
          className="mecha-watermark !z-[11] right-4 bottom-2 text-[68px] sm:text-[84px]"
        >
          {resolvedWatermark}
        </span>
      )}
      {spectralTop ? (
        <span
          aria-hidden="true"
          className="ai-spectral-rail pointer-events-none absolute top-[1px] left-1.5 right-5 h-[2px] z-10"
        />
      ) : (accentTop || variant === 'hero') ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1px] left-1.5 right-5 h-[2px] z-10"
          style={{
            background:
              variant === 'hero'
                ? 'linear-gradient(90deg, #1858E8 0%, #2575FF 36%, #2CE8FF 72%, rgba(255, 77, 31, 0.55) 88%, transparent 100%)'
                : `linear-gradient(90deg, ${accentColor} 0%, transparent 78%)`,
            opacity: variant === 'hero' ? 0.96 : 0.78,
          }}
        />
      ) : null}
      {(vents || variant === 'hero') && (
        <span
          aria-hidden="true"
          className={`mecha-vent-hatch pointer-events-none absolute top-[3px] ${chamfer === 'lg' ? 'right-[32px]' : 'right-[22px]'} h-[10px] w-24 z-10`}
        />
      )}
      {variant === 'hero' && (
        <>
          <span aria-hidden="true" className="mecha-energy-seam" />
          <span aria-hidden="true" className="mecha-panel-trace-packet" />
        </>
      )}
      {(brackets || snapBrackets || variant === 'hero') && (
        <CornerBrackets
          color={variant === 'hero' ? 'var(--accent-hover)' : accentColor}
          allFour={variant === 'hero' || snapBrackets}
          snapOnHover={snapBrackets}
          indexCode={indexCode}
        />
      )}
      {hasHeader && (
        <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            {headerCode && (
              <span className="hud-panel-code" data-signal={resolvedSignal}>
                {headerCode}
              </span>
            )}
            {headerTitle && (
              <span className="truncate font-display text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                {headerTitle}
              </span>
            )}
          </div>
          {headerMeta && <div className="shrink-0">{headerMeta}</div>}
        </div>
      )}
      {recessed ? (
        <div className="mecha-recess-bay relative z-10 overflow-hidden p-3.5 sm:p-4">
          {resolvedWatermark && (
            <span
              aria-hidden="true"
              className="mecha-watermark right-2.5 -bottom-1.5 text-[68px] sm:text-[84px]"
            >
              {resolvedWatermark}
            </span>
          )}
          <div className="relative z-[1]">{children}</div>
        </div>
      ) : (
        children
      )}
    </Tag>
  );
};

export const MechaChip: React.FC<{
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
            : 'var(--accent-hover)';
  return (
    <span
      className={`mecha-keycap inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] whitespace-nowrap ${className}`}
      style={{ color }}
    >
      <span
        aria-hidden="true"
        className="w-[5px] h-[5px] shrink-0"
        style={{
          backgroundColor: color,
          boxShadow: tone === 'neutral' ? undefined : `0 0 6px ${color}`,
        }}
      />
      {children}
    </span>
  );
};

const HUE_SHIFT_STOPS = ['#1858E8', '#1F68F5', '#2575FF', '#28A6FF', '#2CE8FF', '#8EEFFF'];

export const MechaGauge: React.FC<{
  percent: number;
  segments?: number;
  height?: number;
  color?: string;
  label?: string;
  className?: string;
}> = ({ percent, segments = 16, height = 10, color = 'var(--accent-primary)', label, className = '' }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled = clamped <= 0 ? 0 : Math.min(segments, Math.max(1, Math.round((clamped / 100) * segments)));
  const useOpticalRamp = color === 'var(--accent-primary)' || color === 'var(--accent-hover)';
  const trackHeight = Math.max(10, height + 4);
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress gauge'}
      className={`mecha-conduit-track flex items-center gap-[2.5px] w-full ${className}`}
      style={{ height: trackHeight }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const isFilled = idx < filled;
        const isTip = isFilled && idx === filled - 1;
        const rampColor = useOpticalRamp
          ? isTip
            ? '#EFFBFF'
            : HUE_SHIFT_STOPS[Math.min(HUE_SHIFT_STOPS.length - 1, Math.floor((idx / Math.max(1, segments - 1)) * HUE_SHIFT_STOPS.length))]
          : isTip
            ? '#EFFBFF'
            : color;
        return (
          <span
            key={idx}
            className="flex-1 h-full transition-opacity duration-200"
            style={{
              transform: 'skewX(-22deg)',
              backgroundColor: isFilled ? rampColor : 'var(--surface-subtle)',
              backgroundImage: isFilled
                ? undefined
                : 'repeating-linear-gradient(135deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 4px)',
              border: isFilled
                ? `1px solid ${isTip ? '#EFFBFF' : rampColor}`
                : '1px solid rgba(200, 220, 245, 0.08)',
              opacity: isFilled ? (isTip ? 1 : 0.92) : 0.72,
              boxShadow: isTip ? `0 0 10px ${color}, 0 0 4px #EFFBFF` : undefined,
            }}
          />
        );
      })}
      {filled > 0 && <span aria-hidden="true" className="mecha-conduit-pulse" />}
    </div>
  );
};
