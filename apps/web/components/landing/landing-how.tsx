import { useTranslations } from 'next-intl';
import { LandingSection } from './section';

const STEPS = ['profile', 'train', 'review'] as const;

// PRD §6.2, §6.5, §6.9: onboarding, the daily session, the weekly review, in the order a user meets them.
export function LandingHow() {
  const t = useTranslations('Landing.how');
  return (
    <LandingSection id="how" title={t('title')} tinted>
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step}
            className="bg-background border-border rounded-card flex flex-col gap-3 border p-5"
          >
            <span
              aria-hidden="true"
              className="bg-accent text-accent-foreground inline-flex size-9 items-center justify-center rounded-full font-semibold tabular-nums"
            >
              {index + 1}
            </span>
            <h3 className="text-lg font-semibold">{t(`steps.${step}.title`)}</h3>
            <p className="text-muted">{t(`steps.${step}.body`)}</p>
          </li>
        ))}
      </ol>
    </LandingSection>
  );
}
