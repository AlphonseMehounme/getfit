import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { expectNoAxeViolations } from './support/auth-flow';
import { workerReady } from './support/offline';
import { setNow, startOnMonday } from './support/workout-flow';

// P4-09 · D92 / PRD §6.1: "Download my data" in Profile. The ZIP holds export.json (every user table, in database
// units) and a CSV per table, dated in the user's zone. Week 1 starts on Monday 23 Nov 2026 (Paris).
test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const SUNDAY = '2026-11-29T10:00:00+01:00';

test('D92: Profile downloads a ZIP of the user’s data, with the run they logged', async ({
  page,
}) => {
  await startOnMonday(page);
  await setNow(page, SUNDAY);

  // The reference run (D2), saved online from the form.
  await page.goto('/train/run/new?date=2026-11-29');
  await page.getByLabel('Distance (km)').fill('10.84');
  await page.getByLabel(en.Run.hours).fill('1');
  await page.getByLabel(en.Run.minutes).fill('19');
  await page.getByLabel(en.Run.seconds).fill('30');
  await page
    .getByRole('group', { name: 'Count this run as Long run on Sunday, November 29?' })
    .getByText(en.Run.link.no)
    .click();
  await page.getByRole('button', { name: en.Run.save, exact: true }).click();
  await expect(page).toHaveURL(/\/train\/run\/[0-9a-f-]{36}$/);

  await page.goto('/profile');
  await workerReady(page);
  const section = page.getByRole('region', { name: en.Profile.data.title });
  await expect(section).toBeVisible();
  await expectNoAxeViolations(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    section.getByRole('button', { name: en.Profile.data.action }).click(),
  ]);
  await expect(section.getByText(en.Profile.data.doneTitle)).toBeVisible();
  expect(download.suggestedFilename()).toBe('getfit-export-2026-11-29.zip');

  const files = unzipSync(new Uint8Array(await readFile((await download.path())!)));
  expect(Object.keys(files)).toContain('running_sessions.csv');
  const { tables } = JSON.parse(strFromU8(files['export.json']!)) as {
    tables: Record<string, Record<string, unknown>[]>;
  };
  // In database units (AGENTS §6): metres and seconds, nothing derived.
  expect(tables.running_sessions).toEqual([
    expect.objectContaining({ distance_m: 10_840, duration_s: 4770, local_date: '2026-11-29' }),
  ]);
  expect(tables.running_sessions![0]).not.toHaveProperty('pace');
  expect(tables.profiles).toEqual([expect.objectContaining({ first_name: 'Alex' })]);
  expect(strFromU8(files['running_sessions.csv']!)).toContain('10840,4770');

  // Personal data: the service worker never keeps the export in a cache.
  expect(
    await page.evaluate(
      async () => (await caches.match('/api/export', { ignoreSearch: true })) ?? null,
    ),
  ).toBeNull();
});
