import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Segmented } from '@/components/ui/Segmented';
import { smallButton } from '@/components/ui/buttonStyles';
import { formatDateTime } from '@/lib/format';
import { adminCalls, useAdminAction, useAdminSeries } from '../hooks/useAdmin';
import { Actions, AdminTable, Badge, Badges, Cell, Muted, Person, resolveButton, Row, TableState } from './AdminTable';
import { PanelHeader } from './PanelHeader';

export function SeriesTab() {
  const t = useTranslations('admin');
  const locale = useLocale();
  const [status, setStatus] = useState<'pending' | 'decided'>('pending');
  const requests = useAdminSeries(status);
  const action = useAdminAction();
  const items = requests.data ?? [];

  return (
    <section aria-labelledby="admin-panel-title" className="flex flex-col gap-4">
      <PanelHeader title={t('tabSeries')} count={requests.data ? items.length : null} actionFailed={action.isError}>
        <Segmented
          label={t('tabSeries')}
          size="sm"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'pending', label: t('seriesPending') },
            { value: 'decided', label: t('seriesDecided') },
          ]}
        />
      </PanelHeader>
      <TableState
        loading={requests.isPending}
        error={requests.isError}
        emptyText={items.length === 0 ? (status === 'pending' ? t('emptySeriesPending') : t('emptySeriesDecided')) : null}
      >
        <AdminTable
          columns={[
            { label: t('colRequester') },
            { label: t('colSeriesReason'), className: 'w-[42%]' },
            { label: t('colStatus') },
            { label: t('colActions'), hidden: true },
          ]}
        >
          {items.map((request) => (
            <Row key={request.id}>
              <Cell>
                <Person email={request.email} fallback="" note={formatDateTime(request.createdAt, locale)} />
              </Cell>
              <Cell label={t('colSeriesReason')}>
                <p className="m-0 whitespace-pre-wrap break-words text-ink">{request.reason}</p>
              </Cell>
              <Cell label={t('colStatus')}>
                <Badges>
                  <Badge tone={request.status === 'denied' ? 'danger' : undefined}>{t(`seriesStatus.${request.status}`)}</Badge>
                </Badges>
                {request.decidedAt ? (
                  <Muted>
                    <span className="num">
                      {formatDateTime(request.decidedAt, locale)}
                      {request.status === 'approved' ? ` - ${t('seriesLeft', { count: request.testsLeft })}` : ''}
                    </span>
                  </Muted>
                ) : null}
              </Cell>
              <Cell>
                {request.status === 'pending' ? (
                  <Actions>
                    <button type="button" className={resolveButton} disabled={action.isPending} onClick={() => action.mutate(adminCalls.decideSeries(request.id, true))}>
                      {t('approve')}
                    </button>
                    <button type="button" className={smallButton} disabled={action.isPending} onClick={() => action.mutate(adminCalls.decideSeries(request.id, false))}>
                      {t('deny')}
                    </button>
                  </Actions>
                ) : null}
              </Cell>
            </Row>
          ))}
        </AdminTable>
      </TableState>
    </section>
  );
}
