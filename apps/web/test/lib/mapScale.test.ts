import { describe, expect, it } from 'vitest';
import { heatmapColor, scaleColors } from '@/lib/mapScale';

describe('heatmapColor', () => {
  it('fades from transparent to the darkest scale colour over heatmap density 0...1', () => {
    const expression = heatmapColor();
    expect(expression.slice(0, 5)).toEqual(['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(207, 237, 239, 0)']);
    expect(expression.slice(5)).toEqual([0.2, scaleColors[0], 0.4, scaleColors[1], 0.6, scaleColors[2], 0.8, scaleColors[3], 1, scaleColors[4]]);
  });
});
