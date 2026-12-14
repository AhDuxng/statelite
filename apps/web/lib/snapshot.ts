import type { FeatureCollection, MultiPolygon, Point, Polygon } from 'geojson';

export interface Quantiles {
  p10: number;
  p50: number;
  p90: number;
  nDevices: number;
  nSessions: number;
}

export interface WindowStats {
  nDevices: number;
  nSessions: number;
  dl: Quantiles | null;
  ul: Quantiles | null;
  rtt: Quantiles | null;
}

export type WindowKey = '30' | '90' | '730';

export interface ProvinceProps {
  code: string;
  slug: string;
  nameVi: string;
  nameEn: string;
  center: [number, number];
  bbox: [number, number, number, number];
  windows: Partial<Record<WindowKey, WindowStats>>;
}

export type ProvinceCollection = FeatureCollection<Polygon | MultiPolygon, ProvinceProps>;

export interface PointProps {
  s: string;
  t: string;
  n: string;
  dl: number | null;
  ul: number | null;
  rtt: number | null;
  c: string;
  p: string | null;
  pop?: number | null;
  acc?: number | null;
}

export type PointCollection = FeatureCollection<Point, PointProps>;

export interface CountryStats {
  iso2: string;
  nameVi: string;
  nameEn: string;
  nDevices: number;
  nSessions: number;
  dl: Quantiles | null;
  ul: Quantiles | null;
  rtt: Quantiles | null;
  bbox: [number, number, number, number];
  center: [number, number];
  topNodeId: string | null;
}

export interface CountryList {
  countries: CountryStats[];
}

export interface SnapshotMeta {
  computedAt: string;
  calcVersion: number;
  engineVersion: string;
  nPoints: number;
}

