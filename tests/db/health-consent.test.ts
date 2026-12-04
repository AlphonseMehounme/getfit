import { randomUUID } from 'node:crypto';
import { fixedClock } from '@getfit/domain';
import { afterAll, describe, expect, it } from 'vitest';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { startProgramme } from '../../apps/web/server/services/enrolment';
import { withdrawHealthConsent } from '../../apps/web/server/services/health-consent';
import { saveOnboardingStep } from '../../apps/web/server/services/onboarding';
import { saveReview } from '../../apps/web/server/services/review';
import { logRun } from '../../apps/web/server/services/running';
import { anonClient, connectDb, createTestUser, type TestUser } from './helpers';

// P4-12b · D105 / D107 against local Supabase: weight and the weekly check-in are stored only with explicit consent,
// checked on the server; withdrawing it erases them and keeps everything else. Week 1 starts on Monday 23 Nov 2026.

const at = (iso: string) => fixedClock(new Date(iso));
const noTrack: Track = async () => undefined;
const ONBOARDING = at('2026-11-19T09:00:00+01:00');
const LATER = at('2026-11-20T09:00:00+01:00');
const REVIEW_OPEN = at('2026-11-29T19:00:00+01:00');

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

async function enrolled() {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  users.push(user);
  await startProgramme(user.client, { mode: 'next_monday' }, ONBOARDING, noTrack);
  return user;
}

const consentOf = async (user: TestUser) =>
  (
    await sql<{ at: Date | null }>(
      'select health_data_consent_at as at from public.profiles where id = $1',
      [user.id],
    )
  )[0]!.at;

const liveWeights = async (user: TestUser) =>
  (
    await sql<{ id: string }>(
      'select id from public.body_measurements where user_id = $1 and deleted_at is null',
      [user.id],
    )
  ).map((r) => r.id);

const weight = (value = 55) => ({ id: randomUUID(), value, unit: 'kg' as const });

const checkIn = (extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  weekStart: '2026-11-23',
  fatigue: 3,
  soreness: 2,
  sleep: 4,
  motivation: 4,
  pain: true,
  painArea: 'knee',
  painNote: 'Left',
  notes: 'Busy week',
  weight: weight(54.5),
  ...extra,
});

const NO_HEALTH = {
  fatigue: null,
  soreness: null,
  sleep: null,
  motivation: null,
  pain: false,
  painArea: null,
  painNote: null,
  weight: null,
};

describe('consent to health data (P4-12b, D105)', () => {
  it('step 6: a weight is refused without consent; the tests are saved with consent or without a weight', async () => {
    const user = await enrolled();
    expect(
      await saveOnboardingStep(user.client, 'baselines', { weight: weight() }, ONBOARDING),
    ).toEqual({ ok: false, error: 'consent_required' });
    expect(await liveWeights(user)).toEqual([]);
    expect(await consentOf(user)).toBeNull();

    // Without a weight, no consent is needed.
    expect(
      await saveOnboardingStep(
        user.client,
        'baselines',
        { maxPullUps: { id: randomUUID(), value: 10 } },
        ONBOARDING,
      ),
    ).toEqual({ ok: true });

    // The box ticked: the consent is recorded with the save, dated once.
    const first = weight();
    expect(
      await saveOnboardingStep(
        user.client,
        'baselines',
        { weight: first, healthConsent: true },
        ONBOARDING,
      ),
    ).toEqual({ ok: true });
    expect(await liveWeights(user)).toEqual([first.id]);
    expect((await consentOf(user))?.toISOString()).toBe('2026-11-19T08:00:00.000Z');
    expect(
      await saveOnboardingStep(
        user.client,
        'baselines',
        { weight: weight(56), healthConsent: true },
        LATER,
      ),
    ).toEqual({ ok: true });
    expect((await consentOf(user))?.toISOString()).toBe('2026-11-19T08:00:00.000Z');
  });

  it('D107: a weight stored before consent stays when left out, and can be cleared without consent', async () => {
    const user = await enrolled();
    const id = randomUUID();
    await sql(
      `insert into public.body_measurements (id, user_id, measured_at, weight_kg, is_baseline, client_updated_at)
       values ($1, $2, now(), 60, true, now())`,
      [id, user.id],
    );
    await saveOnboardingStep(user.client, 'baselines', { maxPushUps: null }, LATER);
    expect(await liveWeights(user)).toEqual([id]);
    expect(await saveOnboardingStep(user.client, 'baselines', { weight: null }, LATER)).toEqual({
      ok: true,
    });
    expect(await liveWeights(user)).toEqual([]);
  });

  it('the review: answers are refused without consent; notes alone are saved; consent in the request is recorded', async () => {
    const user = await enrolled();
    expect(await saveReview(user.client, checkIn(), REVIEW_OPEN, noTrack)).toEqual({
      ok: false,
      error: 'consent_required',
    });
    expect(await saveReview(user.client, checkIn(NO_HEALTH), REVIEW_OPEN, noTrack)).toMatchObject({
      ok: true,
    });
    const [notesOnly] = await sql<{ fatigue: number | null; pain: boolean; notes: string }>(
      'select fatigue, pain, notes from public.weekly_reviews where user_id = $1',
      [user.id],
    );
    expect(notesOnly).toEqual({ fatigue: null, pain: false, notes: 'Busy week' });

    expect(
      await saveReview(user.client, checkIn({ healthConsent: true }), REVIEW_OPEN, noTrack),
    ).toMatchObject({ ok: true });
    expect((await consentOf(user))?.toISOString()).toBe('2026-11-29T18:00:00.000Z');
    expect(await liveWeights(user)).toHaveLength(1);
  });
});

