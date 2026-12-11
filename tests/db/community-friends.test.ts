import { randomUUID } from 'node:crypto';
import { containsLink } from '@getfit/domain';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  getCommunityAccess,
  getMemberPage,
  hideConversation,
  joinCommunity,
  listBlocked,
  listConversations,
  listDirectory,
  countUnread,
  openConversation,
  reportMember,
  sayHi,
  sendMessage,
  setMemberBlocked,
  updateCommunityProfile,
} from '../../apps/web/server/services/community';
import { handleExportRequest } from '../../apps/web/server/services/export';
import {
  ADULT_BIRTH_YEAR,
  asOwner,
  giveBadge,
  MINOR_BIRTH_YEAR,
  newMember,
  newUser,
  noTrack,
  realClock,
  THIS_YEAR,
} from './community-support';
import { anonClient, type TestUser } from './helpers';

// Community phase 1 · Friends (D111–D122) against local Supabase: joining, the directory's visibility rules, "Say hi",
// chat, the safeguards for minors, blocks, reports, the export, and RLS isolation for every new table (PRD §12). Each
// rule is checked through the services and, where a member could call the API directly, through the API too.

const users: TestUser[] = [];
// One at a time: members share conversations, so deleting two at once can deadlock on the same rows.
afterAll(async () => {
  for (const user of users) await user.remove();
});

const PERMISSION_DENIED = '42501';
const everyone = { q: '', filter: 'everyone' } as const;

const hi = (recipient: TestUser, body = 'Hi!') => ({
  conversationId: randomUUID(),
  messageId: randomUUID(),
  recipientId: recipient.id,
  body,
});
const msg = (conversationId: string, body = 'Hello') => ({
  conversationId,
  messageId: randomUUID(),
  body,
});

async function startChat(from: TestUser, to: TestUser) {
  const result = await sayHi(from.client, hi(to), noTrack);
  if (!result.ok) throw new Error(`say hi failed: ${result.error}`);
  return result.conversationId;
}

const ids = (members: { id: string }[] | null) => (members ?? []).map((m) => m.id);

