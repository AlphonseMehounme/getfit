// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ConversationSummary } from '@/server/services/community';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { BadgeList } from './badge-list';
import { ChatThread } from './chat-thread';
import { CommunityTabs } from './community-tabs';
import { ConversationList } from './conversation-list';
import { DirectoryFilters } from './directory-filters';
import { initialsOf, MemberAvatar } from './member-avatar';
import { MemberCard } from './member-card';

const ID = '00000000-0000-4000-8000-000000000001';
const at = (iso: string) => new Date(iso);

describe('MemberAvatar (D114)', () => {
  it('D114: initials of one or several words, "?" without a name; decorative', () => {
    expect(initialsOf('Alex Martin Dupont')).toBe('AD');
    expect(initialsOf('sam')).toBe('SA');
    expect(initialsOf('   ')).toBe('?');
    const { container } = renderWithIntl(<MemberAvatar name={null} size="lg" />);
    expect(container.textContent).toBe('?');
    expect(container.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('BadgeList and MemberCard (D114)', () => {
  it('D114: shows badges by name, and nothing without', () => {
    const { container } = renderWithIntl(<BadgeList badges={[]} />);
    expect(container.innerHTML).toBe('');
    renderWithIntl(<BadgeList badges={['coach', 'seller']} />, 'fr');
    expect(screen.getByText('Coach')).toBeTruthy();
    expect(screen.getByText('Vendeur')).toBeTruthy();
  });

  it('D114: a card links to the member, with name, city, badges and bio', async () => {
    const { container } = renderWithIntl(
      <MemberCard
        member={{ id: ID, displayName: 'Alex', city: 'Lyon', bio: 'Trail', badges: ['coach'] }}
      />,
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe(`/community/members/${ID}`);
    expect(link.textContent).toContain('Lyon');
    expect(link.textContent).toContain('Trail');
    await expectNoAxeViolations(container);
    renderWithIntl(
      <MemberCard member={{ id: ID, displayName: 'Bo', city: null, bio: null, badges: [] }} />,
    );
    expect(screen.getAllByRole('link')[1]!.textContent).toBe('BOBo');
  });
});

describe('CommunityTabs (D111)', () => {
  it('D111: Friends and Messages with the current one marked, the unread count and settings', async () => {
    const { container } = renderWithIntl(<CommunityTabs current="messages" unread={2} />);
    const nav = screen.getByRole('navigation', { name: 'Community sections' });
    const messages = within(nav).getByRole('link', { name: /Messages/ });
    expect(messages.getAttribute('aria-current')).toBe('page');
    expect(messages.textContent).toContain('2 unread');
    expect(
      within(nav).getByRole('link', { name: 'Friends' }).getAttribute('aria-current'),
    ).toBeNull();
    expect(screen.getByRole('link', { name: 'Community settings' }).getAttribute('href')).toBe(
      '/community/settings',
    );
    await expectNoAxeViolations(container);
  });

  it('no count when nothing is unread', () => {
    renderWithIntl(<CommunityTabs current="friends" unread={0} />);
    expect(screen.getByRole('link', { name: 'Messages' }).textContent).toBe('Messages');
  });
});

describe('DirectoryFilters (D114)', () => {
  it('D114: a search form and Everyone / Coaches links that keep the search', async () => {
    const { container } = renderWithIntl(
      <DirectoryFilters query={{ q: 'sam', filter: 'coaches' }} />,
    );
    expect((screen.getByLabelText('Search by name') as HTMLInputElement).defaultValue).toBe('sam');
    expect(container.querySelector('input[name="filter"]')!.getAttribute('value')).toBe('coaches');
    expect(screen.getByRole('link', { name: 'Everyone' }).getAttribute('href')).toBe(
      '/community?q=sam',
    );
    const coaches = screen.getByRole('link', { name: 'Coaches' });
    expect(coaches.getAttribute('href')).toBe('/community?q=sam&filter=coaches');
    expect(coaches.getAttribute('aria-current')).toBe('true');
    await expectNoAxeViolations(container);
  });

  it('plain links without a search', () => {
    const { container } = renderWithIntl(
      <DirectoryFilters query={{ q: '', filter: 'everyone' }} />,
    );
    expect(screen.getByRole('link', { name: 'Everyone' }).getAttribute('href')).toBe('/community');
    expect(container.querySelector('input[name="filter"]')).toBeNull();
  });
});

const chat = (extra: Partial<ConversationSummary>): ConversationSummary => ({
  id: ID,
  other: { id: ID, displayName: 'Alex' },
  lastMessageAt: at('2026-12-11T10:00:00Z'),
  preview: 'Hello',
  previewFromMe: false,
  unread: false,
  awaitingReply: false,
  isRequest: false,
  ...extra,
});

describe('ConversationList (D115, D119)', () => {
  it('D119: each chat links to it, with the latest message and its state in words', async () => {
    const { container } = renderWithIntl(
      <ConversationList
        conversations={[
          chat({ id: 'a', unread: true }),
          chat({ id: 'b', isRequest: true }),
          chat({ id: 'c', awaitingReply: true, previewFromMe: true }),
          chat({ id: 'd', other: null, preview: null, lastMessageAt: null }),
        ]}
      />,
    );
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/community/messages/a',
      '/community/messages/b',
      '/community/messages/c',
      '/community/messages/d',
    ]);
    expect(links[0]!.textContent).toContain('Unread');
    expect(links[1]!.textContent).toContain('New chat');
    expect(links[2]!.textContent).toContain('You: Hello');
    expect(links[2]!.textContent).toContain('Waiting for a reply');
    expect(links[3]!.getAttribute('aria-label')).toBe('Chat with Deleted member');
    expect(links[3]!.textContent).toContain('No messages');
    expect(links[3]!.querySelector('time')).toBeNull();
    await expectNoAxeViolations(container);
  });
});

describe('ChatThread (D116)', () => {
  const messages = [
    { id: 'm1', body: 'Hi!', sentAt: at('2026-12-11T10:00:00Z'), fromMe: false },
    { id: 'm2', body: 'Hey', sentAt: at('2026-12-11T10:01:00Z'), fromMe: true },
  ];

  it('D116: says who sent each message, "Seen" under my latest, and offers a report on theirs', async () => {
    const { container } = renderWithIntl(
      <ChatThread
        view={{ messages, seen: true }}
        otherName="Alex"
        reportSlot={(id) => <button type="button">Report {id}</button>}
      />,
    );
    const list = screen.getByRole('list', { name: 'Messages with Alex' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('Alex');
    expect(items[1]!.textContent).toContain('You');
    expect(items[1]!.textContent).toContain('Seen');
    expect(screen.getByRole('button', { name: 'Report m1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Report m2' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('D116: no "Seen" when not allowed, and no report control without one', () => {
    renderWithIntl(<ChatThread view={{ messages, seen: false }} otherName="Alex" />);
    expect(screen.queryByText('Seen')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
