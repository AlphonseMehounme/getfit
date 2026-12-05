'use client';

import dynamic from 'next/dynamic';
import { ChartFigure, PointsTable } from './chart-figure';
import { WhenInView } from './in-view';
import { ChartDrawingPlaceholder } from './placeholder';
import type { SeriesChartProps } from './types';

// D96: Recharts is loaded only when a chart has data to draw (see line-chart.tsx).
const BarChartDrawing = dynamic(
  () => import('./bar-chart-drawing').then((m) => m.BarChartDrawing),
  { ssr: false, loading: ChartDrawingPlaceholder },
);

// Design-system bar chart (PRD §6.8: weekly volume and distance). One series in the accent colour, no animation.

export function BarChart(props: SeriesChartProps) {
  const { title, summary, categoryLabel, valueLabel, points, formatValue, empty } = props;
  const rows = points.map((p) => ({ key: p.key, label: p.label, value: formatValue(p.value) }));
  return (
    <ChartFigure
      title={title}
      summary={summary}
      empty={empty}
      isEmpty={points.length === 0}
      table={
        <PointsTable
          caption={title}
          categoryLabel={categoryLabel}
          valueLabel={valueLabel}
          rows={rows}
        />
      }
    >
      <WhenInView>
        <BarChartDrawing points={points} formatValue={formatValue} valueLabel={valueLabel} />
      </WhenInView>
    </ChartFigure>
  );
}
