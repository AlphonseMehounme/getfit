import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { expectNoAxeViolations, formAlert, logIn } from './support/auth-flow';
import { startOnMonday } from './support/workout-flow';

// P4-10 · D88 / D93 / PRD §6.1 AC: deleting the account from Profile, after typing the phrase. The landing page
// confirms it, and the same email and password can't log in again. (The French phrase is covered by the component
// test; the sign-up helpers run in English.)
test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

test('PRD §6.1 AC: a deleted account can’t log in again', async ({ page }) => {
  const { email, password } = await startOnMonday(page);

  // Something to delete: a run.
  await page.goto('/train/run/new');
  await page.getByLabel('Distance (km)').fill('5');
  await page.getByLabel(en.Run.minutes).fill('30');
  await page.getByRole('button', { name: en.Run.save, exact: true }).click();
  await expect(page).toHaveURL(/\/train\/run\/[0-9a-f-]{36}$/);

  await page.goto('/profile');
  await page.getByRole('button', { name: en.Profile.delete.open }).click();
  const dialog = page.getByRole('dialog', { name: en.Profile.delete.title });
  await expect(dialog.getByText('delete my account', { exact: true })).toBeVisible();
  await expectNoAxeViolations(page);
  const confirm = dialog.getByRole('button', { name: en.Profile.delete.confirm });
  await expect(confirm).toBeDisabled();
  const field = dialog.getByLabel(en.Profile.delete.label);
  await field.fill('delete my');
  await expect(confirm).toBeDisabled();
  await field.fill('Delete my account');
  await confirm.click();

  // D93: signed out, on the landing page, with the confirmation.
  await expect(page).toHaveURL('/?account=deleted');
  await expect(page.getByText(en.Landing.deleted)).toBeVisible();
  await page.goto('/today');
  await expect(page).toHaveURL(/\/login/);

  // The same credentials no longer work.
  await logIn(page, email, password);
  await expect(formAlert(page, en.Auth.errors.invalidCredentials)).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('“Keep my account” closes the dialog and changes nothing', async ({ page }) => {
  await startOnMonday(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: en.Profile.delete.open }).click();
  const dialog = page.getByRole('dialog', { name: en.Profile.delete.title });
  await dialog.getByRole('button', { name: en.Profile.delete.cancel }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: 'Hello, Alex' })).toBeVisible();
});
