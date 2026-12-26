'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ChartMetric } from '@statelite/api-client/types';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { convertSpeed, formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { isSpeed } from '../lib/chartState';

export function useChartFormat(metric: ChartMetric) {
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const speed = isSpeed(metric);
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return {
    locale,
    higherIsBetter: speed,
    unit: speed ? (unit === 'mbit' ? common('mbps') : common('mBps')) : common('ms'),
    shown: (value: number) => (speed ? convertSpeed(value, unit) : value),
    value: (value: number) => (speed ? formatSpeed(value, unit, locale) : formatMs(value, locale)),
    tick: (shown: number) => plain.format(shown),
    percent: (share: number) => `${formatNumber(share, locale, share > 0 && share < 10 && share % 1 !== 0 ? 1 : 0)}%`,
  };
}

export type ChartFormat = ReturnType<typeof useChartFormat>;
