'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Charts } from '@statelite/api-client/types';
import { formatDate, formatMonthYear } from '@/lib/format';

export function useSlotName(unit: Charts['timelineUnit']) {
  const t = useTranslations('charts');
  const locale = useLocale();
  return (at: string) => t('slotName', { unit, day: formatDate(at, locale), month: formatMonthYear(at) });
}
