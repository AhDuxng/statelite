import type { BoxShape } from '@/components/charts/BoxPlot';
import type { ChartBox, Charts, ChartSpread } from '@statelite/api-client/types';
import { scaleFromZero, type Scale } from './chartShapes';
import { scopeGroup } from './chartState';

const axisSteps = 6;

export function boxScale(spreads: ChartSpread[], shown: (value: number) => number, reference = 0): Scale {
  return scaleFromZero(Math.max(shown(reference), ...spreads.flatMap((spread) => [spread.high, ...spread.outliers]).map(shown)), axisSteps);
}

export function boxShape(spread: ChartSpread, at: (value: number) => number): BoxShape {
  return {
    low: at(spread.low),
    q1: at(spread.q1),
    median: at(spread.median),
    q3: at(spread.q3),
    high: at(spread.high),
    outliers: spread.outliers.map(at),
    values: spread.values.map(at),
  };
}

// The chosen scope, then the country it belongs to, then the provinces from the best median down.
export function orderBoxes(boxes: ChartBox[], scope: string, higherIsBetter: boolean): ChartBox[] {
  const rank = (box: ChartBox) => (box.code === scope ? 0 : scopeGroup(box.code) === 'country' ? 1 : 2);
  return boxes.slice().sort((a, b) => rank(a) - rank(b) || (higherIsBetter ? b.median - a.median : a.median - b.median));
}

// Every slot from the first to the last, so that a time without tests keeps its place on the axis.
export function slotsBetween(first: string, last: string, unit: Charts['timelineUnit']): string[] {
  const slots: string[] = [];
  const day = new Date(`${first}T00:00:00Z`);
  for (let at = first; at <= last; at = day.toISOString().slice(0, 10)) {
    slots.push(at);
    if (unit === 'month') day.setUTCMonth(day.getUTCMonth() + 1);
    else day.setUTCDate(day.getUTCDate() + (unit === 'week' ? 7 : 1));
  }
  return slots;
}