describe('joining Community (D112, D113)', () => {
  it('D112: a user not in Community sees the join step, pre-filled with Profile’s birth year', async () => {
    const user = await newUser(users);
    await asOwner('update public.profiles set birth_year = 1990 where id = $1', [user.id]);
    expect(await getCommunityAccess(user.client, realClock)).toEqual({
      state: 'not_member',
      birthYear: 1990,
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it('D106 / D112: under 15 this year is refused, by the service and by the database', async () => {
    const user = await newUser(users);
    const tooYoung = {
      displayName: 'Kid',
      city: null,
      bio: null,
      birthYear: THIS_YEAR - 14,
      listed: false,
      acceptsNewConversations: true,
    };
    expect(await joinCommunity(user.client, tooYoung, realClock, noTrack)).toEqual({
      ok: false,
      error: 'too_young',
    });
    const direct = await user.client.rpc('join_community', {
      p_display_name: 'Kid',
      p_city: null as unknown as string,
      p_bio: null as unknown as string,
      p_birth_year: THIS_YEAR - 14,
      p_listed: false,
      p_accepts_new_conversations: true,
    });
    expect(direct.error?.code).toBe(PERMISSION_DENIED);
    await asOwner('update public.profiles set birth_year = $2 where id = $1', [
      user.id,
      THIS_YEAR - 13,
    ]);
    expect(await getCommunityAccess(user.client, realClock)).toEqual({ state: 'under_min' });
  });

  it('D112 / D113: joins once; a minor gets the safeguards; the analytics event carries no name', async () => {
    const user = await newUser(users);
    const trackEvent = vi.fn(noTrack);
    const input = {
      displayName: ' Sam ',
      city: 'Lyon',
      bio: '',
      birthYear: MINOR_BIRTH_YEAR,
      listed: false,
      acceptsNewConversations: true,
    };
    expect(await joinCommunity(user.client, input, realClock, trackEvent)).toEqual({ ok: true });
    expect(trackEvent).toHaveBeenCalledWith(
      { name: 'community_joined', properties: { listed: false } },
      user.id,
    );
    expect(await getCommunityAccess(user.client, realClock)).toMatchObject({
      state: 'member',
      band: 'minor',
      me: {
        displayName: 'Sam',
        city: 'Lyon',
        bio: null,
        listed: false,
        birthYear: MINOR_BIRTH_YEAR,
      },
    });
    expect(await joinCommunity(user.client, input, realClock, noTrack)).toEqual({
      ok: false,
      error: 'already_member',
    });
    expect(await joinCommunity(user.client, { ...input, birthYear: 'x' }, realClock)).toEqual({
      ok: false,
      error: 'invalid_input',
    });
  });

  it('D112: the birth year can’t be changed by the member, nor read by anyone else', async () => {
    const minor = await newMember(users, { birthYear: MINOR_BIRTH_YEAR, listed: true });
    const other = await newMember(users, { birthYear: MINOR_BIRTH_YEAR, listed: true });
    const update = await minor.client
      .from('community_ages')
      .update({ birth_year: ADULT_BIRTH_YEAR })
      .eq('user_id', minor.id);
    expect(update.error?.code).toBe(PERMISSION_DENIED);
    expect(
      (await other.client.from('community_ages').select('*').eq('user_id', minor.id)).data,
    ).toEqual([]);
    // The policies' helpers are outside the API, so nobody can ask for someone's age.
    const helper = await other.client.rpc(
      'community_is_minor' as never,
      { p_user: minor.id } as never,
    );
    expect(helper.error).not.toBeNull();
  });

  it('D113 / D114 / D120: the member edits their profile, directory choice and who can message', async () => {
    const user = await newMember(users);
    const change = {
      displayName: 'Robin',
      city: 'Nantes',
      bio: 'Trail runner',
      listed: false,
      acceptsNewConversations: false,
    };
    expect(await updateCommunityProfile(user.client, change)).toEqual({ ok: true });
    expect(await getCommunityAccess(user.client, realClock)).toMatchObject({
      state: 'member',
      me: { ...change, birthYear: ADULT_BIRTH_YEAR },
    });
    expect(await updateCommunityProfile(user.client, { ...change, displayName: 'R' })).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    const outsider = await newUser(users);
    expect(await updateCommunityProfile(outsider.client, change)).toEqual({
      ok: false,
      error: 'not_member',
    });
    expect(await updateCommunityProfile(anonClient(), change)).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
  });
});

describe('the directory (D113, D114, D117)', () => {
  it('D113: adults see listed adults only; minors see listed adults and listed minors; nobody sees hidden members', async () => {
    const adult = await newMember(users);
    const listedAdult = await newMember(users);
    const hiddenAdult = await newMember(users, { listed: false });
    const minor = await newMember(users, { birthYear: MINOR_BIRTH_YEAR, listed: true });
    const hiddenMinor = await newMember(users, { birthYear: MINOR_BIRTH_YEAR });

    const seenByAdult = ids(await listDirectory(adult.client, everyone));
    expect(seenByAdult).toContain(listedAdult.id);
    expect(seenByAdult).not.toContain(adult.id);
    for (const hidden of [hiddenAdult, minor, hiddenMinor])
      expect(seenByAdult).not.toContain(hidden.id);

    const seenByMinor = ids(await listDirectory(minor.client, everyone));
    expect(seenByMinor).toEqual(expect.arrayContaining([adult.id, listedAdult.id]));
    expect(seenByMinor).not.toContain(hiddenMinor.id);
    expect(seenByMinor).not.toContain(hiddenAdult.id);

    const otherMinor = await newMember(users, { birthYear: MINOR_BIRTH_YEAR });
    expect(ids(await listDirectory(otherMinor.client, everyone))).toContain(minor.id);

    // An adult can't reach a minor's row through the API either.
    const direct = await adult.client
      .from('community_members')
      .select('user_id')
      .eq('user_id', minor.id);
    expect(direct.data).toEqual([]);
    expect(await getMemberPage(adult.client, minor.id, realClock)).toBeNull();
  });

  it('D113: someone who hasn’t joined Community sees nobody', async () => {
    await newMember(users);
    const outsider = await newUser(users);
    expect(await listDirectory(outsider.client, everyone)).toEqual([]);
    expect(await listDirectory(anonClient(), everyone)).toBeNull();
  });

  it('D114: search by name, and the Coaches filter keeps members with a Coach badge', async () => {
    const viewer = await newMember(users);
    const tag = randomUUID().slice(0, 8);
    const coach = await newMember(users, { displayName: `Coach ${tag}` });
    const runner = await newMember(users, { displayName: `Runner ${tag}` });
    await giveBadge(coach, 'coach');

    expect(ids(await listDirectory(viewer.client, { q: tag, filter: 'everyone' })).sort()).toEqual(
      [coach.id, runner.id].sort(),
    );
    const coaches = await listDirectory(viewer.client, { q: tag, filter: 'coaches' });
    expect(coaches).toEqual([
      { id: coach.id, displayName: `Coach ${tag}`, city: null, bio: null, badges: ['coach'] },
    ]);
    // `%` is searched for literally, not as a wildcard.
    expect(await listDirectory(viewer.client, { q: '%', filter: 'everyone' })).toEqual([]);
  });

  it('D117: a block hides both members from each other, and only the blocker sees it', async () => {
    const blocker = await newMember(users, { displayName: 'Blocker' });
    const blocked = await newMember(users);
    expect(await setMemberBlocked(blocker.client, { memberId: blocked.id, blocked: true })).toEqual(
      {
        ok: true,
      },
    );
    expect(ids(await listDirectory(blocker.client, everyone))).not.toContain(blocked.id);
    expect(ids(await listDirectory(blocked.client, everyone))).not.toContain(blocker.id);
    expect((await blocked.client.from('blocks').select('*')).data).toEqual([]);
    // The blocker can still find whom they blocked, to unblock them.
    const [entry] = (await listBlocked(blocker.client)) ?? [];
    expect(entry).toEqual({ id: blocked.id, displayName: expect.stringMatching(/^Member /) });
    expect((await getMemberPage(blocker.client, blocked.id, realClock))?.blockedByMe).toBe(true);
    expect(await getMemberPage(blocked.client, blocker.id, realClock)).toBeNull();

    expect(
      await setMemberBlocked(blocker.client, { memberId: blocked.id, blocked: false }),
    ).toEqual({
      ok: true,
    });
    expect(ids(await listDirectory(blocked.client, everyone))).toContain(blocker.id);
    expect(await setMemberBlocked(blocker.client, { memberId: blocker.id, blocked: true })).toEqual(
      {
        ok: false,
        error: 'invalid_input',
      },
    );
    // A block made in someone else's name is refused.
    const forged = await blocked.client
      .from('blocks')
      .insert({ blocker_id: blocker.id, blocked_id: blocked.id });
    expect(forged.error?.code).toBe(PERMISSION_DENIED);
  });

  it('D115: a member page tells a new account when it can say hi', async () => {
    const fresh = await newMember(users, { fresh: true });
    const other = await newMember(users);
    const page = await getMemberPage(fresh.client, other.id, realClock);
    expect(page?.canSayHiFrom).toBeInstanceOf(Date);
    expect(page).toMatchObject({
      conversationId: null,
      blockedByMe: false,
      acceptsNewConversations: true,
    });
    expect(await getMemberPage(fresh.client, fresh.id, realClock)).toBeNull();
    expect(await getMemberPage(fresh.client, 'not-an-id', realClock)).toBeNull();
  });
});

describe('Say hi (D115, D117, D120)', () => {
  it('D115: an adult says hi to an adult; the event carries the conversation ID only; a retry changes nothing', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const input = hi(b);
    const trackEvent = vi.fn(noTrack);
    expect(await sayHi(a.client, input, trackEvent)).toEqual({
      ok: true,
      conversationId: input.conversationId,
    });
    expect(trackEvent).toHaveBeenCalledWith(
      { name: 'hi_sent', properties: { conversation_id: input.conversationId } },
      a.id,
    );
    expect(await sayHi(a.client, input, noTrack)).toMatchObject({ ok: true });
    expect(
      (await openConversation(a.client, input.conversationId, realClock))?.messages,
    ).toHaveLength(1);
    // One conversation per pair, whoever starts it.
    expect(await sayHi(b.client, hi(a), noTrack)).toEqual({ ok: false, error: 'exists' });
    expect((await getMemberPage(a.client, b.id, realClock))?.conversationId).toBe(
      input.conversationId,
    );
  });

  it('D115: an adult can never say hi to a minor first; a minor can say hi to an adult', async () => {
    const adult = await newMember(users);
    const minor = await newMember(users, { birthYear: MINOR_BIRTH_YEAR, listed: true });
    expect(await sayHi(adult.client, hi(minor), noTrack)).toEqual({
      ok: false,
      error: 'minor_protected',
    });
    expect(await sayHi(minor.client, hi(adult), noTrack)).toMatchObject({ ok: true });
    // Then the adult sees the minor's name in the chat, and can reply.
    const [chat] = (await listConversations(adult.client)) ?? [];
    expect(chat?.other?.id).toBe(minor.id);
    expect(chat?.isRequest).toBe(true);
    expect(await sendMessage(adult.client, msg(chat!.id, 'Hi, welcome!'), noTrack)).toEqual({
      ok: true,
    });
  });

  it('D117 / D120: "nobody", a block either way and an unknown member all read "unavailable"', async () => {
    const a = await newMember(users);
    const closed = await newMember(users, { acceptsNewConversations: false });
    const blocker = await newMember(users);
    await setMemberBlocked(blocker.client, { memberId: a.id, blocked: true });
    for (const target of [closed, blocker]) {
      expect(await sayHi(a.client, hi(target), noTrack)).toEqual({
        ok: false,
        error: 'unavailable',
      });
    }
    const outsider = await newUser(users);
    expect(await sayHi(a.client, hi(outsider), noTrack)).toEqual({
      ok: false,
      error: 'unavailable',
    });
  });

  it('D115: a new account waits 24 hours; a non-member can’t say hi; nobody says hi to themselves', async () => {
    const fresh = await newMember(users, { fresh: true });
    const b = await newMember(users);
    expect(await sayHi(fresh.client, hi(b), noTrack)).toEqual({
      ok: false,
      error: 'account_too_new',
    });
    const outsider = await newUser(users);
    expect(await sayHi(outsider.client, hi(b), noTrack)).toEqual({
      ok: false,
      error: 'not_member',
    });
    expect(await sayHi(b.client, hi(b), noTrack)).toEqual({ ok: false, error: 'self' });
    expect(await sayHi(b.client, { ...hi(fresh), body: ' ' }, noTrack)).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    expect(await sayHi(anonClient(), hi(b), noTrack)).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
  });
});

describe('chat (D115, D116, D119)', () => {
  it('D115: before a reply, the member who said hi sends 3 messages at most; the first reply lifts it and is tracked once', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const id = await startChat(a, b);
    expect(await sendMessage(a.client, msg(id), noTrack)).toEqual({ ok: true });
    expect(await sendMessage(a.client, msg(id), noTrack)).toEqual({ ok: true });
    expect(await sendMessage(a.client, msg(id), noTrack)).toEqual({
      ok: false,
      error: 'awaiting_reply',
    });
    expect((await openConversation(a.client, id, realClock))?.waitingForReply).toBe(true);

    const trackEvent = vi.fn(noTrack);
    expect(await sendMessage(b.client, msg(id, 'Hey!'), trackEvent)).toEqual({ ok: true });
    expect(trackEvent).toHaveBeenCalledWith(
      { name: 'chat_accepted', properties: { conversation_id: id } },
      b.id,
    );
    expect(await sendMessage(b.client, msg(id, 'Again'), trackEvent)).toEqual({ ok: true });
    expect(trackEvent).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i += 1) {
      expect(await sendMessage(a.client, msg(id), noTrack)).toEqual({ ok: true });
    }
  });

  it('D116: no links in a chat with a minor, and no read receipts; links and "Seen" are fine between adults', async () => {
    const adult = await newMember(users);
    const minor = await newMember(users, { birthYear: MINOR_BIRTH_YEAR });
    const withMinor = await startChat(minor, adult);
    expect(await sendMessage(adult.client, msg(withMinor, 'see www.example.com'), noTrack)).toEqual(
      {
        ok: false,
        error: 'link_with_minor',
      },
    );
    expect(
      await sayHi(minor.client, hi(await newMember(users), 'https://x.test'), noTrack),
    ).toEqual({
      ok: false,
      error: 'link_with_minor',
    });
    expect(await sendMessage(adult.client, msg(withMinor, 'Nice run!'), noTrack)).toEqual({
      ok: true,
    });
    await openConversation(adult.client, withMinor, realClock);
    const minorView = await openConversation(minor.client, withMinor, realClock);
    expect(minorView).toMatchObject({ safeguarded: true, seen: false });

    const other = await newMember(users);
    const adults = await startChat(adult, other);
    expect(await sendMessage(other.client, msg(adults, 'my site: coach.fr'), noTrack)).toEqual({
      ok: true,
    });
    await openConversation(other.client, adults, realClock);
    expect(await openConversation(adult.client, adults, realClock)).toMatchObject({
      safeguarded: false,
    });
    // "Seen": the other read up to my latest message.
    expect(await sendMessage(adult.client, msg(adults, 'ok'), noTrack)).toEqual({ ok: true });
    await openConversation(other.client, adults, realClock);
    expect((await openConversation(adult.client, adults, realClock))?.seen).toBe(true);
  });

  it('D116: the database’s link test agrees with the domain’s', async () => {
    const cases = [
      'see https://example.com',
      'go to www.getfit.test',
      'mon site: coach-paris.fr',
      'write me at name.surname@mail.com',
      'Hi! Ran 7.5 km today',
      'Pace 7:20 /km, 1.2 pull-ups?',
      'v2.0 done',
    ];
    const rows = await asOwner(
      'select t, private.community_contains_link(t) as link from unnest($1::text[]) as t',
      [cases],
    );
    expect(rows.map((r) => r.link)).toEqual(cases.map(containsLink));
  });

  it('D117: a block either way stops messages; a member outside the conversation can neither read nor send', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const id = await startChat(a, b);
    await sendMessage(b.client, msg(id), noTrack);
    await setMemberBlocked(b.client, { memberId: a.id, blocked: true });
    expect(await sendMessage(a.client, msg(id), noTrack)).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(await sendMessage(b.client, msg(id), noTrack)).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect((await openConversation(b.client, id, realClock))?.blockedByMe).toBe(true);

    const outsider = await newMember(users);
    expect(await openConversation(outsider.client, id, realClock)).toBeNull();
    expect(await sendMessage(outsider.client, msg(id), noTrack)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(
      (await outsider.client.from('messages').select('id').eq('conversation_id', id)).data,
    ).toEqual([]);
    expect(
      (await outsider.client.from('conversation_members').select('*').eq('conversation_id', id))
        .data,
    ).toEqual([]);
    // Messages are written only through the functions: no direct insert, even as oneself.
    const direct = await a.client
      .from('messages')
      .insert({ id: randomUUID(), conversation_id: id, sender_id: a.id, body: 'sneaky' } as never);
    expect(direct.error?.code).toBe(PERMISSION_DENIED);
    // A member changes only their own read state.
    const forged = await outsider.client
      .from('conversation_members')
      .update({ hidden_at: new Date().toISOString() })
      .eq('conversation_id', id)
      .select();
    expect(forged.data).toEqual([]);
  });

  it('D119: the list shows unread and requests; deleting from my side hides it until a newer message', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const id = await startChat(a, b);
    const [request] = (await listConversations(b.client)) ?? [];
    expect(request).toMatchObject({
      id,
      unread: true,
      isRequest: true,
      preview: 'Hi!',
      previewFromMe: false,
    });
    expect(await countUnread(b.client)).toBe(1);
    const [mine] = (await listConversations(a.client)) ?? [];
    expect(mine).toMatchObject({ unread: false, awaitingReply: true, previewFromMe: true });

    await openConversation(b.client, id, realClock);
    expect(await countUnread(b.client)).toBe(0);

    expect(await hideConversation(b.client, { conversationId: id }, realClock)).toEqual({
      ok: true,
    });
    expect(await listConversations(b.client)).toEqual([]);
    expect((await openConversation(b.client, id, realClock))?.messages).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await sendMessage(a.client, msg(id, 'Still there?'), noTrack);
    const [back] = (await listConversations(b.client)) ?? [];
    expect(back).toMatchObject({ id, preview: 'Still there?' });
    expect((await openConversation(b.client, id, realClock))?.messages.map((m) => m.body)).toEqual([
      'Still there?',
    ]);
    expect(await hideConversation(b.client, { conversationId: 'x' }, realClock)).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    expect(await hideConversation(anonClient(), { conversationId: id }, realClock)).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
  });
});

