import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Segmented } from '@/components/ui/Segmented';
import { smallButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/format';
import { adminCalls, useAdminAction, useAdminReports } from '../hooks/useAdmin';
import { Actions, AdminTable, Badge, Badges, Cell, Muted, Person, resolveButton, Row, TableState } from './AdminTable';
import { PanelHeader } from './PanelHeader';

export function ReportsTab() {
  const t = useTranslations('admin');
  const d = useTranslations('discussions');
  const locale = useLocale();
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const reports = useAdminReports(status, true);
  const action = useAdminAction();
  const items = reports.data ?? [];

  return (
    <section aria-labelledby="admin-panel-title" className="flex flex-col gap-4">
      <PanelHeader title={t('tabReports')} count={reports.data ? items.length : null} actionFailed={action.isError}>
        <Segmented
          label={t('tabReports')}
          size="sm"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'open', label: t('reportsOpen') },
            { value: 'resolved', label: t('reportsResolved') },
          ]}
        />
      </PanelHeader>
      <TableState
        loading={reports.isPending}
        error={reports.isError}
        emptyText={items.length === 0 ? (status === 'open' ? t('emptyReportsOpen') : t('emptyReportsResolved')) : null}
      >
        <AdminTable
          columns={[
            { label: t('colReport'), className: 'w-[38%]' },
            { label: t('colReason') },
            { label: t('colReporter') },
            { label: t('colStatus') },
            { label: t('colActions'), hidden: true },
          ]}
        >
          {items.map((report) => (
            <Row key={report.id}>
              <Cell>
                <p className="m-0 line-clamp-3 whitespace-pre-wrap text-ink">{report.snippet}</p>
                <Muted>
                  {report.commentId ? t('kindComment') : t('kindThread')} - {t('author', { email: report.authorEmail ?? d('deletedAccount') })}
                </Muted>
                <Link href={`/discussions/${report.threadId}`} className="mt-1 inline-block text-[13px] text-primary-text underline underline-offset-4 hover:text-deep">
                  {t('on', { title: report.threadTitle })} #{report.threadId}
                </Link>
              </Cell>
              <Cell label={t('colReason')}>
                <p className="m-0 line-clamp-4 whitespace-pre-wrap text-ink">{report.reason}</p>
              </Cell>
              <Cell label={t('colReporter')}>
                <Person email={report.reporterEmail} fallback={d('deletedAccount')} note={formatDateTime(report.createdAt, locale)} />
              </Cell>
              <Cell label={t('colStatus')}>
                <Badges>{report.targetHidden ? <Badge tone="danger">{d('hiddenBadge')}</Badge> : <Badge>{t('visible')}</Badge>}</Badges>
                {report.resolvedAt ? (
                  <Muted>
                    <span className="num">{t('resolvedAt', { time: formatDateTime(report.resolvedAt, locale) })}</span>
                  </Muted>
                ) : null}
              </Cell>
              <Cell>
                <Actions>
                  <button
                    type="button"
                    className={smallButton}
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate(
                        report.commentId
                          ? adminCalls.patchComment(report.commentId, { hidden: !report.targetHidden })
                          : adminCalls.patchThread(report.threadId, { hidden: !report.targetHidden }),
                      )
                    }
                  >
                    {report.targetHidden ? d('unhide') : d('hide')}
                  </button>
                  {report.resolvedAt ? null : (
                    <button type="button" className={resolveButton} disabled={action.isPending} onClick={() => action.mutate(adminCalls.resolveReport(report.id))}>
                      {t('resolve')}
                    </button>
                  )}
                </Actions>
              </Cell>
            </Row>
          ))}
        </AdminTable>
      </TableState>
    </section>
  );
}
