import { randomUUID } from 'node:crypto';
import { fixedClock, prescribedSlots } from '@getfit/domain';
import { afterAll, describe, expect, it } from 'vitest';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { startProgramme } from '../../apps/web/server/services/enrolment';
import { saveOnboardingStep } from '../../apps/web/server/services/onboarding';
import { saveReview } from '../../apps/web/server/services/review';
import { logRun } from '../../apps/web/server/services/running';
import { getToday } from '../../apps/web/server/services/schedule';
import { applySyncBatch } from '../../apps/web/server/services/sync';
import { getWorkout, logSet, startSession } from '../../apps/web/server/services/workout';
import { connectDb, createTestUser, type TestUser, giveHealthConsent } from './helpers';

// P4-11 · D94 / PRD §11: the nightly purge, called directly with an injected time (ADR 0002). Rows soft-deleted more
// than 30 days before it go for good, younger ones and live ones stay. The purge runs over the whole database, so
// the rows aged here are dated well before anything other test files soft-delete, and only this file's rows are
// asserted.

const at = (iso: string) => fixedClock(new Date(iso));
const noTrack: Track = async () => undefined;
/** The purge's "now": 03:00 UTC, as pg_cron runs it. */
const NOW = new Date('2026-12-04T03:00:00Z');
const daysBefore = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const OLD = daysBefore(31);
const RECENT = daysBefore(29);

const users: TestUser[] = [];
afterAll(async () => {
  await Promise.all(users.map((u) => u.remove()));
});

async function sql<T extends Record<string, unknown>>(text: string, params: unknown[] = []) {
  const db = await connectDb();
  try {
    return (await db.query<T>(text, params)).rows;
  } finally {
    await db.end();
  }
}

const purge = async (now: Date | null = NOW) =>
  (
    await sql<{ counts: Record<string, number> }>('select public.purge_expired($1) as counts', [
      now,
    ])
  )[0]!.counts;

const ids = async (table: string, idList: string[]) =>
  (await sql<{ id: string }>(`select id from public.${table} where id = any($1::uuid[])`, [idList]))
    .map((r) => r.id)
    .sort();

const age = (table: string, column: string, id: string, when: string) =>
  sql(`update public.${table} set ${column} = $2 where id = $1`, [id, when]);

async function enrolled() {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  await giveHealthConsent(user);
  users.push(user);
  await startProgramme(
    user.client,
    { mode: 'next_monday' },
    at('2026-11-18T10:00:00+01:00'),
    noTrack,
  );
  return user;
}

const run = (date: string) => ({
  id: randomUUID(),
  startedAt: `${date}T07:00`,
  distance: 5,
  distanceUnit: 'km',
  durationS: 1800,
});

