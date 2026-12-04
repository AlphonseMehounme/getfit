'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { Notice } from '@/components/ui/notice';
import { Scale } from '@/components/ui/scale';
import { Select } from '@/components/ui/select';
import { schemaResolver } from '@/lib/onboarding/schema-resolver';
import { FEEDBACK_MAX_LENGTH, FEEDBACK_SCREENS, feedbackSchema } from '@/lib/validation/feedback';
import type { SendFeedbackResult } from '@/server/services/feedback';

// P4-13 · D82 / D108: beta feedback from Profile: a message (required), the screen it's about and a rating (both
// optional). Checked with the server's schema (AGENTS §2); the ID is the device's, so a retry never duplicates. It
// needs a connection (D87). What was typed is kept when sending fails.

interface Values {
  message: string;
  screen: string;
  rating: string | null;
}

const EMPTY: Values = { message: '', screen: '', rating: null };
type Failure = 'offline' | 'failed' | 'rateLimited';

export function SendFeedback({ send }: { send: (input: unknown) => Promise<SendFeedbackResult> }) {
  const t = useTranslations('Profile.feedback');
  const id = useId();
  const [feedbackId, setFeedbackId] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState<'idle' | 'sent' | Failure>('idle');
  const [pending, startTransition] = useTransition();
  const toInput = (v: Values) => ({
    id: feedbackId,
    message: v.message,
    screen: v.screen || null,
    rating: v.rating ? Number(v.rating) : null,
  });
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: schemaResolver(feedbackSchema, toInput),
    defaultValues: EMPTY,
  });
  const length = useWatch({ control, name: 'message' }).length;

  const onValid = (values: Values) =>
    startTransition(async () => {
      setStatus('idle');
      if (!navigator.onLine) return setStatus('offline');
      const result = await send(toInput(values)).catch(() => null);
      if (!result) return setStatus('offline');
      if (!result.ok) return setStatus(result.error === 'rate_limited' ? 'rateLimited' : 'failed');
      reset(EMPTY);
      setFeedbackId(crypto.randomUUID());
      setStatus('sent');
    });

  const messageError = errors.message?.message;
  return (
    <form noValidate onSubmit={handleSubmit(onValid)} className="flex flex-col gap-4">
      <p className="text-muted">{t('intro')}</p>
      {status === 'sent' ? (
        <Notice tone="info" title={t('sentTitle')} live>
          {t('sent')}
        </Notice>
      ) : null}
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-message`} className="font-semibold">
          {t('message')}
        </label>
        <textarea
          id={`${id}-message`}
          rows={4}
          maxLength={FEEDBACK_MAX_LENGTH}
          aria-invalid={messageError ? true : undefined}
          aria-describedby={`${id}-count${messageError ? ` ${id}-error` : ''}`}
          className="border-control bg-background rounded-control focus-visible:outline-focus aria-invalid:border-danger border p-3 focus-visible:outline-2"
          {...register('message')}
        />
        <p id={`${id}-count`} className="text-muted text-sm tabular-nums">
          {t('count', { count: length, max: FEEDBACK_MAX_LENGTH })}
        </p>
        {messageError ? (
          <p id={`${id}-error`} className="text-danger text-sm">
            {t(`errors.${messageError === 'messageTooLong' ? 'tooLong' : 'required'}`)}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-screen`} className="font-semibold">
          {t('screen')}
        </label>
        <Select id={`${id}-screen`} {...register('screen')}>
          <option value="">{t('screenNone')}</option>
          {FEEDBACK_SCREENS.map((screen) => (
            <option key={screen} value={screen}>
              {t(`screens.${screen}`)}
            </option>
          ))}
        </Select>
      </div>
      <Scale legend={t('rating')} hint={t('ratingHint')} {...register('rating')} />
      {status === 'offline' || status === 'failed' || status === 'rateLimited' ? (
        <FormAlert>{t(`errors.${status}`)}</FormAlert>
      ) : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t('sending') : t('send')}
      </Button>
    </form>
  );
}
