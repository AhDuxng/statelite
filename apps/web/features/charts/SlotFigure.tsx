'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import type { ChartDistribution, ChartMetric, ChartSpread } from '@statelite/api-client/types';
import { BoxPlot } from '@/components/charts/BoxPlot';
import { ChartFrame } from './components/ChartFrame';
import { useChartFormat } from './hooks/useChartFormat';
import { useMedianLegend } from './hooks/useMedianLegend';
import { useSpreadText } from './hooks/useSpreadText';
import { boxScale, boxShape } from './lib/boxes';
import { toneOf, tones } from './lib/tones';

export interface Slot {
  key: string;
  label: string;
  name: string;
  spread: ChartSpread | undefined;
}

interface SlotFigureProps {
  metric: ChartMetric;
  distribution: ChartDistribution;
  slots: Slot[];
  labelEvery: { phone: number; desktop: number };
  ariaLabel: string;
  xLabel: string;
}

export function SlotFigure({ metric, distribution, slots, labelEvery, ariaLabel, xLabel }: SlotFigureProps) {
  const t = useTranslations('charts');
  const format = useChartFormat(metric);
  const describe = useSpreadText(format);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const legend = useMedianLegend(format.value(distribution.median));
  const hint = t('hoverHint');
  const scale = boxScale(
    slots.flatMap((slot) => slot.spread ?? []),
    format.shown,
    distribution.median,
  );
  const at = (value: number) => format.shown(value) / scale.max;
  return (
    <ChartFrame yLabel={format.unit} xLabel={xLabel} legend={legend} readoutRef={readoutRef} readoutHint={hint} note={t('boxHow')}>
      <BoxPlot
        ariaLabel={ariaLabel}
        height={300}
        yTicks={scale.ticks.map((tick) => ({ at: tick.at, label: format.tick(tick.value) }))}
        level={{ at: at(distribution.median), color: tones.base.line }}
        columns={slots.map((slot, index) => ({
          key: slot.key,
          shape: slot.spread ? boxShape(slot.spread, at) : null,
          ...tones[toneOf(slot.spread?.median ?? distribution.median, distribution.median, format.higherIsBetter)],
          label: index % labelEvery.desktop === 0 ? slot.label : '',
          desktopOnly: index % labelEvery.phone !== 0,
        }))}
        onActive={(index) => {
          const slot = index === null ? undefined : slots[index];
          if (readoutRef.current) readoutRef.current.textContent = slot ? describe(slot.name, slot.spread) : hint;
        }}
      />
    </ChartFrame>
  );
}
