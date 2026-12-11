// @vitest-environment jsdom
import '@/test/dialog-shim';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportResult, SimpleResult } from '@/server/services/community';
import { setVisibility } from '@/test/alert-mocks';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { AutoRefresh } from './auto-refresh';
import { BlockMember } from './block-member';
import { DeleteConversation } from './delete-conversation';
import { ReportMember } from './report-member';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const UUID = /^[0-9a-f-]{36}$/;
const ID = '00000000-0000-4000-8000-000000000001';
const MSG = '00000000-0000-4000-8000-000000000002';
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
afterEach(() => {
  setOnline(true);
  push.mockReset();
  refresh.mockReset();
  vi.useRealTimers();
});
type Simple = (input: unknown) => Promise<SimpleResult>;
type Report = (input: unknown) => Promise<ReportResult>;

describe('BlockMember (D117)', () => {
  it('D117: blocks after a confirmation that says they aren’t told', async () => {
    const setBlocked = vi.fn<Simple>(async () => ({ ok: true }));
    const { container } = renderWithIntl(
      <BlockMember memberId={ID} memberName="Alex" blocked={false} setBlocked={setBlocked} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Block' }));
    const dialog = screen.getByRole('dialog', { name: 'Block Alex?' });
    expect(dialog.textContent).toContain('They aren’t told.');
    await expectNoAxeViolations(container);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(setBlocked).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Block' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(setBlocked).toHaveBeenCalledWith({ memberId: ID, blocked: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('D117: unblocks at once; a failure is shown', async () => {
    const setBlocked = vi.fn<Simple>(async () => ({ ok: false, error: 'invalid_input' }));
    renderWithIntl(<BlockMember memberId={ID} memberName="Alex" blocked setBlocked={setBlocked} />);
    await userEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(setBlocked).toHaveBeenCalledWith({ memberId: ID, blocked: false }));
    expect((await screen.findByRole('alert')).textContent).toContain('didn’t work');
  });

  it('a failure while confirming shows in the dialog', async () => {
    const setBlocked = vi.fn<Simple>(async () => ({ ok: false, error: 'invalid_input' }));
    renderWithIntl(
      <BlockMember memberId={ID} memberName="Alex" blocked={false} setBlocked={setBlocked} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Block' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Block' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeTruthy();
  });
});

describe('ReportMember (D118)', () => {
  it('D118: reports a message with a reason and a note, with a device ID, then thanks', async () => {
    const report = vi.fn<Report>(async () => ({ ok: true }));
    const { container } = renderWithIntl(
      <ReportMember
        memberId={ID}
        memberName="Alex"
        messageId={MSG}
        report={report}
        label="Report message"
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Report message' }));
    const dialog = screen.getByRole('dialog', { name: 'Report this message' });
    await expectNoAxeViolations(container);
    await user.selectOptions(within(dialog).getByLabelText('What’s wrong?'), 'harassment');
    await user.type(within(dialog).getByLabelText('Details (optional)'), 'Rude');
    await user.click(within(dialog).getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith({
        id: expect.stringMatching(UUID),
        memberId: ID,
        messageId: MSG,
        reason: 'harassment',
        note: 'Rude',
      }),
    );
    expect(await screen.findByText(/reviews every report within 24 hours/)).toBeTruthy();
  });

  it('D118: a reason is required; refusals and offline are explained', async () => {
    const report = vi.fn<Report>(async () => ({ ok: false, error: 'rate_limited' }));
    renderWithIntl(<ReportMember memberId={ID} memberName="Alex" report={report} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Report' }));
    const dialog = screen.getByRole('dialog', { name: 'Report Alex' });
    const send = () => user.click(within(dialog).getByRole('button', { name: 'Send report' }));
    await send();
    expect(within(dialog).getByRole('alert').textContent).toBe('Choose a reason.');
    expect(report).not.toHaveBeenCalled();
    await user.selectOptions(within(dialog).getByLabelText('What’s wrong?'), 'spam');
    await send();
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('several reports'),
    );
    report.mockResolvedValueOnce({ ok: false, error: 'invalid_input' });
    await send();
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('didn’t send'),
    );
    setOnline(false);
    await send();
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('offline'));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('D118: a note over 1,000 characters is refused before sending', async () => {
    const report = vi.fn<Report>(async () => ({ ok: true }));
    renderWithIntl(<ReportMember memberId={ID} memberName="Alex" report={report} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Report' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('What’s wrong?'), 'other');
    const note = within(dialog).getByLabelText('Details (optional)');
    note.removeAttribute('maxlength');
    await user.click(note);
    await user.paste('x'.repeat(1001));
    await user.click(within(dialog).getByRole('button', { name: 'Send report' }));
    expect(within(dialog).getByRole('alert').textContent).toBe('Use 1,000 characters at most.');
  });
});

describe('DeleteConversation (D119)', () => {
  it('D119: deletes from my side after a confirmation, then goes back to Messages', async () => {
    const hide = vi.fn<Simple>(async () => ({ ok: true }));
    const { container } = renderWithIntl(
      <DeleteConversation conversationId={ID} otherName="Alex" hide={hide} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete chat' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this chat?' });
    expect(dialog.textContent).toContain('If Alex writes again');
    await expectNoAxeViolations(container);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Delete chat' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/community/messages'));
    expect(hide).toHaveBeenCalledWith({ conversationId: ID });
  });

  it('explains a failure and offline', async () => {
    const hide = vi.fn<Simple>(async () => ({ ok: false, error: 'invalid_input' }));
    renderWithIntl(<DeleteConversation conversationId={ID} otherName="Alex" hide={hide} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete chat' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('didn’t send'),
    );
    setOnline(false);
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('offline'));
    expect(push).not.toHaveBeenCalled();
  });
});

describe('AutoRefresh (D121)', () => {
  it('D121: refreshes every 10 s while visible, on focus and on return; stops when gone', () => {
    vi.useFakeTimers();
    setVisibility('visible');
    const { unmount } = render(<AutoRefresh />);
    act(() => vi.advanceTimersByTime(10_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    setVisibility('hidden');
    act(() => vi.advanceTimersByTime(10_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    expect(refresh).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event('focus'));
    expect(refresh).toHaveBeenCalledTimes(3);
    unmount();
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});

describe('Community dialogs', () => {
  it('Escape closes each dialog without acting', async () => {
    const setBlocked = vi.fn<Simple>(async () => ({ ok: true }));
    const hide = vi.fn<Simple>(async () => ({ ok: true }));
    const report = vi.fn<Report>(async () => ({ ok: true }));
    renderWithIntl(
      <>
        <BlockMember memberId={ID} memberName="Alex" blocked={false} setBlocked={setBlocked} />
        <DeleteConversation conversationId={ID} otherName="Alex" hide={hide} />
        <ReportMember memberId={ID} memberName="Alex" report={report} />
      </>,
    );
    const user = userEvent.setup();
    for (const name of ['Block', 'Delete chat', 'Report']) {
      await user.click(screen.getByRole('button', { name }));
      expect(screen.getByRole('dialog')).toBeTruthy();
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
    expect(setBlocked).not.toHaveBeenCalled();
    expect(hide).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it('D111: a request that fails to reach the server is shown as offline', async () => {
    const hide = vi.fn<Simple>(async () => {
      throw new Error('network');
    });
    renderWithIntl(<DeleteConversation conversationId={ID} otherName="Alex" hide={hide} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete chat' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('offline'));
  });
});
