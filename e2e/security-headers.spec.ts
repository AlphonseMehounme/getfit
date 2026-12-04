import { type Page } from '@playwright/test';
import { expect, test } from './support/test';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { startOnMonday, strengthA } from './support/workout-flow';

// P4-14 · D99 / PRD §12: the security headers are on every kind of response, the session cookie is out of scripts'
// reach, and the Content Security Policy blocks nothing the app uses (the whole suite runs under it too).

test.use({ locale: 'en-US', timezoneId: 'Europe/Paris' });

const EXPECTED = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
} as const;

/**
 * Every CSP violation the browser reports on any page, from its own `securitypolicyviolation` event: it fires even
 * for a blocked attempt the page catches (e.g. Zod's eval probe), and reads the same in every browser.
 */
async function recordViolations(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = JSON.parse(sessionStorage.getItem('csp-violations') ?? '[]');
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI} on ${location.pathname}`);
      sessionStorage.setItem('csp-violations', JSON.stringify(seen));
    });
  });
  return () =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem('csp-violations') ?? '[]') as string[]);
}

test('every kind of response carries the security headers', async ({ request }) => {
  for (const path of [
    '/',
    '/login',
    '/privacy',
    '/api/export',
    '/serwist/sw.js',
    '/manifest.webmanifest',
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    const headers = response.headers();
    for (const [name, value] of Object.entries(EXPECTED))
      expect(headers[name], `${path} ${name}`).toBe(value);
    const csp = headers['content-security-policy'];
    expect(csp, path).toContain("default-src 'self'");
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(csp, path).toContain("object-src 'none'");
    expect(csp, path).not.toContain('unsafe-eval');
    expect(headers['permissions-policy'], path).toContain('screen-wake-lock=(self)');
  }
});

test('forms validate with no CSP violation (Zod runs without eval in the browser)', async ({
  page,
}) => {
  const violations = await recordViolations(page);
  await page.goto('/login');
  // Submitting empty runs the form's Zod schema in the browser.
  await page.getByRole('button', { name: en.Auth.login.submit }).click();
  await expect(page.getByText(en.Auth.errors.emailInvalid)).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('the session cookie is httpOnly, and the main screens load with no CSP violation', async ({
  page,
  context,
}) => {
  const violations = await recordViolations(page);
  await startOnMonday(page);
  const session = (await context.cookies()).filter((c) => c.name.startsWith('sb-'));
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) {
    expect(cookie.httpOnly, cookie.name).toBe(true);
    expect(cookie.sameSite, cookie.name).toBe('Lax');
  }
  // Scripts see none of them.
  expect(await page.evaluate(() => document.cookie)).not.toContain('sb-');

  for (const path of ['/today', '/programme', '/progress', '/library', '/profile']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.goto('/today');
  await page.getByRole('button', { name: en.Today.action.start }).click();
  await expect(page.getByRole('heading', { level: 1, name: strengthA.en.title })).toBeVisible();
  expect(await violations()).toEqual([]);
});
