import type { Position } from 'geojson';
import type { ProvinceCollection, ProvinceProps } from '@/lib/snapshot';

function insideRing(ring: Position[], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (!a || !b) continue;
    const [ax = 0, ay = 0] = a;
    const [bx = 0, by = 0] = b;
    if (ay > lat !== by > lat && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function insidePolygon(rings: Position[][], lon: number, lat: number): boolean {
  return rings.reduce((inside, ring) => (insideRing(ring, lon, lat) ? !inside : inside), false);
}

export function provinceAt(collection: ProvinceCollection, lon: number, lat: number): ProvinceProps | null {
  for (const feature of collection.features) {
    const [minLon, minLat, maxLon, maxLat] = feature.properties.bbox;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) continue;
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    if (polygons.some((rings) => insidePolygon(rings, lon, lat))) return feature.properties;
  }
  return null;
}
