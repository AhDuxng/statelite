import { describe, expect, it } from 'vitest';
import type { PointCollection, ProvinceProps } from '@/lib/snapshot';
import { filterPoints, provinceCounts, provinceValue } from '@/features/map/lib/mapData';

const province: ProvinceProps = {
  code: 'VN-HN',
  slug: 'ha-noi',
  nameVi: 'Hà Nội',
  nameEn: 'Hanoi',
  center: [105.8, 21.0],
  bbox: [105.2, 20.5, 106.0, 21.4],
  windows: {
    '30': { nDevices: 1, nSessions: 2, dl: { p10: 120, p50: 120, p90: 120, nDevices: 1, nSessions: 2 }, ul: null, rtt: null },
    '90': {
      nDevices: 12,
      nSessions: 40,
      dl: { p10: 60, p50: 130, p90: 210, nDevices: 12, nSessions: 40 },
      ul: null,
      rtt: { p10: 25, p50: 32, p90: 50, nDevices: 9, nSessions: 31 },
    },
  },
};

describe('provinceValue', () => {
  it('shows a province from its first device and hides missing metrics', () => {
    expect(provinceValue(province, '30', 'dl')).toBe(120);
    expect(provinceValue(province, '90', 'dl')).toBe(130);
    expect(provinceValue(province, '90', 'ul')).toBeNull();
    expect(provinceValue(province, '730', 'rtt')).toBeNull();
  });
});

describe('filterPoints', () => {
  const now = Date.parse('2026-12-05T00:00:00Z');
  const points: PointCollection = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [105, 21] }, properties: { s: 'a', t: '2026-12-01T00:00:00Z', n: 'hn1', dl: 1, ul: 1, rtt: 1, c: 'VN', p: null } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [139, 35] }, properties: { s: 'b', t: '2026-12-02T00:00:00Z', n: 'jp1', dl: 1, ul: 1, rtt: 1, c: 'JP', p: null } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [106, 20] }, properties: { s: 'c', t: '2026-06-01T00:00:00Z', n: 'hn1', dl: 1, ul: 1, rtt: 1, c: 'VN', p: null } },
    ],
  };

  it('filters by country and time window', () => {
    expect(filterPoints(points, 'VN', 30, now).features.map((f) => f.properties.s)).toEqual(['a']);
    expect(filterPoints(points, null, 730, now).features).toHaveLength(3);
  });
});

describe('provinceCounts', () => {
  it('reads devices and tests of the chosen window, zero when the window is empty', () => {
    expect(provinceCounts(province, '90')).toEqual({ devices: 12, sessions: 40 });
    expect(provinceCounts(province, '730')).toEqual({ devices: 0, sessions: 0 });
  });
});
