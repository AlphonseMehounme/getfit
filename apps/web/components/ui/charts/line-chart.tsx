'use client';

import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { ChartFigure, PointsTable } from './chart-figure';
import { WhenInView } from './in-view';
import { ChartDrawingPlaceholder } from './placeholder';
import type { SeriesChartProps } from './types';

// D96: Recharts is loaded only when a chart has data to draw, after the page is usable. The placeholder keeps the
// drawing's height, so nothing shifts when it arrives.
const LineChartDrawing = dynamic(
  () => import('./line-chart-drawing').then((m) => m.LineChartDrawing),
  { ssr: false, loading: ChartDrawingPlaceholder },
);

// Design-system line chart (PRD §6.8: performance over time). One series in the accent colour, with no animation
// (PRD §9, reduced motion). A baseline is a labelled reference line, never a point of the series (BR-26).

export function LineChart({
  baseline,
  invertY = false,
  ...props
}: SeriesChartProps & {
  /** BR-26: the starting reference, drawn as a labelled dashed line. */
  baseline?: { value: number; label: string };
  /** For pace, where lower is better: the axis runs downwards so "up" still reads as better. */
  invertY?: boolean;
}) {
  const t = useTranslations('Charts');
  const { title, summary, categoryLabel, valueLabel, points, formatValue, empty } = props;
  const rows = points.map((p) => ({ key: p.key, label: p.label, value: formatValue(p.value) }));
  if (baseline)
    rows.unshift({
      key: 'baseline',
      label: t('baseline', { label: baseline.label }),
      value: formatValue(baseline.value),
    });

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
        <LineChartDrawing
          points={points}
          formatValue={formatValue}
          valueLabel={valueLabel}
          baseline={baseline}
          baselineLabel={baseline ? t('baseline', { label: baseline.label }) : undefined}
          invertY={invertY}
        />
      </WhenInView>
    </ChartFigure>
  );
}
