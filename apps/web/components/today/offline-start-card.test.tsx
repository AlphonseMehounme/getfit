// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { addDays, type LocalDate, localDateAt } from '@getfit/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, openOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import { openPage } from '@/lib/offline/navigate';
import { type StartKit, storeStartKits } from '@/lib/offline/start-kit';
import type { Send } from '@/lib/offline/sync-client';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { startKit } from '@/test/start-kit';
import { OfflineStartCard } from './offline-start-card';

vi.mock('@/lib/offline/navigate', () => ({ openPage: vi.fn(), replacePage: vi.fn() }));
const offline = vi.fn<Send>(async () => {
  throw new TypeError('Failed to fetch');
});

let user = 0;
afterEach(async () => {
  vi.mocked(openPage).mockReset();
  localStorage.clear();
  await deleteOfflineDb(`card-${user}`);
});

const today = () => localDateAt(new Date(), 'Europe/Paris');

async function renderCard(pageDate: LocalDate, overrides: Partial<StartKit> = {}) {
  const userId = `card-${++user}`;
  const db = openOfflineDb(userId);
  await storeStartKits(db, [
    startKit({ date: today(), title: 'Strength B — Lower and full body', ...overrides }),
    startKit({ programmeDayId: 'earlier', date: pageDate }),
  ]);
  db.close();
  const view = renderWithIntl(
    <SyncProvider userId={userId} send={offline}>
      <OfflineStartCard pageDate={pageDate} />
    </SyncProvider>,
  );
  await waitFor(() => expect(localStorage.getItem(DEVICE_USER_KEY)).toBe(userId));
  return view;
}

describe('OfflineStartCard (P4-05b, D90)', () => {
  it('on a Today kept from an earlier day, offers the session of the device’s date', async () => {
    const { container } = await renderCard(addDays(today(), -2));
    expect(
      await screen.findByRole('heading', { name: 'Today: Strength B — Lower and full body' }),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await waitFor(() =>
      expect(openPage).toHaveBeenCalledWith(expect.stringMatching(/^\/train\/device\?session=/)),
    );
    await expectNoAxeViolations(container);
  });

  it('shows nothing when the page is from today', async () => {
    await renderCard(today());
    // Give the store a moment to answer: still nothing.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('D32: says Resume for a workout already open, and opens it', async () => {
    await renderCard(addDays(today(), -1), { status: 'in_progress', workoutSessionId: 'open-1' });
    await userEvent.click(await screen.findByRole('button', { name: 'Resume workout' }));
    await waitFor(() => expect(openPage).toHaveBeenCalledWith('/train/open-1'));
  });

  it('says why when the device refuses the start', async () => {
    await renderCard(addDays(today(), -1), { status: 'partial', workoutSessionId: 'open-1' });
    await userEvent.click(await screen.findByRole('button', { name: 'Resume workout' }));
    expect(await screen.findByText('Reopening a saved workout needs a connection.')).toBeTruthy();
    expect(openPage).not.toHaveBeenCalled();
  });
});
