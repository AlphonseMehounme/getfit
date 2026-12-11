import { Search } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { COMMUNITY_PATH } from '@/lib/auth/paths';
import { cn } from '@/lib/utils/cn';
import { DIRECTORY_FILTERS, type DirectoryQuery } from '@/lib/validation/community';

// D114: search by name and the Everyone / Coaches filter. Both live in the address, so they work without JavaScript
// and can be shared.

const hrefFor = (q: string, filter: string) => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (filter !== 'everyone') params.set('filter', filter);
  const query = params.toString();
  return query ? `${COMMUNITY_PATH}?${query}` : COMMUNITY_PATH;
};

export function DirectoryFilters({ query }: { query: DirectoryQuery }) {
  const t = useTranslations('Community.directory');
  return (
    <div className="flex flex-col gap-3">
      <form role="search" action={COMMUNITY_PATH} className="flex gap-2">
        <label htmlFor="community-search" className="sr-only">
          {t('search')}
        </label>
        <Input
          id="community-search"
          type="search"
          name="q"
          defaultValue={query.q}
          placeholder={t('search')}
        />
        {query.filter !== 'everyone' ? (
          <input type="hidden" name="filter" value={query.filter} />
        ) : null}
        <button
          type="submit"
          aria-label={t('searchButton')}
          className="border-control hover:bg-surface rounded-control focus-visible:outline-focus inline-flex size-12 shrink-0 items-center justify-center border focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Search aria-hidden="true" className="size-5" />
        </button>
      </form>
      <nav aria-label={t('filterLabel')}>
        <ul className="flex gap-2">
          {DIRECTORY_FILTERS.map((filter) => (
            <li key={filter}>
              <Link
                href={hrefFor(query.q, filter)}
                aria-current={query.filter === filter ? 'true' : undefined}
                className={cn(
                  'rounded-control focus-visible:outline-focus inline-flex min-h-12 items-center border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2',
                  query.filter === filter
                    ? 'border-accent text-accent'
                    : 'border-control hover:bg-surface',
                )}
              >
                {t(filter)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
