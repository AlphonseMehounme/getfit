-- P4-11 · D94 / PRD §11: the nightly purge. Soft deletes keep a row for 30 days so the deletion syncs to every device
-- (AGENTS §6); after that it is removed for good. Written in SQL and run by pg_cron, so no service key is in the app.
--
-- At 03:00 UTC every night, it hard-deletes:
-- - rows of the user-deletable tables soft-deleted more than 30 days ago (a workout's sets go with it, by cascade;
--   a weekly review keeps its row and loses the link to a purged weight, by `on delete set null`);
-- - writes kept apart by the sync (`sync_conflicts`, D91, D103) older than 30 days;
-- - rate-limit windows that ended more than a day ago (D86): no window is longer than a day (hit_rate_limit).
-- The sync ledger (`sync_writes`) is not purged by D94: it makes retried writes idempotent.

create extension if not exists pg_cron with schema pg_catalog;

-- `p_now` is the purge's clock (injected in tests, ADR 0002). Returns how many rows each table lost, which pg_cron
-- keeps in cron.job_run_details: counts only, nothing about a user.
create function public.purge_expired(p_now timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cutoff constant timestamptz := p_now - interval '30 days';
  v_counts jsonb := '{}'::jsonb;
  v_n integer;
begin
  if p_now is null then
    raise exception 'purge_expired: p_now is required' using errcode = '22023';
  end if;

  delete from public.workout_sessions where deleted_at < v_cutoff;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('workout_sessions', v_n);

  delete from public.running_sessions where deleted_at < v_cutoff;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('running_sessions', v_n);

  delete from public.body_measurements where deleted_at < v_cutoff;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('body_measurements', v_n);

  delete from public.fitness_tests where deleted_at < v_cutoff;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('fitness_tests', v_n);

  delete from public.sync_conflicts where created_at < v_cutoff;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('sync_conflicts', v_n);

  delete from public.rate_limits where window_start < p_now - interval '1 day';
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('rate_limits', v_n);

  return v_counts;
end;
$$;

-- Nobody calls it through the API: only pg_cron (as the database owner) and the tests' direct connection.
revoke all on function public.purge_expired(timestamptz) from public, anon, authenticated;

comment on function public.purge_expired(timestamptz) is
  'D94: hard-deletes rows soft-deleted more than 30 days ago, sync conflicts older than 30 days and rate-limit windows that ended over a day ago. Run nightly by pg_cron (getfit-purge).';

select cron.schedule('getfit-purge', '0 3 * * *', $$select public.purge_expired()$$);
