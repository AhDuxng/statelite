'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { BarChart } from '@/components/charts/BarChart';
import type { DistributionProps } from './DistributionFigure';
import { ChartFrame } from './components/ChartFrame';
import { useChartFormat } from './hooks/useChartFormat';
import { useMedianLegend } from './hooks/useMedianLegend';
import { edgeTicks, positionIn, scaleFromZero } from './lib/chartShapes';
import { binFill } from './lib/tones';

export function HistogramFigure({ metric, distribution, of }: DistributionProps) {
  const t = useTranslations('charts');
  const format = useChartFormat(metric);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const legend = useMedianLegend();
  const hint = t('hoverHint');
  const { edges, shares, counts, openEnded, median } = distribution;
  const scale = scaleFromZero(Math.max(...shares), 5);
  const describe = (index: number) =>
    t(index === shares.length - 1 && openEnded ? 'histLast' : 'histBin', {
      from: format.tick(format.shown(edges[index] ?? 0)),
      to: format.tick(format.shown(edges[index + 1] ?? 0)),
      unit: format.unit,
      share: format.percent(shares[index] ?? 0),
      count: counts[index] ?? 0,
      of,
    });
  return (
    <ChartFrame yLabel={t('histY', { of })} xLabel={format.unit} legend={legend} readoutRef={readoutRef} readoutHint={hint}>
      <BarChart
        ariaLabel={t('histAria')}
        height={280}
        bars={shares.map((share, index) => ({
          key: String(edges[index]),
          height: share > 0 ? share / scale.max : null,
          fill: binFill(edges[index] ?? 0, edges[index + 1] ?? 0, median, format.higherIsBetter),
        }))}
        yTicks={scale.ticks.map((tick) => ({ at: tick.at, label: `${format.tick(tick.value)}%` }))}
        xTicks={edgeTicks(edges, 9).map((tick) => ({ at: tick.at, label: format.tick(format.shown(tick.value)) }))}
        marker={{ at: positionIn(edges, median), label: t('medianAt', { value: format.value(median) }) }}
        onActive={(index) => {
          if (readoutRef.current) readoutRef.current.textContent = index === null ? hint : describe(index);
        }}
      />
    </ChartFrame>
  );
}
