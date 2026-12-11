import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

// Layout shared by the landing page's sections: one h2 per section, named for assistive tech (aria-labelledby).

export function LandingSection({
  id,
  title,
  intro,
  tinted = false,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  /** Alternate sections sit on the secondary surface, to separate them without lines. */
  tinted?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className={cn(tinted && 'bg-surface')}>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id={`${id}-title`} className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {title}
          </h2>
          {intro ? <p className="text-muted text-lg">{intro}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

export interface IconItem {
  key: string;
  icon: LucideIcon;
  title: string;
  body: string;
}

/** A grid of short items, each with a decorative icon, a title (h3) and a sentence. */
export function IconGrid({ items, columns = 3 }: { items: IconItem[]; columns?: 2 | 3 }) {
  return (
    <ul
      className={cn(
        'grid gap-4 sm:grid-cols-2',
        columns === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2',
      )}
    >
      {items.map(({ key, icon: Icon, title, body }) => (
        <li
          key={key}
          className="border-border bg-background rounded-card flex flex-col gap-3 border p-5"
        >
          <span className="bg-surface text-accent rounded-control inline-flex size-10 items-center justify-center">
            <Icon aria-hidden="true" className="size-5" />
          </span>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-muted">{body}</p>
        </li>
      ))}
    </ul>
  );
}
