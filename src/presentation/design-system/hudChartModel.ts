import type { HudIntensityLevel } from './useHudIntensity';

export const HUD_TOOLTIP_CURSOR = {
  stroke: 'var(--accent-primary)',
  strokeDasharray: '2 4',
};

export const HUD_CHART_GRID_PROPS = {
  vertical: false,
  stroke: 'var(--border-subtle)',
  strokeOpacity: 0.5,
};

export const HUD_CHART_AXIS_PROPS = {
  axisLine: false,
  tickLine: false,
  tick: { fontSize: 11, fill: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' },
};

export function getChartAnimationProps(hudIntensity: Pick<{ level: HudIntensityLevel }, 'level'>) {
  return {
    isAnimationActive: hudIntensity.level !== 'minimal',
    animationDuration: 900,
  };
}

export function summarizeHudChart(
  rows: ReadonlyArray<{ label: string; habitRate: number }>,
  periodLabel = `${rows.length}-day`,
): string {
  if (rows.length === 0) return `${periodLabel} habit consistency has no recorded data.`;
  const average = Math.round(rows.reduce((total, row) => total + row.habitRate, 0) / rows.length);
  const best = rows.reduce((top, row) => (row.habitRate > top.habitRate ? row : top), rows[0]);
  return `${periodLabel} habit consistency averaged ${average}%, best day ${best.label}.`;
}
