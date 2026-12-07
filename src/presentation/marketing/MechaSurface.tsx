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
  interactive?: boolean;
  trackPointer?: boolean;
  indexCode?: string;
  clamps?: boolean;
}

/** Lightweight double-layer beveled Obsidian Mecha panel for marketing routes (zero app-shell imports). */
export const MechaCard: React.FC<MechaCardProps> = ({
  as = 'section',
  variant = 'default',
  chamfer = 'md',
  brackets = false,
  snapBrackets = false,
  accentTop = false,
  accentColor = 'var(--accent-primary)',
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
      {(accentTop || variant === 'hero') && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1px] left-1 right-5 h-[1.5px] z-10"
          style={{
            background: `linear-gradient(90deg, ${variant === 'hero' ? 'var(--accent-strong)' : accentColor} 0%, transparent 72%)`,
            opacity: variant === 'hero' ? 0.94 : 0.62,
          }}
        />
      )}
      {variant === 'hero' && (
        <span aria-hidden="true" className="mecha-panel-trace-packet" />
      )}
      {(brackets || snapBrackets || variant === 'hero') && (
        <CornerBrackets
          color={variant === 'hero' ? 'var(--accent-strong)' : accentColor}
          allFour={variant === 'hero' || snapBrackets}
          snapOnHover={snapBrackets}
          indexCode={indexCode}
        />
      )}
      {children}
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
            : 'var(--accent-strong)';
  return (
    <span
      className={`inline-flex items-center gap-1.5 chamfer-xs border px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.14em] whitespace-nowrap bg-[var(--surface-elevated)] ${className}`}
      style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)`, color }}
    >
      <span aria-hidden="true" className="w-1.5 h-1.5 shrink-0" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
};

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
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress gauge'}
      className={`flex items-center gap-[3px] w-full ${className}`}
      style={{ height }}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const isFilled = idx < filled;
        return (
          <span
            key={idx}
            className="flex-1 h-full transition-opacity duration-200"
            style={{
              transform: 'skewX(-18deg)',
              backgroundColor: isFilled ? color : 'var(--surface-subtle)',
              border: isFilled ? `1px solid ${color}` : '1px solid var(--border-subtle)',
              opacity: isFilled ? 0.92 : 0.72,
            }}
          />
        );
      })}
    </div>
  );
};
