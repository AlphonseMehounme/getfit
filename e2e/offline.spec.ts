import { type Page } from '@playwright/test';
import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import {
  backOnline,
  devicePageReady,
  interactive,
  storedCount,
  workerReady,
} from './support/offline';
import { logEverySet, startOnMonday, strengthA } from './support/workout-flow';

// P4-07 · the Phase 4 exit (PRD §14, §6.5 AC): "a workout can be fully logged in airplane mode and syncs once without
// duplicates". In airplane mode: open Today, start Strength A, log every set, finish, and log a run. Back online, the
// outbox sends it all once (D89, D102): the server holds one workout with its 12 sets and one run, and the indicator
// goes from "Saved on this device" to "Synced". Week 1 starts on Monday 23 Nov 2026 (Paris).
test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const indicator = (page: Page, text: string) =>
  page.getByRole('status').getByText(text, { exact: true });
const recentItems = (page: Page) =>
  page.getByRole('region', { name: en.Today.recent.title }).getByRole('listitem');
/** Strength A's prescribed sets: 3 + 3 + 2 + 2 + 2. */
const SETS = strengthA.exercises.reduce((total, e) => total + e.sets, 0);

/** Online once on Monday: Today keeps its kits and readies the device pages; Train is visited, so it's kept too. */
async function readyThenOffline(page: Page) {
  await startOnMonday(page);
  await workerReady(page);
  await page.goto('/train');
  await page.goto('/today');
  await expect.poll(() => storedCount(page, 'startKits')).toBe(3);
  await expect.poll(() => storedCount(page, 'runKit')).toBe(1);
  await expect.poll(() => devicePageReady(page, '/train/device')).toBe(true);
  await expect.poll(() => devicePageReady(page, '/train/run/device')).toBe(true);
  await page.context().setOffline(true);
}

test('Phase 4 exit: a workout and a run logged in airplane mode sync once, without duplicates', async ({
  page,
}) => {
  test.setTimeout(180_000);
  expect(SETS).toBe(12);
  await readyThenOffline(page);

  // Airplane mode: Today comes from the device's copy.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Hello, Alex' })).toBeVisible();

  // Start Strength A, log every set, finish (D90, D89). The cached Today hydrates after it shows.
  const start = page.getByRole('button', { name: en.Today.action.start });
  await interactive(start);
  await start.click();
  await expect(page).toHaveURL(/\/train\/device\?session=[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: strengthA.en.title })).toBeVisible();
  await logEverySet(page, strengthA.exercises.length);
  await expect(page.getByText(`${SETS} of ${SETS} sets logged`)).toBeVisible();
  await page.getByRole('button', { name: en.Workout.summary.saveCompleted }).click();
  // The saved screen replaces the workout screen: it says the workout waits on this device.
  await expect(page.getByText(en.Workout.sync.savedOnDevice)).toBeVisible();

  // Log a run: Train from the device's copy, then the device run page (P4-06b).
  await page.goto('/train');
  const logRun = page.getByRole('link', { name: en.Train.logRun }).first();
  await interactive(logRun);
  await logRun.click();
  await expect(page).toHaveURL('/train/run/device');
  await page.getByLabel('Distance (km)').fill('5');
  await page.getByLabel(en.Run.minutes).fill('30');
  await page.getByRole('button', { name: en.Run.save, exact: true }).click();
  await expect(page.getByText(en.Run.offline.savedOnDevice)).toBeVisible();
  // The indicator: the workout and the run wait on this device.
  await expect(indicator(page, en.Sync.saved)).toBeVisible();

  // Back online: the outbox sends everything, in order, once.
  await backOnline(page);
  await expect(indicator(page, en.Sync.synced)).toBeVisible();

  // The server holds one workout, done, with its 12 sets, and one run; Monday is done.
  await page.goto('/today');
  await expect(recentItems(page)).toHaveCount(2);
  const workout = recentItems(page).filter({ hasText: strengthA.en.title });
  await expect(workout).toHaveCount(1);
  await expect(workout).toContainText('Done');
  await expect(workout).toContainText(`${SETS} sets`);
  await expect(recentItems(page).filter({ hasText: '5 km' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: en.Today.action.start })).toHaveCount(0);

  // A reload sends nothing again: still one workout and one run.
  await page.reload();
  await expect(
    indicator(page, en.Sync.synced).or(page.getByRole('heading', { level: 1 })),
  ).toBeVisible();
  await expect(recentItems(page)).toHaveCount(2);
});
