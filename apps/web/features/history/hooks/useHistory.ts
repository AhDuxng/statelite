'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { HistoryPage } from '@statelite/api-client/types';
import { apiClient, fetchJson } from '@/lib/apiClient';
import { forgetLastResult } from '@/lib/lastResult';

export type HistoryPeriod = '7d' | '30d' | 'all';

export function useHistory(period: HistoryPeriod) {
  return useInfiniteQuery({
    queryKey: ['history', period],
    queryFn: ({ pageParam }) =>
      fetchJson<HistoryPage>(`/v1/me/sessions?period=${period}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useDeleteAll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { response } = await apiClient.DELETE('/v1/me');
      if (!response.ok) throw new Error(String(response.status));
    },
    onSuccess: () => {
      forgetLastResult();
      void queryClient.invalidateQueries({ queryKey: ['charts'] });
      return queryClient.invalidateQueries({ queryKey: ['history'] });
    },
  });
}
