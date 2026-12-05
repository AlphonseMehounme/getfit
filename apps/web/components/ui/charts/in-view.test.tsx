// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IN_VIEW_MARGIN, WhenInView } from './in-view';

// D96: a chart's drawing waits until the chart nears the screen.

type Callback = (entries: { isIntersecting: boolean }[]) => void;

function stubObserver() {
  const instances: {
    callback: Callback;
    options: unknown;
    observed: Element[];
    disconnected: boolean;
  }[] = [];
  class FakeObserver {
    state;
    constructor(callback: Callback, options: unknown) {
      this.state = { callback, options, observed: [] as Element[], disconnected: false };
      instances.push(this.state);
    }
    observe(element: Element) {
      this.state.observed.push(element);
    }
    disconnect() {
      this.state.disconnected = true;
    }
  }
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  return instances;
}

afterEach(() => vi.unstubAllGlobals());

describe('WhenInView (D96)', () => {
  it('shows a placeholder of the drawing’s height until the chart nears the screen', () => {
    const observers = stubObserver();
    const { container } = render(
      <WhenInView>
        <p>drawing</p>
      </WhenInView>,
    );
    expect(container.textContent).toBe('');
    expect(container.querySelector('[data-chart-placeholder]')).not.toBeNull();
    const [observer] = observers;
    expect(observer?.options).toEqual({ rootMargin: IN_VIEW_MARGIN });
    expect(observer?.observed).toHaveLength(1);

    // Not yet in view: still waiting.
    act(() => observer?.callback([{ isIntersecting: false }]));
    expect(container.textContent).toBe('');

    act(() => observer?.callback([{ isIntersecting: true }]));
    expect(container.textContent).toBe('drawing');
    expect(container.querySelector('[data-chart-placeholder]')).toBeNull();
    expect(observer?.disconnected).toBe(true);
  });

  it('stops observing when it unmounts before coming into view', () => {
    const observers = stubObserver();
    const { unmount } = render(
      <WhenInView>
        <p>drawing</p>
      </WhenInView>,
    );
    unmount();
    expect(observers[0]?.disconnected).toBe(true);
  });
});
