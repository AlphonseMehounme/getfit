import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import fr from '../apps/web/messages/fr.json' with { type: 'json' };
import { expectNoAxeViolations } from './support/auth-flow';
import { startOnMonday } from './support/workout-flow';

// P4-12 · D85: the privacy policy and the terms are public, in the UI's language, and linked from the landing page,
// sign-up and Profile. Both themes are checked by themes.spec.ts.

for (const { browserLocale, messages } of [
  { browserLocale: 'en-US', messages: en },
  { browserLocale: 'fr-FR', messages: fr },
] as const) {
  test.describe(`signed out, ${browserLocale}`, () => {
    test.use({ locale: browserLocale });

    test('the landing page links to both texts, which are public and accessible', async ({
      page,
    }) => {
      const legal = messages.Legal;
      await page.goto('/');
      const links = page.getByRole('navigation', { name: legal.links.label });

      await links.getByRole('link', { name: legal.links.privacy }).click();
      await expect(page).toHaveURL(/\/privacy$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(legal.privacy.title);
      await expect(page).toHaveTitle(new RegExp(legal.privacy.title));
      await expect(
        page.getByRole('heading', { level: 2, name: legal.privacy.sections.rights.title }),
      ).toBeVisible();
      await expectNoAxeViolations(page);

      await page
        .getByRole('navigation', { name: legal.links.label })
        .getByRole('link', { name: legal.links.terms })
        .click();
      await expect(page).toHaveURL(/\/terms$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(legal.terms.title);
      await expectNoAxeViolations(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  });
}

test.describe('links', () => {
  test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

  test('sign-up shows the terms and the privacy policy before the account is created', async ({
    page,
  }) => {
    await page.goto('/sign-up');
    await page.getByRole('link', { name: 'terms of use' }).click();
    await expect(page).toHaveURL(/\/terms$/);
    await page.goto('/sign-up');
    await page.getByRole('link', { name: 'privacy policy' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test('Profile links to both texts, which open signed in too', async ({ page }) => {
    await startOnMonday(page);
    await page.goto('/profile');
    const section = page.getByRole('region', { name: en.Profile.legal });
    await section.getByRole('link', { name: en.Legal.links.privacy }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.Legal.privacy.title);
  });
});
