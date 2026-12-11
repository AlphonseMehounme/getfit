import { getTranslations } from 'next-intl/server';

export default async function CommunityLoading() {
  const t = await getTranslations('Community');
  return (
    <p role="status" className="text-muted">
      {t('loading')}
    </p>
  );
}
