'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import type { Charts } from '@statelite/api-client/types';
import { BoxPlot } from '@/components/charts/BoxPlot';
import { ChartFrame } from './components/ChartFrame';
import { useChartFormat } from './hooks/useChartFormat';
import { useSpreadText } from './hooks/useSpreadText';
import { boxScale, boxShape, orderBoxes } from './lib/boxes';
import { toneOf, tones } from './lib/tones';

export function BoxFigure({ data }: { data: Charts }) {
  const t = useTranslations('charts');
  const format = useChartFormat(data.metric);
  const describe = useSpreadText(format);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const hint = t('hoverHint');
  const boxes = orderBoxes(data.boxes, data.scope, format.higherIsBetter);
  const scale = boxScale(boxes, format.shown);
  const at = (value: number) => format.shown(value) / scale.max;
  const nameOf = (box: (typeof boxes)[number]) => (box.code === 'me' ? t('scopeMe') : ((format.locale === 'vi' ? box.nameVi : box.nameEn) ?? box.code));
  const chosen = boxes.find((box) => box.code === data.scope);
  const compared = chosen && boxes.length > 1 ? chosen : null;
  return (
    <ChartFrame
      yLabel={format.unit}
      xLabel=""
      legend={
        compared
          ? [
              { label: compared.code === 'me' ? t('medianMine') : t('medianOf', { place: nameOf(compared) }), color: tones.base.line, dashed: true },
              { label: t('betterMedian'), color: tones.better.fill },
              { label: t('worseMedian'), color: tones.worse.fill },
            ]
          : []
      }
      readoutRef={readoutRef}
      readoutHint={hint}
      note={t('boxHow')}
    >
      <BoxPlot
        ariaLabel={t(compared ? 'boxAria' : 'boxAriaOne')}
        height={320}
        columnWidth={{ min: 84, max: 220 }}
        yTicks={scale.ticks.map((tick) => ({ at: tick.at, label: format.tick(tick.value) }))}
        level={compared ? { at: at(compared.median), color: tones.base.line } : null}
        columns={boxes.map((box) => ({
          key: box.code,
          shape: boxShape(box, at),
          ...tones[chosen ? toneOf(box.median, chosen.median, format.higherIsBetter) : 'base'],
          label: nameOf(box),
          value: `${format.value(box.median)} ${format.unit}`,
          note: t('count', { count: box.nSessions }),
          strong: box.code === data.scope,
        }))}
        onActive={(index) => {
          const box = index === null ? undefined : boxes[index];
          if (readoutRef.current) readoutRef.current.textContent = box ? describe(nameOf(box), box) : hint;
        }}
      />
    </ChartFrame>
  );
}
