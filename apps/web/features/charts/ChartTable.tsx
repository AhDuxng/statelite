'use client';

import { useTranslations } from 'next-intl';
import type { Charts, ChartSpread } from '@statelite/api-client/types';
import { formatDateTime } from '@/lib/format';
import { DataTable } from './components/DataTable';
import { useChartFormat } from './hooks/useChartFormat';
import { useSlotName } from './hooks/useSlotName';
import { orderBoxes } from './lib/boxes';
import type { ChartKind } from './lib/chartState';

export function ChartTable({ kind, data }: { kind: ChartKind; data: Charts }) {
  const t = useTranslations('charts');
  const format = useChartFormat(data.metric);
  const withUnit = (label: string) => `${label} (${format.unit})`;
  const slotName = useSlotName(data.timelineUnit);
  const { distribution } = data;
  const spreadHead = [withUnit(t('median')), withUnit(t('middleHalf', { of: 'devices' })), withUnit(t('minMax')), t('colTests')];
  const spreadCells = (spread: ChartSpread) => [
    format.value(spread.median),
    t('range', { from: format.value(spread.q1), to: format.value(spread.q3) }),
    t('range', { from: format.value(Math.min(spread.low, ...spread.outliers)), to: format.value(Math.max(spread.high, ...spread.outliers)) }),
    String(spread.nSessions),
  ];

  if (kind === 'hist' && distribution) {
    const { edges, shares, counts, openEnded } = distribution;
    return (
      <DataTable
        head={[withUnit(t('colRange')), t('colShare'), t('colTests')]}
        rows={shares.map((share, index) => {
          const from = format.tick(format.shown(edges[index] ?? 0));
          const to = format.tick(format.shown(edges[index + 1] ?? 0));
          return [index === shares.length - 1 && openEnded ? t('from', { from }) : t('range', { from, to }), format.percent(share), String(counts[index] ?? 0)];
        })}
      />
    );
  }
  if (kind === 'cdf' && distribution) {
    return (
      <DataTable
        head={[withUnit(t('colValue')), t('colAtMost')]}
        rows={distribution.cdf.map((point) => [format.value(point.value), format.percent(point.share)])}
      />
    );
  }
  if (kind === 'time' && data.scope === 'me') {
    return (
      <DataTable
        head={[t('colTime'), withUnit(t('colValue'))]}
        rows={data.tests.map((test) => [formatDateTime(test.at, format.locale), format.value(test.value)])}
      />
    );
  }
  if (kind === 'time') {
    return <DataTable head={[t('colTime'), ...spreadHead]} rows={data.timeline.map((slot) => [slotName(slot.at), ...spreadCells(slot)])} />;
  }
  if (kind === 'hour') {
    return <DataTable head={[t('colHour'), ...spreadHead]} rows={data.hours.map((item) => [t('hourTick', { hour: item.hour }), ...spreadCells(item)])} />;
  }
  return (
    <DataTable
      head={[t('colGroup'), ...spreadHead]}
      rows={orderBoxes(data.boxes, data.scope, format.higherIsBetter).map((box) => [
        box.code === 'me' ? t('scopeMe') : ((format.locale === 'vi' ? box.nameVi : box.nameEn) ?? box.code),
        ...spreadCells(box),
      ])}
    />
  );
}
