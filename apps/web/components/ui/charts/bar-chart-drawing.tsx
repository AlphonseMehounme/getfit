'use client';

import {
  Bar,
  BarChart as RechartsBarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TOOLTIP_PROPS, tooltipFormatter } from './tooltip-style';
import { AXIS_TICK, CHART_HEIGHT, type ChartPoint } from './types';

// The bar chart's drawing, the only part that needs Recharts; BarChart loads it on demand (see line-chart-drawing).

export function BarChartDrawing({
  points,
  formatValue,
  valueLabel,
}: {
  points: readonly ChartPoint[];
  formatValue: (value: number) => string;
  valueLabel: string;
}) {
  return (
    <ResponsiveContainer
      width="100%"
      height={CHART_HEIGHT}
      initialDimension={{ width: 320, height: CHART_HEIGHT }}
    >
      <RechartsBarChart
        // The drawing is hidden; the table is its accessible version (PRD §12), so the SVG takes no focus.
        accessibilityLayer={false}
        data={[...points]}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} stroke="var(--border)" tickLine={false} />
        <YAxis
          tick={AXIS_TICK}
          tickFormatter={formatValue}
          stroke="var(--border)"
          tickLine={false}
          width={56}
        />
        <Tooltip
          {...TOOLTIP_PROPS}
          cursor={{ fill: 'var(--surface)' }}
          formatter={tooltipFormatter(formatValue, valueLabel)}
        />
        <Bar dataKey="value" fill="var(--accent)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
      </RechartsBarChart>
    </ResponsiveContainer>
  );
}
