'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { HistoryItem } from '@statelite/api-client/types';
import { LineChart } from '@/components/charts/LineChart';
import { Segmented } from '@/components/ui/Segmented';
import { useDeleteSession } from '@/features/result/hooks/useSessionActions';
import { provinceName } from '@/features/result/lib/resultView';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { convertSpeed, formatDate, formatDateTime, formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { useLineChart } from '@/lib/useLineChart';
import { HistoryTable } from './components/HistoryTable';
import { HistoryView } from './components/HistoryView';
import { useDeleteAll, useHistory, type HistoryPeriod } from './hooks/useHistory';

const dlColor = '#39ACB6';
const ulColor = '#155E65';

export function HistoryPanel() {
  const t = useTranslations('history');
  const common = useTranslations('common');
  const modeT = useTranslations('modes');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const [period, setPeriod] = useState<HistoryPeriod>('30d');
  const history = useHistory(period);
  const deleteOne = useDeleteSession();
  const deleteAll = useDeleteAll();

  const items: HistoryItem[] = history.data?.pages.flatMap((page) => page.items) ?? [];
  const computed = items.filter((item) => item.status === 'computed').slice().reverse();
  const unitLabel = unit === 'mbit' ? common('mbps') : common('mBps');
  const chartRef = useLineChart(
    computed.length > 1
      ? {
          x: computed.map((_, index) => index),
          series: [
            { values: computed.map((item) => (item.dlMbps == null ? null : convertSpeed(item.dlMbps, unit))), color: dlColor, label: t('dl') },
            { values: computed.map((item) => (item.ulMbps == null ? null : convertSpeed(item.ulMbps, unit))), color: ulColor, label: t('ul') },
          ],
          xIsTime: false,
          formatX: (value) => {
            const item = computed[Math.round(value)];
            return item && Number.isInteger(value) ? formatDate(item.createdAt, locale).slice(0, 5) : '';
          },
          formatY: (value) => formatNumber(value, locale, 0),
        }
      : null,
    200,
  );

  const statusFor = (item: HistoryItem) => {
    if (item.status === 'computed') return null;
    if (item.status === 'expired') return t('expired');
    return t('pending');
  };

  const rows = items.map((item) => ({
    sessionId: item.sessionId,
    shareId: item.shareId,
    time: formatDateTime(item.createdAt, locale),
    place: provinceName(item, locale) ?? common('dash'),
    mode: modeT(item.mode),
    placeAndMode: [provinceName(item, locale), modeT(item.mode)].filter(Boolean).join(' - '),
    dl: formatSpeed(item.dlMbps, unit, locale),
    ul: formatSpeed(item.ulMbps, unit, locale),
    rtt: formatMs(item.rttIdleMs, locale),
    status: statusFor(item),
    linkable: item.status === 'computed',
  }));

  return (
    <HistoryView
      labels={{
        h1: t('h1'),
        csv: t('csv'),
        csvNote: t('csvNote'),
        trend: t('trend'),
        charts: t('charts'),
        deleteAll: t('deleteAll'),
        empty: t('empty'),
        startFirst: t('startFirst'),
        loadMore: t('loadMore'),
      }}
      countText={t('count', { count: items.length })}
      csvHref={`/v1/me/sessions.csv?period=${period}`}
      periodSelector={
        <Segmented
          label={t('period')}
          value={period}
          onChange={setPeriod}
          size="sm"
          options={[
            { value: '7d', label: t('p7d') },
            { value: '30d', label: t('p30d') },
            { value: 'all', label: t('pAll') },
          ]}
        />
      }
      trend={
        computed.length > 1 ? (
          <LineChart
            chartRef={chartRef}
            ariaLabel={t('trendAria')}
            height={200}
            legend={[
              { label: `${t('dl')} (${unitLabel})`, color: dlColor },
              { label: `${t('ul')} (${unitLabel})`, color: ulColor },
            ]}
          />
        ) : null
      }
      table={
        <HistoryTable
          labels={{
            time: t('colTime'),
            place: t('colPlace'),
            mode: t('colMode'),
            dl: `${t('dl')} (${unitLabel})`,
            ul: `${t('ul')} (${unitLabel})`,
            rtt: `${t('rttIdle')} (${common('ms')})`,
            actions: t('actions'),
            rowCsv: t('rowCsv'),
            rowDelete: t('rowDelete'),
          }}
          rows={rows}
          onDelete={(sessionId) => {
            if (window.confirm(t('deleteConfirm'))) deleteOne.mutate(sessionId);
          }}
        />
      }
      statusText={history.isPending ? common('loading') : history.isError ? t('error') : null}
      empty={!history.isPending && !history.isError && items.length === 0}
      hasMore={history.hasNextPage}
      loadingMore={history.isFetchingNextPage}
      onLoadMore={() => void history.fetchNextPage()}
      onDeleteAll={() => {
        if (window.confirm(t('deleteAllConfirm'))) deleteAll.mutate();
      }}
    />
  );
}
