// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { LandingCallToAction, LandingFaq } from './landing-faq';
import { LandingFeatures, LandingPrinciples } from './landing-features';
import { LandingHeader } from './landing-header';
import { LandingHero } from './landing-hero';
import { LandingHow } from './landing-how';
import { LandingProgramme } from './landing-programme';
import { programmePreview } from '@/lib/landing/programme-preview';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';

// The landing page's sections, in both languages: one h1, one h2 per section, the ways in, and no axe violation.

const CATALOGUES = { en, fr } as const;

function Page({ locale }: { locale: 'en' | 'fr' }) {
  const preview = programmePreview(locale);
  return (
    <>
      <LandingHeader release="beta" />
      <main>
        <LandingHero preview={preview} />
        <LandingHow />
        <LandingFeatures />
        <LandingProgramme preview={preview} />
        <LandingPrinciples />
        <LandingFaq />
        <LandingCallToAction />
      </main>
    </>
  );
}

describe.each(['en', 'fr'] as const)('the landing page in %s', (locale) => {
  const text = CATALOGUES[locale].Landing;

  it('has one h1 and one h2 per section, in order', () => {
    renderWithIntl(<Page locale={locale} />, locale);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
      text.hero.title,
    ]);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      text.how.title,
      text.features.title,
      text.programme.title,
      text.principles.title,
      text.faq.title,
      text.cta.title,
    ]);
  });

  it('links to sign-up and login, and labels the beta (D100)', () => {
    renderWithIntl(<Page locale={locale} />, locale);
    const signUps = screen.getAllByRole('link', { name: text.signUp });
    expect(signUps.length).toBeGreaterThanOrEqual(2);
    for (const link of signUps) expect(link.getAttribute('href')).toBe('/sign-up');
    for (const link of screen.getAllByRole('link', { name: text.login }))
      expect(link.getAttribute('href')).toBe('/login');
    const header = screen.getByRole('banner');
    expect(within(header).getByText(CATALOGUES[locale].Release.beta, { exact: true })).toBeTruthy();
  });

  it('previews week 1 from the content, with targets and the long-run ceiling (BR-15)', () => {
    renderWithIntl(<Page locale={locale} />, locale);
    const preview = screen.getByRole('figure', { name: text.preview.label });
    expect(within(preview).getAllByRole('listitem').length).toBeGreaterThan(7);
    expect(within(preview).getByText('3 × 6')).toBeTruthy();
    expect(
      within(preview).getByText(locale === 'en' ? 'Up to 11 km' : 'Jusqu’à 11 km'),
    ).toBeTruthy();
  });

  it('answers every question, with no placeholder left', () => {
    const { container } = renderWithIntl(<Page locale={locale} />, locale);
    for (const item of Object.values(text.faq.items)) {
      expect(screen.getByText(item.q)).toBeTruthy();
      expect(screen.getByText(item.a)).toBeTruthy();
    }
    expect(container.textContent).not.toMatch(/[{}]/);
  });

  it('has no axe violations', async () => {
    const { container } = renderWithIntl(<Page locale={locale} />, locale);
    await expectNoAxeViolations(container);
  });
});
