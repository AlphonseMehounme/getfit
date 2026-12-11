'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { conversationPath } from '@/lib/auth/paths';
import { MESSAGE_MAX, sayHiSchema } from '@/lib/validation/community';
import type { SayHiResult } from '@/server/services/community';
import { useCommunityAction } from './use-community-action';

// D115: "Say hi" opens a chat with a first message, "Hi!" pre-filled and editable. The IDs are made here, so a retried
// send never starts two conversations (AGENTS §6). On success the chat opens.

const KNOWN = new Set([
  'unavailable',
  'minor_protected',
  'account_too_new',
  'exists',
  'link_with_minor',
  'rate_limited',
  'offline',
  'messageRequired',
  'messageTooLong',
]);

export function SayHi({
  recipientId,
  recipientName,
  sayHi,
}: {
  recipientId: string;
  recipientName: string;
  sayHi: (input: unknown) => Promise<SayHiResult>;
}) {
  const t = useTranslations('Community.member');
  const id = useId();
  const router = useRouter();
  const [ids] = useState(() => ({
    conversationId: crypto.randomUUID(),
    messageId: crypto.randomUUID(),
  }));
  const [body, setBody] = useState(() => t('sayHiDefault'));
  const { error, setError, pending, run } = useCommunityAction<SayHiResult>();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const input = { ...ids, recipientId, body };
    const parsed = sayHiSchema.safeParse(input);
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    run(
      () => sayHi(input),
      (result) => router.push(conversationPath(result.conversationId)),
    );
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor={id} className="font-semibold">
        {t('sayHiLabel')}
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={MESSAGE_MAX}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-describedby={`${id}-hint`}
        className="border-control bg-background rounded-control focus-visible:outline-focus border p-3 focus-visible:outline-2"
      />
      <p id={`${id}-hint`} className="text-muted text-sm">
        {t('sayHiHint', { name: recipientName })}
      </p>
      {error ? (
        <FormAlert>
          {t(`errors.${KNOWN.has(error) ? error : 'failed'}` as 'errors.failed')}
        </FormAlert>
      ) : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t('sending') : t('sayHi')}
      </Button>
    </form>
  );
}
