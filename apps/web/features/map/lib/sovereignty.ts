import type { Map as MapLibreMap } from 'maplibre-gl';

export interface SovereigntyText {
  bienDong: string;
  hoangSa: string;
  truongSa: string;
  vietnam: string;
}

type Kind = 'sea' | 'archipelago' | 'island';

interface Place {
  kind: Kind;
  lon: number;
  lat: number;
  nameVi?: string;
  nameEn?: string;
  textKey?: keyof SovereigntyText;
}

// CLAUDE.md rule 10: Hoang Sa and Truong Sa are always drawn and named as Vietnam's. The basemap's own
// labels in the East Sea are filtered out (baseStyle.ts), so every name there comes from this list.
const places: Place[] = [
  { kind: 'sea', lon: 113.2, lat: 13.4, textKey: 'bienDong' },
  { kind: 'archipelago', lon: 112.0, lat: 17.35, textKey: 'hoangSa' },
  { kind: 'archipelago', lon: 114.0, lat: 12.15, textKey: 'truongSa' },
  { kind: 'island', lon: 112.336, lat: 16.834, nameVi: 'Đảo Phú Lâm', nameEn: 'Phu Lam Island' },
  { kind: 'island', lon: 112.27, lat: 16.98, nameVi: 'Đảo Cây', nameEn: 'Cay Island' },
  { kind: 'island', lon: 112.729, lat: 16.668, nameVi: 'Đảo Linh Côn', nameEn: 'Linh Con Island' },
  { kind: 'island', lon: 111.603, lat: 16.532, nameVi: 'Đảo Hoàng Sa', nameEn: 'Hoang Sa Island' },
  { kind: 'island', lon: 111.583, lat: 16.567, nameVi: 'Đảo Hữu Nhật', nameEn: 'Huu Nhat Island' },
  { kind: 'island', lon: 111.5, lat: 16.45, nameVi: 'Đảo Quang Ảnh', nameEn: 'Quang Anh Island' },
  { kind: 'island', lon: 111.767, lat: 16.05, nameVi: 'Đảo Bạch Quy', nameEn: 'Bach Quy Island' },
  { kind: 'island', lon: 111.202, lat: 15.784, nameVi: 'Đảo Tri Tôn', nameEn: 'Tri Ton Island' },
  { kind: 'island', lon: 114.331, lat: 11.429, nameVi: 'Đảo Song Tử Tây', nameEn: 'Song Tu Tay Island' },
  { kind: 'island', lon: 114.284, lat: 11.054, nameVi: 'Đảo Thị Tứ', nameEn: 'Thi Tu Island' },
  { kind: 'island', lon: 114.417, lat: 10.683, nameVi: 'Đảo Loại Ta', nameEn: 'Loai Ta Island' },
  { kind: 'island', lon: 114.365, lat: 10.377, nameVi: 'Đảo Ba Bình', nameEn: 'Ba Binh Island' },
  { kind: 'island', lon: 114.478, lat: 10.376, nameVi: 'Đảo Sơn Ca', nameEn: 'Son Ca Island' },
  { kind: 'island', lon: 114.362, lat: 10.182, nameVi: 'Đảo Nam Yết', nameEn: 'Nam Yet Island' },
  { kind: 'island', lon: 114.329, lat: 9.883, nameVi: 'Đảo Sinh Tồn', nameEn: 'Sinh Ton Island' },
  { kind: 'island', lon: 113.683, lat: 8.95, nameVi: 'Đảo Phan Vinh', nameEn: 'Phan Vinh Island' },
  { kind: 'island', lon: 111.92, lat: 8.644, nameVi: 'Đảo Trường Sa Lớn', nameEn: 'Truong Sa Lon Island' },
  { kind: 'island', lon: 112.917, lat: 7.867, nameVi: 'Đảo An Bang', nameEn: 'An Bang Island' },
];

export function sovereigntyFeatures(text: SovereigntyText, lang: string): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: places.map((place) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
      properties: {
        kind: place.kind,
        name: place.textKey ? text[place.textKey] : lang === 'en' ? place.nameEn : place.nameVi,
        country: `(${text.vietnam})`,
      },
    })),
  };
}

const halo = { 'text-color': '#3E4E54', 'text-halo-color': 'rgba(255,255,255,0.9)', 'text-halo-width': 1.2 };

export function addSovereigntyLayers(map: MapLibreMap, text: SovereigntyText) {
  const lang = document.documentElement.lang === 'en' ? 'en' : 'vi';
  map.addSource('sovereignty', { type: 'geojson', data: sovereigntyFeatures(text, lang) });
  map.addLayer({
    id: 'sovereignty-islands',
    type: 'circle',
    source: 'sovereignty',
    filter: ['==', ['get', 'kind'], 'island'],
    paint: {
      'circle-color': '#6F858B',
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.6, 6, 2.6, 9, 3.8],
      'circle-stroke-color': '#FFFFFF',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 3, 0, 6, 0.8],
    },
  });
  map.addLayer({
    id: 'sovereignty-sea',
    type: 'symbol',
    source: 'sovereignty',
    filter: ['==', ['get', 'kind'], 'sea'],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Italic'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 3, 12, 7, 16],
      'text-letter-spacing': 0.1,
      'text-allow-overlap': true,
    },
    paint: { ...halo, 'text-color': '#4F7A82' },
  });
  map.addLayer({
    id: 'sovereignty-archipelagos',
    type: 'symbol',
    source: 'sovereignty',
    filter: ['==', ['get', 'kind'], 'archipelago'],
    layout: {
      'text-field': ['format', ['get', 'name'], {}, '\n', {}, ['get', 'country'], { 'font-scale': 0.85 }],
      'text-font': ['Noto Sans Medium'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10, 6, 13, 9, 15],
      'text-max-width': 30,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: halo,
  });
  map.addLayer({
    id: 'sovereignty-island-names',
    type: 'symbol',
    source: 'sovereignty',
    minzoom: 6.5,
    filter: ['==', ['get', 'kind'], 'island'],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 6.5, 10.5, 10, 13],
      'text-anchor': 'top',
      'text-offset': [0, 0.6],
    },
    paint: halo,
  });
}
