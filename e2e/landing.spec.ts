import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import fr from '../apps/web/messages/fr.json' with { type: 'json' };

// D15 / ADR 0003: the language follows the browser and falls back to French.
const cases = [
  { browserLocale: 'fr-FR', lang: 'fr', messages: fr },
  { browserLocale: 'en-US', lang: 'en', messages: en },
  { browserLocale: 'de-DE', lang: 'fr', messages: fr },
] as const;

for (const { browserLocale, lang, messages } of cases) {
  test.describe(`browser language ${browserLocale}`, () => {
    test.use({ locale: browserLocale });

    test(`renders the landing page in ${lang}`, async ({ page }) => {
      await page.goto('/');

      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page).toHaveTitle(messages.Metadata.title);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages.Landing.hero.title);
      await expect(page.getByText(messages.Landing.hero.body)).toBeVisible();
    });
  });
}

test('has no horizontal scroll', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  test('"Create an account" is on the first screen and opens sign-up', async ({ page }) => {
    await page.goto('/');
    const signUp = page.getByRole('main').getByRole('link', { name: en.Landing.signUp }).first();
    await expect(signUp).toBeInViewport();
    await signUp.click();
    await expect(page).toHaveURL(/\/sign-up$/);
  });

  test('previews the programme’s week 1 and answers questions without JavaScript', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, locale: 'en-US' });
    const page = await context.newPage();
    await page.goto('/');
    const preview = page.getByRole('figure', { name: en.Landing.preview.label });
    await expect(preview.getByText('3 × 6')).toBeVisible();
    const answer = page.getByText(en.Landing.faq.items.equipment.a);
    await expect(answer).toBeHidden();
    await page.getByText(en.Landing.faq.items.equipment.q).click();
    await expect(answer).toBeVisible();
    await context.close();
  });
});
