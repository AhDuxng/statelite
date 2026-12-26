'use client';

import { useTranslations } from 'next-intl';
import type { ChartDistribution, ChartMetric, Charts } from '@statelite/api-client/types';
import { CdfFigure } from './CdfFigure';
import { HistogramFigure } from './HistogramFigure';
import { StatLine } from './components/StatLine';
import { useChartFormat } from './hooks/useChartFormat';

export interface DistributionProps {
  metric: ChartMetric;
  distribution: ChartDistribution;
  // 'devices': the shares weigh every device the same, so they are not shares of the tests.
  of: 'tests' | 'devices' | 'probes';
}

export function DistributionFigure({ kind, reference, ...shown }: DistributionProps & { kind: 'hist' | 'cdf'; reference: Charts['reference'] }) {
  const t = useTranslations('charts');
  const format = useChartFormat(shown.metric);
  const { distribution, of } = shown;
  return (
    <div className="flex flex-col gap-5">
      {kind === 'hist' ? <HistogramFigure {...shown} /> : <CdfFigure {...shown} reference={reference} />}
      <StatLine
        items={[
          { label: t('median'), value: `${format.value(distribution.median)} ${format.unit}` },
          { label: t('middleHalf', { of }), value: t('range', { from: format.value(distribution.q1), to: format.value(distribution.q3) }) },
          { label: t('minMax'), value: t('range', { from: format.value(distribution.min), to: format.value(distribution.max) }) },
        ]}
      />
    </div>
  );
}
