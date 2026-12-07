import React from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyAnalyticsPoint } from '../../domain/analytics';
import {
  getChartAnimationProps,
  HUD_CHART_AXIS_PROPS,
  HUD_CHART_GRID_PROPS,
  HUD_TOOLTIP_CURSOR,
} from '../design-system/hudChartModel';
import { HudChartDefs, HudTooltip } from '../design-system/HudChartFrame';
import type { HudIntensityLevel } from '../design-system/useHudIntensity';

export const DashboardRhythmChart: React.FC<{
  data: DailyAnalyticsPoint[];
  intensity: HudIntensityLevel;
}> = ({ data, intensity }) => (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
        <HudChartDefs idPrefix="dashboard-rhythm" />
        <CartesianGrid {...HUD_CHART_GRID_PROPS} />
        <XAxis dataKey="label" {...HUD_CHART_AXIS_PROPS} minTickGap={12} />
        <YAxis yAxisId="habit" domain={[0, 100]} {...HUD_CHART_AXIS_PROPS} tickFormatter={(value) => `${value}%`} />
        <YAxis yAxisId="focus" orientation="right" {...HUD_CHART_AXIS_PROPS} hide />
        <Tooltip content={<HudTooltip />} cursor={HUD_TOOLTIP_CURSOR} />
        <Bar
          yAxisId="habit"
          dataKey="habitRate"
          name="Habit rate"
          fill="url(#dashboard-rhythm-cyan-fill)"
          stroke="var(--accent-primary)"
          strokeWidth={1}
          {...getChartAnimationProps({ level: intensity })}
        />
        <Line
          yAxisId="focus"
          type="monotone"
          dataKey="focusMinutes"
          name="Focus minutes"
          stroke="var(--signal-emerald)"
          strokeWidth={7}
          strokeOpacity={0.2}
          filter="url(#dashboard-rhythm-line-glow)"
          dot={false}
          activeDot={false}
          tooltipType="none"
          legendType="none"
          {...getChartAnimationProps({ level: intensity })}
        />
        <Line
          yAxisId="focus"
          type="monotone"
          dataKey="focusMinutes"
          name="Focus minutes"
          stroke="var(--signal-emerald)"
          strokeWidth={2}
          dot={false}
          {...getChartAnimationProps({ level: intensity })}
        />
      </ComposedChart>
    </ResponsiveContainer>
);
