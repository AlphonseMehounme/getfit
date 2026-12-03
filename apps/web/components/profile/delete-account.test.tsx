// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import '@/test/dialog-shim';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearUserCaches } from '@/lib/offline/caches';
import { deleteOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import { openPage } from '@/lib/offline/navigate';
import type { DeleteAccountResult } from '@/server/services/account';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { DeleteAccount } from './delete-account';

vi.mock('@/lib/offline/navigate', () => ({ openPage: vi.fn() }));
vi.mock('@/lib/offline/caches', () => ({ clearUserCaches: vi.fn(async () => undefined) }));
vi.mock('@/lib/offline/db', () => ({ deleteOfflineDb: vi.fn(async () => undefined) }));
const USER = 'user-1';
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setOnline(true);
});

function renderDialog(
  deleteAccount = vi.fn(async (): Promise<DeleteAccountResult> => ({ ok: true })),
  locale: 'en' | 'fr' = 'en',
) {
  const view = renderWithIntl(
    <DeleteAccount userId={USER} deleteAccount={deleteAccount} />,
    locale,
  );
  return { ...view, deleteAccount };
}

async function openDialog(name = 'Delete account') {
  await userEvent.click(screen.getByRole('button', { name }));
  return screen.findByRole('dialog');
}

describe('DeleteAccount (D88, D93)', () => {
  it('shows the phrase, and deletes only once it is typed; then cleans the device and leaves', async () => {
    localStorage.setItem(DEVICE_USER_KEY, USER);
    const { deleteAccount, baseElement } = renderDialog();
    const dialog = await openDialog();
    expect(within(dialog).getByText('delete my account')).toBeTruthy();
    const confirm = within(dialog).getByRole('button', { name: 'Delete my account' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await expectNoAxeViolations(baseElement);

    const field = within(dialog).getByLabelText('Type the phrase to confirm');
    await userEvent.type(field, 'delete my');
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(field, ' Account');
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(confirm);

    await waitFor(() => expect(openPage).toHaveBeenCalledWith('/?account=deleted'));
    expect(deleteAccount).toHaveBeenCalledWith({ phrase: 'delete my Account' });
    expect(clearUserCaches).toHaveBeenCalled();
    expect(deleteOfflineDb).toHaveBeenCalledWith(USER);
    expect(localStorage.getItem(DEVICE_USER_KEY)).toBeNull();
  });

  it('FR: the phrase is « supprimer mon compte »', async () => {
    const { deleteAccount } = renderDialog(undefined, 'fr');
    const dialog = await openDialog('Supprimer le compte');
    expect(within(dialog).getByText('supprimer mon compte')).toBeTruthy();
    await userEvent.type(
      within(dialog).getByLabelText('Tape la phrase pour confirmer'),
      'delete my account',
    );
    const confirm = within(dialog).getByRole('button', { name: 'Supprimer mon compte' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await userEvent.clear(within(dialog).getByLabelText('Tape la phrase pour confirmer'));
    await userEvent.type(
      within(dialog).getByLabelText('Tape la phrase pour confirmer'),
      'supprimer mon compte',
    );
    await userEvent.click(confirm);
    await waitFor(() => expect(deleteAccount).toHaveBeenCalled());
  });

  it('D87: offline, it says a connection is needed and deletes nothing', async () => {
    setOnline(false);
    const { deleteAccount } = renderDialog();
    const dialog = await openDialog();
    await userEvent.type(
      within(dialog).getByLabelText('Type the phrase to confirm'),
      'delete my account',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    expect(await within(dialog).findByText(/needs a connection/)).toBeTruthy();
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(openPage).not.toHaveBeenCalled();
  });

  it('a refusal or a lost request keeps the account and the device as they are', async () => {
    const refused = vi.fn(async (): Promise<DeleteAccountResult> => ({
      ok: false,
      error: 'failed',
    }));
    const { unmount } = renderDialog(refused);
    let dialog = await openDialog();
    await userEvent.type(
      within(dialog).getByLabelText('Type the phrase to confirm'),
      'delete my account',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    expect(await within(dialog).findByText(/couldn’t be deleted/)).toBeTruthy();
    unmount();

    renderDialog(vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    dialog = await openDialog();
    await userEvent.type(
      within(dialog).getByLabelText('Type the phrase to confirm'),
      'delete my account',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    expect(await within(dialog).findByText(/needs a connection/)).toBeTruthy();
    expect(clearUserCaches).not.toHaveBeenCalled();
    expect(openPage).not.toHaveBeenCalled();
  });

  it('the device is cleaned as far as it can be: a failed step never keeps the user on the page', async () => {
    vi.mocked(clearUserCaches).mockRejectedValueOnce(new Error('no Cache API'));
    vi.mocked(deleteOfflineDb).mockRejectedValueOnce(new Error('blocked'));
    renderDialog();
    const dialog = await openDialog();
    await userEvent.type(
      within(dialog).getByLabelText('Type the phrase to confirm'),
      'delete my account',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(openPage).toHaveBeenCalledWith('/?account=deleted'));
  });

  it('“Keep my account” closes the dialog', async () => {
    renderDialog();
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep my account' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
