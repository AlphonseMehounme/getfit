import { type Page } from '@playwright/test';
import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { expectNoAxeViolations } from './support/auth-flow';
import { startOnMonday } from './support/workout-flow';

// P4-12b · D105 / D107: the weight is asked only after the unticked consent box is ticked; Profile then shows the
// consent's date, and withdrawing it erases the weight and asks again next time.

test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const H = en.Profile.health;
const consentBox = (page: Page) => page.getByRole('checkbox', { name: en.HealthConsent.label });
const healthSection = (page: Page) => page.getByRole('region', { name: H.title });
/** A saved baseline on Profile, by its label. */
const baseline = (page: Page, label: string) =>
  page.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd');

test('D105 / D107: no weight without consent; consent, then withdrawal from Profile', async ({
  page,
}) => {
  await startOnMonday(page);

  await page.goto('/profile');
  await expect(healthSection(page)).toContainText(H.notGiven);
  await expect(healthSection(page).getByRole('button')).toHaveCount(0);

  // Without consent: no weight field; the other baselines save.
  await page.goto('/profile/edit/baselines');
  await expect(consentBox(page)).not.toBeChecked();
  await expect(page.getByLabel('Weight (kg)')).toHaveCount(0);
  await expectNoAxeViolations(page);
  await page.getByLabel(en.Onboarding.baselines.maxPullUps).fill('10');
  await page.getByRole('button', { name: en.Onboarding.save, exact: true }).click();
  await expect(page).toHaveURL('/profile?saved=baselines');
  await expect(healthSection(page)).toContainText(H.notGiven);

  // The box ticked: the weight is asked and saved, and Profile dates the consent.
  await page.goto('/profile/edit/baselines');
  await consentBox(page).check();
  await page.getByLabel('Weight (kg)').fill('55');
  await page.getByRole('button', { name: en.Onboarding.save, exact: true }).click();
  await expect(page).toHaveURL('/profile?saved=baselines');
  await expect(baseline(page, 'Weight (kg)')).toHaveText('55');
  await expect(healthSection(page)).toContainText('Consent given on');

  // Withdrawn after a confirmation: the weight is gone, the pull-ups stay, and the box is asked again.
  await healthSection(page).getByRole('button', { name: H.withdraw }).click();
  const dialog = page.getByRole('dialog', { name: H.dialogTitle });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: H.confirm }).click();
  await expect(healthSection(page)).toContainText(H.withdrawn);
  await page.reload();
  await expect(healthSection(page)).toContainText(H.notGiven);
  await expect(baseline(page, 'Weight (kg)')).toHaveText('—');
  await expect(baseline(page, en.Onboarding.baselines.maxPullUps)).toHaveText('10');
  await page.goto('/profile/edit/baselines');
  await expect(consentBox(page)).not.toBeChecked();
});
