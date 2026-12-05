// jsdom has no ResizeObserver. Recharts' ResponsiveContainer observes its parent, so this test-only stub lets the
// charts mount; their size comes from `initialDimension`, as jsdom has no layout.
if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// jsdom has no IntersectionObserver either. Charts wait to be near the screen before drawing (WhenInView, D96); this
// test-only stub reports every element as in view at once, so chart tests see the drawing.
if (!('IntersectionObserver' in globalThis)) {
  globalThis.IntersectionObserver = class {
    private readonly callback: IntersectionObserverCallback;
    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
    }
    observe() {
      this.callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
}
