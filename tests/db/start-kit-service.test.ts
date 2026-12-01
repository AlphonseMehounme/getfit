import { randomUUID } from 'node:crypto';
import { fixedClock } from '@getfit/domain';
import { afterAll, describe, expect, it } from 'vitest';
import type { Track } from '../../apps/web/lib/observability/analytics';
import { startProgramme } from '../../apps/web/server/services/enrolment';
import { getStartKits } from '../../apps/web/server/services/start-kit';
import { getWorkout, startSession } from '../../apps/web/server/services/workout';
import { createTestUser, type TestUser } from './helpers';

// P4-05b · D90: the start kits Today keeps on the device for an offline start. Week 1 starts on Monday 23 Nov 2026
// (Paris); time is always injected (ADR 0002).

const at = (iso: string) => fixedClock(new Date(iso));
const WEDNESDAY_BEFORE = at('2026-11-18T10:00:00+01:00');
const MONDAY = at('2026-11-23T08:00:00+01:00');
const WEEK_2_MONDAY = at('2026-11-30T08:00:00+01:00');
const WEEK_5_MONDAY = at('2026-12-21T08:00:00+01:00');
const noTrack: Track = async () => undefined;

const users: TestUser[] = [];
afterAll(async () => {
  await Promise.all(users.map((u) => u.remove()));
});

async function enrolledUser() {
  const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
  users.push(user);
  await startProgramme(user.client, { mode: 'next_monday' }, WEDNESDAY_BEFORE, noTrack);
  return user;
}

const sets = (kit: { exercises: { prescription: { sets: number } }[] }) =>
  kit.exercises.map((e) => e.prescription.sets);

describe('start kits (P4-05b, D90)', () => {
  it('one per strength session of the week, with what the screen shows', async () => {
    const user = await enrolledUser();
    const { kits } = (await getStartKits(user.client, MONDAY))!;
    expect(kits.map((k) => [k.date, k.title, k.status])).toEqual([
      ['2026-11-23', 'Strength A — Upper body', 'scheduled'],
      ['2026-11-25', 'Strength B — Lower and full body', 'scheduled'],
      ['2026-11-27', 'Strength C — Upper body', 'scheduled'],
    ]);
    const [a] = kits;
    expect(a).toMatchObject({ timeZone: 'Europe/Paris', loadUnit: 'kg', deviceStart: null });
    expect(a!.exercises.map((e) => e.name)).toEqual([
      'Pull-up',
      'Push-up',
      'Pike push-up',
      'Glute bridge',
      'Plank',
    ]);
    // D40: substitutes come with it, in the same category; AGENTS §8: media by slug.
    const plank = a!.exercises.find((e) => e.name === 'Plank')!;
    expect(plank.substitutes?.map((s: { name: string }) => s.name)).toContain('Abdominal crunch');
    expect(plank.media).toMatchObject({ kind: 'image', alt: expect.stringContaining('lank') });
  });

  it('BR-25 / AGENTS §5.3: a kit prescribes what a server start snapshots, an accepted change included (BR-19)', async () => {
    const user = await enrolledUser();
    const [monday] = (await getStartKits(user.client, MONDAY))!.kits;
    const enrolment = await user.client.from('user_programmes').select('id').single();
    const pullUp = monday!.exercises[0]!.prescription;
    const { error } = await user.client.from('prescription_overrides').insert({
      user_programme_id: enrolment.data!.id,
      template_exercise_id: pullUp.templateExerciseId,
      from_week: 1,
      target_reps: 7,
    });
    expect(error).toBeNull();

    const [kit] = (await getStartKits(user.client, MONDAY))!.kits;
    expect(kit!.exercises[0]!.prescription).toMatchObject({
      target: { kind: 'reps', reps: 7 },
      overridden: true,
    });
    const sessionId = randomUUID();
    await startSession(
      user.client,
      { sessionId, programmeDayId: kit!.programmeDayId },
      MONDAY,
      noTrack,
    );
    const workout = (await getWorkout(user.client, sessionId, MONDAY))!;
    expect(kit!.exercises.map((e) => e.prescription)).toEqual(
      workout.exercises.map((e) => e.prescription),
    );

    // Started: the kit names the open workout, to resume it (D32).
    const [started] = (await getStartKits(user.client, MONDAY))!.kits;
    expect(started).toMatchObject({ status: 'in_progress', workoutSessionId: sessionId });
  });

  it('BR-17: week 5 kits carry the deload sets', async () => {
    const user = await enrolledUser();
    const { kits } = (await getStartKits(user.client, WEEK_5_MONDAY))!;
    // Week 4's sessions are still inside D14 and come too; these are week 5's.
    const week5 = kits.filter((k) => k.date >= '2026-12-21');
    expect(week5.map(sets)).toEqual([
      [2, 2, 1, 1, 1],
      [2, 2, 2, 2, 1],
      [1, 1, 1, 1],
    ]);
  });

  it('D14: last week’s sessions still inside the late-logging window come too, as missed', async () => {
    const user = await enrolledUser();
    const { kits } = (await getStartKits(user.client, WEEK_2_MONDAY))!;
    expect(kits.map((k) => [k.date, k.status])).toEqual([
      ['2026-11-23', 'missed'],
      ['2026-11-25', 'missed'],
      ['2026-11-27', 'missed'],
      ['2026-11-30', 'scheduled'],
      ['2026-12-02', 'scheduled'],
      ['2026-12-04', 'scheduled'],
    ]);
  });

  it('none for someone not enrolled', async () => {
    const user = await createTestUser({ metadata: { locale: 'en', timezone: 'Europe/Paris' } });
    users.push(user);
    expect(await getStartKits(user.client, MONDAY)).toBeNull();
  });
});
