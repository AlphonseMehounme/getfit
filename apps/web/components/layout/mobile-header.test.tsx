// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { MobileHeader } from './mobile-header';

describe('MobileHeader (D111)', () => {
  it('D111: Profile is an avatar button in the mobile header, hidden from md', async () => {
    const { container } = renderWithIntl(<MobileHeader release="beta" />);
    const profile = screen.getByRole('link', { name: 'Your profile' });
    expect(profile.getAttribute('href')).toBe('/profile');
    expect(screen.getByText('GetFit')).toBeTruthy();
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(container.querySelector('header')!.className).toContain('md:hidden');
    await expectNoAxeViolations(container);
  });

  it('is translated, with no label in the public release', () => {
    renderWithIntl(<MobileHeader release="public" />, 'fr');
    expect(screen.getByRole('link', { name: 'Votre profil' })).toBeTruthy();
    // D81 · D100: no label in the public release.
    expect(screen.queryByText('Bêta')).toBeNull();
  });
});
