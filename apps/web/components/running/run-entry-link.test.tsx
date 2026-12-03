// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openPage } from '@/lib/offline/navigate';
import { renderWithIntl } from '@/test/render';
import { RunEntryLink } from './run-entry-link';

vi.mock('@/lib/offline/navigate', () => ({ openPage: vi.fn() }));
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(() => {
  setOnline(true);
  vi.mocked(openPage).mockReset();
});

describe('RunEntryLink (P4-06b, D87)', () => {
  it('online, it is the server’s run form, with the day', async () => {
    renderWithIntl(
      <RunEntryLink date="2026-11-29" className="x">
        Log run
      </RunEntryLink>,
    );
    const link = screen.getByRole('link', { name: 'Log run' });
    expect(link.getAttribute('href')).toBe('/train/run/new?date=2026-11-29');
    link.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(link);
    expect(openPage).not.toHaveBeenCalled();
  });

  it('offline, it opens the device run page as a full page load', async () => {
    setOnline(false);
    renderWithIntl(
      <>
        <RunEntryLink date="2026-11-29" className="x">
          Log run
        </RunEntryLink>
        <RunEntryLink className="x">Log a run</RunEntryLink>
      </>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Log run' }));
    await userEvent.click(screen.getByRole('link', { name: 'Log a run' }));
    expect(vi.mocked(openPage).mock.calls).toEqual([
      ['/train/run/device?date=2026-11-29'],
      ['/train/run/device'],
    ]);
  });
});
