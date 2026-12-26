'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ChartDistribution, Charts } from '@statelite/api-client/types';
import { formatDayMonth, formatMonthYear } from '@/lib/format';
import { SlotFigure } from './SlotFigure';
import { useSlotName } from './hooks/useSlotName';
import { slotsBetween } from './lib/boxes';

const labelsOnDesktop = 12;
const labelsOnPhone = 6;

export function PeriodFigure({ data, distribution }: { data: Charts; distribution: ChartDistribution }) {
  const t = useTranslations('charts');
  const locale = useLocale();
  const nameOf = useSlotName(data.timelineUnit);
  const bySlot = new Map(data.timeline.map((slot) => [slot.at, slot]));
  const slots = slotsBetween(data.timeline[0]?.at ?? '', data.timeline[data.timeline.length - 1]?.at ?? '', data.timelineUnit);
  const desktop = Math.ceil(slots.length / labelsOnDesktop);
  return (
    <SlotFigure
      metric={data.metric}
      distribution={distribution}
      slots={slots.map((at) => ({
        key: at,
        label: data.timelineUnit === 'month' ? formatMonthYear(at) : formatDayMonth(at, locale),
        name: nameOf(at),
        spread: bySlot.get(at),
      }))}
      labelEvery={{ phone: desktop * Math.ceil(slots.length / desktop / labelsOnPhone), desktop }}
      ariaLabel={t('slotAria')}
      xLabel={t('slotAxis', { unit: data.timelineUnit })}
    />
  );
}
