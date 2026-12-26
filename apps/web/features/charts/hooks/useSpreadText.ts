'use client';

import { useTranslations } from 'next-intl';
import type { ChartSpread } from '@statelite/api-client/types';
import type { ChartFormat } from './useChartFormat';

export function useSpreadText(format: ChartFormat) {
  const t = useTranslations('charts');
  return (name: string, spread: ChartSpread | undefined) => {
    if (!spread) return t('spreadEmpty', { name });
    const common = { name, value: format.value(spread.median), unit: format.unit, count: spread.nSessions };
    return spread.values.length > 0 ? t('spreadFew', common) : t('spread', { ...common, from: format.value(spread.q1), to: format.value(spread.q3) });
  };
}
