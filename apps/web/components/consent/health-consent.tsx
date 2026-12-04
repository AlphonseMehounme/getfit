'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { PRIVACY_PATH } from '@/lib/auth/paths';

// D105 / GDPR art. 9: explicit consent before the first weight or check-in answer. Unticked by default, separate from
// anything else, and saying what it covers and how to withdraw it (D107). Ticking it shows the health fields; the
// consent itself is recorded on the server with the save.

export function HealthConsent({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useTranslations('HealthConsent');
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="border-border rounded-card flex flex-col gap-3 border p-4"
    >
      <p id={`${id}-title`} className="font-semibold">
        {t('title')}
      </p>
      <p className="text-muted text-sm">
        {t.rich('body', {
          privacy: (chunks) => (
            <Link
              href={PRIVACY_PATH}
              className="text-accent font-medium underline underline-offset-4"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
      <label htmlFor={`${id}-box`} className="flex min-h-12 cursor-pointer items-start gap-3">
        <input
          id={`${id}-box`}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="accent-accent mt-1 size-5 shrink-0"
        />
        <span>{t('label')}</span>
      </label>
    </div>
  );
}
