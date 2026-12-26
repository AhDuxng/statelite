import { describe, expect, it } from 'vitest';
import type { ChartArea } from '@statelite/api-client/types';
import { areaOptions, busiestArea, chartQueryString, parseChartState, scopeGroup } from '@/features/charts/lib/chartState';

const area = (code: string, nameVi: string, nSessions: number): ChartArea => ({ code, nameVi, nameEn: nameVi, nDevices: nSessions > 0 ? 1 : 0, nSessions });

describe('parseChartState', () => {
  it('reads every field from the address', () => {
    expect(parseChartState({ s: '01', m: 'rtt', c: 'cdf', p: '30d' }, 'VN')).toEqual({ scope: '01', metric: 'rtt', kind: 'cdf', period: '30d' });
  });

  it('falls back on unknown values', () => {
    expect(parseChartState({ s: 'vn; drop', m: 'x', c: ['hist', 'cdf'], p: '1y' }, 'me')).toEqual({ scope: 'me', metric: 'dl', kind: 'hist', period: 'all' });
  });

  it('survives a round trip', () => {
    const state = { scope: 'JP', metric: 'rttDl', kind: 'box', period: '7d' } as const;
    expect(parseChartState(Object.fromEntries(new URLSearchParams(chartQueryString(state))), 'me')).toEqual(state);
  });
});

describe('areas', () => {
  it('tells the three kinds of scope apart', () => {
    expect(['me', '01', 'VN'].map(scopeGroup)).toEqual(['me', 'province', 'country']);
  });

  it('puts areas with data first, each part by name', () => {
    const areas = [area('01', 'Hà Nội', 3), area('02', 'An Giang', 0), area('03', 'Đà Nẵng', 9), area('04', 'Cà Mau', 0)];
    expect(areaOptions(areas, 'vi').map((item) => item.code)).toEqual(['03', '01', '02', '04']);
    expect(busiestArea(areas)).toBe('03');
    expect(busiestArea([])).toBeNull();
  });
});
