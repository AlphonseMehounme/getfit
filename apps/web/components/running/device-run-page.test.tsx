// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, OfflineDb, openOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import type { RunWrite } from '@/lib/offline/run-actions';
import { storeRunKit } from '@/lib/offline/run-kit';
import type { Send } from '@/lib/offline/sync-client';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { runKit } from '@/test/run-kit';
import enMessages from '../../messages/en.json';
import { DeviceRunPage } from './device-run-page';
import type { RunFormActions } from './run-form';

// P4-06b · D87: the run form on the device run page, from the run kit Today kept, with the real outbox.

let search = new URLSearchParams();
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => search,
}));
let send: Send = async () => {
  throw new TypeError('Failed to fetch');
};
vi.mock('@/lib/offline/send', () => ({ sendToServer: (request: never) => send(request) }));

let user = 0;
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
const save = vi.fn<RunWrite>(async () => ({ ok: true }));
const linkOption = vi.fn<RunFormActions['linkOption']>(async () => {
  throw new TypeError('Failed to fetch');
});

beforeEach(() => {
  // The device's clock: Sunday 29 Nov 2026, 10:00 in Paris.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-29T09:00:00Z') });
  setOnline(false);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  save.mockClear();
  linkOption.mockClear();
  push.mockReset();
  search = new URLSearchParams();
  localStorage.clear();
  setOnline(true);
  await deleteOfflineDb(`device-run-${user}`);
});

/** A user whose Today kept the run kit on this device. */
async function withKit(kit = runKit()) {
  const userId = `device-run-${++user}`;
  localStorage.setItem(DEVICE_USER_KEY, userId);
  const db = openOfflineDb(userId);
  await storeRunKit(db, kit);
  db.close();
  return userId;
}

const render = () => renderWithIntl(<DeviceRunPage save={save} linkOption={linkOption} />);

async function typeReference() {
  await userEvent.type(screen.getByLabelText('Distance (km)'), '10.84');
  await userEvent.type(screen.getByLabelText('Hours'), '1');
  await userEvent.type(screen.getByLabelText('Minutes'), '19');
  await userEvent.type(screen.getByLabelText('Seconds'), '30');
}

describe('DeviceRunPage (P4-06b)', () => {
  it('offline: today in the kit’s zone, the kit’s question, and the run kept in the outbox, linked', async () => {
    const userId = await withKit();
    const { container } = render();
    const question = await screen.findByRole('group', {
      name: 'Count this run as Long run on Sunday, November 29?',
    });
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-11-29');
    expect((screen.getByLabelText('Start time') as HTMLInputElement).value).toBe('10:00');
    await expectNoAxeViolations(container);
    await typeReference();
    await userEvent.click(within(question).getByText('Yes, count it'));
    await userEvent.click(screen.getByRole('button', { name: 'Save run' }));
    expect(
      await screen.findByText('Saved on this device. It will sync as soon as you’re back online.'),
    ).toBeTruthy();
    expect(screen.getByText('7:20 /km')).toBeTruthy();
    expect(linkOption).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    const db = openOfflineDb(userId);
    const entries = await db.outbox.toArray();
    db.close();
    expect(entries).toEqual([
      expect.objectContaining({
        kind: 'run.upsert',
        payload: expect.objectContaining({ startedAt: '2026-11-29T10:00', link: 'link' }),
      }),
    ]);
  });

  it('?date= pre-fills the day: Saturday asks to move the long run there', async () => {
    await withKit();
    search = new URLSearchParams({ date: '2026-11-28' });
    render();
    expect(
      await screen.findByRole('group', {
        name: 'Move Long run to Saturday, November 28 and count this run?',
      }),
    ).toBeTruthy();
  });

  it('a day outside the kit, or a malformed ?date=, is saved on its own or ignored', async () => {
    await withKit();
    search = new URLSearchParams({ date: 'soon' });
    render();
    await screen.findByRole('group', { name: /Count this run as Long run/ });
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-11-29');
    const date = screen.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-11-20');
    expect(
      await screen.findByText(/Your week can’t be checked right now \(you may be offline\)/),
    ).toBeTruthy();
  });

  it('online, the server’s question is asked first, and the kit answers when it fails', async () => {
    setOnline(true);
    send = async (request) => ({
      results: request.writes.map((w) => ({ id: w.id, status: 'applied' })),
    });
    await withKit();
    linkOption.mockResolvedValueOnce({ kind: 'none', reason: 'already_fulfilled', longRun: null });
    render();
    expect(
      await screen.findByText(/is already done this week, so this run is saved on its own/),
    ).toBeTruthy();
    const date = screen.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-11-28');
    expect(
      await screen.findByRole('group', {
        name: 'Move Long run to Saturday, November 28 and count this run?',
      }),
    ).toBeTruthy();
    expect(linkOption).toHaveBeenCalledTimes(2);
  });

  it('with no kit, no user or no store, it says Today must be opened online first', async () => {
    const userId = `device-run-${++user}`;
    localStorage.setItem(DEVICE_USER_KEY, userId);
    const first = render();
    expect(await screen.findByText('Not available offline yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Today' }).getAttribute('href')).toBe('/today');
    first.unmount();

    localStorage.clear();
    const second = render();
    expect(await screen.findByText('Not available offline yet')).toBeTruthy();
    second.unmount();

    await withKit();
    vi.spyOn(OfflineDb.prototype, 'open').mockRejectedValue(new Error('private mode'));
    render();
    expect(await screen.findByText('Not available offline yet')).toBeTruthy();
  });

  it('the server render (the precached shell) has no user: the heading and the loading line', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <DeviceRunPage save={save} linkOption={linkOption} />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('Log a run');
    expect(html).toContain('Loading…');
  });

  it('FR: the page is translated', async () => {
    renderWithIntl(<DeviceRunPage save={save} linkOption={linkOption} />, 'fr');
    expect(await screen.findByText('Pas encore disponible hors ligne')).toBeTruthy();
  });
});

describe('loading the kit', () => {
  it('shows the loading line until the kit is read', async () => {
    await withKit();
    render();
    expect(screen.getByRole('status').textContent).toBe('Loading…');
    await screen.findByRole('group', { name: /Count this run as Long run/ });
    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
  });
});
