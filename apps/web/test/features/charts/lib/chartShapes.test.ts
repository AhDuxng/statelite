import { describe, expect, it } from 'vitest';
import type { ChartDistribution } from '@statelite/api-client/types';
import { cdfCurve, edgeTicks, histogramRange, onSameValues, positionIn, scaleFromZero, shareReaching } from '@/features/charts/lib/chartShapes';

const distribution = (change: Partial<ChartDistribution>): ChartDistribution => ({
  n: 4, median: 25, q1: 17.5, q3: 32.5, p10: 13, p90: 37, min: 10, max: 40, medianLo: null, medianHi: null,
  edges: [0, 20, 40], shares: [25, 75], counts: [1, 3], openEnded: false,
  cdf: [{ value: 10, share: 25 }, { value: 20, share: 50 }, { value: 30, share: 75 }, { value: 40, share: 100 }],
  ...change,
});

describe('scaleFromZero', () => {
  it('covers the highest value with round steps', () => {
    for (const highest of [0.03, 0.9, 7, 33.3, 100, 487, 1234]) {
      const { max, ticks } = scaleFromZero(highest, 5);
      expect(max).toBeGreaterThanOrEqual(highest);
      expect(max).toBeLessThan(highest * 2);
      expect(ticks[0]).toEqual({ at: 0, value: 0 });
      expect(ticks[ticks.length - 1]?.at).toBe(1);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });

  it('keeps an axis when everything is zero', () => {
    expect(scaleFromZero(0, 5).max).toBe(1);
  });
});

describe('cdfCurve', () => {
  const range = { first: 0, last: 40 };

  it('starts at zero on the left edge and ends at 100', () => {
    const curve = cdfCurve(distribution({}), range);
    expect([curve.x[0], curve.share[0]]).toEqual([0, 0]);
    expect([curve.x.at(-1), curve.share.at(-1)]).toEqual([40, 100]);
  });

  it('stops below 100 at the right edge when outliers are cut off', () => {
    const curve = cdfCurve(distribution({ openEnded: true, cdf: [{ value: 10, share: 50 }, { value: 30, share: 99 }, { value: 900, share: 100 }] }), range);
    expect([curve.x.at(-1), curve.share.at(-1)]).toEqual([40, 99]);
  });

  it('counts a test at the value itself on both sides', () => {
    const curve = cdfCurve(distribution({}), range);
    const index = curve.x.indexOf(20);
    expect(shareReaching(curve, index, false)).toBe(50);
    expect(shareReaching(curve, index, true)).toBe(75);
    expect(shareReaching(curve, 0, true)).toBe(100);
  });

  it('puts two curves on one axis without changing either', () => {
    const other = distribution({ edges: [20, 60], cdf: [{ value: 25, share: 40 }, { value: 60, share: 100 }] });
    const shared = histogramRange(distribution({}), other);
    expect(shared).toEqual({ first: 0, last: 60 });
    const [a, b] = onSameValues(cdfCurve(distribution({}), shared), cdfCurve(other, shared));
    expect(a.x).toEqual([0, 10, 20, 25, 30, 40, 60]);
    expect(b.x).toEqual(a.x);
    expect(a.share).toEqual([0, 25, 50, 50, 75, 100, 100]);
    expect(b.share).toEqual([0, 0, 0, 40, 40, 40, 100]);
    expect(shareReaching(b, b.x.indexOf(25), true)).toBe(100);
    expect(shareReaching(b, b.x.indexOf(30), true)).toBe(60);
  });
});

describe('positions', () => {
  it('places edges and values on the same axis', () => {
    expect(edgeTicks([0, 10, 20], 9).map((tick) => tick.at)).toEqual([0, 0.5, 1]);
    expect(positionIn([0, 10, 20], 5)).toBe(0.25);
    expect(positionIn([0, 10, 20], 99)).toBe(1);
  });
});
