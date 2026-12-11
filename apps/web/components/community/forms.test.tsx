// @vitest-environment jsdom
import type { LocalDate } from '@getfit/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SayHiResult, SendResult } from '@/server/services/community';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { MessageComposer } from './message-composer';
import { CommunityProfileForm, type ProfileValues } from './profile-form';
import { SayHi } from './say-hi';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const UUID = /^[0-9a-f-]{36}$/;
const ID = '00000000-0000-4000-8000-000000000001';
const TODAY = '2026-12-11' as LocalDate;
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
afterEach(() => {
  setOnline(true);
  push.mockReset();
  refresh.mockReset();
});

const EMPTY: ProfileValues = {
  displayName: '',
  city: '',
  bio: '',
  birthYear: '',
  listed: true,
  acceptsNewConversations: true,
};
type Submit = (input: unknown) => Promise<{ ok: true } | { ok: false; error: string }>;

describe('CommunityProfileForm: joining (D112, D113)', () => {
  it('D113: shows what others will see; joins with the profile and birth year', async () => {
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    const { container } = renderWithIntl(
      <CommunityProfileForm mode="join" initial={EMPTY} today={TODAY} submit={submit} />,
    );
    expect(screen.getByText('What other members will see')).toBeTruthy();
    await expectNoAxeViolations(container);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Display name'), 'Alex');
    await user.type(screen.getByLabelText('About you (optional)'), 'Runs');
    expect(screen.getByText('4 / 280')).toBeTruthy();
    await user.type(screen.getByLabelText('Birth year'), '1990');
    expect((screen.getByLabelText('Show me in the member list') as HTMLInputElement).checked).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: 'Join the Community' }));
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        displayName: 'Alex',
        city: '',
        bio: 'Runs',
        listed: true,
        acceptsNewConversations: true,
        birthYear: 1990,
      }),
    );
  });

  it('D112 / D113: a minor’s birth year hides them by default and explains the safeguards', async () => {
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    renderWithIntl(
      <CommunityProfileForm mode="join" initial={EMPTY} today={TODAY} submit={submit} />,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Birth year'), '2010');
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Show me in the member list') as HTMLInputElement).checked,
      ).toBe(false),
    );
    expect(screen.getByText(/Because you are under 18/)).toBeTruthy();
    expect(screen.getByText('Only other members under 18 would see you.')).toBeTruthy();
    // A choice the member makes is kept when the year changes.
    await user.click(screen.getByLabelText('Show me in the member list'));
    await user.clear(screen.getByLabelText('Birth year'));
    await user.type(screen.getByLabelText('Birth year'), '2009');
    expect((screen.getByLabelText('Show me in the member list') as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('D106 / D112: under 15 this year can’t join; errors are shown on their fields', async () => {
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    renderWithIntl(
      <CommunityProfileForm mode="join" initial={EMPTY} today={TODAY} submit={submit} />,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Birth year'), '2013');
    expect(screen.getByText('Community is for members aged 15 and over.')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Join the Community' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.clear(screen.getByLabelText('Birth year'));
    await user.click(screen.getByRole('button', { name: 'Join the Community' }));
    expect(await screen.findByText('Use at least 2 characters.')).toBeTruthy();
    expect(screen.getByText('Enter your birth year.')).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it('offline, refused, failed and too-young answers are explained', async () => {
    const values = { ...EMPTY, displayName: 'Alex', birthYear: '1990' };
    const submit = vi.fn<Submit>(async () => ({ ok: false, error: 'too_young' }));
    renderWithIntl(
      <CommunityProfileForm mode="join" initial={values} today={TODAY} submit={submit} />,
    );
    const user = userEvent.setup();
    const join = () => user.click(screen.getByRole('button', { name: 'Join the Community' }));
    await join();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'Community is for members aged 15 and over.',
    );
    submit.mockResolvedValueOnce({ ok: false, error: 'invalid_input' });
    await join();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('didn’t save'));
    submit.mockRejectedValueOnce(new Error('network'));
    await join();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('offline'));
    setOnline(false);
    submit.mockClear();
    await join();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('offline'));
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('CommunityProfileForm: editing (D113, D120)', () => {
  it('D120: saves the profile without a birth year, and confirms', async () => {
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    const initial = { ...EMPTY, displayName: 'Sam', birthYear: '2010', listed: false };
    const { container } = renderWithIntl(
      <CommunityProfileForm mode="edit" minor initial={initial} today={TODAY} submit={submit} />,
      'fr',
    );
    expect(screen.queryByLabelText('Année de naissance')).toBeNull();
    expect(
      screen.getByText('Seuls les autres membres de moins de 18 ans vous verraient.'),
    ).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText('Autoriser les membres à m’écrire'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Votre profil Communauté est enregistré.')).toBeTruthy();
    expect(submit).toHaveBeenCalledWith({
      displayName: 'Sam',
      city: '',
      bio: '',
      listed: false,
      acceptsNewConversations: false,
    });
    await expectNoAxeViolations(container);
  });

  it('shows a bio that is too long, and an adult’s hint', async () => {
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    renderWithIntl(
      <CommunityProfileForm
        mode="edit"
        initial={{ ...EMPTY, displayName: 'Sam', bio: 'x'.repeat(281), city: 'y'.repeat(61) }}
        today={TODAY}
        submit={submit}
      />,
    );
    expect(
      screen.getByText('Members can find you and say hi. You can hide at any time.'),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Use 280 characters at most.')).toBeTruthy();
    expect(screen.getByText('Use 60 characters at most.')).toBeTruthy();
    expect(screen.getByLabelText('About you (optional)').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('SayHi (D115)', () => {
  type Send = (input: unknown) => Promise<SayHiResult>;

  it('D115: sends the pre-filled "Hi!" with device IDs, then opens the chat', async () => {
    const sayHi = vi.fn<Send>(async () => ({ ok: true, conversationId: ID }));
    const { container } = renderWithIntl(
      <SayHi recipientId={ID} recipientName="Alex" sayHi={sayHi} />,
    );
    expect((screen.getByLabelText('Your first message') as HTMLTextAreaElement).value).toBe('Hi!');
    expect(screen.getByText(/Alex decides whether to reply/)).toBeTruthy();
    await expectNoAxeViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Say hi' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/community/messages/${ID}`));
    expect(sayHi).toHaveBeenCalledWith({
      conversationId: expect.stringMatching(UUID),
      messageId: expect.stringMatching(UUID),
      recipientId: ID,
      body: 'Hi!',
    });
  });

  it('D115: explains each refusal; an empty message is not sent', async () => {
    const sayHi = vi.fn<Send>(async () => ({ ok: false, error: 'minor_protected' }));
    renderWithIntl(<SayHi recipientId={ID} recipientName="Alex" sayHi={sayHi} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Say hi' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This member can’t be messaged first.',
    );
    sayHi.mockResolvedValueOnce({ ok: false, error: 'not_signed_in' });
    await user.click(screen.getByRole('button', { name: 'Say hi' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('didn’t send'));
    await user.clear(screen.getByLabelText('Your first message'));
    sayHi.mockClear();
    await user.click(screen.getByRole('button', { name: 'Say hi' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Write a message.'));
    expect(sayHi).not.toHaveBeenCalled();
  });
});

describe('MessageComposer (D115, D116)', () => {
  type Send = (input: unknown) => Promise<SendResult>;

  it('sends with a device ID, clears, and refreshes the chat; the next message gets a new ID', async () => {
    const send = vi.fn<Send>(async () => ({ ok: true }));
    const { container } = renderWithIntl(<MessageComposer conversationId={ID} send={send} />);
    await expectNoAxeViolations(container);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Message'), 'Nice run!');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('');
    await user.type(screen.getByLabelText('Message'), 'Again');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    const [a, b] = send.mock.calls.map(([input]) => (input as { messageId: string }).messageId);
    expect(a).toMatch(UUID);
    expect(b).not.toBe(a);
  });

  it('D116: keeps the text and explains a refusal; nothing empty is sent', async () => {
    const send = vi.fn<Send>(async () => ({ ok: false, error: 'link_with_minor' }));
    renderWithIntl(<MessageComposer conversationId={ID} send={send} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Write a message.');
    expect(send).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Message'), 'www.x.com');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Links and email addresses can’t be sent in this chat.',
      ),
    );
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('www.x.com');
    send.mockResolvedValueOnce({ ok: false, error: 'not_signed_in' });
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('didn’t send'));
  });
});
