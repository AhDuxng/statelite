import { describe, expect, it } from 'vitest';
import type { ChartBox, ChartSpread } from '@statelite/api-client/types';
import { boxScale, boxShape, orderBoxes, slotsBetween } from '@/features/charts/lib/boxes';

const spread = (change: Partial<ChartSpread>): ChartSpread => ({ nSessions: 6, q1: 20, median: 30, q3: 40, low: 10, high: 50, outliers: [], values: [], ...change });

describe('orderBoxes', () => {
  const box = (code: string, median: number) => ({ code, median }) as ChartBox;
  const order = (boxes: ChartBox[], scope: string, higherIsBetter: boolean) => orderBoxes(boxes, scope, higherIsBetter).map((item) => item.code);

  it('puts the chosen province first, then the country, then the best median', () => {
    const boxes = [box('01', 100), box('VN', 50), box('48', 80), box('79', 200)];
    expect(order(boxes, '48', true)).toEqual(['48', 'VN', '79', '01']);
    expect(order(boxes, '48', false)).toEqual(['48', 'VN', '01', '79']);
  });

  it('starts with the own device', () => {
    expect(order([box('01', 100), box('VN', 50), box('me', 10)], 'me', true)).toEqual(['me', 'VN', '01']);
  });
});

describe('box positions', () => {
  it('leaves room for outliers and for the reference line', () => {
    const same = (value: number) => value;
    expect(boxScale([spread({ outliers: [190] })], same).max).toBeGreaterThanOrEqual(190);
    expect(boxScale([spread({})], same, 300).max).toBeGreaterThanOrEqual(300);
  });

  it('keeps every part of the box in order', () => {
    const shape = boxShape(spread({ outliers: [95], values: [] }), (value) => value / 100);
    expect(shape).toEqual({ low: 0.1, q1: 0.2, median: 0.3, q3: 0.4, high: 0.5, outliers: [0.95], values: [] });
  });
});

describe('slotsBetween', () => {
  it('keeps days without tests', () => {
    expect(slotsBetween('2026-12-30', '2027-01-02', 'day')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('steps by week and by month', () => {
    expect(slotsBetween('2026-12-14', '2026-12-28', 'week')).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
    expect(slotsBetween('2026-11-01', '2027-02-01', 'month')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01']);
  });
});
