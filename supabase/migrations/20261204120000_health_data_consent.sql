-- P4-12b · explicit consent for health data (D105, D107, GDPR art. 9).
-- RLS is unchanged: profiles, body_measurements and weekly_reviews are already owner-only.

-- D105: when the user gave explicit consent to store their weight and weekly check-in answers; null when not given
-- (or withdrawn). The services check it before storing any of them.
alter table public.profiles
  add column health_data_consent_at timestamptz;

comment on column public.profiles.health_data_consent_at is
  'D105: explicit consent to health data (weight, weekly check-in), or null.';

-- D107: withdrawing consent, in one transaction, for the signed-in user only. Security invoker, so RLS applies to
-- every statement: nobody can withdraw for someone else. Weights are soft-deleted (the purge removes them after 30
-- days, D94); every review loses its scales, pain answers, weight link and the recommendation they led to (it is
-- recomputed when the review is read). Tests, runs, workouts and notes are kept.
create function public.withdraw_health_consent(p_now timestamptz)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'withdraw_health_consent: not signed in' using errcode = '28000';
  end if;
  if p_now is null then
    raise exception 'withdraw_health_consent: p_now is required' using errcode = '22023';
  end if;

  update public.weekly_reviews
  set fatigue = null,
      soreness = null,
      sleep_quality = null,
      motivation = null,
      pain = false,
      pain_location = null,
      pain_notes = null,
      body_measurement_id = null,
      recommendation_key = null,
      client_updated_at = p_now
  where user_id = v_user;

  update public.body_measurements
  set deleted_at = p_now,
      client_updated_at = p_now
  where user_id = v_user
    and deleted_at is null;

  update public.profiles
  set health_data_consent_at = null
  where id = v_user;
end;
$$;

revoke all on function public.withdraw_health_consent(timestamptz) from public, anon;
grant execute on function public.withdraw_health_consent(timestamptz) to authenticated;
