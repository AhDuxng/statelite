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
});
