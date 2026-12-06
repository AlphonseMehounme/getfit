import { expect, type Locator, type Page } from '@playwright/test';

// P4-05b / P4-06b: helpers for the offline specs.

/** Waits until the service worker is active and controls the page (it precaches the device pages on install). */
export const workerReady = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
      );
    }
  });

/** How many records a store of this user's device database holds (0 when it doesn't exist yet). */
export const storedCount = (page: Page, store: string) =>
  page.evaluate(
    (name) =>
      new Promise<number>((resolve) => {
        const userId = localStorage.getItem('getfit-user');
        if (!userId) return resolve(0);
        const open = indexedDB.open(`getfit-${userId}`);
        open.onerror = () => resolve(0);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(name)) return (db.close(), resolve(0));
          const count = db.transaction(name).objectStore(name).count();
          count.onsuccess = () => (db.close(), resolve(count.result));
          count.onerror = () => (db.close(), resolve(0));
        };
      }),
    store,
  );

/** Whether a precached device page and every asset it references are in a cache (Today fetches them). */
export const devicePageReady = (page: Page, path: string) =>
  page.evaluate(async (url) => {
    const shell = await caches.match(url, { ignoreSearch: true });
    if (!shell) return false;
    const assets = new Set(
      (await shell.text()).match(/\/_next\/static\/[^"'\s\\)]+\.(?:js|css)/g) ?? [],
    );
    for (const asset of assets) if (!(await caches.match(asset))) return false;
    return assets.size > 0;
  }, path);

/**
 * Waits until a link of a page served from the cache is interactive (React has hydrated it). Before that, a tap is a
 * plain link, which offline reaches the offline page (P4-06b).
 */
export const interactive = (locator: Locator) =>
  expect
    .poll(() => locator.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps'))))
    .toBe(true);

/**
 * Goes back online, as a real browser does. Playwright turns the network back on for the page and for its service
 * worker one after the other, so the page's `online` event can fire while the worker is still offline: the send it
 * starts fails (`net::ERR_INTERNET_DISCONNECTED`), and the outbox waits for its next trigger, up to 60 s (D89). A real
 * browser's network comes back for both at once. So this waits until a request through the worker gets an answer (a
 * GET to /api/sync is answered 405, and changes nothing), then fires `online` again, as the browser would have.
 */
export async function backOnline(page: Page) {
  await page.context().setOffline(false);
  await expect
    .poll(() =>
      page.evaluate(() =>
        fetch('/api/sync', { cache: 'no-store' }).then(
          () => true,
          () => false,
        ),
      ),
    )
    .toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
}
