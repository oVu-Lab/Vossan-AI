import React from 'react';
import { ChamferPanel, LiveOperatingEq } from './hud';

export type HudPanelStatus = 'nominal' | 'attention' | 'critical' | 'offline';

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
  const codeSignal = status === 'critical' ? 'critical' : hero ? 'accent' : 'titanium';
  const resolvedWatermark = watermark ?? (code === 'PRI-01' ? '01' : code === 'DC-00' ? 'DC' : undefined);
  return (
    <ChamferPanel
      as="section"
      variant={hero ? 'hero' : 'default'}
      chamfer="lg"
      trackPointer
      data-hero={hero ? 'true' : undefined}
      className={`hud-panel group relative flex h-full flex-col min-w-0 overflow-hidden ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      } ${editing ? 'hud-panel-editing' : ''} ${boot ? 'hud-panel-boot' : 'hud-panel-fade'} ${className}`}
      data-testid={testId}
      style={boot ? { animationDelay: `${bootIndex * 60}ms` } : undefined}
    >
      {/* Top horizontal specular rail (cold titanium on standard, hue-shifted laser on hero) */}
      <span aria-hidden="true" className="hud-panel-highlight" />

      {/* Subtle diagonal intake vent hatch strictly on Hero panels, clear of bevel corners */}
      {hero && (
        <span
          aria-hidden="true"
          className="mecha-vent-hatch pointer-events-none absolute top-[4px] right-[28px] h-[9px] w-24 z-10"
        />
      )}

      {/* Architectural panel header (wraps cleanly on narrow decks without crushing titles) */}
      <div className="hud-panel-header flex-wrap gap-y-1.5">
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
                  boxShadow: status === 'offline' ? undefined : `0 0 8px ${STATUS_COLORS[status]}`,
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
          <div className="flex shrink-0 flex-wrap items-center gap-2 pr-1 sm:pr-2">
            {telemetry}
            {actions}
          </div>
        )}
      </div>

      {/* Recessed CNC-milled obsidian viewport bay */}
      <div className={`hud-panel-content mecha-recess-bay overflow-hidden ${compact ? 'p-3' : 'p-3.5 sm:p-4'}`}>
        {resolvedWatermark && (
          <span
            aria-hidden="true"
            className="mecha-watermark right-2.5 bottom-[-6px] text-[68px] sm:text-[84px]"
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
