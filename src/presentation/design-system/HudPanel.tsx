import React from 'react';
import { ChamferPanel, CornerBrackets, LiveOperatingEq } from './hud';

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
      {/* Interactive hover lock-on targeting brackets (150ms inward snap) */}
      <CornerBrackets
        size={10}
        allFour
        snapOnHover
        inset={6}
        color={hero ? 'var(--accent-hover)' : 'rgba(220, 236, 255, 0.65)'}
      />

      {/* Crisp metallic + anchor registration crosshairs */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[6px] left-[8px] font-mono text-[9px] leading-none text-[var(--ink-secondary)] opacity-65 z-10 select-none"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[6px] right-[8px] font-mono text-[9px] leading-none text-[var(--ink-secondary)] opacity-65 z-10 select-none"
      >
        +
      </span>

      {/* Top horizontal specular rail (cold titanium on standard, hue-shifted laser on hero) */}
      <span aria-hidden="true" className="hud-panel-highlight" />

      {/* Clearly visible diagonal armor intake vent louvers tucked beside the 28px top-right bevel */}
      <span
        aria-hidden="true"
        className="mecha-vent-hatch pointer-events-none absolute top-[3px] right-[32px] h-[11px] w-28 z-10"
      />

      {/* Machined metallic bulkhead panel header */}
      <div className="hud-panel-header">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="hud-panel-code" data-signal={codeSignal}>
            {code}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="truncate font-display text-[13px] font-bold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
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
              {hero && <LiveOperatingEq className="hidden sm:inline-flex ml-1" />}
            </div>
            {subtitle && (
              <p className="text-[11.5px] leading-snug text-[var(--ink-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {(telemetry || actions) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 pr-2 sm:pr-3">
            {telemetry}
            {actions}
          </div>
        )}
      </div>

      {/* Deeply stepped inner recessed CNC-milled obsidian viewport bay */}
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
