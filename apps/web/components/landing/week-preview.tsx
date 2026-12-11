import { useTranslations } from 'next-intl';
import type { PreviewDay, ProgrammePreview } from '@/lib/landing/programme-preview';
import { targetMessage } from '@/lib/format/target';
import { cn } from '@/lib/utils/cn';

// The hero's product preview: week 1 as the app lays it out, with Monday's Strength A opened. HTML, not a picture, so
// it is crisp, translated and read by screen readers. Content only (AGENTS §7): targets, never results.

type Featured = ProgrammePreview['featured'];

function DayRow({ day, featured }: { day: PreviewDay; featured?: Featured }) {
  const t = useTranslations('Landing.preview');
  const today = useTranslations('Today');
  const dayKey = String(day.dayOfWeek) as '1';
  const ceiling = day.ceiling ? targetMessage(day.ceiling, 'metric') : null;
  return (
    <li
      className={cn(
        'rounded-control flex flex-col gap-2 border px-3 py-2',
        featured ? 'border-accent border-2 bg-background' : 'border-border',
      )}
    >
      <div className="flex items-baseline gap-3">
        <span className="text-muted w-9 shrink-0 text-sm font-semibold">{t(`days.${dayKey}`)}</span>
        <span className="min-w-0 flex-1 font-medium">{day.title}</span>
        <span className="text-muted shrink-0 text-xs">
          {ceiling
            ? today(`target.${ceiling.key}`, ceiling.values)
            : today(`type.${day.sessionType}`)}
        </span>
      </div>
      {featured ? (
        <div className="flex flex-col gap-2 pl-12">
          {day.estimatedDurationMin !== null ? (
            <p className="text-muted text-sm">
              {t('duration', { minutes: day.estimatedDurationMin })}
            </p>
          ) : null}
          <ul className="flex flex-col gap-1 text-sm">
            {featured.exercises.map((exercise) => {
              const message = targetMessage(exercise.prescription, 'metric');
              return (
                <li key={exercise.slug} className="flex justify-between gap-3">
                  <span>{exercise.name}</span>
                  <span className="font-semibold tabular-nums">
                    {today(`target.${message.key}`, message.values)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

export function WeekPreview({ preview }: { preview: ProgrammePreview }) {
  const t = useTranslations('Landing.preview');
  return (
    <figure
      aria-label={t('label')}
      className="border-border bg-surface rounded-card flex flex-col gap-4 border p-4 shadow-sm sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <p className="text-accent text-sm font-semibold">
          {t('week', {
            week: preview.week.number,
            total: preview.durationWeeks,
            label: preview.week.label,
          })}
        </p>
        <p className="text-lg font-semibold">{preview.title}</p>
      </div>
      <ol className="flex flex-col gap-2">
        {preview.days.map((day) => (
          <DayRow
            key={day.dayOfWeek}
            day={day}
            featured={
              day.dayOfWeek === preview.featured.day.dayOfWeek ? preview.featured : undefined
            }
          />
        ))}
      </ol>
      <figcaption className="text-muted text-sm">{t('caption')}</figcaption>
    </figure>
  );
}
