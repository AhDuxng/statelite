import { expression } from '@maplibre/maplibre-gl-style-spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { baseStyle } from '@/features/map/lib/baseStyle';

function style(lang: string): StyleSpecification {
  vi.stubGlobal('window', { location: { origin: 'https://statelite.test' } });
  vi.stubGlobal('document', { documentElement: { lang } });
  return baseStyle() as StyleSpecification;
}

function hidesEastSea(layer: LayerSpecification): boolean {
  return JSON.stringify('filter' in layer ? layer.filter : null).includes('"within"');
}

function cityLabel(lang: string, properties: Record<string, string>): string {
  const layer = style(lang).layers.find((item) => item.id === 'places_locality');
  const text = layer?.type === 'symbol' ? layer.layout?.['text-field'] : undefined;
  const parsed = expression.createExpression(text, 'layers.places_locality.layout.text-field');
  if (parsed.result !== 'success') throw new Error(parsed.value.map((error) => error.message).join(', '));
  return String(parsed.value.evaluate({ zoom: 8 }, { type: 'Point', properties }));
}

describe('baseStyle', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('serves tiles, glyphs and sprites from our own origin only', () => {
    const s = style('vi');
    expect(s.glyphs).toBe('https://statelite.test/basemap/fonts/{fontstack}/{range}.pbf');
    expect(s.sprite).toBe('https://statelite.test/basemap/sprites/v4/light');
    expect(s.sources.basemap).toMatchObject({ url: 'pmtiles://https://statelite.test/basemap/vietnam.pmtiles' });
  });

  it('hides every basemap label inside the East Sea', () => {
    const labels = style('vi').layers.filter((layer) => layer.type === 'symbol');
    expect(labels.length).toBeGreaterThan(5);
    expect(labels.filter((layer) => !hidesEastSea(layer)).map((layer) => layer.id)).toEqual([]);
  });

  it('never draws OSM province boundaries and keeps disputed borders out', () => {
    const layers = style('en').layers;
    expect(layers.some((layer) => layer.id === 'boundaries')).toBe(false);
    const country = layers.find((layer) => layer.id === 'boundaries_country');
    expect(JSON.stringify(country && 'filter' in country ? country.filter : null)).toContain('disputed');
  });

  it('labels in the page language', () => {
    expect(JSON.stringify(style('en').layers)).toContain('name:en');
    expect(JSON.stringify(style('vi').layers)).toContain('name:vi');
  });

  it('draws each name once, never in a script the device may have no font for', () => {
    const phnomPenh = { name: '\u1797\u17d2\u1793\u17c6\u1796\u17c1\u1789', script: 'Khmer', 'name:en': 'Phnom Penh', 'name:vi': 'Phnôm Pênh' };
    expect(cityLabel('vi', phnomPenh)).toBe('Phnôm Pênh');
    expect(cityLabel('en', phnomPenh)).toBe('Phnom Penh');
    expect(cityLabel('vi', { name: 'Huế', 'name:en': 'Hue' })).toBe('Huế');
    expect(cityLabel('en', { name: 'Huế', 'name:en': 'Hue' })).toBe('Hue');
    expect(cityLabel('vi', { name: '\u9ad8\u96c4\u5e02', script: 'Han', 'name:en': 'Kaohsiung' })).toBe('Kaohsiung');
    expect(cityLabel('vi', { name: '\u1797', script: 'Khmer' })).toBe('');
    expect(JSON.stringify(style('vi').layers)).not.toContain('"name2"');
  });
});
