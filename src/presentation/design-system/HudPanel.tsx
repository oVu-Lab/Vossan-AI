import React from 'react';
import { ChamferPanel, CornerBrackets } from './hud';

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
        inset={5}
        color={hero ? 'var(--accent-strong)' : 'rgba(140, 197, 255, 0.85)'}
      />

      {/* Crisp metallic + anchor registration crosshairs & corner rivets */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[6px] left-[6px] font-mono text-[9px] leading-none text-[var(--ink-secondary)] opacity-60 z-10 select-none"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[5px] right-[6px] font-mono text-[9px] leading-none text-[var(--ink-secondary)] opacity-60 z-10 select-none"
      >
        +
      </span>

      {/* Bright 2px top horizontal optical laser rail */}
      <span aria-hidden="true" className="hud-panel-highlight" />

      {/* Clearly visible industrial diagonal vent louvers tucked into top-right bevel */}
      <span
        aria-hidden="true"
        className="mecha-vent-hatch pointer-events-none absolute top-[2px] right-[21px] h-[11px] w-28 z-10"
      />

      {/* Protruding armored bezel header flange */}
      <div className="hud-panel-header pt-0.5">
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
            </div>
            {subtitle && (
              <p className="text-[11.5px] leading-snug text-[var(--ink-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {(telemetry || actions) && (
          <div className="flex shrink-0 items-center gap-2.5 pr-1">
            {telemetry}
            {actions}
          </div>
        )}
      </div>

      {/* Deeply stepped inner recessed viewport bay (#05070B vs raised obsidian bezel) */}
      <div className={`hud-panel-content mecha-recess-bay ${compact ? 'p-3' : 'p-3.5 sm:p-4'}`}>
        {children}
      </div>
    </ChamferPanel>
  );
};

export const HudPanel = React.memo(HudPanelComponent);
