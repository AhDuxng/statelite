'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ChartAreaList, ChartMetric, Charts } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';
import type { ChartPeriod } from '../lib/chartState';

export function chartsQuery(scope: string, metric: ChartMetric, period: ChartPeriod) {
  return {
    queryKey: ['charts', scope, metric, period],
    queryFn: () => fetchJson<Charts>(`/v1/charts?${new URLSearchParams({ scope, metric, period }).toString()}`),
    staleTime: 60_000,
  };
}

export function useChartAreas() {
  return useQuery({ queryKey: ['charts', 'areas'], queryFn: () => fetchJson<ChartAreaList>('/v1/charts/areas'), staleTime: 300_000 });
}

export function useCharts(scope: string, metric: ChartMetric, period: ChartPeriod) {
  return useQuery({ ...chartsQuery(scope, metric, period), placeholderData: keepPreviousData });
}
