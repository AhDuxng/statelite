import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { smallButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';
import { formatDateTime, formatNumber } from '@/lib/format';
import { adminCalls, useAdminAction, useAdminThreads } from '../hooks/useAdmin';
import { Actions, AdminTable, Badge, Badges, Cell, dangerButton, Person, Row, TableState } from './AdminTable';
import { PanelHeader, SearchForm } from './PanelHeader';

export function ThreadsTab() {
  const t = useTranslations('admin');
  const d = useTranslations('discussions');
  const locale = useLocale();
  const [q, setQ] = useState('');
  const threads = useAdminThreads(q, true);
  const action = useAdminAction();
  const items = threads.data ?? [];

  return (
    <section aria-labelledby="admin-panel-title" className="flex flex-col gap-4">
      <PanelHeader title={t('tabThreads')} count={threads.data ? items.length : null} actionFailed={action.isError}>
        <SearchForm value={q} onSearch={setQ} />
      </PanelHeader>
      <TableState loading={threads.isPending} error={threads.isError} emptyText={items.length === 0 ? (q ? t('emptySearch', { q }) : t('emptyThreads')) : null}>
        <AdminTable
          columns={[
            { label: t('colThread'), className: 'w-[36%]' },
            { label: t('colAuthor') },
            { label: t('colReplies'), className: 'text-right' },
            { label: t('colPosted') },
            { label: t('colStatus') },
            { label: t('colActions'), hidden: true },
          ]}
        >
          {items.map((thread) => (
            <Row key={thread.id}>
              <Cell>
                <Link href={`/discussions/${thread.id}`} className="text-[15px] font-medium text-ink hover:text-deep">
                  {thread.title} <span className="num font-normal text-text3">#{thread.id}</span>
                </Link>
              </Cell>
              <Cell label={t('colAuthor')}>
                <Person email={thread.authorEmail ?? null} fallback={d('deletedAccount')} note={thread.author.anonymous ? d('anonymous') : null} />
              </Cell>
              <Cell label={t('colReplies')} className="num text-right text-text2 max-md:text-left">
                {formatNumber(thread.commentCount, locale, 0)}
              </Cell>
              <Cell label={t('colPosted')} className="num whitespace-nowrap text-text2">
                {formatDateTime(thread.createdAt, locale)}
              </Cell>
              <Cell label={t('colStatus')}>
                <Badges>
                  {thread.status === 'open' ? <Badge tone="teal">{d('statusOpen')}</Badge> : <Badge>{d('statusClosed')}</Badge>}
                  {thread.locked ? <Badge>{d('lockedBadge')}</Badge> : null}
                  {thread.hidden ? <Badge tone="danger">{d('hiddenBadge')}</Badge> : null}
                </Badges>
              </Cell>
              <Cell>
                <Actions>
                  <button type="button" className={smallButton} disabled={action.isPending} onClick={() => action.mutate(adminCalls.patchThread(thread.id, { locked: !thread.locked }))}>
                    {thread.locked ? d('unlock') : d('lock')}
                  </button>
                  <button type="button" className={smallButton} disabled={action.isPending} onClick={() => action.mutate(adminCalls.patchThread(thread.id, { hidden: !thread.hidden }))}>
                    {thread.hidden ? d('unhide') : d('hide')}
                  </button>
                  <button
                    type="button"
                    className={dangerButton}
                    disabled={action.isPending}
                    onClick={() => {
                      if (window.confirm(d('deleteThreadConfirm'))) action.mutate(adminCalls.deleteThread(thread.id));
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
