import { describe, expect, it } from 'vitest';
import { provinceOptions } from '@/features/measure/lib/provinceOptions';
import type { ProvinceCollection, ProvinceFeature } from '@/lib/snapshot';

const feature = (code: string, nameVi: string, nameEn: string): ProvinceFeature => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [] },
  properties: { code, slug: code, nameVi, nameEn, center: [0, 0], bbox: [0, 0, 0, 0], windows: {} },
});

const collection: ProvinceCollection = {
  type: 'FeatureCollection',
  features: [feature('01', 'Hà Nội', 'Ha Noi'), feature('48', 'Đà Nẵng', 'Da Nang'), feature('11', 'Điện Biên', 'Dien Bien'), feature('92', 'Cần Thơ', 'Can Tho')],
};

describe('provinceOptions', () => {
  it('sorts Vietnamese names in Vietnamese order, with Đ after D', () => {
    expect(provinceOptions(collection, 'vi').map((option) => option.name)).toEqual(['Cần Thơ', 'Đà Nẵng', 'Điện Biên', 'Hà Nội']);
  });

  it('uses English names for the English page', () => {
    expect(provinceOptions(collection, 'en')).toEqual([
      { code: '92', name: 'Can Tho' },
      { code: '48', name: 'Da Nang' },
      { code: '11', name: 'Dien Bien' },
      { code: '01', name: 'Ha Noi' },
    ]);
  });
});