describe('reports (D118)', () => {
  it('D118: a member reports a member or one of their messages; the review keeps a copy of the message', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const id = await startChat(a, b);
    const [message] = (await openConversation(b.client, id, realClock))!.messages;
    const report = {
      id: randomUUID(),
      memberId: a.id,
      messageId: message!.id,
      reason: 'harassment',
      note: 'Rude',
    };
    const trackEvent = vi.fn(noTrack);
    expect(await reportMember(b.client, report, trackEvent)).toEqual({ ok: true });
    expect(trackEvent).toHaveBeenCalledWith(
      {
        name: 'community_report_filed',
        properties: { report_id: report.id, reason: 'harassment' },
      },
      b.id,
    );
    expect(await reportMember(b.client, report, noTrack)).toEqual({ ok: true });
    const rows = await asOwner('select * from public.reports where reporter_id = $1', [b.id]);
    expect(rows).toEqual([
      expect.objectContaining({
        reported_user_id: a.id,
        message_excerpt: 'Hi!',
        reason: 'harassment',
        status: 'open',
      }),
    ]);
    // The reported member never sees the report.
    expect((await a.client.from('reports').select('*')).data).toEqual([]);
    expect(
      await reportMember(
        b.client,
        { id: randomUUID(), memberId: a.id, messageId: null, reason: 'spam', note: null },
        noTrack,
      ),
    ).toEqual({ ok: true });
  });

  it('D118: a message the reporter can’t read, or reporting oneself, is refused', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const id = await startChat(a, b);
    const [message] = (await openConversation(a.client, id, realClock))!.messages;
    const outsider = await newMember(users);
    const report = {
      id: randomUUID(),
      memberId: a.id,
      messageId: message!.id,
      reason: 'spam',
      note: null,
    };
    expect(await reportMember(outsider.client, report, noTrack)).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    expect(await reportMember(a.client, { ...report, messageId: null }, noTrack)).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    expect(await reportMember(anonClient(), report, noTrack)).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
  });
});

