import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { setNow, startOnMonday } from './support/workout-flow';

// P4-16 · D98 / PRD §12 / AGENTS §9: axe over every main screen, in light and dark, at 360 px (mobile project) and
// 1440 px (desktop project), with WCAG 2.0–2.2 A and AA rules plus best practices. Each page is loaded fresh in each
// theme, as a user arrives in theirs: switching the theme on a loaded page and measuring at once catches colours
// before the browser repaints (false contrast failures). Transitions are off too (reduced motion, honoured by the app).
// The manual VoiceOver and TalkBack pass is in docs/runbooks/accessibility-audit.md.

test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** The current page, reloaded in each theme: every violation, named by page and theme. */
async function axeBothThemes(page: Page, label: string): Promise<string[]> {
  const found: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    for (const v of violations) {
      const where = v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join(' | ');
      found.push(`${label} [${colorScheme}] ${v.id}: ${where}`);
    }
  }
  return found;
}

async function sweep(page: Page, paths: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    found.push(...(await axeBothThemes(page, path)));
  }
  return found;
}

test('signed out: landing, auth, legal and offline pages', async ({ page }) => {
  test.setTimeout(120_000);
  expect(
    await sweep(page, [
      '/',
      '/login',
      '/sign-up',
      '/reset-password',
      '/privacy',
      '/terms',
      '/offline',
    ]),
  ).toEqual([]);
});

test('signed in: Today, the programme, Train, the library, Progress and Profile with its settings', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await startOnMonday(page);
  await page.goto('/programme/week/1');
  const day = await page.locator('a[href^="/programme/day/"]').first().getAttribute('href');
  expect(
    await sweep(page, [
      '/today',
      '/programme',
      '/programme/week/1',
      '/programme/week/5',
      day!,
      '/train',
      '/train/run/new?date=2026-11-23',
      '/library',
      '/library/pull-up',
      '/progress',
      '/profile',
      '/update-password',
      ...[
        'profile',
        'goals',
        'experience',
        'equipment',
        'availability',
        'baselines',
        'preferences',
      ].map((section) => `/profile/edit/${section}`),
    ]),
  ).toEqual([]);
});

test('the workout screen, a run and the weekly review', async ({ page }) => {
  test.setTimeout(300_000);
  await startOnMonday(page);
  const found: string[] = [];

  await page.goto('/today');
  await page.getByRole('button', { name: en.Today.action.start }).click();
  await expect(page).toHaveURL(/\/train\/[0-9a-f-]{36}$/);
  found.push(...(await axeBothThemes(page, 'workout')));

  await page.goto('/train/run/new?date=2026-11-23');
  await page.getByLabel('Distance (km)').fill('5');
  await page.getByLabel(en.Run.minutes).fill('30');
  await page.getByRole('button', { name: en.Run.save, exact: true }).click();
  await expect(page).toHaveURL(/\/train\/run\/[0-9a-f-]{36}$/);
  const record = new URL(page.url()).pathname;
  found.push(...(await axeBothThemes(page, 'run record')));
  found.push(...(await sweep(page, [`${record}/edit`])));

  // D68: the review opens on Sunday at 18:00.
  await setNow(page, '2026-11-29T18:30:00+01:00');
  found.push(...(await sweep(page, ['/progress/review/2026-11-23'])));
  expect(found).toEqual([]);
});
