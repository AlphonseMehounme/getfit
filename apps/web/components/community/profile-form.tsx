'use client';

import { ageBand, type LocalDate, listedByDefault } from '@getfit/domain';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useState, useTransition } from 'react';
import { type UseFormRegisterReturn, useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { FormField } from '@/components/ui/form-field';
import { Notice } from '@/components/ui/notice';
import { schemaResolver } from '@/lib/onboarding/schema-resolver';
import {
  BIO_MAX,
  CITY_MAX,
  DISPLAY_NAME_MAX,
  joinCommunitySchema,
  publicProfileSchema,
} from '@/lib/validation/community';

// D112–D114, D120: joining Community and editing the public profile, checked with the server's schema (AGENTS §2).
// Joining shows the one-time notice of what others will see (D113) and asks the birth year once (D112): the "Show me"
// choice follows the age band (adults listed, minors hidden) until the member changes it.

export interface ProfileValues {
  displayName: string;
  city: string;
  bio: string;
  birthYear: string;
  listed: boolean;
  acceptsNewConversations: boolean;
}

type SubmitResult = { ok: true } | { ok: false; error: string };

const toInput = (mode: 'join' | 'edit') => (v: ProfileValues) => ({
  displayName: v.displayName,
  city: v.city,
  bio: v.bio,
  listed: v.listed,
  acceptsNewConversations: v.acceptsNewConversations,
  ...(mode === 'join' ? { birthYear: v.birthYear.trim() ? Number(v.birthYear) : undefined } : {}),
});

function Toggle({
  label,
  hint,
  registration,
}: {
  label: string;
  hint: string;
  registration: UseFormRegisterReturn;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        aria-describedby={`${id}-hint`}
        className="accent-accent mt-3 size-6 shrink-0"
        {...registration}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="flex min-h-12 items-center font-semibold">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-muted text-sm">
          {hint}
        </p>
      </div>
    </div>
  );
}

export function CommunityProfileForm({
  mode,
  initial,
  today,
  minor,
  submit,
  intro,
}: {
  mode: 'join' | 'edit';
  initial: ProfileValues;
  /** The member's local date, for the age band while typing a birth year (D112). */
  today: LocalDate;
  /** Edit mode: the member's band, from the server. */
  minor?: boolean;
  submit: (input: unknown) => Promise<SubmitResult>;
  intro?: ReactNode;
}) {
  const t = useTranslations('Community.profile');
  const tj = useTranslations('Community.join');
  const id = useId();
  const [status, setStatus] = useState<'idle' | 'saved' | 'offline' | 'failed' | 'tooYoung'>(
    'idle',
  );
  const [pending, startTransition] = useTransition();
  const schema = mode === 'join' ? joinCommunitySchema : publicProfileSchema;
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<ProfileValues>({
    resolver: schemaResolver(schema, toInput(mode)),
    defaultValues: initial,
  });
  const birthYear = useWatch({ control, name: 'birthYear' });
  const bioLength = useWatch({ control, name: 'bio' }).length;
  // A band only once four digits are typed, so "2" on the way to "2009" means nothing yet.
  const band =
    mode === 'join' && /^\d{4}$/.test(birthYear.trim()) ? ageBand(Number(birthYear), today) : null;
  /** D113: set once the member ticks or unticks "Show me" themselves. */
  const [chosen, setChosen] = useState(false);
  const isMinor = mode === 'edit' ? Boolean(minor) : band === 'minor';

  // D113: the default follows the age band until the member chooses.
  useEffect(() => {
    if (band && band !== 'under_min' && !chosen) setValue('listed', listedByDefault(band));
  }, [band, chosen, setValue]);

  const onValid = (values: ProfileValues) =>
    startTransition(async () => {
      setStatus('idle');
      if (!navigator.onLine) return setStatus('offline');
      const result = await submit(toInput(mode)(values)).catch(() => null);
      if (!result) return setStatus('offline');
      if (!result.ok) return setStatus(result.error === 'too_young' ? 'tooYoung' : 'failed');
      setStatus('saved');
    });

  const error = (key: keyof ProfileValues) => {
    const message = errors[key]?.message;
    return message ? t(`errors.${message}` as 'errors.failed') : undefined;
  };

  return (
    <form noValidate onSubmit={handleSubmit(onValid)} className="flex flex-col gap-5">
      {intro}
      {mode === 'join' ? (
        <Notice tone="info" title={tj('noticeTitle')}>
          {tj('noticeBody')}
        </Notice>
      ) : null}
      {status === 'saved' && mode === 'edit' ? (
        <Notice tone="info" title={t('saved')} live>
          {null}
        </Notice>
      ) : null}
      <FormField
        label={t('displayName')}
        hint={t('displayNameHint')}
        maxLength={DISPLAY_NAME_MAX}
        autoComplete="nickname"
        error={error('displayName')}
        {...register('displayName')}
      />
      <FormField
        label={t('city')}
        hint={t('cityHint')}
        maxLength={CITY_MAX}
        error={error('city')}
        {...register('city')}
      />
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-bio`} className="font-semibold">
          {t('bio')}
        </label>
        <textarea
          id={`${id}-bio`}
          rows={3}
          maxLength={BIO_MAX}
          aria-invalid={errors.bio ? true : undefined}
          aria-describedby={`${id}-bio-count${errors.bio ? ` ${id}-bio-error` : ''}`}
          className="border-control bg-background rounded-control focus-visible:outline-focus aria-invalid:border-danger border p-3 focus-visible:outline-2"
          {...register('bio')}
        />
        <p id={`${id}-bio-count`} className="text-muted text-sm tabular-nums">
          {t('bioCount', { count: bioLength, max: BIO_MAX })}
        </p>
        {errors.bio ? (
          <p id={`${id}-bio-error`} className="text-danger text-sm">
            {error('bio')}
          </p>
        ) : null}
      </div>
      {mode === 'join' ? (
        <FormField
          label={t('birthYear')}
          hint={t('birthYearHint')}
          inputMode="numeric"
          autoComplete="bday-year"
          error={band === 'under_min' ? t('errors.tooYoung') : error('birthYear')}
          {...register('birthYear')}
        />
      ) : null}
      {mode === 'join' && isMinor ? (
        <Notice tone="info" title={tj('noticeTitle')}>
          {tj('minorNote')}
        </Notice>
      ) : null}
      <Toggle
        label={t('listed')}
        hint={isMinor ? t('listedHintMinor') : t('listedHintAdult')}
        registration={register('listed', {
          onChange: () => {
            setChosen(true);
          },
        })}
      />
      <Toggle
        label={t('accepts')}
        hint={t('acceptsHint')}
        registration={register('acceptsNewConversations')}
      />
      {status === 'offline' || status === 'failed' || status === 'tooYoung' ? (
        <FormAlert>{t(`errors.${status}`)}</FormAlert>
      ) : null}
      <Button type="submit" disabled={pending || band === 'under_min'} className="self-start">
        {mode === 'join'
          ? pending
            ? tj('submitting')
            : tj('submit')
          : pending
            ? t('saving')
            : t('save')}
      </Button>
    </form>
  );
}
