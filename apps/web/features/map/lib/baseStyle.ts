import type { FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { convertFilter } from '@maplibre/maplibre-gl-style-spec';
import { layers, namedFlavor } from '@protomaps/basemaps';

export const vietnamBounds: [number, number, number, number] = [102.1, 7.4, 117.5, 23.4];

const land = '#F2F5F6';
const sea = '#D6EBEE';

// OSM names and Chinese-administered places inside the East Sea are never drawn from the basemap;
// Hoang Sa and Truong Sa stay inside Vietnam's Natural Earth polygon and are named by sovereignty.ts
// (project rule 10).
const eastSea: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [109.8, 6.8],
      [116.3, 6.8],
      [116.9, 8.5],
      [116.9, 12.5],
      [115.0, 17.6],
      [110.4, 17.6],
      [109.8, 15.0],
      [109.8, 6.8],
    ],
  ],
};

const hiddenLayers = new Set(['background', 'boundaries']);
const detailBordersFrom = 6;

type SymbolLayer = Extract<LayerSpecification, { type: 'symbol' }>;
type LabelText = NonNullable<SymbolLayer['layout']>['text-field'];

function nameInOneLanguage(layer: SymbolLayer, lang: string): SymbolLayer {
  const original = layer.layout?.['text-field'];
  if (!Array.isArray(original) || !JSON.stringify(original).includes('"name2"')) return layer;
  const name = ['coalesce', ['get', `name:${lang}`], ['case', ['has', 'script'], ['get', 'name:en'], ['get', 'name']], ''];
  const text = original[0] === 'step' ? [...original.slice(0, -1), name] : name;
  return { ...layer, layout: { ...layer.layout, 'text-field': text as LabelText } };
}

function basemapLayers(lang: string): LayerSpecification[] {
  const flavor = {
    ...namedFlavor('light'),
    background: sea,
    earth: land,
    water: sea,
    park_a: '#E1EEE6',
    park_b: '#D7E9DE',
    wood_a: '#E1ECE6',
    wood_b: '#D9E8DF',
    scrub_a: '#E5EEE9',
    scrub_b: '#DFEBE4',
    boundaries: '#A9BCC1',
    landcover: {
      barren: '#EFF1F0',
      farmland: '#EBF1EE',
      forest: '#E1ECE6',
      glacier: '#FFFFFF',
      grassland: '#E8F0EB',
      scrub: '#E5EEE9',
      urban_area: '#E9EDEF',
    },
  };
  return layers('basemap', flavor, { lang })
    .filter((layer) => !hiddenLayers.has(layer.id))
    .map((layer) => {
      if (layer.id === 'boundaries_country' && layer.type === 'line' && layer.filter) {
        const filter = ['all', convertFilter(layer.filter), ['!=', ['get', 'disputed'], true]];
        return { ...layer, minzoom: detailBordersFrom, filter: filter as FilterSpecification };
      }
      if (layer.type !== 'symbol') return layer;
      const outside = ['!', ['within', eastSea]];
      const filter = layer.filter ? ['all', convertFilter(layer.filter), outside] : outside;
      return { ...nameInOneLanguage(layer, lang), filter: filter as FilterSpecification };
    });
}

export function baseStyle(): StyleSpecification | string {
  const customUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL;
  if (customUrl) return customUrl;
  const origin = window.location.origin;
  const lang = document.documentElement.lang === 'en' ? 'en' : 'vi';
  const detail = basemapLayers(lang);
  const afterEarth = detail.findIndex((layer) => layer.id === 'earth') + 1;
  const firstLabel = detail.findIndex((layer) => layer.type === 'symbol');
  const highlight: LayerSpecification = {
    id: 'vietnam-highlight',
    type: 'fill',
    source: 'countries',
    filter: ['==', ['get', 'iso2'], 'VN'],
    paint: { 'fill-color': '#FFFFFF', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 9, 0] },
  };
  const borders: LayerSpecification = {
    id: 'countries-line',
    type: 'line',
    source: 'countries',
    maxzoom: detailBordersFrom,
    paint: { 'line-color': '#A9BCC1', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.5, 6, 1] },
  };
  return {
    version: 8,
    glyphs: `${origin}/basemap/fonts/{fontstack}/{range}.pbf`,
    sprite: `${origin}/basemap/sprites/v4/light`,
    sources: {
      countries: { type: 'geojson', data: '/geo/countries.geojson' },
      basemap: { type: 'vector', url: `pmtiles://${origin}/basemap/vietnam.pmtiles` },
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': sea } },
      { id: 'countries-fill', type: 'fill', source: 'countries', paint: { 'fill-color': land } },
      ...detail.slice(0, afterEarth),
      highlight,
      ...detail.slice(afterEarth, firstLabel),
      borders,
      ...detail.slice(firstLabel),
    ],
  };
}
