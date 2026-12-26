'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';
import { forgetLastResult } from '@/lib/lastResult';

export function useDeleteSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const { response } = await apiClient.DELETE('/v1/sessions/{id}', { params: { path: { id: sessionId } } });
      if (!response.ok) throw new Error(String(response.status));
    },
    onSuccess: (_, sessionId) => {
      forgetLastResult(sessionId);
      void queryClient.invalidateQueries({ queryKey: ['charts'] });
      return queryClient.invalidateQueries({ queryKey: ['history'] });
    },
  });
}

export function useHidePoint() {
  return useMutation({
    mutationFn: async ({ sessionId, hidePoint }: { sessionId: string; hidePoint: boolean }) => {
      const { response } = await apiClient.POST('/v1/sessions/{id}/visibility', {
        params: { path: { id: sessionId } },
        body: { hidePoint },
      });
      if (!response.ok) throw new Error(String(response.status));
    },
  });
}
