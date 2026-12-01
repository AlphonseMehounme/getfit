import type { WorkoutScreenExercise } from '@/lib/workout/screen-exercise-type';
import type { Locale } from '@/lib/i18n/config';
import { resolveExerciseMedia } from '@/lib/media/resolve';
import type { WorkoutExercise } from '@/server/services/workout';

// PRD §6.5: a workout's exercise as the workout screen shows it, with its media resolved by slug (AGENTS §8). Shared by
// the workout page and the device's start kit (P4-05b), so both screens show the same thing.
export function toScreenExercise(e: WorkoutExercise, locale: Locale): WorkoutScreenExercise {
  return {
    name: e.name,
    cues: e.cues,
    prescription: e.prescription,
    media: resolveExerciseMedia(e.slug, e.category, locale),
    substitutes: e.substitutes.map((sub) => ({
      id: sub.id,
      name: sub.name,
      cues: sub.cues,
      media: resolveExerciseMedia(sub.slug, sub.category, locale),
    })),
    activeSubstituteId: e.activeSubstituteId,
  };
}
