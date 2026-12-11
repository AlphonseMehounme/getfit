// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { MainNav } from './main-nav';

vi.mock('next/navigation', () => ({ usePathname: () => '/today' }));

describe('MainNav', () => {
  it('AGENTS §9: lists only the screens that exist, with Today current', () => {
    renderWithIntl(<MainNav />);
    const links = screen.getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Today', '/today'],
      ['Programme', '/programme'],
      ['Train', '/train'],
      // PRD §9: Progress, between Train and Profile.
      ['Progress', '/progress'],
      // D111: Community in the bar; Profile in the desktop sidebar only (the mobile header has its button).
      ['Community', '/community'],
      ['Library', '/library'],
      ['Profile', '/profile'],
    ]);
    const desktopOnly = (name: string) =>
      screen.getByRole('link', { name }).closest('li')!.className.includes('hidden md:block');
    expect(desktopOnly('Community')).toBe(false);
    expect(desktopOnly('Profile')).toBe(true);
    expect(desktopOnly('Library')).toBe(true);
    expect(links[0]!.getAttribute('aria-current')).toBe('page');
  });
});
