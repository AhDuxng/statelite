import { describe, expect, it } from 'vitest';
import type { Position } from 'geojson';
import { provinceAt } from '@/features/measure/lib/provinceAt';
import type { ProvinceCollection, ProvinceFeature, ProvinceProps } from '@/lib/snapshot';

const square = (x: number, y: number, size: number): Position[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];

const props = (code: string, bbox: ProvinceProps['bbox']): ProvinceProps => ({
  code,
  slug: code,
  nameVi: code,
  nameEn: code,
  center: [bbox[0], bbox[1]],
  bbox,
  windows: {},
});

const withHole: ProvinceFeature = {
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [square(0, 0, 10), square(4, 4, 2)] },
  properties: props('a', [0, 0, 10, 10]),
};

const islands: ProvinceFeature = {
  type: 'Feature',
  geometry: { type: 'MultiPolygon', coordinates: [[square(20, 0, 2)], [square(30, 0, 2)]] },
  properties: props('b', [20, 0, 32, 2]),
};

const collection: ProvinceCollection = { type: 'FeatureCollection', features: [withHole, islands] };

describe('provinceAt', () => {
  it('finds the province whose polygon holds the point', () => {
    expect(provinceAt(collection, 1, 9)?.code).toBe('a');
    expect(provinceAt(collection, 31, 1)?.code).toBe('b');
  });

  it('treats a hole as outside', () => {
    expect(provinceAt(collection, 5, 5)).toBeNull();
  });

  it('returns null between islands of one province and far from every province', () => {
    expect(provinceAt(collection, 25, 1)).toBeNull();
    expect(provinceAt(collection, 50, 50)).toBeNull();
  });
});
