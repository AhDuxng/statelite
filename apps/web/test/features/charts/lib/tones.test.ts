import { describe, expect, it } from 'vitest';
import { binFill, toneOf, tones, tonesAround } from '@/features/charts/lib/tones';

describe('tones', () => {
  it('turns around with the direction of the metric', () => {
    expect([toneOf(300, 200, true), toneOf(300, 200, false), toneOf(200, 200, true)]).toEqual(['better', 'worse', 'base']);
    expect(tonesAround(false)).toEqual({ below: 'better', above: 'worse' });
  });

  it('splits only the bin that holds the median', () => {
    expect(binFill(100, 200, 250, true)).toBe(tones.worse.fill);
    expect(binFill(300, 400, 250, true)).toBe(tones.better.fill);
    expect(binFill(200, 300, 250, true)).toBe(`linear-gradient(to right, ${tones.worse.fill} 50%, ${tones.better.fill} 50%)`);
    expect(binFill(100, 200, 200, false)).toBe(tones.better.fill);
  });
});
