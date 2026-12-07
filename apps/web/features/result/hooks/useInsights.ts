'use client';

import { useQuery } from '@tanstack/react-query';
import type { Insights } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';

export function useInsights(sessionId: string | null) {
  return useQuery({
    queryKey: ['insights', sessionId],
    queryFn: () => fetchJson<Insights>(`/v1/sessions/${sessionId}/insights`),
    enabled: sessionId !== null,
    staleTime: 5 * 60_000,
  });
}
