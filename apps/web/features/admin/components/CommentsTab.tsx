import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Segmented } from '@/components/ui/Segmented';
import { smallButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/format';
import { adminCalls, useAdminAction, useAdminComments } from '../hooks/useAdmin';
import { Actions, AdminTable, Badge, Badges, Cell, dangerButton, Person, Row, TableState } from './AdminTable';
import { PanelHeader } from './PanelHeader';

export function CommentsTab() {
  const t = useTranslations('admin');
  const d = useTranslations('discussions');
  const locale = useLocale();
  const [filter, setFilter] = useState<'all' | 'hidden'>('all');
  const comments = useAdminComments(filter === 'hidden', true);
  const action = useAdminAction();
  const items = comments.data ?? [];

  return (
    <section aria-labelledby="admin-panel-title" className="flex flex-col gap-4">
      <PanelHeader title={t('tabComments')} count={comments.data ? items.length : null} actionFailed={action.isError}>
        <Segmented
          label={t('tabComments')}
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('filterAll') },
            { value: 'hidden', label: d('hiddenBadge') },
          ]}
        />
      </PanelHeader>
      <TableState
        loading={comments.isPending}
        error={comments.isError}
        emptyText={items.length === 0 ? (filter === 'hidden' ? t('emptyHiddenComments') : t('emptyComments')) : null}
      >
        <AdminTable
          columns={[
            { label: t('colReply'), className: 'w-[44%]' },
            { label: t('colAuthor') },
            { label: t('colPosted') },
            { label: t('colStatus') },
            { label: t('colActions'), hidden: true },
          ]}
        >
          {items.map((comment) => (
            <Row key={comment.id}>
              <Cell>
                <p className="m-0 line-clamp-3 whitespace-pre-wrap text-ink">{comment.body}</p>
                <Link
                  href={`/discussions/${comment.threadId ?? ''}`}
                  className="mt-1 inline-block text-[13px] text-primary-text underline underline-offset-4 hover:text-deep"
                >
                  {t('on', { title: comment.threadTitle ?? '' })} #{comment.threadId}
                </Link>
              </Cell>
              <Cell label={t('colAuthor')}>
                <Person email={comment.authorEmail ?? null} fallback={d('deletedAccount')} note={comment.author.anonymous ? d('anonymous') : null} />
              </Cell>
              <Cell label={t('colPosted')} className="num whitespace-nowrap text-text2">
                {formatDateTime(comment.createdAt, locale)}
              </Cell>
              <Cell label={t('colStatus')}>
                <Badges>{comment.hidden ? <Badge tone="danger">{d('hiddenBadge')}</Badge> : <Badge>{t('visible')}</Badge>}</Badges>
              </Cell>
              <Cell>
                <Actions>
                  <button type="button" className={smallButton} disabled={action.isPending} onClick={() => action.mutate(adminCalls.patchComment(comment.id, { hidden: !comment.hidden }))}>
                    {comment.hidden ? d('unhide') : d('hide')}
                  </button>
                  <button
                    type="button"
                    className={dangerButton}
                    disabled={action.isPending}
                    onClick={() => {
                      if (window.confirm(d('deleteCommentConfirm'))) action.mutate(adminCalls.deleteComment(comment.id));
                    }}
                  >
                    {d('delete')}
                  </button>
                </Actions>
              </Cell>
            </Row>
          ))}
        </AdminTable>
      </TableState>
    </section>
  );
}
