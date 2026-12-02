// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { addDays, localDateAt } from '@getfit/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, openOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import { openPage } from '@/lib/offline/navigate';
import { readStartKit, type StartKit, storeStartKits } from '@/lib/offline/start-kit';
import type { Send } from '@/lib/offline/sync-client';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { KIT_DAY, startKit } from '@/test/start-kit';
import { PrimaryAction, type StartWorkoutAction } from './primary-action';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/offline/navigate', () => ({ openPage: vi.fn(), replacePage: vi.fn() }));

const DAY = KIT_DAY;

describe('PrimaryAction', () => {
  it('D21: starts with a session ID made on the device, then opens the workout', async () => {
    const action = vi.fn<StartWorkoutAction>(async (input) => ({
      ok: true,
      sessionId: input.sessionId,
    }));
    const { container } = renderWithIntl(
      <PrimaryAction programmeDayId={DAY} mode="start" action={action} trainPath="/train" />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const { sessionId, programmeDayId } = action.mock.calls[0]![0];
    expect(programmeDayId).toBe(DAY);
    expect(sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(push).toHaveBeenCalledWith(`/train/${sessionId}`);
    await expectNoAxeViolations(container);
  });

  it('P4-05: asks the browser to keep the outbox, wherever it can, without waiting on the answer', async () => {
    const action = vi.fn<StartWorkoutAction>(async (input) => ({
      ok: true,
      sessionId: input.sessionId,
    }));
    const persist = vi.fn(async () => {
      throw new Error('denied');
    });
    for (const storage of [{ persist }, {}]) {
      // jsdom has no StorageManager.
      Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });
      push.mockClear();
      const { unmount } = renderWithIntl(
        <PrimaryAction programmeDayId={DAY} mode="start" action={action} trainPath="/train" />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
      await waitFor(() => expect(push).toHaveBeenCalled());
      unmount();
    }
    expect(persist).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(navigator, 'storage');
  });

  it('says Resume for a session in progress, and shows a generic error when opening fails', async () => {
    const action = vi
      .fn<StartWorkoutAction>()
      .mockResolvedValueOnce({ ok: false })
      .mockRejectedValueOnce(new Error('offline'));
    renderWithIntl(
      <PrimaryAction programmeDayId={DAY} mode="resume" action={action} trainPath="/train" />,
    );
    const button = screen.getByRole('button', { name: 'Resume workout' });
    await userEvent.click(button);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'The workout could not be opened. Please try again.',
      ),
    );
    // A retry reuses the same session ID, so it never creates a second session.
    await userEvent.click(button);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(action.mock.calls[1]![0].sessionId).toBe(action.mock.calls[0]![0].sessionId);
  });
});

describe('PrimaryAction offline (P4-05b, D90)', () => {
  let user = 0;
  const today = () => localDateAt(new Date(), 'Europe/Paris');
  const offlineSend = vi.fn<Send>(async () => {
    throw new TypeError('Failed to fetch');
  });
  const unreachable = vi.fn<StartWorkoutAction>(async () => {
    throw new TypeError('Failed to fetch');
  });

  afterEach(async () => {
    vi.mocked(openPage).mockReset();
    localStorage.clear();
    await deleteOfflineDb(`primary-${user}`);
  });

  /** Today's kit on the device, then the action inside the outbox provider, once its store is open. */
  async function renderWithKit(kit: StartKit | null, action: StartWorkoutAction) {
    const userId = `primary-${++user}`;
    const db = openOfflineDb(userId);
    if (kit) await storeStartKits(db, [kit]);
    const view = renderWithIntl(
      <SyncProvider userId={userId} send={offlineSend}>
        <PrimaryAction programmeDayId={DAY} mode="start" action={action} trainPath="/train" />
      </SyncProvider>,
    );
    await waitFor(() => expect(localStorage.getItem(DEVICE_USER_KEY)).toBe(userId));
    return { db, ...view };
  }

  it('D90: with no connection, starts on the device from the kit and opens the device page', async () => {
    const { db } = await renderWithKit(startKit({ date: today() }), unreachable);
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await waitFor(() => expect(openPage).toHaveBeenCalled());
    const kit = (await readStartKit(db, DAY))!;
    expect(openPage).toHaveBeenCalledWith(`/train/device?session=${kit.deviceStart!.sessionId}`);
    expect((await db.outbox.toArray()).map((e) => e.kind)).toEqual(['workout.start']);
    db.close();
  });

  it('a session already started on this device opens again, without asking the server', async () => {
    const sessionId = '3f1d2c3e-0000-4000-8000-000000000001';
    const action = vi.fn<StartWorkoutAction>();
    const { db } = await renderWithKit(
      startKit({
        date: today(),
        deviceStart: { sessionId, startedAt: new Date().toISOString(), writeId: 'w-1' },
      }),
      action,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await waitFor(() =>
      expect(openPage).toHaveBeenCalledWith(`/train/device?session=${sessionId}`),
    );
    expect(action).not.toHaveBeenCalled();
    db.close();
  });

  it('a refusal from the server is never overridden by a device start', async () => {
    const refused = vi.fn<StartWorkoutAction>(async () => ({ ok: false }));
    const { db } = await renderWithKit(startKit({ date: today() }), refused);
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await screen.findByText('The workout could not be opened. Please try again.');
    expect(openPage).not.toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(0);
    db.close();
  });

  it('D23: offline, says why the device refuses; with no kit, the generic error', async () => {
    const { db, unmount } = await renderWithKit(
      startKit({ date: addDays(today(), 2) }),
      unreachable,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await screen.findByText('This session can be started on its day.');
    expect(await db.outbox.count()).toBe(0);
    db.close();
    unmount();

    await renderWithKit(null, unreachable);
    await userEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await screen.findByText('The workout could not be opened. Please try again.');
    expect(openPage).not.toHaveBeenCalled();
  });
});
