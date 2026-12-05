import { CHART_HEIGHT } from './types';

/** Holds a chart drawing's place while Recharts loads, at its height, so the page doesn't shift (CLS). */
export function ChartDrawingPlaceholder() {
  return <div data-chart-placeholder="" style={{ height: CHART_HEIGHT }} />;
}
