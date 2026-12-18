'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { smallButton } from '@/components/ui/buttonStyles';
import { useRouter } from '@/i18n/navigation';
import { ReportDialog } from './ReportDialog';
import { ThreadFormDialog, useErrorText } from './ThreadFormDialog';
import { useDeleteThread, useUpdateThread, type ThreadInput, type ThreadPatchInput } from './hooks/useThreadActions';

interface ThreadActionsProps {
  threadId: number;
  status: 'open' | 'closed';
  locked: boolean;
  hidden: boolean;
  canEdit: boolean;
  canModerate: boolean;
  canReport: boolean;
  initial: ThreadInput;
}

export function ThreadActions(props: ThreadActionsProps) {
  const t = useTranslations('discussions');
  const router = useRouter();
  const errorText = useErrorText();
  const update = useUpdateThread();
  const deletion = useDeleteThread();
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || deletion.isPending;

  const patch = (change: ThreadPatchInput) => {
    setError(null);
    update.mutate({ id: props.threadId, patch: change }, { onSuccess: () => router.refresh(), onError: (err) => setError(errorText(err)) });
  };

  if (!props.canEdit && !props.canModerate && !props.canReport) return null;
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        {props.canEdit ? (
          <>
            <button type="button" className={smallButton} disabled={busy} onClick={() => setEditOpen(true)}>
              {t('edit')}
            </button>
            <button type="button" className={smallButton} disabled={busy} onClick={() => patch({ status: props.status === 'open' ? 'closed' : 'open' })}>
              {props.status === 'open' ? t('close') : t('reopen')}
            </button>
          </>
        ) : null}
        {props.canModerate ? (
          <>
            <button type="button" className={smallButton} disabled={busy} onClick={() => patch({ locked: !props.locked })}>
              {props.locked ? t('unlock') : t('lock')}
            </button>
            <button type="button" className={smallButton} disabled={busy} onClick={() => patch({ hidden: !props.hidden })}>
              {props.hidden ? t('unhide') : t('hide')}
            </button>
          </>
        ) : null}
        {props.canEdit ? (
          <button
            type="button"
            className={`${smallButton} text-danger hover:text-danger`}
            disabled={busy}
            onClick={() => {
              if (!window.confirm(t('deleteThreadConfirm'))) return;
              deletion.mutate(props.threadId, { onSuccess: () => router.push('/discussions'), onError: (err) => setError(errorText(err)) });
            }}
          >
            {t('delete')}
          </button>
        ) : null}
        {props.canReport ? (
          <button type="button" className={smallButton} onClick={() => setReportOpen(true)}>
            {t('report')}
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="m-0 text-[14px] text-danger">
          {error}
        </p>
      ) : null}
      {editOpen ? (
        <ThreadFormDialog
          open
          onOpenChange={setEditOpen}
          title={t('edit')}
          submitLabel={t('save')}
          initial={props.initial}
          showPublishNote={false}
          pending={update.isPending}
          onSubmit={(input) =>
            update.mutateAsync({ id: props.threadId, patch: input }).then(() => {
              setEditOpen(false);
              router.refresh();
            })
          }
        />
      ) : null}
      {reportOpen ? <ReportDialog target={{ threadId: props.threadId }} onClose={() => setReportOpen(false)} /> : null}
    </div>
  );
}
