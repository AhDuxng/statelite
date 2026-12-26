'use client';

import { useTranslations } from 'next-intl';
import type { ChartDistribution, Charts } from '@statelite/api-client/types';
import { SlotFigure } from './SlotFigure';

const hoursOfDay = Array.from({ length: 24 }, (_, hour) => hour);

export function HourFigure({ data, distribution }: { data: Charts; distribution: ChartDistribution }) {
  const t = useTranslations('charts');
  const byHour = new Map(data.hours.map((item) => [item.hour, item]));
  return (
    <SlotFigure
      metric={data.metric}
      distribution={distribution}
      slots={hoursOfDay.map((hour) => ({ key: String(hour), label: t('hourTick', { hour }), name: t('hourTick', { hour }), spread: byHour.get(hour) }))}
      labelEvery={{ phone: 3, desktop: 1 }}
      ariaLabel={t('hourAria')}
      xLabel={t('hourAxis')}
    />
  );
}
