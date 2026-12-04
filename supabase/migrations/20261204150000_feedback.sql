-- P4-13 · beta feedback (D82, D108): a message, the screen it's about and a rating, with the app version. Owner-only
-- RLS: a user inserts and reads their own; a sent message is final (no update or delete). AL reads it in the
-- dashboard. Kept until the account is deleted (cascade, D108).

create table public.feedback (
  -- Made on the device (AGENTS §6), so a retried send never duplicates.
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null
    constraint feedback_message_length check (char_length(btrim(message)) between 1 and 2000),
  -- D108: the screen it's about, optional.
  screen text
    constraint feedback_screen check (
      screen in (
        'today', 'programme', 'workout', 'run', 'progress', 'review', 'library', 'profile', 'onboarding', 'other'
      )
    ),
  rating smallint constraint feedback_rating check (rating between 1 and 5),
  -- D108: the deployment's commit, set by the server.
  app_version text not null constraint feedback_app_version_length check (char_length(app_version) between 1 and 40),
  created_at timestamptz not null default now()
);

create index feedback_user_created_idx on public.feedback (user_id, created_at desc);

alter table public.feedback enable row level security;

create policy feedback_select_own on public.feedback
  for select to authenticated using (user_id = (select auth.uid()));
create policy feedback_insert_own on public.feedback
  for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on table public.feedback from anon, authenticated, public;
grant select, insert on table public.feedback to authenticated;

comment on table public.feedback is 'D82: beta feedback, owner-only; read by AL in the dashboard.';
