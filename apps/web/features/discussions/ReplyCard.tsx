'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { linkButton, primaryButton, quietButton, textArea } from '@/components/ui/buttonStyles';
import { useRouter } from '@/i18n/navigation';
import { PostBody, PostCard, type PostHeader } from './components/PostCard';
import { ReportDialog } from './ReportDialog';
import { AnonymousCheckbox, useErrorText } from './ThreadFormDialog';
import { useDeleteComment, useUpdateComment } from './hooks/useThreadActions';

interface ReplyCardProps {
  id: number;
  body: string;
  anonymous: boolean;
  mine: boolean;
  hidden: boolean;
  header: PostHeader;
  canModerate: boolean;
  signedIn: boolean;
}

export function ReplyCard(props: ReplyCardProps) {
  const t = useTranslations('discussions');
  const router = useRouter();
  const errorText = useErrorText();
  const update = useUpdateComment();
  const deletion = useDeleteComment();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(props.body);
  const [anonymous, setAnonymous] = useState(props.anonymous);
  const [reportOpen, setReportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || deletion.isPending;
  const onError = (err: unknown) => setError(errorText(err));

  const actions = (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {props.mine && !editing ? (
        <button type="button" className={linkButton} onClick={() => setEditing(true)}>
          {t('edit')}
        </button>
      ) : null}
      {props.canModerate ? (
        <button
          type="button"
          className={linkButton}
          disabled={busy}
          onClick={() => update.mutate({ id: props.id, patch: { hidden: !props.hidden } }, { onSuccess: () => router.refresh(), onError })}
        >
          {props.hidden ? t('unhide') : t('hide')}
        </button>
      ) : null}
      {props.mine || props.canModerate ? (
        <button
          type="button"
          className={linkButton}
          disabled={busy}
          onClick={() => {
            if (window.confirm(t('deleteCommentConfirm'))) deletion.mutate(props.id, { onSuccess: () => router.refresh(), onError });
          }}
        >
          {t('delete')}
        </button>
      ) : null}
      {props.signedIn && !props.mine ? (
        <button type="button" className={linkButton} onClick={() => setReportOpen(true)}>
          {t('report')}
        </button>
      ) : null}
    </div>
  );

  return (
    <li className="list-none">
      <PostCard header={props.header} actions={actions}>
        {editing ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              update.mutate(
                { id: props.id, patch: { body: text.trim(), anonymous } },
                {
                  onSuccess: () => {
                    setEditing(false);
                    router.refresh();
                  },
                  onError,
                },
              );
            }}
          >
            <textarea value={text} maxLength={5000} rows={4} aria-label={t('edit')} onChange={(event) => setText(event.target.value)} className={textArea} />
            <AnonymousCheckbox id={`replyAnonymous${props.id}`} checked={anonymous} onChange={setAnonymous} />
            <div className="flex gap-2">
              <button type="submit" className={primaryButton} disabled={busy || text.trim().length === 0}>
                {t('save')}
              </button>
              <button
                type="button"
                className={quietButton}
                onClick={() => {
                  setEditing(false);
                  setText(props.body);
                  setAnonymous(props.anonymous);
                }}
              >
                {t('cancel')}
              </button>
            </div>
          </form>
        ) : (
          <PostBody text={props.body} />
        )}
        {error ? (
          <p role="alert" className="m-0 mt-2 text-[14px] text-danger">
            {error}
          </p>
        ) : null}
      </PostCard>
      {reportOpen ? <ReportDialog target={{ commentId: props.id }} onClose={() => setReportOpen(false)} /> : null}
    </li>
  );
}
