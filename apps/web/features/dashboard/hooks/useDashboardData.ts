'use client';

import { useQuery } from '@tanstack/react-query';
import type { NodeList } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';
import type { CountryList, PointCollection, SnapshotMeta } from '@/lib/snapshot';
import { provincesQuery } from '@/features/map/hooks/useMapData';

const metaPollMs = 30_000;

export function useDashboardData() {
  const meta = useQuery({
    queryKey: ['data', 'meta'],
    queryFn: () => fetchJson<SnapshotMeta>('/data/meta.json'),
    refetchInterval: metaPollMs,
    refetchIntervalInBackground: false,
  });
  const computedAt = meta.data?.computedAt ?? null;
  const points = useQuery({
    queryKey: ['data', 'points', computedAt],
    queryFn: () => fetchJson<PointCollection>('/data/points.geojson'),
    enabled: computedAt !== null,
    staleTime: Number.POSITIVE_INFINITY,
    placeholderData: (previous) => previous,
  });
  const nodes = useQuery({
    queryKey: ['nodes'],
    queryFn: () => fetchJson<NodeList>('/v1/nodes'),
    refetchInterval: metaPollMs,
    refetchIntervalInBackground: false,
  });
  const provinces = useQuery(provincesQuery);
  const countries = useQuery({ queryKey: ['data', 'countries'], queryFn: () => fetchJson<CountryList>('/data/countries.json'), staleTime: 60_000 });
  return {
    computedAt,
    points: points.data ?? null,
    nodes: nodes.data?.nodes ?? [],
    provinces: provinces.data ?? null,
    countries: countries.data?.countries ?? [],
    loading: meta.isPending || (computedAt !== null && points.isPending),
    failed: meta.isError || points.isError,
  };
}
