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
  telemetry,
  actions,
  children,
  boot = false,
  bootIndex = 0,
  compact = false,
  editing = false,
  className = '',
  testId,
}) => (
  <ChamferPanel
    as="section"
    chamfer="md"
    className={`hud-glass hud-panel relative min-w-0 overflow-hidden ${compact ? 'p-3' : 'p-4 sm:p-5'} ${
      editing ? 'hud-panel-editing' : ''
    } ${boot ? 'hud-panel-boot' : 'hud-panel-fade'} ${className}`}
    data-testid={testId}
    style={boot ? { animationDelay: `${bootIndex * 60}ms` } : undefined}
  >
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 hud-scrim opacity-70" />
    <CornerBrackets />
    <svg aria-hidden="true" className="hud-panel-corner-draw" viewBox="0 0 100 100" preserveAspectRatio="none" style={boot ? { animationDelay: `${bootIndex * 60}ms` } : undefined}>
      <path d="M 0 24 V 0 H 24 M 76 100 H 100 V 76" />
    </svg>
    <span aria-hidden="true" className="hud-panel-highlight" />
    <div className="hud-panel-header">
      <div className="flex min-w-0 items-center gap-2">
        <span className="hud-panel-code">{code}</span>
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold text-[var(--ink-primary)]">{title}</h2>
          {subtitle && <p className="truncate text-xs text-[var(--ink-secondary)]">{subtitle}</p>}
        </div>
        <span className="sr-only">{`Status: ${status}`}</span>
        <span aria-hidden="true" className="hud-panel-status-led" style={{ backgroundColor: STATUS_COLORS[status] }} />
      </div>
      {(telemetry || actions) && (
        <div className="flex shrink-0 items-center gap-2">
          {telemetry}
          {actions}
        </div>
      )}
    </div>
    <div className="hud-panel-content">{children}</div>
  </ChamferPanel>
);

export const HudPanel = React.memo(HudPanelComponent);
