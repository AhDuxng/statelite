'use client';

import { useTranslations } from 'next-intl';
import type { LegendItem } from '../components/ToneLegend';
import { tones } from '../lib/tones';

export function useMedianLegend(median?: string): LegendItem[] {
  const t = useTranslations('charts');
  return [
    { label: t('better'), color: tones.better.fill },
    { label: t('worse'), color: tones.worse.fill },
    ...(median === undefined ? [] : [{ label: t('medianAt', { value: median }), color: tones.base.line, dashed: true }]),
  ];
}
