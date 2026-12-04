import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalDocument } from '@/components/legal/legal-document';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Legal.terms');
  return { title: t('title') };
}

// D85: the terms of use, public.
export default function TermsPage() {
  return <LegalDocument doc="terms" />;
}
