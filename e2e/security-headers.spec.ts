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

/** CSP violations the browser reports, page by page. */
function cspViolations(page: Page) {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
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

test('the session cookie is httpOnly, and the main screens load with no CSP violation', async ({
  page,
  context,
}) => {
  const violations = cspViolations(page);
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
  expect(violations).toEqual([]);
});
