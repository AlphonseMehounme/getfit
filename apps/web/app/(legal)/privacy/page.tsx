import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalDocument } from '@/components/legal/legal-document';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Legal.privacy');
  return { title: t('title') };
}

// D85 / PRD §12: the privacy policy, public.
export default function PrivacyPage() {
  return <LegalDocument doc="privacy" />;
}
