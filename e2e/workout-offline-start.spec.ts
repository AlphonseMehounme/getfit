import { type Page } from '@playwright/test';
import { expect, test, testIpHeaders } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { logIn } from './support/auth-flow';
import {
  deviceSetSlots,
  logEverySet,
  MONDAY,
  setNow,
  setRow,
  startOnMonday,
  strengthA,
} from './support/workout-flow';

// P4-05b · D90: a workout started with no connection, from Today's copy kept on the device, logged there, then synced
// once back online (D89, D102). The second test has the day completed on another device first: the offline workout is
// kept, unlinked, and the user is told (D90, D104).

test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

/** Waits until the service worker is active and controls the page (it precaches the device page on install). */
const workerReady = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
      );
    }
  });

/** The start kits Today kept in this user's device store. */
const storedKits = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const userId = localStorage.getItem('getfit-user');
        if (!userId) return resolve(0);
        const open = indexedDB.open(`getfit-${userId}`);
        open.onerror = () => resolve(0);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('startKits')) return (db.close(), resolve(0));
          const count = db.transaction('startKits').objectStore('startKits').count();
          count.onsuccess = () => (db.close(), resolve(count.result));
          count.onerror = () => (db.close(), resolve(0));
        };
      }),
  );

/** Whether every asset the precached device page references is in a cache (Today fetches them, P4-05b). */
const devicePageReady = (page: Page) =>
  page.evaluate(async () => {
    const shell = await caches.match('/train/device', { ignoreSearch: true });
    if (!shell) return false;
    const assets = new Set(
      (await shell.text()).match(/\/_next\/static\/[^"'\s\\)]+\.(?:js|css)/g) ?? [],
    );
    for (const asset of assets) if (!(await caches.match(asset))) return false;
    return assets.size > 0;
  });

/** Signs up on Monday of week 1, opens Today through the service worker, then goes offline and reopens it. */
async function offlineOnToday(page: Page) {
  const credentials = await startOnMonday(page);
  await workerReady(page);
  await page.reload();
  await expect.poll(() => storedKits(page)).toBe(3);
  await expect.poll(() => devicePageReady(page)).toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Hello, Alex' })).toBeVisible();
  return credentials;
}

/** Starts Strength A from the cached Today and logs two sets on the device page. */
async function startAndLogTwoSets(page: Page) {
  await page.getByRole('button', { name: en.Today.action.start }).click();
  await expect(page).toHaveURL(/\/train\/device\?session=[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: strengthA.en.title })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Pull-up' })).toBeVisible();
  for (const set of ['Set 1', 'Set 2']) {
    await setRow(page, set).getByRole('button', { name: en.Workout.doneAsPlanned }).click();
    await expect(page.getByRole('main').getByText(`${set}: done, 6 reps`)).toBeAttached();
  }
  await expect(page.getByRole('status').filter({ hasText: en.Sync.saved })).toBeVisible();
  // The indicator says so as a write starts: both sets are committed to the device's store before going on.
  await expect.poll(async () => (await deviceSetSlots(page)).length).toBe(2);
  return new URL(page.url()).searchParams.get('session')!;
}

test('D90: start Strength A offline from Today, log two sets, and it syncs once back online', async ({
  page,
  context,
}) => {
  await offlineOnToday(page);
  const sessionId = await startAndLogTwoSets(page);

  // A reload offline keeps the workout on the device page, at the next open set (BR-6).
  await page.reload();
  await expect(page.getByRole('main').getByText('2 of 12 sets done')).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: 'Reps for Set 3' })).toHaveValue('6');

  // D89: back online, the outbox sends the start and both sets; the server's page then takes over.
  await context.setOffline(false);
  await expect(page).toHaveURL(`/train/${sessionId}`);
  await expect(page.getByRole('main').getByText('2 of 12 sets done')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('main').getByText('2 of 12 sets done')).toBeVisible();

  // One session, linked to Monday: Today offers to resume that same workout.
  await page.goto('/today');
  await page.getByRole('button', { name: en.Today.action.resume }).click();
  await expect(page).toHaveURL(`/train/${sessionId}`);
});

test('D90 / D104: Monday completed on another device first; the offline workout is kept, unlinked', async ({
  page,
  context,
  browser,
}) => {
  const { email, password } = await offlineOnToday(page);
  await startAndLogTwoSets(page);

  // Meanwhile, another device completes Monday's workout online.
  const other = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Paris' });
  await other.setExtraHTTPHeaders(testIpHeaders());
  const otherPage = await other.newPage();
  await setNow(otherPage, MONDAY);
  await otherPage.goto('/login');
  await logIn(otherPage, email, password);
  await otherPage.getByRole('button', { name: en.Today.action.start }).click();
  await expect(otherPage.getByRole('heading', { level: 2, name: 'Pull-up' })).toBeVisible();
  await logEverySet(otherPage, strengthA.exercises.length);
  await otherPage.getByRole('button', { name: en.Workout.summary.saveCompleted }).click();
  await expect(otherPage).toHaveURL('/today');
  await other.close();

  // Back online, the server keeps this workout without counting it for Monday, and says so (nothing is lost).
  await context.setOffline(false);
  await expect(page.getByText(en.Workout.sync.keptUnlinked)).toBeVisible();
  await expect(page).toHaveURL(/\/train\/device\?session=/);
  await expect(page.getByRole('status').getByText(en.Sync.synced, { exact: true })).toBeVisible();
});
