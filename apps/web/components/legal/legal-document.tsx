import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/auth/paths';
import { LEGAL, legalValues } from '@/lib/legal/legal';

// D85 · a legal text, rendered from the message catalogue (`Legal.<doc>`): a title, an introduction, then sections in
// catalogue order. A section has a `title`, paragraphs (keys starting with `p`) and an optional `items` list. The
// text is the catalogue's; this component only lays it out.

export type LegalDoc = 'privacy' | 'terms';

type Section = Record<string, string | Record<string, string>>;

const link = 'text-accent font-medium underline underline-offset-4 break-words';

export function LegalDocument({ doc }: { doc: LegalDoc }) {
  const t = useTranslations('Legal');
  const format = useFormatter();
  // The keys are read from the catalogue itself, so they can't be typed one by one.
  type Key = Parameters<typeof t>[0];
  const key = (path: string) => `${doc}.${path}` as Key;
  const sections = t.raw(key('sections')) as Record<string, Section>;

  const values = {
    ...legalValues(),
    mail: (chunks: ReactNode) => (
      <a href={`mailto:${LEGAL.controller.email}`} className={link}>
        {chunks}
      </a>
    ),
    cnil: (chunks: ReactNode) => (
      <a href="https://www.cnil.fr/fr/plaintes" className={link}>
        {chunks}
      </a>
    ),
    privacy: (chunks: ReactNode) => (
      <Link href={PRIVACY_PATH} className={link}>
        {chunks}
      </Link>
    ),
  };
  const rich = (path: string) => t.rich(key(path), values);

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{t(key('title'))}</h1>
        <p className="text-muted text-sm">
          {t('updated', {
            date: format.dateTime(new Date(`${LEGAL.updatedOn}T12:00:00Z`), { dateStyle: 'long' }),
          })}
        </p>
        <p className="text-lg">{rich('intro')}</p>
      </header>
      {Object.entries(sections).map(([id, section]) => (
        <section key={id} aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
          <h2 id={`${id}-heading`} className="text-xl font-semibold">
            {t(key(`sections.${id}.title`))}
          </h2>
          {Object.entries(section).map(([key, value]) => {
            if (key.startsWith('p')) return <p key={key}>{rich(`sections.${id}.${key}`)}</p>;
            if (key === 'items' && typeof value === 'object') {
              return (
                <ul key={key} className="flex list-disc flex-col gap-2 pl-5">
                  {Object.keys(value).map((item) => (
                    <li key={item}>{rich(`sections.${id}.items.${item}`)}</li>
                  ))}
                </ul>
              );
            }
            return null;
          })}
        </section>
      ))}
    </article>
  );
}

/** The links to both texts, for the landing page, the legal pages and Profile. */
export function LegalLinks({ className }: { className?: string }) {
  const t = useTranslations('Legal');
  return (
    <nav aria-label={t('links.label')} className={className}>
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        <li>
          <Link href={PRIVACY_PATH} className={`${link} inline-flex min-h-12 items-center`}>
            {t('links.privacy')}
          </Link>
        </li>
        <li>
          <Link href={TERMS_PATH} className={`${link} inline-flex min-h-12 items-center`}>
            {t('links.terms')}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
