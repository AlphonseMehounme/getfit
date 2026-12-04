import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { expectNoAxeViolations } from './support/auth-flow';
import { startOnMonday } from './support/workout-flow';

// P4-13 · D82: a beta user sends feedback from Profile and sees it confirmed; the form is ready for another.

test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const F = en.Profile.feedback;

test('D82: feedback sent from Profile, then confirmed', async ({ page }) => {
  await startOnMonday(page);
  await page.goto('/profile');
  const section = page.getByRole('region', { name: F.title });
  await expect(section).toBeVisible();

  // Nothing typed: the message is required.
  await section.getByRole('button', { name: F.send }).click();
  await expect(section.getByText(F.errors.required)).toBeVisible();

  await section.getByLabel(F.message).fill('The rest timer is great');
  await section.getByLabel(F.screen).selectOption('workout');
  await section.getByRole('group', { name: F.rating }).getByText('5', { exact: true }).click();
  await expectNoAxeViolations(page);
  await section.getByRole('button', { name: F.send }).click();

  await expect(section.getByText(F.sent)).toBeVisible();
  await expect(section.getByLabel(F.message)).toHaveValue('');
  await expect(section.getByLabel(F.screen)).toHaveValue('');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
