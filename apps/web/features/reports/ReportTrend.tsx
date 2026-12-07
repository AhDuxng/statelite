'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Report } from '@statelite/api-client/types';
import { LineChart } from '@/components/charts/LineChart';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { convertSpeed, formatNumber } from '@/lib/format';
import { useLineChart } from '@/lib/useLineChart';

export function ReportTrend({ trend }: { trend: Report['trend'] }) {
  const t = useTranslations('reports');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const ordered = trend.slice().sort((a, b) => a.period.localeCompare(b.period));
  const chartRef = useLineChart(
    ordered.length > 1
      ? {
          x: ordered.map((_, index) => index),
          series: [
            {
              values: ordered.map((item) => (item.dlMbps == null ? null : convertSpeed(item.dlMbps, unit))),
              color: '#39ACB6',
              label: t('nation'),
            },
          ],
          xIsTime: false,
          formatX: (value) => (Number.isInteger(value) ? (ordered[value]?.period ?? '') : ''),
          formatY: (value) => formatNumber(value, locale, 0),
        }
      : null,
    200,
  );
  return (
    <LineChart
      chartRef={chartRef}
      ariaLabel={t('trendAria')}
      height={200}
      emptyText={ordered.length > 1 ? null : common('notEnoughData')}
      legend={[{ label: `${t('nation')} · ${unit === 'mbit' ? common('mbps') : common('mBps')}`, color: '#39ACB6' }]}
    />
  );
}