describe('deleting an account (D122) and the export (D92)', () => {
  it('D122: the other member keeps the conversation with "Deleted member" and can’t send', async () => {
    const a = await newMember(users);
    const leaving = await newMember(users);
    const id = await startChat(a, leaving);
    await sendMessage(leaving.client, msg(id, 'Bye'), noTrack);
    await asOwner('delete from auth.users where id = $1', [leaving.id]);
    users.splice(users.indexOf(leaving), 1);
    const view = await openConversation(a.client, id, realClock);
    expect(view).toMatchObject({ other: null, otherGone: true });
    expect(view?.messages.map((m) => m.body)).toEqual(['Hi!']);
    expect(await sendMessage(a.client, msg(id), noTrack)).toEqual({
      ok: false,
      error: 'unavailable',
    });
    const [summary] = (await listConversations(a.client)) ?? [];
    expect(summary?.other).toBeNull();
  });

  it('D122: the export holds the member’s own community rows and the messages they sent, not the other’s', async () => {
    const a = await newMember(users);
    const b = await newMember(users);
    const id = await startChat(a, b);
    await sendMessage(b.client, msg(id, 'Their words'), noTrack);
    await setMemberBlocked(a.client, { memberId: (await newMember(users)).id, blocked: true });
    const answer = await handleExportRequest(a.client, realClock);
    if (answer.status !== 200) throw new Error('export failed');
    const { tables } = JSON.parse(strFromU8(unzipSync(answer.bytes)['export.json']!)) as {
      tables: Record<string, Record<string, unknown>[]>;
    };
    expect(tables.community_members!.map((r) => r.user_id)).toEqual([a.id]);
    expect(tables.community_ages!.map((r) => r.user_id)).toEqual([a.id]);
    expect(tables.conversations!.map((r) => r.id)).toEqual([id]);
    expect(tables.conversation_members!.map((r) => r.user_id)).toEqual([a.id]);
    expect(tables.messages!.map((r) => r.body)).toEqual(['Hi!']);
    expect(tables.blocks).toHaveLength(1);
  });
});
