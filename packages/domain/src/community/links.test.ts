import { describe, expect, it } from 'vitest';
import { containsLink } from './links';

describe('containsLink (D116)', () => {
  it.each([
    'see https://example.com',
    'HTTP://shop.test/a',
    'go to www.getfit.test',
    'mon site: coach-paris.fr',
    'shop.example.com/offer',
    'write me at name.surname@mail.com',
  ])('D116: finds a link in %j', (text) => {
    expect(containsLink(text)).toBe(true);
  });

  it.each([
    'Hi! Ran 7.5 km today',
    'Pace 7:20 /km, 1.2 pull-ups?',
    'Salut, ça va ?',
    '',
    'v2.0 done',
  ])('D116: plain text %j is not a link', (text) => {
    expect(containsLink(text)).toBe(false);
  });
});
