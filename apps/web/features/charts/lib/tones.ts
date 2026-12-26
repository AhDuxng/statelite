export type Tone = 'better' | 'worse' | 'base';

interface ToneColors {
  fill: string;
  line: string;
}

// Blue and coral stay apart for the three kinds of colour blindness (OKLab distance 11 or more, checked on the fills).
export const tones: Record<Tone, ToneColors> = {
  better: { fill: '#7FB3E6', line: '#3B78B8' },
  worse: { fill: '#F2A39B', line: '#CF6257' },
  base: { fill: '#C6D1D5', line: '#56666C' },
};

export function toneOf(value: number, reference: number, higherIsBetter: boolean): Tone {
  if (value === reference) return 'base';
  return value > reference === higherIsBetter ? 'better' : 'worse';
}

// The tones on the left (or lower) and right (or upper) side of the median.
export function tonesAround(higherIsBetter: boolean): { below: Tone; above: Tone } {
  return higherIsBetter ? { below: 'worse', above: 'better' } : { below: 'better', above: 'worse' };
}

export function binFill(from: number, to: number, median: number, higherIsBetter: boolean): string {
  const { below, above } = tonesAround(higherIsBetter);
  if (median <= from) return tones[above].fill;
  if (median >= to) return tones[below].fill;
  const at = `${((median - from) / (to - from)) * 100}%`;
  return `linear-gradient(to right, ${tones[below].fill} ${at}, ${tones[above].fill} ${at})`;
}
