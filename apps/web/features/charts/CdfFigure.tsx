'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef } from 'react';
import type { Charts } from '@statelite/api-client/types';
import { LineChart } from '@/components/charts/LineChart';
import { useLineChart } from '@/lib/useLineChart';
import type { DistributionProps } from './DistributionFigure';
import { ChartFrame } from './components/ChartFrame';
import { useChartFormat } from './hooks/useChartFormat';
import { useMedianLegend } from './hooks/useMedianLegend';
import { cdfCurve, histogramRange, onSameValues, shareReaching } from './lib/chartShapes';
import { tones, tonesAround } from './lib/tones';

const chartHeight = 300;
const areaOpacity = '66';
const quarters = [0, 25, 50, 75, 100];

export function CdfFigure({ metric, distribution, of, reference }: DistributionProps & { reference: Charts['reference'] }) {
  const t = useTranslations('charts');
  const locale = useLocale();
  const format = useChartFormat(metric);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const legend = useMedianLegend();
  const { below, above } = tonesAround(format.higherIsBetter);
  const hint = t('hoverHint');
  const place = reference ? (locale === 'vi' ? reference.nameVi : reference.nameEn) : '';

  const range = histogramRange(distribution, ...(reference ? [reference.distribution] : []));
  const own = cdfCurve(distribution, range);
  const [curve, other] = reference ? onSameValues(own, cdfCurve(reference.distribution, range)) : [own, null];
  const shareAt = (of: typeof curve, index: number) => format.percent(shareReaching(of, index, format.higherIsBetter));
  const describe = (index: number, value: number) => {
    const text = t(format.higherIsBetter ? 'cdfAtLeast' : 'cdfAtMost', { share: shareAt(curve, index), value: format.value(value), unit: format.unit, of });
    return other ? t('cdfCompared', { text, place, share: shareAt(other, index) }) : text;
  };

  const chartRef = useLineChart(
    {
      x: curve.x.map(format.shown),
      series: [
        { values: curve.share, color: tones[above].line, label: t('cdfY', { of }) },
        ...(other ? [{ values: other.share, color: tones.base.line, label: place, dash: [5, 4], width: 1.5 }] : []),
      ],
      xIsTime: false,
      stepped: true,
      yMax: 100,
      ySplits: quarters,
      split: {
        axis: 'x',
        at: format.shown(distribution.median),
        below: { line: tones[below].line, fill: tones[below].fill + areaOpacity },
        above: { line: tones[above].line, fill: tones[above].fill + areaOpacity },
      },
      formatX: format.tick,
      formatY: (share) => `${share}%`,
      onCursor: (index) => {
        const value = index === null ? undefined : curve.x[index];
        if (readoutRef.current) readoutRef.current.textContent = index === null || value === undefined ? hint : describe(index, value);
      },
    },
    chartHeight,
  );

  return (
    <ChartFrame
      yLabel={t('cdfY', { of })}
      xLabel={format.unit}
      legend={other ? [...legend, { label: place, color: tones.base.line, dashed: true }] : legend}
      readoutRef={readoutRef}
      readoutHint={hint}
    >
      <LineChart chartRef={chartRef} ariaLabel={t('cdfAria')} height={chartHeight} legend={[]} />
    </ChartFrame>
  );
}
