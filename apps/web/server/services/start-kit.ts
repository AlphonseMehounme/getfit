import { addDays, buildWeek, type Clock, massUnitFor, mondayOf } from '@getfit/domain';
import type { StartKit } from '@/lib/offline/start-kit';
import { toScreenExercise } from '@/lib/workout/screen-exercise';
import type { DbClient } from '@/server/db/client';
import { loadSchedule, workoutFor } from './schedule';
import { daySnapshot, loadSubstitutes, workoutExercises } from './workout';

// P4-05b · D90: the start kits Today keeps on the device. One per strength session that can be started now or later:
// this week's, and last week's still inside the late-logging window (D14). Each holds what a server start would
// prescribe (`daySnapshot`, BR-25) with the display text the workout screen shows. The start rules aren't decided
// here: the device runs them when the user taps Start (D23).

/** Null when nobody is signed in; the user's ID comes with the kits, for the device store they go in (D89). */
export async function getStartKits(
  client: DbClient,
  clock: Clock,
): Promise<{ userId: string; kits: StartKit[] } | null> {
  const context = await loadSchedule(client, clock);
  if (context === 'not_signed_in') return null;
  if (context === 'not_enrolled') return null;
  const { scheduleInput, now, today, programme, profile, userId, logged } = context;

  const monday = mondayOf(today);
  const sessions = [addDays(monday, -7), monday]
    .flatMap((m) => buildWeek(scheduleInput, m, now).days)
    .flatMap((d) => d.sessions)
    .filter(
      (s) =>
        s.template.sessionType === 'strength' &&
        (s.start.allowed || s.start.reason === 'too_early'),
    );
  if (sessions.length === 0) return { userId, kits: [] };

  const snapshots = sessions.map((s) =>
    daySnapshot(
      context,
      programme.shape.days.find((d) => d.id === s.programmeDayId)!,
    ),
  );
  // One read of the substitutes for every kit's exercises (D40, D42).
  const substitutes = await loadSubstitutes(
    client,
    userId,
    { programmeId: programme.id, exercises: snapshots.flatMap((s) => s.exercises) },
    profile.locale,
  );

  const kits = sessions.map((s, i): StartKit => {
    const template = programme.templates.get(s.template.id)!;
    return {
      programmeDayId: s.programmeDayId,
      date: s.date,
      timeZone: profile.timezone,
      status: s.status,
      workoutSessionId: workoutFor(logged, s.programmeDayId),
      title: template.title,
      loadUnit: massUnitFor(profile.preferred_units),
      exercises: workoutExercises(template, snapshots[i]!, substitutes).map((e) =>
        toScreenExercise(e, profile.locale),
      ),
      deviceStart: null,
    };
  });
  return { userId, kits };
}
