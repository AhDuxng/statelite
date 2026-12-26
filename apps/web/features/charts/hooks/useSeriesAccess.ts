'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SeriesAccess } from '@statelite/api-client/types';
import { ApiFailure, useAccount } from '@/features/account/hooks/useAccount';
import { apiClient, errorCode } from '@/lib/apiClient';

const accessKey = ['seriesAccess'];
const pendingPollMs = 60_000;

export function useSeriesAccess() {
  const accountId = useAccount().data?.account?.id ?? null;
  return useQuery({
    queryKey: [...accessKey, accountId],
    queryFn: async (): Promise<SeriesAccess> => {
      const { data, error } = await apiClient.GET('/v1/series');
      if (!data) throw new ApiFailure(errorCode(error));
      return data;
    },
    refetchInterval: (query) => (query.state.data?.access === 'pending' ? pendingPollMs : false),
  });
}

export function useRequestSeries() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (reason: string) => {
      const { response, error } = await apiClient.POST('/v1/series', { body: { reason } });
      if (!response.ok) throw new ApiFailure(errorCode(error));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: accessKey }),
  });
}
