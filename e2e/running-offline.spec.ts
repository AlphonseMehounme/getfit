import { type Page } from '@playwright/test';
import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { expectNoAxeViolations } from './support/auth-flow';
import { devicePageReady, interactive, storedCount, workerReady } from './support/offline';
import { setNow, startOnMonday } from './support/workout-flow';

// P4-06a · D87 / D89 / BR-6: the run form, edit and delete through the device's outbox. The form is opened online,
// the connection drops, and the write is kept on the device; back online it syncs once, as of the device's time
// (D102). P4-06b: a run logged from a device already offline, on the device run page, from Today's run kit. Week 1 starts on Monday 23 Nov 2026 (Paris); Sunday 29 Nov is the long run.
test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const SUNDAY = '2026-11-29T10:00:00+01:00';
const LINK_QUESTION = 'Count this run as Long run on Sunday, November 29?';

async function typeRun(page: Page, distance: string, h: string, m: string, s: string) {
  await page.getByLabel('Distance (km)').fill(distance);
  await page.getByLabel(en.Run.hours).fill(h);
  await page.getByLabel(en.Run.minutes).fill(m);
  await page.getByLabel(en.Run.seconds).fill(s);
}
const saveRun = (page: Page) =>
  page.getByRole('button', { name: en.Run.save, exact: true }).click();
const indicator = (page: Page, text: string) =>
  page.getByRole('status').getByText(text, { exact: true });
const recentItems = (page: Page) =>
  page.getByRole('region', { name: en.Today.recent.title }).getByRole('listitem');

/** Logs the reference run offline from a form opened online, linked to Sunday; syncs it; returns the run's ID. */
async function logRunOffline(page: Page) {
  await startOnMonday(page);
  await setNow(page, SUNDAY);
  await page.goto('/train/run/new?date=2026-11-29');
  // D33: the week was checked while online.
  const question = page.getByRole('group', { name: LINK_QUESTION });
  await expect(question).toBeVisible();
  await page.context().setOffline(true);
  await typeRun(page, '10.84', '1', '19', '30');
  await question.getByText(en.Run.link.yes).click();
  await saveRun(page);

  // BR-6: kept on the device, with its pace (D2), and the form's page stays (the run's page isn't on the server yet).
  await expect(page.getByText(en.Run.offline.savedOnDevice)).toBeVisible();
  await expect(page.getByText('7:20 /km')).toBeVisible();
  await expect(page.getByText('8.2 km/h')).toBeVisible();
  await expect(indicator(page, en.Sync.saved)).toBeVisible();

  await page.context().setOffline(false);
  await expect(indicator(page, en.Sync.synced)).toBeVisible();

  // Synced once, linked: Sunday is done, and Today lists exactly one activity, this run.
  await page.goto('/today');
  await expect(page.getByText('Status: Done')).toBeVisible();
  await expect(recentItems(page)).toHaveCount(1);
  const href = await recentItems(page).getByRole('link').first().getAttribute('href');
  return href!.split('/').at(-1)!;
}

test('D89: a run logged with no connection is kept on the device, then syncs once, linked', async ({
  page,
}) => {
  const runId = await logRunOffline(page);
  await page.goto(`/train/run/${runId}`);
  await expect(page.getByText('Counts as Long run on Sunday, November 29')).toBeVisible();
  await expect(page.getByText('10.84 km', { exact: true })).toBeVisible();
});

test('D89 / D91: a run edited offline syncs as an edit of the same run, not a new one', async ({
  page,
  context,
}) => {
  const runId = await logRunOffline(page);
  await page.goto(`/train/run/${runId}/edit`);
  await expect(page.getByText('Counts as Long run on Sunday, November 29')).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel('Distance (km)').fill('11');
  await saveRun(page);
  await expect(page.getByText(en.Run.offline.savedOnDevice)).toBeVisible();

  await context.setOffline(false);
  await expect(indicator(page, en.Sync.synced)).toBeVisible();
  await page.goto(`/train/run/${runId}`);
  await expect(page.getByText('11 km', { exact: true })).toBeVisible();
  // D60: same day, so the link is kept.
  await expect(page.getByText('Counts as Long run on Sunday, November 29')).toBeVisible();
  await page.goto('/today');
  await expect(recentItems(page)).toHaveCount(1);
});

test('D89: a run deleted offline is deleted once back online, and Sunday is open again', async ({
  page,
  context,
}) => {
  const runId = await logRunOffline(page);
  await page.goto(`/train/run/${runId}`);
  await context.setOffline(true);
  await page.getByRole('button', { name: en.Run.record.delete }).click();
  await page
    .getByRole('dialog', { name: en.Run.delete.title })
    .getByRole('button', { name: en.Run.delete.confirm })
    .click();
  await expect(page.getByText(en.Run.offline.deletedOnDevice)).toBeVisible();

  await context.setOffline(false);
  await expect(indicator(page, en.Sync.synced)).toBeVisible();
  await page.goto('/today');
  await expect(page.getByRole('link', { name: en.Today.action.logRun })).toBeVisible();
  await expect(recentItems(page)).toHaveCount(0);
});

test('D33: offline, a new date can’t be checked, so the form says the run is saved on its own', async ({
  page,
  context,
}) => {
  await startOnMonday(page);
  await setNow(page, SUNDAY);
  await page.goto('/train/run/new?date=2026-11-29');
  await expect(page.getByRole('group', { name: LINK_QUESTION })).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel(en.Run.date).fill('2026-11-28');
  await expect(page.getByText(en.Run.offline.linkUnavailable)).toBeVisible();
  await expect(page.getByRole('button', { name: en.Run.save, exact: true })).toBeEnabled();
});

test('P4-06b: offline from the start, Log run opens the device page, and the run syncs once, linked', async ({
  page,
  context,
}) => {
  await startOnMonday(page);
  await setNow(page, SUNDAY);
  await page.goto('/today');
  await workerReady(page);
  await page.reload();
  // Today kept the run kit and readied the device run page.
  await expect.poll(() => storedCount(page, 'runKit')).toBe(1);
  await expect.poll(() => devicePageReady(page, '/train/run/device')).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Hello, Alex' })).toBeVisible();
  // The link chooses the device page once the cached Today is interactive (a tap before that is a plain link).
  const logRun = page.getByRole('link', { name: en.Today.action.logRun });
  await interactive(logRun);
  await logRun.click();
  await expect(page).toHaveURL('/train/run/device?date=2026-11-29');

  // D33: the kit asks the question the server would.
  const question = page.getByRole('group', { name: LINK_QUESTION });
  await expect(question).toBeVisible();
  // P4-16 · D98: the device run page is axe clean too.
  await expectNoAxeViolations(page);
  await typeRun(page, '10.84', '1', '19', '30');
  await question.getByText(en.Run.link.yes).click();
  await saveRun(page);
  await expect(page.getByText(en.Run.offline.savedOnDevice)).toBeVisible();
  await expect(page.getByText('7:20 /km')).toBeVisible();
  await expect(indicator(page, en.Sync.saved)).toBeVisible();

  await context.setOffline(false);
  await expect(indicator(page, en.Sync.synced)).toBeVisible();
  await page.goto('/today');
  await expect(page.getByText('Status: Done')).toBeVisible();
  await expect(recentItems(page)).toHaveCount(1);
});
