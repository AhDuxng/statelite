'use client';

import { useQuery } from '@tanstack/react-query';
import type { Compare } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';
import type { CompareMetric, CompareScope } from '../components/CompareDialog';

export function useCompare(sessionId: string | null, metric: CompareMetric, scope: CompareScope) {
  return useQuery({
    queryKey: ['compare', sessionId, metric, scope],
    queryFn: () => fetchJson<Compare>(`/v1/sessions/${sessionId}/compare?metric=${metric}&scope=${scope}`),
    enabled: sessionId !== null,
    staleTime: 5 * 60_000,
  });
}
