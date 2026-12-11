import { describe, expect, it } from 'vitest';
import { programmePreview } from './programme-preview';

// The landing page's preview is the launch programme's content (PRD §7), never results (AGENTS §7).

describe('programmePreview', () => {
  it('PRD §7: week 1, Monday to Sunday, with Strength A opened on Monday', () => {
    const preview = programmePreview('en');
    expect(preview.durationWeeks).toBe(8);
    expect(preview.week).toEqual({ number: 1, label: 'Transition' });
    expect(preview.days.map((d) => [d.dayOfWeek, d.sessionType])).toEqual([
      [1, 'strength'],
      [2, 'recovery'],
      [3, 'strength'],
      [4, 'rest'],
      [5, 'strength'],
      [6, 'rest'],
      [7, 'run'],
    ]);
    expect(preview.featured.day.title).toBe('Strength A — Upper body');
    expect(preview.featured.day.estimatedDurationMin).toBe(40);
  });

  it('BR-14 / D1: Strength A shows its single targets', () => {
    const exercises = programmePreview('en').featured.exercises.map((e) => [
      e.name,
      e.prescription.sets,
      e.prescription.target,
    ]);
    expect(exercises).toEqual([
      ['Pull-up', 3, { kind: 'reps', reps: 6 }],
      ['Push-up', 3, { kind: 'reps', reps: 12 }],
      ['Pike push-up', 2, { kind: 'reps', reps: 8 }],
      ['Glute bridge', 2, { kind: 'reps', reps: 15 }],
      ['Plank', 2, { kind: 'duration', seconds: 45 }],
    ]);
  });

  it('BR-15: the long run is a week-1 ceiling of 11 km; no other day has one', () => {
    const days = programmePreview('en').days;
    expect(days.find((d) => d.dayOfWeek === 7)?.ceiling?.target).toEqual({
      kind: 'distance',
      metres: 11_000,
    });
    expect(days.filter((d) => d.ceiling !== null)).toHaveLength(1);
  });

  it('BR-17: only week 5 is marked as the lighter week', () => {
    const weeks = programmePreview('en').weeks;
    expect(weeks).toHaveLength(8);
    expect(weeks.filter((w) => w.deload).map((w) => w.number)).toEqual([5]);
  });

  it('D15: French content comes from the same files', () => {
    const preview = programmePreview('fr');
    expect(preview.featured.day.title).toBe('Séance A — Haut du corps');
    expect(preview.featured.exercises[0]?.name).toBe('Traction stricte');
    expect(preview.difficulty).toBe('intermediate');
  });
});