describe('purge_expired (P4-11, D94)', () => {
  it('runs nightly at 03:00 UTC, through pg_cron', async () => {
    expect(
      await sql("select schedule, command from cron.job where jobname = 'getfit-purge'"),
    ).toEqual([{ schedule: '0 3 * * *', command: 'select public.purge_expired()' }]);
  });

  it('purges runs soft-deleted more than 30 days ago, keeps younger and live ones', async () => {
    const user = await enrolled();
    const [old, recent, live] = [run('2026-11-23'), run('2026-11-24'), run('2026-11-25')];
    for (const r of [old, recent, live]) {
      expect(await logRun(user.client, r, at('2026-11-25T20:00:00+01:00'), noTrack)).toMatchObject({
        ok: true,
      });
    }
    await age('running_sessions', 'deleted_at', old.id, OLD);
    await age('running_sessions', 'deleted_at', recent.id, RECENT);

    const counts = await purge();
    expect(counts.running_sessions).toBeGreaterThanOrEqual(1);
    expect(await ids('running_sessions', [old.id, recent.id, live.id])).toEqual(
      [recent.id, live.id].sort(),
    );
  });

  it('a purged workout takes its sets with it', async () => {
    const user = await enrolled();
    const monday = at('2026-11-23T08:00:00+01:00');
    const today = await getToday(user.client, monday);
    if (today?.kind !== 'day') throw new Error('expected a programme day');
    const sessionId = randomUUID();
    await startSession(
      user.client,
      { sessionId, programmeDayId: today.sessions[0]!.programmeDayId },
      monday,
      noTrack,
    );
    const [slot] = prescribedSlots((await getWorkout(user.client, sessionId, monday))!.snapshot);
    const setId = randomUUID();
    await logSet(
      user.client,
      { id: setId, sessionId, ...slot!, actualReps: 6, completed: true },
      monday,
    );
    await age('workout_sessions', 'deleted_at', sessionId, OLD);

    await purge();
    expect(await ids('workout_sessions', [sessionId])).toEqual([]);
    expect(await ids('workout_sets', [setId])).toEqual([]);
  });

  it('baselines: an old soft-deleted weight and test go; a review keeps its row and loses the link', async () => {
    const user = await enrolled();
    const onboarding = at('2026-11-19T09:00:00+01:00');
    const weight = randomUUID();
    const pullUps = randomUUID();
    const pushUps = randomUUID();
    await saveOnboardingStep(
      user.client,
      'baselines',
      {
        weight: { id: weight, value: 55, unit: 'kg' },
        maxPullUps: { id: pullUps, value: 10 },
        maxPushUps: { id: pushUps, value: 20 },
      },
      onboarding,
    );
    // D77: the review's weight is its own measurement, linked to the review.
    const reviewId = randomUUID();
    const saved = await saveReview(
      user.client,
      {
        id: reviewId,
        weekStart: '2026-11-23',
        fatigue: 3,
        soreness: 2,
        sleep: 4,
        motivation: 4,
        pain: false,
        painArea: null,
        painNote: null,
        notes: null,
        weight: { id: randomUUID(), value: 54.5, unit: 'kg' },
      },
      at('2026-11-29T19:00:00+01:00'),
      noTrack,
    );
    expect(saved).toMatchObject({ ok: true });
    const [review] = await sql<{ body_measurement_id: string }>(
      'select body_measurement_id from public.weekly_reviews where id = $1',
      [reviewId],
    );
    const reviewWeight = review!.body_measurement_id;
    expect(reviewWeight).toBeTruthy();
    await age('body_measurements', 'deleted_at', weight, OLD);
    await age('body_measurements', 'deleted_at', reviewWeight, OLD);
    await age('fitness_tests', 'deleted_at', pullUps, OLD);
    await age('fitness_tests', 'deleted_at', pushUps, RECENT);

    await purge();
    expect(await ids('body_measurements', [weight, reviewWeight])).toEqual([]);
    expect(await ids('fitness_tests', [pullUps, pushUps])).toEqual([pushUps]);
    expect(
      await sql('select id, body_measurement_id from public.weekly_reviews where id = $1', [
        reviewId,
      ]),
    ).toEqual([{ id: reviewId, body_measurement_id: null }]);
  });

  it('sync conflicts older than 30 days go; the sync ledger stays', async () => {
    const user = await enrolled();
    const writes = [randomUUID(), randomUUID()];
    await applySyncBatch(
      user.client,
      user.id,
      {
        writes: writes.map((id) => ({
          id,
          kind: 'run.delete' as const,
          payload: { id: randomUUID() },
          clientUpdatedAt: '2026-11-29T12:00:00+01:00',
        })),
      },
      at('2026-11-29T12:00:00+01:00'),
      noTrack,
    );
    const kept = await sql<{ id: string; write_id: string }>(
      'select id, write_id from public.sync_conflicts where write_id = any($1::uuid[])',
      [writes],
    );
    expect(kept).toHaveLength(2);
    const oldConflict = kept.find((c) => c.write_id === writes[0])!.id;
    const recentConflict = kept.find((c) => c.write_id === writes[1])!.id;
    await age('sync_conflicts', 'created_at', oldConflict, OLD);
    await age('sync_conflicts', 'created_at', recentConflict, RECENT);

    await purge();
    expect(await ids('sync_conflicts', [oldConflict, recentConflict])).toEqual([recentConflict]);
    expect(await ids('sync_writes', writes)).toEqual([...writes].sort());
  });

  it('rate-limit windows that ended over a day ago go; current ones stay', async () => {
    const [oldKey, currentKey] = [`purge-test:${randomUUID()}`, `purge-test:${randomUUID()}`];
    await sql(
      `insert into public.rate_limits (key, window_start, hits) values ($1, $2, 3), ($3, $4, 1)`,
      [oldKey, daysBefore(2), currentKey, daysBefore(0.5)],
    );
    expect((await purge()).rate_limits).toBeGreaterThanOrEqual(1);
    expect(
      (
        await sql<{ key: string }>('select key from public.rate_limits where key = any($1)', [
          [oldKey, currentKey],
        ])
      ).map((r) => r.key),
    ).toEqual([currentKey]);
    await sql('delete from public.rate_limits where key = $1', [currentKey]);
  });

  it('reports counts per table, needs a time, and is out of the API’s reach', async () => {
    expect(Object.keys(await purge()).sort()).toEqual([
      'body_measurements',
      'fitness_tests',
      'rate_limits',
      'running_sessions',
      'sync_conflicts',
      'workout_sessions',
    ]);
    await expect(purge(null)).rejects.toThrow('purge_expired: p_now is required');

    const user = await enrolled();
    const { error } = await user.client.rpc('purge_expired', { p_now: NOW.toISOString() });
    expect(error).not.toBeNull();
  });
});
