import type { LocalDate, Prescription } from '@getfit/domain';
import type { StartKit } from '@/lib/offline/start-kit';

// P4-05b: a start kit as Today stores it, for the offline-start tests.

const rx = (exerciseId: string, sequence: number): Prescription => ({
  templateExerciseId: `te-${exerciseId}`,
  exerciseId,
  sequence,
  sets: 2,
  target: { kind: 'reps', reps: 6 },
  perSide: false,
  restS: 120,
  overridden: false,
});

export const KIT_DAY = '7b1d2c3e-0000-4000-8000-000000000001';

export function startKit(overrides: Partial<StartKit> = {}): StartKit {
  return {
    programmeDayId: KIT_DAY,
    date: '2026-11-23' as LocalDate,
    timeZone: 'Europe/Paris',
    status: 'scheduled',
    workoutSessionId: null,
    title: 'Strength A — Upper body',
    loadUnit: 'kg',
    exercises: [
      {
        name: 'Pull-up',
        cues: [],
        media: { kind: 'fallback', category: 'upper' },
        prescription: rx('pull-up', 1),
      },
      {
        name: 'Push-up',
        cues: [],
        media: { kind: 'fallback', category: 'upper' },
        prescription: rx('push-up', 2),
      },
    ],
    deviceStart: null,
    ...overrides,
  };
}
