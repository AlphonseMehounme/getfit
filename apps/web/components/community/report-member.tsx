'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { REPORT_NOTE_MAX, REPORT_REASONS, reportSchema } from '@/lib/validation/community';
import type { ReportResult } from '@/server/services/community';
import { useCommunityAction } from './use-community-action';

// D118: report a member, or one of their messages, with a reason and an optional note. The ID is made here, so a
// retry never files two reports (AGENTS §6).
export function ReportMember({
  memberId,
  memberName,
  messageId = null,
  report,
  label,
}: {
  memberId: string;
  memberName: string;
  messageId?: string | null;
  report: (input: unknown) => Promise<ReportResult>;
  /** The opening button's label; "Report" by default. */
  label?: string;
}) {
  const t = useTranslations('Community.report');
  const id = useId();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [reportId, setReportId] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const { error, setError, pending, run } = useCommunityAction<ReportResult>();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const input = { id: reportId, memberId, messageId, reason, note };
    const parsed = reportSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      return setError(issue.path[0] === 'reason' ? 'reasonRequired' : issue.message);
    }
    run(
      () => report(input),
      () => {
        setSent(true);
        setOpen(false);
        setReason('');
        setNote('');
        setReportId(crypto.randomUUID());
      },
    );
  };

  const errorKey =
    error && ['reasonRequired', 'noteTooLong', 'rate_limited', 'offline'].includes(error)
      ? error
      : 'failed';

  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {label ?? t('open')}
      </Button>
      {sent ? (
        <Notice tone="info" title={t('sent')} live>
          {null}
        </Notice>
      ) : null}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={messageId ? t('messageTitle') : t('title', { name: memberName })}
      >
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-reason`} className="font-semibold">
              {t('reason')}
            </label>
            <Select
              id={`${id}-reason`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              <option value="" disabled>
                {t('reason')}
              </option>
              {REPORT_REASONS.map((value) => (
                <option key={value} value={value}>
                  {t(`reasons.${value}`)}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-note`} className="font-semibold">
              {t('note')}
            </label>
            <textarea
              id={`${id}-note`}
              rows={3}
              maxLength={REPORT_NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="border-control bg-background rounded-control focus-visible:outline-focus border p-3 focus-visible:outline-2"
            />
          </div>
          {error ? <FormAlert>{t(`errors.${errorKey}` as 'errors.failed')}</FormAlert> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t('sending') : t('submit')}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
