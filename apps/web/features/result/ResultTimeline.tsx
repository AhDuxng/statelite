'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Series } from '@statelite/api-client/types';
import { LineChart } from '@/components/charts/LineChart';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { convertSpeed, formatNumber } from '@/lib/format';
import { useLineChart } from '@/lib/useLineChart';

const dlColor = '#39ACB6';
const ulColor = '#155E65';

export function ResultTimeline({ series }: { series: Series | null }) {
  const t = useTranslations('result');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const convert = (values: (number | null)[]) => values.map((value) => (value === null ? null : convertSpeed(value, unit)));
  const chartRef = useLineChart(
    series && series.tMs.length > 0
      ? {
          x: series.tMs.map((ms) => ms / 1000),
          series: [
            { values: convert(series.dlMbps), color: dlColor, label: t('dl') },
            { values: convert(series.ulMbps), color: ulColor, label: t('ul') },
          ],
          xIsTime: false,
          formatX: (value) => `${formatNumber(value, locale, 0)}${common('seconds')}`,
          formatY: (value) => formatNumber(value, locale, 0),
        }
      : null,
    220,
  );
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{t('timeline')}</h2>
      <LineChart
        chartRef={chartRef}
        ariaLabel={t('timelineAria')}
        height={220}
        emptyText={series && series.tMs.length > 0 ? null : common('notEnoughData')}
        legend={[
          { label: t('dl'), color: dlColor },
          { label: t('ul'), color: ulColor },
        ]}
      />
    </section>
  );
}
