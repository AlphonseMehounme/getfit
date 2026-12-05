// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { BetaBadge, SidebarBrand } from './beta-badge';

describe('BetaBadge (D100)', () => {
  it('shows "Beta" in the beta release, neutral (not a status colour)', async () => {
    const { container } = renderWithIntl(<BetaBadge release="beta" className="md:hidden" />);
    const badge = screen.getByText('Beta');
    expect(badge.className).toContain('text-muted');
    expect(badge.className).toContain('md:hidden');
    expect(badge.className).not.toMatch(/success|warning|danger/);
    await expectNoAxeViolations(container);
  });

  it('D81: shows nothing in the public release', () => {
    const { container } = renderWithIntl(<BetaBadge release="public" />);
    expect(container.innerHTML).toBe('');
  });

  it('is translated', () => {
    renderWithIntl(<BetaBadge release="beta" />, 'fr');
    expect(screen.getByText('Bêta')).toBeTruthy();
  });
});

describe('SidebarBrand (D100)', () => {
  it('names the product, with the label only in the beta', () => {
    const beta = renderWithIntl(<SidebarBrand release="beta" />);
    expect(beta.container.textContent).toMatch(/^GetFitBeta$/);
    beta.unmount();
    const launch = renderWithIntl(<SidebarBrand release="public" />);
    expect(launch.container.textContent).toMatch(/^GetFit$/);
  });
});
