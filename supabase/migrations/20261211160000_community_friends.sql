-- Community phase 1 · Friends (D111–D122): the member directory, one-to-one chat, blocks and reports.
--
-- These are the first tables whose rows more than one person can read, so they don't follow the owner-only pattern:
-- each policy below says exactly who can read and write what. The rules themselves live in the domain
-- (packages/domain/src/community); the policies and functions here are their last line (AGENTS §12), so a member who
-- calls the API directly with their own session still can't break them. RLS is enabled in this same migration
-- (AGENTS §6), and tests/db/community-*.test.ts cover every policy.
--
-- Every table cascades from profiles, so deleting an account (D93) removes the member's profile, messages, blocks and
-- reports; a conversation stays for the other member, who sees "Deleted member" (D122).

create type public.badge_kind as enum ('coach', 'gym_owner', 'seller');
create type public.report_reason as enum ('spam', 'harassment', 'inappropriate', 'minor_safety', 'scam', 'other');
create type public.report_status as enum ('open', 'closed');

-- ---------------------------------------------------------------------------
-- community_members: the public profile (D114), the directory choice (D113) and who can message (D120)
-- ---------------------------------------------------------------------------

create table public.community_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  display_name text not null
    constraint community_members_display_name_length check (char_length(btrim(display_name)) between 2 and 40),
  city text
    constraint community_members_city_length check (city is null or char_length(btrim(city)) between 1 and 60),
  bio text
    constraint community_members_bio_length check (bio is null or char_length(btrim(bio)) between 1 and 280),
  -- D113: in the directory or not.
  listed boolean not null,
  -- D120: "Who can message me": everyone (true) or nobody (false). Existing conversations go on either way.
  accepts_new_conversations boolean not null default true,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger community_members_set_updated_at
  before update on public.community_members
  for each row execute function public.set_updated_at();

-- D112: the birth year given when joining, in its own owner-only table so no other member can read it (D114). The member
-- can't change it (no update grant), so a minor can't remove the safeguards by editing it. Profile's own birth year
-- (D35) stays separate and editable.
create table public.community_ages (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  birth_year integer not null constraint community_ages_birth_year check (birth_year between 1900 and 2100),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- badges: Coach, Gym owner, Seller. Granted by admins from phase 2; read by every member (D114).
-- ---------------------------------------------------------------------------

create table public.badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.badge_kind not null,
  granted_at timestamptz not null default now(),
  -- A coach's carte professionnelle expires (spec, phase 2); null for the others.
  expires_at timestamptz,
  primary key (user_id, kind)
);

-- ---------------------------------------------------------------------------
-- conversations and their per-member state (D115, D119)
-- ---------------------------------------------------------------------------

create table public.conversations (
  -- Made on the device (AGENTS §6), so a retried "Say hi" never starts two conversations.
  id uuid primary key,
  -- Set to null when that member deletes their account (D122): the other member keeps the conversation.
  initiator_id uuid references public.profiles (id) on delete set null,
  recipient_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  last_message_sender_id uuid references public.profiles (id) on delete set null,
  -- D115: when the recipient first replied; until then the initiator sends at most 3 messages.
  replied_at timestamptz,
  constraint conversations_two_members check (initiator_id is null or recipient_id is null or initiator_id <> recipient_id)
);

-- One conversation per pair of members, whoever started it.
create unique index conversations_one_per_pair
  on public.conversations (least(initiator_id, recipient_id), greatest(initiator_id, recipient_id))
  where initiator_id is not null and recipient_id is not null;
create index conversations_initiator_idx on public.conversations (initiator_id);
create index conversations_recipient_idx on public.conversations (recipient_id);
create index conversations_last_sender_idx on public.conversations (last_message_sender_id);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz,
  -- D119: deleted from this member's side.
  hidden_at timestamptz,
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx on public.conversation_members (user_id);

-- ---------------------------------------------------------------------------
-- messages: text only (D116)
-- ---------------------------------------------------------------------------

create table public.messages (
  -- Made on the device (AGENTS §6): a retried send never duplicates.
  id uuid primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null constraint messages_body_length check (char_length(btrim(body)) between 1 and 2000),
  sent_at timestamptz not null default now()
);

create index messages_conversation_sent_idx on public.messages (conversation_id, sent_at desc);
create index messages_sender_idx on public.messages (sender_id);

