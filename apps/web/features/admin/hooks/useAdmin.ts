'use client';

import { useIsFetching, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminAccount, AdminReport, AdminSeriesRequest, AdminStats, Comment, ThreadSummary } from '@statelite/api-client/types';
import { apiClient, errorCode } from '@/lib/apiClient';
import { ApiFailure } from '@/features/account/hooks/useAccount';

export const adminKey = ['admin'] as const;

export function useAdminStats() {
  return useQuery({
    queryKey: [...adminKey, 'stats'],
    queryFn: async (): Promise<AdminStats> => {
      const { data, error } = await apiClient.GET('/v1/admin/stats');
      if (!data) throw new ApiFailure(errorCode(error));
      return data;
    },
  });
}

export function useAdminReports(status: 'open' | 'resolved') {
  return useQuery({
    queryKey: [...adminKey, 'reports', status],
    queryFn: async (): Promise<AdminReport[]> => {
      const { data, error } = await apiClient.GET('/v1/admin/abuse-reports', { params: { query: { status } } });
      if (!data) throw new ApiFailure(errorCode(error));
      return data.items;
    },
  });
}

export function useAdminThreads(q: string) {
  return useQuery({
    queryKey: [...adminKey, 'threads', q],
    queryFn: async (): Promise<ThreadSummary[]> => {
      const { data, error } = await apiClient.GET('/v1/admin/threads', { params: { query: q ? { q } : {} } });
      if (!data) throw new ApiFailure(errorCode(error));
      return data.items;
    },
  });
}

export function useAdminComments(onlyHidden: boolean) {
  return useQuery({
    queryKey: [...adminKey, 'comments', onlyHidden],
    queryFn: async (): Promise<Comment[]> => {
      const { data, error } = await apiClient.GET('/v1/admin/comments', { params: { query: onlyHidden ? { hidden: '1' } : {} } });
      if (!data) throw new ApiFailure(errorCode(error));
      return data.items;
    },
  });
}

export function useAdminAccounts(q: string) {
  return useQuery({
    queryKey: [...adminKey, 'accounts', q],
    queryFn: async (): Promise<AdminAccount[]> => {
      const { data, error } = await apiClient.GET('/v1/admin/accounts', { params: { query: q ? { q } : {} } });
      if (!data) throw new ApiFailure(errorCode(error));
      return data.items;
    },
  });
}

export function useAdminSeries(status: 'pending' | 'decided') {
  return useQuery({
    queryKey: [...adminKey, 'series', status],
    queryFn: async (): Promise<AdminSeriesRequest[]> => {
      const { data, error } = await apiClient.GET('/v1/admin/series-requests', { params: { query: { status } } });
      if (!data) throw new ApiFailure(errorCode(error));
      return data.items;
    },
  });
}

export function useAdminRefresh() {
  const queryClient = useQueryClient();
  const fetching = useIsFetching({ queryKey: adminKey }) > 0;
  return { fetching, refresh: () => queryClient.invalidateQueries({ queryKey: adminKey }) };
}

export function useAdminAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: (() => Promise<{ response: Response; error?: unknown }>)) => {
      const { response, error } = await action();
      if (!response.ok) throw new ApiFailure(errorCode(error));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKey }),
  });
}

export const adminCalls = {
  resolveReport: (id: number) => () => apiClient.POST('/v1/admin/abuse-reports/{id}/resolve', { params: { path: { id } } }),
  decideSeries: (id: number, approve: boolean) => () => apiClient.PATCH('/v1/admin/series-requests/{id}', { params: { path: { id } }, body: { approve } }),
  setAccountBanned: (id: string, banned: boolean) => () => apiClient.PATCH('/v1/admin/accounts/{id}', { params: { path: { id } }, body: { banned } }),
  patchThread: (id: number, body: { hidden?: boolean; locked?: boolean }) => () => apiClient.PATCH('/v1/threads/{id}', { params: { path: { id } }, body }),
  deleteThread: (id: number) => () => apiClient.DELETE('/v1/threads/{id}', { params: { path: { id } } }),
  patchComment: (id: number, body: { hidden: boolean }) => () => apiClient.PATCH('/v1/comments/{id}', { params: { path: { id } }, body }),
  deleteComment: (id: number) => () => apiClient.DELETE('/v1/comments/{id}', { params: { path: { id } } }),
};
