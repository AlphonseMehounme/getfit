import { describe, expect, it } from 'vitest';
import type { WorkoutExercise } from '@/server/services/workout';
import { toScreenExercise } from './screen-exercise';

describe('toScreenExercise (P4-05b)', () => {
  it('resolves media by slug for the exercise and its substitutes (AGENTS §8)', () => {
    const exercise = {
      slug: 'plank',
      category: 'core',
      name: 'Plank',
      cues: ['Brace'],
      prescription: { exerciseId: 'plank-id' },
      substitutes: [
        {
          id: 'crunch-id',
          slug: 'abdominal-crunch',
          category: 'core',
          name: 'Crunch',
          cues: [],
          equipment: [],
        },
      ],
      activeSubstituteId: 'crunch-id',
    } as unknown as WorkoutExercise;
    const screen = toScreenExercise(exercise, 'en');
    expect(screen).toMatchObject({
      name: 'Plank',
      cues: ['Brace'],
      prescription: { exerciseId: 'plank-id' },
      media: { kind: 'image' },
      activeSubstituteId: 'crunch-id',
    });
    // No usable image for the crunch: its category's fallback, never another exercise's image.
    expect(screen.substitutes).toEqual([
      { id: 'crunch-id', name: 'Crunch', cues: [], media: { kind: 'fallback', category: 'core' } },
    ]);
  });
});