-- ---------------------------------------------------------------------------
-- blocks (D117) and reports (D118)
-- ---------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.reports (
  -- Made on the device (AGENTS §6).
  id uuid primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  -- Kept as null if the reported member deletes their account; the excerpt stays for the review (D118).
  reported_user_id uuid references public.profiles (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  -- D118: a copy of the reported message, made by the database, so the review sees what was sent.
  message_excerpt text,
  reason public.report_reason not null,
  note text constraint reports_note_length check (note is null or char_length(btrim(note)) between 1 and 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now()
);

create index reports_reporter_idx on public.reports (reporter_id);
create index reports_reported_idx on public.reports (reported_user_id);
create index reports_message_idx on public.reports (message_id);
create index reports_status_created_idx on public.reports (status, created_at);

-- ---------------------------------------------------------------------------
-- Helper functions for the policies, in a `private` schema the API doesn't expose: a member can't call them directly to
-- learn someone's age or whether they were blocked. Security definer, so they can look at rows the caller can't read
-- (a block made by the other member, their birth year).
-- ---------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- D112 (last line): the member's age this year, in their own time zone. Null when not a member.
create function private.community_age_this_year(p_user uuid) returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select extract(year from (now() at time zone p.timezone))::integer - a.birth_year
  from public.community_ages a
  join public.profiles p on p.id = a.user_id
  where a.user_id = p_user;
$$;

-- D112: the safeguards apply while the member reaches 18 or less this year.
create function private.community_is_minor(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.community_age_this_year(p_user) <= 18, false);
$$;

create function private.is_community_member(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.community_members where user_id = p_user);
$$;

-- D117: a block in either direction.
create function private.community_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

create function private.community_share_conversation(p_a uuid, p_b uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations
    where (initiator_id = p_a and recipient_id = p_b) or (initiator_id = p_b and recipient_id = p_a)
  );
$$;

create function private.is_conversation_member(p_conversation uuid, p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations
    where id = p_conversation and (initiator_id = p_user or recipient_id = p_user)
  );
$$;

-- D116 (last line): the same link test as the domain's containsLink (packages/domain/src/community/links.ts);
-- tests/db/community-chat.test.ts checks both agree on the same cases.
create function private.community_contains_link(p_text text) returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_text ~* '(https?|ftp)://'
    or p_text ~* '\mwww\.'
    or p_text ~* '[[:alnum:]_.+-]+@[[:alnum:]_-]+\.[a-z]{2,}'
    or p_text ~* '\m[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|fr|io|co|me|info|biz|app|xyz|be|ch|ca|uk|de|es|it|eu|ly|gg|tv|link|shop|store|site|online)\M';
$$;

-- D116: a chat with a minor in it (either member) has the safeguards: no links, no read receipts.
create function private.conversation_safeguarded(p_conversation uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.community_is_minor(initiator_id) or private.community_is_minor(recipient_id)
     from public.conversations where id = p_conversation),
    false
  );
$$;

-- D115–D117 (last line): why p_sender may not send p_body in p_conversation now, or null when they may. The reasons
-- match the domain's SendRefusal (packages/domain/src/community/contact.ts).
create function private.community_send_refusal(p_conversation uuid, p_sender uuid, p_body text) returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conversation public.conversations;
  v_other uuid;
  v_sent integer;
begin
  select * into v_conversation from public.conversations where id = p_conversation;
  if not found or p_sender is null then
    return 'not_found';
  end if;
  if v_conversation.initiator_id = p_sender then
    v_other := v_conversation.recipient_id;
  elsif v_conversation.recipient_id = p_sender then
    v_other := v_conversation.initiator_id;
  else
    return 'not_found';
  end if;
  -- D122: the other member deleted their account. D117: a block either way.
  if v_other is null or private.community_blocked_between(p_sender, v_other) then
    return 'unavailable';
  end if;
  -- D115: at most 3 messages from the initiator before the first reply.
  if v_conversation.initiator_id = p_sender and v_conversation.replied_at is null then
    select count(*) into v_sent from public.messages
    where conversation_id = p_conversation and sender_id = p_sender;
    if v_sent >= 3 then
      return 'awaiting_reply';
    end if;
  end if;
  -- D116: no links in a chat with a minor.
  if private.conversation_safeguarded(p_conversation) and private.community_contains_link(p_body) then
    return 'link_with_minor';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- A new message moves the conversation up the list and records the first reply (D115).
create function private.on_message_inserted() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations c
  set last_message_at = new.sent_at,
      last_message_sender_id = new.sender_id,
      replied_at = case
        when c.replied_at is null and new.sender_id = c.recipient_id then new.sent_at
        else c.replied_at
      end
  where c.id = new.conversation_id;
  -- The sender has read their own conversation up to their message.
  update public.conversation_members
  set last_read_at = new.sent_at
  where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end;
$$;

create trigger messages_after_insert
  after insert on public.messages
  for each row execute function private.on_message_inserted();

-- D122: once both members have deleted their accounts, the conversation goes too (its messages with it).
create function private.on_conversation_member_gone() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.initiator_id is null and new.recipient_id is null then
    delete from public.conversations where id = new.id;
  end if;
  return null;
end;
$$;

create trigger conversations_after_member_gone
  after update of initiator_id, recipient_id on public.conversations
  for each row execute function private.on_conversation_member_gone();

-- D118: a report keeps a copy of the message it is about, and the message must be one the reporter could read.
create function private.on_report_inserted() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  if new.message_id is not null then
    select * into v_message from public.messages where id = new.message_id;
    if not found or not private.is_conversation_member(v_message.conversation_id, new.reporter_id) then
      raise exception 'reports: unknown message' using errcode = '42501';
    end if;
    new.message_excerpt := v_message.body;
    new.reported_user_id := v_message.sender_id;
  end if;
  return new;
end;
$$;

create trigger reports_before_insert
  before insert on public.reports
  for each row execute function private.on_report_inserted();


-- ---------------------------------------------------------------------------
-- start_conversation: "Say hi" (D115). The conversation, both members' rows and the first message, in one go.
-- ---------------------------------------------------------------------------

-- Refusals raise P0001 with a fixed message the service maps to a reason; nothing else about the other member leaks.
create function public.start_conversation(
  p_conversation_id uuid,
  p_recipient_id uuid,
  p_message_id uuid,
  p_body text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_existing public.conversations;
  v_recipient public.community_members;
  v_created_at timestamptz;
begin
  if v_me is null then
    raise exception 'start_conversation: not signed in' using errcode = '28000';
  end if;
  if p_conversation_id is null or p_recipient_id is null or p_message_id is null or p_body is null then
    raise exception 'start_conversation: invalid input' using errcode = '22023';
  end if;

  -- A retry of the same "Say hi" changes nothing.
  select * into v_existing from public.conversations where id = p_conversation_id;
  if found then
    if v_existing.initiator_id = v_me and v_existing.recipient_id = p_recipient_id then
      return;
    end if;
    raise exception 'community: exists' using errcode = 'P0001';
  end if;

  if not private.is_community_member(v_me) then
    raise exception 'community: not_member' using errcode = 'P0001';
  end if;
  if p_recipient_id = v_me then
    raise exception 'community: self' using errcode = 'P0001';
  end if;
  if private.community_share_conversation(v_me, p_recipient_id) then
    raise exception 'community: exists' using errcode = 'P0001';
  end if;

  select * into v_recipient from public.community_members where user_id = p_recipient_id;
  -- D117 / D120: "unavailable" covers no such member, a block either way and "nobody", so a blocked member isn't told.
  if not found
     or not v_recipient.accepts_new_conversations
     or private.community_blocked_between(v_me, p_recipient_id) then
    raise exception 'community: unavailable' using errcode = 'P0001';
  end if;
  -- D115: an adult never says hi to a minor first.
  if not private.community_is_minor(v_me) and private.community_is_minor(p_recipient_id) then
    raise exception 'community: minor_protected' using errcode = 'P0001';
  end if;
  -- D115: a new account waits 24 hours.
  select created_at into v_created_at from public.profiles where id = v_me;
  if v_created_at > now() - interval '24 hours' then
    raise exception 'community: account_too_new' using errcode = 'P0001';
  end if;
  -- D116.
  if (private.community_is_minor(v_me) or private.community_is_minor(p_recipient_id))
     and private.community_contains_link(p_body) then
    raise exception 'community: link_with_minor' using errcode = 'P0001';
  end if;

  insert into public.conversations (id, initiator_id, recipient_id) values (p_conversation_id, v_me, p_recipient_id);
  insert into public.conversation_members (conversation_id, user_id)
  values (p_conversation_id, v_me), (p_conversation_id, p_recipient_id);
  insert into public.messages (id, conversation_id, sender_id, body)
  values (p_message_id, p_conversation_id, v_me, p_body);
end;
$$;

revoke all on function public.start_conversation(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.start_conversation(uuid, uuid, uuid, text) to authenticated;

-- Sending a message (D115–D117). Refusals raise P0001 with a fixed reason, as start_conversation does. A retry with the
-- same message ID changes nothing.
create function public.send_message(p_message_id uuid, p_conversation_id uuid, p_body text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_existing public.messages;
  v_refusal text;
begin
  if v_me is null then
    raise exception 'send_message: not signed in' using errcode = '28000';
  end if;
  if p_message_id is null or p_conversation_id is null or p_body is null then
    raise exception 'send_message: invalid input' using errcode = '22023';
  end if;
  select * into v_existing from public.messages where id = p_message_id;
  if found then
    if v_existing.sender_id = v_me and v_existing.conversation_id = p_conversation_id then
      return;
    end if;
    raise exception 'community: not_found' using errcode = 'P0001';
  end if;
  v_refusal := private.community_send_refusal(p_conversation_id, v_me, p_body);
  if v_refusal is not null then
    raise exception 'community: %', v_refusal using errcode = 'P0001';
  end if;
  insert into public.messages (id, conversation_id, sender_id, body)
  values (p_message_id, p_conversation_id, v_me, p_body);
end;
$$;

revoke all on function public.send_message(uuid, uuid, text) from public, anon;
grant execute on function public.send_message(uuid, uuid, text) to authenticated;

-- D116: whether a conversation has the safeguards, for its two members only (null for anyone else).
create function public.conversation_safeguarded(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.is_conversation_member(p_conversation_id, (select auth.uid()))
      then private.conversation_safeguarded(p_conversation_id)
  end;
$$;

revoke all on function public.conversation_safeguarded(uuid) from public, anon;
grant execute on function public.conversation_safeguarded(uuid) to authenticated;

-- D112 / D113: joining Community: the birth year (owner-only) and the public profile, in one transaction. Security
-- invoker: the insert policies check the age and the owner.
create function public.join_community(
  p_display_name text,
  p_city text,
  p_bio text,
  p_birth_year integer,
  p_listed boolean,
  p_accepts_new_conversations boolean
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    raise exception 'join_community: not signed in' using errcode = '28000';
  end if;
  insert into public.community_ages (user_id, birth_year) values (v_me, p_birth_year);
  insert into public.community_members (user_id, display_name, city, bio, listed, accepts_new_conversations)
  values (v_me, p_display_name, p_city, p_bio, p_listed, p_accepts_new_conversations);
end;
$$;

revoke all on function public.join_community(text, text, text, integer, boolean, boolean) from public, anon;
grant execute on function public.join_community(text, text, text, integer, boolean, boolean) to authenticated;

-- The last message of each conversation, for the list (D119). Security invoker: RLS applies.
create function public.latest_messages(p_conversation_ids uuid[])
returns setof public.messages
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (conversation_id) *
  from public.messages
  where conversation_id = any (p_conversation_ids)
  order by conversation_id, sent_at desc;
$$;

revoke all on function public.latest_messages(uuid[]) from public, anon;
grant execute on function public.latest_messages(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security (AGENTS §6, PRD §12)
-- ---------------------------------------------------------------------------

alter table public.community_members enable row level security;
alter table public.community_ages enable row level security;
alter table public.badges enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;

revoke all on table
  public.community_members, public.community_ages, public.badges, public.conversations, public.conversation_members, public.messages,
  public.blocks, public.reports
from anon, authenticated, public;

-- community_members. D113: my own row; anyone I share a conversation with (so a chat always shows a name, even with a
-- hidden member); anyone I blocked; and, for a member of Community, the listed members the directory rules allow, with no block either
-- way: listed adults for everyone, listed minors for minors only.
create policy community_members_select on public.community_members
  for select to authenticated using (
    user_id = (select auth.uid())
    or private.community_share_conversation((select auth.uid()), user_id)
    -- D117 / D120: the members I blocked, so I can find them again to unblock (the directory leaves them out).
    or exists (
      select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = user_id
    )
    or (
      listed
      and private.is_community_member((select auth.uid()))
      and not private.community_blocked_between((select auth.uid()), user_id)
      and (not private.community_is_minor(user_id) or private.community_is_minor((select auth.uid())))
    )
  );
-- D112: joining needs the birth year first (join_community inserts both).
create policy community_members_insert_own on public.community_members
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.community_ages a where a.user_id = (select auth.uid()))
  );
create policy community_members_update_own on public.community_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select on table public.community_members to authenticated;
grant insert (user_id, display_name, city, bio, listed, accepts_new_conversations)
  on table public.community_members to authenticated;
grant update (display_name, city, bio, listed, accepts_new_conversations)
  on table public.community_members to authenticated;

-- community_ages. D112 / D114: the owner reads their own; nobody else. Joining needs 15 or over this year, in the
-- member's own time zone (D106). No update or delete grant: it is set once.
create policy community_ages_select_own on public.community_ages
  for select to authenticated using (user_id = (select auth.uid()));
create policy community_ages_insert_own on public.community_ages
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and extract(year from (now() at time zone (select p.timezone from public.profiles p where p.id = user_id)))::integer
        - birth_year >= 15
  );
grant select on table public.community_ages to authenticated;
grant insert (user_id, birth_year) on table public.community_ages to authenticated;

-- badges: read by every signed-in user; written only by admins (phase 2), never through a member's session.
create policy badges_select on public.badges for select to authenticated using (true);
grant select on table public.badges to authenticated;

-- conversations: the two members read it; it is created only by start_conversation and updated by the trigger.
create policy conversations_select_member on public.conversations
  for select to authenticated using (
    initiator_id = (select auth.uid()) or recipient_id = (select auth.uid())
  );
grant select on table public.conversations to authenticated;

-- conversation_members: both rows are read by the two members (for "Seen", D116); each member changes only their own
-- read and hidden times.
create policy conversation_members_select on public.conversation_members
  for select to authenticated using (private.is_conversation_member(conversation_id, (select auth.uid())));
create policy conversation_members_update_own on public.conversation_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select on table public.conversation_members to authenticated;
grant update (last_read_at, hidden_at) on table public.conversation_members to authenticated;

-- messages: the two members read them. They are written only by start_conversation and send_message, which apply the
-- rules; no insert grant, so `sent_at` is always the database's.
create policy messages_select_member on public.messages
  for select to authenticated using (private.is_conversation_member(conversation_id, (select auth.uid())));
grant select on table public.messages to authenticated;

-- blocks: only the blocker sees and changes their blocks (D117: the blocked member is not told).
create policy blocks_select_own on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy blocks_insert_own on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy blocks_delete_own on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));
grant select, insert, delete on table public.blocks to authenticated;

-- reports: a member files and reads their own; admins handle them from phase 2 (AL reads them in the dashboard until
-- then). The status is set by the database, not by the reporter.
create policy reports_select_own on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()));
create policy reports_insert_own on public.reports
  for insert to authenticated with check (
    reporter_id = (select auth.uid())
    and (reported_user_id is null or reported_user_id <> (select auth.uid()))
  );
grant select on table public.reports to authenticated;
grant insert (id, reporter_id, reported_user_id, message_id, reason, note) on table public.reports to authenticated;

-- The helpers are called by the policies as the signed-in user; the `private` schema keeps them out of the API.
revoke all on all functions in schema private from public, anon;
grant execute on function
  private.community_age_this_year(uuid), private.community_is_minor(uuid), private.is_community_member(uuid),
  private.community_blocked_between(uuid, uuid), private.community_share_conversation(uuid, uuid),
  private.is_conversation_member(uuid, uuid), private.community_contains_link(text)
to authenticated;
revoke execute on function
  private.on_message_inserted(), private.on_report_inserted(), private.on_conversation_member_gone()
from authenticated;

comment on table public.community_members is 'D113/D114: the public profile and directory choice. Shared reads.';
comment on table public.conversations is 'D115: a one-to-one chat; created by start_conversation().';
comment on table public.messages is 'D116: text messages; never sent to analytics or logs (AGENTS §12).';
comment on table public.blocks is 'D117: blocks, seen only by the blocker.';
comment on table public.reports is 'D118: reports of members and messages, handled by admins.';
