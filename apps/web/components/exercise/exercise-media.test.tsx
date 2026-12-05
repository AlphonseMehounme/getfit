// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolveExerciseMedia } from '@/lib/media/resolve';
import { reportAlert } from '@/lib/observability/alerts';
import { expectNoAxeViolations, renderWithIntl } from '@/test/render';
import { ExerciseMedia } from './exercise-media';

vi.mock('@/lib/observability/alerts', () => ({ reportAlert: vi.fn() }));

const CATEGORIES = ['upper', 'lower', 'core', 'recovery', 'mobility', 'running'] as const;

describe('ExerciseMedia', () => {
  it('AGENTS §8: shows the exercise’s own image from the manifest', async () => {
    const media = resolveExerciseMedia('pull-up', 'upper', 'en');
    const { container } = renderWithIntl(<ExerciseMedia media={media} exerciseName="Pull-up" />);
    const img = screen.getByRole('img', { name: /^Pull-up seen from behind/ });
    expect(img.getAttribute('src')).toContain(encodeURIComponent('/media/exercises/pull-up.jpg'));
    expect(img.getAttribute('width')).toBe('99');
    expect(img.getAttribute('height')).toBe('78');
    await expectNoAxeViolations(container);
  });

  it('PRD §8 / D97: an image that fails to load shows the category fallback, reported once', async () => {
    vi.mocked(reportAlert).mockClear();
    const media = resolveExerciseMedia('pull-up', 'upper', 'en');
    const { container } = renderWithIntl(<ExerciseMedia media={media} exerciseName="Pull-up" />);
    fireEvent.error(container.querySelector('img')!);
    expect(screen.getByRole('img', { name: 'Pull-up: illustration coming soon' })).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(reportAlert).toHaveBeenCalledExactlyOnceWith('media_missing', {
      reason: 'load_failed',
      slug: 'pull-up',
    });
    await expectNoAxeViolations(container);
  });

  it('an image that failed before the page was interactive is caught too', () => {
    const proto = HTMLImageElement.prototype;
    const stubs = { complete: true, naturalWidth: 0, currentSrc: '/media/exercises/pull-up.jpg' };
    for (const [key, value] of Object.entries(stubs)) {
      Object.defineProperty(proto, key, { configurable: true, get: () => value });
    }
    try {
      vi.mocked(reportAlert).mockClear();
      renderWithIntl(
        <ExerciseMedia
          media={resolveExerciseMedia('pull-up', 'upper', 'en')}
          exerciseName="Pull-up"
        />,
      );
      expect(screen.getByRole('img', { name: 'Pull-up: illustration coming soon' })).toBeTruthy();
      expect(reportAlert).toHaveBeenCalledExactlyOnceWith('media_missing', {
        reason: 'load_failed',
        slug: 'pull-up',
      });
    } finally {
      for (const key of Object.keys(stubs))
        delete (proto as unknown as Record<string, unknown>)[key];
    }
  });

  it('P4-17: an eager image is fetched at once and first; others load lazily', () => {
    const media = resolveExerciseMedia('pull-up', 'upper', 'en');
    const { container, unmount } = renderWithIntl(
      <ExerciseMedia media={media} exerciseName="Pull-up" eager />,
    );
    const eager = container.querySelector('img')!;
    expect(eager.getAttribute('loading')).toBe('eager');
    expect(eager.getAttribute('fetchpriority')).toBe('high');
    unmount();
    const { container: lazy } = renderWithIntl(
      <ExerciseMedia media={media} exerciseName="Pull-up" />,
    );
    expect(lazy.querySelector('img')!.getAttribute('loading')).toBe('lazy');
  });

  it('D18 / D27: chin-up shows its category fallback, never the pull-up image', async () => {
    const media = resolveExerciseMedia('chin-up', 'upper', 'en');
    const { container } = renderWithIntl(<ExerciseMedia media={media} exerciseName="Chin-up" />);
    const fallback = screen.getByRole('img', { name: 'Chin-up: illustration coming soon' });
    expect(fallback.textContent).toBe('Illustration coming soon');
    expect(container.querySelector('img')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it.each(CATEGORIES)('has a fallback icon for the %s category', (category) => {
    const { container } = renderWithIntl(
      <ExerciseMedia media={{ kind: 'fallback', category }} exerciseName="Exercise" />,
    );
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('D15: labels the fallback in French', () => {
    renderWithIntl(
      <ExerciseMedia
        media={{ kind: 'fallback', category: 'mobility' }}
        exerciseName="Mobilité des hanches"
      />,
      'fr',
    );
    expect(
      screen.getByRole('img', { name: 'Mobilité des hanches : illustration bientôt disponible' }),
    ).toBeTruthy();
  });
});
