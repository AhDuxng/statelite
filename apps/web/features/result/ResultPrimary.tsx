'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Metrics } from '@statelite/api-client/types';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { formatMs, formatSpeed } from '@/lib/format';
import { PrimaryMetrics } from './components/PrimaryMetrics';

export function ResultPrimary({ metrics }: { metrics: Metrics }) {
  const t = useTranslations('result');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const unitLabel = unit === 'mbit' ? common('mbps') : common('mBps');
  return (
    <PrimaryMetrics
      ariaLabel={t('primaryAria')}
      items={[
        { label: t('dl'), value: formatSpeed(metrics.dlMbpsSteady ?? metrics.dlMbpsMean, unit, locale), unit: unitLabel },
        { label: t('ul'), value: formatSpeed(metrics.ulMbpsSteady ?? metrics.ulMbpsMean, unit, locale), unit: unitLabel },
        { label: t('rttIdle'), value: formatMs(metrics.rttIdleMin ?? metrics.rttIdleP50, locale), unit: t('minRtt') },
        {
          label: t('rttLoaded'),
          value: formatMs(metrics.rttDlP50, locale),
          secondary: formatMs(metrics.rttUlP50, locale),
          unit: t('dlul'),
        },
      ]}
    />
  );
}
