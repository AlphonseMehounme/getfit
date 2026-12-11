import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import fr from '../apps/web/messages/fr.json' with { type: 'json' };
import { startOnMonday } from './support/workout-flow';

// P4-18 · D100: the beta shows a small "Beta" label (GETFIT_RELEASE unset means beta, D81): on the landing page, in
// the desktop sidebar, and in the mobile header on every signed-in page (D111). axe covers these pages in accessibility.spec.ts.

test('the landing page carries the label, in the UI language', async ({ page }) => {
  await page.goto('/');
  const title = page.getByRole('heading', { level: 1, name: en.Landing.title });
  await expect(title.locator('..').getByText(en.Release.beta, { exact: true })).toBeVisible();
});

test.describe('in French', () => {
  test.use({ locale: 'fr-FR' });

  test('the label reads "Bêta"', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(fr.Release.beta, { exact: true })).toBeVisible();
  });
});

test('signed in, the label is shown once: the sidebar on desktop, the header on mobile', async ({
  page,
}, testInfo) => {
  await startOnMonday(page);
  const labels = page.getByText(en.Release.beta, { exact: true });
  await expect(labels.filter({ visible: true })).toHaveCount(1);
  const nav = page.getByRole('navigation', { name: en.Nav.label });
  if (testInfo.project.name === 'desktop') {
    await expect(nav.getByText(en.Release.beta, { exact: true })).toBeVisible();
    await expect(nav.getByText(en.Release.product, { exact: true })).toBeVisible();
  } else {
    await expect(page.locator('header').getByText(en.Release.beta, { exact: true })).toBeVisible();
  }
});
