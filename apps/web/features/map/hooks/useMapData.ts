'use client';

import { queryOptions, useQuery } from '@tanstack/react-query';
import { fetchJson } from '@/lib/apiClient';
import type { SearchEntry } from '@/lib/search';
import type { CountryList, PointCollection, ProvinceCollection, SnapshotMeta } from '@/lib/snapshot';

const staleTime = 60_000;

export const provincesQuery = queryOptions({
  queryKey: ['data', 'provinces'],
  queryFn: () => fetchJson<ProvinceCollection>('/data/provinces.json'),
  staleTime,
});

export function useMapData(searchEnabled: boolean) {
  const provinces = useQuery(provincesQuery);
  const countries = useQuery({ queryKey: ['data', 'countries'], queryFn: () => fetchJson<CountryList>('/data/countries.json'), staleTime });
  const points = useQuery({ queryKey: ['data', 'points'], queryFn: () => fetchJson<PointCollection>('/data/points.geojson'), staleTime });
  const meta = useQuery({ queryKey: ['data', 'meta'], queryFn: () => fetchJson<SnapshotMeta>('/data/meta.json'), staleTime });
  const search = useQuery({
    queryKey: ['data', 'search'],
    queryFn: () => fetchJson<{ entries: SearchEntry[] }>('/data/search-index.json'),
    staleTime: Number.POSITIVE_INFINITY,
    enabled: searchEnabled,
  });
  return {
    provinces: provinces.data ?? null,
    countries: countries.data?.countries ?? [],
    points: points.data ?? null,
    meta: meta.data ?? null,
    searchIndex: search.data?.entries ?? [],
  };
}