describe('withdrawing consent (P4-12b, D107)', () => {
  it('erases weights and check-in answers; keeps tests, runs, notes; touches nobody else', async () => {
    const other = await enrolled();
    const user = await enrolled();
    for (const u of [user, other]) {
      await saveOnboardingStep(
        u.client,
        'baselines',
        { weight: weight(), maxPullUps: { id: randomUUID(), value: 10 }, healthConsent: true },
        ONBOARDING,
      );
      await saveReview(u.client, checkIn(), REVIEW_OPEN, noTrack);
    }
    const run = {
      id: randomUUID(),
      startedAt: '2026-11-29T09:00',
      distance: 5,
      distanceUnit: 'km',
      durationS: 1800,
    };
    expect(await logRun(user.client, run, REVIEW_OPEN, noTrack)).toMatchObject({ ok: true });
    expect(await liveWeights(user)).toHaveLength(2);

    expect(await withdrawHealthConsent(user.client, at('2026-11-30T10:00:00+01:00'))).toEqual({
      ok: true,
    });

    expect(await consentOf(user)).toBeNull();
    expect(await liveWeights(user)).toEqual([]);
    expect(
      await sql(
        `select fatigue, soreness, sleep_quality, motivation, pain, pain_location, pain_notes,
                body_measurement_id, recommendation_key, notes
         from public.weekly_reviews where user_id = $1`,
        [user.id],
      ),
    ).toEqual([
      {
        fatigue: null,
        soreness: null,
        sleep_quality: null,
        motivation: null,
        pain: false,
        pain_location: null,
        pain_notes: null,
        body_measurement_id: null,
        recommendation_key: null,
        notes: 'Busy week',
      },
    ]);
    const [kept] = await sql<{ tests: number; runs: number }>(
      `select (select count(*)::int from public.fitness_tests where user_id = $1 and deleted_at is null) as tests,
              (select count(*)::int from public.running_sessions where user_id = $1 and deleted_at is null) as runs`,
      [user.id],
    );
    expect(kept).toEqual({ tests: 1, runs: 1 });

    // The other user keeps their consent and their data (RLS: the function runs as the caller).
    expect(await consentOf(other)).not.toBeNull();
    expect(await liveWeights(other)).toHaveLength(2);
    const [theirs] = await sql<{ fatigue: number; pain: boolean }>(
      'select fatigue, pain from public.weekly_reviews where user_id = $1',
      [other.id],
    );
    expect(theirs).toEqual({ fatigue: 3, pain: true });
  });

  it('nobody signed in withdraws nothing, and the function refuses an anonymous caller', async () => {
    expect(await withdrawHealthConsent(anonClient(), LATER)).toEqual({
      ok: false,
      error: 'not_signed_in',
    });
    const { error } = await anonClient().rpc('withdraw_health_consent', {
      p_now: new Date().toISOString(),
    });
    expect(error).not.toBeNull();
  });

  it('needs a time', async () => {
    const user = await enrolled();
    const { error } = await user.client.rpc('withdraw_health_consent', {
      p_now: null as unknown as string,
    });
    expect(error?.message).toBe('withdraw_health_consent: p_now is required');
  });
});
