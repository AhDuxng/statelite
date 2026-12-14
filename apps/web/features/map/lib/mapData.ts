import type { PointCollection, ProvinceCollection, ProvinceProps, WindowKey } from '@/lib/snapshot';
import type { MapMetric } from '@/lib/mapScale';

export const windowKeys: WindowKey[] = ['30', '90', '730'];

export function provinceValue(props: ProvinceProps, windowKey: WindowKey, metric: MapMetric): number | null {
  return props.windows[windowKey]?.[metric]?.p50 ?? null;
}

export function provinceCounts(props: ProvinceProps, windowKey: WindowKey): { devices: number; sessions: number } {
  const stats = props.windows[windowKey];
  return { devices: stats?.nDevices ?? 0, sessions: stats?.nSessions ?? 0 };
}

export function flattenProvinces(collection: ProvinceCollection, windowKey: WindowKey, metric: MapMetric) {
  return {
    type: 'FeatureCollection' as const,
    features: collection.features.map((feature) => ({
      type: 'Feature' as const,
      geometry: feature.geometry,
      properties: {
        code: feature.properties.code,
        slug: feature.properties.slug,
        value: provinceValue(feature.properties, windowKey, metric) ?? -1,
      },
    })),
  };
}

export function filterPoints(collection: PointCollection, country: string | null, windowDays: number, now: number): PointCollection {
  const since = now - windowDays * 86_400_000;
  return {
    type: 'FeatureCollection',
    features: collection.features.filter((feature) => {
      if (country && feature.properties.c !== country) return false;
      const time = Date.parse(feature.properties.t);
      return Number.isNaN(time) || time >= since;
    }),
  };
}
