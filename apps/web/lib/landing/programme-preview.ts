import type { Prescription, Target } from '@getfit/domain';
import gluteBridge from '../../../../content/exercises/glute-bridge.json';
import pikePushUp from '../../../../content/exercises/pike-push-up.json';
import plank from '../../../../content/exercises/plank.json';
import pullUp from '../../../../content/exercises/pull-up.json';
import pushUp from '../../../../content/exercises/push-up.json';
import programmeJson from '../../../../content/programmes/force-muscle-endurance-8w.json';
import {
  type Programme,
  programmeSchema,
  type SessionTemplate,
} from '../../../../content/schema/programme.ts';
import type { Locale } from '@/lib/i18n/config';

// The landing page's product preview and 8-week list, read from the programme's content files (AGENTS §5.6), so the
// page always shows the real programme. It is content only: targets, never logged results (AGENTS §7).

/** The launch programme (PRD §7). */
export const LAUNCH_PROGRAMME: Programme = programmeSchema.parse(programmeJson);

/** The day the preview opens: Monday, Strength A (PRD §7). */
const FEATURED_DAY = '1';

/** Names of the exercises the featured session uses, by slug (a test keeps this in step with the content). */
const EXERCISE_NAMES: Record<string, Record<Locale, { name: string }>> = Object.fromEntries(
  [pullUp, pushUp, pikePushUp, gluteBridge, plank].map((e) => [e.slug, { fr: e.fr, en: e.en }]),
);

export interface PreviewExercise {
  slug: string;
  name: string;
  /** The week-1 prescription, shaped as the app's so the same formatter shows it ("3 × 6"). */
  prescription: Prescription;
}

export interface PreviewDay {
  /** D5: 1 = Monday … 7 = Sunday. */
  dayOfWeek: number;
  title: string;
  sessionType: SessionTemplate['sessionType'];
  estimatedDurationMin: number | null;
  /** BR-15: the long run's week-1 ceiling ("Up to 11 km"), or null for other days. */
  ceiling: Prescription | null;
}

export interface ProgrammePreview {
  title: string;
  description: string;
  difficulty: Programme['difficulty'];
  durationWeeks: number;
  week: { number: number; label: string };
  days: PreviewDay[];
  featured: { day: PreviewDay; purpose: string; exercises: PreviewExercise[] };
  weeks: { number: number; label: string; focus: string; deload: boolean }[];
}

function toTarget(target: SessionTemplate['exercises'][number]['target']): Target {
  if ('reps' in target) return { kind: 'reps', reps: target.reps };
  if ('durationS' in target) return { kind: 'duration', seconds: target.durationS };
  return { kind: 'distance', metres: target.distanceM };
}

function prescription(
  id: string,
  sequence: number,
  sets: number,
  target: Target,
  perSide: boolean,
): Prescription {
  return {
    templateExerciseId: id,
    exerciseId: id,
    sequence,
    sets,
    target,
    perSide,
    restS: null,
    overridden: false,
  };
}

function templateFor(programme: Programme, slug: string): SessionTemplate {
  const template = programme.templates.find((t) => t.slug === slug);
  if (!template) throw new Error(`Unknown template ${slug}`);
  return template;
}

export function programmePreview(
  locale: Locale,
  programme: Programme = LAUNCH_PROGRAMME,
): ProgrammePreview {
  const firstWeek = programme.weeks[0]!;
  const days = Object.entries(programme.weekPattern).map(([day, slug]): PreviewDay => {
    const template = templateFor(programme, slug);
    const run = template.sessionType === 'run';
    return {
      dayOfWeek: Number(day),
      title: template[locale].title,
      sessionType: template.sessionType,
      estimatedDurationMin: template.estimatedDurationMin ?? null,
      ceiling:
        run && firstWeek.longRunCeilingM !== null
          ? prescription(slug, 1, 1, { kind: 'distance', metres: firstWeek.longRunCeilingM }, false)
          : null,
    };
  });
  const featuredTemplate = templateFor(programme, programme.weekPattern[FEATURED_DAY]!);
  return {
    title: programme[locale].title,
    description: programme[locale].description,
    difficulty: programme.difficulty,
    durationWeeks: programme.durationWeeks,
    week: { number: firstWeek.weekNumber, label: firstWeek[locale].label },
    days,
    featured: {
      day: days.find((d) => d.dayOfWeek === Number(FEATURED_DAY))!,
      purpose: featuredTemplate[locale].purpose,
      exercises: featuredTemplate.exercises.map((e, index) => {
        const names = EXERCISE_NAMES[e.exercise];
        if (!names) throw new Error(`No name for ${e.exercise} in the landing preview`);
        return {
          slug: e.exercise,
          name: names[locale].name,
          prescription: prescription(e.exercise, index + 1, e.sets, toTarget(e.target), e.perSide),
        };
      }),
    },
    weeks: programme.weeks.map((w) => ({
      number: w.weekNumber,
      label: w[locale].label,
      focus: w[locale].focus,
      deload: w.volumeMultiplier < 1,
    })),
  };
}
