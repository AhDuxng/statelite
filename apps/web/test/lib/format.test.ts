import { describe, expect, it } from 'vitest';
import { convertSpeed, formatClock, formatDataSize, formatMs, formatSpeed } from '@/lib/format';

describe('format', () => {
  it('converts Mbit/s to MB/s with 1 MB/s = 8 Mbit/s', () => {
    expect(convertSpeed(80, 'mbyte')).toBe(10);
    expect(convertSpeed(80, 'mbit')).toBe(80);
  });

  it('formats speeds with locale separators and adaptive digits', () => {
    expect(formatSpeed(142.63, 'mbit', 'en')).toBe('143');
    expect(formatSpeed(18.44, 'mbit', 'en')).toBe('18.4');
    expect(formatSpeed(18.44, 'mbit', 'vi')).toBe('18,4');
    expect(formatSpeed(null, 'mbit', 'en')).toBe('—');
  });

  it('formats latency and sizes', () => {
    expect(formatMs(34.26, 'en')).toBe('34.3');
    expect(formatMs(140.4, 'en')).toBe('140');
    expect(formatDataSize(1900, 'en')).toEqual({ value: '1.90', unit: 'GB' });
    expect(formatDataSize(412.2, 'en')).toEqual({ value: '412', unit: 'MB' });
    expect(formatClock(63)).toBe('01:03');
  });
});
