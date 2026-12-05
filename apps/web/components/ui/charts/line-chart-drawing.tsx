'use client';

import {
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TOOLTIP_PROPS, tooltipFormatter } from './tooltip-style';
import { AXIS_TICK, CHART_HEIGHT, type ChartPoint } from './types';

// The line chart's drawing, the only part that needs Recharts. LineChart loads it on demand (next/dynamic), so a
// page whose charts are empty states never downloads Recharts, and one with data draws it after the page is usable
// (D96: Progress stays within its budget).

export function LineChartDrawing({
  points,
  formatValue,
  valueLabel,
  baseline,
  baselineLabel,
  invertY,
}: {
  points: readonly ChartPoint[];
  formatValue: (value: number) => string;
  valueLabel: string;
  baseline?: { value: number };
  baselineLabel?: string;
  invertY: boolean;
}) {
  return (
    <ResponsiveContainer
      width="100%"
      height={CHART_HEIGHT}
      initialDimension={{ width: 320, height: CHART_HEIGHT }}
    >
      <RechartsLineChart
        // The drawing is hidden; the table is its accessible version (PRD §12), so the SVG takes no focus.
        accessibilityLayer={false}
        data={[...points]}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} stroke="var(--border)" tickLine={false} />
        <YAxis
          reversed={invertY}
          tick={AXIS_TICK}
          tickFormatter={formatValue}
          stroke="var(--border)"
          tickLine={false}
          width={56}
          domain={['auto', 'auto']}
        />
        <Tooltip {...TOOLTIP_PROPS} formatter={tooltipFormatter(formatValue, valueLabel)} />
        {baseline ? (
          <ReferenceLine
            y={baseline.value}
            stroke="var(--muted)"
            strokeDasharray="4 4"
            label={{
              value: baselineLabel,
              fill: 'var(--muted)',
              fontSize: 12,
              position: 'insideTopLeft',
            }}
          />
        ) : null}
        <Line
          type="monotone"
          dataKey="value"
          stroke="var(--accent)"
          strokeWidth={2}
          dot={{ r: 3, fill: 'var(--accent)' }}
          isAnimationActive={false}
        />
      </RechartsLineChart>
    </ResponsiveContainer>
  );
}
