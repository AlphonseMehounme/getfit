import { useTranslations } from 'next-intl';
import { LandingSection } from './section';
import type { ProgrammePreview } from '@/lib/landing/programme-preview';
import { cn } from '@/lib/utils/cn';

// PRD §7: the launch programme, from its content file: description, the 8 weeks with their focus (the deload week
// said in words, BR-17), equipment and level as they are.
export function LandingProgramme({ preview }: { preview: ProgrammePreview }) {
  const t = useTranslations('Landing.programme');
  return (
    <LandingSection id="programme" title={t('title')}>
      <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col gap-4 text-lg">
          <p className="font-semibold">{preview.title}</p>
          <p className="text-muted">{preview.description}</p>
          <p>{t(`level.${preview.difficulty}`)}</p>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2">
          {preview.weeks.map((week) => (
            <li
              key={week.number}
              className={cn(
                'rounded-card flex flex-col gap-1 border p-4',
                week.deload ? 'border-warning' : 'border-border',
              )}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {t('weekItem', { week: week.number, label: week.label })}
                </span>
                {week.deload ? (
                  <span className="text-warning text-sm font-semibold">{t('deload')}</span>
                ) : null}
              </span>
              <span className="text-muted text-sm">{week.focus}</span>
            </li>
          ))}
        </ol>
      </div>
    </LandingSection>
  );
}
