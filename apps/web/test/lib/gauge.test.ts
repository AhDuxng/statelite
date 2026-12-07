import { describe, expect, it } from 'vitest';
import { arcPath, gaugeTicks, polar, valueToAngle } from '@/lib/gauge';

describe('gauge log scale', () => {
  it('places each label 30 degrees apart from 135 to 405', () => {
    expect(valueToAngle(0)).toBe(135);
    expect(valueToAngle(1)).toBe(165);
    expect(valueToAngle(5)).toBeCloseTo(195, 10);
    expect(valueToAngle(100)).toBeCloseTo(315, 10);
    expect(valueToAngle(1000)).toBe(405);
    expect(valueToAngle(5000)).toBe(405);
  });

  it('is linear between 0 and 1 and logarithmic above', () => {
    expect(valueToAngle(0.5)).toBe(150);
    expect(valueToAngle(Math.sqrt(10 * 25))).toBeCloseTo(225 + 15, 10);
  });

  it('matches the design arc endpoints', () => {
    const start = polar(135, 140);
    expect(start.x).toBeCloseTo(81.0, 0);
    expect(start.y).toBeCloseTo(279.0, 0);
    expect(arcPath(135, 405)).toBe('M81.0 279.0 A140 140 0 1 1 279.0 279.0');
    expect(gaugeTicks()).toHaveLength(46);
  });

  it('rounds tick coordinates so server and client markup match', () => {
    for (const tick of gaugeTicks()) {
      for (const value of [tick.x1, tick.y1, tick.x2, tick.y2]) expect(Math.round(value * 100) / 100).toBe(value);
    }
  });
});
