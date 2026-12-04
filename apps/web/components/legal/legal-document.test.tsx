// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { LEGAL } from '@/lib/legal/legal';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { type LegalDoc, LegalDocument, LegalLinks } from './legal-document';

// P4-12 · D85: the privacy policy and the terms, laid out from the catalogues with AL's details.

const DOCS = ['privacy', 'terms'] as const satisfies readonly LegalDoc[];
const CATALOGUES = { en, fr } as const;

describe('the legal catalogues', () => {
  it.each(['en', 'fr'] as const)(
    '%s: every section has a title and only paragraphs or a list',
    (locale) => {
      for (const doc of DOCS) {
        for (const section of Object.values(CATALOGUES[locale].Legal[doc].sections)) {
          const keys = Object.keys(section);
          expect(keys).toContain('title');
          expect(keys.filter((k) => k !== 'title' && k !== 'items' && !/^p\d$/.test(k))).toEqual(
            [],
          );
        }
      }
    },
  );
});

describe('LegalDocument (D85)', () => {
  it.each(DOCS.flatMap((doc) => (['en', 'fr'] as const).map((locale) => [doc, locale] as const)))(
    '%s in %s: every section, with the details filled in',
    async (doc, locale) => {
      const { container } = renderWithIntl(<LegalDocument doc={doc} />, locale);
      const text = CATALOGUES[locale].Legal[doc];

      expect(screen.getByRole('heading', { level: 1, name: text.title })).toBeTruthy();
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
        Object.values(text.sections).map((s) => s.title),
      );
      // No placeholder or tag left unfilled.
      expect(container.textContent).not.toMatch(/[{}<>]/);
      expect(container.textContent).toContain(String(LEGAL.minimumAge));
      expect(container.textContent).toContain(LEGAL.controller.name);
      for (const mail of container.querySelectorAll('a[href^="mailto:"]')) {
        expect(mail.getAttribute('href')).toBe(`mailto:${LEGAL.controller.email}`);
        expect(mail.textContent).toBe(LEGAL.controller.email);
      }
      await expectNoAxeViolations(container);
    },
  );

  it('dates the text in the reader’s language', () => {
    const { unmount } = renderWithIntl(<LegalDocument doc="privacy" />, 'en');
    expect(screen.getByText('Last updated: December 4, 2026')).toBeTruthy();
    unmount();
    renderWithIntl(<LegalDocument doc="privacy" />, 'fr');
    expect(screen.getByText('Dernière mise à jour : 4 décembre 2026')).toBeTruthy();
  });

  it('the privacy policy names the controller and links to the CNIL; the terms name the host', () => {
    const { unmount } = renderWithIntl(<LegalDocument doc="privacy" />);
    expect(screen.getAllByRole('link', { name: LEGAL.controller.email }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'CNIL' }).getAttribute('href')).toBe(
      'https://www.cnil.fr/fr/plaintes',
    );
    unmount();
    renderWithIntl(<LegalDocument doc="terms" />);
    expect(screen.getByText(new RegExp(LEGAL.host.address))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'privacy policy' }).getAttribute('href')).toBe(
      '/privacy',
    );
  });
});

describe('LegalLinks', () => {
  it('links to both texts, in a labelled navigation', async () => {
    const { container } = renderWithIntl(<LegalLinks />, 'fr');
    const nav = screen.getByRole('navigation', { name: 'Informations légales' });
    expect(
      within(nav).getByRole('link', { name: 'Politique de confidentialité' }).getAttribute('href'),
    ).toBe('/privacy');
    expect(
      within(nav).getByRole('link', { name: 'Conditions d’utilisation' }).getAttribute('href'),
    ).toBe('/terms');
    await expectNoAxeViolations(container);
  });
});
