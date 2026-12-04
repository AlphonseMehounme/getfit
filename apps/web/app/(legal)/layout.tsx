import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LegalLinks } from '@/components/legal/legal-document';

// D85 / D8: the legal pages are public, signed in or not, in the UI's language.
export default async function LegalLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('Metadata');

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-8 px-4 py-12">
      <header>
        <Link href="/" className="text-accent text-2xl font-semibold tracking-tight">
          {t('title')}
        </Link>
      </header>
      <main>{children}</main>
      <footer className="border-border border-t pt-4">
        <LegalLinks />
      </footer>
    </div>
  );
}
