import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { Browser, Page } from '@playwright/test';
import { expect, test, testIpHeaders } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { readLocalSupabase } from '../tests/support/local-supabase';
import {
  expectNoAxeViolations,
  newEmail,
  newPassword,
  signUpAndConfirm,
} from './support/auth-flow';

// Community phase 1 (D111–D122): two members join, one finds the other and says hi, the other replies. The database
// checks the 24-hour wait (D115) against its own clock, so these tests use the real clock and age the account that
// says hi in the database, as the DB tests do.

const { dbUrl } = readLocalSupabase();
const ADULT_BIRTH_YEAR = String(new Date().getUTCFullYear() - 30);
const c = en.Community;

async function ageAccount(email: string) {
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    await db.query(
      `update public.profiles set created_at = now() - interval '2 days'
       where id = (select id from auth.users where email = $1)`,
      [email],
    );
  } finally {
    await db.end();
  }
}

/** A new account, onboarded, that has joined Community as an adult, listed (D113). */
async function newMember(browser: Browser, displayName: string) {
  const context = await browser.newContext({ extraHTTPHeaders: testIpHeaders() });
  const page = await context.newPage();
  const email = newEmail();
  await signUpAndConfirm(page, email, newPassword());
  await page.goto('/community');
  await expect(page.getByRole('heading', { level: 1, name: c.join.title })).toBeVisible();
  await expect(page.getByText(c.join.noticeTitle)).toBeVisible();
  await page.getByLabel(c.profile.displayName).fill(displayName);
  await page.getByLabel(c.profile.birthYear).fill(ADULT_BIRTH_YEAR);
  // D113: an adult is listed by default.
  await expect(page.getByLabel(c.profile.listed)).toBeChecked();
  await page.getByRole('button', { name: c.join.submit }).click();
  await expect(page.getByRole('heading', { name: c.directory.heading, exact: true })).toBeVisible();
  return { page, email, close: () => context.close() };
}

const search = async (page: Page, name: string) => {
  await page.getByLabel(c.directory.search).fill(name);
  await page.getByRole('button', { name: c.directory.searchButton }).click();
};

test('D111–D116: members join, find each other, say hi and reply', async ({ browser }) => {
  // Two sign-ups and a 10-second refresh.
  test.setTimeout(90_000);
  const suffix = randomUUID().slice(0, 6);
  const alex = await newMember(browser, `Alex ${suffix}`);
  const sam = await newMember(browser, `Sam ${suffix}`);
  await ageAccount(sam.email);

  // D114: Sam finds Alex by name; the directory is axe clean.
  await search(sam.page, `Alex ${suffix}`);
  await expect(sam.page).toHaveURL(/[?&]q=/);
  const alexCard = sam.page.getByRole('link', { name: new RegExp(`Alex ${suffix}`) });
  await expect(alexCard).toBeVisible();
  await expect(sam.page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoAxeViolations(sam.page);
  await alexCard.click();
  await expect(sam.page.getByRole('heading', { level: 1, name: `Alex ${suffix}` })).toBeVisible();

  // D115: "Say hi" sends a first message, "Hi!" pre-filled, and opens the chat.
  await expect(sam.page.getByLabel(c.member.sayHiLabel)).toHaveValue(c.member.sayHiDefault);
  await sam.page.getByRole('button', { name: c.member.sayHi }).click();
  await expect(sam.page).toHaveURL(/\/community\/messages\/[0-9a-f-]{36}$/);
  await expect(sam.page.getByText(c.member.sayHiDefault, { exact: true })).toBeVisible();

  // D115 · D116: Alex sees the new chat as unread, opens it and replies.
  await alex.page.goto('/community/messages');
  const chat = alex.page.getByRole('link', {
    name: c.messages.chatWith.replace('{name}', `Sam ${suffix}`),
  });
  await expect(chat).toContainText(c.messages.unread);
  await chat.click();
  await expect(
    alex.page.getByText(c.chat.requestTitle.replace('{name}', `Sam ${suffix}`)),
  ).toBeVisible();
  await expectNoAxeViolations(alex.page);
  await alex.page.getByRole('textbox', { name: c.chat.message }).fill('Hello Sam, welcome!');
  await alex.page.getByRole('button', { name: c.chat.send }).click();
  await expect(alex.page.getByText('Hello Sam, welcome!')).toBeVisible();

  // D121: Sam's open chat picks the reply up by itself (10 s refresh), and Alex's message is marked seen there.
  await expect(sam.page.getByText('Hello Sam, welcome!')).toBeVisible({ timeout: 15_000 });

  await alex.close();
  await sam.close();
});

test('D111: Community is in the bar; Profile is the header avatar on mobile', async ({
  browser,
}, testInfo) => {
  test.setTimeout(60_000);
  const member = await newMember(browser, `Kim ${randomUUID().slice(0, 6)}`);
  const nav = member.page.getByRole('navigation', { name: en.Nav.label });
  await expect(nav.getByRole('link', { name: en.Nav.community })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const profile =
    testInfo.project.name === 'desktop'
      ? nav.getByRole('link', { name: en.Nav.profile })
      : member.page.getByRole('link', { name: en.Nav.profileButton });
  await profile.click();
  await expect(member.page).toHaveURL('/profile');
  await member.close();
});
