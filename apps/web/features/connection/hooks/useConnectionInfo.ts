'use client';

import { useQuery } from '@tanstack/react-query';
import type { Connection } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';

export function useConnectionInfo() {
  return useQuery({
    queryKey: ['connection'],
    queryFn: () => fetchJson<Connection>('/v1/connection'),
    staleTime: 60_000,
  });
}
