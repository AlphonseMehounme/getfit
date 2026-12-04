// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SendFeedbackResult } from '@/server/services/feedback';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { SendFeedback } from './send-feedback';

const UUID = /^[0-9a-f-]{36}$/;
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(() => setOnline(true));

type Send = (input: unknown) => Promise<SendFeedbackResult>;
const ok = () => vi.fn<Send>(async () => ({ ok: true }));
const sendButton = () => screen.getByRole('button', { name: 'Send' });

describe('SendFeedback (D82, D108)', () => {
  it('sends the message, screen and rating with a device ID; then clears and thanks', async () => {
    const send = ok();
    const { container } = renderWithIntl(<SendFeedback send={send} />);
    await expectNoAxeViolations(container);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your message'), 'Love the timer');
    expect(screen.getByText('14 / 2,000')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Which screen? (optional)'), 'workout');
    await user.click(
      within(screen.getByRole('group', { name: 'Your rating (optional)' })).getByRole('radio', {
        name: '5',
      }),
    );
    await user.click(sendButton());
    await waitFor(() => expect(screen.getByText('Your feedback was sent.')).toBeTruthy());
    expect(send).toHaveBeenCalledWith({
      id: expect.stringMatching(UUID),
      message: 'Love the timer',
      screen: 'workout',
      rating: 5,
    });
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('');

    // The next message gets a new ID.
    await user.type(screen.getByLabelText('Your message'), 'Again');
    await user.click(sendButton());
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    const [first, second] = send.mock.calls.map(([input]) => (input as { id: string }).id);
    expect(second).not.toBe(first);
    expect(send.mock.calls[1]![0]).toMatchObject({ screen: null, rating: null });
  });

  it('a message is required and at most 2,000 characters', async () => {
    const send = ok();
    renderWithIntl(<SendFeedback send={send} />);
    await userEvent.click(sendButton());
    expect(await screen.findByText('Write a message.')).toBeTruthy();
    const field = screen.getByLabelText('Your message');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    // maxLength stops typing past the limit; a paste past it is refused by the schema.
    fireEvent.input(field, { target: { value: 'x'.repeat(2001) } });
    await userEvent.click(sendButton());
    expect(
      await screen.findByText('Your message can’t be longer than 2,000 characters.'),
    ).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('offline, rate-limited, failed or unreachable: says so and keeps the text', async () => {
    const send = vi.fn<Send>(async () => ({
      ok: false,
      error: 'rate_limited',
    }));
    renderWithIntl(<SendFeedback send={send} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your message'), 'Bug');

    setOnline(false);
    await user.click(sendButton());
    expect((await screen.findByRole('alert')).textContent).toContain('needs a connection');
    expect(send).not.toHaveBeenCalled();

    setOnline(true);
    await user.click(sendButton());
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'You’ve sent several messages in the last hour. Try again later.',
      ),
    );
    send.mockResolvedValueOnce({ ok: false, error: 'invalid_input' });
    await user.click(sendButton());
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Something went wrong. Try again in a moment.',
      ),
    );
    send.mockRejectedValueOnce(new Error('network'));
    await user.click(sendButton());
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('needs a connection'),
    );
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('Bug');
  });
});
