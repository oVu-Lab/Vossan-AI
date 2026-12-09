import React from 'react';
import { ChamferPanel, LiveOperatingEq } from './hud';

export type HudPanelStatus = 'nominal' | 'attention' | 'critical' | 'offline';
export type HudPanelSurface = 'framed' | 'architectural' | 'open';

const STATUS_COLORS: Record<HudPanelStatus, string> = {
  nominal: 'var(--signal-emerald)',
  attention: 'var(--highlight-primary)',
  critical: 'var(--signal-coral)',
  offline: 'var(--ink-muted)',
};

export interface HudPanelProps {
  code: string;
  title: string;
  subtitle?: string;
  status?: HudPanelStatus;
  hero?: boolean;
  /** Architectural surface chrome level. Defaults to 'framed' for hero, 'architectural' for standard panels. */
  surface?: HudPanelSurface;
  watermark?: string;
  telemetry?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  boot?: boolean;
  bootIndex?: number;
  compact?: boolean;
  editing?: boolean;
  className?: string;
  testId?: string;
}

const HudPanelComponent: React.FC<HudPanelProps> = ({
  code,
  title,
  subtitle,
  status = 'nominal',
  hero = false,
  surface,
  watermark,
  telemetry,
  actions,
  children,
  boot = false,
  bootIndex = 0,
  compact = false,
  editing = false,
  className = '',
  testId,
}) => {
  const resolvedSurface: HudPanelSurface = surface ?? (hero ? 'framed' : 'architectural');
  const codeSignal = status === 'critical' ? 'critical' : hero ? 'accent' : 'titanium';
  const resolvedWatermark = watermark ?? (code === 'PRI-01' ? '01' : code === 'DC-00' ? 'DC' : undefined);

  const headerNode = (
    <div className="hud-panel-header flex items-center justify-between flex-wrap gap-x-3 gap-y-1.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="hud-panel-code" data-signal={codeSignal}>
          {code}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="font-display text-[13px] font-bold uppercase tracking-[0.06em] leading-tight text-[var(--ink-primary)]">
              {title}
            </h2>
            <span className="sr-only">{`Status: ${status}`}</span>
            <span
              aria-hidden="true"
              className="hud-panel-status-led"
              style={{
                backgroundColor: STATUS_COLORS[status],
                boxShadow: status === 'offline' ? undefined : `0 0 7px ${STATUS_COLORS[status]}`,
              }}
            />
            {hero && <LiveOperatingEq className="hidden sm:inline-flex shrink-0 whitespace-nowrap ml-1" />}
          </div>
          {subtitle && (
            <p className="text-[11.5px] leading-snug text-[var(--ink-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {(telemetry || actions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {telemetry}
          {actions}
        </div>
      )}
    </div>
  );

  // Open ultra-minimal inline surface (strictly when surface='open' is explicitly requested)
  if (resolvedSurface === 'open') {
    return (
      <section
        data-testid={testId}
        data-surface={resolvedSurface}
        className={`hud-panel group relative flex h-full flex-col min-w-0 mecha-open-canvas ${
          compact ? 'py-3 px-2.5 sm:px-3.5' : 'py-3.5 px-2.5 sm:px-4'
        } ${editing ? 'hud-panel-editing' : ''} ${boot ? 'hud-panel-boot' : ''} ${className}`}
        style={boot ? { animationDelay: `${bootIndex * 45}ms` } : undefined}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 h-2.5 w-2.5 border-t border-l border-[var(--border-strong)] opacity-75"
        />
        {headerNode}
        <div className="relative flex flex-1 flex-col min-w-0">
          {resolvedWatermark && (
            <span
              aria-hidden="true"
              className="mecha-watermark right-2 bottom-[-6px] text-[64px] sm:text-[78px]"
            >
              {resolvedWatermark}
            </span>
          )}
          <div className="relative z-[1] flex flex-1 flex-col min-w-0">{children}</div>
        </div>
      </section>
    );
  }

  // Architectural Mecha Panel (crisp CNC chamfered corners + machined metallic bevel + calm 85/12/3 matte finish)
  if (resolvedSurface === 'architectural') {
    return (
      <ChamferPanel
        as="section"
        variant="quiet"
        chamfer="md"
        clamps={false}
        data-surface="architectural"
        className={`hud-panel group relative flex h-full flex-col min-w-0 overflow-hidden ${
          compact ? 'p-3.5' : 'p-4 sm:p-5'
        } ${editing ? 'hud-panel-editing' : ''} ${boot ? 'hud-panel-boot' : ''} ${className}`}
        data-testid={testId}
        style={boot ? { animationDelay: `${bootIndex * 45}ms` } : undefined}
      >
        {/* Restrained machined top edge catchlight */}
        <span aria-hidden="true" className="hud-panel-highlight" />
        {/* Crisp geometric corner armor registration ticks (top-left & bottom-right) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[5px] left-[5px] h-2 w-2 border-t border-l border-[var(--border-strong)]/80 z-10"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[5px] right-[5px] h-2 w-2 border-b border-r border-[var(--border-strong)]/70 z-10"
        />
        {headerNode}
        <div className="relative flex flex-1 flex-col min-w-0">
          {resolvedWatermark && (
            <span
              aria-hidden="true"
              className="mecha-watermark right-2 bottom-[-6px] text-[64px] sm:text-[78px]"
            >
              {resolvedWatermark}
            </span>
          )}
          <div className="relative z-[1] flex flex-1 flex-col min-w-0">{children}</div>
        </div>
      </ChamferPanel>
    );
  }

  // Hero / Framed Focal Module (sculpted chamfer armor reserved strictly for live focal anchors)
  return (
    <ChamferPanel
      as="section"
      variant={hero ? 'hero' : 'default'}
      chamfer="lg"
      trackPointer={hero}
      data-hero={hero ? 'true' : undefined}
      className={`hud-panel group relative flex h-full flex-col min-w-0 overflow-hidden ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      } ${editing ? 'hud-panel-editing' : ''} ${boot ? 'hud-panel-boot' : ''} ${className}`}
      data-testid={testId}
      style={boot ? { animationDelay: `${bootIndex * 45}ms` } : undefined}
    >
      {/* Top horizontal specular rail */}
      <span aria-hidden="true" className="hud-panel-highlight" />

      {/* Subtle diagonal intake vent hatch strictly on Hero panels */}
      {hero && (
        <span
          aria-hidden="true"
          className="mecha-vent-hatch pointer-events-none absolute top-[4px] right-[26px] h-[8px] w-20 z-10"
        />
      )}

      {headerNode}

      {/* Direct open content stage (no nested box-in-box mecha-recess-bay wrapper) */}
      <div className="relative flex flex-1 flex-col min-w-0">
        {resolvedWatermark && (
          <span
            aria-hidden="true"
            className="mecha-watermark right-1 bottom-[-8px] text-[72px] sm:text-[88px]"
          >
            {resolvedWatermark}
          </span>
        )}
        <div className="relative z-[1] flex flex-1 flex-col min-w-0">{children}</div>
      </div>
    </ChamferPanel>
  );
};

export const HudPanel = React.memo(HudPanelComponent);
