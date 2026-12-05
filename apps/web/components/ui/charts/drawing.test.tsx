// @vitest-environment jsdom
import '@/test/chart-shim';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BarChartDrawing } from './bar-chart-drawing';
import { LineChartDrawing } from './line-chart-drawing';
import { ChartDrawingPlaceholder } from './placeholder';

// The drawings LineChart and BarChart load on demand (D96), rendered directly. jsdom has no layout, so Recharts
// draws no SVG here: what is drawn is checked in a real browser by the Progress end-to-end tests.

const points = [
  { key: 'a', label: '23 Nov', value: 6 },
  { key: 'b', label: '30 Nov', value: 8 },
];
const format = (n: number) => `${n} reps`;

describe('chart drawings (D96)', () => {
  it('BR-26: the line drawing takes a labelled baseline', () => {
    const { container } = render(
      <LineChartDrawing
        points={points}
        formatValue={format}
        valueLabel="Reps"
        baseline={{ value: 7 }}
        baselineLabel="Baseline: 20 Nov"
        invertY
      />,
    );
    expect(container.querySelector('.recharts-responsive-container')).not.toBeNull();
  });

  it('the line drawing works without a baseline', () => {
    const { container } = render(
      <LineChartDrawing points={points} formatValue={format} valueLabel="Reps" invertY={false} />,
    );
    expect(container.querySelector('.recharts-responsive-container')).not.toBeNull();
  });

  it('the bar drawing renders', () => {
    const { container } = render(
      <BarChartDrawing points={points} formatValue={format} valueLabel="Reps" />,
    );
    expect(container.querySelector('.recharts-responsive-container')).not.toBeNull();
  });

  it('CLS: the placeholder keeps the drawing’s height while Recharts loads', () => {
    const { container } = render(<ChartDrawingPlaceholder />);
    expect(container.querySelector<HTMLElement>('[data-chart-placeholder]')?.style.height).toBe(
      '220px',
    );
  });
});
