'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ChartDrawingPlaceholder } from './placeholder';

// D96: a chart's drawing is rendered, and Recharts loaded, only when the chart comes near the screen. On a phone the
// Progress charts sit below the first screen, so loading the page doesn't pay for drawing them. The placeholder keeps
// the drawing's height (no layout shift), and the figure's summary and table are always there (PRD §12).

/** How far ahead of the screen a drawing starts, so it is ready by the time it scrolls in. */
export const IN_VIEW_MARGIN = '300px';

export function WhenInView({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: IN_VIEW_MARGIN },
    );
    // IntersectionObserver is in every browser GetFit supports. The placeholder is mounted whenever this effect runs
    // (it runs once, before the drawing is shown).
    observer.observe(ref.current as HTMLDivElement);
    return () => observer.disconnect();
  }, []);

  if (visible) return children;
  return (
    <div ref={ref}>
      <ChartDrawingPlaceholder />
    </div>
  );
}
