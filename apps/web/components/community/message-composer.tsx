'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { MESSAGE_MAX, sendMessageSchema } from '@/lib/validation/community';
import type { SendResult } from '@/server/services/community';
import { useCommunityAction } from './use-community-action';

// D115–D116: writes a message. The ID is made here so a retry never duplicates (AGENTS §6); the text is kept when
// sending fails, and cleared once sent. Controls sit at the bottom of the chat, ≥ 48 px.

const KNOWN = new Set([
  'awaiting_reply',
  'link_with_minor',
  'unavailable',
  'not_found',
  'rate_limited',
  'messageRequired',
  'messageTooLong',
  'offline',
]);

export function MessageComposer({
  conversationId,
  send,
}: {
  conversationId: string;
  send: (input: unknown) => Promise<SendResult>;
}) {
  const t = useTranslations('Community.chat');
  const id = useId();
  const router = useRouter();
  const [messageId, setMessageId] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState('');
  const { error, setError, pending, run } = useCommunityAction<SendResult>();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const input = { conversationId, messageId, body };
    const parsed = sendMessageSchema.safeParse(input);
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    run(
      () => send(input),
      () => {
        setBody('');
        setMessageId(crypto.randomUUID());
        router.refresh();
      },
    );
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={id} className="sr-only">
        {t('message')}
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id={id}
          rows={2}
          maxLength={MESSAGE_MAX}
          value={body}
          placeholder={t('message')}
          onChange={(event) => setBody(event.target.value)}
          className="border-control bg-background rounded-control focus-visible:outline-focus min-h-12 flex-1 border p-3 focus-visible:outline-2"
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('sending') : t('send')}
        </Button>
      </div>
      {error ? (
        <FormAlert>
          {t(`errors.${KNOWN.has(error) ? error : 'failed'}` as 'errors.failed')}
        </FormAlert>
      ) : null}
    </form>
  );
}
