'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import type { ChartDistribution, Charts } from '@statelite/api-client/types';
import { LineChart } from '@/components/charts/LineChart';
import { formatDateTime, formatDayMonth, formatNumber, formatTime } from '@/lib/format';
import { useLineChart } from '@/lib/useLineChart';
import { ChartFrame } from './components/ChartFrame';
import { useChartFormat } from './hooks/useChartFormat';
import { useMedianLegend } from './hooks/useMedianLegend';
import { tones, tonesAround } from './lib/tones';

const chartHeight = 300;
const dayMs = 86_400_000;
const bandColor = `${tones.base.fill}59`;

export function TestsFigure({ data, distribution }: { data: Charts; distribution: ChartDistribution }) {
  const t = useTranslations('charts');
  const format = useChartFormat(data.metric);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const legend = useMedianLegend(format.value(distribution.median));
  const { below, above } = tonesAround(format.higherIsBetter);
  const hint = t('hoverHint');
  const { tests } = data;
  const times = tests.map((test) => Date.parse(test.at));
  const withinDay = (times[times.length - 1] ?? 0) - (times[0] ?? 0) <= dayMs;
  const median = format.shown(distribution.median);
  const chartRef = useLineChart(
    {
      x: times.map((time) => time / 1000),
      series: [
        { values: tests.map((test) => format.shown(test.value)), color: tones[above].line, label: format.unit },
        { values: tests.map(() => median), color: tones.base.line, label: t('median'), dash: [5, 4], width: 1.5 },
      ],
      split: { axis: 'y', at: median, below: { line: tones[below].line }, above: { line: tones[above].line } },
      band: { from: format.shown(distribution.q1), to: format.shown(distribution.q3), color: bandColor },
      xIsTime: true,
      formatX: (value) => (withinDay ? formatTime : formatDayMonth)(new Date(value * 1000).toISOString(), format.locale),
      formatY: (value) => formatNumber(value, format.locale, 0),
      onCursor: (index) => {
        const test = index === null ? undefined : tests[index];
        if (readoutRef.current) {
          readoutRef.current.textContent = test ? t('testPoint', { time: formatDateTime(test.at, format.locale), value: format.value(test.value), unit: format.unit }) : hint;
        }
      },
    },
    chartHeight,
  );
  return (
    <ChartFrame
      yLabel={format.unit}
      xLabel={t('timeAxis')}
      legend={[...legend, { label: t('middleHalfShort'), color: bandColor }]}
      readoutRef={readoutRef}
      readoutHint={hint}
    >
      <LineChart chartRef={chartRef} ariaLabel={t('timeAria')} height={chartHeight} legend={[]} />
    </ChartFrame>
  );
}
