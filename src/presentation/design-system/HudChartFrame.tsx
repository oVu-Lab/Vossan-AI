import React, { useId, useState } from 'react';
import { ChamferPanel } from './hud';

export const HudChartDefs: React.FC<{ idPrefix?: string }> = ({ idPrefix = 'hud' }) => (
  <defs>
    {[
      ['cyan', 'var(--accent-primary)'],
      ['amber', 'var(--highlight-primary)'],
      ['emerald', 'var(--signal-emerald)'],
      ['magenta', 'var(--signal-magenta)'],
    ].map(([name, color]) => (
      <linearGradient key={name} id={`${idPrefix}-${name}-fill`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity={0.4} />
        <stop offset="100%" stopColor={color} stopOpacity={0} />
      </linearGradient>
    ))}
    <filter id={`${idPrefix}-line-glow`} x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="3" />
    </filter>
  </defs>
);

interface HudTooltipProps {
  active?: boolean;
  label?: React.ReactNode;
  payload?: Array<{
    color?: string;
    name?: string;
    value?: number | string;
  }>;
}

export const HudTooltip: React.FC<HudTooltipProps> = ({ active, label, payload = [] }) => {
  if (!active || payload.length === 0) return null;
  return (
    <div className="hud-glass hud-scrim min-w-32 space-y-1 border border-[var(--border-glow)] p-2 shadow-[var(--shadow-elevated)]">
      <p className="font-mono text-[11px] uppercase tracking-wide text-[var(--ink-secondary)]">{label}</p>
      {payload.map((entry, index) => (
        <p key={`${entry.name ?? 'value'}-${index}`} className="flex items-center justify-between gap-3 font-mono text-xs tabular-nums">
          <span className="text-[var(--ink-secondary)]">{entry.name ?? 'Value'}</span>
          <strong style={{ color: entry.color ?? 'var(--accent-primary)' }}>{entry.value}</strong>
        </p>
      ))}
    </div>
  );
};

export interface HudChartColumn {
  key: string;
  label: string;
}

export interface HudChartFrameProps {
  title: string;
  summary: string;
  columns: HudChartColumn[];
  rows: Array<Record<string, React.ReactNode>>;
  children: React.ReactNode;
  height?: string;
  className?: string;
}

export const HudChartTable: React.FC<{
  title: string;
  columns: HudChartColumn[];
  rows: Array<Record<string, React.ReactNode>>;
}> = ({ title, columns, rows }) => (
  <div className="max-h-56 overflow-auto">
    <table className="w-full border-collapse text-left text-xs" aria-label={`${title} data`}>
      <thead>
        <tr className="border-b border-[var(--border-subtle)]">
          {columns.map((column) => <th key={column.key} scope="col" className="px-2 py-1.5 font-mono text-[11px] text-[var(--ink-secondary)]">{column.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex} className="border-b border-[var(--border-subtle)]/60">
            {columns.map((column) => <td key={column.key} className="px-2 py-1.5 tabular-nums text-[var(--ink-primary)]">{row[column.key] ?? '—'}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const HudChartFrame: React.FC<HudChartFrameProps> = ({
  title,
  summary,
  columns,
  rows,
  children,
  height = 'h-[96px] sm:h-[104px]',
  className = '',
}) => {
  const [tableView, setTableView] = useState(false);
  const summaryId = useId();
  return (
    <ChamferPanel chamfer="md" className={`hud-chart-frame p-2 ${className}`}>
      <div className="mb-1 flex h-[26px] items-center justify-between gap-2 overflow-hidden">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <h3 className="shrink-0 font-display text-xs font-semibold text-[var(--ink-primary)]">{title}</h3>
          <p id={summaryId} className="min-w-0 truncate font-mono text-[10px] text-[var(--ink-secondary)]" aria-live="polite">{summary}</p>
        </div>
        <button
          type="button"
          onClick={() => setTableView((current) => !current)}
          aria-pressed={tableView}
          aria-label={tableView ? 'View as chart' : 'View as table'}
          className="inline-flex h-[26px] shrink-0 items-center border border-[var(--border-subtle)] px-1.5 font-mono text-[10px] text-[var(--ink-secondary)]"
        >
          {tableView ? 'Chart' : 'Table'}
        </button>
      </div>
      {tableView ? (
        <HudChartTable title={title} columns={columns} rows={rows} />
      ) : (
        <div className={`${height} w-full`} aria-describedby={summaryId}>{children}</div>
      )}
    </ChamferPanel>
  );
};
