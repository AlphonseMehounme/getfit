import type { ExerciseCategory, Locale } from '../../../../content/schema/exercise.ts';
import type { MediaManifest } from '../../../../content/schema/media.ts';
import manifestJson from '../../../../content/media/manifest.json';
import { reportAlert } from '@/lib/observability/alerts';

// AGENTS §8 / PRD §8: exercise media is found only by slug, through the manifest. A slug without its own
// file (or an unknown slug) gets its category fallback, never another exercise's image.
// The manifest is validated by `pnpm media:check` in CI and before every build.
const manifest = manifestJson as MediaManifest;

export const MEDIA_BASE_PATH = '/media/exercises';

export type ExerciseMedia =
  | {
      kind: 'image';
      slug: string;
      /** For the fallback, if the image fails to load (PRD §8). */
      category: ExerciseCategory;
      src: string;
      width: number;
      height: number;
      alt: string;
    }
  /** A2-11: shown as the category icon with "Illustration coming soon". */
  | { kind: 'fallback'; category: ExerciseCategory };

export function resolveExerciseMedia(
  slug: string,
  category: ExerciseCategory,
  locale: Locale,
): ExerciseMedia {
  const entry = Object.hasOwn(manifest.exercises, slug) ? manifest.exercises[slug] : undefined;
  // D97: a slug the manifest doesn't know is an alert; an intended fallback (D18, D27) is not.
  if (!entry) reportAlert('media_missing', { reason: 'not_in_manifest', slug });
  if (!entry || entry.status === 'fallback') return { kind: 'fallback', category };
  return {
    kind: 'image',
    slug,
    category,
    src: `${MEDIA_BASE_PATH}/${entry.file}`,
    width: entry.width,
    height: entry.height,
    alt: entry.alt[locale],
  };
}
