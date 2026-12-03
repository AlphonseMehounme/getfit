// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import '@/test/dialog-shim';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, openOfflineDb } from '@/lib/offline/db';
import { enqueue } from '@/lib/offline/outbox';
import type { RunWrite } from '@/lib/offline/run-actions';
import type { Send } from '@/lib/offline/sync-client';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { runFormDefaults } from '@/lib/running/run-form-values';
import type { RunLinkPrompt } from '@/server/services/running';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { DeleteRun } from './delete-run';
import { RunForm, type RunFormActions } from './run-form';
import { RunSync } from './run-sync';

// P4-06a · D87 / D89: the run form and the delete dialog through the device's outbox, with the real provider and a
// fake /api/sync.

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const RUN_ID = '00000000-0000-4000-8000-000000000001';
const NONE: RunLinkPrompt = { kind: 'none', reason: 'no_long_run', longRun: null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let user = 0;

/** A /api/sync answering every write with `status` (and `reason`); offline, the browser says so and it throws. */
function fakeSend(
  answer: { status: 'applied' | 'refused' | 'conflict'; reason?: string } | 'offline',
) {
  if (answer === 'offline') vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  return vi.fn<Send>(async (request) => {
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return { results: request.writes.map((w) => ({ id: w.id, ...answer })) };
  });
}

const withSync = (ui: ReactElement, send: Send) =>
  renderWithIntl(
    <SyncProvider userId={`run-offline-${++user}`} send={send}>
      <RunSync />
      {ui}
    </SyncProvider>,
  );

function form(
  options: {
    runId?: string | null;
    timeZone?: string;
    save?: RunWrite;
    linkOption?: RunFormActions['linkOption'];
  } = {},
) {
  const actions: RunFormActions = {
    save: options.save ?? vi.fn<RunWrite>(async () => ({ ok: true })),
    linkOption: options.linkOption ?? vi.fn(async () => NONE),
  };
  const ui = (
    <RunForm
      runId={options.runId === undefined ? null : options.runId}
      initial={runFormDefaults(null, { date: '2026-11-30', time: '08:00' }, 'km')}
      unit="km"
      timeZone={options.timeZone ?? 'Europe/Paris'}
      keepsLink={null}
      submitLabel="Save run"
      actions={actions}
    />
  );
  return { ui, actions };
}

async function typeReference() {
  await userEvent.type(screen.getByLabelText('Distance (km)'), '10.84');
  await userEvent.type(screen.getByLabelText('Hours'), '1');
  await userEvent.type(screen.getByLabelText('Minutes'), '19');
  await userEvent.type(screen.getByLabelText('Seconds'), '30');
}
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save run' }));
const ready = () => waitFor(() => expect(screen.getAllByRole('status')).not.toHaveLength(0));

beforeEach(() => {
  // The device's clock: Monday 30 Nov 2026, 13:00 in Paris, 07:00 in New York.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-30T12:00:00Z') });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  push.mockReset();
  await deleteOfflineDb(`run-offline-${user}`);
});

describe('RunForm through the outbox (P4-06a)', () => {
  it('AGENTS §6: a new run’s ID is made on the device, a new one for each form', async () => {
    const first = form();
    const { unmount } = renderWithIntl(first.ui);
    await typeReference();
    await save();
    await waitFor(() => expect(first.actions.save).toHaveBeenCalled());
    unmount();
    const second = form();
    renderWithIntl(second.ui);
    await typeReference();
    await save();
    await waitFor(() => expect(second.actions.save).toHaveBeenCalled());
    const idOf = (f: typeof first) =>
      (vi.mocked(f.actions.save).mock.calls[0]![0] as { id: string }).id;
    expect(idOf(first)).toMatch(UUID);
    expect(idOf(second)).toMatch(UUID);
    expect(idOf(first)).not.toBe(idOf(second));
    expect(push).toHaveBeenLastCalledWith(`/train/run/${idOf(second)}`);
  });

  it('PRD §6.6: a start in the future is caught on the device, in the user’s zone', async () => {
    // 08:00 on 30 Nov has passed in Paris (13:00), not yet in New York (07:00).
    const paris = form({ timeZone: 'Europe/Paris' });
    const { unmount } = renderWithIntl(paris.ui);
    await typeReference();
    await save();
    await waitFor(() => expect(paris.actions.save).toHaveBeenCalled());
    unmount();
    const newYork = form({ timeZone: 'America/New_York' });
    renderWithIntl(newYork.ui);
    await typeReference();
    await save();
    expect(
      await screen.findByText('This start is in the future. Check the date and time.'),
    ).toBeTruthy();
    expect(newYork.actions.save).not.toHaveBeenCalled();
  });

  it('D33: when the week can’t be checked, the form says so and saves the run on its own', async () => {
    const { ui, actions } = form({
      linkOption: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    });
    renderWithIntl(ui);
    expect(
      await screen.findByText(/Your week can’t be checked right now \(you may be offline\)/),
    ).toBeTruthy();
    await typeReference();
    await save();
    await waitFor(() =>
      expect(actions.save).toHaveBeenCalledWith(expect.objectContaining({ link: 'none' })),
    );
  });

  it('BR-6: offline, the run is kept in the outbox and a confirmation shows its pace', async () => {
    const send = fakeSend('offline');
    const { ui, actions } = form();
    const { container } = withSync(ui, send);
    await ready();
    await typeReference();
    await save();
    expect(await screen.findByText('Run saved')).toBeTruthy();
    expect(
      screen.getByText('Saved on this device. It will sync as soon as you’re back online.'),
    ).toBeTruthy();
    expect(screen.getByText('7:20 /km')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Today' }).getAttribute('href')).toBe('/today');
    expect(screen.getByText('Saved on this device')).toBeTruthy();
    expect(actions.save).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
    const db = openOfflineDb(`run-offline-${user}`);
    const entries = await db.outbox.toArray();
    db.close();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'run.upsert',
      payload: { id: expect.stringMatching(UUID), distance: 10.84, durationS: 4770 },
    });
  });

  it('online, the run is sent and its page opens once applied', async () => {
    const send = fakeSend({ status: 'applied' });
    const { ui, actions } = form({ runId: RUN_ID });
    withSync(ui, send);
    await ready();
    await typeReference();
    await save();
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/train/run/${RUN_ID}`));
    expect(send).toHaveBeenCalled();
    expect(actions.save).not.toHaveBeenCalled();
  });

  it('D91 / D104: a run kept unlinked says so, with a way to the run', async () => {
    const send = fakeSend({ status: 'refused', reason: 'kept_unlinked' });
    const { ui } = form({ runId: RUN_ID });
    withSync(ui, send);
    await ready();
    await typeReference();
    await save();
    expect(await screen.findByText(/it doesn’t count for the long run/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View run' }).getAttribute('href')).toBe(
      `/train/run/${RUN_ID}`,
    );
    // Said once: on the form page the confirmation carries it, not the indicator.
    expect(screen.getAllByText(/it doesn’t count for the long run/)).toHaveLength(1);
  });

  it('D91: a later version from another device is kept, and the form says so', async () => {
    const send = fakeSend({ status: 'conflict', reason: 'newer_on_server' });
    const { ui } = form({ runId: RUN_ID });
    withSync(ui, send);
    await ready();
    await typeReference();
    await save();
    expect(
      await screen.findByText(
        'This run was changed on another device later, so that version is kept.',
      ),
    ).toBeTruthy();
  });

  it('D103: a refusal from the server shows as a failure, and the form stays', async () => {
    const send = fakeSend({ status: 'refused', reason: 'deleted' });
    const { ui } = form({ runId: RUN_ID });
    withSync(ui, send);
    await ready();
    await typeReference();
    await save();
    expect(await screen.findByText('The run could not be saved. Please try again.')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it('FR: the offline confirmation is translated', async () => {
    const send = fakeSend('offline');
    const { ui } = form();
    renderWithIntl(
      <SyncProvider userId={`run-offline-${++user}`} send={send}>
        {ui}
      </SyncProvider>,
      'fr',
    );
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Save run' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    await userEvent.type(screen.getByLabelText('Distance (km)'), '10.84');
    await userEvent.type(screen.getByLabelText('Minutes'), '60');
    await save();
    expect(await screen.findByText('Course enregistrée')).toBeTruthy();
  });
});

describe('notices once synced (P4-06a, D91, D103)', () => {
  it('a run saved offline that syncs with a change says so on the confirmation', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const send = vi.fn<Send>(async (request) => {
      if (!navigator.onLine) throw new TypeError('Failed to fetch');
      return {
        results: request.writes.map((w) => ({
          id: w.id,
          status: 'refused' as const,
          reason: 'kept_unlinked',
        })),
      };
    });
    const { ui } = form();
    withSync(ui, send);
    await ready();
    await typeReference();
    await save();
    expect(
      await screen.findByText('Saved on this device. It will sync as soon as you’re back online.'),
    ).toBeTruthy();
    online.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByText(/it doesn’t count for the long run/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View run' })).toBeTruthy();
  });

  it('the run’s page shows a change made at sync next to the indicator', async () => {
    const userId = `run-offline-${++user}`;
    const db = openOfflineDb(userId);
    await enqueue(db, { id: RUN_ID, kind: 'run.upsert', payload: { id: RUN_ID } }, new Date());
    db.close();
    renderWithIntl(
      <SyncProvider
        userId={userId}
        send={fakeSend({ status: 'conflict', reason: 'newer_on_server' })}
      >
        <RunSync notices />
      </SyncProvider>,
    );
    expect(await screen.findByText('Synced, with a change')).toBeTruthy();
    expect(
      screen.getByText('This run was changed on another device later, so that version is kept.'),
    ).toBeTruthy();
  });
});

describe('DeleteRun through the outbox (P4-06a)', () => {
  const remove = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Delete run' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Delete run')!,
    );
  };

  it('offline, the deletion is kept on the device and the page says so', async () => {
    const deleteRun = vi.fn<RunWrite>(async () => ({ ok: true }));
    const { container } = withSync(
      <DeleteRun runId={RUN_ID} deleteRun={deleteRun} afterPath="/today" />,
      fakeSend('offline'),
    );
    await ready();
    await remove();
    expect(await screen.findByText('Run deleted')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Today' }).getAttribute('href')).toBe('/today');
    expect(deleteRun).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('online, the deletion is sent and the page leaves once applied', async () => {
    const deleteRun = vi.fn<RunWrite>(async () => ({ ok: true }));
    withSync(
      <DeleteRun runId={RUN_ID} deleteRun={deleteRun} afterPath="/today" />,
      fakeSend({ status: 'applied' }),
    );
    await ready();
    await remove();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/today'));
    expect(deleteRun).not.toHaveBeenCalled();
  });
});
