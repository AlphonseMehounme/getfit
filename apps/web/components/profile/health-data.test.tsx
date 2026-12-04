// @vitest-environment jsdom
import '@/test/dialog-shim';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WithdrawResult } from '@/server/services/health-consent';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { HealthData } from './health-data';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(() => {
  vi.clearAllMocks();
  setOnline(true);
});

const GIVEN = '2026-12-04T09:00:00Z';
const withdrawOk = () => vi.fn(async (): Promise<WithdrawResult> => ({ ok: true }));

/** The Profile page as the refresh renders it again: without consent once withdrawn. */
function RefreshedPage({ withdraw }: { withdraw: () => Promise<WithdrawResult> }) {
  const [consentAt, setConsentAt] = useState<string | null>(GIVEN);
  refresh.mockImplementation(() => setConsentAt(null));
  return <HealthData consentAt={consentAt} withdraw={withdraw} />;
}

async function openDialog() {
  await userEvent.click(screen.getByRole('button', { name: 'Withdraw consent' }));
  return screen.findByRole('dialog');
}

describe('HealthData (D105, D107)', () => {
  it('without consent: says it will be asked, with no action', async () => {
    const { container } = renderWithIntl(<HealthData consentAt={null} withdraw={withdrawOk()} />);
    expect(screen.getByText(/No consent given/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('with consent: its date, then withdrawing after a confirmation', async () => {
    const withdraw = withdrawOk();
    const { container } = renderWithIntl(<RefreshedPage withdraw={withdraw} />);
    expect(screen.getByText(/Consent given on December 4, 2026/)).toBeTruthy();
    await expectNoAxeViolations(container);
    const dialog = await openDialog();
    expect(within(dialog).getByText(/Your workouts, runs, tests and notes are kept/)).toBeTruthy();
    // The page behind a modal is inert in a browser (jsdom has no inert), so the dialog is checked on its own.
    await expectNoAxeViolations(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw and erase' }));
    await waitFor(() => expect(withdraw).toHaveBeenCalledOnce());
    expect(refresh).toHaveBeenCalled();
    // The refreshed page has no consent; the confirmation stays.
    expect(
      screen.getByText('Your consent is withdrawn and your health data is erased.'),
    ).toBeTruthy();
  });

  it('cancelling changes nothing', async () => {
    const withdraw = withdrawOk();
    renderWithIntl(<HealthData consentAt={GIVEN} withdraw={withdraw} />);
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(withdraw).not.toHaveBeenCalled();
  });

  it('offline, a refused or a failed call each say so', async () => {
    setOnline(false);
    const withdraw = vi.fn(async (): Promise<WithdrawResult> => ({
      ok: false,
      error: 'not_signed_in',
    }));
    renderWithIntl(<HealthData consentAt={GIVEN} withdraw={withdraw} />);
    const dialog = await openDialog();
    const confirm = within(dialog).getByRole('button', { name: 'Withdraw and erase' });
    await userEvent.click(confirm);
    expect((await within(dialog).findByRole('alert')).textContent).toContain('needs a connection');
    expect(withdraw).not.toHaveBeenCalled();

    setOnline(true);
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toBe(
        'Something went wrong. Try again in a moment.',
      ),
    );
    withdraw.mockRejectedValueOnce(new Error('network'));
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('needs a connection'),
    );
  });
});
