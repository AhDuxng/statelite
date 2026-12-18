'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from '@/components/ui/Dialog';
import { primaryButton, quietButton, textArea } from '@/components/ui/buttonStyles';
import { useErrorText } from './ThreadFormDialog';
import { useReport } from './hooks/useThreadActions';

interface ReportDialogProps {
  target: { threadId: number } | { commentId: number };
  onClose: () => void;
}

export function ReportDialog({ target, onClose }: ReportDialogProps) {
  const t = useTranslations('discussions');
  const common = useTranslations('common');
  const errorText = useErrorText();
  const report = useReport();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const done = report.isSuccess;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    report.mutate({ ...target, reason: reason.trim() }, { onError: (err) => setError(errorText(err)) });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? null : onClose())}
      title={t('reportH')}
      closeLabel={common('close')}
      maxWidth={520}
      footer={
        done ? (
          <button type="button" className={primaryButton} onClick={onClose}>
            {common('close')}
          </button>
        ) : (
          <>
            <button type="button" className={quietButton} onClick={onClose}>
              {t('cancel')}
            </button>
            <button type="submit" form="reportForm" disabled={report.isPending || reason.trim().length === 0} className={primaryButton}>
              {t('reportSubmit')}
            </button>
          </>
        )
      }
    >
      {done ? (
        <p role="status" className="m-0 px-6 py-5 text-[15px] text-text2">
          {t('reportDone')}
        </p>
      ) : (
        <form id="reportForm" onSubmit={submit} className="flex flex-col gap-3 px-6 py-5">
          <label htmlFor="reportReason" className="text-[14px] font-medium text-text2">
            {t('reportReason')}
          </label>
          <textarea
            id="reportReason"
            value={reason}
            maxLength={500}
            rows={4}
            placeholder={t('reportPlaceholder')}
            onChange={(event) => setReason(event.target.value)}
            className={textArea}
          />
          {error ? (
            <p role="alert" className="m-0 text-[14px] text-danger">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </Dialog>
  );
}
