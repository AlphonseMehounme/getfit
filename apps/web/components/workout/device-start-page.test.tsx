// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import '@/test/dialog-shim';
import { localDateAt } from '@getfit/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../messages/en.json';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PauseAction } from '@/lib/hooks/use-workout-pause';
import type { LogSetAction } from '@/lib/hooks/use-set-logging';
import { deleteOfflineDb, OfflineDb, openOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import { replacePage } from '@/lib/offline/navigate';
import type { SyncResult } from '@/lib/offline/protocol';
import { readStartKit, storeStartKits } from '@/lib/offline/start-kit';
import { startOffline } from '@/lib/offline/start-offline';
import type { Send } from '@/lib/offline/sync-client';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { KIT_DAY, startKit } from '@/test/start-kit';
import { DeviceStartPage } from './device-start-page';
import type { FinishAction } from './finish-summary';

let search = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => search,
}));
vi.mock('@/lib/offline/navigate', () => ({ openPage: vi.fn(), replacePage: vi.fn() }));
let send: Send = async () => {
  throw new TypeError('Failed to fetch');
};
vi.mock('@/lib/offline/send', () => ({ sendToServer: (request: never) => send(request) }));

let user = 0;
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(async () => {
  vi.mocked(replacePage).mockReset();
  localStorage.clear();
  setOnline(true);
  await deleteOfflineDb(`device-start-${user}`);
});

const actions = {
  logSet: vi.fn<LogSetAction>(async () => ({ ok: true })),
  finish: vi.fn<FinishAction>(async () => ({ ok: true })),
  pause: vi.fn<PauseAction>(async () => ({ ok: true })),
  resume: vi.fn<PauseAction>(async () => ({ ok: true })),
};

/** A session started on this device a minute ago, from today's kit; returns its ID. */
async function startedOnDevice() {
  const userId = `device-start-${++user}`;
  localStorage.setItem(DEVICE_USER_KEY, userId);
  const db = openOfflineDb(userId);
  const now = new Date();
  await storeStartKits(db, [startKit({ date: localDateAt(now, 'Europe/Paris') })]);
  const started = await startOffline(db, (await readStartKit(db, KIT_DAY))!, now);
  db.close();
  const sessionId = (started as { sessionId: string }).sessionId;
  search = new URLSearchParams({ session: sessionId });
  return { userId, sessionId };
}

/** A /api/sync that answers each write with `status`, or `applied`. */
const answering = (start: Partial<SyncResult>) =>
  vi.fn<Send>(async (request) => ({
    results: request.writes.map((w) => ({
      id: w.id,
      status: 'applied' as const,
      ...(w.kind === 'workout.start' ? start : {}),
    })),
  }));

describe('the device workout page (P4-05b, D90)', () => {
  it('offline, shows the workout from its kit, and a set logged there waits in the outbox', async () => {
    setOnline(false);
    send = async () => {
      throw new TypeError('Failed to fetch');
    };
    const { userId } = await startedOnDevice();
    const { container } = renderWithIntl(<DeviceStartPage {...actions} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Strength A — Upper body' }),
    ).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Set 1' })).getByRole('button', {
        name: 'Done as planned',
      }),
    );
    const db = openOfflineDb(userId);
    await waitFor(async () =>
      expect((await db.outbox.toArray()).map((e) => e.kind)).toEqual([
        'workout.start',
        'set.upsert',
      ]),
    );
    db.close();
    expect(actions.logSet).not.toHaveBeenCalled();
    expect(replacePage).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('once the start reaches the server, the server’s page takes over', async () => {
    send = answering({});
    const { sessionId } = await startedOnDevice();
    renderWithIntl(<DeviceStartPage {...actions} />);
    await waitFor(() => expect(replacePage).toHaveBeenCalledWith(`/train/${sessionId}`));
  });

  it('D90 / D104: a start kept unlinked stays here, with the notice', async () => {
    send = answering({ status: 'refused', reason: 'kept_unlinked' });
    await startedOnDevice();
    renderWithIntl(<DeviceStartPage {...actions} />);
    expect(
      await screen.findByText(
        'This workout is saved, but it doesn’t count for its day: that day was already logged on another device.',
      ),
    ).toBeTruthy();
    expect(replacePage).not.toHaveBeenCalled();
  });

  it('says so when the workout isn’t on this device', async () => {
    setOnline(false);
    search = new URLSearchParams({ session: '3f1d2c3e-0000-4000-8000-000000000001' });
    renderWithIntl(<DeviceStartPage {...actions} />);
    expect(await screen.findByText('This workout isn’t on this device')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Today' }).getAttribute('href')).toBe('/today');

    localStorage.setItem(DEVICE_USER_KEY, `device-start-${++user}`);
    renderWithIntl(<DeviceStartPage {...actions} />);
    await waitFor(() =>
      expect(screen.getAllByText('This workout isn’t on this device')).toHaveLength(2),
    );
  });

  it('online, a session the device no longer holds opens its own page', async () => {
    send = answering({});
    localStorage.setItem(DEVICE_USER_KEY, `device-start-${++user}`);
    const sessionId = '3f1d2c3e-0000-4000-8000-000000000002';
    search = new URLSearchParams({ session: sessionId });
    renderWithIntl(<DeviceStartPage {...actions} />);
    await waitFor(() => expect(replacePage).toHaveBeenCalledWith(`/train/${sessionId}`));
  });

  it('where the device store can’t open, says the workout isn’t on this device', async () => {
    await startedOnDevice();
    vi.spyOn(OfflineDb.prototype, 'open').mockRejectedValue(new Error('private mode'));
    renderWithIntl(<DeviceStartPage {...actions} />);
    expect(await screen.findByText('This workout isn’t on this device')).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('the server render (the precached shell) has no user: it shows the loading line', () => {
    search = new URLSearchParams({ session: '3f1d2c3e-0000-4000-8000-000000000001' });
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DeviceStartPage {...actions} />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('Opening the workout…');
  });

  it('online, while the start is still on its way, the page stays; a malformed address shows nothing', async () => {
    send = () => new Promise(() => undefined);
    await startedOnDevice();
    renderWithIntl(<DeviceStartPage {...actions} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Strength A — Upper body' }),
    ).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(replacePage).not.toHaveBeenCalled();

    search = new URLSearchParams({ session: 'not-an-id' });
    renderWithIntl(<DeviceStartPage {...actions} />);
    expect(await screen.findByText('This workout isn’t on this device')).toBeTruthy();
  });
});
